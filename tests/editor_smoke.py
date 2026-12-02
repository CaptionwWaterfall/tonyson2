"""Visual editor acceptance. Run against an isolated server/database.

All writes use visible UI controls and native mouse/keyboard events.
HTTP GETs only verify persistence. Requires Playwright and macOS Chrome.
"""
import json
import sys
import time
from playwright.sync_api import sync_playwright, expect


def main():
    url = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8002"
    suffix = str(time.time_ns())[-8:]
    with sync_playwright() as p:
        browser = p.chromium.launch(
            executable_path="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
            headless=True,
        )
        page = browser.new_page(viewport={"width":1440, "height":1080})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(url)
        expect(page.locator(".tactic-hand-card")).to_have_count(5)
        page.locator('[data-page="cards"]').click()

        def tab(kind):
            page.locator(f'[data-kind="{kind}"]').click()

        def edit(ident):
            page.locator(f'[data-edit="{ident}"]').first.click()

        def cell(x, y):
            return page.locator(f'#paint-grid [data-x="{x}"][data-y="{y}"]')

        def drag(a, b):
            a.scroll_into_view_if_needed()
            start, end = a.bounding_box(), b.bounding_box()
            page.mouse.move(start["x"] + start["width"]/2, start["y"] + start["height"]/2)
            page.mouse.down()
            page.mouse.move(end["x"] + end["width"]/2, end["y"] + end["height"]/2, steps=12)
            page.mouse.up()

        def save(kind):
            button = "#save-map" if kind == "map" else "#gui-save"
            with page.expect_response(lambda r: r.request.method == "POST" and "/api/" in r.url) as response:
                page.locator(button).click()
            assert response.value.ok, response.value.text()
            expect(page.locator("#dialog")).not_to_be_visible()
            return response.value.json()

        def content(kind):
            return page.request.get(url + "/api/content").json()[kind]

        def mobile_shot(name):
            page.set_viewport_size({"width":390, "height":844})
            assert not page.evaluate("document.documentElement.scrollWidth > innerWidth"), name
            assert page.locator("#dialog").evaluate("(e)=>e.scrollWidth<=e.clientWidth+1"), name+" dialog overflow"
            if name == "deck":
                rows = page.locator(".deck-rows").bounding_box()
                footer = page.locator(".visual-editor-footer").bounding_box()
                assert rows["y"] + rows["height"] <= footer["y"], "Deck list extends behind footer"
            page.screenshot(path="/tmp/island-editor-"+name+"-mobile.png")
            page.set_viewport_size({"width":1440, "height":1080})

        # Unit and enemy forms: preview, artwork, skill construction and save.
        for kind in ("cards", "enemies"):
            tab(kind)
            page.locator("#create-content").click()
            name = "验收角色"+kind+suffix
            page.locator('[name="name"]').fill(name)
            page.locator('[name="attack"]').fill("7")
            page.locator('[name="troop"]').select_option("flying")
            page.locator('[name="art"]').last.check()
            page.locator("#add-skill").click()
            page.locator('[data-skill="name"]').fill("潮声治疗")
            page.locator('[data-skill="power"]').fill("6")
            expect(page.locator("#unit-preview")).to_contain_text("潮声治疗")
            expect(page.locator("#unit-preview")).to_contain_text(name)
            page.screenshot(path="/tmp/island-editor-"+kind+".png")
            mobile_shot(kind)
            save("definition")
            saved = next(v for v in content(kind) if v["name"] == name)
            assert saved["attack"] == 7 and saved["skills"][0]["power"] == 6

        tab("terrains")
        page.locator("#create-content").click()
        page.locator('[name="name"]').fill("验收地形"+suffix)
        page.locator('[name="defense"]').fill("3")
        page.locator('[name="passable"]').select_option("false")
        page.locator('[name="flying_passable"]').select_option("true")
        expect(page.locator("#terrain-preview")).to_contain_text("地面不可通行")
        page.screenshot(path="/tmp/island-editor-terrain.png")
        mobile_shot("terrain")
        save("definition")
        terrain = next(t for t in content("terrains") if t["name"] == "验收地形"+suffix)
        assert not terrain["passable"] and terrain["effects"] == {"defense":3, "flying_passable":True}

        # Blank footprint, sized brush, continuous strokes, erasing and history.
        tab("modules")
        page.locator("#create-content").click()
        expect(page.locator('[data-terrain="void"]')).to_have_count(64)
        page.locator('[data-tool="settings"]').click()
        page.locator('[name="name"]').fill("验收岛屿"+suffix)
        page.locator('[name="width"]').fill("4")
        page.locator('[name="height"]').fill("4")
        page.locator('#map-settings button').click()
        page.locator('[data-tool="terrain"]').click()
        page.locator('[data-brush="forest"]').click()
        cell(1,1).click()
        expect(cell(1,1)).to_have_attribute("data-terrain", "void")
        page.locator('[data-brush="white"]').click()
        page.locator('[data-size="3"]').click()
        cell(1,1).click()
        expect(page.locator('[data-terrain="white"]')).to_have_count(9)
        page.locator('[data-size="1"]').click()
        page.locator('[data-brush="forest"]').click()
        drag(cell(0,0), cell(2,0))
        expect(page.locator('[data-terrain="forest"]')).to_have_count(3)
        page.locator("#map-undo").click()
        expect(page.locator('[data-terrain="white"]')).to_have_count(9)
        page.locator("#map-redo").click()
        page.locator('[data-brush="void"]').click()
        cell(1,1).click()
        expect(cell(1,1)).to_have_attribute("data-terrain", "void")
        page.locator("#map-undo").click()
        page.locator('[data-brush="hill"]').click()
        cell(2,2).focus()
        page.keyboard.press("Enter")
        expect(cell(2,2)).to_be_focused()
        expect(cell(2,2)).to_have_attribute("data-terrain", "hill")
        page.keyboard.press("ArrowLeft")
        expect(cell(1,2)).to_be_focused()
        page.screenshot(path="/tmp/island-editor-map.png")
        mobile_shot("map")
        save("map")
        module = next(m for m in content("modules") if m["name"] == "验收岛屿"+suffix)
        assert len(module["cells"]) == 9 and module["width"] == 4
        edit(module["id"])
        expect(page.locator('[data-terrain="forest"]')).to_have_count(3)
        page.locator('[data-tool="settings"]').click()
        page.locator('[name="name"]').fill("验收岛屿"+suffix+"已编辑")
        page.locator("#close-dialog").click()
        expect(page.locator("#map-discard")).to_be_visible()
        save("map")
        module = next(m for m in content("modules") if m["id"] == module["id"])
        assert module["name"].endswith("已编辑")
        edit(module["id"])
        page.locator("#close-dialog").click()

        # New level: visual module layout, markers, wave stacking and module drag.
        tab("levels")
        page.locator("#create-content").click()
        page.locator(f'[data-module="{module["id"]}"]').click()
        cell(0,0).click()
        page.locator('[data-module="west"]').click()
        cell(5,0).click()
        page.locator('[data-tool="deploy"]').click()
        for tool, pos in (("base",(0,0)), ("enemy_base",(6,0)), ("summon",(1,0))):
            page.locator(f'[data-deploy="{tool}"]').click()
            cell(*pos).click()
        page.locator('[data-enemy="enemy_archer"]').click()
        cell(2,1).click()
        page.locator("#spawn-wave").fill("2")
        page.locator("#spawn-wave").press("Tab")
        page.locator('[data-enemy="enemy_flying"]').click()
        cell(2,1).click()
        expect(page.locator("[data-select-spawn]")).to_have_count(2)
        page.locator('#spawn-form [name="turn"]').fill("4")
        page.locator('#spawn-form [name="after_wave"]').fill("1")
        page.locator('#spawn-form [name="behavior"]').select_option("guard")
        page.locator('[data-tool="layout"]').click()
        drag(cell(0,0), cell(0,1))
        expect(cell(0,1)).to_have_class(__import__("re").compile("player-base"))
        page.locator('[data-tool="settings"]').click()
        page.locator('[name="name"]').fill("验收关卡"+suffix)
        page.locator('[name="initial_hand"]').fill("4")
        page.locator('[name="flying_miss"]').fill("20")
        page.locator('#map-settings button').click()
        page.locator('[data-tool="deploy"]').click()
        page.screenshot(path="/tmp/island-editor-level.png")
        mobile_shot("level")
        save("map")
        level = next(l for l in content("levels") if l["name"] == "验收关卡"+suffix)
        assert level["config"]["base_position"] == [0,1]
        assert level["config"]["summon_cells"] == [[1,1]]
        assert level["config"]["initial_hand"] == 4 and level["config"]["flying_miss"] == .2
        assert len(level["spawns"]) == 2
        assert all(s["y"] == 2 for s in level["spawns"])
        assert next(s for s in level["spawns"] if s["wave"] == 2)["trigger"] == {"turn":4, "after_wave":1}

        # Click both ends, configure direction, relocate, and save a connection.
        tab("connections")
        page.locator("#create-content").click()
        page.locator("#link-context").select_option(level["id"])
        page.locator("#new-link").click()
        cell(0,1).click()
        cell(6,0).click()
        page.locator('#link-form [name="name"]').fill("验收渡口"+suffix)
        page.locator('#link-form [name="kind"]').select_option("bridge")
        page.locator('#link-form [name="bidirectional"]').select_option("false")
        page.locator("#relink").click()
        cell(1,1).click()
        cell(7,0).click()
        page.screenshot(path="/tmp/island-editor-connection.png")
        mobile_shot("connection")
        save("map")
        link = next(c for c in content("connections") if c["name"] == "验收渡口"+suffix)
        assert not link["bidirectional"] and link["kind"] == "bridge"
        assert link["x"] == 1 and link["target_x"] == 2

        # Search, filters, native HTML drag both ways, keyboard and capacity.
        tab("decks")
        edit("starter")
        page.locator('[data-minus="lancer1"]').click()
        expect(page.locator("#deck-total")).to_have_text("29")
        page.locator("#deck-search").fill("完全没有此卡")
        expect(page.locator("#clear-card-search")).to_be_visible()
        page.locator("#clear-card-search").click()
        page.locator("#deck-search").fill("潮息")
        expect(page.locator('[data-pool-card="flying1"]')).to_be_visible()
        page.locator("#deck-search").fill("")
        page.locator("#deck-troop").select_option("lancer")
        page.locator("#deck-level").select_option("1")
        expect(page.locator("[data-pool-card]")).to_have_count(1)
        page.locator('[data-pool-card="lancer1"]').drag_to(page.locator(".deck-drop-hint"))
        expect(page.locator("#deck-total")).to_have_text("30")
        page.locator('[data-deck-card="lancer1"]').drag_to(page.locator("#deck-search"))
        expect(page.locator("#deck-total")).to_have_text("29")
        page.locator("#gui-save").click()
        expect(page.locator("#editor-message")).to_contain_text("当前 29 张")
        page.locator('[data-pool-card="lancer1"]').focus()
        page.keyboard.press("Enter")
        expect(page.locator("#deck-total")).to_have_text("30")
        page.locator("#deck-troop").select_option("all")
        page.locator("#deck-level").select_option("all")
        page.screenshot(path="/tmp/island-editor-deck.png")
        mobile_shot("deck")
        save("definition")
        deck = next(d for d in content("decks") if d["id"] == "starter")
        assert sum(c["count"] for c in deck["cards"]) == 30
        assert not errors, errors
        print(json.dumps({"editors":7,"checks":["live-preview","search-and-filters","native-drag-both-directions","deck-capacity","sparse-white-footprint","continuous-brush","undo-redo","keyboard-map","module-drag-with-markers","stacked-waves","visual-link-endpoints","save-reload","mobile-overflow"],"console_errors":errors},ensure_ascii=False))
        browser.close()


if __name__ == "__main__":
    main()
