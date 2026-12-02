const fs=require('fs'),vm=require('vm'),path=require('path'),{Worker,isMainThread,parentPort}=require('worker_threads');
const root=path.join(__dirname,'..'),src=path.join(root,'web/sanctuary');
const ctx=vm.createContext({console});
vm.runInContext(['rules.js','legacy-maps.js','content.js','monte-carlo.js'].map(n=>fs.readFileSync(path.join(src,n),'utf8')).join('\n')+';globalThis.API={R:GameRules,C:SanctuaryContent,MC:SanctuaryMonteCarlo};',ctx);
const {C,MC}=ctx.API,settings={candidates:2,rollouts:2,depth:4};
if(!isMainThread){
  parentPort.on('message',job=>{
    try{
      const results=[];
      for(let i=job.from;i<job.to;i++)results.push(MC.game(job.project,job.mapId,(job.seed+Math.imul(i+1,2654435761))>>>0,settings));
      parentPort.postMessage({results});
    }catch(e){parentPort.postMessage({error:e.stack});}
  });
}else{
  (async()=>{
    const p=C.defaults(),m=p.maps[0],history=[],attempts=[],workers=Array.from({length:4},()=>new Worker(__filename));
    const start=Date.now(),out=path.join(root,'蒙特卡洛-平衡结果.json');
    async function batch(seed){
      const chunks=await Promise.all(workers.map((w,i)=>new Promise((resolve,reject)=>{
        const error=e=>reject(e);
        w.once('error',error);w.once('message',data=>{w.removeListener('error',error);data.error?reject(Error(data.error)):resolve(data.results);});
        w.postMessage({project:p,mapId:m.id,seed,from:i*25,to:(i+1)*25});
      })));
      const results=chunks.flat(),wins=results.filter(r=>r.outcome==='victory').length,losses=results.filter(r=>r.outcome==='defeat').length;
      return {seed,strength:m.enemyStrength||1,games:100,wins,losses,draws:100-wins-losses,winRate:wins/100,results,settings};
    }
    try{
      for(let round=0;round<100;round++){
        const result=await batch((20261123+Math.imul(round+1,1000003))>>>0);history.push({round:round+1,...result});
        console.log(JSON.stringify({round:round+1,strength:result.strength,wins:result.wins,losses:result.losses,draws:result.draws,seconds:Math.round((Date.now()-start)/1000)}));
        m.enemyStrength=MC.tune(m.enemyStrength||1,result.winRate);
      }
      let validation;
      for(let i=0;i<12;i++){
        validation=await batch(900000001+i*1000003);attempts.push(validation);
        console.log(JSON.stringify({validation:i+1,strength:validation.strength,wins:validation.wins,losses:validation.losses,draws:validation.draws}));
        if(validation.winRate<=.5)break;
        m.enemyStrength=Math.min(8,Math.round(m.enemyStrength*1.1*1000)/1000);
      }
      const report={mapId:m.id,method:'Four independent hero Monte Carlo agents: 2 candidates × 2 stochastic hidden-hand rollouts × 4 legal actions, first branching non-mandatory action of each hero each turn. Production enemy AI. Draws mean 65-turn or 2400-action limit and are recorded separately.',settings,rounds:100,gamesPerRound:100,calibrationGames:10000,totalGames:10000+100*attempts.length,strength:m.enemyStrength,elapsedSeconds:(Date.now()-start)/1000,history,validationAttempts:attempts,validation,passed:validation.winRate<=.5};
      fs.writeFileSync(out,JSON.stringify(report,null,2));
      fs.writeFileSync(out.replace(/\.json$/,'.csv'),'round,strength,games,wins,losses,draws,winRate\n'+history.map(r=>[r.round,r.strength,r.games,r.wins,r.losses,r.draws,r.winRate].join(',')).join('\n')+'\n');
      if(report.passed)fs.writeFileSync(path.join(src,'balance.json'),JSON.stringify({strength:m.enemyStrength,validationWins:validation.wins,validationGames:100,calibrationGames:10000},null,2));
      else process.exitCode=1;
      console.log(JSON.stringify({report:out,strength:m.enemyStrength,validationWins:validation.wins,totalGames:report.totalGames,seconds:report.elapsedSeconds}));
    }finally{await Promise.all(workers.map(w=>w.terminate()));}
  })().catch(e=>{console.error(e);process.exitCode=1;});
}
