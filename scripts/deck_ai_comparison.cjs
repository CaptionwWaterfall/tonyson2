'use strict';
const fs=require('node:fs'),path=require('node:path');
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
const root=path.resolve(__dirname,'..');
if(!isMainThread){
  const R=require(workerData.candidate),old=require(workerData.baseline);
  const {deck,newSide,seed}=workerData,s=R.create(deck,deck,seed);
  let actions=0,phase=0,maxDecisionMs=0,totalDecisionMs=0;
  const started=Date.now();
  while(s.winner===null&&s.turn<=60&&actions<3000){
    const begin=Date.now(),a=(s.side===newSide?R:old).ai(s,s.side,'normal'),elapsed=Date.now()-begin;
    maxDecisionMs=Math.max(maxDecisionMs,elapsed);totalDecisionMs+=elapsed;
    const result=R.act(s,a);if(!result.ok)throw Error(JSON.stringify({a,error:result.error,deck}));
    s.log=[];actions++;phase=a.type==='end'?0:phase+1;
    if(phase>=100)throw Error('AI failed to end turn');
  }
  parentPort.postMessage({deck,newSide,seed,winner:s.winner,outcome:s.winner===null?'round_limit':s.winner===newSide?'new':'old',
    rounds:s.turn,actions,baseHp:s.bases.map(b=>b.hp),elapsedMs:Date.now()-started,maxDecisionMs,meanDecisionMs:totalDecisionMs/actions,
    ...(s.winner===null?{finalBoard:{units:s.units,structures:s.structures,hands:s.players.map(p=>p.hand)}}:{})});
}else{
  const baseline=process.argv[2]||'/tmp/formation-ai-baseline.cjs',out=path.join(root,'reports/deck-ai');
  fs.mkdirSync(out,{recursive:true});
  fs.copyFileSync(baseline,path.join(out,'baseline.cjs'));
  fs.copyFileSync(path.join(root,'web/sanctuary/formation-rules.js'),path.join(out,'candidate.cjs'));
  const decks=process.argv[3]?process.argv[3].split(','):['tony','silica','rush','bastion','snare','sky'];
  const tasks=decks.flatMap(deck=>[0,1].map(newSide=>({deck,newSide,seed:7129,baseline:path.join(out,'baseline.cjs'),candidate:path.join(out,'candidate.cjs')})));
  const games=[];let running=0,index=0;
  function next(){
    while(running<2&&index<tasks.length){
      const task=tasks[index++];running++;
      const w=new Worker(__filename,{workerData:task});
      w.on('message',game=>{
        games.push(game);console.log(JSON.stringify(game));
        fs.writeFileSync(path.join(out,'comparison.json'),JSON.stringify({mode:'same deck, same seed, swapped AI seats',games},null,2)+'\n');
      });
      w.on('error',e=>{console.error(e);process.exitCode=1;});
      w.on('exit',()=>{running--;next();if(!running&&index===tasks.length){
        const summary={games:games.length,newWins:games.filter(g=>g.outcome==='new').length,oldWins:games.filter(g=>g.outcome==='old').length,unfinished:games.filter(g=>g.winner===null).length};
        fs.writeFileSync(path.join(out,'summary.json'),JSON.stringify(summary,null,2)+'\n');console.log('SUMMARY',JSON.stringify(summary));
      }});
    }
  }
  next();
}
