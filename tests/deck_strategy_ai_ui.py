"""Real Chrome verifies autonomous deck combinations without confirmation clicks."""
from pathlib import Path
import json
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        headless=True)
    page = browser.new_page(viewport={"width": 1440, "height": 1000})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto("http://127.0.0.1:8000/群岛战记-阵地卡牌.html?v=deck-strategy-verification")
    page.wait_for_function("!!window.Formation")
    page.evaluate("""()=>{
      const R=Formation.rules,s=R.create('silica','tony',42);
      s.side=1;s.aiDifficulty='normal';s.structures=[];s.units=[];
      s.players.forEach(p=>{p.hand=[];p.deck=[];p.energy=3;p.openingRedraw=false;});
      s.players[1].hand=['tony_launch','tony_infantry1','tony_knife'];
      s.bases[0].hp=4;Formation.start(s);
    }""")
    page.wait_for_function("Formation.state.winner===1", timeout=30000)
    tony = page.evaluate("""()=>({
      winner:Formation.state.winner,
      pending:!!Formation.state.pending,
      dialogs:document.querySelectorAll('dialog[open]').length,
      log:Formation.state.log.map(l=>l.text),
      strategy:document.querySelector('#fc-difficulty').title
    })""")
    assert not tony["pending"] and tony["dialogs"] == 0
    assert "弹射突击" in tony["strategy"]
    assert any("弹射：" in line for line in tony["log"])
    assert any("伤害 4" in line for line in tony["log"])
    page.evaluate("""()=>{
      const R=Formation.rules,s=R.create('tony','silica',91);
      s.side=1;s.aiDifficulty='normal';s.structures=[];s.units=[];
      s.players.forEach(p=>{p.hand=[];p.deck=[];p.energy=2;p.openingRedraw=false;});
      s.players[1].hand=['silica_outpost','silica_ally'];
      for(const [card,side,x,z]of [
        ['silica_archer1',1,0,1],['silica_archer2',1,2,1],['tony_infantry3',0,0,2]
      ]){
        const c=R.cards[card];
        s.units.push({...R.copy(c),card,id:'browser'+s.nextId++,side,x,z,
          maxHp:c.hp,hp:c.hp,equipment:[],sleep:false,moved:false,attacked:false,bonusMove:0});
      }
      Formation.start(s);
    }""")
    page.wait_for_function("Formation.state.side===0&&!Formation.busy", timeout=30000)
    silica = page.evaluate("""()=>({
      ally:Formation.state.units.some(u=>u.card==='silica_ally'),
      protected:Formation.state.units.some(u=>u.side===1&&Formation.rules.protection(Formation.state,u)),
      pending:!!Formation.state.pending,
      dialogs:document.querySelectorAll('dialog[open]').length,
      log:Formation.state.log.map(l=>l.text),
      strategy:document.querySelector('#fc-difficulty').title
    })""")
    assert any("同盟弓兵 进入" in line for line in silica["log"])
    assert any("高地哨站 → " in line and "弓兵" in line for line in silica["log"])
    assert not silica["pending"] and silica["dialogs"] == 0
    assert "掩护齐射" in silica["strategy"]
    assert not errors, errors
    result = {"tony": tony, "silica": silica, "pageErrors": errors, "passed": True}
    out = ROOT / "reports/deck-ai/browser.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
    print("PASS autonomous Tony launch/knife/lethal and Silica outpost/alliance; no dialogs or page errors")
    browser.close()
