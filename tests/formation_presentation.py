"""Duel presentation contracts: timing, refresh, device layouts and sound output."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json
import struct
import wave

ROOT=Path(__file__).resolve().parents[1]
SETUP="""({hand=['horse','spear','heal','blade','road'],units=[],energy=4}={})=>{
 const R=Formation.rules,s=R.create('rush','bastion',42);
 s.players[0].hand=hand;s.players[0].energy=energy;
 s.units=units.map(([card,side,x,z,hp])=>({...R.copy(R.cards[card]),card,id:'u'+s.nextId++,side,x,z,maxHp:R.cards[card].hp,hp:hp||R.cards[card].hp,sleep:false,moved:false,attacked:false,equipment:[],bonusMove:0}));
 Formation.start(s);
}"""

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
                             headless=True,args=["--allow-file-access-from-files"])
    page=browser.new_page(viewport={"width":1440,"height":900})
    errors,network=[],[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.on("request",lambda r:network.append(r.url) if r.url.startswith(("http:","https:")) else None)
    page.goto((ROOT/"群岛战记-阵地卡牌.html").as_uri(),timeout=120000)
    page.wait_for_function("!!window.Formation")
    page.screenshot(path="/tmp/formation-duel-menu.png")
    page.click('[data-deck="rush"]')
    page.wait_for_function("Formation.audio.ctx.state==='running'")

    def setup(**kw):
        page.evaluate(SETUP,kw)
        page.wait_for_timeout(150)

    def idle():
        page.wait_for_function("!Formation.busy",timeout=15000)

    def tile(x,z):
        pos=page.evaluate("([x,z])=>Formation.projectTile(x,z,.05)",[x,z])
        page.mouse.click(pos["x"],pos["y"])

    def label(name,side):
        return page.locator(f'.fc-label[data-side="{side}"]').filter(has_text=name)

    # Summon pays once. Refresh halfway through the reveal resumes the committed state.
    setup(hand=["horse"],energy=2)
    page.click('[data-card="0"]')
    tile(1,6)
    page.wait_for_selector(".fc-cinematic-card")
    page.wait_for_timeout(220)
    assert page.locator(".fc-cinematic-card img").evaluate("(i)=>i.complete&&i.naturalWidth>0")
    assert page.locator("#fc-end").is_disabled()
    assert page.locator('.fc-label').filter(has_text="突击骑兵").count()==0
    assert page.evaluate("Formation.state.players[0].energy")==0
    committed=page.evaluate("Formation.state")
    page.screenshot(path="/tmp/formation-duel-summon.png")
    page.reload(wait_until="load")
    page.wait_for_function("!!window.Formation")
    page.click("#fc-resume")
    assert page.evaluate("Formation.state")==committed
    assert page.locator(".fc-cinematic-card").count()==0
    page.locator('.fc-label').filter(has_text="突击骑兵").wait_for(state="visible")
    assert page.locator('.fc-label').filter(has_text="突击骑兵").count()==1

    # A visible hit has anticipation; HP and damage digits wait until contact.
    setup(units=[["horse",0,2,3],["spear",1,2,2]])
    label("突击骑兵",0).click()
    label("枪兵",1).click()
    page.wait_for_timeout(130)
    assert "♥5" in label("枪兵",1).inner_text()
    assert page.locator(".fc-float.damage").count()==0
    assert page.evaluate("Formation.state.units[1].hp")==3
    page.wait_for_selector(".fc-float.damage")
    assert page.locator(".fc-float.damage").inner_text()=="−2"
    assert "♥3" in label("枪兵",1).inner_text()
    page.screenshot(path="/tmp/formation-duel-impact.png")
    idle()
    page.wait_for_timeout(1300)
    assert page.locator(".fc-spark-canvas,.fc-hit-slash,.fc-cinematic-card").count()==0

    # Formation sacrifices are reflected once, and the stronger reveal still locks actions.
    setup(hand=[],units=[["horse",0,1,3],["horse",0,1,4]])
    page.click('[data-extra="lance"]')
    page.click('#fc-extra-summon')
    page.locator('[data-sacrifice]').nth(0).click()
    page.locator('[data-sacrifice]').nth(1).click()
    page.click('#fc-extra-confirm')
    page.wait_for_selector(".fc-extra-reveal")
    assert page.evaluate("Formation.state.units.length")==1
    assert page.evaluate("Formation.state.units[0].card")=="lance"
    assert page.locator("#fc-end").is_disabled()
    page.screenshot(path="/tmp/formation-duel-extra.png")
    idle()
    assert page.evaluate("Formation.state.players[0].extra.includes('lance')")==False

    # Healing and resource feedback share the actual rule event, including exact totals.
    setup(hand=["heal"],units=[["spear",0,2,4,2]],energy=0)
    page.click('[data-card="0"]')
    label("枪兵",0).click()
    page.wait_for_selector(".fc-float.heal")
    assert "2→5" in page.locator(".fc-float.heal").inner_text()
    idle()
    label("供能井",0).click()
    page.click("#fc-produce")
    idle()
    assert page.locator(".fc-energy .fc-token").count()==2

    # Public enemy confirmation contains the complete card. It cannot be dismissed by Escape.
    setup()
    page.evaluate("()=>{const s=Formation.state;s.side=1;s.players[1].hand=['grass'];s.structures[1].produced=true;Formation.start(s)}")
    before=page.evaluate("Formation.state")
    page.click("#fc-end")
    assert page.locator(".fc-confirm[open]").is_visible()
    assert page.evaluate("Formation.state.terrain")==before["terrain"]
    assert page.evaluate("Formation.state.players")==before["players"]
    page.wait_for_timeout(350)
    page.screenshot(path="/tmp/formation-duel-confirm.png")
    page.click("#fc-confirm-effect")
    idle()

    # Equipment and turn-limited movement are visible for both sides without opening a menu.
    setup(units=[["horse",0,2,3],["bow",1,4,2]])
    page.evaluate("()=>{const s=Formation.state;s.units[0].equipment=['boots'];s.units[0].bonusMove=1;s.units[1].equipment=['scope'];Formation.start(s)}")
    assert page.locator('.fc-effect-rail[data-side="0"]').is_visible()
    assert page.locator('.fc-effect-rail[data-side="1"]').is_visible()
    assert "行军靴" in page.locator('.fc-effect-rail[data-side="0"]').inner_text()
    assert "本回合" in page.locator('.fc-effect-rail[data-side="0"]').inner_text()
    assert "瞄具" in page.locator('.fc-effect-rail[data-side="1"]').inner_text()

    # No overflow or covered controls; normal and maximum board retain all 48 cells.
    layouts=[]
    for width,height in [(1440,900),(1024,768),(390,844),(844,390),(1920,1080)]:
        page.set_viewport_size({"width":width,"height":height})
        setup(units=[["bow",0,0,4],["horse",1,0,2]])
        label("弓兵",0).click()
        assert page.locator("#fc-skill").is_visible()
        for maximum in [False,True]:
            pressed=page.locator("#fc-board-max").get_attribute("aria-pressed")=="true"
            if maximum!=pressed:
                page.click("#fc-board-max")
            page.wait_for_timeout(200)
            assert page.locator("#fc-skill").is_visible()
            result=page.evaluate("""()=>{
              const r=document.querySelector('#world').getBoundingClientRect();
              const end=document.querySelector('#fc-end').getBoundingClientRect();
              const points=[[-.55,-.55],[5.55,-.55],[-.55,7.55],[5.55,7.55]].map(([x,z])=>Formation.projectTile(x,z,.05));
              return {overflow:document.documentElement.scrollWidth>innerWidth,board:r.toJSON(),
                endVisible:end.right<=innerWidth&&end.bottom<=innerHeight&&end.x>=0&&end.y>=0,
                corners:points.every(p=>p.x>=r.left&&p.x<=r.right&&p.y>=r.top&&p.y<=r.bottom)};
            }""")
            assert not result["overflow"] and result["endVisible"] and result["corners"],(width,height,maximum,result)
            page.screenshot(path=f"/tmp/formation-duel-{width}-{'max' if maximum else 'normal'}.png")
            layouts.append({"width":width,"height":height,"maximum":maximum,"passed":True})
        page.click("#fc-board-max") # return to the normal layout

    # Maximum board still exposes production without opening a separate menu.
    setup(hand=[],energy=0)
    page.click("#fc-board-max")
    label("供能井",0).click()
    assert page.locator("#fc-produce").is_visible()
    page.click("#fc-produce")
    idle()
    assert page.evaluate("Formation.state.players[0].energy")==2
    page.click("#fc-board-max")

    # Reduced motion keeps numbers readable while avoiding flips, camera kicks and bursts.
    page.set_viewport_size({"width":1440,"height":900})
    setup(units=[["horse",0,3,1]])
    page.evaluate("()=>{const s=Formation.state;s.bases[1].hp=2;Formation.start(s)}")
    page.click("#fc-motion")
    label("突击骑兵",0).click()
    label("敌方基地",1).click()
    idle()
    assert page.evaluate("Formation.state.winner")==0
    assert page.locator("#fc-end").is_disabled()
    assert page.locator(".fc-spark-canvas,.fc-cinematic-card").count()==0

    # Render actual sound code offline. Confirm meaningful output and bounded sample peaks.
    sound=page.evaluate("""async()=>{
      const rate=48000,c=new OfflineAudioContext(1,rate*6,rate),a=new Formation.audio.constructor();
      a.ctx=c;a.enabled=true;a.master=c.createGain();a.master.gain.value=.65;
      const limiter=c.createDynamicsCompressor();limiter.threshold.value=-12;limiter.knee.value=18;limiter.ratio.value=5;limiter.attack.value=.003;limiter.release.value=.15;
      a.master.connect(limiter);limiter.connect(c.destination);
      a.noiseBuffer=c.createBuffer(1,rate*2,rate);const noise=a.noiseBuffer.getChannelData(0);
      for(let i=0;i<noise.length;i++)noise[i]=Math.random()*2-1;
      let offset=0;const layer=a.layer.bind(a);a.layer=o=>layer({...o,delay:(o.delay||0)+offset});
      const cues=['card','whoosh','hit','armor','summon','heal','resource','destroy'];
      cues.forEach((name,i)=>{offset=i*.65;a[name]();});
      const result=await c.startRendering(),samples=result.getChannelData(0);
      let peak=0;for(const v of samples)peak=Math.max(peak,Math.abs(v));
      const rms=cues.map((name,i)=>{let sum=0;const start=Math.floor(i*.65*rate),n=Math.floor(.25*rate);for(let j=start;j<start+n;j++)sum+=samples[j]**2;return {name,rms:Math.sqrt(sum/n)};});
      return {rate,peak,rms,samples:Array.from(samples)};
    }""")
    samples=sound.pop("samples")
    assert .05<sound["peak"]<1,sound
    assert all(cue["rms"]>.001 for cue in sound["rms"]),sound
    with wave.open("/tmp/formation-duel-sound-preview.wav","wb") as wav:
        wav.setnchannels(1);wav.setsampwidth(2);wav.setframerate(sound["rate"])
        wav.writeframes(struct.pack("<"+"h"*len(samples),*(int(max(-1,min(1,v))*32767) for v in samples)))
    assert not errors,errors
    assert not network,network
    print(json.dumps({"passed":True,"layouts":layouts,"audio":sound,"errors":errors,"external_requests":network},ensure_ascii=False))
    browser.close()
