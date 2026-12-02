const fs=require('fs'),vm=require('vm'),path=require('path');
const root=path.join(__dirname,'..'),src=path.join(root,'web/sanctuary');
const ctx=vm.createContext({console});
vm.runInContext(['rules.js','legacy-maps.js','content.js','monte-carlo.js'].map(n=>fs.readFileSync(path.join(src,n),'utf8')).join('\n')+';globalThis.API={R:GameRules,C:SanctuaryContent,MC:SanctuaryMonteCarlo};',ctx);
const {C,MC}=ctx.API,p=C.defaults(),m=p.maps[0],rounds=+(process.argv[2]||100),games=+(process.argv[3]||100);
const out=process.argv[4]||path.join(root,'蒙特卡洛-平衡结果.json'),history=[],start=Date.now();
const settings={candidates:2,rollouts:2,depth:4};
for(let round=0;round<rounds;round++){
  const result=MC.batch(p,m.id,{games,seed:(20261123+Math.imul(round+1,1000003))>>>0,...settings});
  history.push({round:round+1,...result});
  console.log(JSON.stringify({round:round+1,strength:m.enemyStrength||1,wins:result.wins,losses:result.losses,draws:result.draws,seconds:Math.round((Date.now()-start)/1000)}));
  m.enemyStrength=MC.tune(m.enemyStrength||1,result.winRate);
}
let validation,attempts=[];
for(let attempt=0;attempt<12;attempt++){
  validation=MC.batch(p,m.id,{games:100,seed:900000001+attempt*1000003,...settings});attempts.push(validation);
  console.log(JSON.stringify({validation:attempt+1,strength:m.enemyStrength,wins:validation.wins,losses:validation.losses,draws:validation.draws}));
  if(validation.winRate<=.5)break;
  m.enemyStrength=Math.min(8,Math.round(m.enemyStrength*1.12*1000)/1000);
}
const report={mapId:m.id,method:'Per-unit Monte Carlo: two candidate actions, two hidden-hand stochastic rollouts, four-action horizon, once per unit per turn; stochastic legal rollout policy. Production enemy rules. Draws mean 65-turn or 2400-action limit, counted separately, never as wins.',settings,rounds,gamesPerRound:games,calibrationGames:rounds*games,totalGames:rounds*games+attempts.length*100,strength:m.enemyStrength,elapsedSeconds:(Date.now()-start)/1000,history,validationAttempts:attempts,validation,passed:validation.winRate<=.5};
fs.writeFileSync(out,JSON.stringify(report,null,2));
fs.writeFileSync(out.replace(/\.json$/,'.csv'),'round,strength,games,wins,losses,draws,winRate\n'+history.map(r=>[r.round,r.strength,r.games,r.wins,r.losses,r.draws,r.winRate].join(',')).join('\n')+'\n');
if(rounds===100&&games===100&&report.passed)fs.writeFileSync(path.join(src,'balance.json'),JSON.stringify({strength:m.enemyStrength,validationWins:validation.wins,validationGames:100,calibrationGames:rounds*games},null,2));
if(!report.passed)process.exitCode=1;
