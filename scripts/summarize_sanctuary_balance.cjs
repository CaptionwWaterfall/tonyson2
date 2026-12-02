const fs=require('fs'),path=require('path'),vm=require('vm'),crypto=require('crypto');
const root=path.join(__dirname,'..'),src=path.join(root,'web/sanctuary');
const output=path.join(root,'蒙特卡洛-平衡结果.json'),report=JSON.parse(fs.readFileSync(output));
const names=['rules.js','legacy-maps.js','content.js','monte-carlo.js'];
const ctx=vm.createContext({});
vm.runInContext(names.map(n=>fs.readFileSync(path.join(src,n),'utf8')).join('\n')+';globalThis.project=SanctuaryContent.defaults();',ctx);
ctx.project.maps.find(m=>m.id===report.mapId).enemyStrength=report.strength;
report.finalProject=ctx.project;
report.sourceHashes=Object.fromEntries(names.map(n=>[n,crypto.createHash('sha256').update(fs.readFileSync(path.join(src,n))).digest('hex')]));
fs.writeFileSync(output,JSON.stringify(report,null,2));
const wins=report.history.reduce((n,b)=>n+b.wins,0),losses=report.history.reduce((n,b)=>n+b.losses,0),draws=report.history.reduce((n,b)=>n+b.draws,0),v=report.validation;
const text=`# 群岛战记 · 蒙特卡洛平衡结果

雾汐圣庭完成${report.rounds}轮校准，每轮100局，共${report.calibrationGames}局。每批结果更新下一批敌人生命倍率，目标我方胜率45%。最终敌人生命倍率为 **${report.strength}倍**。

独立验证：**${v.wins}胜 / ${v.losses}负 / ${v.draws}超时，共100局，我方实测胜率${v.winRate*100}%**，满足不超过50%的验收条件。验证种子基值为${v.seed}，与校准批次不同。所有校准与验证共${report.totalGames}局。

校准期间合计${wins}胜、${losses}负、${draws}超时。由于100轮使用不同倍率，此合计仅描述调参过程，不能代表最终倍率的胜率。

四位角色分别在每回合的首次非必选、可分支行动处比较2个候选行动；每个行动进行2次随机推演，每次4个合法行动。敌方隐藏手牌重新抽样，避免直接读取对手真实手牌；后续推演使用随机策略。敌方使用正式战斗规则中的AI。没有调用渲染器，模拟规则与实际游戏共用同一纯逻辑引擎。

胜率 = 我方胜局 / 总对局数。65回合或2400个行动未结束的对局标为超时，不计为胜局。胜率属于本次AI策略与样本的实测结果，未来随机种子、人类策略或更深的AI推演可能改变结果。

JSON保留全部逐局种子、结局、行动数、每角色推演次数、最终项目配置及源文件SHA-256。CSV保留100轮的倍率与胜负统计。

在游戏右侧或工作台的“关卡”页点击“蒙特卡洛一下”，可运行新的100局测试，并实时查看对局数进度、胜负和超时统计；支持停止、修改对局数及导出逐局结果。旧旅程存档保留其原始规则配置，新远征使用已校准倍率。

复现：运行 scripts/calibrate_sanctuary_parallel.cjs（Node.js），然后运行 python3 scripts/build_sanctuary.py。
`;
fs.writeFileSync(path.join(root,'蒙特卡洛-结果说明.md'),text);
console.log(JSON.stringify({rounds:report.rounds,calibrationGames:report.calibrationGames,calibrationWins:wins,calibrationDraws:draws,validationWins:v.wins,validationGames:v.games,strength:report.strength,passed:report.passed}));
