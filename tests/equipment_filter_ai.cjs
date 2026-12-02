'use strict';
const assert=require('node:assert/strict');
const R=require('../web/sanctuary/formation-rules.js');
function fresh(){
  const s=R.create('tony','silica',42);s.units=[];s.structures=[];
  s.players.forEach(p=>{p.hand=[];p.deck=[];p.extra=[];p.energy=4;p.openingRedraw=false;});
  return s;
}
function unit(s,card,side,x,z){
  const c=R.cards[card],u={...R.copy(c),card,id:'fixture'+s.nextId++,side,x,z,
    maxHp:c.hp,equipment:[],sleep:false,moved:true,attacked:false};
  s.units.push(u);return u;
}
function test(name,fn){fn();console.log('PASS',name);}
for(const level of R.difficulties){
  test(level.id+': distribute knives between attackers with equivalent targets',()=>{
    const s=fresh(),a=unit(s,'tony_infantry1',0,0,3),b=unit(s,'tony_infantry1',0,2,3);
    unit(s,'tony_infantry3',1,0,2);unit(s,'tony_infantry3',1,2,2);
    s.players[0].hand=['tony_knife','tony_knife'];
    for(let i=0;i<2;i++){const action=R.ai(s,0,level.id);assert.equal(action.type,'play');assert.ok(R.act(s,action).ok);}
    assert.equal(R.get(s,a.id).equipment.length,1);assert.equal(R.get(s,b.id).equipment.length,1);
  });
  test(level.id+': lethal combination takes priority over spreading',()=>{
    const s=fresh(),a=unit(s,'tony_infantry1',0,0,3),b=unit(s,'tony_infantry1',0,2,3);
    a.atk=4;a.equipment=['tony_knife'];
    const target=unit(s,'silica',1,0,2);target.hp=6;
    unit(s,'tony_infantry3',1,2,2);s.players[0].hand=['tony_knife'];
    const action=R.ai(s,0,level.id);assert.equal(action.target.id,a.id);assert.ok(R.act(s,action).ok);
    assert.equal(R.attackValue(R.get(s,a.id),s),6);
  });
}
test('avoid sinking offensive equipment into a unit dying to poison',()=>{
  const s=fresh(),a=unit(s,'tony_infantry1',0,0,3),b=unit(s,'tony_infantry1',0,2,3);
  a.hp=1;a.poison=3;unit(s,'tony_infantry3',1,0,2);unit(s,'tony_infantry3',1,2,2);
  s.players[0].hand=['tony_divine'];
  assert.equal(R.ai(s,0).target.id,b.id);
});
test('avoid a second staff when an unequipped attacker needs its range',()=>{
  const s=fresh(),a=unit(s,'tony_infantry1',0,0,3),b=unit(s,'tony_infantry1',0,2,3);
  a.equipment=['tony_staff'];
  unit(s,'tony_infantry3',1,0,1);unit(s,'tony_infantry3',1,2,1);
  s.players[0].hand=['tony_staff'];assert.equal(R.ai(s,0).target.id,b.id);
});
test('survival equipment saves a poisoned one-health soldier',()=>{
  const s=fresh(),a=unit(s,'tony_infantry1',0,0,3),b=unit(s,'tony_infantry1',0,2,3);
  a.hp=1;a.poison=3;s.players[0].hand=['tony_survival'];
  const action=R.ai(s,0);assert.equal(action.target.id,a.id);assert.ok(R.act(s,action).ok);
  assert.equal(R.get(s,a.id).hp,4);
});
test('filter chooses infantry over another launch or equipment when army is empty',()=>{
  const s=fresh();s.players[0].hand=['tony_filter'];s.players[0].deck=['tony_infantry1','tony_launch','tony_divine'];
  const action=R.ai(s,0);assert.equal(action.selection,2);assert.ok(R.act(s,action).ok);
  assert.deepEqual(s.players[0].hand,['tony_infantry1']);
  assert.ok(s.log.some(r=>r.text==='过滤抽卡候选：神刀、步兵弹射块、一级步兵'));
});
test('filter chooses usable land over an unaffordable infantry when there is no economy',()=>{
  const s=fresh();s.players[0].energy=1;s.players[0].hand=['tony_filter'];
  s.players[0].deck=['tony_land','tony_infantry3'];
  assert.equal(R.ai(s,0).selection,1);
});
test('filter helper and search candidates share the same need-based choice',()=>{
  const s=fresh();unit(s,'tony_infantry1',0,0,4);
  s.structures.push({...R.cards.tony_launch,card:'tony_launch',id:'launch',side:0,x:1,z:4});
  s.players[0].hand=['tony_filter'];s.players[0].deck=['tony_infantry2','tony_launch','tony_survival'];
  const action=R.playAction(s,0,s.bases[0]);assert.equal(action.selection,2);
  const choices=R.training.candidates(s).filter(a=>a.type==='play'&&a.index===0);
  assert.ok(choices.length);assert.ok(choices.every(a=>a.selection===2));
});
test('nine-equipment stacking stays legal for players',()=>{
  const s=fresh(),a=unit(s,'tony_infantry1',0,0,4);
  s.players[0].hand=Array(9).fill('tony_knife');
  for(let i=0;i<9;i++)assert.ok(R.act(s,{type:'play',index:0,target:{id:a.id,x:0,z:4}}).ok);
  assert.equal(R.get(s,a.id).equipment.length,9);
});
