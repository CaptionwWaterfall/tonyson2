'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const R=require('../web/sanctuary/formation-rules.js');
const ctx=vm.createContext({FormationRules:R,localStorage:{getItem:()=>null,setItem:()=>{}}});
vm.runInContext(fs.readFileSync(require.resolve('../web/sanctuary/formation-storage.js'),'utf8')+';globalThis.Storage=FormationStorage;',ctx);
const restore=s=>R.copy(ctx.Storage.restore(JSON.stringify(s)));
const inventory=p=>[...p.hand,...p.deck,...p.discard,...(p.banished||[])].sort();
const flagged=p=>['hand','deck'].flatMap(zone=>p[zone].filter((_,i)=>p[zone+'Exile']?.[i])).sort();
function fixture(size=3,selection=0,side=0){
  const s=R.create('tony','tony',42),p=s.players[side];s.side=side;
  p.energy=3;p.hand=['tony_knife','tony_filter','tony_tactics_swap'];
  p.handExile=[false,false,true];p.discard=['tony_infantry3'];
  const options=['tony_staff','tony_infantry2','tony_knife'].slice(0,size);
  options[selection]='tony_land';p.deck=options.reverse();p.deckExile=p.deck.map((_,i)=>i%2===0);
  return s;
}
const action=(s,selection=0)=>({type:'play',index:1,target:{...s.bases[s.side]},selection});
let failed=0,passed=0;
function test(name,run){
  try{run();passed++;console.log('PASS',name);}
  catch(e){failed++;console.error('FAIL',name,'\n',e.message);}
}
for(const side of [0,1])for(const size of [1,2,3])for(let selection=0;selection<size;selection++){
  test(`land stays in hand: side ${side}, deck ${size}, pick ${selection}`,()=>{
    let s=fixture(size,selection,side);const p=s.players[side],before=inventory(p),flags=flagged(p);
    const chosenFlag=p.deckExile[p.deck.length-1-selection];
    const a=action(s,selection);
    if(side){
      assert(R.prepare(s,a).ok);assert.deepEqual(inventory(s.players[side]),before);
      s=restore(s);assert(R.confirm(s,s.pending.token).ok);
    }else assert(R.act(s,a).ok);
    const after=s.players[side];
    assert.deepEqual(after.hand,['tony_knife','tony_tactics_swap','tony_land']);assert.deepEqual(after.handExile,[false,true,chosenFlag]);
    assert.deepEqual(inventory(after),before);assert.deepEqual(flagged(after),flags);
    assert.equal(after.energy,2);assert.equal(after.basicLandsPlayed,0);
    assert.equal(after.openingRedraw,false);assert.equal(s.structures.length,0);
    assert.deepEqual(after.discard,['tony_infantry3','tony_filter']);
    s=restore(s);assert.deepEqual(s.players[side].hand,['tony_knife','tony_tactics_swap','tony_land']);
    assert.deepEqual(inventory(s.players[side]),before);
  });
}
test('invalid selections leave every field unchanged',()=>{
  for(const selection of [null,-1,3,1.5,'0']){
    const s=fixture(),before=JSON.stringify(s);
    assert(!R.act(s,action(s,selection)).ok);
    assert.equal(JSON.stringify(s),before);
  }
  const s=fixture(),a=action(s);delete a.selection;
  const before=JSON.stringify(s);assert(!R.act(s,a).ok);assert.equal(JSON.stringify(s),before);
});
test('confirmation is atomic and cannot be repeated',()=>{
  const s=fixture(3,0,1),before=inventory(s.players[1]);
  assert(R.prepare(s,action(s)).ok);const token=s.pending.token;
  assert.equal(s.players[1].energy,3);assert.deepEqual(s.players[1].hand,fixture().players[0].hand);
  assert(!R.act(s,action(s)).ok);assert(R.confirm(s,token).ok);
  const after=JSON.stringify(s);assert(!R.confirm(s,token).ok);assert.equal(JSON.stringify(s),after);
  assert.deepEqual(inventory(s.players[1]),before);
});
test('opening redraw then filtering keeps exactly the selected land',()=>{
  const s=fixture();assert(R.act(s,{type:'redraw'}).ok);
  const p=s.players[0];p.hand=['tony_knife','tony_filter','tony_infantry1'];p.handExile=[];
  p.deck=['tony_land'];p.deckExile=[];
  const before=inventory(p);assert(R.act(s,action(s)).ok);
  assert.deepEqual(s.players[0].hand,['tony_knife','tony_infantry1','tony_land']);assert.deepEqual(inventory(s.players[0]),before);
});
test('an exiling filter does not remove unrelated discard or duplicate itself',()=>{
  const s=fixture(),p=s.players[0];p.handExile[1]=true;
  const before=inventory(p),discard=[...p.discard];
  assert(R.act(s,action(s)).ok);
  assert.deepEqual(inventory(s.players[0]),before);
  assert.deepEqual(s.players[0].discard,discard);
  assert.deepEqual(s.players[0].banished,['tony_filter']);
  assert(!s.players[0].deck.includes('tony_filter'));
  assert.deepEqual(s.players[0].hand,['tony_knife','tony_tactics_swap','tony_land']);
});
console.log(`${passed} passed, ${failed} failed`);
process.exitCode=failed?1:0;
