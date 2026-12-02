"""Real UI acceptance for independent decks. Use an isolated database."""
import sys
import time
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from browser_smoke import world_click

ROOT = Path(__file__).resolve().parent.parent


def main():
    url = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8002"
    reduced = "--reduced-motion" in sys.argv
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless=True)
        page = browser.new_page(viewport={"width": 1440, "height": 1080}, reduced_motion="reduce" if reduced else "no-preference")
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(url)
        expect(page.locator(".tactic-hand-card")).to_have_count(5)
        expect(page.locator("#ap")).to_contain_text("3 / 3")
        assert page.locator("#draw").is_hidden()
        assert page.locator("#board canvas").count() == 1
        # Library: each unit separately; name list has no card art or stats.
        page.locator('.nav[data-page="decks"]').click()
        page.locator('[data-edit="squad_starter"]').last.click()
        expect(page.locator("[data-squad-tab]")).to_have_count(4)
        expect(page.locator(".tactic-name")).to_have_count(len(page.request.get(url + "/api/content/tactics").json()))
        assert page.locator("#squad-library img").count() == 0
        before = page.request.get(url + "/api/content/decks/squad_starter").json()
        page.locator('[data-minus="strike"]').click()
        page.locator("#gui-save").click()
        expect(page.locator("#editor-message")).to_contain_text("无法保存")
        page.locator("#tactic-search").fill("坚守")
        expect(page.locator(".tactic-name")).to_have_count(1)
        page.locator('[data-add-tactic="guard"]').click()
        expect(page.locator('#squad-deck .section-caption')).to_contain_text("15 / 15")
        page.locator('[data-deck-card="guard"]').drag_to(page.locator("#squad-library"))
        expect(page.locator('#squad-deck .section-caption')).to_contain_text("14 / 15")
        page.locator('[data-add-tactic="guard"]').drag_to(page.locator("#squad-deck"))
        expect(page.locator('#squad-deck .section-caption')).to_contain_text("15 / 15")
        page.locator('[data-squad-tab="1"]').click()
        expect(page.locator('#squad-deck')).to_contain_text("林间·千穗")
        page.locator("#gui-save").click()
        expect(page.locator("#dialog")).not_to_be_visible()
        after = page.request.get(url + "/api/content/decks/squad_starter").json()
        assert after["units"][1:] == before["units"][1:]
        assert after["units"][0] != before["units"][0]
        # Combat uses a fresh snapshot of the saved squad.
        page.locator('.nav[data-page="battle"]').click()
        page.locator("#new-battle").click()
        page.locator("#start-deck").select_option("squad_starter")
        page.locator("#start-form button").click()
        expect(page.locator("#dialog")).not_to_be_visible()
        page.locator('[data-select-unit="u2"]').click()
        expect(page.locator("#inspector")).to_contain_text("可免费移动")
        start = time.monotonic()
        world_click(page, 3, 2)
        if not reduced:
            expect(page.locator("#board")).to_have_attribute("data-motion", "move")
        expect(page.locator("#inspector")).to_contain_text("已免费移动")
        assert reduced or time.monotonic() - start >= .8
        expect(page.locator("#ap")).to_contain_text("3 / 3")
        page.locator(".tactic-hand-card").filter(has_text="进击").first.click()
        page.locator('[data-card-target="u5"]').click()
        if not reduced:
            expect(page.locator("#board")).to_have_attribute("data-motion", "attack")
            expect(page.locator(".battle-number.damage")).to_have_text("−1")
        expect(page.locator("#ap")).to_contain_text("2 / 3")
        page.locator(".tactic-hand-card").filter(has_text="坚守").first.click()
        page.locator('[data-card-target="u2"]').click()
        expect(page.locator("#ap")).to_contain_text("1 / 3")
        expect(page.locator("#inspector")).to_contain_text("格挡 4")
        page.locator('[data-select-unit="u1"]').click()
        expect(page.locator("#ap")).to_contain_text("3 / 3")
        expect(page.locator(".tactic-hand-card")).to_have_count(5)
        battle_id = page.evaluate("localStorage.getItem('island-battle')")
        for turn in range(2, 5):
            page.locator("#end").click()
            expect(page.locator("#turn")).to_have_text(str(turn).zfill(2), timeout=30000)
            expect(page.locator("body")).not_to_have_class("busy", timeout=30000)
        saved = page.request.get(url + "/api/battles/" + battle_id).json()
        assert any(e["action"] == "reshuffle" for e in saved["events"])
        assert not any(e["action"] == "fatigue" for e in saved["events"])
        assert all(len(u["hand"]) == 5 and u["ap"] == 3 for u in saved["state"]["units"] if u["side"] == "player")
        page.reload()
        expect(page.locator("#turn")).to_have_text("04")
        assert page.evaluate("localStorage.getItem('island-battle')") == battle_id
        assert page.request.get(url + "/api/battles/" + battle_id + "/replay").json()["verified"]
        page.screenshot(path=str(ROOT / "data" / ("squad-reduced.png" if reduced else "squad-desktop.png")), full_page=True)
        page.set_viewport_size({"width": 390, "height": 844})
        page.locator('.nav[data-page="decks"]').click()
        page.locator('[data-edit="squad_starter"]').last.click()
        expect(page.locator(".squad-columns")).to_be_visible()
        dimensions = page.evaluate("({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,dialog:document.querySelector('#dialog').clientWidth,dialogScroll:document.querySelector('#dialog').scrollWidth})")
        assert dimensions["scroll"] <= dimensions["width"] + 1, dimensions
        assert dimensions["dialogScroll"] <= dimensions["dialog"] + 1, dimensions
        page.screenshot(path=str(ROOT / "data" / "squad-mobile.png"), full_page=True)
        page.locator("#close-dialog").click()
        page.set_viewport_size({"width": 1440, "height": 1080})
        page.locator('[data-kind="tactics"]').click()
        page.locator("#create-content").click()
        tactic_name = "验收行动卡" + str(time.time_ns())[-8:]
        page.locator('[name="name"]').fill(tactic_name)
        page.locator('[name="cost"]').fill("2")
        page.locator('[name="power"]').fill("5")
        expect(page.locator("#tactic-preview")).to_contain_text(tactic_name + " · 2 AP")
        page.locator("#gui-save").click()
        expect(page.locator("#dialog")).not_to_be_visible()
        tactic = next(c for c in page.request.get(url + "/api/content/tactics").json() if c["name"] == tactic_name)
        assert (tactic["cost"], tactic["power"], tactic["kind"]) == (2, 5, "strike")
        assert not errors, errors
        browser.close()
        print("PASS: per-unit deck editing, independent AP, move and card animations, turn/recycle, save/replay, mobile", "reduced motion" if reduced else "")


if __name__ == "__main__":
    main()
