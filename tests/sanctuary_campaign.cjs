/* A deterministic, legal-input campaign planner. Produces a real UI replay. */
const fs=require('fs'),vm=require('vm'),path=require('path'),assert=require('assert/strict');
const {R,C}=vm.runInNewContext(['rules.js','legacy-maps.js','content.js'].map(n=>fs.readFileSync(path.join(__dirname,'../web/sanctuary',n),'utf8')).join('\n')+';({R:GameRules,C:SanctuaryContent})');
function signature(s){
 return JSON.stringify({turn:s.turn,phase:s.phase,rng:s.rng,gate:s.gate,beacons:s.beacons,treasure:s.treasure,outcome:s.outcome,
  units:s.units.map(u=>({id:u.id,x:u.x,z:u.z,hp:u.hp,energy:u.energy,hand:u.hand,deck:u.deck,discard:u.discard,status:u.status,kept:u.kept})),pending:s.pending});
}
function objective(s,u){
 const front=R.alive(s,'enemy').filter(e=>['guard1','guard2','archer'].includes(e.id));
 if(front.length)return front.sort((a,b)=>R.dist(u,a)-R.dist(u,b))[0];
 if(!s.treasure&&['cavalry','flying'].includes(u.id)&&s.beacons[1])return {x:16,z:5,id:'relic'};
 if(!s.gate){
  const side=['lancer','engineer'].includes(u.id)?0:1;
  const lights=[{x:2,z:10,id:'beacon0'},{x:16,z:10,id:'beacon1'}].filter((p,i)=>!s.beacons[i]&&i===side);
  if(!lights.length)return {x:9,z:9,id:'rally'};
  return lights.sort((a,b)=>R.dist(u,a)-R.dist(u,b))[0];
 }
 return R.unit(s,'warden');
}
function decide(s){
 if(s.pending){
  const p=s.pending,u=R.unit(s,p.target),enemy=R.unit(s,p.attacker);
  const counter=u.hand.includes('step')&&u.hand.includes('riposte')&&u.energy>=1&&R.dist(u,enemy)<=2;
  const dodge=u.hand.includes('step')&&(counter||p.damage>=3||u.hp<=p.damage+2);
  return {kind:'respond',dodge,counter};
 }
 if(s.phase==='enemy')return {kind:'enemy'};
 const choices=[];
 for(const u of R.alive(s,'ally').filter(u=>!s.finishedUnits?.includes(u.id))){
  for(const [i,p]of [[0,{x:2,z:10}],[1,{x:16,z:10}]]){
   if(s.courtyardClear&&!s.beacons[i]&&R.dist(u,p)<=2)return {kind:'interact',unit:u.id,target:`beacon${i}`};
  }
  if(!s.treasure&&R.dist(u,{x:16,z:5})<=2)return {kind:'interact',unit:u.id,target:'relic'};
  const goal=objective(s,u),standOff=goal.side==='enemy'?(u.troop==='工兵'?3:u.troop==='枪兵'?2:1):2;
  for(let index=0;index<u.hand.length;index++){
   if(R.canPlay(s,u,index))continue;
   const id=u.hand[index],c=R.CARD[id],targets=R.targets(s,u,id);
   let score=-Infinity,target=null;
   if(c.type==='energy')score=100;
   if(c.type==='draw')score=85;
   if(c.type==='stance'&&!u.status[id]){
    const attacks=u.hand.map(k=>R.CARD[k]).filter(k=>k.power&&k.type!=='counter');
    score=attacks.length?4:1;
    const bait=u.hand.some(k=>['probe','feint'].includes(k)&&R.targets(s,u,k).some(p=>R.unit(s,p.id)?.hand.includes('step')));
    if(bait)score=.4;
   }
   if(c.type==='mark'){
    const t=targets.map(p=>R.unit(s,p.id)).filter(t=>!t.status.mark).sort((a,b)=>R.dist(u,a)-R.dist(u,b))[0];
    if(t){score=7;target={id:t.id};}
   }
   if(['attack','charge','dive'].includes(c.type)){
    for(const t of targets){
     const e=R.unit(s,t.id),dmg=R.damagePreview(s,u,e,c),willDodge=e.hand.includes('step');
     let value=5+dmg*.32+(dmg>=e.hp&&!willDodge?15:0);
     if(willDodge)value+=id==='probe'||id==='feint'?4:c.cost?-2:1;
     if(c.type==='charge'||c.type==='dive')value+=Math.max(0,R.dist(u,goal)-R.dist(e,goal))*.1;
     if(c.type==='dive'&&!u.hand.includes('step')&&u.hp<15)value-=8;
     if(value>score){score=value;target={id:e.id};}
    }
   }
   if(c.type==='swap'){
    const threat=(who,p)=>R.alive(s,'enemy').reduce((n,e)=>n+(e.kind==='boss'&&!s.gate?0:Math.max(0,(e.troop==='工兵'?6:4)-R.dist(e,p))),0)*(1+(who.maxHp-who.hp)*.2);
    for(const p of targets){
     const ally=R.unit(s,p.id),gain=threat(u,u)+threat(ally,ally)-threat(u,ally)-threat(ally,u);
     if(gain>2&&gain*.6>score){score=gain*.6;target={id:ally.id};}
    }
   }
   if(['move','advance','hunt'].includes(c.type)){
    const d0=R.dist(u,goal);
    for(const p of targets){
     const d=R.dist(p,goal),gain=Math.max(0,d0-standOff)-Math.max(0,d-standOff);
     let value=gain*1.3+(c.type==='advance'&&R.alive(s,'enemy').some(e=>e.kind!=='boss'||s.gate)&&R.alive(s,'enemy').some(e=>R.dist(e,p)<=2)?1.4:0);
     if(id==='step'&&u.hand.filter(k=>k==='step').length===1){
      const nearby=R.alive(s,'enemy').filter(e=>!(e.kind==='boss'&&!s.gate)&&R.dist(p,e)<5);
      if(nearby.length)value-=u.hp<15?10:nearby.length*1.5;
     }
     if(gain<=0)value=-Infinity;
     if(value>score){score=value;target={x:p.x,z:p.z};}
    }
   }
   if(Number.isFinite(score)&&score>0)choices.push({kind:'play',unit:u.id,index,card:id,target,score});
  }
 }
 if(choices.length)return choices.sort((a,b)=>b.score-a.score)[0];
 for(const u of R.alive(s,'ally').filter(u=>!s.finishedUnits?.includes(u.id))){
  const preferred=u.hand.map((id,index)=>({id,index})).filter(p=>R.CARD[p.id].retain).sort((a,b)=>(a.id==='step'?0:a.id==='riposte'?1:2)-(b.id==='step'?0:b.id==='riposte'?1:2));
  const choice=preferred.find(p=>!u.kept.includes(p.index));
  if(choice&&u.kept.length<2)return {kind:'retain',unit:u.id,index:choice.index};
 }
 return {kind:'end',unit:R.alive(s,'ally').find(u=>!s.finishedUnits?.includes(u.id))?.id};
}
function campaign(seed=83471){
 const s=R.create(seed,C.defaults()),actions=[],snapshots=[];let guard=0,lastTurn=0,perTurn=0;
 while(!s.outcome&&s.turn<=65&&guard++<2200){
  if(lastTurn!==s.turn){lastTurn=s.turn;perTurn=0;snapshots.push({turn:s.turn,hp:s.units.map(u=>[u.id,u.hp,u.x,u.z])});}
  let a=decide(s);if(s.phase==='player'&&perTurn++>100)a={kind:'end',unit:R.alive(s,'ally').find(u=>!s.finishedUnits?.includes(u.id))?.id};
  const before=signature(s);let r;
  if(a.kind==='play')r=R.play(s,a.unit,a.index,a.target);
  if(a.kind==='retain')r=R.retain(s,a.unit,a.index);
  if(a.kind==='interact')r=R.interact(s,a.unit,a.target);
  if(a.kind==='end')r=R.finishUnit(s,a.unit);
  if(a.kind==='enemy')r=R.nextEnemy(s);
  if(a.kind==='respond')r=R.respond(s,a.dodge,a.counter);
  assert(r?.ok,JSON.stringify({action:a,error:r?.error}));
  R.restore(R.serialize(s));
  actions.push({...a,before,after:signature(s)});
 }
 return {seed,state:s,actions,snapshots,won:s.outcome==='victory'};
}
if(require.main===module){
 const seed=+(process.argv[2]||83471),result=campaign(seed),out=process.argv[3]||path.join(__dirname,'../artifacts/sanctuary/campaign-replay.json');
 fs.writeFileSync(out,JSON.stringify(result));
 console.log(JSON.stringify({seed,won:result.won,turn:result.state.turn,stats:result.state.stats,units:result.state.units.map(u=>({id:u.id,hp:u.hp,x:u.x,z:u.z})),actions:result.actions.length,replay:out}));
 if(!result.won){console.log(JSON.stringify(result.snapshots.slice(-4)));process.exitCode=1;}
}
module.exports={R,decide,campaign,signature};
