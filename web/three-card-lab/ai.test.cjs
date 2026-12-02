'use strict';
const assert=require('node:assert/strict');
const R=require('./rules.js'),AI=require('./ai.js');
const checks=[];
function test(name,fn){fn();checks.push(name);}
const options={timeMs:Infinity,maxNodes:1000000,maxDepth:6};
function exhaustive(s,depth,side){
  if(!depth||s.result)return AI.evaluate(s,side);
  const values=AI.actions(s).map(a=>{const next=R.copy(s);assert(R.act(next,a).ok);return exhaustive(next,depth-1,side);});
  return s.side===side?Math.max(...values):Math.min(...values);
}
const piece=(card,x,y,stats={})=>({card,x,y,stats:{...R.cards[card],...stats}});
const rowWalls=()=>Array.from({length:36},(_,i)=>({x:i%6,y:Math.floor(i/6)})).filter(p=>p.y!==2);
test('Alpha-Beta matches exhaustive turn-aware Minimax in eight small positions',()=>{
  for(let i=0;i<8;i++){
    const s=R.create([piece('archer',2,2,{hp:2+i%3,atk:1,move:0}),
      piece('infantry',3,2,{hp:2+(i>>1)%3,atk:1+i%2,move:0})],i%2);
    const result=AI.search(s,options);
    // A proven win may finish iterative deepening before the requested depth.
    assert.equal(result.value,exhaustive(s,result.stats.depth,s.side));
    assert(result.stats.opponentNodes>0||Math.abs(result.value)===10000);
    assert.equal(JSON.stringify(s),JSON.stringify(R.copy(s)));
  }
});
test('Cache enabled and disabled agree on value',()=>{
  const s=R.create([piece('archer',2,2,{move:0,hp:6}),piece('archer',2,3,{move:0,hp:6}),
    piece('archer',3,2,{move:0,hp:6}),piece('archer',3,3,{move:0,hp:6})]);
  const a=AI.search(s,options),b=AI.search(s,{...options,cache:false});
  assert.equal(a.stats.depth,6);assert.equal(a.value,b.value);assert.deepEqual(a.action,b.action);
  assert(a.stats.cacheHits>0);assert(a.stats.cutoffs>0);
});
test('Cache distinguishes move, attack budget, repetition and unit attributes',()=>{
  const s=R.create([piece('infantry',2,2),piece('archer',5,2)]),key=AI.stateKey(s);
  for(const change of [s=>s.units[0].moved=true,s=>s.units[0].attacked=true,s=>s.attacksUsed[0]=3,
    s=>s.repetitions.test=2,s=>s.units[0].atk++,s=>s.halfTurn++]){
    const copy=R.copy(s);change(copy);assert.notEqual(AI.stateKey(copy),key);
  }
});
test('An ally clears the corridor before cavalry moves and wins',()=>{
  const cells=new Set(['1,2','2,2','3,2','2,1']);
  const walls=Array.from({length:36},(_,i)=>({x:i%6,y:Math.floor(i/6)})).filter(p=>!cells.has(p.x+','+p.y));
  const s=R.create([piece('cavalry',1,2),piece('archer',2,2,{atk:0}),
    piece('infantry',3,2,{hp:2,atk:0,move:0})],0,walls);
  const result=AI.search(s,options);
  assert.deepEqual(result.action,{type:'move',id:'u2',x:2,y:1});assert.equal(result.value,10000);
  for(let i=0;i<3&&!s.result;i++)assert(R.act(s,AI.choose(s,options)).ok);
  assert.equal(s.winner,0);
});
test('A fragile archer retreats to avoid the actual enemy reply, including after attacking',()=>{
  const s=R.create([piece('archer',2,2,{hp:1}),piece('cavalry',4,2,{hp:3,move:1})],0,rowWalls());
  const result=AI.search(s,{...options,maxDepth:5});
  assert.equal(result.value,exhaustive(s,result.stats.depth,0));
  assert.deepEqual(result.action,{type:'move',id:'u1',x:1,y:2});
  R.act(s,{type:'attack',id:'u1',target:'u2'});
  assert.deepEqual(AI.choose(s,{...options,maxDepth:4}),{type:'move',id:'u1',x:1,y:2});
});
test('Three-attack budget is enforced throughout generated actions',()=>{
  const s=R.create([0,1,2,3].map(y=>piece('archer',2,y)).concat([0,1,2,3].map(y=>piece('infantry',3,y))));
  for(let i=1;i<=3;i++)assert(R.act(s,{type:'attack',id:'u'+i,target:'u'+(i+4)}).ok);
  assert(AI.actions(s).every(a=>a.type!=='attack'));
});
test('Infantry continues low-health pursuit and respects walls',()=>{
  const s=R.create([piece('infantry',2,2,{hp:1}),piece('archer',5,2)],0,
    [{x:3,y:2},{x:3,y:1},{x:3,y:3},{x:2,y:3}]);
  const result=AI.search(s,options),before=AI.approach(s,s.units[0],[s.units[1]]);
  assert.equal(result.action.type,'move');assert(R.act(s,result.action).ok);
  assert(AI.approach(s,s.units[0],[s.units[1]])<before);
});
test('Search leaves input unchanged and returns a legal bounded fallback',()=>{
  const s=R.create([piece('cavalry',1,2),piece('archer',5,2)]),original=JSON.stringify(s);
  const result=AI.search(s,{maxNodes:1,timeMs:Infinity});
  assert(result.stats.limited);assert.equal(result.stats.depth,0);assert.equal(JSON.stringify(s),original);
  assert(R.act(R.copy(s),result.action).ok);
  s.result='draw';assert.equal(AI.choose(s),null);assert.equal(AI.evaluate(s,0),0);
});
function uploadedCorridor(){
  const walls=Array.from({length:6},(_,x)=>({x,y:2})).concat([{x:2,y:1},{x:3,y:1}]);
  return R.create([piece('infantry',0,0),piece('infantry',1,0),piece('infantry',0,1),
    piece('infantry',1,1),piece('archer',5,0),piece('archer',5,1)],0,walls);
}
test('The uploaded corridor lets the rear follow a vacated tile behind a living ally',()=>{
  const s=uploadedCorridor();assert(R.act(s,{type:'move',id:'u2',x:2,y:0}).ok);
  const u=R.get(s,'u1'),foes=s.units.filter(v=>v.side===1);
  assert(Number.isFinite(AI.approach(s,u,foes)));
  assert(AI.actions(s).some(a=>a.type==='move'&&a.id==='u1'&&a.x===1&&a.y===0));
  assert(!AI.actions(s).some(a=>a.type==='end'));
  assert(!R.paths(s,u).some(p=>p.x===2&&p.y===0));
});
test('Melee keeps all forward enemy approaches without a rally constraint',()=>{
  const s=R.create([piece('infantry',1,2),piece('infantry',1,0),piece('archer',3,2)]);
  const moves=AI.actions(s).filter(a=>a.type==='move'&&a.id==='u2');
  assert(moves.some(a=>a.x===1&&a.y===1));
  assert(moves.some(a=>a.x===2&&a.y===0));
});
test('The first move of a joint charge remains available when a peer can follow',()=>{
  const s=R.create([piece('infantry',1,2),piece('infantry',1,1),
    piece('archer',3,2),piece('archer',4,2),piece('archer',5,2)]);
  assert(AI.actions(s).some(a=>a.type==='move'&&a.id==='u1'&&a.x===2&&a.y===2));
});
test('An unreachable reinforcement cannot cause a leader to wait forever',()=>{
  const cells=new Set(['2,2','3,2','4,2','5,2','0,0']);
  const walls=Array.from({length:36},(_,i)=>({x:i%6,y:Math.floor(i/6)})).filter(p=>!cells.has(p.x+','+p.y));
  const s=R.create([piece('infantry',2,2),piece('infantry',0,0),piece('archer',5,2)],0,walls);
  assert(!AI.actions(s).some(a=>a.type==='end'));
  assert.equal(AI.choose(s,options).type,'move');
});
test('Walls retain legal pursuit detours',()=>{
  const s=R.create([piece('infantry',1,2),piece('infantry',1,0),piece('archer',3,2)],0,[{x:1,y:1}]);
  const moves=AI.actions(s).filter(a=>a.type==='move'&&a.id==='u2');
  assert(moves.length);for(const move of moves)assert(R.act(R.copy(s),move).ok);
});
test('Threat estimation accounts for movable enemy blockers vacating a firing tile',()=>{
  const s=R.create([piece('infantry',1,2),piece('archer',5,2),
    piece('infantry',4,2,{atk:0,move:1})]),fixed=R.copy(s);
  fixed.units[2].move=0;
  assert(AI.evaluate(s,0)<AI.evaluate(fixed,0));
});
test('Melee cannot end instead of dealing legal damage, while the team attack cap remains binding',()=>{
  const s=R.create([piece('infantry',2,2),piece('archer',3,2)]);
  assert(AI.actions(s).some(a=>a.type==='attack'));
  assert(!AI.actions(s).some(a=>a.type==='end'));
  s.attacksUsed[0]=3;
  assert(AI.actions(s).every(a=>a.type!=='attack'));
  assert(AI.actions(s).some(a=>a.type==='end'));
});
test('Cavalry seeks kills against melee enemies even when there are no archers',()=>{
  const s=R.create([piece('cavalry',1,2),piece('infantry',4,2,{hp:2})]);
  const choice=AI.search(s,options);
  assert.deepEqual(choice.action,{type:'move',id:'u1',x:3,y:2});
  assert.equal(choice.value,10000);
});
test('Low-health melee advances toward a stronger melee enemy without retreating or waiting',()=>{
  const s=R.create([piece('infantry',1,2,{hp:1}),piece('cavalry',3,2,{hp:20,atk:10})]);
  assert.deepEqual(AI.choose(s,options),{type:'move',id:'u1',x:2,y:2});
});
test('A stationary friendly blocker remains a real strategic obstacle',()=>{
  const walls=Array.from({length:36},(_,i)=>({x:i%6,y:Math.floor(i/6)})).filter(p=>p.y!==0);
  const s=R.create([piece('infantry',0,0),piece('infantry',1,0,{move:0,atk:0}),piece('archer',5,0)],0,walls);
  assert.equal(AI.approach(s,s.units[0],[s.units[2]]),Infinity);
  assert.equal(AI.choose(s,options).type,'end');
});
test('The exact uploaded four-infantry corridor is won without illegal movement or attacks',()=>{
  const s=uploadedCorridor(),budget={maxNodes:6000,timeMs:Infinity,maxDepth:12};
  let n=0;
  while(!s.result&&n++<500){
    const action=AI.choose(s,budget);assert(R.act(s,action).ok);
    assert(s.attacksUsed.every(v=>v<=3));
    assert(s.units.every(u=>u.hp<=0||!R.wallAt(s,u.x,u.y)));
  }
  assert.equal(s.winner,0);assert(s.turn<=8);
  assert(s.units.filter(u=>u.side===0&&u.hp>0).length>=2);
});
console.log(JSON.stringify({passed:checks.length,checks},null,2));
