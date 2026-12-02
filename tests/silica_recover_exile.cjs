const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const R=require('../web/sanctuary/formation-rules.js');
const ctx=vm.createContext({FormationRules:R});
vm.runInContext(fs.readFileSync(require.resolve('../web/sanctuary/formation-storage.js'),'utf8')+';this.Store=FormationStorage;',ctx);
for(const card of ['silica_wall','silica_wall2']){
  const s=R.create('silica','tony',18),c=R.cards.silica;
  s.units.push({...R.copy(c),id:'silica-test',card:'silica',side:0,x:0,z:5,hp:7,maxHp:7,equipment:[],sleep:false,moved:false,attacked:false});
  const p=s.players[0];p.hand=[card,card];p.handExile=[false,true];p.discard=[];p.energy=3;
  s.rulesRevision=4;s.units[0].skill='recover';s.units[0].recoverIds=['silica_wall','silica_wall2'];
  const restored=ctx.Store.restore(JSON.stringify(s));
  const tiles=Array.from({length:R.cards[card].placements},()=>({x:1,z:3}));
  const invalid=JSON.stringify(restored);
  assert.equal(R.act(restored,{type:'play',index:1,target:tiles[0],targets:[]}).ok,false);
  assert.equal(JSON.stringify(restored),invalid,'Invalid placement does not exile or consume');
  assert.ok(R.act(restored,{type:'play',index:1,target:tiles[0],targets:tiles}).ok);
  assert.deepEqual(restored.players[0].banished,[card]);
  assert.equal(restored.players[0].discard.includes(card),false);
  assert.equal(restored.structures.find(u=>u.barrier).hp,R.cards[card].placements*5);
  assert.equal(restored.players[0].hand[0],card);
  assert.equal(restored.players[0].handExile[0],false,'Original copy has no exile mark');
  assert.equal(R.get(restored,'silica-test').skill,'extraShot','Old recovery skill migrates to extra arrows');
  restored.players[0].energy=1;
  assert.equal(R.skillTargets(restored,R.get(restored,'silica-test')).length,0,'Extra arrows require two energy');
}
{
  const old=R.create('silica','tony',29),c=R.cards.silica;
  old.rulesRevision=4;old.players[0].energy=6;old.players[0].attacksUsed=3;
  old.units=[{...R.copy(c),id:'old-silica',card:'silica',side:0,x:0,z:5,hp:7,maxHp:7,
    equipment:[],sleep:false,attacked:true,moved:true,skill:'recover',skillUsed:true,recoverIds:['silica_wall']}];
  old.structures=[{...R.copy(R.cards.barrier_token),id:'old-wall',card:'barrier_token',side:0,x:1,z:3,hp:12,maxHp:18}];
  old.pending={token:3,action:{type:'skill',id:'old-silica',target:'old-silica',recoverCard:'silica_wall'}};
  const migrated=ctx.Store.restore(JSON.stringify(old));
  assert.equal(migrated.rulesRevision,5);assert.equal(migrated.pending,undefined);
  assert.equal(migrated.players[0].energy,6);assert.equal(migrated.players[0].attacksUsed,3);
  assert.equal(migrated.units[0].hp,7);assert.equal(migrated.units[0].skill,'extraShot');
  assert.equal(migrated.units[0].skillUsed,false);
  assert.equal(migrated.structures[0].hp,10);assert.equal(migrated.structures[0].maxHp,15);
  assert.equal(JSON.stringify(ctx.Store.restore(JSON.stringify(migrated))),JSON.stringify(migrated),'Migration runs once');
}
console.log('PASS legacy recovered copies preserve exile marks; use five-HP walls; old Silica skill migrates to extra arrows.');
