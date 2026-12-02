"""Replay a legal campaign through real buttons, pointer input and keyboard."""
import json
import sys
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
OUT = Path(os.environ.get("SANCTUARY_TEST_OUTPUT", ROOT / "artifacts/sanctuary/campaign-ui"))
OUT.mkdir(parents=True, exist_ok=True)
replay = json.loads(Path(os.environ.get("SANCTUARY_REPLAY", ROOT / "artifacts/sanctuary/campaign-replay.json")).read_text())
signature = """() => {
 const s=Sanctuary.state;
 return JSON.stringify({turn:s.turn,phase:s.phase,rng:s.rng,gate:s.gate,beacons:s.beacons,treasure:s.treasure,outcome:s.outcome,
 units:s.units.map(u=>({id:u.id,x:u.x,z:u.z,hp:u.hp,energy:u.energy,hand:u.hand,deck:u.deck,discard:u.discard,status:u.status,kept:u.kept})),pending:s.pending});
}"""
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless=True)
    page = browser.new_page(viewport={"width": 1600, "height": 1000}, reduced_motion="reduce")
    errors, requests, completed = [], [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda r: requests.append(r.url) if r.url.startswith("http") else None)
    page.goto((ROOT / "群岛战记-雾汐圣庭.html").as_uri())
    page.locator("#loading").wait_for(state="hidden", timeout=30000)
    page.locator("#start").click()
    page.wait_for_function("Math.abs(Sanctuary.worldInfo.target[2]-Sanctuary.worldInfo.desiredTarget[2])<.02")
    start_index = 0
    if "--resume" in sys.argv:
        checkpoint = json.loads((OUT / "failure.json").read_text())
        completed = checkpoint["completed"]
        start_index = completed[-1]["index"] + 1 if completed else 0
        saved = OUT / "resume-save.json"
        saved.write_text(json.dumps(checkpoint["state"], ensure_ascii=False))
        page.locator("#btn-settings").click()
        page.locator("#save-file").set_input_files(str(saved))
        page.locator("#modal").wait_for(state="hidden")

    def point(target):
        if "id" in target:
            return page.evaluate("(id)=>Sanctuary.projectUnit(id,1.2)", target["id"])
        return page.evaluate("(p)=>Sanctuary.projectTile(p.x,p.z,.06)", target)

    def click_world(target):
        for attempt in range(3):
            q = point(target)
            clear = page.evaluate("(p)=>document.elementFromPoint(p.x,p.y)?.id==='world'", q)
            if clear and 110 < q["y"] < 675 and 340 < q["x"] < 1250:
                page.locator("#world").click(position={"x": q["x"], "y": q["y"]})
                return
            # Pan using the same right-button drag exposed to players.
            dx, dy = (800 - q["x"]) * .82, (430 - q["y"]) * .82
            dx = max(-420, min(420, dx))
            dy = max(-320, min(320, dy))
            page.mouse.move(820, 410)
            page.mouse.down(button="right")
            page.mouse.move(820 + dx, 410 + dy, steps=12)
            page.mouse.up(button="right")
            page.wait_for_function("""()=> {
              const w=Sanctuary.worldInfo;
              return Math.hypot(...w.target.map((x,i)=>x-w.desiredTarget[i]))<.02;
            }""")
        raise AssertionError(f"Cannot frame target {target}: {point(target)}")

    try:
        for index, action in enumerate(replay["actions"]):
            if index < start_index:
                continue
            kind = action["kind"]
            if kind == "enemy":
                continue  # The application advances enemy actions automatically.
            page.wait_for_function(f"(expected)=>({signature})()===expected", arg=action["before"], timeout=20000)
            if kind == "respond":
                page.locator("#response").wait_for(state="visible")
                button = "#respond-counter" if action["counter"] else "#respond-dodge" if action["dodge"] else "#respond-take"
                page.locator(button).click()
            else:
                expect(page.locator("#end-turn")).to_be_enabled()
                if action.get("unit"):
                    page.keyboard.press(str(["lancer", "cavalry", "engineer", "flying"].index(action["unit"]) + 1))
                if kind == "play":
                    page.locator(f'[data-card="{action["index"]}"]').click()
                    if action.get("target"):
                        click_world(action["target"])
                elif kind == "retain":
                    page.locator(f'[data-retain="{action["index"]}"]').click()
                elif kind == "interact":
                    label = "拾取潮息遗物" if action["target"] == "relic" else "点亮风灯"
                    page.get_by_role("button", name=label, exact=True).click()
                elif kind == "end":
                    page.locator("#end-turn").click()
            page.wait_for_function(f"(expected)=>({signature})()===expected", arg=action["after"], timeout=10000)
            completed.append({"index": index, "kind": kind, "turn": page.evaluate("Sanctuary.state.turn")})
            if kind == "interact":
                page.screenshot(path=str(OUT / f'{index}-{action["target"]}.png'))
        expect(page.locator("#ending-title")).to_have_text("潮声，未曾远去。")
        page.screenshot(path=str(OUT / "victory.png"))
        result = {"completed": len(completed), "errors": errors, "requests": requests, "state": page.evaluate("Sanctuary.state")}
        (OUT / "verification.json").write_text(json.dumps(result, ensure_ascii=False, indent=2))
        print(json.dumps({"completed": len(completed), "outcome": result["state"]["outcome"], "turn": result["state"]["turn"], "errors": errors, "requests": requests}))
        assert not errors and not requests
    except Exception:
        page.screenshot(path=str(OUT / "failure.png"))
        diagnostics = page.locator(".world-interact").evaluate_all("""els=>els.map(el=>{
          const r=el.getBoundingClientRect(),s=getComputedStyle(el);
          return {text:el.textContent,rect:{x:r.x,y:r.y,w:r.width,h:r.height},pointer:s.pointerEvents,
            display:s.display,visibility:s.visibility,hit:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.outerHTML.slice(0,300)};
        })""")
        (OUT / "failure.json").write_text(json.dumps({"action": action, "completed": completed, "state": page.evaluate("Sanctuary.state"), "errors": errors, "diagnostics": diagnostics}, ensure_ascii=False, indent=2))
        raise
    finally:
        browser.close()
