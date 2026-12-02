'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const R=require('../web/sanctuary/formation-rules.js');
const ctx=vm.createContext({FormationRules:R,localStorage:{getItem:()=>null,setItem:()=>{}}});
vm.runInContext(fs.readFileSync(require.resolve('../web/sanctuary/formation-storage.js'),'utf8')+';globalThis.Storage=FormationStorage;',ctx);
const fresh=()=>R.create('tony','silica',42);
const put=(s,card,side,x,z)=>{
  const c=R.cards[card],u={...R.copy(c),id:`test${s.nextId++}`,card,side,x,z,hp:c.hp,maxHp:c.hp,equipment:[],sleep:false,moved:false,attacked:false,produced:false};
  (c.type==='设施'?s.structures:s.units).push(u);return u;
};
const act=(s,a)=>{const r=R.act(s,a);assert.ok(r.ok,r.error);return r;};
const play=(s,card,target,extra={})=>{s.players[s.side].hand.push(card);return act(s,{type:'play',index:s.players[s.side].hand.length-1,target,...extra});};
let checks=0;
const test=(name,fn)=>{fn();checks++;console.log('PASS',name);};

test('unlimited equipment and independent equipment slots survive saves',()=>{
  const s=fresh(),u=put(s,'tony_infantry1',0,0,4);s.players[0].energy=20;
  for(let i=0;i<8;i++)play(s,'tony_staff',u);
  play(s,'tony_knife',u);
  assert.equal(R.get(s,u.id).equipment.length,9);
  for(let slot=0;slot<8;slot++)act(s,{type:'equipment',id:u.id,slot,ability:'stance',mode:'atk'});
  const restored=ctx.Storage.restore(JSON.stringify(s)),loaded=R.get(restored,u.id);
  assert.equal(loaded.equipment.length,9);assert.equal(loaded.equipmentUsed.length,8);
  assert.equal(R.equipmentActions(restored,loaded).length,0);
  assert.equal(R.attackValue(loaded),20);
  const invalid=R.copy(s);invalid.units[0].equipment.push('tony_land');
  assert.throws(()=>ctx.Storage.restore(JSON.stringify(invalid)));
});

test('energy survives opponent turn, resets before own automatic production',()=>{
  const s=fresh();put(s,'tony_land',0,0,5);put(s,'camp',0,1,5);put(s,'tony_land',1,0,0);
  s.players[0].energy=7;s.players[1].energy=8;
  act(s,{type:'end'});assert.equal(s.players[0].energy,7);assert.equal(s.players[1].energy,1);
  act(s,{type:'end'});assert.equal(s.players[0].energy,2);assert.equal(s.players[1].energy,1);
  assert(s.structures.filter(u=>u.side===0).every(u=>u.produced));
  assert(R.canRedraw(R.create('rush','bastion',42)), 'automatic opening income is not a player action');
  assert.equal(R.create('rush','bastion',42).players[0].energy,1);
});

test('produce-all covers new facilities once, skips used, dead and enemy sources',()=>{
  const s=fresh();play(s,'tony_land',{x:0,z:5});
  put(s,'camp',0,1,5);put(s,'tony_land',1,0,0);
  const dead=put(s,'camp',0,5,5);dead.hp=0;
  const used=put(s,'camp',0,4,5);used.produced=true;
  assert.equal(R.needsConfirmation(s,{type:'produceAll'}),false);
  const result=act(s,{type:'produceAll'});assert.equal(s.players[0].energy,2);
  assert(result.events.some(e=>e.type==='resource'&&e.after===2));
  const snapshot=JSON.stringify(s);assert(!R.act(s,{type:'produceAll'}).ok);assert.equal(JSON.stringify(s),snapshot);
  act(s,{type:'end'});assert.equal(s.players[0].energy,2);assert.equal(s.players[1].energy,1);
});

test('old and new saves never clear energy or replay production',()=>{
  for(const revision of [1,2,3]){
    const s=fresh();s.rulesRevision=revision;s.players[0].energy=7;s.players[1].energy=8;
    const u=put(s,'tony_land',0,0,5);u.produced=true;
    const once=ctx.Storage.restore(JSON.stringify(s)),twice=ctx.Storage.restore(JSON.stringify(once));
    assert.equal(twice.players[0].energy,7);assert.equal(twice.players[1].energy,8);
    assert(R.get(twice,u.id).produced);assert.equal(twice.log.length,once.log.length);
    act(twice,{type:'end'});act(twice,{type:'end'});assert.equal(twice.players[0].energy,1);
  }
});

