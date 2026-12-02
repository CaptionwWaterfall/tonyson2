"""Isolated source-level browser regression; no build or user browser profile."""
import json
import os
import re
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
MODULES = [
    "formation-rules.js", "formation-storage.js", "formation-database.js",
    "formation-arena.js", "formation-audio.js", "formation-fx.js", "formation-app.js",
]


def source_page():
    html = (ROOT / "群岛战记-阵地卡牌.html").read_text()
    sources = [(ROOT / "web/sanctuary" / name).read_text() for name in MODULES]
    for index, (name, source) in enumerate(zip(MODULES, sources)):
        marker = source.splitlines()[0]
        end = re.escape(sources[index + 1].splitlines()[0]) if index + 1 < len(sources) else "</script>"
        pattern = re.escape(marker) + r".*?(?=" + end + ")"
        html, count = re.subn(pattern, lambda _: source, html, count=1, flags=re.S)
        assert count == 1, name
    return html.encode()


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.end_headers()
        self.wfile.write(self.server.html)

    def log_message(self, *_):
        pass


def setup(page, selection=0, side=0, pending=False):
    return page.evaluate("""({selection,side,pending})=>{
      const R=Formation.rules,s=R.create('tony','tony',42);s.side=side;
      const p=s.players[side];p.hand=['tony_knife','tony_filter','tony_infantry1'];
      p.handExile=[false,false,false];p.energy=1;p.discard=['tony_infantry3'];
      const options=['tony_staff','tony_infantry2','tony_knife'];
      options[selection]='tony_land';p.deck=options.reverse();p.deckExile=[false,false,false];
      if(pending)R.prepare(s,{type:'play',index:1,target:s.bases[side],selection});
      Formation.start(s);
      return [...p.hand,...p.deck,...p.discard].sort();
    }""", dict(selection=selection, side=side, pending=pending))


def verify(page, before, side=0):
    page.wait_for_function("!Formation.busy && !Formation.state.pending")
    actual = page.evaluate("""side=>{
      const s=Formation.state,p=s.players[side];
      return {hand:p.hand,all:[...p.hand,...p.deck,...p.discard,...(p.banished||[])].sort(),
        energy:p.energy,land:p.basicLandsPlayed,structures:s.structures.length,
        saved:JSON.parse(localStorage.getItem('island-formation-v2')).players[side].hand,
        choices:document.querySelectorAll('.fc-filter').length};
    }""", side)
    assert actual["hand"] == ["tony_land"], actual
    assert actual["saved"] == ["tony_land"], actual
    assert actual["all"] == before, actual
    assert actual["energy"] == 0 and actual["land"] == 0, actual
    assert actual["structures"] == 0 and actual["choices"] == 0, actual
    if side == 0:
        assert page.locator("[data-card]").count() == 1
        assert "地" in page.locator("[data-card]").inner_text()
    return actual


