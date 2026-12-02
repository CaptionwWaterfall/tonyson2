"""Optional real-browser integration check; requires local Playwright + Chrome.

Start `python3 main.py --db /tmp/island-browser.db serve --port 8001`,
then run `python3 tests/browser_smoke.py http://127.0.0.1:8001`.
All interactions use the UI. Network requests below only read persisted evidence.
"""
import json
import math
import sys
import time
from pathlib import Path
from playwright.sync_api import sync_playwright, expect


def world_click(page, x, z, height=0.08):
    """Click a world coordinate in the default orthographic camera."""
    board = page.locator("#board")
    board.scroll_into_view_if_needed()
    box = board.bounding_box()
    width, h = box["width"], box["height"]
    aspect = width / h
    span = max(8.2, 8 / aspect + 2.3)
    # Camera direction (3,11,10), lookAt (3.5,0,2.5).
    norm = math.sqrt(230)
    zaxis = (3/norm, 11/norm, 10/norm)
    normx = math.sqrt(109)
    xaxis = (10/normx, 0, -3/normx)
    yaxis = (-33/(norm*normx), 109/(norm*normx), -110/(norm*normx))
    rel = (x-3.5, height, z-2.5)
    sx = sum(a*b for a,b in zip(rel,xaxis))
    sy = sum(a*b for a,b in zip(rel,yaxis))
    board.click(position={"x":width/2+sx*h/span, "y":h/2-sy*h/span})


