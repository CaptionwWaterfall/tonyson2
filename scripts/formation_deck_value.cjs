/* Actual paired trials of the redesigned official decks. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
const ROOT=path.resolve(__dirname,'..'),R=require('../web/sanctuary/formation-rules.js');
const OUT=path.join(ROOT,'四卡组收益');
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const clone=s=>R.copy({...s,log:[]});
const random=seed=>{let x=seed>>>0;return ()=>((x=(Math.imul(x,1664525)+1013904223)>>>0)/4294967296);};
const mean=a=>a.length?a.reduce((n,x)=>n+x,0)/a.length:null;
const save=(name,data)=>fs.writeFileSync(path.join(OUT,name),JSON.stringify(data,null,2)+'\n');
function step(s,a,m,side){
  const owners=new Map(R.entities(s).map(u=>[u.id,u.side])),r=R.act(s,a);
  if(!r.ok)throw Error(JSON.stringify(a)+': '+r.error);
  if(m)for(const e of r.events)if(e.type==='damage')m[owners.get(e.id)===side?'taken':'output']+=e.amount;
  s.log=[];return r;
}
function capture(i){
  const side=i%2,di=Math.floor(i/25),oi=i%4;
  const own=R.decks[di].id,other=R.decks[oi].id;
  for(let attempt=0;attempt<50;attempt++){
    const seed=(20261201+i*100003+attempt*7919)>>>0;
    const s=R.create(side?other:own,side?own:other,seed),rand=random(seed^0x743951af);
    let chosen=null,n=0,frame=true,actions=0,phase=0;
    while(s.winner===null&&s.turn<=60){
      if(s.side===side&&s.turn>=3&&s.units.some(u=>u.side===side)&&s.units.some(u=>u.side!==side)&&
        (Math.min(...s.bases.map(b=>b.hp))<=14||s.players.reduce((n,p)=>n+p.deck.length,0)<=30)){
        n++;if(rand()<1/n)chosen=clone(s);
      }
      const a=R.ai(s,s.side,'normal');step(s,a);actions++;phase++;
      if(phase>120||actions>6000)throw Error('Capture action bound');
      frame=a.type==='end';if(frame)phase=0;
    }
    if(chosen)return {id:i,deck:own,observer:side,seed,attempt,state:chosen,stateHash:hash(chosen),
      game:{a:s.players[0].deckId,b:s.players[1].deckId,winner:s.winner,turn:s.turn,actions}};
  }throw Error('No real frame '+i);
}
function choose(s,c){
  const side=s.side,foe=s.bases[1-side],enemies=R.entities(s).filter(u=>u.side!==side);
  const score=t=>{
    const u=t.id?R.get(s,t.id):R.entities(s).find(u=>u.x===t.x&&u.z===t.z);
    if(c.type==='额外')return -R.dist(t,foe);
    if(c.type==='单位')return -R.dist(t,foe);
    if(c.type==='装备'){
      if(c.stat==='move')return Math.min(R.dist(t,foe),7)*3-(u.move||0)*2+(u.moved?0:2);
      if(c.stat==='range')return (u.atk||0)*2+enemies.filter(e=>(e.x===u.x||e.z===u.z)&&R.dist(e,u)>R.range(s,u)&&R.dist(e,u)<=R.range(s,u)+c.value).length*10;
      return (u.atk||0)*2-R.dist(t,foe)+(u.maxHp-u.hp);
    }
    if(['heal','repair'].includes(c.effect))return u.maxHp-u.hp;
    if(['bolt','volley','damage'].includes(c.effect))return Math.min(u.hp,c.value||(c.effect==='volley'?5:3))+(u.atk||0)+(u.hp<=(c.value||3)?4:0);
    if(c.effect==='march'||c.effect==='wind')return -R.dist(t,foe);
    if(c.produce)return -R.dist(t,s.bases[side]);
    if(c.type==='地')return (u?.side===side?10:0)+(c.id==='ridge'&&u?.troop==='弓兵'?10:0)+(c.id==='grass'&&u?.side===side?u.maxHp-u.hp:0)-Math.min(...enemies.map(e=>R.dist(t,e)));
    return -Math.min(...enemies.map(e=>R.dist(t,e)));
  };
  return R.targets(s,c).sort((a,b)=>score(b)-score(a)||a.z-b.z||a.x-b.x)[0]||null;
}
function roll(sample,id=null,paid=false){
  const s=clone(sample.state),side=sample.observer,m={output:0,taken:0,ownTurns:0,actions:0,legal:true,played:false};
  if(id){
    // Produce public, already available sources identically in both arms before intervention.
    const c=R.cards[id],original=c.cost;
    if(c.type==='额外')s.players[side].extra.push(id);
    if(!paid&&c.type!=='额外')c.cost=0;
    try{
      const t=choose(s,c);m.legal=!!t;
      if(!t&&c.type==='额外')s.players[side].extra.pop();
      if(t){
        let a;
        if(c.type==='额外')a={type:'extra',card:id,target:t};
        else {const index=s.players[side].hand.length;s.players[side].hand.push(id);a=R.playAction(s,index,t);}
        step(s,a,m,side);m.played=true;
      }
    }finally{if(original===undefined)delete c.cost;else c.cost=original;}
  }
  let phase=0;
  while(s.winner===null){
    const outgoing=s.side,a=R.ai(s,s.side,'normal');step(s,a,m,side);m.actions++;phase++;
    if(phase>120||m.actions>1500)throw Error('Roll action bound');
    if(a.type==='end'){phase=0;if(outgoing===side)m.ownTurns++;if(s.side===side&&m.ownTurns>=4)break;}
  }
  m.win=s.winner===side?1:0;m.loss=s.winner===1-side?1:0;m.finalHash=hash(s);return m;
}
function evaluate(sample){
  // Own-turn starts have zero fees under the new rules; available production is executed
  // in BOTH arms to make a real-cost comparison possible without gifting resources.
  const s=clone(sample.state);for(const u of [...s.structures])if(R.canProduce(s,u))step(s,{type:'produce',id:u.id});
  const ready={...sample,state:s},baseline=roll(ready);
  const d=R.deck(sample.deck),ids=[...Object.keys(d.list),...d.extra];
  const rows=ids.map(id=>{
    const gross=roll(ready,id),paid=(R.cards[id].cost||0)>0?roll(ready,id,true):gross;
    const result=t=>({available:t.legal,deltaOutput:t.output-baseline.output,deltaNet:t.output-t.taken-baseline.output+baseline.taken,deltaWin:t.win-baseline.win});
    return {id,deck:d.id,sample:sample.id,copies:d.list[id]||1,baseline,gross:result(gross),paid:result(paid)};
  });
  return {sample:sample.id,rows};
}
function match(i){
  const a=R.decks[Math.floor(i/4)%4].id,b=R.decks[i%4].id,s=R.create(a,b,303061+i*101);
  const output=[0,0];let n=0,phase=0;
  while(s.winner===null&&s.turn<=100){
    const side=s.side,m={output:0,taken:0},action=R.ai(s,side,'normal');step(s,action,m,side);output[side]+=m.output;n++;phase++;
    if(action.type==='end')phase=0;if(phase>120||n>10000)throw Error('Match bound');
  }return {a,b,seed:303061+i*101,winner:s.winner,turn:s.turn,actions:n,output};
}
function ci(values){
  if(!values.length)return [null,null];const rand=random(532619),boot=[];
  for(let k=0;k<2000;k++){let sum=0;for(let j=0;j<values.length;j++)sum+=values[Math.floor(rand()*values.length)];boot.push(sum/values.length);}
  boot.sort((a,b)=>a-b);return [boot[Math.floor(boot.length*.025)],boot[Math.floor(boot.length*.975)]];
}
function matchCI(groups){
  const rand=random(352961),boot=[];
  for(let k=0;k<2000;k++){
    let total=0,n=0;
    for(let j=0;j<groups.length;j++){const g=groups[Math.floor(rand()*groups.length)];total+=g.reduce((a,b)=>a+b,0);n+=g.length;}
    boot.push(total/n);
  }boot.sort((a,b)=>a-b);return [boot[50],boot[1950]];
}
function summarize(samples,results,matches){
  const rows=results.flatMap(r=>r.rows);
  const stats=R.decks.flatMap(d=>[...Object.keys(d.list),...d.extra].map(id=>{
    const rs=rows.filter(r=>r.deck===d.id&&r.id===id),field=kind=>{
      const available=rs.filter(r=>r[kind].available);
      return {mean:mean(rs.map(r=>r[kind].deltaOutput)),ci95:ci(rs.map(r=>r[kind].deltaOutput)),
        availability:available.length/rs.length,conditionalMean:mean(available.map(r=>r[kind].deltaOutput)),
        net:mean(rs.map(r=>r[kind].deltaNet)),winDelta:mean(rs.map(r=>r[kind].deltaWin))};
    };
    return {deck:d.id,deckName:d.name,id,name:R.cards[id].name,cost:R.cards[id].cost||0,copies:d.list[id]||1,extra:R.cards[id].type==='额外',n:rs.length,gross:field('gross'),paid:field('paid')};
  }));
  const decks=R.decks.map(d=>{
    const entries=matches.flatMap(m=>[0,1].filter(side=>(side?m.b:m.a)===d.id).map(side=>({win:m.winner===side?1:0,draw:m.winner===null?1:0,output:m.output[side],turn:m.turn})));
    const groups=matches.map(m=>[0,1].filter(side=>(side?m.b:m.a)===d.id).map(side=>m.output[side])).filter(g=>g.length);
    return {id:d.id,name:d.name,n:entries.length,winRate:mean(entries.map(e=>e.win)),unfinished:entries.filter(e=>e.draw).length,meanOutput:mean(entries.map(e=>e.output)),ci95:matchCI(groups),meanTurns:mean(entries.map(e=>e.turn))};
  });
  const data={protocol:{engineSha256:crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT,'web/sanctuary/formation-rules.js'))).digest('hex'),
    samples:samples.length,samplesPerDeck:25,policy:'Production normal AI, public target scoring; 4 own turns and responses, or early victory.',
    sampling:'One reservoir-sampled own decision frame per independent real game, turn>=3, units on both sides; base HP<=14 or combined remaining decks<=30. Includes mid-turn moved units. Opponents cycle over four decks; both observer sides.',
    gross:'Extra copy consumed immediately at zero initial fee; subsequent costs restored. Extra commanders add one copy to extra zone, still pay real sacrifices. Legal placement, readiness and traps cap retained. No legal target means zero delta.',
    paid:'Same extra copy, real printed fee paid after identical available production in both arms; unaffordable or no target means zero delta.',
    score:'Additional actual team damage to enemy units, structures and base; damage balance and win delta reported separately. Not card net profit.',
    confidence:'2000 bootstrap samples of independent game frames. Per-deck per-card n=25. Small sample, short horizon.',
    deckScore:'Actual full-game damage and win rates, never sum of marginal card values.',matches:matches.length},stats,decks};
  data.pooled=Object.keys(R.cards).map(id=>{
    const rs=rows.filter(r=>r.id===id),legal=rs.filter(r=>r.gross.available);
    return {id,name:R.cards[id].name,cost:R.cards[id].cost||0,extra:R.cards[id].type==='额外',n:rs.length,
      gross:mean(rs.map(r=>r.gross.deltaOutput)),ci95:ci(rs.map(r=>r.gross.deltaOutput)),
      paid:mean(rs.map(r=>r.paid.deltaOutput)),availability:legal.length/rs.length,
      conditionalMean:mean(legal.map(r=>r.gross.deltaOutput)),net:mean(rs.map(r=>r.gross.deltaNet)),winDelta:mean(rs.map(r=>r.gross.deltaWin))};
  });
  save('统计结果.json',data);save('逐局结果.json',results);save('完整对局.json',matches);
  const f=x=>x===null?'—':x.toFixed(2),percent=x=>(x*100).toFixed(0)+'%';
  let md='# 四卡组：每张牌的实测收益\n\n每个卡组采集25个独立真实残局，共100个，从实际回合内的行动决策点采样，包含单位已经移动的局面。每个局面分别跑基线、额外加入一张牌，比较四个己方回合（当前剩余回合计作第一回合）及敌方回应后的队伍实际输出。1收益点＝多造成1点实际伤害。下表是**效果毛收益**，未扣一张牌的机会成本；费用列另测真实付费后的结果。无合法目标或祭品不足计0，额外卡正常献祭。\n\n费用牌统一6生命、每回合产1费；己方回合结束清零。绊马索一张布置最多3处、己方最多6处；每回合全队普通攻击最多3次。\n\n';
  md+='## 全部卡牌总表\n\n同牌合并其所属卡组的样本，未出现在某卡组的牌不在该卡组试测；样本数因牌而异。额外卡测试加入额外区的一张额外副本，仍须正常献祭，不能把结果解释成统领裸身属性的收益。\n\n| 牌 | 样本数 | 毛输出收益 | 95%区间 | 真实付费收益 | 合法可用率 | 伤害收支增量 | 窗口胜率增量 |\n|---|---:|---:|---|---:|---:|---:|---:|\n';
  for(const r of data.pooled)md+=`| ${r.name}${r.extra?'（额外）':''} | ${r.n} | ${f(r.gross)} | ${r.ci95.map(f).join('～')} | ${f(r.paid)} | ${percent(r.availability)} | ${f(r.net)} | ${percent(r.winDelta)} |\n`;
  md+='\n';
  for(const d of R.decks){
    md+=`## ${d.name}\n\n| 牌 | 张数 | 费用 | 毛输出收益 | 95%区间 | 合法可用率 | 真实付费收益 | 付费可用率 | 伤害收支增量 |\n|---|---:|---:|---:|---|---:|---:|---:|---:|\n`;
    for(const r of stats.filter(r=>r.deck===d.id))md+=`| ${r.name}${r.extra?'（额外）':''} | ${r.copies} | ${r.extra?'献祭':r.cost} | ${f(r.gross.mean)} | ${r.gross.ci95.map(f).join('～')} | ${percent(r.gross.availability)} | ${f(r.paid.mean)} | ${percent(r.paid.availability)} | ${f(r.gross.net)} |\n`;
    md+='\n';
  }
  md+='## 卡组整体对战\n\n每种先后手配对跑10个种子，共160场。含镜像对战；整体输出不能与单卡边际收益相加，胜率仅适用于本轮普通AI。\n\n| 卡组 | 参赛次数 | 胜率 | 平均实际输出 | 95%区间 | 未结束 | 平均回合 |\n|---|---:|---:|---:|---|---:|---:|\n';
  for(const d of decks)md+=`| ${d.name} | ${d.n} | ${percent(d.winRate)} | ${f(d.meanOutput)} | ${d.ci95.map(f).join('～')} | ${d.unfinished} | ${f(d.meanTurns)} |\n`;
  md+='\n## 解读与复现\n\n- 区间跨零表示本批样本不足以确认稳定的输出提升；防守与治疗还应看伤害收支。\n- 每张牌在自己的卡组中只有25个独立残局；同牌在不同卡组可有不同收益。无法发动时为0，统计JSON同时给出可发动局面的条件均值。\n- 更快获胜可能使累计伤害减少；牌库耗尽会降低抽牌收益，四回合末存活与资源残值未计分。结果不能直接作为长期平衡定价。\n- 普通AI的搜索不预知牌库；因此抽牌、地形、陷阱等长期收益可能被低估。目标评分仅使用当前公开棋盘，不通过未来试算挑选最优目标。\n- 复现：`node scripts/formation_deck_value.cjs`。原始残局、逐局结果、完整对局及引擎哈希见同目录JSON。\n';
  fs.writeFileSync(path.join(OUT,'每张牌收益.md'),md);
  fs.writeFileSync(path.join(OUT,'每张牌收益.csv'),'\ufeff卡组,卡牌,张数,费用,毛输出收益,95%下限,95%上限,可用率,真实付费收益,付费可用率,伤害收支增量\n'+stats.map(r=>[r.deckName,r.name,r.copies,r.extra?'献祭':r.cost,r.gross.mean,...r.gross.ci95,r.gross.availability,r.paid.mean,r.paid.availability,r.gross.net].join(',')).join('\n')+'\n');
  console.log(JSON.stringify({decks,stats},null,2));
}
async function pool(mode,jobs){
  const buckets=Array.from({length:4},()=>[]);jobs.forEach((j,i)=>buckets[i%4].push(j));
  return (await Promise.all(buckets.map(jobs=>new Promise((resolve,reject)=>{
    const w=new Worker(__filename,{workerData:{mode,jobs}});w.on('message',m=>{if(m.type==='result')resolve(m.value);else console.log(mode+' completed '+m.done+'/'+jobs.length);});w.on('error',reject);w.on('exit',c=>{if(c)reject(Error('worker '+c));});
  })))).flat();
}
async function main(){
  fs.mkdirSync(OUT,{recursive:true});
  if(process.argv.includes('--summarize')){
    summarize(JSON.parse(fs.readFileSync(path.join(OUT,'残局100.json'))),JSON.parse(fs.readFileSync(path.join(OUT,'逐局结果.json'))),JSON.parse(fs.readFileSync(path.join(OUT,'完整对局.json'))));return;
  }
  if(process.argv.includes('--verify')){
    const samples=JSON.parse(fs.readFileSync(path.join(OUT,'残局100.json'))),results=JSON.parse(fs.readFileSync(path.join(OUT,'逐局结果.json'))),stats=JSON.parse(fs.readFileSync(path.join(OUT,'统计结果.json')));
    if(stats.protocol.engineSha256!==crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT,'web/sanctuary/formation-rules.js'))).digest('hex'))throw Error('Engine changed');
    for(const s of samples)if(hash(s.state)!==s.stateHash)throw Error('Snapshot checksum mismatch');
    for(const s of [samples[0],samples[25],samples[75]]){
      if(capture(s.id).stateHash!==s.stateHash)throw Error('Capture replay differs');
      const expected=results.find(r=>r.sample===s.id);
      if(hash(evaluate(s))!==hash(expected))throw Error('Paired trial replay differs');
    }
    save('复现验证.json',{passed:true,checksums:100,realGameReplays:3,pairedSampleReplays:3,engineUnchanged:true});console.log('Reproduction verified');return;
  }
  const resume=process.argv.includes('--resume');
  const samples=resume?JSON.parse(fs.readFileSync(path.join(OUT,'残局100.json'))):(await pool('capture',Array.from({length:100},(_,i)=>i))).sort((a,b)=>a.id-b.id);
  if(new Set(samples.map(s=>s.stateHash)).size!==100)throw Error('Duplicate samples');
  save('残局100.json',samples);console.log('Captured 100 independent states');
  const results=await pool('evaluate',samples);console.log('Completed paired card trials');
  const matches=await pool('match',Array.from({length:160},(_,i)=>i));summarize(samples,results,matches);
}
if(isMainThread)main().catch(e=>{console.error(e.stack);process.exitCode=1;});
else{
  const value=workerData.jobs.map((j,i)=>{
    const r=workerData.mode==='capture'?capture(j):workerData.mode==='evaluate'?evaluate(j):match(j);
    if((i+1)%5===0)parentPort.postMessage({type:'progress',done:i+1});
    return r;
  });parentPort.postMessage({type:'result',value});
}