def run():
    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    server.html = source_page()
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    failures = []
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(
                executable_path=os.environ.get("CHROME_PATH", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
                headless=True,
            )
            for mobile in [False, True]:
                context = browser.new_context(
                    viewport={"width": 390 if mobile else 1440, "height": 844 if mobile else 1000},
                    is_mobile=mobile, has_touch=mobile,
                )
                page = context.new_page()
                errors = []
                page.on("pageerror", lambda e: errors.append(str(e)))
                page.goto(f"http://127.0.0.1:{server.server_port}")
                page.wait_for_function("!!window.Formation")
                page.evaluate("""()=>{
                  window.filterCommits=[];
                  for(const method of ['act','confirm']){
                    const original=Formation.rules[method];
                    Formation.rules[method]=function(s,...args){
                      const action=method==='confirm'?s.pending?.action:args[0];
                      if(action?.type==='play'&&Formation.rules.cards[s.players[s.side].hand[action.index]]?.effect==='filter')
                        filterCommits.push({method,busy:Formation.busy});
                      return original.call(this,s,...args);
                    };
                  }
                }""")
                for selection in range(3):
                    before = setup(page, selection)
                    page.locator('[data-card="1"]').click()
                    button = page.locator(f'[data-filter="{selection}"]')
                    if mobile:
                        button.tap()
                    else:
                        button.dblclick(delay=35)
                    result = verify(page, before)
                    print(json.dumps({"case": "tap" if mobile else "double-click", "pick": selection, "result": result}))

                before = setup(page)
                page.locator('[data-card="1"]').click()
                page.keyboard.press("Escape")
                assert page.evaluate("Formation.state.players[0].energy") == 1
                assert page.locator(".fc-filter").count() == 0
                page.locator('[data-card="1"]').click()
                page.locator('[data-filter="0"]').focus()
                page.keyboard.down("Enter")
                page.keyboard.down("Enter")
                page.keyboard.up("Enter")
                verify(page, before)
                print("PASS cancel and repeated Enter", mobile)

                before = setup(page, side=1, pending=True)
                page.locator("#fc-confirm-effect").click()
                verify(page, before, 1)
                before = setup(page, side=1, pending=True)
                page.locator("#fc-confirm-skip").click()
                verify(page, before, 1)
                before = setup(page, side=1, pending=True)
                verify(page, before, 1)
                assert page.locator(".fc-confirm").count() == 0
                print("PASS confirmation and remembered skip", mobile)

                before = setup(page)
                page.locator('[data-card="1"]').click()
                page.locator('[data-filter="0"]').click()
                assert page.evaluate("Formation.busy")
                committed = page.evaluate("JSON.stringify(Formation.state)")
                assert page.locator('[data-card]:not([disabled])').count() == 0
                page.evaluate("""()=>{
                  Formation.act({type:'play',index:0,target:{x:0,z:4}});
                }""")
                assert page.evaluate("JSON.stringify(Formation.state)") == committed
                verify(page, before)
                commits = page.evaluate("filterCommits")
                assert commits and all(item["busy"] for item in commits), commits
                assert {item["method"] for item in commits} == {"act", "confirm"}, commits
                print("PASS busy before commit and throughout animation", mobile)

                # Resuming a placement choice must not retain its hand index after filtering.
                setup(page)
                page.evaluate("""()=>{
                  const s=Formation.state;s.players[0].hand[0]='tony_launch';
                  s.cardChoice={index:0,targets:[{x:0,z:4}]};Formation.start(s);
                }""")
                before = page.evaluate("""()=>{
                  const p=Formation.state.players[0];return [...p.hand,...p.deck,...p.discard].sort();
                }""")
                page.locator('[data-card="1"]').click()
                page.locator('[data-filter="0"]').click()
                verify(page, before)
                assert page.evaluate("Formation.state.cardChoice === undefined")
                assert page.locator("#fc-trap-confirm").count() == 0
                print("PASS restored placement cleared by filter", mobile)

                # A stale retained handler must not resolve against a newer deck.
                setup(page)
                page.locator('[data-card="1"]').click()
                button = page.locator('[data-filter="0"]').element_handle()
                before = setup(page, selection=2)
                snapshot = page.evaluate("JSON.stringify(Formation.state)")
                button.evaluate("(button)=>button.click()")
                page.wait_for_function("!Formation.busy")
                unchanged = page.evaluate("JSON.stringify(Formation.state)") == snapshot
                if not unchanged:
                    failures.append("stale filter handler applied to replacement state")
                print("stale-dialog-unchanged", mobile, unchanged)

                # The same invalidation must hold for a rules commit within this game.
                setup(page)
                page.locator('[data-card="1"]').click()
                button = page.locator('[data-filter="0"]').element_handle()
                page.evaluate("Formation.act({type:'redraw'})")
                page.wait_for_function("!Formation.busy")
                snapshot = page.evaluate("JSON.stringify(Formation.state)")
                button.evaluate("(button)=>button.click()")
                assert page.evaluate("JSON.stringify(Formation.state)") == snapshot
                assert page.locator(".fc-filter").count() == 0
                print("PASS stale picker after opening redraw", mobile)

                before = setup(page, side=1, pending=True)
                verify(page, before, 1)
                page.reload()
                page.wait_for_function("!!window.Formation")
                page.locator("#fc-resume").click()
                verify(page, before, 1)
                assert page.locator(".fc-confirm").count() == 0
                print("PASS reload after remembered confirmation", mobile)
                assert not errors, errors
                context.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()
    assert not failures, failures


if __name__ == "__main__":
    run()
