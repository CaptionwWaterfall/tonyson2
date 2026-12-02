'use strict';
const assert=require('node:assert/strict');
const R=require('../web/sanctuary/formation-rules.js');
const fresh=(deck='tony')=>{
  const s=R.create(deck,deck,42);s.players.forEach(p=>{p.hand=[];p.deck=[];p.energy=3;p.openingRedraw=false;});
  s.structures=[];s.units=[];return s;
};
function unit(s,card,side,x,z){
  const c=R.cards[card],u={...R.copy(c),card,id:'fixture'+s.nextId++,side,x,z,maxHp:c.hp,hp:c.hp,
    equipment:[],sleep:false,moved:false,attacked:false,bonusMove:0};
  s.units.push(u);return u;
}
let tests=0;
function test(name,fn){fn();tests++;console.log('PASS',name);}
test('every deck has its own strategy',()=>assert.deepEqual(Object.keys(R.strategies).sort(),R.decks.map(d=>d.id).sort()));
test('knife precedes lethal attack',()=>{
  const s=fresh(),a=unit(s,'tony_infantry1',0,0,3),b=unit(s,'silica_archer2',1,0,2);
  b.hp=4;s.players[0].hand=['tony_knife'];
  const action=R.ai(s,0);assert.equal(action.type,'play');assert.equal(action.target.id,a.id);
  assert.ok(R.act(s,action).ok);assert.equal(R.ai(s,0).type,'attack');
});
test('launch and infantry form a same-turn assault',()=>{
  const s=fresh();s.players[0].hand=['tony_launch','tony_infantry1','tony_knife'];
  s.bases[1].hp=4;
  const actions=[];
  for(let n=0;n<12&&s.side===0&&s.winner===null;n++){
    const a=R.ai(s,0);actions.push(a);assert.ok(R.act(s,a).ok);s.log=[];
  }
  assert.ok(actions.some(a=>a.type==='play'&&a.targets?.length===2));
  assert.ok(actions.some(a=>a.type==='move'));
  assert.equal(s.winner,0,JSON.stringify(actions));
});
test('staff extends range before firing lethal',()=>{
  const s=fresh(),u=unit(s,'tony_infantry1',0,3,3);
  u.equipment=['tony_staff'];s.bases[1].hp=2;
  const a=R.ai(s,0);assert.equal(a.type,'equipment');assert.equal(a.mode,'range');
  assert.ok(R.act(s,a).ok);const b=R.ai(s,0);assert.equal(b.type,'attack');assert.equal(b.target,'base1');
});
test('protected archer remains targetable by an outpost placement',()=>{
  const s=fresh('silica'),u=unit(s,'silica_archer3',0,0,3);
  unit(s,'tony_infantry3',1,0,2);s.players[0].hand=['silica_outpost'];
  const actions=[];
  for(let n=0;n<6&&s.side===0;n++){const a=R.ai(s,0);actions.push(a);assert.ok(R.act(s,a).ok);}
  const live=R.get(s,u.id);
  assert.ok(s.structures.some(v=>v.outpost&&v.x===live.x&&v.z===live.z),JSON.stringify(actions));
});
test('alliance is summoned between adjacent bows',()=>{
  const s=fresh('silica');unit(s,'silica_archer1',0,0,4);unit(s,'silica_archer2',0,2,4);
  s.players[0].hand=['silica_ally'];const a=R.ai(s,0);
  assert.equal(a.type,'play');assert.deepEqual(a.target,{x:1,z:4});assert.ok(R.act(s,a).ok);
  assert.equal(R.attackValue(s.units.find(u=>u.card==='silica_ally'),s),2);
});
test('wall building does not replace an immediate win',()=>{
  const s=fresh('silica');unit(s,'silica_archer3',0,3,3);s.bases[1].hp=2;
  s.players[0].hand=['silica_wall','silica_wall2'];
  const a=R.ai(s,0);assert.equal(a.type,'attack');assert.equal(a.target,'base1');
});
test('filter never preempts a lethal attack or picks an unaffordable unit over land',()=>{
  const s=fresh();unit(s,'tony_infantry1',0,3,1);s.bases[1].hp=2;
  s.players[0].energy=1;s.players[0].hand=['tony_filter'];s.players[0].deck=['tony_land','tony_infantry3'];
  const a=R.ai(s,0);assert.equal(a.type,'attack');assert.equal(a.target,'base1');
  s.units=[];s.bases[1].hp=20;
  const filter=R.ai(s,0);assert.equal(filter.type,'play');assert.equal(filter.selection,1);
  assert.ok(R.act(s,filter).ok);assert.deepEqual(s.players[0].hand,['tony_land']);
});
test('compound candidates have legal batches and explicit low-loss sacrifices',()=>{
  const fs=require('node:fs'),vm=require('node:vm'),sandbox={module:{exports:{}}};
  const source=fs.readFileSync(require.resolve('../web/sanctuary/formation-rules.js'),'utf8')
    .replace('return {board,attackLimit','return {candidates,board,attackLimit');
  vm.runInNewContext(source,sandbox);const engine=sandbox.module.exports;
  const s=fresh();s.players[0].hand=['tony_launch','tony_tactics_swap'];
  unit(s,'tony_infantry1',0,0,4);unit(s,'tony_infantry3',0,1,4);unit(s,'tony_infantry1',0,0,5);
  const choices=engine.candidates(s);
  assert.ok(choices.some(a=>a.type==='extra'&&a.sacrifices?.length===2&&a.entryCard));
  for(const a of choices)assert.ok(R.act(R.copy(s),JSON.parse(JSON.stringify(a))).ok,JSON.stringify(a));
  const silica=fresh('silica');silica.players[0].hand=['silica_wall','silica_wall2'];
  const batches=engine.candidates(silica).filter(a=>a.type==='play');
  assert.ok(batches.every(a=>new Set(a.targets.map(t=>`${t.x},${t.z}`)).size>=3),
    'peace-time walls cover several approaches before reinforcing one tile');
  assert.ok(batches.every(a=>a.targets.every(t=>R.dist(t,silica.bases[0])<=2)),
    'peace-time AI walls must protect the base rather than distant side lanes');
  for(const a of batches)assert.ok(R.act(R.copy(silica),JSON.parse(JSON.stringify(a))).ok,JSON.stringify(a));
  const threatened=R.copy(silica);unit(threatened,'tony_infantry3',1,2,3);
  const reinforcement=engine.candidates(threatened).filter(a=>a.type==='play');
  assert.ok(reinforcement.some(a=>new Set(a.targets.map(t=>`${t.x},${t.z}`)).size===1),
    'an approaching attacker can trigger concentrated reinforcement');
  for(const a of reinforcement)assert.ok(R.act(R.copy(threatened),JSON.parse(JSON.stringify(a))).ok);
});
test('normal ignores hidden hand and future deck order and preserves live state',()=>{
  const s=fresh('silica');unit(s,'silica_archer2',0,0,4);unit(s,'tony_infantry2',1,0,2);
  s.players[0].hand=['silica_outpost','silica_poison'];
  const before=R.copy(s),action=R.ai(s,0);
  assert.deepEqual(s,before);const other=R.copy(s);other.seed=999;
  other.players[1].hand=['tony_divine','tony_tactics_attack'];other.players.forEach(p=>p.deck=['tony_land','tony_knife']);
  assert.deepEqual(R.ai(other,0),action);assert.ok(R.act(R.copy(s),action).ok);
});
test('all six decks complete legal turns at all three difficulties',()=>{
  for(const d of R.decks)for(const level of R.difficulties){
    const s=R.create(d.id,d.id,319),before=R.copy(s);
    assert.ok(R.ai(s,0,level.id));assert.deepEqual(s,before);
    let phase=0,actions=0;
    while(s.turn<=3&&s.winner===null){
      const a=R.ai(s,s.side,level.id),result=R.act(s,a);
      assert.ok(result.ok,`${d.id}/${level.id} ${JSON.stringify(a)} ${result.error}`);
      assert.ok(s.players.every(p=>(p.attacksUsed||0)<=3));
      phase=a.type==='end'?0:phase+1;actions++;
      assert.ok(phase<100&&actions<1000,`${d.id}/${level.id} did not finish a turn`);
      s.log=[];
    }
  }
});
test('barrier reinforcement is capped at 15 and exports the cap',()=>{
  assert.equal(R.barrierMaxHp,15);
  const s=fresh('silica');s.players[0].hand=['silica_wall2'];s.players[0].energy=1;
  const tile={x:0,z:4};
  assert.ok(R.act(s,{type:'play',index:0,target:tile,targets:[tile,tile,tile,tile,tile]}).ok);
  let w=s.structures.find(v=>v.barrier);assert.ok(w);
  assert.equal(w.maxHp,15);assert.equal(w.hp,15);
  // Reinforce an already-full wall: overflow truncates, stays 15/15 (card still consumed).
  s.players[0].hand=['silica_wall'];s.players[0].energy=1;
  assert.ok(R.act(s,{type:'play',index:0,target:{x:w.x,z:w.z},targets:[{x:w.x,z:w.z},{x:w.x,z:w.z},{x:w.x,z:w.z}]}).ok);
  w=s.structures.find(v=>v.barrier);
  assert.equal(w.maxHp,15);assert.equal(w.hp,15);
  // A DAMAGED wall at cap maxHp must still be repairable back toward 15 (truncate overflow), not blocked.
  w.hp=7;
  s.players[0].hand=['silica_wall'];s.players[0].energy=1;
  assert.ok(R.act(s,{type:'play',index:0,target:{x:w.x,z:w.z},targets:[{x:w.x,z:w.z},{x:w.x,z:w.z},{x:w.x,z:w.z}]}).ok);
  w=s.structures.find(v=>v.barrier);
  assert.equal(w.maxHp,15);assert.equal(w.hp,15,'damaged 7/15 wall repairs up to the 15 cap, not stuck at 7');
});
test('AI never wastes a barrier placement on a maxed wall',()=>{
  const fs=require('node:fs'),vm=require('node:vm'),sandbox={module:{exports:{}}};
  const source=fs.readFileSync(require.resolve('../web/sanctuary/formation-rules.js'),'utf8')
    .replace('return {board,attackLimit','return {candidates,barrierOptions,board,attackLimit');
  vm.runInNewContext(source,sandbox);const engine=sandbox.module.exports;
  const s=fresh('silica');
  // Pre-place a maxed barrier and give the AI wall2; peacetime options should avoid it.
  const maxed={...R.copy(R.cards.barrier_token),id:'m'+s.nextId++,side:0,x:0,z:4,hp:15,maxHp:15};
  s.structures.push(maxed);
  s.players[0].hand=['silica_wall2'];s.players[0].energy=1;
  // A damaged wall (hp<maxHp at the cap) must stay targetable so the AI repairs it.
  const damaged={...R.copy(R.cards.barrier_token),id:'d'+s.nextId++,side:0,x:1,z:4,hp:7,maxHp:15};
  s.structures.push(damaged);
  const opts=engine.barrierOptions(s,R.cards.silica_wall2);
  assert.ok(opts.every(t=>!(t.x===0&&t.z===4)),'full 15/15 barrier should not be a barrier target');
  assert.ok(opts.some(t=>t.x===1&&t.z===4),'damaged 7/15 barrier stays a repair target');
  const chosen=engine.candidates(s).find(a=>a.type==='play');
  assert.ok(chosen,'AI produces a legal barrier play');
  assert.ok(!chosen.targets.some(t=>t.x===0&&t.z===4),'AI does not reinforce the maxed wall');
  assert.ok(R.act(R.copy(s),JSON.parse(JSON.stringify(chosen))).ok);
});
console.log(`${tests} deck strategy fixtures passed`);