test('three distinct ordinary attackers including towers; save and turn reset',()=>{
  const s=fresh(),foe=put(s,'tony_infantry3',1,0,2);foe.hp=foe.maxHp=99;
  const attackers=[put(s,'silica_archer1',0,0,3),put(s,'silica_archer2',0,0,4),put(s,'tower',0,1,2),put(s,'silica_archer3',0,0,5)];
  act(s,{type:'attack',id:attackers[0].id,target:foe.id});
  assert(!R.act(s,{type:'attack',id:attackers[0].id,target:foe.id}).ok);
  for(const u of attackers.slice(1,3))act(s,{type:'attack',id:u.id,target:foe.id});
  const restored=ctx.Storage.restore(JSON.stringify(s));assert.equal(R.attacksRemaining(restored),0);
  assert(!R.act(restored,{type:'attack',id:attackers[3].id,target:foe.id}).ok);
  act(restored,{type:'end'});assert.equal(R.attacksRemaining(restored,0),0);
  act(restored,{type:'end'});assert.equal(R.attacksRemaining(restored),3);
});

test('barriers remain legal across own half but AI batches prefer the front line',()=>{
  for(const side of [0,1])for(const card of ['silica_wall','silica_wall2']){
    const s=fresh();s.side=side;s.players[side].hand=[card];s.players[side].energy=2;
    const options=R.targets(s,R.cards[card]);
    assert(options.some(t=>t.z===(side===0?5:0)));
    const action=R.playAction(s,0,options[0]);
    assert(action.targets.every(t=>t.z===(side===0?3:2)));
    assert.equal(new Set(action.targets.map(t=>t.x)).size,R.cards[card].placements);
    act(s,action);
    s.players[side].hand=[card];
    const more=R.playAction(s,0,R.targets(s,R.cards[card])[0]);act(s,more);
    assert(s.structures.every(u=>u.z===(side===0?3:2)));
  }
});

test('blocked forward rows still yield legal defensive placement',()=>{
  for(const side of [0,1]){
    const s=fresh();s.side=side;s.players[side].hand=['silica_wall2'];s.players[side].energy=1;
    const z=side===0?3:2;
    for(let x=0;x<5;x++)put(s,'tony_infantry1',side,x,z);
    const action=R.playAction(s,0,R.targets(s,R.cards.silica_wall2)[0]);
    assert.deepEqual(action.targets[0],{x:5,z});act(s,action);
  }
});

test('infantry tactics is exactly +2 attack and +2 movement for this turn',()=>{
  const s=fresh(),u=put(s,'tony_infantry1',0,0,4),bow=put(s,'silica_archer1',0,2,4);
  play(s,'tony_tactics_attack',s.bases[0]);
  assert.equal(R.get(s,u.id).bonusAtk,2);assert.equal(R.get(s,u.id).bonusMove,2);
  assert.equal(R.attackValue(R.get(s,bow.id),s),bow.atk);
  const restored=ctx.Storage.restore(JSON.stringify(s));
  assert.equal(R.get(restored,u.id).bonusMove,2);
  act(restored,{type:'end'});
  assert.equal(R.get(restored,u.id).bonusAtk,0);assert.equal(R.get(restored,u.id).bonusMove,0);
  act(restored,{type:'end'});assert.equal(R.attackValue(R.get(restored,u.id),restored),u.atk);
});

test('database migration updates text while preserving user tuning',()=>{
  const saved={version:1,catalogRevision:4,cards:Object.values(R.cards).filter(c=>c.designed).map(R.copy),decks:R.decks.filter(d=>d.designed).map(R.copy)};
  const land=saved.cards.find(c=>c.id==='tony_land');land.hp=9;land.text='9体力，回合结束费用清零。';
  const rules={...R,cards:R.copy(R.cards),decks:R.copy(R.decks)};
  const db=vm.createContext({FormationRules:rules,FormationStorage:{get:()=>JSON.stringify(saved),set:()=>true}});
  vm.runInContext(fs.readFileSync(require.resolve('../web/sanctuary/formation-database.js'),'utf8')+';globalThis.DB=FormationDatabase;',db);
  assert.equal(db.DB.data.catalogRevision,9);assert.equal(rules.cards.tony_land.hp,9);
  assert(!rules.cards.tony_land.text.includes('回合结束费用清零'));assert(rules.cards.tony_land.text.includes('自动产费'));
});
console.log(`${checks} latest formation rule checks passed`);
