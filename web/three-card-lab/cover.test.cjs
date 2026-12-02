'use strict';
const assert=require('node:assert/strict');
const R=require('./rules.js'),AI=require('./ai.js');
const opts={timeMs:Infinity,maxNodes:12000,maxDepth:6};
const piece=(card,x,y,stats={})=>({card,x,y,stats:{...R.cards[card],...stats}});
let checks=0;
for(const mirror of [false,true]){
  const placement=[piece('archer',0,2,{range:5}),piece('cover',1,2),
    piece('archer',5,2,{range:5,atk:2})];
  if(mirror)for(const p of placement)p.x=5-p.x;
  const s=R.create(placement,mirror?1:0),[ally,cover,enemy]=s.units;
  assert.equal(cover.hp,3);
  assert(R.canAttack(s,ally,enemy),'Allied fire must pass through its cover');
  s.side=enemy.side;
  assert(!R.canAttack(s,enemy,ally),'Opposing fire must stop at enemy cover');
  assert(R.canAttack(s,enemy,cover),'The obstructing cover must be a legal target');
  assert(R.act(s,{type:'attack',id:enemy.id,target:cover.id}).ok);
  assert.equal(cover.hp,1);
  assert(!R.sight(s,enemy,ally));
  assert(R.act(s,{type:'end'}).ok);assert(R.act(s,{type:'end'}).ok);
  assert(R.act(s,{type:'attack',id:enemy.id,target:cover.id}).ok);
  assert.equal(cover.hp,0);
  assert(R.sight(s,enemy,ally),'Destroying cover must reopen the firing line');
  assert(!R.targets(s,enemy).some(u=>u.id===cover.id),'Destroyed cover cannot be targeted');
  assert.equal(enemy.kills,0,'Destroying terrain is not a unit kill');
  checks++;
}
{
  const s=R.create([piece('infantry',1,2),piece('cover',2,2),piece('infantry',3,2)]);
  const cover=s.units[1];
  assert(!R.paths(s,s.units[0]).some(p=>p.x===2&&p.y===2));
  assert.equal(R.paths(s,cover).length,0);
  assert.equal(R.targets(s,cover).length,0);
  assert(!AI.actions(s).some(a=>a.id===cover.id));
  const c=R.normalizeCard({role:'cover',hp:3,atk:9,move:3,range:6});
  assert.equal(c.role,'cover');assert.equal(c.atk,0);assert.equal(c.move,0);
  R.registerCard('custom_cover_copy',c);
  assert.equal(R.copy(R.cards.custom_cover_copy).role,'cover');
  checks++;
}
{
  const s=R.create([piece('infantry',2,2,{hp:1}),piece('cover',1,1),
    piece('infantry',3,2)],1);
  assert(R.act(s,{type:'attack',id:s.units[2].id,target:s.units[0].id}).ok);
  assert.equal(s.winner,1);assert.equal(s.result,'victory');
  assert.equal(s.units[1].hp,3,'Surviving enemy terrain must not delay victory');
  checks++;
}
{
  const walls=Array.from({length:36},(_,i)=>({x:i%6,y:Math.floor(i/6)})).filter(p=>p.y!==2);
  const s=R.create([piece('archer',0,2,{range:5,move:0,hp:8}),
    piece('cover',1,2),piece('archer',5,2,{range:5,move:0,hp:8})],1,walls);
  const action=AI.choose(s,opts);
  assert.equal(action.type,'attack');assert.equal(action.target,s.units[1].id,
    'AI must attack cover when it obstructs the only shot');
  assert(R.act(s,action).ok);
  checks++;
}
console.log('Passed '+checks+' cover checks: both sides, damage/destruction, movement, persistence, victory and AI.');
