'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const R=require('../web/sanctuary/formation-rules.js'),N=require('./formation_rl_model.cjs');
const args=process.argv.slice(2),arg=(key,otherwise)=>{const i=args.indexOf(key);return i<0?otherwise:args[i+1];};
const games=Number(arg('--games','256')),roundLimit=Number(arg('--rounds','36'));
if(!Number.isInteger(games)||games<1||!Number.isInteger(roundLimit)||roundLimit<2)throw Error('Invalid training limits');
const root=path.resolve(__dirname,'..'),work=arg('--work',path.join(os.tmpdir(),'island-rl'));
fs.mkdirSync(work,{recursive:true});
const checkpoint=path.join(work,'checkpoint.json'),status=path.join(root,'AI强化学习-训练状态.json');
const resume=args.includes('--resume'),evaluation=args.includes('--evaluate');
let randomState=Number(arg('--seed','260602'))>>>0;
const random=()=>{randomState=(Math.imul(randomState,1664525)+1013904223)>>>0;return randomState/4294967296;};
let saved=resume||evaluation?JSON.parse(fs.readFileSync(checkpoint,'utf8')):null;
let model=saved?N.validate(saved.model):N.create(random);
if(saved&&!evaluation)randomState=saved.randomState;
const history=saved&&!evaluation?[...saved.history]:[],started=new Date().toISOString();
let stopped=false;process.on('SIGTERM',()=>{stopped=true;});process.on('SIGINT',()=>{stopped=true;});
const write=(file,data)=>{const temp=file+'.tmp';fs.writeFileSync(temp,JSON.stringify(data,null,2)+'\n');fs.renameSync(temp,file);};
const pairs=[['tony','silica'],['silica','tony'],['tony','tony'],['silica','silica']];
const summary=(state)=>({state,method:'TD(0) value-network reinforcement learning through legal self-play',
  aiRevision:R.aiRevision,started,updated:new Date().toISOString(),pid:process.pid,
  completedGames:history.length,requestedAdditionalGames:games,updates:model.updates,
  completedWithWinner:history.filter(g=>g.winner!==null).length,
  truncatedGames:history.filter(g=>g.winner===null).length,
  roundsLimit:roundLimit,checkpoint,experimental:true,deployedToGame:true,
  note:'训练中使用轻量策略与探索；截断对局不是获胜或失败。训练胜率不是正式AI胜率。'});
function save(state){
  write(checkpoint,{model,history,randomState,aiRevision:R.aiRevision});
  if(!evaluation)write(status,summary(state));
}
const beforeCount=history.length;
console.log(JSON.stringify({event:'training-started',games,roundLimit,work,evaluation,resume,completed:beforeCount}));
if(!evaluation)save('running');
for(let index=0;index<games&&!stopped;index++){
  const pair=pairs[(evaluation?Math.floor(index/2):index)%pairs.length],seed=evaluation?900001+Math.floor(index/2):Math.floor(random()*4294967296);
  const s=R.create(...pair,seed),initial=Date.now(),modelSide=index%2;
  let actions=0,phase=0,loss=0,learned=0;
  while(s.winner===null&&s.turn<=roundLimit&&actions<1800&&!stopped){
    const oldX=[N.features(R,s,0),N.features(R,s,1)],oldPhi=[N.potential(R,s,0),N.potential(R,s,1)];
    const epsilon=evaluation?0:Math.max(.08,.35*(1-(beforeCount+index)/512));
    const a=evaluation&&s.side!==modelSide?
      (arg('--opponent','light')==='search'?R.ai(s,s.side,'normal'):N.choose(R,s,model,random,{epsilon:0,weight:0})):
      N.choose(R,s,model,random,{epsilon,weight:evaluation?.7:.45});
    const result=R.act(s,a);if(!result.ok)throw Error(JSON.stringify({a,error:result.error,seed,pair}));
    actions++;phase=a.type==='end'?0:phase+1;
    if(phase>80)throw Error(`AI failed to end a turn: ${pair} / ${seed}`);
    if(!evaluation){
      for(const side of [0,1]){
        const nextX=N.features(R,s,side),nextPhi=N.potential(R,s,side);
        const reward=s.winner!==null?(s.winner===side?1:-1):.2*(nextPhi-oldPhi[side]);
        const target=reward+(s.winner!==null?0:.995*N.forward(model,nextX).value);
        loss+=N.update(model,oldX[side],target);learned++;
      }
    }
    s.log=[];
  }
  const game={index:history.length,pair,seed,winner:s.winner,rounds:s.turn,actions,
    ended:s.winner!==null?'base_destroyed':stopped?'interrupted':'truncated',
    baseHp:s.bases.map(b=>b.hp),elapsedMs:Date.now()-initial,
    meanSquaredTDerror:learned?loss/learned:null,...(evaluation?{modelSide}: {})};
  history.push(game);
  if(!evaluation)save(stopped?'interrupted':'running');
  console.log(JSON.stringify({event:'game-finished',...game}));
}
if(evaluation){
  const report={method:'paired fixed seeds, alternating model seats',opponent:arg('--opponent','light'),
    aiRevision:R.aiRevision,checkpoint,games:history,
    wins:history.filter(g=>g.winner===g.modelSide).length,
    losses:history.filter(g=>g.winner!==null&&g.winner!==g.modelSide).length,
    truncated:history.filter(g=>g.winner===null).length};
  write(path.join(root,'AI强化学习-对照评估.json'),report);
}else{
  save(stopped?'interrupted':'complete');
  if(!stopped)write(path.join(root,'AI强化学习-实验模型.json'),{...model,aiRevision:R.aiRevision,
    trainingGames:history.length,training:'self-play TD(0)',deployed:true});
}
console.log(JSON.stringify({event:'finished',state:stopped?'interrupted':'complete',games:history.length}));
