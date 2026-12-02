"""Package the fully embedded formation game and its readable guide."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]
target = ROOT / "群岛战记-阵地卡牌-离线版.zip"
with ZipFile(target, "w", ZIP_DEFLATED, compresslevel=9) as archive:
    archive.write(ROOT / "群岛战记-阵地卡牌.html", "群岛战记-阵地卡牌.html")
    archive.write(ROOT / "docs" / "阵地卡牌.md", "开始游戏与更新说明.md")
    archive.write(ROOT / "群岛战记-十轮优化记录.md", "十轮优化记录.md")
    archive.write(ROOT / "web" / "sanctuary" / "CREDITS.txt", "素材与组件说明.txt")
    for name in ["每张牌收益.md", "每张牌收益.csv", "统计结果.json", "验收与解读.md"]:
        report = ROOT / "四卡组收益" / name
        if report.exists():
            archive.write(report, f"四卡组收益/{name}")
with ZipFile(target) as archive:
    assert archive.testzip() is None, "ZIP integrity check failed"
    assert archive.read("群岛战记-阵地卡牌.html") == (ROOT / "群岛战记-阵地卡牌.html").read_bytes()
print(f"{target} ({target.stat().st_size / 1024 / 1024:.2f} MiB)")
