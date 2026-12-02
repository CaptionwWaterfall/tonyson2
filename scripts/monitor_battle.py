"""Receive live battle snapshots from the local game, without controlling play."""
import json
import os
import tempfile
from datetime import datetime
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CACHE = Path(tempfile.gettempdir()) / "island-live-monitor"
CACHE.mkdir(exist_ok=True)
ORIGINS = {"http://127.0.0.1:8000", "http://localhost:8000"}


def atomic_write(path, text):
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(text, encoding="utf-8")
    os.replace(temporary, path)


class Receiver(BaseHTTPRequestHandler):
    def respond(self, status=200):
        self.send_response(status)
        origin = self.headers.get("Origin")
        if origin in ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.end_headers()

    def do_OPTIONS(self):
        self.respond(204 if self.headers.get("Origin") in ORIGINS else 403)

    def do_GET(self):
        if self.path != "/health":
            self.respond(404)
            return
        self.respond()
        self.wfile.write(b'{"monitor":"ready"}')

    def do_POST(self):
        if self.path != "/battle" or self.headers.get("Origin") not in ORIGINS:
            self.respond(403)
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 8_000_000:
                raise ValueError("invalid length")
            data = json.loads(self.rfile.read(length))
            session = data["session"]
            if not isinstance(session, str) or not session or len(session) > 100:
                raise ValueError("invalid session")
            if any(c not in "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_" for c in session):
                raise ValueError("invalid session")
            if not isinstance(data["log"], list):
                raise ValueError("invalid log")
            data["receivedAt"] = datetime.now().isoformat(timespec="seconds")
            content = json.dumps(data, ensure_ascii=False, indent=2)
            atomic_write(CACHE / f"{session}.json", content)
            atomic_write(CACHE / "latest.json", content)
            names = ["我方", "敌方"]
            result = "进行中" if data.get("winner") is None else names[data["winner"]] + "获胜"
            lines = [
                "# 群岛战记 · 实时战报", "",
                f"更新：{data['receivedAt']}",
                f"对局：{session}",
                f"卡组：{' / '.join(data['decks'])}",
                f"第 {data['turn']} 回合 · {names[data['side']]}行动 · {result}",
                f"基地生命：{data['baseHp']}",
                f"AI 版本：{data['aiRevision']} · 难度：{data['difficulty']}",
                f"记录：{len(data['log'])} 条", "",
                "## 对局记录", "",
            ]
            for number, item in enumerate(data["log"], 1):
                lines.append(f"{number}. 第 {item['turn']} 回合 · {names[item['side']]} · {item.get('kind', '结算')}：{item['text']}")
            atomic_write(ROOT / "实时战报.md", "\n".join(lines) + "\n")
        except (ValueError, KeyError, TypeError, IndexError):
            self.respond(400)
            return
        self.respond(204)

    def log_message(self, *_):
        pass


if __name__ == "__main__":
    server = HTTPServer(("127.0.0.1", 8766), Receiver)
    print("Live battle receiver ready: http://127.0.0.1:8766/health", flush=True)
    server.serve_forever()
