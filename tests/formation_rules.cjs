const assert=require('node:assert/strict');
const R=require('../web/sanctuary/formation-rules.js');
let count=0;
function test(name,fn){fn();count++;console.log('PASS',name);}
const fresh=()=>R.create('rush','bastion',42);
const unit=(s,card,side,x,z)=>{const c=R.cards[card];const u={...R.copy(c),card,id:'test'+s.nextId++,side,x,z,maxHp:c.hp,hp:c.hp,equipment:[],sleep:false,moved:false,attacked:false,bonusMove:0};s.units.push(u);return u;};
test('four legacy decks retain thirty cards, five categories and extra cards',()=>{const legacy=R.decks.filter(d=>!d.designed);assert.equal(legacy.length,4);for(const d of R.decks)assert.equal(Object.values(d.list).reduce((a,b)=>a+b),30);for(const d of legacy){assert.equal(new Set(Object.keys(d.list).map(id=>R.cards[id].type)).size,5);assert.equal(d.extra.length,2);}for(const c of Object.values(R.cards).filter(c=>!c.designed)){assert.equal(c.tier,undefined);assert.equal(/一级|二级|升级|弃.*张/.test(c.text),false);}});
test('seed determinism and initial three cards',()=>{assert.deepEqual(fresh(),fresh());const s=fresh();assert.equal(s.players[0].hand.length,3);assert.equal(s.players[0].deck.length,27);});
test('end turn draws three and never reshuffles',()=>{const s=fresh();R.act(s,{type:'end'});assert.equal(s.players[1].hand.length,3);s.players[0].deck=[];s.players[0].discard=['spear'];const n=s.players[0].hand.length;R.act(s,{type:'end'});assert.equal(s.players[0].hand.length,n);assert.equal(s.players[0].discard.length,1);assert.equal(s.winner,null);});
test('illegal play is atomic',()=>{const s=fresh();s.players[0].hand=['horse'];const old=R.copy(s);assert.equal(R.act(s,{type:'play',index:0,target:{x:0,z:0}}).ok,false);assert.deepEqual(s,old);});
test('summon costs energy, sickness and one movement per turn',()=>{const s=fresh();s.players[0].hand=['horse'];s.players[0].energy=0;assert.equal(R.act(s,{type:'play',index:0,target:{x:1,z:4}}).ok,false);s.players[0].energy=1;assert.ok(R.act(s,{type:'play',index:0,target:{x:1,z:4}}).ok);assert.equal(s.players[0].energy,0);const u=s.units[0];assert.equal(R.paths(s,u).length,0);R.act(s,{type:'end'});R.act(s,{type:'end'});assert.ok(R.act(s,{type:'move',id:u.id,x:1,z:2}).ok);assert.equal(R.paths(s,R.get(s,u.id)).length,0);});
test('facility automatically produces once and outgoing fees remain',()=>{const s=fresh();assert.equal(s.structures[0].hp,6);assert.equal(s.players[0].energy,1);const old=R.copy(s);assert.equal(R.act(s,{type:'produce',id:'well0'}).ok,false);assert.deepEqual(s,old);s.players[0].energy=4;R.act(s,{type:'end'});assert.equal(s.players[0].energy,4);assert.equal(s.players[1].energy,1);assert.equal(R.act(s,{type:'produce',id:'well1'}).ok,false);R.act(s,{type:'end'});assert.equal(s.players[1].energy,1);assert.equal(s.players[0].energy,1);assert.equal(R.act(s,{type:'produce',id:'well0'}).ok,false);});
test('equipment spends fees, does not discard other hand cards',()=>{const s=fresh(),u=unit(s,'horse',0,1,4);s.players[0].hand=['blade','heal'];s.players[0].energy=0;assert.equal(R.act(s,{type:'play',index:0,target:{id:u.id,x:1,z:4}}).ok,false);s.players[0].energy=1;assert.ok(R.act(s,{type:'play',index:0,target:{id:u.id,x:1,z:4}}).ok);assert.deepEqual(s.players[0].hand,['heal']);assert.equal(s.players[0].energy,0);assert.equal(R.get(s,u.id).atk,5);assert.equal(s.players[0].discard.length,1);});
test('one-fee skill once, independent from attack',()=>{const s=fresh(),u=unit(s,'bow',0,0,4),v=unit(s,'horse',1,0,2);R.act(s,{type:'produce',id:'well0'});assert.ok(R.act(s,{type:'skill',id:u.id,target:v.id}).ok);assert.equal(s.players[0].energy,0);assert.equal(R.get(s,v.id).hp,2);assert.equal(R.get(s,u.id).attacked,false);assert.equal(R.act(s,{type:'skill',id:u.id,target:v.id}).ok,false);});
test('formation sacrifices all members, once only',()=>{const s=fresh();for(const [x,z]of [[2,2],[1,3],[3,3]])unit(s,'horse',0,x,z);const action={type:'extra',card:'wedge',target:{x:2,z:2}};assert.ok(R.act(s,action).ok);assert.equal(s.units.length,1);assert.equal(s.units[0].card,'wedge');assert.equal(s.players[0].extra.includes('wedge'),false);assert.equal(R.act(s,action).ok,false);});
test('extra summons selected scattered sacrifices including newly summoned units',()=>{
  const s=fresh(),a=unit(s,'horse',0,0,0),b=unit(s,'horse',0,5,5),kept=unit(s,'horse',0,2,3);a.sleep=b.sleep=true;
  const action={type:'extra',card:'lance',sacrifices:[a.id,b.id],target:{id:b.id,x:b.x,z:b.z}};
  assert.ok(R.act(s,action).ok);assert.ok(R.get(s,kept.id));assert.equal(R.get(s,a.id),undefined);assert.equal(R.get(s,b.id),undefined);
  const summoned=s.units.find(u=>u.card==='lance');assert.equal(summoned.x,5);assert.equal(summoned.z,5);assert.ok(summoned.sleep);
});
test('extra sacrifices reject duplicates, wrong side, count and occupied non-sacrifice landing atomically',()=>{
  const s=fresh(),a=unit(s,'horse',0,0,0),b=unit(s,'horse',0,5,5),enemy=unit(s,'horse',1,3,3);
  for(const [ids,target]of [[[a.id,a.id],a],[[a.id,enemy.id],a],[[a.id],a],[[a.id,b.id],s.bases[0]]]){
    const old=R.copy(s);assert.equal(R.act(s,{type:'extra',card:'lance',sacrifices:ids,target:{id:target.id,x:target.x,z:target.z}}).ok,false);assert.deepEqual(s,old);
  }
});
test('mixed extra sacrifices require the exact troop counts without adjacency',()=>{
  const s=fresh();s.players[0].extra=['escort'];const a=unit(s,'wing',0,0,0),b=unit(s,'bow',0,5,5),wrong=unit(s,'spear',0,1,3);
  assert.equal(R.sacrifices(s,R.cards.escort,[a.id,wrong.id]),null);
  assert.ok(R.act(s,{type:'extra',card:'escort',sacrifices:[b.id,a.id],target:{id:b.id,x:5,z:5}}).ok);assert.ok(R.get(s,wrong.id));
});
test('bows shoot through friendly units on either side',()=>{
  for(const side of [0,1]){const s=fresh();s.side=side;const a=unit(s,'bow',side,0,4),b=unit(s,'spear',1-side,0,1),front=unit(s,'spear',side,0,3);
    assert.ok(R.canAttack(s,a,b));assert.ok(R.attackRange(s,a).some(t=>t.id===b.id&&t.target));assert.ok(R.act(s,{type:'attack',id:a.id,target:b.id}).ok);assert.equal(R.get(s,b.id).hp,2);assert.equal(R.get(s,front.id).hp,5);
  }
});
test('bow skills and arrow spells share friendly-unit transparency',()=>{
  for(const action of ['skill','bolt','volley']){const s=fresh(),a=unit(s,'bow',0,0,4),b=unit(s,'horse',1,0,1),front=unit(s,'spear',0,0,3);s.players[0].energy=2;
    if(action==='skill'){assert.ok(R.skillTargets(s,a).some(t=>t.id===b.id));assert.ok(R.act(s,{type:'skill',id:a.id,target:b.id}).ok);}
    else {if(action==='volley')unit(s,'bow',0,3,4);s.players[0].hand=[action];assert.ok(R.targets(s,R.cards[action]).some(t=>t.id===b.id));assert.ok(R.act(s,{type:'play',index:0,target:{id:b.id,x:b.x,z:b.z}}).ok);}
    assert.equal(R.get(s,front.id).hp,5);
  }
});
test('enemy units and structures block arrows; friendly facilities and units are transparent',()=>{
  for(const kind of ['enemy','friendly-wall','enemy-wall','base']){const s=fresh(),a=unit(s,'bow',0,0,4),b=unit(s,'horse',1,0,1);
    if(kind==='enemy')unit(s,'spear',1,0,3);
    else if(kind==='base'){s.bases[0].x=0;s.bases[0].z=3;}
    else s.structures.push({...R.cards.wall,id:'block',card:'wall',side:kind==='friendly-wall'?0:1,x:0,z:3,hp:5});
    const allowed=kind==='friendly-wall'||kind==='base';
    assert.equal(R.canAttack(s,a,b),allowed);s.players[0].energy=2;assert.equal(R.skillTargets(s,a).some(t=>t.id===b.id),allowed);
  }
  const s=fresh(),target=unit(s,'horse',1,0,1);unit(s,'spear',0,0,3);const tower={...R.cards.tower,id:'tower',card:'tower',side:0,x:0,z:4,hp:4};s.structures.push(tower);assert.equal(R.canAttack(s,tower,target),true);
});
test('attack range includes empty cells, respects walls and action state',()=>{const s=fresh(),u=unit(s,'bow',0,0,4);assert.ok(R.attackRange(s,u).some(t=>t.x===0&&t.z===1));assert.equal(R.attackRange(s,u).some(t=>t.x===1&&t.z===3),true);s.structures.push({...R.cards.wall,id:'w',card:'wall',side:1,x:0,z:3,hp:5});assert.equal(R.attackRange(s,u).some(t=>t.x===0&&t.z===2),false);u.attacked=true;assert.deepEqual(R.attackRange(s,u),[]);});
test('trap triggers on ground, ignored by flying',()=>{for(const card of ['horse','wing']){const s=fresh(),u=unit(s,card,0,1,4);s.structures.push({...R.cards.trap,id:'traptest',card:'trap',side:1,x:1,z:3,hp:1});assert.ok(R.act(s,{type:'move',id:u.id,x:1,z:3}).ok);assert.equal(R.get(s,u.id).hp,card==='horse'?1:4);assert.equal(s.structures.some(u=>u.id==='traptest'),card==='wing');}});
test('base kill wins and freezes game',()=>{const s=fresh(),u=unit(s,'horse',0,3,1);s.bases[1].hp=2;assert.ok(R.act(s,{type:'attack',id:u.id,target:'base1'}).ok);assert.equal(s.winner,0);assert.equal(R.act(s,{type:'end'}).ok,false);});
test('all matchups complete automated turns without illegal actions',()=>{for(const a of R.decks)for(const b of R.decks){const s=R.create(a.id,b.id,7);for(let turn=0;turn<12&&s.winner===null;turn++){assert.ok(R.act(s,{type:'end'}).ok);let n=0;while(s.side===1&&s.winner===null){const act=R.ai(s);assert.ok(R.act(s,act).ok,JSON.stringify(act));assert.ok(++n<100,'AI must finish turn');} } }});
test('enemy production skips confirmation and cannot repeat',()=>{
  const s=fresh();s.side=1;const a={type:'produce',id:'well1'};
  assert.equal(R.needsConfirmation(s,a),false);assert.ok(R.act(s,a).ok);assert.equal(s.players[1].energy,1);
  const after=R.copy(s);assert.equal(R.act(s,a).ok,false);assert.deepEqual(s,after);
});
test('confirmation persists without changing board, costs, hand or history',()=>{
  const s=fresh();s.side=1;s.players[1].energy=2;s.players[1].hand=['bolt'];const a=unit(s,'bow',1,0,1),b=unit(s,'horse',0,0,3);
  const old=R.copy(s),action={type:'play',index:0,target:{id:b.id,x:b.x,z:b.z}};
  assert.ok(R.needsConfirmation(s,action));assert.ok(R.prepare(s,action).ok);
  assert.deepEqual(s.units,old.units);assert.deepEqual(s.players,old.players);assert.deepEqual(s.log,old.log);
  assert.equal(/生命|test\d|牌库/.test(s.pending.description.target),false);
  assert.equal(R.act(s,{type:'end'}).ok,false);
  const loaded=JSON.parse(JSON.stringify(s)),token=loaded.pending.token,result=R.confirm(loaded,token);
  assert.ok(result.ok);assert.equal(R.get(loaded,b.id).hp,1);assert.equal(loaded.players[1].hand.length,0);
  assert.equal(result.events.find(e=>e.type==='damage').amount,3);
  const done=R.copy(loaded);assert.equal(R.confirm(loaded,token).ok,false);assert.deepEqual(loaded,done);
});
test('skill confirmation spends exactly once and no premature damage',()=>{
  const s=fresh();s.side=1;s.players[1].energy=2;const a=unit(s,'bow',1,0,1),b=unit(s,'horse',0,0,3);
  assert.ok(R.prepare(s,{type:'skill',id:a.id,target:b.id}).ok);assert.equal(s.players[1].energy,2);assert.equal(R.get(s,b.id).hp,4);
  assert.ok(R.confirm(s,s.pending.token).ok);assert.equal(s.players[1].energy,1);assert.equal(R.get(s,b.id).hp,2);assert.equal(R.get(s,a.id).skillUsed,true);
});
test('trap waits before movement and resolves removal and damage once',()=>{
  const s=fresh(),u=unit(s,'horse',0,0,4);s.structures.push({...R.cards.trap,id:'tr',card:'trap',name:'绊索',side:1,x:0,z:3,hp:1});
  const a={type:'move',id:u.id,x:0,z:3};assert.ok(R.needsConfirmation(s,a));assert.ok(R.prepare(s,a).ok);
  assert.equal(R.get(s,u.id).z,4);assert.ok(R.get(s,'tr'));assert.equal(s.pending.description.card,'trap');
  const result=R.confirm(s,s.pending.token);assert.ok(result.ok);assert.equal(R.get(s,u.id).hp,1);assert.equal(R.get(s,'tr'),undefined);
  assert.equal(result.events.filter(e=>e.type==='damage').length,1);
});
test('structured armor, healing, resources and complete uncapped history',()=>{
  const s=fresh(),a=unit(s,'horse',0,0,3),b=unit(s,'spear',1,0,2);unit(s,'spear',1,1,2);
  const result=R.act(s,{type:'attack',id:a.id,target:b.id}),damage=result.events.find(e=>e.type==='damage');
  assert.equal(damage.raw,3);assert.equal(damage.armor,1);assert.equal(damage.amount,2);assert.equal(damage.before-damage.after,2);
  s.players[0].hand=['heal'];R.get(s,a.id).hp=1;const heal=R.act(s,{type:'play',index:0,target:{id:a.id,x:0,z:3}});assert.ok(heal.ok);assert.equal(heal.events.find(e=>e.type==='heal').amount,3);
  s.log=Array.from({length:230},()=>({text:'历史',turn:1,side:0}));assert.ok(R.act(s,{type:'end'}).ok);assert.ok(s.log.length>230);
});
test('public target ID must match its actual square',()=>{
  const s=fresh(),u=unit(s,'horse',0,1,4);s.players[0].hand=['armor'];
  const old=R.copy(s);assert.equal(R.act(s,{type:'play',index:0,target:{id:u.id,x:5,z:5}}).ok,false);assert.deepEqual(s,old);
});
test('AI decisions ignore opponent hidden hand and both deck orders',()=>{
  const s=fresh();s.side=1;const a=R.ai(s),other=R.copy(s);other.players[0].hand=['volley','volley'];other.players[0].deck.reverse();other.players[1].deck.reverse();assert.deepEqual(R.ai(other),a);
});
test('every non-unit card and every formation supports atomic effect confirmation',()=>{
  for(const c of Object.values(R.cards).filter(c=>c.type!=='单位')){
    const s=fresh();s.side=1;s.players[1].energy=20;s.players[1].hand=[c.id];s.players[1].extra=[c.id];
    if(c.type==='额外'){
      if(c.sacrificeCount){unit(s,'tony_infantry1',1,0,1);unit(s,'tony_infantry2',1,1,1);}
      else if(c.sacrificeCost){unit(s,'silica_archer2',1,0,1);unit(s,'silica_archer3',1,2,1);}
      else for(const [dx,dz,troop]of c.pattern)unit(s,{'骑兵':'horse','枪兵':'spear','弓兵':'bow','飞行':'wing'}[troop],1,2+dx,3-dz);
    }else{
      unit(s,'bow',1,0,0);unit(s,'bow',1,5,1);const w=unit(s,'wing',1,1,0),h=unit(s,'horse',1,2,1);w.moved=h.moved=true;h.hp=1;
      unit(s,'horse',0,0,2);unit(s,'horse',0,3,1);s.bases[1].hp=17;
      if(['infantryBuff','infantrySwap'].includes(c.effect)){unit(s,'tony_infantry1',1,2,0);unit(s,'tony_infantry2',1,4,1);}
    }
    const target=R.targets(s,c)[0];assert.ok(target,c.id+' must have a target');
    const action=c.type==='额外'?{type:'extra',card:c.id,target}:R.playAction(s,0,target);
    assert.ok(R.needsConfirmation(s,action),c.id);const old=R.copy(s);assert.ok(R.prepare(s,action).ok,c.id);
    assert.deepEqual(s.units,old.units);assert.deepEqual(s.terrain,old.terrain);assert.deepEqual(s.players,old.players);
    assert.ok(R.confirm(s,s.pending.token).ok,c.id);assert.equal(s.pending,undefined);
  }
});
test('a tile accepts only one terrain card, rejects all replacement without consuming cards',()=>{
  for(const side of [0,1]){const s=fresh();s.side=side;s.players[side].hand=['grass','grass','road'];const t={x:0,z:side?1:4};
    assert.ok(R.act(s,{type:'play',index:0,target:t}).ok);
    for(const index of [0,1]){const c=R.cards[s.players[side].hand[index]],old=R.copy(s);
      assert.equal(R.targets(s,c).some(p=>p.x===t.x&&p.z===t.z),false);
      assert.equal(R.act(s,{type:'play',index,target:t}).ok,false);assert.deepEqual(s,old);
    }
    assert.ok(R.act(s,{type:'play',index:1,target:{x:1,z:t.z}}).ok);
  }
});
test('road, wind and grass refresh and expire by the original turn rules',()=>{
  const s=fresh(),u=unit(s,'wing',0,0,4);s.players[0].hand=['wind'];u.hp=1;
  assert.ok(R.act(s,{type:'play',index:0,target:{id:u.id,x:0,z:4}}).ok);assert.equal(R.get(s,u.id).bonusMove,2);
  s.terrain[24]={type:'grass',owner:0};R.act(s,{type:'end'});R.act(s,{type:'end'});
  assert.equal(R.get(s,u.id).bonusMove,0);assert.equal(R.get(s,u.id).hp,3);
  const horse=unit(s,'horse',0,1,4);s.terrain[25]={type:'road',owner:0};R.act(s,{type:'end'});R.act(s,{type:'end'});
  assert.equal(R.get(s,horse.id).bonusMove,2);
});
test('all sixteen matchups run complete games or expose stalemates',()=>{
  const results=[];
  for(const a of R.decks)for(const b of R.decks){
    const s=R.create(a.id,b.id,2026);let n=0;
    while(s.winner===null&&s.turn<=100){
      const action=R.ai(s,s.side);assert.ok(action);
      if(R.needsConfirmation(s,action)){assert.ok(R.prepare(s,action).ok);assert.ok(R.confirm(s,s.pending.token).ok);}
      else assert.ok(R.act(s,action).ok,JSON.stringify(action));
      assert.ok(++n<10000);
    }
    results.push({a:a.id,b:b.id,winner:s.winner,turn:s.turn,actions:n,exhausted:s.units.length===0&&s.players.every(p=>p.deck.length===0&&!p.hand.some(id=>R.cards[id].type==='单位'))});
  }
  console.log('MATCHES',JSON.stringify(results));
  assert.ok(results.every(r=>r.winner!==null||r.exhausted),'Any unresolved pairing must have exhausted all mobile combat units');
});
test('three AI difficulties preserve live state and return legal actions',()=>{
  assert.deepEqual(R.difficulties.map(d=>d.id),['weak','normal','extreme']);
  for(const level of R.difficulties.map(d=>d.id)){
    const s=fresh();s.side=1;s.aiDifficulty=level;R.act(s,{type:'produce',id:'well1'});
    s.players[1].hand=['bow','spear','ridge'];s.players[1].energy=3;
    unit(s,'bow',1,0,1);unit(s,'horse',0,0,3);
    const before=R.copy(s),action=R.ai(s);
    assert.deepEqual(s,before,'search must not change actual state, history or cards');
    assert.ok(R.act(R.copy(s),action).ok,level);
    s.pending={token:1};assert.equal(R.ai(s),null);
  }
});
test('normal searches equipment then attack for a lethal combination',()=>{
  const s=fresh();s.side=1;s.structures.forEach(u=>u.produced=true);
  s.players[1].energy=1;s.players[1].hand=['blade'];
  const a=unit(s,'bow',1,0,1),b=unit(s,'heavy',0,0,3);b.hp=5;
  const action=R.ai(s,1,'normal');assert.equal(action.type,'play');assert.equal(action.target.id,a.id);
  assert.ok(R.act(s,action).ok);
  const next=R.ai(s,1,'normal');assert.equal(next.type,'attack');assert.equal(next.target,b.id);
  assert.ok(R.act(s,next).ok);assert.equal(R.get(s,b.id),undefined);
});
test('only extreme responds to opponent hand and no difficulty reads deck order',()=>{
  const s=R.create('bastion','rush',42);s.side=1;s.structures.forEach(u=>u.produced=true);
  s.players.forEach(p=>{p.energy=3;p.hand=[];});s.players[1].hand=['horse','blade'];
  unit(s,'bow',0,0,1);unit(s,'bow',0,4,5).hp=1;unit(s,'horse',1,2,1);unit(s,'spear',1,0,5);
  s.players[0].hand=['heal'];const other=R.copy(s);other.players[0].hand=['volley','bolt'];
  for(const level of ['weak','normal'])assert.deepEqual(R.ai(s,1,level),R.ai(other,1,level),level);
  assert.notDeepEqual(R.ai(s,1,'extreme'),R.ai(other,1,'extreme'));
  for(const level of ['weak','normal','extreme']){
    const shuffled=R.copy(other);shuffled.players.forEach(p=>p.deck.reverse());shuffled.seed=123456;
    assert.deepEqual(R.ai(shuffled,1,level),R.ai(other,1,level),level+' deck/seed privacy');
  }
});
test('all difficulty levels complete legal turns across four prebuilt decks',()=>{
  for(const level of ['weak','normal','extreme'])for(const d of R.decks){
    const s=R.create('bastion',d.id,17);s.aiDifficulty=level;
    for(let t=0;t<6&&s.winner===null;t++){
      assert.ok(R.act(s,{type:'end'}).ok);let n=0;
      while(s.side===1&&s.winner===null){
        const action=R.ai(s);assert.ok(R.act(s,action).ok,level+' '+JSON.stringify(action));
        assert.ok(++n<100,level+' must finish turn');
      }
    }
  }
});
console.log(`${count} formation rule tests including AI difficulties passed`);
