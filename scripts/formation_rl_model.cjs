'use strict';
// A small value network. No browser globals, dependencies, or rule mutations.
const CHANNELS=8,INPUT=CHANNELS*36+20,HIDDEN=24;
const clip=(x,lo=-1,hi=1)=>Math.max(lo,Math.min(hi,x));
function features(R,s,side){
  const x=Array(INPUT).fill(0),global=CHANNELS*36;
  const tile=u=>(side?5-u.z:u.z)*6+(side?5-u.x:u.x);
  for(const u of s.units){
    const offset=u.side===side?0:2;
    x[offset*36+tile(u)]=clip(u.hp/12,0,3);
    x[(offset+1)*36+tile(u)]=clip(R.attackValue(u,s)/10,0,3);
  }
  for(const u of s.structures){
    const own=u.side===side;
    x[(own?4:5)*36+tile(u)]=clip(u.hp/15,0,3);
    x[(own?6:7)*36+tile(u)]=u.outpost?1:u.barrier?.7:u.produce?.4:u.launch?.2:0;
  }
  for(let relative=0;relative<2;relative++){
    const who=relative?1-side:side,units=s.units.filter(u=>u.side===who),p=s.players[who];
    const k=global+relative*9;
    x[k]=s.bases[who].hp/20;
    x[k+1]=clip(units.length/8,0,3);
    x[k+2]=clip(units.reduce((n,u)=>n+u.hp,0)/50,0,3);
    x[k+3]=clip(units.reduce((n,u)=>n+R.attackValue(u,s),0)/25,0,3);
    x[k+4]=clip(units.reduce((n,u)=>n+(u.defense||0),0)/8,0,3);
    x[k+5]=clip(units.reduce((n,u)=>n+Math.min(u.poison||0,u.hp),0)/20,0,3);
    x[k+6]=clip(s.structures.filter(u=>u.side===who&&u.produce).length/5,0,2);
    x[k+7]=clip((p.energy||0)/5,0,3);
    x[k+8]=(p.attacksUsed||0)/3;
  }
  x[global+18]=s.side===side?1:-1;
  x[global+19]=Math.min(s.turn,40)/40;
  return x;
}
function create(random){
  return {schema:1,input:INPUT,hidden:HIDDEN,updates:0,
    w1:Array.from({length:INPUT*HIDDEN},()=> (random()-.5)*.04),
    b1:Array(HIDDEN).fill(0),w2:Array.from({length:HIDDEN},()=> (random()-.5)*.1),b2:0};
}
function validate(m){
  if(m.schema!==1||m.input!==INPUT||m.hidden!==HIDDEN||m.w1.length!==INPUT*HIDDEN||
    m.b1.length!==HIDDEN||m.w2.length!==HIDDEN||
    ![...m.w1,...m.b1,...m.w2,m.b2].every(Number.isFinite))throw Error('Invalid value checkpoint');
  return m;
}
function forward(m,x){
  const h=Array(HIDDEN);
  for(let j=0;j<HIDDEN;j++){
    let sum=m.b1[j],start=j*INPUT;
    for(let i=0;i<INPUT;i++)sum+=m.w1[start+i]*x[i];
    h[j]=Math.tanh(sum);
  }
  let sum=m.b2;for(let j=0;j<HIDDEN;j++)sum+=m.w2[j]*h[j];
  return {h,value:Math.tanh(sum)};
}
function update(m,x,target,rate=.003){
  const {h,value}=forward(m,x),error=value-clip(target);
  const d=clip(error*(1-value*value),-.5,.5),old=[...m.w2];
  for(let j=0;j<HIDDEN;j++){
    m.w2[j]-=rate*d*h[j];
    const gradient=clip(d*old[j]*(1-h[j]*h[j]),-.5,.5);
    for(let i=0;i<INPUT;i++)m.w1[j*INPUT+i]-=rate*gradient*x[i];
    m.b1[j]-=rate*gradient;
  }
  m.b2-=rate*d;m.updates++;
  return error*error;
}
function potential(R,s,side){
  if(s.winner!==null)return s.winner===side?1:-1;
  let own=0,enemy=0;
  for(const u of s.units){
    const base=s.bases[1-u.side],pressure=R.attackValue(u,s)/Math.max(1,R.dist(u,base)-(u.range||1));
    const v=u.hp*.007+R.attackValue(u,s)*.008+pressure*.025;
    if(u.side===side)own+=v;else enemy+=v;
  }
  return clip((s.bases[side].hp-s.bases[1-side].hp)/25+(own-enemy)*.3);
}
function choose(R,s,m,random,{epsilon=.15,weight=.7}={}){
  if(R.canRedraw(s,s.side)&&!R.hasResource(s,s.side))return {type:'redraw'};
  const view=R.training.observation(s,s.side,'normal');
  const choices=R.training.candidates(view);
  if(!choices.length)return {type:'end'};
  if(random()<epsilon)return choices[Math.floor(random()*choices.length)];
  let best=null,bestScore=-Infinity;
  for(const action of choices){
    const trial=R.training.simulate(view,action);if(!trial)continue;
    if(trial.winner===s.side)return action;
    const score=potential(R,trial,s.side)+weight*forward(m,features(R,trial,s.side)).value;
    if(score>bestScore){bestScore=score;best=action;}
  }
  return best||{type:'end'};
}
module.exports={INPUT,HIDDEN,features,create,validate,forward,update,potential,choose};
