const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const R=require('../web/sanctuary/formation-rules.js');
const fresh=()=>R.create('silica','tony',42);
function unit(s,card,side,x,z){
  const c=R.cards[card],u={...R.copy(c),card,id:'test'+s.nextId++,side,x,z,hp:c.hp,maxHp:c.hp,equipment:[],sleep:false,moved:false,attacked:false};
  s.units.push(u);return u;
}
function structure(s,card,side,x,z){
  const c=R.cards[card],u={...R.copy(c),card,id:'test'+s.nextId++,side,x,z,hp:c.hp,maxHp:c.hp};
  s.structures.push(u);return u;
}
function play(s,card,target,more={}){
  s.players[s.side].hand=[card];s.players[s.side].energy=10;
  const result=R.act(s,{type:'play',index:0,target:{x:target.x,z:target.z,...(target.id?{id:target.id}:{})},...more});
  assert.ok(result.ok,result.error);return result;
}
let count=0;const test=(name,fn)=>{fn();count++;console.log('PASS',name);};
test('Silica exact thirty cards, curve, extra, stats and no free land',()=>{
  const d=R.deck('silica'),curve=[0,0,0,0];
  for(const [id,n]of Object.entries(d.list))if(!R.cards[id].basicLand)curve[R.cards[id].cost]+=n;
  assert.deepEqual(curve,[9,11,5,0]);assert.equal(d.list.tony_land,5);assert.deepEqual(d.extra,['silica']);
  assert.equal(Object.values(d.list).reduce((a,b)=>a+b,0),30);assert.equal(fresh().structures.length,0);
  assert.deepEqual(R.board,{width:6,height:6,half:3});assert.equal(fresh().terrain.length,36);assert.equal(fresh().bases[0].z,5);
  for(const [id,stats]of [['silica_archer1',[3,1,3,1]],['silica_archer2',[5,1,4,1]],['silica_archer3',[5,2,4,1]],['silica',[7,2,4,1]]])assert.deepEqual(['hp','atk','range','move'].map(k=>R.cards[id][k]),stats);
});
test('alliance summons free away from rear only beside two friendly orthogonal bows',()=>{
  const s=fresh(),a=unit(s,'silica_archer1',0,1,4),b=unit(s,'silica_archer2',0,3,4);
  s.players[0].hand=['silica_ally'];s.players[0].energy=0;
  const before=R.copy(s);assert.equal(R.act(s,{type:'play',index:0,target:{x:0,z:7}}).ok,false);assert.deepEqual(s,before);
  assert.ok(R.act(s,{type:'play',index:0,target:{x:2,z:4}}).ok);const ally=s.units.find(u=>u.card==='silica_ally');
  assert.equal(s.players[0].energy,0);assert.equal(R.attackValue(ally,s),2);
  play(s,'tony_knife',ally);assert.equal(R.attackValue(R.get(s,ally.id),s),4);
  R.get(s,a.id).z=5;assert.equal(R.attackValue(R.get(s,ally.id),s),3);
  R.get(s,b.id).side=1;assert.equal(R.attackValue(R.get(s,ally.id),s),2);
});
test('barriers exact allocation, stack hp, own half and atomic invalid placement',()=>{
  const s=fresh();s.players[0].hand=['silica_wall'];const before=R.copy(s);
  assert.equal(R.act(s,{type:'play',index:0,target:{x:0,z:4},targets:[{x:0,z:4}]}).ok,false);assert.deepEqual(s,before);
  play(s,'silica_wall',{x:0,z:4},{targets:[{x:0,z:4},{x:0,z:4},{x:1,z:4}]});
  assert.equal(s.structures.length,2);assert.equal(s.structures[0].hp,10);
  assert.equal(R.cards.barrier_token.hp,5);
  s.structures[0].hp=7;play(s,'silica_wall2',{x:0,z:4},{targets:Array(5).fill({x:0,z:4})});
  assert.equal(s.structures[0].hp,15);assert.equal(s.structures[0].maxHp,15);
  s.players[0].hand=['silica_wall'];const old=R.copy(s);
  assert.equal(R.act(s,{type:'play',index:0,target:{x:0,z:2},targets:Array(3).fill({x:0,z:2})}).ok,false);assert.deepEqual(s,old);
});
test('friendly barriers transparent, enemy barriers stop arrows on either side',()=>{
  for(const side of [0,1])for(const friendly of [true,false]){
    const s=fresh();s.side=side;const a=unit(s,'silica_archer2',side,0,4),b=unit(s,'tony_infantry1',1-side,0,1);
    structure(s,'barrier_token',friendly?side:1-side,0,3);
    assert.equal(R.canAttack(s,a,b),friendly);
  }
});
test('outpost protects same-cell unit, provides range and intercepts targets until destroyed',()=>{
  const s=fresh(),a=unit(s,'silica_archer2',0,0,4),b=unit(s,'silica_archer1',1,0,1),post=structure(s,'silica_outpost',1,0,1);
  assert.equal(R.range(s,b),4);assert.equal(R.canAttack(s,a,b),false);assert.ok(R.canAttack(s,a,post));
  assert.ok(R.attackRange(s,a).some(t=>t.id===post.id&&t.target));s.players[0].hand=['basebolt'];
  assert.equal(R.targets(s,R.cards.basebolt).some(t=>t.id===b.id),false);
  R.get(s,a.id).atk=5;assert.ok(R.act(s,{type:'attack',id:a.id,target:post.id}).ok);
  assert.ok(R.get(s,b.id));assert.equal(R.protection(s,R.get(s,b.id)),undefined);assert.equal(R.range(s,R.get(s,b.id)),3);
  R.get(s,a.id).attacked=false;assert.ok(R.canAttack(s,R.get(s,a.id),R.get(s,b.id)));
});
test('build outpost on own unit, move in and out, cannot stack two units',()=>{
  const s=fresh(),a=unit(s,'silica_archer1',0,0,5);play(s,'silica_outpost',a);
  assert.ok(R.protection(s,R.get(s,a.id)));assert.ok(R.act(s,{type:'move',id:a.id,x:1,z:5}).ok);
  assert.equal(R.protection(s,R.get(s,a.id)),undefined);const b=unit(s,'silica_archer1',0,0,4);
  assert.ok(R.paths(s,b).some(t=>t.x===0&&t.z===5));assert.ok(R.act(s,{type:'move',id:b.id,x:0,z:5}).ok);
  R.get(s,a.id).moved=false;assert.equal(R.paths(s,R.get(s,a.id)).some(t=>t.x===0&&t.z===5),false);
});
test('poison adds three stacks on damage, ticks own turns only, decrements and never hits station',()=>{
  const s=fresh(),a=unit(s,'silica_archer2',0,0,4),b=unit(s,'tony_infantry3',1,0,2);
  play(s,'silica_poison',a);assert.ok(R.act(s,{type:'attack',id:a.id,target:b.id}).ok);
  assert.equal(R.get(s,b.id).poison,3);assert.equal(R.get(s,b.id).hp,8);
  assert.ok(R.needsConfirmation(s,{type:'end'}));assert.ok(R.prepare(s,{type:'end'}).ok);
  assert.equal(R.get(s,b.id).hp,8);assert.ok(R.confirm(s,s.pending.token).ok);
  assert.equal(R.get(s,b.id).hp,7);assert.equal(R.get(s,b.id).poison,2);
  R.act(s,{type:'end'});assert.equal(R.get(s,b.id).hp,7);R.act(s,{type:'end'});assert.equal(R.get(s,b.id).hp,6);
  s.side=0;R.get(s,a.id).attacked=false;const p=structure(s,'silica_outpost',1,0,3);
  R.act(s,{type:'attack',id:a.id,target:p.id});assert.equal(R.get(s,p.id).poison,undefined);
});
test('gale pushes all opponents three, front follows rear, blocker and edge stop',()=>{
  const s=fresh(),front=unit(s,'tony_infantry1',1,0,5),rear=unit(s,'tony_infantry1',1,0,4),blocked=unit(s,'tony_infantry1',1,1,3);
  structure(s,'barrier_token',1,1,2);const ally=unit(s,'silica_archer1',0,4,4);
  const result=play(s,'silica_gale',s.bases[0]);assert.equal(R.get(s,front.id).z,2);assert.equal(R.get(s,rear.id).z,1);
  assert.equal(R.get(s,blocked.id).z,3);assert.equal(R.get(s,ally.id).z,4);assert.equal(result.events.filter(e=>e.type==='move').length,2);
  s.side=1;R.get(s,ally.id).z=4;play(s,'silica_gale',s.bases[1]);assert.equal(R.get(s,ally.id).z,5);
});
test('Silica exact printed cost sacrifices, includes zero fee optionally, atomic invalid totals',()=>{
  const s=fresh(),a=unit(s,'silica_archer2',0,0,5),b=unit(s,'silica_archer3',0,3,4),zero=unit(s,'silica_archer1',0,5,4);
  const old=R.copy(s);assert.equal(R.act(s,{type:'extra',card:'silica',target:a,sacrifices:[b.id,zero.id]}).ok,false);assert.deepEqual(s,old);
  assert.ok(R.act(s,{type:'extra',card:'silica',target:b,sacrifices:[a.id,b.id]}).ok);
  assert.equal(s.units.length,2);assert.ok(R.get(s,zero.id));assert.equal(s.players[0].extra.length,0);
  const silica=s.units.find(u=>u.card==='silica');assert.equal(silica.hp,7);assert.equal(silica.sleep,true);
});
test('repeatable extra arrows cost two each, share poison but not ordinary attack quota',()=>{
  const s=fresh(),u=unit(s,'silica',0,0,4),enemy=unit(s,'tony_infantry3',1,0,2);
  u.equipment=['silica_poison'];s.players[0].energy=6;s.players[0].attacksUsed=2;
  assert.ok(R.act(s,{type:'attack',id:u.id,target:enemy.id}).ok);
  assert.equal(s.players[0].attacksUsed,3);
  for(let i=0;i<3;i++){
    assert.ok(R.act(s,{type:'skill',id:u.id,target:enemy.id}).ok);
    assert.equal(s.players[0].energy,4-i*2);assert.equal(s.players[0].attacksUsed,3);
    assert.equal(R.get(s,u.id).skillUsed,false);assert.equal(R.get(s,u.id).attacked,true);
  }
  assert.equal(R.get(s,enemy.id).hp,1);assert.equal(R.get(s,enemy.id).poison,12);
  const before=R.copy(s);
  assert.equal(R.act(s,{type:'skill',id:u.id,target:enemy.id}).ok,false);assert.deepEqual(s,before);
  assert.equal(R.describe(s,{type:'skill',id:u.id,target:enemy.id}).cost,2);
  assert.match(R.describe(s,{type:'skill',id:u.id,target:enemy.id}).text,/可重复/);
});
test('extra shots obey sleep, sight and outpost protection; can kill bases after three attacks',()=>{
  const s=fresh(),u=unit(s,'silica',0,0,4),enemy=unit(s,'tony_infantry1',1,0,1);
  s.players[0].energy=2;structure(s,'barrier_token',1,0,3);
  assert.equal(R.skillTargets(s,u).some(t=>t.id===enemy.id),false);
  s.structures=[];const post=structure(s,'silica_outpost',1,0,1);
  assert.equal(R.skillTargets(s,u).some(t=>t.id===enemy.id),false);
  assert.ok(R.skillTargets(s,u).some(t=>t.id===post.id));
  u.sleep=true;assert.equal(R.skillTargets(s,u).length,0);
  for(const level of ['weak','normal','extreme']){
    const battle=fresh(),silica=unit(battle,'silica',0,3,3);
    battle.players[0].hand=[];battle.players[0].energy=2;battle.players[0].attacksUsed=3;
    battle.bases[1].hp=2;silica.attacked=true;silica.moved=true;
    const a=R.ai(battle,0,level);assert.equal(a.type,'skill',level);
    assert.ok(R.act(battle,a).ok);assert.equal(battle.winner,0);assert.equal(battle.players[0].attacksUsed,3);
  }
});
test('database migration preserves existing user edits and saves Silica mechanics and extra',()=>{
  const memory=new Map(),old={version:1,cards:Object.values(R.cards).filter(c=>c.designed&&!c.id.startsWith('silica')).map(R.copy),decks:[R.copy(R.deck('tony'))]};
  old.cards.find(c=>c.id==='tony_infantry1').hp=8;memory.set('formation-user-database-v1',JSON.stringify(old));
  const ctx={FormationRules:R,localStorage:{getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v)}};
  vm.createContext(ctx);vm.runInContext(fs.readFileSync('web/sanctuary/formation-storage.js','utf8')+'\n'+fs.readFileSync('web/sanctuary/formation-database.js','utf8')+'\nthis.DB=FormationDatabase;this.Storage=FormationStorage;',ctx);
  assert.equal(ctx.DB.data.cards.length,23);assert.equal(ctx.DB.data.cards.find(c=>c.id==='tony_infantry1').hp,8);assert.equal(ctx.DB.data.decks.length,2);
  const safe=ctx.DB.save(ctx.DB.data);assert.ok(safe.cards.find(c=>c.id==='silica_ally').allianceSummon);assert.deepEqual(Array.from(safe.decks[1].extra),['silica']);
  const s=fresh(),u=unit(s,'silica_archer1',0,0,5);structure(s,'silica_outpost',0,0,5);s.players[0].hand=['silica_wall'];s.players[0].handExile=[false];s.cardChoice={index:0,targets:[{x:1,z:4},{x:1,z:4}]};
  const restored=ctx.Storage.restore(JSON.stringify(s));assert.equal(restored.cardChoice.targets.length,2);assert.ok(R.protection(restored,R.get(restored,u.id)));
  const invalid=R.copy(s);unit(invalid,'silica_archer1',0,0,5);assert.throws(()=>ctx.Storage.restore(JSON.stringify(invalid)));
  const eight=R.copy(s);eight.cardChoice.targets=[{x:1,z:6},{x:1,z:6}];eight.terrain=Array.from({length:48},()=>({type:'plain',owner:null}));eight.bases[0].z=7;
  eight.units[0].z=6;eight.structures[0].z=6;unit(eight,'silica_archer2',0,2,4);unit(eight,'silica_archer3',1,2,3);
  eight.terrain[3*6+4]={type:'ridge',owner:1};
  const migrated=ctx.Storage.restore(JSON.stringify(eight));assert.equal(migrated.terrain.length,36);assert.equal(migrated.units.length,3);assert.equal(migrated.bases[0].z,5);
  assert.ok(migrated.units.every(u=>u.z>=0&&u.z<6));assert.ok(R.protection(migrated,migrated.units[0]));assert.equal(migrated.terrain.filter(t=>t.type==='ridge').length,1);
  assert.equal(ctx.Storage.restore(JSON.stringify(migrated)).log.length,migrated.log.length);
});
test('all Silica AI levels select legal actions and finish turns',()=>{
  for(const level of ['weak','normal','extreme']){
    const s=fresh();s.players[0].hand=['silica_wall2','silica_outpost','silica_ally','silica_poison','silica_gale'];s.players[0].energy=3;
    unit(s,'silica_archer2',0,1,5);unit(s,'silica_archer3',0,3,5);unit(s,'tony_infantry1',1,1,2);
    for(let i=0;i<70&&s.side===0;i++){const a=R.ai(s,0,level);assert.ok(a);const result=R.act(s,a);assert.ok(result.ok,JSON.stringify(a)+' '+result.error);}
    assert.equal(s.side,1);
  }
});
console.log(count+' Silica tests passed');