def main():
    url = sys.argv[1] if len(sys.argv)>1 else "http://127.0.0.1:8000"
    reduced = "--reduced-motion" in sys.argv
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless=True)
        page = browser.new_page(viewport={"width":1440,"height":1080},device_scale_factor=1,reduced_motion="reduce" if reduced else "no-preference")
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(url)
        expect(page.locator(".card")).to_have_count(5)
        expect(page.locator("#ap")).to_have_text("4 / 4")
        assert page.locator("#board canvas").count() == 1
        page.locator("#draw").click()
        expect(page.locator("#ap")).to_have_text("3 / 4")
        expect(page.locator(".card")).to_have_count(6)
        page.get_by_role("button",name="雾海·澪 LV1 手牌2").click()
        world_click(page,1,2)
        expect(page.locator("#ap")).to_have_text("2 / 4")
        expect(page.locator(".card")).to_have_count(5)
        page.get_by_role("button",name="雾海·澪 LV2 手牌4").click()
        world_click(page,1,2,height=.75)
        expect(page.locator("#ap")).to_have_text("1 / 4")
        expect(page.locator(".card")).to_have_count(4)
        battle_id = page.evaluate("localStorage.getItem('island-battle')")
        persisted = page.request.get(url+"/api/battles/"+battle_id).json()
        unit = next(u for u in persisted["state"]["units"] if u["side"]=="player")
        assert unit["level"] == 2 and unit["hp"] == unit["max_hp"] == 12
        world_click(page,1,2,height=.75)
        before_move = time.monotonic()
        world_click(page,2,2)
        if not reduced:
            expect(page.locator("#board")).to_have_attribute("data-motion","move")
            page.screenshot(path="/tmp/island-moving.png")
        expect(page.locator("#hint")).to_contain_text("移至 (2, 2)")
        if not reduced:
            assert time.monotonic()-before_move >= .4, "Movement skipped its transition"
        page.locator("#end").click()
        expect(page.locator("#turn")).to_have_text("02")
        expect(page.locator("#ap")).to_have_text("4 / 4")
        page.locator("#save").click()
        expect(page.locator("#toast")).to_contain_text("已保存手记")
        page.reload()
        expect(page.locator("#turn")).to_have_text("02")
        assert page.evaluate("localStorage.getItem('island-battle')") == battle_id
        page.screenshot(path="/tmp/island-play-desktop.png",full_page=True)

        page.locator('[data-page="cards"]').click()
        expect(page.locator(".collection-item")).to_have_count(8)
        page.locator('[data-edit="lancer1"]').click()
        description = "浏览器验收：海风中的守望者。"
        page.locator('#unit-form [name="description"]').fill(description)
        page.get_by_role("button",name="保存档案 →").click()
        expect(page.locator("#dialog")).not_to_be_visible()
        assert page.request.get(url+"/api/content/cards/lancer1").json()["description"] == description
        page.locator('[data-page="modules"]').click()
        page.locator('[data-paint="west"]').click()
        page.locator('[data-brush="forest"]').click()
        page.locator('[data-cell="6"]').click()
        page.locator("#save-map").click()
        expect(page.locator("#dialog")).not_to_be_visible()
        module = page.request.get(url+"/api/content/modules/west").json()
        assert module["cells"][6]["terrain_id"] == "forest"
        page.locator('[data-page="lab"]').click()
        page.locator('input[name="games"]').fill("3")
        page.get_by_role("button",name="开始演习 →").click()
        expect(page.locator("#sim-results .stats")).to_be_visible(timeout=30000)
        expect(page.locator("#sim-results tbody tr")).to_have_count(3)
        page.locator('[data-page="battle"]').click()
        page.locator("#open-saves").click()
        page.locator('[data-replay="'+battle_id+'"]').click()
        expect(page.locator("#dialog-title")).to_contain_text("已通过复算验证")
        page.locator("#close-dialog").click()
        page.set_viewport_size({"width":390,"height":844})
        expect(page.locator("#draw")).to_be_visible()
        overflow = page.evaluate("document.documentElement.scrollWidth > innerWidth")
        assert not overflow, "Mobile viewport has horizontal overflow"
        page.screenshot(path="/tmp/island-play-mobile.png",full_page=True)
        page.set_viewport_size({"width":1440,"height":1080})
        # Finish a real battle entirely via the same visible one-step strategy button.
        seen_seq = page.request.get(url+"/api/battles/"+battle_id).json()["events"][-1]["seq"]
        damage_checked = False
        for _ in range(180):
            if page.locator("#battle-result").is_visible():
                break
            with page.expect_response(lambda r: "/auto" in r.url and r.request.method == "POST") as response:
                page.locator("#auto").click()
            assert response.value.status == 200
            result = response.value.json()
            attacks = [e for e in result["events"] if e["seq"] > seen_seq and e["action"] == "attack"]
            seen_seq = result["events"][-1]["seq"]
            if attacks and not damage_checked:
                number = page.locator(".battle-number").first
                expect(number).to_be_visible(timeout=15000)
                assert number.inner_text() == ("MISS" if attacks[0].get("random") and attacks[0]["random"]["miss"] else "−"+str(attacks[0]["damage"]))
                page.screenshot(path="/tmp/island-damage-reduced.png" if reduced else "/tmp/island-damage.png")
                damage_checked = True
            expect(page.locator("body")).not_to_have_class("busy",timeout=30000)
        expect(page.locator("#battle-result")).to_be_visible()
        final = page.request.get(url+"/api/battles/"+battle_id).json()
        assert final["state"]["status"] in ("victory","defeat","draw")
        assert any(e["action"]=="attack" for e in final["events"])
        assert damage_checked
        assert page.request.get(url+"/api/battles/"+battle_id+"/replay").json()["verified"]
        assert not errors, errors
        print(json.dumps({"desktop":"1440x1080","mobile":"390x844","reduced_motion":reduced,"checks":["Three.js", "draw", "summon", "upgrade-full-health", "move", "enemy-turn", "damage-number-matches-event", "save-reload", "card-edit", "terrain-paint", "simulation", "replay", "responsive-no-overflow", "complete-battle-with-attacks"], "final_status":final["state"]["status"],"console_errors":errors},ensure_ascii=False,indent=2))
        browser.close()


if __name__ == "__main__":
    main()
