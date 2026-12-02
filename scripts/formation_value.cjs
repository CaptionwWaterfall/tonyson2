/* Reproducible paired endgame experiments using the production rules and AI. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
const ROOT=path.resolve(__dirname,'..');
const R=require('../web/sanctuary/formation-rules.js');
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const rng=seed=>{let x=seed>>>0;return n=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return n?x%n:x;};};
const save=(file,data)=>fs.writeFileSync(file,JSON.stringify(data,null,2)+'\n');
const clone=s=>R.copy({...s,log:[]});
const assert=(ok,message)=>{if(!ok)throw Error(message);};
function register(){
  for(const [id,effect,stat,value]of [
    ['damage1','damage',null,1],['range1','buff','range',1],['hp1','buff','hp',1],
    ['draw1','draw',null,1],['energy1','energy',null,1],['move1','buff','move',1],['attack2','buff','atk',2]
  ])R.cards['assay_'+id]={id:'assay_'+id,name:id,type:'法术',effect,stat,value,cost:0,text:'收益试算效果'};
  R.cards.assay_land={id:'assay_land',name:'基本地试样',type:'设施',cost:0,hp:4,produce:2,basicLand:true,text:'每回合最多打出一张基本地；4 血；每回合产 2 费。'};
}
register();
const unitSpecs=[
  ['unit421',4,2,1,1],['unit321',3,2,1,1],['unit521',5,2,1,1],['unit621',6,2,1,1],
  ['unit411',4,1,1,1],['unit431',4,3,1,1],['unit441',4,4,1,1],
  ['unit422',4,2,2,1],['unit423',4,2,3,1],['unit421m2',4,2,1,2]
];
for(const [id,hp,atk,range,move]of unitSpecs)R.cards['assay_'+id]={
  id:'assay_'+id,name:`试样 ${hp}/${atk}/${range}/M${move}`,type:'单位',troop:'步兵',cost:0,hp,atk,range,move,text:'无额外兵种能力；正常部署、召唤待命。'
};
const variants=[
  {id:'damage1',name:'打 1 点伤害',kind:'effect'},
  {id:'range1',name:'单位攻击范围 +1',kind:'buff'},
  {id:'hp1',name:'单位当前与最大 HP +1',kind:'buff'},
  {id:'draw1',name:'净抽 1 张牌',kind:'resource'},
  {id:'energy1',name:'获得 1 费用',kind:'resource'},
  {id:'move1',name:'单位移动能力 +1',kind:'buff'},
  {id:'attack2',name:'单位攻击 +2',kind:'buff'},
  {id:'land',name:'基本地：4 血，每回合产 2 费',kind:'land'},
  ...unitSpecs.map(([id,hp,atk,range,move])=>({id,name:`0 费单位 ${hp}血/${atk}攻/${range}范围/${move}移动`,kind:'unit',hp,atk,range,move,cost:0}))
];
function perform(s,a,metrics,observer,probeId=null,keepTrace=false){
  const targetSides=new Map(R.entities(s).map(u=>[u.id,u.side]));
  const result=R.act(s,a);assert(result.ok,`Illegal action ${JSON.stringify(a)}: ${result.error}`);
  if(metrics){
    for(const e of result.events){
      if(e.type==='damage'){
        if(targetSides.get(e.id)!==observer){metrics.output+=e.amount;if(a.id===probeId)metrics.probeOutput+=e.amount;}
        else metrics.taken+=e.amount;
      }
      if(a.type==='produce'&&a.id===probeId&&e.type==='resource'&&e.side===observer)metrics.probeEnergy+=Math.max(0,e.after-e.before);
    }
    metrics.actions++;
    if(keepTrace)metrics.trace.push({action:a,events:result.events});
  }
  s.log=[];
  return result;
}
function captureOne(index){
  const observer=index%2,a=R.decks[Math.floor(index/4)%4].id,b=R.decks[index%4].id;
  for(let attempt=0;attempt<80;attempt++){
    const seed=(20261130+index*100003+attempt*7919)>>>0,random=rng(seed^0x6ddc937a),s=R.create(a,b,seed);
    let chosen=null,eligible=0,actions=0,phaseActions=0,atStart=true;
    while(s.winner===null&&s.turn<=40){
      if(atStart&&s.side===observer&&s.turn>=6){
        const friend=s.units.filter(u=>u.side===observer),foe=s.units.filter(u=>u.side!==observer);
        const late=Math.min(...s.bases.map(u=>u.hp))<=12||s.players.reduce((n,p)=>n+p.deck.length,0)<=24;
        if(late&&s.units.length>=2&&s.units.length<=8&&friend.length&&foe.length&&s.players[observer].deck.length&&R.targets(s,R.cards.assay_unit421).length){
          eligible++;if(random(eligible)===0)chosen=clone(s);
        }
      }
      const a=R.ai(s,s.side,'normal');assert(a,'Missing AI action during capture');
      perform(s,a);actions++;phaseActions++;
      assert(phaseActions<=100,'Capture AI did not finish its turn');
      atStart=a.type==='end';if(atStart)phaseActions=0;
      assert(actions<=5000,'Capture game action limit');
    }
    if(chosen)return {
      id:`endgame-${String(index+1).padStart(3,'0')}`,observer,game:{a,b,seed,attempt,winner:s.winner,turns:s.turn,actions,eligibleFrames:eligible},
      state:chosen,stateHash:hash(chosen),
      publicSummary:{turn:chosen.turn,units:chosen.units.length,baseHp:chosen.bases.map(u=>u.hp),hand:chosen.players.map(p=>p.hand.length),deck:chosen.players.map(p=>p.deck.length),energy:chosen.players.map(p=>p.energy)}
    };
  }
  throw Error(`Could not capture an eligible real endgame for ${index}`);
}
function targetFor(sample,variant,rep){
  const s=sample.state,side=sample.observer,random=rng(sample.game.seed^Math.imul(rep+1,741103597));
  if(variant.kind==='buff'){
    const list=s.units.filter(u=>u.side===side).sort((a,b)=>a.id.localeCompare(b.id));return R.copy(list[random(list.length)]);
  }
  if(variant.id==='damage1'){
    const list=s.units.filter(u=>u.side!==side).sort((a,b)=>a.id.localeCompare(b.id));return R.copy(list[random(list.length)]);
  }
  if(variant.kind==='resource')return R.copy(s.bases[side]);
  const choices=R.targets(s,R.cards['assay_'+variant.id]),foes=s.units.filter(u=>u.side!==side);
  const score=t=>variant.kind==='land'?-R.dist(t,s.bases[side]):
    -Math.min(...foes.map(u=>R.dist(t,u)))*10-R.dist(t,s.bases[1-side]);
  choices.sort((a,b)=>score(b)-score(a)||a.z-b.z||a.x-b.x);
  assert(choices.length,`No legal target for ${variant.id}`);
  const best=choices.filter(t=>score(t)===score(choices[0]));
  return R.copy(best[random(best.length)]);
}
function rollout(sample,variant=null,target=null,trace=false){
  const s=clone(sample.state),observer=sample.observer,metrics={output:0,taken:0,probeOutput:0,probeEnergy:0,actions:0,ownTurns:0,trace:[]};
  let probeId=null;
  if(variant){
    const id='assay_'+variant.id,index=s.players[observer].hand.length;
    s.players[observer].hand.push(id);
    const result=perform(s,{type:'play',index,target:{x:target.x,z:target.z,...(target.id?{id:target.id}:{})}},metrics,observer,null,trace);
    probeId=result.events.find(e=>e.type==='summon')?.id||null;
  }
  let phaseActions=0;
  while(s.winner===null){
    const side=s.side,a=R.ai(s,side,'normal');assert(a,'Missing rollout action');
    perform(s,a,metrics,observer,probeId,trace);phaseActions++;
    assert(phaseActions<=100,'Rollout AI did not finish its turn');
    if(a.type==='end'){
      phaseActions=0;
      if(side===observer)metrics.ownTurns++;
      if(s.side===observer&&metrics.ownTurns>=4)break;
    }
    assert(metrics.actions<=1000,'Rollout exceeded action bound');
  }
  metrics.winner=s.winner;metrics.win=s.winner===observer?1:0;metrics.loss=s.winner===1-observer?1:0;
  metrics.netOutput=metrics.output-metrics.taken;
  metrics.finalEnergy=s.players[observer].energy;
  metrics.finalUnits=s.units.filter(u=>u.side===observer).length;
  metrics.probeAlive=probeId?!!R.get(s,probeId):null;
  metrics.finalStateHash=hash(s);
  if(!trace)delete metrics.trace;
  return metrics;
}
function evaluateSample(sample,reps){
  const baseline=rollout(sample),rows=[],cache=new Map();
  for(const v of variants)for(let rep=0;rep<reps;rep++){
    const target=targetFor(sample,v,rep),key=v.id+':'+target.x+','+target.z;
    let treatment=cache.get(key);if(!treatment){treatment=rollout(sample,v,target);cache.set(key,treatment);}
    rows.push({sample:sample.id,variant:v.id,rep,target:{id:target.id||null,x:target.x,z:target.z},
      baseline,treatment,deltaOutput:treatment.output-baseline.output,deltaTaken:treatment.taken-baseline.taken,
      deltaNet:treatment.netOutput-baseline.netOutput,deltaWin:treatment.win-baseline.win,deltaLoss:treatment.loss-baseline.loss});
  }
  return {sample:sample.id,rows,uniqueTreatmentRuns:cache.size};
}
const mean=a=>a.reduce((n,x)=>n+x,0)/a.length;
const quantile=(a,p)=>{const i=(a.length-1)*p,lo=Math.floor(i),hi=Math.ceil(i);return a[lo]+(a[hi]-a[lo])*(i-lo);};
function summary(samples,results,reps){
  const rows=results.flatMap(r=>r.rows),random=rng(11384629);
  const interval=stateMeans=>{
    const boot=[];
    for(let i=0;i<2000;i++){let n=0;for(let j=0;j<stateMeans.length;j++)n+=stateMeans[Math.floor(random()/4294967296*stateMeans.length)];boot.push(n/stateMeans.length);}
    boot.sort((a,b)=>a-b);return [quantile(boot,.025),quantile(boot,.975)];
  };
  const stats=variants.map(v=>{
    const selected=rows.filter(r=>r.variant===v.id),groups=samples.map(s=>selected.filter(r=>r.sample===s.id));
    const stateMeans=groups.map(g=>mean(g.map(r=>r.deltaOutput)));
    const ordered=selected.map(r=>r.deltaOutput).sort((a,b)=>a-b);
    const subgroup=predicate=>{
      const ids=new Set(samples.filter(predicate).map(s=>s.id)),subset=selected.filter(r=>ids.has(r.sample));
      return {nStates:ids.size,meanOutput:subset.length?mean(subset.map(r=>r.deltaOutput)):null,
        meanNet:subset.length?mean(subset.map(r=>r.deltaNet)):null};
    };
    return {...v,nStates:samples.length,nTrials:selected.length,meanOutput:mean(stateMeans),ci95:interval(stateMeans),
      medianOutput:quantile(ordered,.5),positiveFraction:selected.filter(r=>r.deltaOutput>0).length/selected.length,
      zeroFraction:selected.filter(r=>r.deltaOutput===0).length/selected.length,negativeFraction:selected.filter(r=>r.deltaOutput<0).length/selected.length,
      meanNet:mean(selected.map(r=>r.deltaNet)),winDelta:mean(selected.map(r=>r.deltaWin)),lossDelta:mean(selected.map(r=>r.deltaLoss)),
      meanProbeOutput:mean(selected.map(r=>r.treatment.probeOutput)),meanProbeEnergy:mean(selected.map(r=>r.treatment.probeEnergy)),
      probeSurvival: v.kind==='unit'||v.kind==='land'?mean(selected.map(r=>Number(r.treatment.probeAlive))):null,
      lowStartingEnergy:subgroup(s=>s.state.players[s.observer].energy<=1),
      lowAvailableEnergy:subgroup(s=>s.state.players[s.observer].energy+
        s.state.structures.filter(u=>u.side===s.observer&&R.canProduce(s.state,u)).reduce((n,u)=>n+u.produce,0)<=1),
      availableEnergyAtMost2:subgroup(s=>s.state.players[s.observer].energy+
        s.state.structures.filter(u=>u.side===s.observer&&R.canProduce(s.state,u)).reduce((n,u)=>n+u.produce,0)<=2)};
  });
  const byId=Object.fromEntries(stats.map(s=>[s.id,s]));
  const card=byId.draw1.meanOutput,fee=byId.energy1.meanOutput,body=byId.unit421.meanOutput;
  const unitMarginals=[
    ['hp1','unit521'],['attack1','unit431'],['attack2','unit441'],['range1','unit422'],['move1','unit421m2']
  ].map(([effect,variant])=>{
    const changes=results.map(r=>{
      const a=r.rows.filter(x=>x.variant===variant),b=r.rows.filter(x=>x.variant==='unit421');
      return mean(a.map(x=>x.treatment.output))-mean(b.map(x=>x.treatment.output));
    });
    return {effect,variant,reference:'unit421',meanOutput:mean(changes),ci95:interval(changes)};
  });
  return {
    protocol:{version:1,engineSha256:crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT,'web/sanctuary/formation-rules.js'))).digest('hex'),
      evaluatorSha256:crypto.createHash('sha256').update(fs.readFileSync(__filename)).digest('hex'),
      board:R.board,attackLimit:R.attackLimit,snapshots:samples.length,independentGames:samples.length,replicates:reps,
      actualTreatmentRuns:results.reduce((n,r)=>n+r.uniqueTreatmentRuns,0),nominalTreatmentTrials:rows.length,
      horizon:'4 own turns and the corresponding opponent turns, or earlier victory',policy:'production R.ai normal, deterministic in both arms',
      score:'difference in total actual damage to opponent units, facilities and base; 1 point = 1 actual damage',
      sampling:'one reservoir-sampled frame per independent real AI game; own turn start, turn >= 6, 2–8 units, both sides have a unit, observer deck nonempty, base HP <=12 or combined decks <=24',
      intervention:'free added effect, consumed immediately; original hand/energy untouched except the tested effect; normal legal placement and summoning sickness',
      uncertainty:`2000 paired cluster-bootstrap resamples over ${samples.length} independent game states; target replicates are not independent games`,
      secondary:'change in damage balance and terminal win/loss within the horizon; not added to the primary score',
      basicLand:'experimental destructible facility: HP4, energy2 once per own turn, cost0, at most one basicLand play per turn; no official deck changed'},
    states:{meanTurn:mean(samples.map(s=>s.state.turn)),meanUnits:mean(samples.map(s=>s.state.units.length)),
      observerSides:[0,1].map(side=>samples.filter(s=>s.observer===side).length),
      distinctHashes:new Set(samples.map(s=>s.stateHash)).size,
      matchups:Object.fromEntries(R.decks.flatMap(a=>R.decks.map(b=>[a.id+'/'+b.id,samples.filter(s=>s.game.a===a.id&&s.game.b===b.id).length])))},
    stats,unitMarginals,budget:{cardEffectValue:card,oneEnergyEffectValue:fee,free421Value:body,
      coversOneCard:body>card,marginOverCard:body-card,
      proposedSlightExponentialRate:.05,
      budgetSupported:byId.draw1.ci95[0]>0&&byId.energy1.ci95[0]>0,
      proposedBudgets:byId.draw1.ci95[0]>0&&byId.energy1.ci95[0]>0?[0,1,2].map(cost=>({cost,value:(card+cost*fee)*Math.pow(1.05,cost+1)})):[],
      note:'The 5% surplus is a proposed design preference, not a measured universal exchange rate; estimates apply only to these endgames and this AI.'}
  };
}
function report(data){
  const f=n=>n.toFixed(3),table=data.stats.map(s=>`| ${s.name} | ${f(s.meanOutput)} | ${s.ci95.map(f).join(' ～ ')} | ${f(s.meanNet)} | ${(s.winDelta*100).toFixed(1)}% |`).join('\n');
  return `# 群岛战记：${data.protocol.snapshots} 个真实残局的卡牌收益配对试算

## 测试口径

这是由实际规则引擎与普通 AI 执行得到的模拟结果，不是理论赋权，也不是人工编造的战斗数据。${data.protocol.snapshots} 个残局来自 ${data.protocol.independentGames} 场独立 AI 对局，每局最多保留一个残局；双方视角各 ${data.states.observerSides.join(' / ')} 个。平均采样回合 ${f(data.states.meanTurn)}，平均剩余单位 ${f(data.states.meanUnits)}。

每个残局先完整跑一遍基线，再加入一个测试效果，使用相同初始局面、手牌、牌库顺序和普通 AI 策略，运行四个己方回合及对应敌方回合，基地提前被摧毁则结束。每项效果测试 ${data.protocol.replicates} 个确定种子的目标或部署选择；重复的同一目标复用相同结果。共有 ${data.protocol.nominalTreatmentTrials} 个名义处理试验，实际不同处理运行 ${data.protocol.actualTreatmentRuns} 次。

1 收益点 = 处理组相对基线多造成 1 点实际伤害，包括单位、设施和基地；护甲抵消、过量伤害与全队每回合最多三次普通攻击都由原规则结算。附加列记录伤害差收支和窗口内胜率变化，未混入主评分。

抽牌是从真实牌库抽取下一张，手牌净增一张；1 HP 同时增加单位当前与最大体力；范围、移动和攻击增益不占装备槽，测的是属性本身的边际效果。效果作为额外的零费测试牌立刻打出并消耗，原有手牌没有减少，所以得到的是效果毛收益，不能再当成扣除一张牌后的净收益。

## 实测结果

| 测试 | 队伍有效输出增量 | 95% 区间 | 伤害收支增量 | 窗口内胜率增量 |
|---|---:|---|---:|---:|
${table}

95% 区间按独立对局残局进行 2000 次配对簇自助重采样；同一残局的不同目标不是额外独立对局。

## 指定的零费单位与成本曲线

0 费、4 血、2 攻、1 范围、移动 1 的普通步兵，按正常后两行或前哨部署，保留召唤待命。毛输出收益 ${f(data.budget.free421Value)}，净抽一张现有预组牌的毛输出收益 ${f(data.budget.cardEffectValue)}。两者差值 ${f(data.budget.marginOverCard)}；${data.budget.coversOneCard?'本批残局里前者高于后一张牌的平均边际收益。':'本批残局里前者没有高于后一张牌的平均边际收益，不能为了符合预期强行修改数字。'}

${data.budget.cardEffectValue>0?`指定零费单位的均值约为净抽牌均值的 ${f(data.budget.free421Value/data.budget.cardEffectValue)} 倍。这不能直接称为“略高于一张牌的成本”；抽牌的时机收益也不能直接等同于任意一张牌的机会成本。`:'抽牌均值非正，不能用它作成本分母。'}

如果采用“略高于成本、微量指数上升”的设计偏好，可以暂用：

收益预算(c) = (一张牌的实测收益 + c × 一费用的实测收益) × 1.05^(c+1)

5% 是建议的设计溢价，不是模拟推导出的定律。

| 费用 | 建议毛收益预算 |
|---:|---:|
${data.budget.proposedBudgets.length?data.budget.proposedBudgets.map(b=>`| ${b.cost} | ${f(b.value)} |`).join('\n'):'| — | 当前抽牌或费用估计不够可靠，不生成数值预算 |'}

仅当资源边际值为正且估计可靠时，这个成本预算才适合使用；零值或负值不能解释为费用没有价值。

## 基本地

基本地按可被攻击的设施试样表示，4 血、每个己方回合可产 2 费一次、0 费打出、每回合最多打出一张。当前正式预组未替换为这种基本地。

四回合内测试基本地平均产费 ${f(data.stats.find(s=>s.id==='land').meanProbeEnergy)}，队伍输出增量 ${f(data.stats.find(s=>s.id==='land').meanOutput)}。直接产费与队伍最终输出分别测量，没有使用“产费数 × 固定权重”制造结果。

## 基础单位的属性增量

将新召唤的 4 血、2 攻、范围 1、移动 1 单位作为共同参照，仅改变一个属性；两组都正常部署并待命。这与给已经在场的单位加属性是两种不同测试，不能混为一个恒定汇率。

| 属性变化 | 相对基础单位的队伍输出增量 | 95% 区间 |
|---|---:|---|
${data.unitMarginals.map(s=>`| ${s.effect} | ${f(s.meanOutput)} | ${s.ci95.map(f).join(' ～ ')} |`).join('\n')}

## 费用紧张的局面

| 测试 | 起始费用 ≤1：均值 / 局面数 | 可产费后仍 ≤1：均值 / 局面数 | 可产费后 ≤2：均值 / 局面数 |
|---|---|---|---|
${data.stats.filter(s=>['energy1','draw1','land'].includes(s.id)).map(s=>`| ${s.name} | ${s.lowStartingEnergy.meanOutput===null?'无样本':f(s.lowStartingEnergy.meanOutput)} / ${s.lowStartingEnergy.nStates} | ${s.lowAvailableEnergy.meanOutput===null?'无样本':f(s.lowAvailableEnergy.meanOutput)} / ${s.lowAvailableEnergy.nStates} | ${s.availableEnergyAtMost2.meanOutput===null?'无样本':f(s.availableEnergyAtMost2.meanOutput)} / ${s.availableEnergyAtMost2.nStates} |`).join('\n')}

以上是描述性子组结果，不能拿缺费子组均值冒充全部局面的费用价值。

## 适用范围与限制

- 这是现有四套预组、普通 AI、特定残局分布、四回合窗口的条件收益，不能作为所有新牌和全阶段的永久汇率。
- 新单位部署距离、召唤待命和三次攻击竞争都会压低短期边际输出；四回合末的存活与资源残值没有计分。
- 基地提前被摧毁会使输出统计提前结束；因此更早获胜可能反而累计较少伤害，需结合胜率和伤害收支列判断。
- 范围与移动增益随机选取一个己方单位。新单位部署在靠近公开敌军的最佳合法落点并随机打破并列；没有利用未来试算挑选最有利目标。
- 固定策略指双方使用同一个确定的 AI 决策函数，不是强迫两组执行在另一组可能非法的同一行动序列。处理引发 AI 后续行动变化属于测量结果。
- 净抽牌依赖现有卡池，资源价值也依赖当前卡价；后续重做卡池必须重新采样与校准，不能循环用本次结果证明新卡池已经平衡。
- 每回合本来就抽三张，残局牌库接近耗尽；额外抽一张主要让下一张牌提前到手，不会增加原牌库的总张数。因此它不能直接代表新卡池里每一张牌的机会成本。

## 原始证据与复现

- [100 个残局](残局100.json)：完整可复现的原始规则状态、种子、双方预组、哈希与采样摘要。
- [逐局配对结果](逐局结果.json)：每个场景、效果与目标的基线和处理输出、损伤、胜负、测试单位输出及产费。
- [统计结果](统计结果.json)：所有均值、区间、协议、引擎哈希与预算计算。
- [结果表格](结果.csv)：可导入电子表格查看。
- 源码：scripts/formation_value.cjs；战斗规则：web/sanctuary/formation-rules.js。没有调用网络服务。

复现命令：

\`\`\`sh
node scripts/formation_value.cjs --capture --count 100 --workers 4
node scripts/formation_value.cjs --evaluate --replicates ${data.protocol.replicates} --workers 4
\`\`\`
`;
}
async function parallel(mode,jobs,workers,extra={}){
  const buckets=Array.from({length:Math.min(workers,jobs.length)},()=>[]);
  jobs.forEach((job,i)=>buckets[i%buckets.length].push(job));
  const results=await Promise.all(buckets.map((jobs,index)=>new Promise((resolve,reject)=>{
    const worker=new Worker(__filename,{workerData:{mode,jobs,index,...extra}});
    worker.on('message',m=>{if(m.type==='result')resolve(m.value);else if(m.type==='progress')console.log(`${mode} worker ${index+1}: ${m.done}/${jobs.length}`);});
    worker.on('error',reject);worker.on('exit',code=>{if(code)reject(Error(`Worker ${index} exited ${code}`));});
  })));
  return results.flat();
}
async function main(){
  const args=process.argv.slice(2),arg=(name,fallback)=>args.includes(name)?args[args.indexOf(name)+1]:fallback;
  const out=path.resolve(arg('--out',path.join(ROOT,'卡牌收益试算'))),workers=Number(arg('--workers','4'));
  fs.mkdirSync(out,{recursive:true});
  if(args.includes('--capture')){
    const count=Number(arg('--count','100')),samples=(await parallel('capture',Array.from({length:count},(_,i)=>i),workers)).sort((a,b)=>a.id.localeCompare(b.id));
    assert(new Set(samples.map(s=>s.stateHash)).size===count,'Duplicate captured state');
    save(path.join(out,'残局100.json'),{count,definition:'real late-game frames; see evaluation protocol',samples});
    console.log(`Captured ${samples.length} distinct real endgames -> ${out}`);
  }else if(args.includes('--evaluate')||args.includes('--summarize')){
    const samples=JSON.parse(fs.readFileSync(path.join(out,'残局100.json'),'utf8')).samples,reps=Number(arg('--replicates','3'));
    const results=args.includes('--summarize')?JSON.parse(fs.readFileSync(path.join(out,'逐局结果.json'),'utf8')):
      (await parallel('evaluate',samples,workers,{reps})).sort((a,b)=>a.sample.localeCompare(b.sample));
    assert(results.every(r=>r.rows.length===variants.length*reps),'Replicate count differs from saved results');
    const data=summary(samples,results,reps);
    save(path.join(out,'逐局结果.json'),results);save(path.join(out,'统计结果.json'),data);
    fs.writeFileSync(path.join(out,'结果.csv'),'\ufeff名称,有效输出增量,95%下限,95%上限,伤害收支增量,胜率增量,样本残局数,处理次数\n'+data.stats.map(s=>[s.name,s.meanOutput,...s.ci95,s.meanNet,s.winDelta,s.nStates,s.nTrials].join(',')).join('\n')+'\n');
    fs.writeFileSync(path.join(out,'试算报告.md'),report(data));
    console.log(JSON.stringify({protocol:data.protocol,stats:data.stats,budget:data.budget},null,2));
  }else if(args.includes('--verify')){
    const samples=JSON.parse(fs.readFileSync(path.join(out,'残局100.json'),'utf8')).samples;
    const rows=JSON.parse(fs.readFileSync(path.join(out,'逐局结果.json'),'utf8')).flatMap(r=>r.rows);
    assert(new Set(samples.map(s=>s.stateHash)).size===samples.length,'Captured hashes are not distinct');
    for(const sample of samples)assert(hash(sample.state)===sample.stateHash,'Captured state checksum mismatch');
    for(const sample of samples.slice(0,3)){
      const regenerated=captureOne(Number(sample.id.split('-')[1])-1);
      assert(regenerated.stateHash===sample.stateHash,'Real game seed replay differs from captured state');
      const original=hash(sample.state),baseline=rollout(sample);assert(hash(sample.state)===original,'Source state mutated');
      const expected=rows.find(r=>r.sample===sample.id);assert(JSON.stringify(baseline)===JSON.stringify(expected.baseline),'Baseline repeat differs');
      for(const id of variants.map(v=>v.id)){
        const v=variants.find(v=>v.id===id),row=rows.find(r=>r.sample===sample.id&&r.variant===id&&r.rep===0);
        const again=rollout(sample,v,targetFor(sample,v,0));
        assert(JSON.stringify(again)===JSON.stringify(row.treatment),`Treatment repeat differs: ${id}`);
        assert(hash(sample.state)===original,'Treatment mutated source');
      }
    }
    const verification={passed:true,stateChecksums:samples.length,originalGameSeedReplays:3,
      exactBaselineRepeats:3,exactTreatmentRepeats:variants.length*3,sourceStatesUnchanged:true,
      evaluatorSha256:crypto.createHash('sha256').update(fs.readFileSync(__filename)).digest('hex')};
    save(path.join(out,'复现验证.json'),verification);
    console.log(JSON.stringify(verification,null,2));
  }else throw Error('Use --capture, --evaluate, --summarize or --verify');
}
if(isMainThread)main().catch(e=>{console.error(e.stack);process.exitCode=1;});
else{
  try{
    const value=workerData.jobs.map((job,i)=>{
      const result=workerData.mode==='capture'?captureOne(job):evaluateSample(job,workerData.reps);
      if((i+1)%5===0||i===workerData.jobs.length-1)parentPort.postMessage({type:'progress',done:i+1});
      return result;
    });parentPort.postMessage({type:'result',value});
  }catch(e){throw e;}
}
