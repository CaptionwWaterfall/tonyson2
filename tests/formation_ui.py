"""Actual Chrome regression for the standalone, completely embedded game."""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SETUP = """({side=0,hand=['horse','spear','blade'],energy=2,units=[]}={})=>{
 const R=Formation.rules,s=R.create('rush','bastion',42);
 s.side=side;s.players[side].hand=hand;s.players[side].energy=energy;
 s.units=units.map(([card,side,x,z,hp])=>{const c=R.cards[card];return {...R.copy(c),id:'t'+s.nextId++,card,side,x,z,maxHp:c.hp,hp:hp||c.hp,sleep:false,moved:false,attacked:false,equipment:[],bonusMove:0};});
 Formation.start(s);
}"""

with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        headless=True, args=["--allow-file-access-from-files"])
    page = browser.new_page(viewport={"width": 1440, "height": 1000})
    page.add_init_script("""(()=>{
      window.__formationAudio=[];window.__formationTones=0;
      const Native=window.AudioContext;
      window.AudioContext=class extends Native{
        constructor(...args){super(...args);window.__formationAudio.push(this);}
        createOscillator(){window.__formationTones++;return super.createOscillator();}
      };
    })()""")
    errors, network = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda r: network.append(r.url) if r.url.startswith(("http:", "https:")) else None)
    page.goto((ROOT / "群岛战记-阵地卡牌.html").as_uri(), wait_until="load", timeout=120000)
    page.wait_for_function("!!window.Formation")

    def idle():
        page.wait_for_function("!Formation.busy", timeout=12000)

    def setup(**kw):
        page.evaluate(SETUP, kw)
        page.wait_for_timeout(120)

    def label(text, side):
        return page.locator(f'.fc-label[data-side="{side}"]').filter(has_text=text)

    def tile(x, z):
        pos = page.evaluate("([x,z])=>Formation.projectTile(x,z,.05)", [x,z])
        page.mouse.click(pos["x"], pos["y"])

    page.click('[data-deck="tony"]')
    if page.locator("#fc-audio").inner_text() == "音效关":
        page.click("#fc-audio")
    page.wait_for_function("__formationAudio.length && __formationAudio[0].state==='running'")
    assert page.evaluate("Formation.world.tiles.size") == 36
    assert page.evaluate("Formation.state.players[0].hand.length") == 3
    # Preview is independent from playing, including while cards cannot be played.
    setup(energy=0)
    old = page.evaluate("Formation.state")
    page.locator('[data-preview="horse"]').first.click()
    assert page.locator(".fc-preview[open] .fc-art").is_visible()
    assert page.evaluate("Formation.state") == old
    page.locator(".fc-preview[open] .fc-close").click()
    label("供能井", 0).click()
    page.click("#fc-produce")
    idle()
    assert page.locator(".fc-energy .fc-token").count() == 1
    assert page.evaluate("__formationTones") > 3  # Ambience plus the distinct production cue.
    page.click('[data-card="0"]')
    tile(1, 4)
    idle()
    assert page.evaluate("Formation.state.units.length") == 1
    # Enemy production runs once without a confirmation.
    page.click("#fc-end")
    idle()
    page.click("#fc-end")
    idle()
    assert page.locator(".fc-confirm[open]").count() == 0
    assert page.evaluate("Formation.state.players[1].energy") == 1
    page.wait_for_timeout(1100)
    assert page.evaluate("Formation.state.players[1].energy") == 1
    assert not page.evaluate("Formation.auto")
    # Enemy skill: its actual damage, paid cost and one-use flag appear only once.
    setup(side=1, hand=[], units=[["bow",1,0,1],["horse",0,0,3]])
    # Mark attack used so the next decision is the separate skill.
    page.evaluate("()=>{const s=Formation.state;s.units[0].attacked=true;s.structures[1].produced=true;Formation.start(s)}")
    old = page.evaluate("Formation.state")
    page.click("#fc-end")
    assert page.locator(".fc-confirm[open]").is_visible()
    assert page.evaluate("Formation.state.units") == old["units"]
    assert "精准射击" in page.locator(".fc-confirm").inner_text()
    page.keyboard.press("Escape")
    assert page.locator(".fc-confirm[open]").is_visible()
    page.mouse.click(4,4)
    assert page.locator(".fc-confirm[open]").is_visible()
    page.reload(wait_until="load")
    page.wait_for_function("!!window.Formation")
    page.click("#fc-resume")
    assert page.locator(".fc-confirm[open]").is_visible()
    assert page.evaluate("Formation.state.players")==old["players"]
    assert page.evaluate("Formation.state.units")==old["units"]
    page.click("#fc-confirm-effect")
    page.wait_for_selector(".fc-float.damage")
    assert page.locator(".fc-float.damage").count() == 1
    page.screenshot(path="/tmp/formation-hit-polish.png")
    idle()
    assert page.evaluate("Formation.state.units[1].hp") == 2
    assert page.evaluate("Formation.state.players[1].energy") == 1
    assert page.evaluate("Formation.state.units[0].skillUsed")
    # Auto, pause and single-step; an independent effect interrupts autoplay.
    setup(side=1,hand=["blade"],energy=0,units=[["horse",1,2,1]])
    page.click("#fc-auto")
    page.wait_for_selector(".fc-confirm[open]")
    assert page.evaluate("Formation.state.players[1].energy") == 1  # Production resolved; equipment has not spent it.
    page.click("#fc-confirm-effect")
    idle()
    page.click("#fc-auto")
    assert not page.evaluate("Formation.auto")
    old = page.evaluate("Formation.state")
    page.wait_for_timeout(1300)
    assert page.evaluate("Formation.state") == old
    page.click("#fc-end")
    idle()
    assert page.evaluate("Formation.state.units.length") == 1
    old = page.evaluate("Formation.state")
    page.wait_for_timeout(1300)
    assert page.evaluate("Formation.state") == old
    # Direct move and attack highlights coexist; full report survives animation.
    setup(units=[["horse",0,2,3],["spear",1,2,2],["spear",1,1,2]], energy=5)
    label("突击骑兵", 0).click()
    colors = page.evaluate("Array.from(new Set(Formation.world.highlightGroup.children.map(o=>o.material.color.getHexString())))")
    assert "58d982" in colors and "f25b62" in colors
    assert not page.locator("#fc-move,#fc-attack").count()
    label("枪兵", 1).filter(has_text="5").first.click()
    idle()
    assert page.evaluate("Formation.state.units[1].hp") == 3  # Three attack minus one armor.
    page.click("#fc-history")
    assert "防御 1" in page.locator("dialog[open]").inner_text()
    assert "5→3" in page.locator("dialog[open]").inner_text()
    page.locator("dialog[open] .fc-close").click()
    tile(3, 3)
    idle()
    assert page.evaluate("Formation.state.units[0].x") == 3
    # An eligible facility stays a legal repair target even though it can produce.
    setup(hand=["repair"], energy=0)
    page.evaluate("()=>{const s=Formation.state;s.structures[0].hp=1;Formation.start(s)}")
    page.click('[data-card="0"]')
    label("供能井", 0).click()
    idle()
    assert page.evaluate("Formation.state.structures[0].hp") == 5
    assert page.evaluate("Formation.state.players[0].hand.length") == 1
    # Ground trap is announced before movement, then resolves damage and removal.
    setup(units=[["horse",0,0,4]], energy=0)
    page.evaluate("()=>{const R=Formation.rules,s=Formation.state;s.structures.push({...R.cards.trap,id:'ui-trap',card:'trap',side:1,x:0,z:3,hp:1});Formation.start(s)}")
    label("突击骑兵", 0).click()
    tile(0, 3)
    assert page.locator(".fc-route[open]").is_visible()
    page.click('[data-trap-action="move"]')
    assert page.locator(".fc-confirm[open]").is_visible()
    assert page.evaluate("Formation.state.units[0].z") == 4
    assert page.evaluate("Formation.state.units[0].hp") == 4
    page.click("#fc-confirm-effect")
    idle()
    assert page.evaluate("Formation.state.units[0].z") == 3
    assert page.evaluate("Formation.state.units[0].hp") == 1
    assert not page.evaluate("Formation.state.structures.some(u=>u.id==='ui-trap')")
    # Base hit and terminal state, reduced-motion playback.
    setup(units=[["horse",0,3,1]])
    page.evaluate("()=>{const s=Formation.state;s.bases[1].hp=2;Formation.start(s)}")
    page.click("#fc-motion")
    label("突击骑兵", 0).click()
    label("敌方基地", 1).click()
    idle()
    assert page.evaluate("Formation.state.winner") == 0
    assert page.locator("#fc-end").is_disabled()
    # Piles show separate source sections and images, previews never take cards.
    setup()
    page.click("#fc-piles")
    old = page.evaluate("Formation.state")
    page.locator("dialog[open] [data-preview]").first.click()
    assert page.evaluate("Formation.state") == old
    page.locator(".fc-preview .fc-close").click()
    page.locator("dialog[open] button").first.click()
    # Keyboard can select a unit without a pointer.
    setup(units=[["horse",0,2,3]])
    page.focus("#fc-keyboard")
    page.keyboard.press("Enter")
    assert "突击骑兵" in page.locator(".fc-sidebar h2").inner_text()
    assert page.locator("#fc-keyboard").evaluate("(e)=>e===document.activeElement")
    # Actual narrow-screen click, modal and overflow validation.
    page.set_viewport_size({"width":390,"height":844})
    setup(units=[["bow",0,0,4],["horse",1,0,2]])
    label("弓兵", 0).click()
    assert page.locator("#fc-skill").evaluate("(e)=>e.getBoundingClientRect().bottom<=document.querySelector('.fc-sidebar').getBoundingClientRect().bottom")
    page.click("#fc-skill")
    label("突击骑兵", 1).click()
    idle()
    assert page.evaluate("Formation.state.units[1].hp") == 2
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    page.locator('[data-preview="horse"]').first.click()
    assert page.locator(".fc-preview[open]").is_visible()
    page.locator(".fc-preview .fc-close").click()
    page.screenshot(path="/tmp/formation-mobile-polish.png")
    assert page.evaluate("Array.from(document.querySelectorAll('.fc-art')).every(i=>i.complete&&i.naturalWidth>0)")
    assert not network, network
    assert not errors, errors
    print(json.dumps({"passed":True,"errors":errors,"external_requests":network,"desktop":"1440×1000","mobile":"390×844"},ensure_ascii=False))
    browser.close()
