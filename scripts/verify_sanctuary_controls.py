"""Verify actual UI controls, downloads, responsive layouts and save recovery."""
import json
import argparse
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "artifacts/sanctuary/controls"
OUT.mkdir(parents=True, exist_ok=True)
URL = (ROOT / "群岛战记-雾汐圣庭.html").as_uri()
results = []
parser = argparse.ArgumentParser()
parser.add_argument("--landscape-only", action="store_true")
args = parser.parse_args()

with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless=True)
    for width, height in ([(844, 390)] if args.landscape_only else [(1366, 768), (1024, 768), (390, 844), (844, 390)]):
        page = browser.new_page(viewport={"width": width, "height": height})
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(URL)
        page.locator("#loading").wait_for(state="hidden", timeout=30000)
        page.locator("#start").click()
        page.wait_for_function("Math.abs(Sanctuary.worldInfo.target[2]-Sanctuary.worldInfo.desiredTarget[2])<.02")
        page.screenshot(path=str(OUT / f"battle-{width}x{height}.png"))
        layout = page.evaluate("""() => {
          const box=s=>{const r=document.querySelector(s).getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom};};
          return {hand:box('#hand'),end:box('#end-turn'),settings:box('#btn-settings'),cards:document.querySelectorAll('.card').length,scroll:document.querySelector('#hand').scrollWidth};
        }""")
        page.locator("#btn-settings").click()
        expect(page.locator("#quality")).to_be_visible()
        page.locator("#quality").select_option("low")
        page.wait_for_function("Sanctuary.worldInfo.quality==='low'")
        page.locator("#quality").select_option("ultra")
        page.wait_for_function("Sanctuary.worldInfo.quality==='ultra'")
        page.locator("#motion-toggle").click()
        page.wait_for_function("Sanctuary.worldInfo.reduced")
        page.locator("#audio-toggle").click()
        page.wait_for_function("Sanctuary.worldInfo.audio")
        page.locator("#audio-toggle").click()
        page.wait_for_function("!Sanctuary.worldInfo.audio")
        if width == 1366:
            baseline = page.evaluate("Sanctuary.state")
            with page.expect_download() as task:
                page.locator("#export-save").click()
            save_file = OUT / "exported-save.json"
            task.value.save_as(save_file)
            exported = json.loads(save_file.read_text())
            assert exported, "Export is empty"
            page.locator(".modal-close").click()
            page.locator('[data-card="1"]').click()
            page.wait_for_function("Sanctuary.state.units[0].energy===1")
            page.locator("#btn-settings").click()
            page.locator("#save-file").set_input_files(str(save_file))
            expect(page.locator("#modal")).not_to_be_visible()
            assert page.evaluate("Sanctuary.state") == baseline
            assert page.evaluate("Sanctuary.worldInfo.animations") == 0
            page.locator("#btn-photo").click()
            page.locator("#photo-view").select_option("lancer")
            page.wait_for_function("Math.abs(Sanctuary.worldInfo.camera.reduce((v,x,i)=>v+(x-Sanctuary.worldInfo.target[i])**2,0)-81)<.2")
            page.locator("#aperture").fill("90")
            page.wait_for_function("Sanctuary.worldInfo.aperture===.9")
            page.locator("#sunlight").fill("35")
            with page.expect_download() as task:
                page.locator("#photo-capture").click()
            photo_file = OUT / "exported-photo.png"
            task.value.save_as(photo_file)
            with Image.open(photo_file) as photo:
                assert photo.size == (width, height), photo.size
                assert photo.getextrema()[0][0] != photo.getextrema()[0][1]
            page.keyboard.press("Escape")
            page.wait_for_function("!Sanctuary.worldInfo.photo")
            page.locator("#btn-settings").click()
            invalid = OUT / "invalid.json"
            invalid.write_text('{"units":[]}')
            page.locator("#save-file").set_input_files(str(invalid))
            expect(page.locator("#toast")).to_contain_text("导入失败")
            assert page.evaluate("Sanctuary.state") == baseline
            page.locator("#new-game").click()
            page.locator("#confirm-new").click()
            expect(page.locator("#end-turn")).to_be_enabled()
        else:
            page.locator(".modal-close").click()
        page.locator("#btn-guide").click()
        expect(page.locator("#guide-close")).to_be_visible()
        page.locator("#guide-close").click()
        page.locator("#btn-photo").click()
        page.screenshot(path=str(OUT / f"photo-{width}x{height}.png"))
        photo_layout = page.locator("#photo-panel").bounding_box()
        page.locator("#photo-exit").click()
        assert not errors, errors
        result = {"viewport": [width, height], "layout": layout, "photo_layout": photo_layout, "errors": errors}
        results.append(result)
        print(json.dumps(result, ensure_ascii=False), flush=True)
        page.close()
    browser.close()
(OUT / "verification.json").write_text(json.dumps(results, ensure_ascii=False, indent=2))
