const assert=require('node:assert/strict'),R=require('../web/sanctuary/formation-rules.js');
function setup(side=0){
  const s=R.create('tony','silica',9);s.side=side;s.units=[];s.structures=[];s.bases=[];
  const put=(card,owner,x,z)=>{const c=R.cards[card],u={...R.copy(c),card,id:'r'+s.nextId++,side:owner,x,z,hp:c.hp,maxHp:c.hp,equipment:[],sleep:false,moved:false,attacked:false};(c.type==='设施'?s.structures:s.units).push(u);return u;};
  return {s,put};
}
for(const side of [0,1]){
  const {s,put}=setup(side),a=put('shortbow',side,1,1),b=put('heavy',1-side,2,2);
  put('wall',1-side,2,1);assert.ok(R.canAttack(s,a,b),'Alternative two-step path works');
  put('tony_infantry1',1-side,1,2);assert.equal(R.canAttack(s,a,b),false);
  assert.equal(R.attackRange(s,a).some(t=>t.id===b.id&&t.target),false);
  a.range=4;assert.equal(R.canAttack(s,a,b),false,'Both flanks require a six-step detour');
  a.range=6;assert.equal(R.canAttack(s,a,b),false,'More range never permits a detour around a closed corner');
}
for(const source of ['bow','tower']){
  const {s,put}=setup(),a=put(source,0,0,2),b=put('heavy',1,2,2);
  put('wall',1,1,2);a.range=3;assert.equal(R.canAttack(s,a,b),false,'Four steps required to bypass');
  a.range=4;assert.equal(R.canAttack(s,a,b),false,'Cannot bend around the wall with more range');
  for(let z=0;z<6;z++)if(z!==2)put('wall',1,1,z);
  a.range=12;assert.equal(R.canAttack(s,a,b),false,'Full enemy wall seals every path');
}
for(const effect of ['skill','bolt','volley']){
  const {s,put}=setup(),a=put('bow',0,0,2),b=put('heavy',1,2,2);
  put('shortbow',0,5,5);put('wall',1,1,2);a.range=3;s.players[0].hand=[effect];s.players[0].energy=2;
  assert.equal(effect==='skill'?R.skillTargets(s,a).some(t=>t.id===b.id):R.targets(s,R.cards[effect]).some(t=>t.id===b.id),false);
  a.range=4;
  assert.equal(effect==='skill'?R.skillTargets(s,a).some(t=>t.id===b.id):R.targets(s,R.cards[effect]).some(t=>t.id===b.id),false);
}
console.log('PASS straight ranged attacks: Manhattan range, diagonal open/closed corners, no detours at larger ranges, archers/towers/sniper/arrow spells and highlights.');
