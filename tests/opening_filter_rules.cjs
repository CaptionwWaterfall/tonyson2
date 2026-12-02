const assert=require('node:assert/strict');
const R=require('../web/sanctuary/formation-rules.js');
const counts=p=>[...p.hand,...p.deck,...p.discard].sort();
let checks=0;
function check(name,fn){fn();checks++;console.log('PASS',name);}
check('opening redraw preserves the complete deck and is deterministic',()=>{
  const a=R.create('tony','silica',42),b=R.copy(a),before=counts(a.players[0]);
  assert(R.canRedraw(a));assert(R.act(a,{type:'redraw'}).ok);
  assert(R.act(b,{type:'redraw'}).ok);assert.deepEqual(a,b);
  assert.equal(a.players[0].hand.length,3);assert.deepEqual(counts(a.players[0]),before);
  const saved=JSON.stringify(a);assert(!R.act(a,{type:'redraw'}).ok);assert.equal(JSON.stringify(a),saved);
});
check('first successful action closes redraw; failed action preserves it',()=>{
  const s=R.create('tony','tony',22);
  assert(!R.act(s,{type:'play',index:99,target:s.bases[0]}).ok);assert(R.canRedraw(s));
  s.players[0].hand=['tony_land'];assert(R.act(s,{type:'play',index:0,target:{x:0,z:5}}).ok);
  assert(!R.canRedraw(s));
});
check('AI redraws an opening without resource cards at every difficulty',()=>{
  for(const d of R.difficulties){
    const s=R.create('tony','silica',22);assert(R.act(s,{type:'end'}).ok);
    s.players[1].hand=['silica_archer1','silica_wall','silica_poison'];
    const a=R.ai(s,1,d.id);assert.equal(a.type,'redraw');assert(R.needsConfirmation(s,a));
    const before=counts(s.players[1]),pending=R.prepare(s,a);assert(pending.ok);
    assert.deepEqual(counts(s.players[1]),before);assert(R.confirm(s,pending.pending.token).ok);
    assert.equal(s.players[1].hand.length,3);assert.deepEqual(counts(s.players[1]),before);
    assert(!R.canRedraw(s));assert(!R.confirm(s,pending.pending.token).ok);
  }
});
check('AI with a resource card keeps opening, and later turns cannot redraw',()=>{
  const s=R.create('tony','silica',22);R.act(s,{type:'end'});
  s.players[1].hand=['tony_land','silica_archer1','silica_wall'];
  assert(R.hasResource(s,1));assert.notEqual(R.ai(s,1,'weak').type,'redraw');
  R.act(s,{type:'end'});assert(!R.canRedraw(s));
});
check('filter selecting land in all top positions retains one land and every card',()=>{
  for(const size of [1,2,3,8])for(let selection=0;selection<Math.min(3,size);selection++){
    const s=R.create('tony','tony',42),p=s.players[0];
    p.hand=['tony_knife','tony_filter','tony_infantry1'];p.energy=1;
    p.deck=Array(size).fill('tony_staff');p.deck[size-1-selection]='tony_land';
    const before=counts(p),a={type:'play',index:1,target:s.bases[0],selection};
    assert(R.act(s,a).ok);assert.deepEqual(s.players[0].hand,['tony_knife','tony_infantry1','tony_land']);
    assert.deepEqual(counts(s.players[0]),before);assert.equal(s.players[0].energy,0);
    const saved=JSON.stringify(s);assert(!R.act(s,a).ok);assert.equal(JSON.stringify(s),saved);
  }
});
check('invalid filter selection never spends energy or alters hand',()=>{
  const s=R.create('tony','tony',42);s.players[0].hand=['tony_filter'];s.players[0].energy=1;
  const before=JSON.stringify(s);
  assert(!R.act(s,{type:'play',index:0,target:s.bases[0],selection:99}).ok);
  assert.equal(JSON.stringify(s),before);
});
console.log(`${checks} opening/filter checks passed`);
