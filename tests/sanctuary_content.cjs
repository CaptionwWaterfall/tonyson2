const fs=require('fs'),vm=require('vm'),assert=require('assert/strict'),path=require('path');
const source=['rules.js','legacy-maps.js','content.js'].map(n=>fs.readFileSync(path.join(__dirname,'../web/sanctuary',n),'utf8')).join('\n');
const {R,C}=vm.runInNewContext(source+';({R:GameRules,C:SanctuaryContent})');
let checks=0;const test=(name,fn)=>{try{fn();checks++;console.log('PASS',name);}catch(e){console.error('FAIL',name,e.stack);process.exitCode=1;}};
const plain=x=>JSON.parse(JSON.stringify(x));
function fixture(){
  const p=C.defaults();p.activeMap='legacy_0';
  const m=p.maps[1];m.enemies=[];m.objects=[];m.connections=[];m.goal='exit';
  m.objects.push({id:'exit',type:'exit',name:'出口',x:7,z:16,target:''});
  return {p,m};
}
function connection(m,to,bidirectional=true){return {id:'test',name:'传送',kind:'portal',from:{map:m.id,x:6,z:16},to:{map:to,x:7,z:17},bidirectional,turn:1,afterWave:0};}
test('all seven authored layouts validate and restore with independent decks',()=>{
  const p=C.defaults();assert.equal(p.maps.length,7);assert.equal(C.validate(p).length,0);
  for(const m of p.maps){const s=R.create(44,p,m.id),restored=R.restore(R.serialize(s));assert.equal(restored.mapId,m.id);for(const u of s.units)assert.equal(u.hand.length+u.deck.length+u.discard.length,15);}
});
test('legacy layout transfer includes locked doors, keys, camp and chain exits',()=>{
  const p=C.defaults();for(const m of p.maps.slice(1)){assert.equal(m.scenery,'blueprint');for(const type of ['door','key','camp','exit'])assert(m.objects.some(o=>o.type===type));}
  assert.equal(p.maps[1].objects.find(o=>o.type==='exit').target,'legacy_1');assert.equal(p.maps[6].objects.find(o=>o.type==='exit').target,'');
});
test('scenery recovery preserves added paving, battle progress and authored rules',()=>{
  const p=C.defaults(),m=p.maps[0];m.scenery='blueprint';m.goal='clear';
  m.tiles.push({x:5,z:19,type:'white',height:1.1},{x:16,z:1,type:'stone',height:1.1});
  const s=R.create(77,p),before=R.serialize(s),tiles=plain(m.tiles);
  assert(C.restoreScenery(p));assert.equal(m.scenery,'sanctuary');
  assert.equal(m.goal,'clear');assert.deepEqual(plain(m.tiles),tiles);
  assert.equal(R.serialize(s),before);assert.equal(R.map.scenery,'blueprint');
  assert(C.restoreScenery(s.content));R.configure(s.content,s.mapId);
  const restored=R.restore(R.serialize(s));assert.deepEqual(plain(restored.units),plain(s.units));
  assert.equal(restored.rng,s.rng);assert.equal(restored.coins,s.coins);
  assert.equal(C.restoreScenery(p),false);
});
test('scenery recovery keeps painted floors, erased cells and custom maps as blueprints',()=>{
  for(const edit of [
    m=>m.tiles.forEach(t=>t.type='white'),
    m=>m.tiles[0].height+=1,
    m=>m.tiles.pop(),
    m=>m.tiles.push({...m.tiles[0]}),
    m=>{m.id='custom';}
  ]){
    const p=C.defaults(),m=p.maps[0];m.scenery='blueprint';edit(m);
    assert.equal(C.restoreScenery(p),false);assert.equal(m.scenery,'blueprint');
  }
});
test('deck edits affect only the chosen character and remain fifteen cards',()=>{
  const {p}=fixture();p.decks.lancer.probe--;p.decks.lancer.pierce++;
  assert.equal(C.validate(p).length,0);const s=R.create(4,p),u=R.unit(s,'lancer');assert.equal([...u.deck,...u.hand].filter(c=>c==='pierce').length,2);assert.equal([...u.deck,...u.hand].filter(c=>c==='step').length,3);
  assert.equal(s.units[1].hand.length,5);
});
test('invalid card, deck, map overlap and destination imports are rejected',()=>{
  const {p,m}=fixture();const bad=C.clone(p);bad.decks.lancer.step=2;assert(C.validate(bad).length);
  bad.decks=C.clone(p.decks);bad.cards.step.type='attack';assert(C.validate(bad).length);
  const bad2=C.clone(p);bad2.maps[1].spawns[1].x=6;bad2.maps[1].spawns[1].z=16;assert(C.validate(bad2).length);
  m.connections=[connection(m,'missing')];assert(C.validate(p).length);
});
test('local teleport uses authored endpoints and preserves cards and energy',()=>{
  const {p,m}=fixture();m.connections=[connection(m,m.id)];const s=R.create(8,p),u=R.unit(s,'lancer'),before=plain({hand:u.hand,deck:u.deck,energy:u.energy});
  const r=R.interact(s,u.id,'link:legacy_0:test:f');assert(r.ok);assert.equal(r.events[0].type,'teleport');assert.equal(u.x,7);assert.equal(u.z,17);assert.deepEqual(plain({hand:u.hand,deck:u.deck,energy:u.energy}),before);
  assert(R.interact(s,u.id,'link:legacy_0:test:r').ok);assert.equal(u.x,6);
});
test('one-way links have no reverse entry and occupied destination rejects atomically',()=>{
  const {p,m}=fixture();const c=connection(m,m.id,false);c.to={map:m.id,x:5,z:16};m.connections=[c];
  const s=R.create(8,p),before=R.serialize(s);assert.equal(C.links(p,m.id).length,1);assert(!R.interact(s,'lancer','link:legacy_0:test:f').ok);assert.equal(R.serialize(s),before);
});
test('portal activation waits for turn and completed wave',()=>{
  const {p,m}=fixture();const c=connection(m,m.id);c.turn=2;c.afterWave=1;m.connections=[c];
  m.enemies=[{id:'guard1',template:'guard1',x:10,z:16,wave:1}];const s=R.create(8,p);
  assert(!R.interact(s,'lancer','link:legacy_0:test:f').ok);s.turn=2;assert(!R.interact(s,'lancer','link:legacy_0:test:f').ok);R.unit(s,'guard1').hp=0;assert(R.interact(s,'lancer','link:legacy_0:test:f').ok);
});
test('completed ally cannot use teleport',()=>{
  const {p,m}=fixture();m.connections=[connection(m,m.id)];const s=R.create(4,p);R.finishUnit(s,'lancer');assert(!R.interact(s,'lancer','link:legacy_0:test:f').ok);
});
test('cross-map travel retains health, independent cards, completed units and progress',()=>{
  const {p,m}=fixture();m.connections=[connection(m,'legacy_1')];const s=R.create(4,p);s.units[0].hp=12;s.keys=['north'];s.coins=23;R.finishUnit(s,'engineer');
  const r=R.interact(s,'lancer','link:legacy_0:test:f');assert(r.ok);const next=R.travel(s,r.events[0].mapId,r.events[0].arrival);
  assert.equal(next.units[0].hp,12);assert.deepEqual(plain(next.units[0].hand),plain(s.units[0].hand));assert(next.finishedUnits.includes('engineer'));assert.equal(next.coins,23);
  const restored=R.restore(R.serialize(next));assert.equal(restored.mapId,'legacy_1');
  const back=R.travel(restored,m.id);assert(back.keys.includes('north'));assert.equal(back.coins,23);R.restore(R.serialize(back));
});
test('visited-map save corruption is rejected and active configuration restored',()=>{
  const {p,m}=fixture();let s=R.create(4,p);s=R.travel(s,'legacy_1');const good=R.serialize(s);s.visited[m.id].units=[{id:'unknown'}];
  assert.throws(()=>R.restore(R.serialize(s)));assert.equal(R.map.id,'legacy_1');R.restore(good);
});
test('wave two waits for both its turn and wave one to die',()=>{
  const {p,m}=fixture();m.enemies=[{id:'guard1',template:'guard1',x:10,z:16,wave:1},{id:'guard2',template:'guard2',x:10,z:17,wave:2}];m.waves.push({number:2,turn:2,afterWave:1});
  const s=R.create(9,p);assert.equal(R.alive(s,'enemy').length,1);
  R.endTurn(s);s.enemyQueue=[];R.nextEnemy(s);assert.equal(s.turn,2);assert.equal(R.alive(s,'enemy').length,1);
  R.unit(s,'guard1').hp=0;R.endTurn(s);s.enemyQueue=[];R.nextEnemy(s);assert.equal(R.alive(s,'enemy').length,1);assert(s.waveStarted.includes(2));R.restore(R.serialize(s));
});
test('locked door blocks path until corresponding key is collected and opened',()=>{
  const {p,m}=fixture();m.objects.push({id:'key',type:'key',key:'north',name:'钥匙',x:6,z:15},{id:'door',type:'door',key:'north',name:'门',x:7,z:16});m.objects=m.objects.filter(o=>o.type!=='exit');m.goal='clear';
  const s=R.create(9,p),u=s.units[0];assert(!R.paths(s,u,1).has('7,16'));assert(!R.interact(s,u.id,'door').ok);
  assert(R.interact(s,u.id,'key').ok);assert(R.interact(s,u.id,'door').ok);assert(R.paths(s,u,1).has('7,16'));
});
test('camp costs twelve coins, restores defeated ally and rebuilds owned decks',()=>{
  const {p,m}=fixture();m.objects.push({id:'camp',name:'营地',type:'camp',x:6,z:15});const s=R.create(9,p);s.units[1].hp=0;
  assert(R.interact(s,'lancer','camp').ok);assert.equal(s.coins,0);assert.equal(s.units[1].hp,8);assert.equal(s.units[1].hand.length,5);R.restore(R.serialize(s));assert(!R.interact(s,'lancer','camp').ok);
});
test('exit completes map only when all deployed and pending enemies are cleared',()=>{
  const {p,m}=fixture();m.enemies=[{id:'guard1',template:'guard1',x:10,z:16,wave:1}];const s=R.create(9,p);assert(!R.interact(s,'lancer','exit').ok);s.units.find(u=>u.id==='guard1').hp=0;assert(R.interact(s,'lancer','exit').ok);assert.equal(s.outcome,'victory');R.restore(R.serialize(s));
});
test('edited card attack power reaches the battle damage calculation',()=>{
  const {p,m}=fixture();p.cards.probe.power=9;m.enemies=[{id:'guard1',template:'guard1',x:8,z:16,wave:1}];const s=R.create(9,p),a=s.units[0],t=R.unit(s,'guard1');
  assert(R.damagePreview(s,a,t,R.CARD.probe)>=9);assert.equal(R.CARD.probe.power,9);R.create();assert.equal(R.CARD.probe.power,2);
});
console.log(`SANCTUARY_CONTENT checks=${checks} failures=${process.exitCode||0}`);
