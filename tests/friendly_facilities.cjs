const assert=require('node:assert/strict');
const R=require('../web/sanctuary/formation-rules.js');
const put=(s,card,side,x,z)=>{
  const c=R.cards[card],u={...R.copy(c),id:'test'+s.nextId++,card,side,x,z,hp:c.hp,maxHp:c.hp,equipment:[],sleep:false,moved:false,attacked:false};
  (c.type==='设施'?s.structures:s.units).push(u);return u;
};
for(const side of [0,1])for(const c of Object.values(R.cards).filter(c=>c.type==='设施')){
  const s=R.create('tony','silica',123);s.side=side;s.structures=[];s.units=[];s.bases=[];
  const a=put(s,'shortbow',side,0,3),b=put(s,'heavy',1-side,2,3),facility=put(s,c.id,side,1,3);
  assert.ok(R.canAttack(s,a,b),'Friendly '+c.id+' must not block');
  assert.ok(R.attackRange(s,a).some(t=>t.id===b.id&&t.target));
  facility.side=1-side;
  assert.equal(!!R.canAttack(s,a,b),false,'Enemy facilities block the only length-2 path');
}
for(const side of [0,1]){
  const s=R.create('tony','silica',321);s.side=side;s.structures=[];s.units=[];
  const z=side?0:5,u=put(s,'tony_infantry1',side,0,z),post=put(s,'silica_outpost',side,1,z);
  assert.ok(R.paths(s,u).some(t=>t.x===1&&t.z===z));
  assert.ok(R.act(s,{type:'move',id:u.id,x:1,z}).ok);
  const moved=R.get(s,u.id);
  assert.equal(R.protection(s,moved).id,post.id);assert.equal(R.range(s,moved),2);
  const other=put(s,'tony_infantry1',side,2,z);
  assert.equal(R.paths(s,other).some(t=>t.x===1&&t.z===z),false,'Occupied post cannot stack units');
}
console.log('PASS every friendly facility is transparent; enemy blockers retained; both sides enter outposts, gain protection/range, and cannot stack units');
