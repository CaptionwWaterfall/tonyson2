'use strict';
const assert=require('node:assert/strict');
const R=require('../web/sanctuary/formation-rules.js');
const fresh=()=>R.create('rush','bastion',42);
const addUnit=(s,side,x,z)=>{const c=R.cards.horse,u={...R.copy(c),id:`test${s.nextId++}`,card:c.id,side,x,z,hp:c.hp,maxHp:c.hp,equipment:[],sleep:false,moved:false,attacked:false,bonusMove:0};s.units.push(u);return u;};
const play=(s,card,target)=>{R.cards[card.id]=card;s.players[s.side].hand.push(card.id);return R.act(s,{type:'play',index:s.players[s.side].hand.length-1,target});};
for(const stat of ['hp','atk','range','move']){
  const s=fresh(),u=addUnit(s,0,0,6),before=u[stat],hand=[...s.players[0].hand];
  assert.ok(play(s,{id:`test_${stat}`,type:'法术',cost:0,effect:'buff',stat,value:1},{id:u.id,x:u.x,z:u.z}).ok);
  assert.equal(R.get(s,u.id)[stat],before+1);
  if(stat==='hp')assert.equal(R.get(s,u.id).maxHp,5);
  assert.deepEqual(s.players[0].hand,hand);
}
{
  const s=fresh(),u=addUnit(s,1,0,1);
  const r=play(s,{id:'test_damage',type:'法术',cost:0,effect:'damage',value:1},{id:u.id,x:u.x,z:u.z});
  assert.ok(r.ok);assert.equal(R.get(s,u.id).hp,3);
  assert.equal(r.events.find(e=>e.type==='damage').amount,1);
}
for(const effect of ['draw','energy']){
  const s=fresh(),p=s.players[0],before=R.copy(p),base=s.bases[0];
  assert.ok(play(s,{id:`test_${effect}`,type:'法术',cost:0,effect,value:1},{id:base.id,x:base.x,z:base.z}).ok);
  const after=s.players[0];
  if(effect==='draw'){assert.equal(after.hand.length,before.hand.length+1);assert.equal(after.hand.at(-1),before.deck.at(-1));assert.equal(after.deck.length,before.deck.length-1);}
  else assert.equal(after.energy,before.energy+1);
}
{
  const s=fresh(),card={id:'test_land',name:'测试基本地',type:'设施',hp:4,cost:0,produce:2,basicLand:true};
  assert.ok(play(s,card,{x:0,z:6}).ok);
  const u=s.structures.find(u=>u.card===card.id),energy=s.players[0].energy;
  assert.ok(R.act(s,{type:'produce',id:u.id}).ok);assert.equal(s.players[0].energy,energy+2);
  assert.equal(R.act(s,{type:'produce',id:u.id}).ok,false);
  R.cards[card.id]=card;s.players[0].hand.push(card.id);
  const before=R.copy(s);
  assert.equal(R.act(s,{type:'play',index:s.players[0].hand.length-1,target:{x:0,z:7}}).ok,false);
  assert.deepEqual(s,before,'rejected second land must not pay, consume or mutate state');
  R.act(s,{type:'end'});R.act(s,{type:'end'});
  assert.equal(s.players[0].basicLandsPlayed,0);
  assert.ok(R.act(s,{type:'play',index:s.players[0].hand.indexOf(card.id),target:{x:0,z:7}}).ok);
  assert.ok(R.act(s,{type:'produce',id:u.id}).ok);
}
console.log('PASS 7 generic effects; basic-land once-per-turn production and play cap; atomic rejection and next-turn reset');
