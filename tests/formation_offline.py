"""Extract the release ZIP and exercise its embedded game with Chrome offline."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
with TemporaryDirectory(prefix="formation-offline-") as folder:
    with ZipFile(ROOT / "群岛战记-阵地卡牌-离线版.zip") as archive:
        assert archive.testzip() is None
        archive.extractall(folder)
    target = Path(folder) / "群岛战记-阵地卡牌.html"
    assert target.read_bytes() == (ROOT / "群岛战记-阵地卡牌.html").read_bytes()
    with sync_playwright() as p:
        browser = p.chromium.launch(
            executable_path="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
            headless=True, args=["--allow-file-access-from-files"])
        context = browser.new_context(offline=True, reduced_motion="reduce")
        page = context.new_page()
        errors, external = [], []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("request", lambda r: external.append(r.url) if r.url.startswith(("http:", "https:")) else None)
        page.goto(target.as_uri(), wait_until="load", timeout=120000)
        page.wait_for_function("!!window.Formation")
        page.click('[data-deck="rush"]')
        assert page.evaluate("Formation.world.tiles.size") == 48
        page.evaluate("""()=>{
          const R=Formation.rules,s=R.create('rush','bastion',42);
          s.players[0].hand=['horse'];s.players[0].energy=1;Formation.start(s);
        }""")
        page.click('[data-card="0"]')
        position = page.evaluate("()=>Formation.projectTile(0,6,.05)")
        page.mouse.click(position["x"], position["y"])
        page.wait_for_function("!Formation.busy")
        assert page.evaluate("Formation.state.units.length") == 1
        assert page.evaluate("Formation.state.players[0].energy") == 0
        assert page.evaluate("JSON.parse(localStorage.getItem('island-formation-v2')).units.length") == 1
        page.reload(wait_until="load")
        page.wait_for_function("!!window.Formation")
        page.click("#fc-resume")
        assert page.evaluate("Formation.state.units[0].card") == "horse"
        assert page.evaluate("Formation.state.players[0].basicLandsPlayed") == 0
        assert not errors, errors
        assert not external, external
        print(json.dumps({"passed": True, "zip_matches_build": True,
                          "chrome_offline": True, "summon_and_save_restore": True,
                          "external_requests": external, "errors": errors}))
        browser.close()
