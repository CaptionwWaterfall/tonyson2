"""Difficulty selection, persistence and real Chrome AI behavior."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json

ROOT = Path(__file__).resolve().parents[1]
with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        headless=True, args=["--allow-file-access-from-files"])
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto((ROOT / "群岛战记-阵地卡牌.html").as_uri(), timeout=120000)
    page.wait_for_function("!!window.Formation")
    assert page.locator("#fc-ai-difficulty option").all_text_contents() == ["弱智", "普通", "逆天"]
    page.select_option("#fc-ai-difficulty", "extreme")
    assert "手牌" not in page.locator("#fc-ai-description").inner_text()
    page.reload()
    page.wait_for_function("!!window.Formation")
    assert page.locator("#fc-ai-difficulty").input_value() == "extreme"
    page.click('[data-deck="bastion"]')
    assert page.evaluate("Formation.state.aiDifficulty") == "extreme"
    assert page.locator("#fc-difficulty").inner_text() == "AI · 逆天"
    assert "读取你的手牌" not in page.locator("#formation").inner_text()
    page.click("#fc-difficulty")
    assert page.locator('[data-difficulty="extreme"]').get_attribute("aria-pressed") == "true"
    assert "手牌" not in page.locator('[data-difficulty="extreme"]').inner_text()
    page.click('[data-difficulty="weak"]')
    assert page.evaluate("Formation.state.aiDifficulty") == "weak"
    assert page.evaluate("JSON.parse(localStorage.getItem('island-formation-v2')).aiDifficulty") == "weak"
    page.reload()
    page.wait_for_function("!!window.Formation")
    page.click("#fc-resume")
    assert page.evaluate("Formation.state.aiDifficulty") == "weak"
    page.click("#fc-difficulty")
    page.click('[data-difficulty="normal"]')
    assert page.evaluate("Formation.state.aiDifficulty") == "normal"

    # Real UI takes the engine's searched equipment -> lethal attack sequence.
    page.evaluate("""()=>{
      const R=Formation.rules,s=R.create('rush','bastion',42);s.side=1;s.aiDifficulty='normal';
      s.structures.forEach(u=>u.produced=true);s.players[1].hand=['blade'];s.players[1].energy=1;
      s.units=[['bow',1,0,1,3],['horse',0,0,3,3]].map(([card,side,x,z,hp])=>{
        const c=R.cards[card];return {...R.copy(c),card,id:'test'+s.nextId++,side,x,z,hp,maxHp:c.hp,
          equipment:[],sleep:false,moved:false,attacked:false,bonusMove:0};
      });Formation.start(s);
    }""")
    page.click("#fc-end")
    page.wait_for_selector(".fc-confirm")
    assert page.evaluate("Formation.state.players[1].hand[0]") == "blade"
    page.locator(".fc-confirm button").filter(has_text="确定").first.click()
    page.wait_for_function("!Formation.busy")
    assert page.evaluate("Formation.state.units[0].atk") == 3
    page.click("#fc-end")
    page.wait_for_function("!Formation.busy")
    assert page.evaluate("Formation.state.units.every(u=>u.side===1)")

    # Difficulty disclosure and dialog remain within each viewport.
    sizes = [(1440, 900), (1280, 720), (390, 844), (360, 640), (844, 390)]
    for width, height in sizes:
        page.set_viewport_size({"width": width, "height": height})
        page.click("#fc-difficulty")
        page.click('[data-difficulty="extreme"]')
        assert "读取你的手牌" not in page.locator("#formation").inner_text()
        page.wait_for_timeout(150)
        assert page.locator("#fc-difficulty").evaluate("""e=>{
          const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;
        }"""), (width, height)
        page.click("#fc-difficulty")
        assert page.locator(".fc-difficulty-dialog").evaluate("""e=>{
          const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;
        }"""), (width, height)
        page.click("[data-close]")
    page.set_viewport_size({"width": 1440, "height": 900})
    page.screenshot(path="/tmp/formation-ai-desktop.png")
    page.click("#fc-new")
    page.set_viewport_size({"width": 360, "height": 640})
    assert page.locator("#fc-ai-difficulty").is_visible()
    assert page.locator("#fc-ai-difficulty").evaluate("e=>e.getBoundingClientRect().right<=innerWidth")
    page.screenshot(path="/tmp/formation-ai-menu-mobile.png")
    assert not errors, errors
    print(json.dumps({"passed": True, "saved_difficulty": True, "searched_combo": True,
                      "viewports": sizes, "errors": errors}))
    browser.close()
