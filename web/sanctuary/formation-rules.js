/* Standalone card tactics. No browser or renderer dependencies. */
const FormationRules=(()=>{
  'use strict';
  const aiRevision='2026-12-02-rl-v2-2';
  const board={width:6,height:6,half:3},attackLimit=3,barrierMaxHp=15;
  const attacksRemaining=(s,side=s.side)=>Math.max(0,attackLimit-(s.players[side].attacksUsed||0));
  const cards={},copy=x=>JSON.parse(JSON.stringify(x)),dist=(a,b)=>Math.abs(a.x-b.x)+Math.abs(a.z-b.z);
  const add=(id,name,type,text,props={})=>cards[id]={id,name,type,text,...props};
  add('militia','步兵','单位','0 费。基础近战单位，移动 1。',{troop:'步兵',cost:0,hp:4,atk:2,range:1,move:1,art:'spear'});
  add('shortbow','短弓兵','单位','0 费。射程 2，按横纵格数之和计算，可斜向射击，穿过己方单位。',{troop:'弓兵',cost:0,hp:3,atk:2,range:2,move:1,art:'bow'});
  add('crossbow','弩兵','单位','1 费。射程 2，按横纵格数之和计算，可斜向射击，穿过己方单位。',{troop:'弓兵',cost:1,hp:4,atk:3,range:2,move:1,art:'bow'});
  add('heavy','重装战士','单位','2 费。基础近战单位，6 体力、4 攻击。',{troop:'步兵',cost:2,hp:6,atk:4,range:1,move:1,art:'spear'});
  add('spear','枪兵','单位','1 费。5 体力、3 攻击；相邻友军枪兵提供 1 点护甲。',{troop:'枪兵',cost:1,hp:5,atk:3,range:1,move:1});
  add('bow','长弓兵','单位','2 费。5 体力、3 攻击、射程 3。箭矢穿过己方单位。特技：1 费精准射击，造成 2 伤害，每回合一次。',{troop:'弓兵',cost:2,hp:5,atk:3,range:3,move:1,skill:'snipe'});
  add('horse','突击骑兵','单位','1 费。移动 2；移动后攻击 +1。特技：1 费冲刺，重置移动，每回合一次。',{troop:'骑兵',cost:1,hp:4,atk:3,range:1,move:2,skill:'sprint'});
  add('wing','飞行斥候','单位','1 费。移动 2，飞越阻挡，不触发陷阱。特技：1 费空袭，相邻敌军受 2 伤害，每回合一次。',{troop:'飞行',cost:1,hp:4,atk:2,range:1,move:2,skill:'airstrike'});
  add('blade','锋刃','装备','1 费。友军攻击 +2。每单位最多 2 件装备。',{cost:1,stat:'atk',value:2});
  add('armor','甲胄','装备','0 费。友军最大生命与当前生命 +3。每单位最多 2 件装备。',{cost:0,stat:'hp',value:3});
  add('boots','行军靴','装备','0 费。友军移动 +2。每单位最多 2 件装备。',{cost:0,stat:'move',value:2});
  add('scope','瞄具','装备','0 费。友军弓兵射程 +1，并抽 1 张牌。每单位最多 2 件装备。',{cost:0,stat:'range',value:1,troop:'弓兵',cantrip:1});
  add('wall','拒马','设施','0 费。生命 8；阻挡地面移动与射线，建造后抽 1 张牌。',{hp:8,cost:0,cantrip:1});
  add('tower','箭塔','设施','1 费。生命 6；每回合攻击一次，伤害 3 / 射程 3，共用全队攻击额度。',{hp:6,atk:3,range:3,cost:1});
  add('camp','前哨营地','设施','1 费。生命 6，相邻可召唤单位；每回合产 1 费一次。',{hp:6,cost:1,produce:1});
  add('well','供能井','设施','0 费。生命 6；己方回合开始自动产 1 费，每回合一次。每回合最多打出一张供能井，费用仅在己方回合开始产费前清零。新设施可一键产费。',{hp:6,cost:0,produce:1,basicLand:true});
  add('trap','绊马索','设施','0 费。一次选择 1～3 处己方半场空格布置，全场最多 6 处。地面敌军进入受 3 伤害并停止移动，随后移除。',{hp:1,cost:0,placements:3,trapLimit:6,damage:3});
  add('bolt','穿甲箭','法术','场上须有友军弓兵；对其射程内敌方单位或设施造成 3 伤害。不能指定基地。',{effect:'bolt'});
  add('heal','战地包扎','法术','0 费。治疗一名受伤友军 4 点，并抽 1 张牌。',{effect:'heal',value:4,cost:0,cantrip:1});
  add('march','急行军','法术','0 费。一名已移动的友军重置移动，本回合移动 +1。',{effect:'march',cost:0,value:1});
  add('volley','集中火力','法术','1 费；场上须有两名弓兵。对一名可射击敌军造成 5 伤害。',{effect:'volley',cost:1});
  add('wind','顺风','法术','0 费。友军飞行本回合移动 +2，重置移动，并抽 1 张牌。',{effect:'wind',value:2,cost:0,cantrip:1});
  add('repair','修缮','法术','0 费。修复己方基地或设施 4 生命，并抽 1 张牌。',{effect:'repair',value:4,cost:0,cantrip:1});
  add('draw','战术补给','法术','1 费。抽 2 张牌；消耗本牌后手牌净增 1 张，牌库抽完不重洗。',{effect:'draw',value:2,cost:1,art:'repair'});
  add('basebolt','基地火力','法术','1 费。己方基地 3 格内一名敌方单位或设施受 3 伤害；不检查视线遮挡。',{effect:'damage',baseRange:3,value:3,cost:1,art:'bolt'});
  add('grass','草地','地','0 费。友军在此回合开始恢复 2 生命；打出后抽 1 张牌。',{terrain:'grass',cantrip:1});
  add('road','道路','地','0 费。在此开始回合的地面单位本回合移动 +2；打出后抽 1 张牌。',{terrain:'road',cantrip:1});
  add('ridge','高地','地','0 费。在此的弓兵射程 +2；打出后抽 1 张牌。',{terrain:'ridge',cantrip:1});
  add('mud','泥地','地','0 费。地面单位进入后停止移动；敌军另受 1 伤害。打出后抽 1 张牌。',{terrain:'mud',cantrip:1});
  const extra=(id,name,troop,hp,atk,range,move,pattern,text)=>add(id,name,'额外',text,{troop,hp,atk,range,move,pattern});
  extra('wedge','楔阵统领','骑兵',18,9,1,3,[[0,0,'骑兵'],[-1,1,'骑兵'],[1,1,'骑兵']],'选择三名己方骑兵献祭，无需阵型；在所选祭品格召唤。');
  extra('phalanx','方阵统领','枪兵',22,8,2,1,[[0,0,'枪兵'],[1,0,'枪兵'],[0,1,'枪兵'],[1,1,'枪兵']],'选择四名己方枪兵献祭，无需阵型；在所选祭品格召唤。');
  extra('battery','齐射统领','弓兵',16,9,4,1,[[0,0,'弓兵'],[1,0,'弓兵'],[2,0,'弓兵']],'选择三名己方弓兵献祭，无需阵型；在所选祭品格召唤。');
  extra('storm','风阵统领','飞行',16,7,2,3,[[0,0,'飞行'],[0,1,'飞行'],[0,2,'飞行']],'选择三名己方飞行单位献祭，无需阵型；在所选祭品格召唤。');
  extra('lance','冲阵统领','骑兵',12,6,1,3,[[0,0,'骑兵'],[0,1,'骑兵']],'选择两名己方骑兵献祭，无需阵型；在所选祭品格召唤。');
  extra('escort','翼弓统领','飞行',13,6,3,2,[[0,0,'飞行'],[1,0,'弓兵']],'选择一名己方飞行单位和一名己方弓兵献祭，无需相邻；在所选祭品格召唤。');
  add('tony_land','地','设施','0 费。4 体力，己方回合开始自动产 1 费，每回合一次；每回合最多打出一张地。费用仅在己方回合开始产费前清零，新地可一键产费。',{cost:0,hp:4,produce:1,basicLand:true,designed:true});
  for(const [level,cost,hp,atk]of [[1,0,5,2],[2,1,6,3],[3,2,9,3]])add('tony_infantry'+level,['','一级步兵','二级步兵','三级步兵'][level],'单位',`${cost} 费。体力 ${hp} / 攻击 ${atk} / 范围 1 / 移动 1。`,{cost,hp,atk,range:1,move:1,troop:'步兵',designed:true});
  add('tony_knife','刀','装备','0 费。攻击 +2。',{cost:0,stat:'atk',value:2,designed:true});
  add('tony_launch','步兵弹射块','设施','0 费。放置 2 个弹射块；可在己方弹射块召唤步兵并获得敏捷（立即行动）。经过己方弹射块的步兵本回合移动 +2，每名步兵每回合只能弹一次。',{cost:0,hp:1,placements:2,launch:true,designed:true});
  add('tony_staff','炮杖','装备','1 费。每回合选择一次：本回合攻击范围 +3，或攻击 +2。',{cost:1,equipmentAbility:'stance',designed:true});
  add('tony_filter','过滤抽卡','法术','1 费。查看牌库顶 3 张，选 1 张加入手牌，其他两张回到卡组洗切。',{cost:1,effect:'filter',designed:true});
  add('tony_tactics_attack','步兵战术·步兵攻击','法术','0费。本回合己方全体步兵攻击+2、移动+2；回合结束清除。',{cost:0,effect:'infantryBuff',value:2,designed:true});
  add('tony_tactics_swap','步兵战术·步兵置换','法术','0费。交换两名己方步兵的位置，不重置行动。墓地时支付1费回到手牌；如此回收的这张牌再次使用后除外。',{cost:0,effect:'infantrySwap',graveRecover:true,designed:true});
  add('tony_divine','神刀','装备','1 费。装备时固定攻击 +3，仅装备时增加一次。支付 1 费：本回合攻击 +2，可重复支付；发动不再增加装备的 +3，回合结束清除支付获得的加成。',{cost:1,stat:'atk',value:3,equipmentAbility:'empower',designed:true});
  add('tony_survival','生存套件','装备','1 费。当前及最大体力 +3，防御 +1；受到正数伤害时，防御后至少承受 1 点。',{cost:1,stat:'hp',value:3,defense:1,designed:true});
  for(const [level,cost,hp,atk,range]of [[1,0,3,1,3],[2,1,5,1,4],[3,2,5,2,4]])add('silica_archer'+level,['','一级弓兵','二级弓兵','三级弓兵'][level],'单位',`${cost} 费。体力 ${hp} / 攻击 ${atk} / 范围 ${range} / 移动 1。`,{cost,hp,atk,range,move:1,troop:'弓兵',designed:true});
  add('silica_ally','同盟弓兵','单位','2 费。5 / X / 4 / 1。X为上下左右相邻的己方弓兵数量。不能普通召唤；空格与至少两名己方弓兵相邻时，可免费召唤。',{cost:2,hp:5,atk:0,range:4,move:1,troop:'弓兵',alliedAttack:true,allianceSummon:true,designed:true});
  add('silica_wall','壁垒设置','法术','0 费。己方半场分配3次壁垒设置，每次新建5体力壁垒或给己方已有壁垒当前及最大体力+5（壁垒最高15）。己方射线可穿过，敌方不可。',{cost:0,effect:'barriers',placements:3,wallHp:5,designed:true});
  add('silica_wall2','壁垒设置2','法术','1 费。己方半场分配5次壁垒设置，每次新建5体力壁垒或给己方已有壁垒当前及最大体力+5（壁垒最高15）。己方射线可穿过，敌方不可。',{cost:1,effect:'barriers',placements:5,wallHp:5,designed:true});
  add('silica_outpost','高地哨站','设施','0 费。5体力。可与己方单位同格，保护同格单位并使其范围+1；哨站被摧毁前，不能直接攻击该单位。',{cost:0,hp:5,outpost:true,designed:true});
  add('silica_poison','毒弓','装备','1 费。普通攻击对敌方单位造成伤害时，使目标获得3层中毒。目标自己的回合开始掉1血并消耗1层，重复命中叠加层数。',{cost:1,poison:3,designed:true});
  add('silica_gale','大风','法术','1 费。敌方全体单位向其后场逐格退3格；遇到边界或阻挡立即停止，不造成碰撞伤害。',{cost:1,effect:'gale',value:3,designed:true});
  add('silica','西莉卡','额外','7 / 2 / 4 / 1。献祭印刷费用之和恰好为3的己方弓兵，在一名祭品的格子召唤。支付2费：西莉卡额外进行一次弓箭攻击，可重复发动，伤害与中毒按普通攻击结算，不占全队普通攻击额度。',{cost:0,hp:7,atk:2,range:4,move:1,troop:'弓兵',sacrificeCost:3,skill:'extraShot',designed:true});
  add('tony_commander','托尼生','额外','9 / 3 / 1 / 1。献祭两名彼此上下左右相邻的己方步兵，在任一祭品格召唤，获得敏捷（召唤当回合即可行动）。入场时：选择步兵战术或炮杖，将一张加入手牌。',{cost:0,hp:9,atk:3,range:1,move:1,troop:'步兵',sacrificeCount:2,sacrificeAdjacent:true,entryNames:['步兵战术','炮杖'],agile:true,designed:true});
  add('barrier_token','壁垒','设施','5体力。己方射线可穿过，敌方不可。可加高，最高15。',{cost:0,hp:5,barrier:true});
  const decks=[
    {id:'rush',name:'破阵骑锋',tag:'骑兵 · 道路 · 突击',desc:'免费步兵先占阵地，骑兵沿道路突进，以锋刃与急行军突破基地。',list:{militia:4,horse:6,heavy:2,blade:2,boots:1,well:5,camp:1,march:2,heal:1,draw:1,road:4,grass:1},extra:['wedge','lance']},
    {id:'bastion',name:'枪弓壁垒',tag:'枪兵 · 高地 · 远射',desc:'步兵掩护枪弓，箭塔与高地压制进路；修缮和基地火力稳住防线。',list:{militia:2,spear:4,shortbow:2,crossbow:2,bow:2,armor:2,scope:1,well:5,wall:1,tower:1,bolt:1,basebolt:1,heal:1,draw:1,repair:1,ridge:3},extra:['phalanx','battery']},
    {id:'snare',name:'封锁猎阵',tag:'弓兵 · 绊马索 · 泥地',desc:'一张绊马索布置多处陷阱，泥地封路，枪弓和集中火力收割敌军。',list:{shortbow:2,crossbow:2,spear:4,bow:2,armor:1,scope:1,well:5,trap:3,camp:1,bolt:1,basebolt:1,volley:1,draw:1,heal:1,mud:3,grass:1},extra:['battery','phalanx']},
    {id:'sky',name:'风翼袭营',tag:'飞行 · 机动 · 绕袭',desc:'步弓先站稳，飞行斥候用顺风绕过防线，前哨接续增援。',list:{militia:2,wing:6,shortbow:2,bow:2,blade:1,armor:1,boots:1,well:5,camp:1,tower:1,wind:2,heal:1,draw:1,repair:1,grass:2,road:1},extra:['storm','escort']}
  ];
  decks.push({id:'tony',name:'托尼生卡组',tag:'步兵 · 弹射 · 装备',desc:'三级步兵配合双弹射块，炮杖切换火力与范围，过滤抽卡重整手牌。',designed:true,noOpeningLand:true,list:{tony_land:5,tony_infantry1:3,tony_infantry2:3,tony_infantry3:3,tony_knife:3,tony_launch:2,tony_staff:2,tony_filter:3,tony_divine:3,tony_survival:3},extra:['tony_commander']});
  decks.push({id:'silica',name:'西莉卡卡组',tag:'弓兵 · 壁垒 · 中毒',desc:'壁垒与哨站掩护弓兵，同盟弓兵跳费入场；毒弓和大风压制敌军。',designed:true,noOpeningLand:true,list:{tony_land:5,silica_archer1:3,silica_archer2:3,silica_archer3:3,silica_ally:2,silica_wall:3,silica_wall2:3,silica_outpost:3,silica_poison:3,silica_gale:2},extra:['silica']});
  const deck=id=>decks.find(d=>d.id===id);
  const inside=(x,z)=>Number.isInteger(x)&&Number.isInteger(z)&&x>=0&&z>=0&&x<board.width&&z<board.height;
  const entities=s=>[...s.units,...s.structures,...s.bases];
  const at=(s,x,z)=>entities(s).find(u=>u.hp>0&&u.x===x&&u.z===z);
  const own=(side,z)=>side===0?z>=board.half:z<board.half;
  const get=(s,id)=>entities(s).find(u=>u.id===id&&u.hp>0);
  const log=(s,text,kind='结算')=>{s.log.push({turn:s.turn,side:s.side,text,kind});};
  const coord=u=>u?`${String.fromCharCode(65+u.x)}${u.z+1}`:'';
  const skillName=u=>({sprint:'冲刺',snipe:'精准射击',airstrike:'空袭',recover:'回收壁垒',extraShot:'额外射击'}[u?.skill]||'特技');
  const skillCost=u=>u?.skill==='extraShot'?2:1;
  const marks=(p,key)=>p[key+'Exile']=p[key].map((_,i)=>!!p[key+'Exile']?.[i]);
  function draw(s,side,n){const p=s.players[side];marks(p,'hand');marks(p,'deck');let count=0;while(n--&&p.deck.length){p.hand.push(p.deck.pop());p.handExile.push(p.deckExile.pop());count++;}log(s,`${side?'敌方':'我方'}抽 ${count} 张，牌库剩余 ${p.deck.length} 张`);}
  function shuffle(s,pile,flags){for(let i=pile.length-1;i>0;i--){s.seed=(Math.imul(s.seed,1664525)+1013904223)>>>0;const j=Math.floor(s.seed/4294967296*(i+1));[pile[i],pile[j]]=[pile[j],pile[i]];if(flags)[flags[i],flags[j]]=[flags[j],flags[i]];}}
  const canRedraw=(s,side=s.side)=>s.winner===null&&s.side===side&&s.turn===1&&s.players[side].openingRedraw===true&&s.players[side].hand.length>0;
  const hasResource=(s,side)=>s.players[side].hand.some(id=>cards[id]?.produce>0)||s.structures.some(u=>u.side===side&&u.hp>0&&u.produce>0);
  function create(a='rush',b='bastion',seed=Date.now()){
    if(!deck(a)||!deck(b))throw Error('未知预组');
    const s={version:3,rulesRevision:5,turn:1,side:0,seed:seed>>>0,nextId:1,units:[],structures:[{...copy(cards.well),id:'well0',card:'well',side:0,x:1,z:board.height-1,maxHp:cards.well.hp,hp:cards.well.hp,produced:false},{...copy(cards.well),id:'well1',card:'well',side:1,x:4,z:0,maxHp:cards.well.hp,hp:cards.well.hp,produced:false}],bases:[{id:'base0',side:0,x:2,z:board.height-1,hp:20,maxHp:20,name:'我方基地',base:true},{id:'base1',side:1,x:3,z:0,hp:20,maxHp:20,name:'敌方基地',base:true}],terrain:Array.from({length:board.width*board.height},()=>({type:'plain',owner:null})),players:[],log:[],winner:null};
    for(const id of [a,b]){const d=deck(id),pile=Object.entries(d.list).flatMap(([k,n])=>Array(n).fill(k));shuffle(s,pile);s.players.push({deckId:id,deck:pile,hand:[],discard:[],extra:[...d.extra],energy:0,attacksUsed:0,basicLandsPlayed:0,openingRedraw:true});}
    s.structures=s.structures.filter(u=>!deck(s.players[u.side].deckId).noOpeningLand);
    const designs=[...new Set([a,b])].map(deck).filter(d=>d.designed);
    if(designs.length){s.deckDefinitions=copy(designs);const used=[...new Set(designs.flatMap(d=>[...Object.keys(d.list),...d.extra]))];for(const id of [...used])for(const option of entryOptions(cards[id]))if(!used.includes(option.id))used.push(option.id);s.cardDefinitions=used.map(id=>copy(cards[id]));}
    produceAll(s);draw(s,0,3);return s;
  }
  function terrain(s,u){return s.terrain[u.z*6+u.x];}
  const adjacentBows=(s,u)=>s.units.filter(v=>v.side===u.side&&v.troop==='弓兵'&&v.hp>0&&v.id!==u.id&&dist(v,u)===1).length;
  const protection=(s,u)=>u&&s.units.some(v=>v.id===u.id)?s.structures.find(v=>v.outpost&&v.hp>0&&v.side===u.side&&v.x===u.x&&v.z===u.z):null;
  function range(s,u){return (u.range||0)+(u.bonusRange||0)+(protection(s,u)?1:0)+(u.troop==='弓兵'&&terrain(s,u).type==='ridge'?2:0);}
  const attackValue=(u,s)=>(u.alliedAttack&&s?adjacentBows(s,u):0)+(u.atk||0)+(u.bonusAtk||0)+(u.troop==='骑兵'&&u.moved?1:0);
  const launchAt=(s,u,x=u.x,z=u.z)=>u.troop==='步兵'&&s.structures.some(v=>v.launch&&v.side===u.side&&v.x===x&&v.z===z);
  const passable=(o,u)=>o?.card==='trap'||o?.launch||o?.outpost&&o.side===u?.side;
  function sight(s,a,b,budget=range(s,a)){
    if(dist(a,b)>budget)return false;
    const blocked=new Set(entities(s).filter(o=>o.hp>0&&o.side!==a.side&&(o.x!==b.x||o.z!==b.z)).map(o=>o.z*board.width+o.x));
    const nx=Math.abs(b.x-a.x),nz=Math.abs(b.z-a.z),dx=Math.sign(b.x-a.x),dz=Math.sign(b.z-a.z);
    const has=(x,z)=>blocked.has(z*board.width+x);
    let x=a.x,z=a.z,ix=0,iz=0;
    while(ix<nx||iz<nz){
      const crossX=(2*ix+1)*nz,crossZ=(2*iz+1)*nx;
      if(crossX===crossZ){
        if(has(x+dx,z)&&has(x,z+dz))return false;
        x+=dx;z+=dz;ix++;iz++;
      }else if(crossX<crossZ){x+=dx;ix++;}
      else{z+=dz;iz++;}
      if((x!==b.x||z!==b.z)&&has(x,z))return false;
    }
    return true;
  }
  function canAttack(s,a,b){return a&&b&&a.side===s.side&&a.side!==b.side&&!protection(s,b)&&attacksRemaining(s)>0&&attackValue(a,s)>0&&!a.attacked&&!a.sleep&&dist(a,b)<=range(s,a)&&(range(s,a)<=1||sight(s,a,b));}
  function attackRange(s,u){
    if(!u||u.side!==s.side||!attacksRemaining(s)||!attackValue(u,s)||u.attacked||u.sleep)return [];
    const out=[];
    for(let z=0;z<board.height;z++)for(let x=0;x<board.width;x++){
      const t={x,z},occupant=at(s,x,z),o=occupant&&(protection(s,occupant)||occupant);
      if(dist(u,t)>0&&dist(u,t)<=range(s,u)&&(range(s,u)<=1||sight(s,u,t)))out.push({...t,...(o?{id:o.id}:{}),target:!!canAttack(s,u,o)});
    }
    return out;
  }
  function paths(s,u){
    if(!u||u.side!==s.side||u.moved||u.sleep||!s.units.includes(u))return [];
    const budget=u.move+(u.bonusMove||0),initial=!u.launched&&launchAt(s,u),queue=[{x:u.x,z:u.z,path:[],launch:initial}],seen=new Set([`${u.x},${u.z},${initial}`]),out=[];
    while(queue.length){const p=queue.shift();if(p.path.length>=budget+(p.launch?2:0))continue;
      for(const [dx,dz]of [[1,0],[-1,0],[0,1],[0,-1]]){const x=p.x+dx,z=p.z+dz,launch=p.launch||!u.launched&&launchAt(s,u,x,z),k=`${x},${z},${launch}`;if(!inside(x,z)||seen.has(k)||x===u.x&&z===u.z)continue;const o=at(s,x,z),flying=u.troop==='飞行';if(o&&!passable(o,u)&&!flying)continue;seen.add(k);const q={x,z,path:[...p.path,{x,z}],launch};if(!o||passable(o,u)){if(!out.some(t=>t.x===x&&t.z===z))out.push(q);}const stop=!flying&&(s.terrain[z*6+x].type==='mud'||o?.card==='trap');if(!stop)queue.push(q);}
    }return out;
  }
  const entryOptions=c=>(c?.entryNames||[]).flatMap(name=>Object.values(cards).filter(card=>card.designed&&card.type!=='额外'&&(card.name===name||name==='步兵战术'&&card.name.startsWith('步兵战术·'))));
  const infantry=s=>s.units.filter(u=>u.side===s.side&&u.hp>0&&u.troop==='步兵');
  const swapPairs=(s,u)=>infantry(s).filter(v=>v.id!==u?.id);
  const graveActions=s=>s.players[s.side].energy>=1?s.players[s.side].discard.flatMap((id,index)=>cards[id]?.graveRecover?[{type:'graveRecover',index,card:id}]:[]):[];
  const sacrificeRequirements=c=>c?.type==='额外'?c.sacrificeCost||c.sacrificeCount?{[c.troop]:c.sacrificeCost||c.sacrificeCount}:(c.pattern||[]).reduce((out,[,,troop])=>(out[troop]=(out[troop]||0)+1,out),{}):{};
  function sacrificeCandidates(s,c){const req=sacrificeRequirements(c);return s.units.filter(u=>u.hp>0&&u.side===s.side&&req[u.troop]);}
  function sacrifices(s,c,ids){
    if(!Array.isArray(ids)||new Set(ids).size!==ids.length)return null;
    const req=sacrificeRequirements(c),candidates=sacrificeCandidates(s,c),members=ids.map(id=>candidates.find(u=>u.id===id));
    if(c.sacrificeCost)return members.length&&members.every(Boolean)&&members.reduce((n,u)=>n+(u.cost||0),0)===c.sacrificeCost?members:null;
    if(!Object.keys(req).length||members.some(u=>!u)||ids.length!==Object.values(req).reduce((a,b)=>a+b,0))return null;
    if(c.sacrificeAdjacent){const connected=new Set([members[0].id]);for(let i=0;i<members.length;i++)for(const u of members)if(members.some(v=>connected.has(v.id)&&dist(u,v)===1))connected.add(u.id);if(connected.size!==members.length)return null;}
    return Object.entries(req).every(([troop,n])=>members.filter(u=>u.troop===troop).length===n)?members:null;
  }
  function formation(s,c,anchor){
    if(!anchor)return null;
    const req=sacrificeRequirements(c),candidates=sacrificeCandidates(s,c),first=candidates.find(u=>u.x===anchor.x&&u.z===anchor.z);
    if(!first)return null;
    if(c.sacrificeAdjacent){
      const pool=candidates.filter(u=>u!==first),needed=c.sacrificeCount-1;
      const search=(i,members)=>{if(members.length===needed+1)return sacrifices(s,c,members.map(u=>u.id));for(let j=i;j<pool.length;j++){const result=search(j+1,[...members,pool[j]]);if(result)return result;}return null;};
      return search(0,[first]);
    }
    if(c.sacrificeCost){
      const need=c.sacrificeCost-(first.cost||0),pool=candidates.filter(u=>u!==first&&(u.cost||0)>0);
      const search=(i,n)=>{if(n===0)return [];if(n<0)return null;for(let j=i;j<pool.length;j++){const tail=search(j+1,n-pool[j].cost);if(tail)return [pool[j],...tail];}return null;};
      const rest=search(0,need);return rest?[first,...rest]:null;
    }
    const members=[first];req[first.troop]--;
    for(const [troop,n]of Object.entries(req)){const pool=candidates.filter(u=>u!==first&&u.troop===troop).slice(0,n);if(pool.length<n)return null;members.push(...pool);}
    return members;
  }
  function legalCard(s,c,t){
    if(!t||!inside(t.x,t.z))return false;const o=t.id?get(s,t.id):at(s,t.x,t.z),friendly=o?.side===s.side;
    if(t.id&&(!o||o.x!==t.x||o.z!==t.z))return false;
    if(c.basicLand&&(s.players[s.side].basicLandsPlayed||0)>=1)return false;
    if(c.type==='额外')return !!formation(s,c,t);
    if(c.allianceSummon)return !o&&adjacentBows(s,{...t,side:s.side})>=2;
    if(c.type==='单位')return !s.units.some(v=>v.x===t.x&&v.z===t.z)&&(!o||o.launch&&o.side===s.side&&c.troop==='步兵'||o.outpost&&o.side===s.side)&&((s.side===0?t.z>=board.height-2:t.z<=1)||c.troop==='步兵'&&s.structures.some(u=>u.launch&&u.side===s.side&&u.x===t.x&&u.z===t.z)||s.structures.some(u=>u.side===s.side&&u.card==='camp'&&dist(u,t)===1));
    if(c.type==='地')return own(s.side,t.z)&&s.terrain[t.z*6+t.x].type==='plain';
    if(c.outpost)return own(s.side,t.z)&&(!o||friendly&&s.units.includes(o))&&!s.structures.some(v=>v.x===t.x&&v.z===t.z);
    if(c.type==='设施')return own(s.side,t.z)&&!at(s,t.x,t.z)&&(c.id!=='trap'||s.structures.filter(u=>u.side===s.side&&u.card==='trap').length<(c.trapLimit||6));
    if(c.effect==='barriers')return own(s.side,t.z)&&(!o||o.side===s.side&&o.barrier);
    if(c.effect==='gale')return friendly&&o.base&&s.units.some(v=>v.side!==s.side);
    if(c.effect==='infantryBuff')return friendly&&o.base&&infantry(s).length>0;
    if(c.effect==='infantrySwap')return friendly&&s.units.includes(o)&&o.troop==='步兵'&&swapPairs(s,o).length>0;
    if(c.type==='装备')return friendly&&s.units.includes(o)&&(!c.troop||o.troop===c.troop);
    if(c.effect==='heal')return friendly&&s.units.includes(o)&&o.hp<o.maxHp;
    if(c.effect==='repair')return friendly&&!s.units.includes(o)&&o.hp<o.maxHp;
    if(c.effect==='march')return friendly&&s.units.includes(o)&&o.moved&&!o.sleep;
    if(c.effect==='wind')return friendly&&o.troop==='飞行'&&!o.sleep;
    if(c.effect==='damage')return !!o&&o.side!==s.side&&!o.base&&!protection(s,o)&&Number.isInteger(c.value)&&c.value>0&&(!c.baseRange||sight(s,s.bases[s.side],o,c.baseRange));
    if(c.effect==='buff')return friendly&&s.units.includes(o)&&['hp','atk','range','move'].includes(c.stat)&&Number.isInteger(c.value)&&c.value>0;
    if(c.effect==='draw'||c.effect==='energy')return friendly&&o.base&&Number.isInteger(c.value)&&c.value>0;
    if(c.effect==='filter')return friendly&&o.base&&s.players[s.side].deck.length>0;
    if(['bolt','volley'].includes(c.effect)){const bows=s.units.filter(u=>u.side===s.side&&u.troop==='弓兵');return o&&o.side!==s.side&&!o.base&&!protection(s,o)&&(c.effect!=='volley'||bows.length>=2)&&bows.some(u=>dist(u,o)<=range(s,u)&&sight(s,u,o));}
    return false;
  }
  const playCost=c=>c?.allianceSummon?0:c?.cost||0;
  function targets(s,c){if(!c||(s.players[s.side].energy||0)<playCost(c))return [];const out=[];for(let z=0;z<board.height;z++)for(let x=0;x<board.width;x++){const occupants=entities(s).filter(u=>u.x===x&&u.z===z);for(const u of occupants.length?occupants:[null]){const t={x,z,...(u?{id:u.id}:{})};if(legalCard(s,c,t))out.push(t);}}return out;}
  function trapCapacity(s){return Math.max(0,(cards.trap.trapLimit||6)-s.structures.filter(u=>u.side===s.side&&u.card==='trap').length);}
  function trapBatch(s,anchor){
    const enemies=s.units.filter(u=>u.side!==s.side&&u.troop!=='飞行'),options=targets(s,cards.trap);
    options.sort((a,b)=>Math.min(...enemies.map(u=>dist(a,u)),20)-Math.min(...enemies.map(u=>dist(b,u)),20)||dist(a,s.bases[1-s.side])-dist(b,s.bases[1-s.side])||a.z-b.z||a.x-b.x);
    return [anchor,...options.filter(t=>t.x!==anchor.x||t.z!==anchor.z)].slice(0,Math.min(cards.trap.placements||1,trapCapacity(s)));
  }
  const filterOptions=s=>s.players[s.side].deck.slice(-3).reverse();
  function filterChoice(s){
    const side=s.side,p=s.players[side],friends=s.units.filter(u=>u.side===side);
    const lands=s.structures.filter(u=>u.side===side&&u.produce).length;
    const launches=s.structures.filter(u=>u.side===side&&u.launch).length;
    const energy=Math.max(0,p.energy-1);
    return filterOptions(s).map((id,i)=>{
      const c=cards[id],cost=playCost(c);
      // The chosen card becomes the entire hand; do not count returned cards as support.
      const view={...s,players:s.players.map((v,k)=>k===side?{...v,energy,hand:[id]}:v)};
      let score=c.produce?(lands===0?150:lands<3?95:20):
        c.type==='单位'?(friends.length===0?130:friends.length<3?105:55):
        c.type==='装备'?(friends.length?Math.max(...targets(view,c).map(t=>placementRank(view,c,t)), -60):-90):
        c.launch?(launches?5:friends.some(u=>u.troop==='步兵')?65:15):
        c.effect==='filter'?-100:25;
      if(c.type==='单位'&&launches&&c.troop==='步兵')score+=20;
      if(!targets(view,c).length)score-=cost>energy?65:35;
      return {i,score:score-cost*4};
    }).sort((a,b)=>b.score-a.score)[0]?.i;
  }
  function barrierOptions(s,c){
    const front=s.side===0?board.half:board.half-1;
    const enemies=s.units.filter(u=>u.side!==s.side),center=enemies.length?enemies.reduce((n,u)=>n+u.x,0)/enemies.length:s.bases[s.side].x;
    // Skip only barriers already full at the height cap; damaged walls (hp<maxHp) stay targetable for repair.
    const useful=targets(s,c).filter(t=>{const v=t.id?get(s,t.id):null;return !(v&&v.barrier&&v.maxHp>=barrierMaxHp&&v.hp>=v.maxHp);});
    return (useful.length?useful:targets(s,c)).sort((a,b)=>Math.abs(a.z-front)-Math.abs(b.z-front)||Number(!!a.id)-Number(!!b.id)||Math.abs(a.x-center)-Math.abs(b.x-center)||a.x-b.x);
  }
  const playAction=(s,index,target)=>{
    const c=cards[s.players[s.side].hand[index]];
    const options=c?.effect==='barriers'?barrierOptions(s,c):[];
    return {type:'play',index,target,...(c?.effect==='infantrySwap'?{swapTarget:swapPairs(s,get(s,target.id))[0]?.id}:{}),...(c?.id==='trap'?{targets:trapBatch(s,target)}:c?.launch?{targets:[target,...targets(s,c).filter(t=>t.x!==target.x||t.z!==target.z)].slice(0,c.placements)}:c?.effect==='barriers'?{targets:Array.from({length:c.placements},(_,i)=>options[i%options.length]||target)}:{}),...(c?.effect==='filter'?{selection:filterChoice(s)}:{})};
  };
  function equipmentActions(s,u){
    if(!u||u.side!==s.side||u.sleep)return [];
    return (u.equipment||[]).flatMap((id,slot)=>{
      const c=cards[id];
      if(c.equipmentAbility==='empower'&&s.players[s.side].energy>=1)return [{type:'equipment',id:u.id,slot,ability:'empower'}];
      if(c.equipmentAbility==='stance'&&!u.equipmentUsed?.includes(slot))return ['range','atk'].map(mode=>({type:'equipment',id:u.id,slot,ability:'stance',mode}));
      return [];
    });
  }
  function canProduce(s,u){return !!(u&&u.hp>0&&s.structures.includes(u)&&u.side===s.side&&u.produce&&!u.produced);}
  function produce(s,u){
    u.produced=true;s.players[s.side].energy+=u.produce;
    log(s,`${u.name} 产生 ${u.produce} 费，当前 ${s.players[s.side].energy} 费`);
  }
  function produceAll(s){for(const u of s.structures)if(canProduce(s,u))produce(s,u);}
  function skillTargets(s,u){if(!u||u.side!==s.side||u.sleep||u.skillUsed&&u.skill!=='extraShot'||!u.skill||s.players[s.side].energy<skillCost(u))return [];if(u.skill==='recover')return s.players[s.side].discard.some(id=>u.recoverIds.includes(id))?[{id:u.id,x:u.x,z:u.z}]:[];if(u.skill==='sprint')return u.moved?[{id:u.id,x:u.x,z:u.z}]:[];const ranged=u.skill==='snipe'||u.skill==='extraShot';return entities(s).filter(t=>t.side!==u.side&&(u.skill==='extraShot'||!t.base)&&!protection(s,t)&&dist(u,t)<=(ranged?range(s,u):1)&&(!ranged||sight(s,u,t))).map(t=>({id:t.id,x:t.x,z:t.z}));}
  function hurt(s,u,n){let armor=u.defense||0;if(u.troop==='枪兵'&&s.units.some(v=>v.side===u.side&&v.id!==u.id&&v.troop==='枪兵'&&dist(v,u)===1))armor++;const before=u.hp,damage=n>0?Math.max(1,n-armor):0;u.hp=Math.max(0,u.hp-damage);s._events?.push({type:'damage',id:u.id,x:u.x,z:u.z,before,after:u.hp,amount:before-u.hp,raw:n,armor});if(armor)log(s,`${u.name} 防御 ${armor}，正数伤害至少承受 1 点`,'触发');log(s,`${u.name} ${coord(u)}：伤害 ${damage}，生命 ${before}→${u.hp}${u.hp===0?'，被摧毁':''}`);if(u.base&&u.hp===0)s.winner=1-u.side;s.units=s.units.filter(v=>v.hp>0);s.structures=s.structures.filter(v=>v.hp>0);}
  function summon(s,c,t){const agile=!!c.agile||c.troop==='步兵'&&launchAt(s,{...c,side:s.side},t.x,t.z),u={...copy(c),id:`u${s.nextId++}`,card:c.id,name:c.name,side:s.side,x:t.x,z:t.z,maxHp:c.hp,hp:c.hp,sleep:!agile,agile,moved:false,attacked:false,equipment:[],bonusMove:0,produced:false,skillUsed:false};delete u.pattern;(c.type==='设施'?s.structures:s.units).push(u);return u;}
  function shoot(s,u,t){
    hurt(s,t,attackValue(u,s));
    const poison=(u.equipment||[]).reduce((n,id)=>n+(cards[id].poison||0),0);
    if(poison&&t.hp>0&&s.units.includes(t)){t.poison=(t.poison||0)+poison;log(s,`${t.name} 获得 ${poison} 层中毒，现有 ${t.poison} 层`,'触发');}
  }
  function apply(s,a){
    if(s.winner!==null)return '战斗已结束';
    const p=s.players[s.side];
    marks(p,'hand');marks(p,'deck');
    if(a.type==='graveRecover'){
      if(!graveActions(s).some(v=>v.index===a.index&&v.card===a.card))return '墓地没有此牌或费用不足';
      p.openingRedraw=false;p.energy--;p.discard.splice(a.index,1);p.hand.push(a.card);p.handExile.push(true);
      log(s,`${cards[a.card].name}：支付1费从墓地回到手牌，下次使用后除外`,'牌区');return null;
    }
    if(a.type==='redraw'){
      if(!canRedraw(s))return '只能在开局首次行动前重抽一次';
      p.openingRedraw=false;p.deck.push(...p.hand);p.deckExile.push(...p.handExile);p.hand=[];p.handExile=[];shuffle(s,p.deck,p.deckExile);
      log(s,`${s.side?'敌方':'我方'}开局重抽：原手牌洗回牌库，重新抽3张；每局限一次`,'牌区');
      draw(s,s.side,3);return null;
    }
    p.openingRedraw=false;
    if(a.type==='play'||a.type==='extra'){
      const extra=a.type==='extra',id=extra?a.card:p.hand[a.index],c=cards[id];
      if(!c||extra&&!p.extra.includes(id))return '找不到这张牌';
      if(!extra&&c.type==='地'&&a.target&&inside(a.target.x,a.target.z)&&s.terrain[a.target.z*6+a.target.x].type!=='plain')return '该格已有地牌，不能重复放置';
      if(!legalCard(s,c,a.target))return '没有满足条件的目标';
      if(p.energy<playCost(c))return `费用不足，需要 ${playCost(c)} 费`;
      const t=a.target,o=t.id?get(s,t.id):at(s,t.x,t.z);
      if(extra){const members=a.sacrifices===undefined?formation(s,c,t):sacrifices(s,c,a.sacrifices);if(!members||!members.some(u=>u.x===t.x&&u.z===t.z))return '祭品数量、兵种、相邻条件或召唤落点不符合条件';const options=entryOptions(c),chosen=a.entryCard?options.find(v=>v.id===a.entryCard):options[0];if(a.entryCard&&!chosen)return '入场选牌不符合条件';s.units=s.units.filter(u=>!members.includes(u));p.extra.splice(p.extra.indexOf(id),1);summon(s,c,t);log(s,`献祭 ${members.map(u=>`${u.name} ${coord(u)}`).join('、')}，召唤 ${c.name} ${coord(t)}`);if(chosen){p.hand.push(chosen.id);log(s,`${c.name} 入场：将一张 ${chosen.name} 加入手牌`,'触发');}}
      else {
        p.energy-=playCost(c);const exiling=p.handExile.splice(a.index,1)[0],played=p.hand.splice(a.index,1)[0];if(exiling)(p.banished||(p.banished=[])).push(played);else p.discard.push(played);
        if(c.effect==='infantryBuff')for(const u of infantry(s)){u.bonusAtk=(u.bonusAtk||0)+c.value;u.bonusMove=(u.bonusMove||0)+c.value;}
        if(c.effect==='infantrySwap'){
          const other=get(s,a.swapTarget);if(!swapPairs(s,o).includes(other))return '请选择两名不同的己方步兵';
          const from={x:o.x,z:o.z},to={x:other.x,z:other.z};o.x=to.x;o.z=to.z;other.x=from.x;other.z=from.z;
          s._events?.push({type:'move',id:o.id,from,path:[to],forced:true},{type:'move',id:other.id,from:to,path:[from],forced:true});
          log(s,`${o.name}与${other.name}交换位置，行动次数保持`,'触发');
        }
        if(c.effect==='barriers'){
          const tiles=a.targets;
          if(!Array.isArray(tiles)||tiles.length!==c.placements||tiles.some(tile=>!legalCard(s,c,tile)))return `必须分配 ${c.placements} 次壁垒设置`;
          for(const tile of tiles){const wall=s.structures.find(v=>v.barrier&&v.side===s.side&&v.x===tile.x&&v.z===tile.z);if(wall){const hpBefore=wall.hp,maxBefore=wall.maxHp;wall.maxHp=Math.min(barrierMaxHp,wall.maxHp+c.wallHp);wall.hp=Math.min(wall.maxHp,wall.hp+c.wallHp);if(wall.hp>hpBefore||wall.maxHp>maxBefore)log(s,`壁垒 ${coord(wall)} 加高，体力 ${wall.hp}/${wall.maxHp}`,'触发');else log(s,`壁垒 ${coord(wall)} 已达最高 ${barrierMaxHp}，无法继续加高`,'触发');}else summon(s,{...cards.barrier_token,hp:c.wallHp},tile);}
        }
        if(c.effect==='gale'){
          const enemies=s.units.filter(v=>v.side!==s.side).sort((a,b)=>a.side===0?b.z-a.z:a.z-b.z);
          for(const u of enemies){const from={x:u.x,z:u.z},path=[],dz=u.side===0?1:-1;for(let i=0;i<c.value;i++){const z=u.z+dz,o=at(s,u.x,z);if(!inside(u.x,z)||o&&!passable(o,u))break;u.z=z;path.push({x:u.x,z});const trap=s.structures.find(v=>v.card==='trap'&&v.side!==u.side&&v.x===u.x&&v.z===z);if(trap&&u.troop!=='飞行'){s.structures=s.structures.filter(v=>v!==trap);hurt(s,u,trap.damage||3);break;}if(terrain(s,u).type==='mud'&&u.troop!=='飞行'){if(terrain(s,u).owner!==u.side)hurt(s,u,1);break;}}if(path.length)s._events?.push({type:'move',id:u.id,from,path,forced:true});log(s,`${u.name} 被大风推退 ${path.length} 格，停在 ${coord(u)}`,'触发');}
        }
        if(c.type==='单位')summon(s,c,t);
        if(c.type==='设施'){
          const tiles=c.placements?(a.targets||[t]):[t];
          if(c.launch&&tiles.length!==c.placements)return '弹射块必须一次选择两个不同空格';
          if(!Array.isArray(tiles)||!tiles.length||tiles.some(v=>!v||!inside(v.x,v.z))||tiles.length>(c.placements||1)||c.id==='trap'&&tiles.length>trapCapacity(s)||new Set(tiles.map(v=>`${v.x},${v.z}`)).size!==tiles.length||tiles.some(v=>!legalCard(s,c,v))||tiles[0].x!==t.x||tiles[0].z!==t.z)return '布置目标重复、已占用或超过陷阱上限';
          for(const tile of tiles)summon(s,c,tile);
        }
        if(c.basicLand)p.basicLandsPlayed=(p.basicLandsPlayed||0)+1;
        if(c.type==='地')s.terrain[t.z*6+t.x]={type:c.terrain,owner:s.side};
        if(c.type==='装备'){o.equipment.push(id);if(c.stat==='hp'){o.hp+=c.value;o.maxHp+=c.value;}else if(c.stat)o[c.stat]=(o[c.stat]||0)+c.value;if(c.defense)o.defense=(o.defense||0)+c.defense;}
        if(c.effect==='filter'){
          const options=filterOptions(s);
          if(!Number.isInteger(a.selection)||a.selection<0||a.selection>=options.length)return '请选择牌库顶三张中的一张';
          log(s,`过滤抽卡候选：${options.map(id=>cards[id].name).join('、')}`,'牌区');
          const chosen=p.deck.splice(p.deck.length-1-a.selection,1)[0];
          const flag=p.deckExile.splice(p.deckExile.length-1-a.selection,1)[0];
          p.hand.push(chosen);p.handExile.push(flag);
          shuffle(s,p.deck,p.deckExile);
          log(s,`过滤抽卡选择 ${cards[chosen].name} 加入手牌，其余两张洗回牌库`,'牌区');
        }
        if(c.effect==='heal'||c.effect==='repair')o.hp=Math.min(o.maxHp,o.hp+(c.value||3));
        if(c.effect==='march'){o.moved=false;o.bonusMove+=c.value||0;}
        if(c.effect==='wind'){o.moved=false;o.bonusMove+=c.value||1;}
        if(c.effect==='bolt'||c.effect==='volley')hurt(s,o,c.effect==='bolt'?3:5);
        if(c.effect==='damage')hurt(s,o,c.value);
        if(c.effect==='buff'){if(c.stat==='hp'){o.hp+=c.value;o.maxHp+=c.value;}else o[c.stat]+=c.value;}
        if(c.effect==='draw')draw(s,s.side,c.value);
        if(c.effect==='energy')p.energy+=c.value;
        if(c.cantrip)draw(s,s.side,c.cantrip);
        log(s,`${s.side?'敌方':'我方'}使用 ${c.name} → ${String.fromCharCode(65+t.x)}${t.z+1}`);
      }return null;
    }
    if(a.type==='produceAll'){if(!s.structures.some(u=>canProduce(s,u)))return '没有可产费设施';produceAll(s);return null;}
    if(a.type==='produce'){const u=get(s,a.id);if(!canProduce(s,u))return '该设施本回合无法产费';produce(s,u);return null;}
    if(a.type==='equipment'){
      const u=get(s,a.id);
      if(!equipmentActions(s,u).some(v=>v.slot===a.slot&&v.ability===a.ability&&v.mode===a.mode))return '装备能力当前不可发动';
      if(a.ability==='empower'){p.energy--;u.bonusAtk=(u.bonusAtk||0)+2;}else{u.equipmentUsed=[...(u.equipmentUsed||[]),a.slot];if(a.mode==='range')u.bonusRange=(u.bonusRange||0)+3;else u.bonusAtk=(u.bonusAtk||0)+2;}
      log(s,`${u.name} 发动 ${cards[u.equipment[a.slot]].name}：${a.ability==='empower'?'支付1费，本回合攻击+2':a.mode==='range'?'本回合范围+3':'本回合攻击+2'}`,'触发');return null;
    }
    if(a.type==='skill'){const u=get(s,a.id);if(!skillTargets(s,u).some(t=>t.id===a.target))return '无法发动特技：检查费用、目标和每回合次数';const recoverIndex=u.skill==='recover'?p.discard.findIndex(id=>u.recoverIds.includes(id)&&(a.recoverCard===undefined||id===a.recoverCard)):-1;if(u.skill==='recover'&&recoverIndex<0)return '请选择墓地中可回收的壁垒';p.energy-=skillCost(u);u.skillUsed=u.skill!=='extraShot';if(u.skill==='sprint')u.moved=false;else if(u.skill==='recover'){const id=p.discard.splice(recoverIndex,1)[0];p.hand.push(id);p.handExile.push(u.card==='silica');log(s,`${u.name} 从墓地回收 ${cards[id].name}${u.card==='silica'?'，再次发动后除外':''}`,'牌区');}else if(u.skill==='extraShot')shoot(s,u,get(s,a.target));else hurt(s,get(s,a.target),2);log(s,`${u.name} 消耗 ${skillCost(u)} 费发动${skillName(u)}`);return null;}
    if(a.type==='move'){const u=get(s,a.id),p=paths(s,u).find(t=>t.x===a.x&&t.z===a.z);if(!p)return '不能移动到此格';const launch=()=>{if(!u.launched&&launchAt(s,u)){u.launched=true;u.bonusMove=(u.bonusMove||0)+2;log(s,`${u.name} 弹射：本回合移动+2（本回合已弹射）`,'触发');}};launch();s._events?.push({type:'move',id:u.id,from:{x:u.x,z:u.z},path:copy(p.path)});for(const t of p.path){u.x=t.x;u.z=t.z;launch();const trap=s.structures.find(v=>v.card==='trap'&&v.side!==u.side&&v.x===u.x&&v.z===u.z);if(trap&&u.troop!=='飞行'){log(s,`${trap.side?'敌方':'我方'}绊索 ${coord(trap)} 触发，随后移除`,'触发');s.structures=s.structures.filter(v=>v!==trap);hurt(s,u,trap.damage||3);break;}const ground=terrain(s,u);if(ground.type==='mud'&&ground.owner===1-u.side&&u.troop!=='飞行'){hurt(s,u,1);if(u.hp<=0)break;}}u.moved=true;log(s,`${u.name} 移动到 ${String.fromCharCode(65+u.x)}${u.z+1}`);return null;}
    if(a.type==='attack'){if(!attacksRemaining(s))return '本回合已攻击 3 次，不能继续攻击';const u=get(s,a.id),t=get(s,a.target);if(!canAttack(s,u,t))return '目标不在射程内，或本回合不能攻击';u.attacked=true;p.attacksUsed=(p.attacksUsed||0)+1;shoot(s,u,t);log(s,`${s.side?'敌方':'我方'}本回合攻击 ${p.attacksUsed}/${attackLimit}，剩余 ${attacksRemaining(s)} 次`,'状态');return null;}
    if(a.type==='end'){
      for(const u of s.units.filter(u=>u.side===s.side)){u.bonusAtk=0;u.bonusRange=0;u.bonusMove=0;}
      s.side=1-s.side;if(s.side===0)s.turn++;s.players[s.side].attacksUsed=0;s.players[s.side].basicLandsPlayed=0;
      const incoming=s.players[s.side];
      if(incoming.energy)log(s,`${s.side?'敌方':'我方'}回合开始，剩余 ${incoming.energy} 费清零，然后自动产费`,'规则');
      incoming.energy=0;
      for(const u of [...s.units,...s.structures].filter(u=>u.side===s.side)){
        u.sleep=false;u.moved=false;u.attacked=false;u.skillUsed=false;u.produced=false;u.launched=false;u.equipmentUsed=[];
        u.bonusMove=terrain(s,u).type==='road'&&u.troop!=='飞行'?2:0;
        if(u.poison){u.poison--;log(s,`${u.name} 中毒：掉1血，剩余 ${u.poison} 层`,'触发');hurt(s,u,1);if(u.hp<=0)continue;}
        if(terrain(s,u).type==='grass'&&terrain(s,u).owner===u.side)u.hp=Math.min(u.maxHp,u.hp+2);
      }
      produceAll(s);draw(s,s.side,3);return null;
    }
    return '未知行动';
  }
  function describe(s,a){
    if(a.type==='produceAll')return {name:'一键产费',card:null,target:'己方所有可产费设施',cost:0,text:'所有尚未产费的己方设施各产费一次；已产费设施不会重复产费。',source:s.side?'敌方':'我方'};
    if(a.type==='graveRecover')return {name:'墓地回收',card:a.card,target:'手牌',cost:1,text:'支付1费回到手牌；这张牌再次使用后除外。',source:s.side?'敌方':'我方'};
    if(a.type==='redraw')return {name:'开局重抽',card:null,target:'重新抽3张',cost:0,text:'原手牌全部洗回牌库，重新随机抽3张。每局一次，只能在首次行动前使用。',source:s.side?'敌方':'我方'};
    if(a.type==='equipment'){
      const u=get(s,a.id),c=cards[u?.equipment?.[a.slot]];
      return {name:`${u?.name||'单位'} · ${c?.name||'装备'}`,card:c?.id||null,target:`${u?.name||'单位'} ${coord(u)}`,cost:a.ability==='empower'?1:0,text:a.ability==='empower'?'本回合攻击 +2，回合结束清除。':a.mode==='range'?'本回合范围 +3。':'本回合攻击 +2。',source:`${s.side?'敌方':'我方'} ${u?.name||'单位'}`};
    }
    const source=get(s,a.id),c=cards[a.type==='extra'?a.card:a.type==='play'?s.players[s.side].hand[a.index]:source?.card];
    const t=typeof a.target==='string'?get(s,a.target):a.target|| (a.type==='move'?{x:a.x,z:a.z}:source);
    const target=t?.id?get(s,t.id):t;
    const extraMembers=a.type==='extra'?(a.sacrifices===undefined?formation(s,c,t):sacrifices(s,c,a.sacrifices)):null;
    const name=a.type==='skill'?`${source?.name||'单位'} · ${skillName(source)}`:a.type==='attack'?`${source?.name||'单位'} 攻击`:a.type==='move'?`${source?.name||'单位'} 移动 ${coord(source)}→`:a.type==='produce'?`${source?.name||'设施'} 产费`:a.type==='end'?'结束回合':c?.name||'行动';
    return {name,card:c?.id||null,target:a.targets?.length?a.targets.map(v=>coord(v)).join('、'):target?`${target.name||'地格'} ${coord(target)}`:'下一行动方',cost:a.type==='skill'?skillCost(source):a.type==='play'?playCost(c):0,text:a.type==='extra'?`${c?.text||''} 祭品：${extraMembers?.map(u=>`${u.name} ${coord(u)}`).join('、')||'尚未选齐'}。`:a.type==='skill'?`${skillName(source)}：${source?.skill==='sprint'?'重置已用移动':source?.skill==='recover'?'从墓地回收一张壁垒设置':source?.skill==='extraShot'?`额外弓箭攻击，造成 ${attackValue(source,s)} 点伤害并结算装备中毒，不占普通攻击额度`:'对合法目标造成 2 伤害'}，${source?.skill==='extraShot'?'可重复支付2费发动':'每回合一次'}。`:a.type==='produce'?`产生 ${source?.produce||0} 费，每回合一次。`:c?.text||'',source:source?`${source.side?'敌方':'我方'} ${source.name} ${coord(source)}`:s.side?'敌方':'我方'};
  }
  function act(s,a){
    if(s.pending)return {ok:false,error:'请先确认待结算效果'};
    if(!a||typeof a!=='object')return {ok:false,error:'无效行动'};
    const draft=copy(s),description=describe(s,a);draft._events=[];
    const error=apply(draft,a);if(error)return {ok:false,error};
    const events=draft._events;delete draft._events;
    draft.log.splice(s.log.length,0,{turn:s.turn,side:s.side,kind:'行动',text:`${s.side?'敌方':'我方'} ${description.name} → ${description.target}`});
    for(let side=0;side<2;side++)if(s.players[side].energy!==draft.players[side].energy){events.push({type:'resource',side,before:s.players[side].energy,after:draft.players[side].energy});log(draft,`${side?'敌方':'我方'}费用 ${s.players[side].energy}→${draft.players[side].energy}`);}
    for(const u of entities(s)){
      const v=entities(draft).find(v=>v.id===u.id);
      if(v&&v.hp>u.hp){events.push({type:'heal',id:u.id,x:v.x,z:v.z,before:u.hp,after:v.hp,amount:v.hp-u.hp});log(draft,`${u.name} ${coord(v)} 生命 ${u.hp}→${v.hp}`);}
      if(v&&JSON.stringify([u.equipment,u.bonusMove,u.moved,u.skillUsed,u.sleep])!==JSON.stringify([v.equipment,v.bonusMove,v.moved,v.skillUsed,v.sleep]))log(draft,`${v.name} ${coord(v)}：${v.sleep?'待命':'就绪'}，移动${v.moved?'已用':'可用'}，特技${v.skillUsed?'已用':'可用'}${v.bonusMove?`，额外移动 ${v.bonusMove}`:''}${v.equipment?.length?`，装备 ${v.equipment.map(id=>cards[id].name).join('、')}`:''}`,'状态');
      if(!v||v.hp===0&&u.hp>0)events.push({type:'remove',id:u.id,x:u.x,z:u.z});
    }
    for(const u of entities(draft))if(!entities(s).some(v=>v.id===u.id)){events.push({type:'summon',id:u.id,x:u.x,z:u.z});log(draft,`${u.name} 进入 ${coord(u)}，生命 ${u.hp}，${u.sleep?'下次己方回合就绪':'当回合即可行动'}`);}
    if(a.type==='play'||a.type==='extra')log(draft,`${description.name} 离开${a.type==='extra'?'额外卡组':'手牌'}${a.type==='play'?s.players[s.side].handExile?.[a.index]?'，除外':'，进入已用牌堆':''}`,'牌区');
    Object.assign(s,draft);return {ok:true,events,description};
  }
  function prepare(s,a){
    if(s.pending)return {ok:false,error:'已有待确认效果'};
    const probe=copy(s),result=act(probe,a);if(!result.ok)return result;
    let description=describe(s,a);
    if(a.type==='end'&&s.units.some(u=>u.side===1-s.side&&u.poison))description={...description,name:'回合开始 · 中毒结算',card:'silica_poison',text:s.units.filter(u=>u.side===1-s.side&&u.poison).map(u=>`${u.name} ${coord(u)}：掉1血，消耗1层中毒`).join('；'),target:1-s.side?'敌方回合':'我方回合'};
    const path=a.type==='move'?result.events.find(e=>e.type==='move'):null;
    const trap=path&&path.path.map(t=>s.structures.find(u=>u.card==='trap'&&u.side!==get(s,a.id)?.side&&u.x===t.x&&u.z===t.z)).find(Boolean);
    if(trap&&get(s,a.id)?.troop!=='飞行')description={...description,card:'trap',name:'绊索触发',source:`${trap.side?'敌方':'我方'}绊索 ${coord(trap)}`,text:cards.trap.text,target:`${get(s,a.id).name} 将进入 ${coord(trap)}`};
    s.effectSequence=(s.effectSequence||0)+1;
    s.pending={token:s.effectSequence,action:copy(a),description};
    return {ok:true,pending:copy(s.pending)};
  }
  function confirm(s,token){
    if(!s.pending||s.pending.token!==token)return {ok:false,error:'效果已结算或确认已失效'};
    const draft=copy(s),a=draft.pending.action;delete draft.pending;
    const result=act(draft,a);if(result.ok){delete s.pending;Object.assign(s,draft);}return result;
  }
  function needsConfirmation(s,a){
    if(!a)return false;
    if(s.side===1&&a.type==='redraw')return true;
    if(s.side===1&&a.type==='graveRecover')return true;
    if(a.type==='end'&&s.units.some(u=>u.side===1-s.side&&u.poison))return true;
    if(s.side===1&&a.type==='equipment')return true;
    if(s.side===1&&(a.type==='skill'||a.type==='extra'||a.type==='play'&&cards[s.players[1].hand[a.index]]?.type!=='单位'))return true;
    if(a.type==='move'){const u=get(s,a.id),p=paths(s,u).find(t=>t.x===a.x&&t.z===a.z);return u?.troop!=='飞行'&&!!p?.path.some(t=>s.structures.some(v=>v.card==='trap'&&v.side!==u.side&&v.x===t.x&&v.z===t.z));}
    return false;
  }
  function heuristicAI(s,side=1){
    if(s.side!==side||s.winner!==null||s.pending)return null;
    const foe=s.bases[1-side],p=s.players[side],friends=s.units.filter(u=>u.side===side),enemies=entities(s).filter(u=>u.side!==side);
    const targetScore=t=>(t.base?1000:0)+(t.atk||0)*3+(t.produce||0)*2-t.hp;
    const source=s.structures.find(u=>canProduce(s,u));if(source)return {type:'produceAll'};
    for(const id of p.extra){const ts=targets(s,cards[id]);if(ts.length)return {type:'extra',card:id,target:ts[0]};}
    const attacks=[];
    for(const u of [...friends,...s.structures.filter(u=>u.side===side)])for(const t of enemies.filter(t=>canAttack(s,u,t))){
      const trial=copy({...s,log:[]}),action={type:'attack',id:u.id,target:t.id},result=act(trial,action),hit=result.events?.find(e=>e.type==='damage');
      if(result.ok)attacks.push({action,score:targetScore(t)+(hit?.amount||0)*4+(hit?.after===0?40:0)});
    }
    attacks.sort((a,b)=>b.score-a.score);if(attacks.length)return attacks[0].action;
    for(const u of friends){const ts=skillTargets(s,u).sort((a,b)=>targetScore(get(s,b.id))-targetScore(get(s,a.id)));if(ts.length&&u.skill!=='sprint')return {type:'skill',id:u.id,target:ts[0].id};}
    // Only own hand and the public board influence evaluation.
    const plays=[];
    for(let i=0;i<p.hand.length;i++){
      const c=cards[p.hand[i]],ts=targets(s,c);if(!ts.length)continue;
      const score=t=>{const o=t.id?get(s,t.id):null;
        if(['bolt','volley'].includes(c.effect))return 80+targetScore(o)+(o.hp<=(c.effect==='bolt'?3:5)?20:0);
        if(c.effect==='heal'||c.effect==='repair')return 35+Math.min(3,o.maxHp-o.hp)*5;
        if(c.type==='单位')return 55-dist(t,foe)*2;
        if(c.type==='装备')return 30-dist(t,foe)*2;
        if(c.produce)return 20;
        return 10-dist(t,foe);
      };
      ts.sort((a,b)=>score(b)-score(a));plays.push({score:score(ts[0]),action:playAction(s,i,ts[0])});
    }
    plays.sort((a,b)=>b.score-a.score);if(plays.length)return plays[0].action;
    for(const u of friends){
      const moveScore=t=>{
        const projected={...s,units:s.units.map(v=>v.id===u.id?{...u,x:t.x,z:t.z,moved:true}:v)},moved=get(projected,u.id);
        const attack=enemies.filter(e=>canAttack(projected,moved,e)).reduce((best,e)=>Math.max(best,targetScore(e)),0);
        const danger=enemies.filter(e=>e.atk&&dist(e,t)<=range(projected,e)&&(range(projected,e)<=1||sight(projected,e,t))).reduce((n,e)=>n+e.atk,0);
        const trap=u.troop!=='飞行'&&t.path?.some(p=>s.structures.some(v=>v.card==='trap'&&v.side!==side&&v.x===p.x&&v.z===p.z));
        return attack*3-dist(t,foe)*6-danger*1.5-(trap?30:0);
      };
      const ts=paths(s,u).sort((a,b)=>moveScore(b)-moveScore(a));
      if(ts.length&&moveScore(ts[0])>moveScore(u))return {type:'move',id:u.id,x:ts[0].x,z:ts[0].z};
      if(u.skill==='sprint'&&skillTargets(s,u).length&&dist(u,foe)>1)return {type:'skill',id:u.id,target:u.id};
    }
    return {type:'end'};
  }
  const difficulties=[
    {id:'weak',name:'弱智',text:'简单行动，随意选目标，不进行搜索。'},
    {id:'normal',name:'普通',text:'按卡组策略规划连续行动，比较敌方反击，再决定进攻与防守。'},
    {id:'extreme',name:'逆天',text:'按卡组策略深入规划组合出牌、协同攻击和敌方反击。'},
    {id:'rl',name:'强化学习 v1',text:'10000局自对弈训练的价值网络，1步贪心选价值最高的行动；不偷看手牌。'},
    {id:'rl2',name:'强化学习 v2',text:'价值网络评估搜索叶子局面，配合多步 beam 搜索与敌方反击规划；不偷看手牌。'}
  ];
  // Observation is constructed before simulation: no future draws, seed or hidden deck order.
  function observation(s,side,level){
    return {...copy({...s,log:[],players:[]}),seed:0,players:s.players.map((p,i)=>({
      deckId:p.deckId,deck:[],hand:i===side||level==='extreme'?[...p.hand]:[],
      discard:[...p.discard],extra:[...p.extra],energy:p.energy,attacksUsed:p.attacksUsed||0,basicLandsPlayed:p.basicLandsPlayed||0,handExile:i===side||level==='extreme'?[...(p.handExile||[])]:[],banished:[...(p.banished||[])]
    }))};
  }
  const strategies={
    tony:{name:'弹射突击',advance:2.7,safety:.55,economy:1.1,melee:true},
    silica:{name:'掩护齐射',advance:1.1,safety:1.25,economy:1.05,bows:true},
    rush:{name:'骑锋突围',advance:2.8,safety:.5,economy:1,melee:true},
    bastion:{name:'枪弓协防',advance:1.4,safety:1,economy:1.15,bows:true},
    snare:{name:'陷阱封路',advance:1.3,safety:1.1,economy:1,bows:true},
    sky:{name:'飞翼袭营',advance:2.4,safety:.65,economy:1}
  };
  const strategy=(s,side)=>strategies[s.players[side].deckId]||strategies.rush;
  function readyBoard(s,side){
    return {...s,side,players:s.players.map(p=>({...p,attacksUsed:0})),
      units:s.units.map(u=>({...u,sleep:false,attacked:false})),
      structures:s.structures.map(u=>({...u,sleep:false,attacked:false}))};
  }
  function damageValue(s,u,t){
    let armor=t.defense||0;
    if(t.troop==='枪兵'&&s.units.some(v=>v.side===t.side&&v.id!==t.id&&v.troop==='枪兵'&&dist(v,t)===1))armor++;
    return Math.min(t.hp,Math.max(1,attackValue(u,s)-armor));
  }
  function exposure(s,u){
    if(protection(s,u))return 0;
    const view=readyBoard(s,1-u.side);
    return entities(view).filter(v=>v.side!==u.side&&canAttack(view,v,u))
      .map(v=>damageValue(view,v,u)).sort((a,b)=>b-a).slice(0,3).reduce((n,v)=>n+v,0);
  }
  function nextEnemyBoard(s,side){
    const view=readyBoard(s,side);
    view.units=view.units.map(u=>u.side===side?{...u,moved:false,bonusAtk:0,bonusRange:0,bonusMove:0}:u);
    return view;
  }
  function reachableDamage(s,u){
    if(protection(s,u))return 0;
    const view=nextEnemyBoard(s,1-u.side);
    return entities(view).filter(v=>v.side!==u.side).map(v=>{
      let best=canAttack(view,v,u)?damageValue(view,v,u):0;
      for(const tile of paths(view,v)){
        const moved={...view,units:view.units.map(w=>w.id===v.id?{...w,x:tile.x,z:tile.z}:w)};
        const source=get(moved,v.id);
        if(canAttack(moved,source,u))best=Math.max(best,damageValue(moved,source,u));
      }
      return best;
    }).sort((a,b)=>b-a).slice(0,3).reduce((n,v)=>n+v,0);
  }
  function baseInvaders(s,side=s.side){
    const view=nextEnemyBoard(s,1-side),base=view.bases[side];
    return view.units.filter(u=>u.side!==side&&!(u.hp===1&&u.poison)&&
      (canAttack(view,u,base)||paths(view,u).some(t=>{
        const moved={...view,units:view.units.map(v=>v.id===u.id?{...v,x:t.x,z:t.z}:v)};
        return canAttack(moved,get(moved,u.id),base);
      })));
  }
  function usefulGale(s,action){
    const trial=simulate(s,action);if(!trial)return false;
    const invaders=baseInvaders(s);
    // Moving an irrelevant rear unit is not a reason to spend the escape spell.
    const possible=s.units.filter(u=>u.side!==s.side);
    const pressure=u=>attackValue(u,s)/Math.max(1,dist(u,s.bases[s.side])-range(s,u));
    const peak=Math.max(0,...possible.map(pressure));
    const enemies=invaders.length?invaders:possible.filter(u=>pressure(u)>=peak*.75);
    const before=reachableDamage(s,s.bases[s.side]),after=reachableDamage(trial,trial.bases[s.side]);
    if(after<before)return true;
    return enemies.some(u=>{
      const moved=get(trial,u.id);
      if(!moved||dist(moved,s.bases[s.side])<=dist(u,s.bases[s.side]))return false;
      return s.units.some(v=>v.side===s.side&&reachableDamage(trial,get(trial,v.id))<reachableDamage(s,v));
    });
  }
  function silicaDefense(s){
    if(s.players[s.side].deckId!=='silica')return null;
    const invaders=baseInvaders(s);
    if(!invaders.length)return null;
    const p=s.players[s.side],base=s.bases[s.side];
    const winning=s.units.find(u=>u.side===s.side&&canAttack(s,u,s.bases[1-s.side])&&
      damageValue(s,u,s.bases[1-s.side])>=s.bases[1-s.side].hp);
    if(winning)return {type:'attack',id:winning.id,target:s.bases[1-s.side].id};
    const damage=invaders.map(u=>damageValue(nextEnemyBoard(s,u.side),u,base))
      .sort((a,b)=>b-a).slice(0,3).reduce((n,v)=>n+v,0);
    const gale=p.hand.findIndex(id=>cards[id]?.effect==='gale'&&playCost(cards[id])<=p.energy);
    // Reserve the escape spell when the base cannot survive the next volley.
    if(gale>=0&&damage>=base.hp){
      const target=targets(s,cards[p.hand[gale]])[0];
      if(target){
        const action=strategicPlay(s,gale,target),trial=simulate(s,action);
        if(trial&&reachableDamage(trial,trial.bases[s.side])<damage)return action;
      }
    }
    // A blockade buys another full volley when arrows cannot remove the attacker.
    const shooters=s.units.filter(u=>u.side===s.side);
    const killable=invaders.every(t=>{
      const normal=shooters.filter(u=>canAttack(s,u,t)).map(u=>damageValue(s,u,t))
        .sort((a,b)=>b-a).slice(0,attacksRemaining(s)).reduce((n,v)=>n+v,0);
      const extra=Math.max(0,...shooters.filter(u=>u.skill==='extraShot'&&
        skillTargets(s,u).some(v=>v.id===t.id)).map(u=>damageValue(s,u,t)*Math.floor(p.energy/2)));
      return normal+extra+(t.poison?1:0)>=t.hp;
    });
    if(!killable){
      const before=reachableDamage(s,base),walls=[];
      for(let index=0;index<p.hand.length;index++){
        const c=cards[p.hand[index]];if(c?.effect!=='barriers')continue;
        for(const target of wallTargets(s,c)){
          const action={...strategicPlay(s,index,target),targets:Array(c.placements).fill(target)};
          const trial=simulate(s,action);if(!trial)continue;
          const after=reachableDamage(trial,trial.bases[s.side]);
          if(after<before)walls.push({action,rank:(before-after)*10-playCost(c)});
        }
      }
      walls.sort((a,b)=>b.rank-a.rank);
      if(walls.length)return walls[0].action;
    }
    const shots=[];
    for(const u of s.units.filter(u=>u.side===s.side)){
      for(const t of invaders){
        if(canAttack(s,u,t))shots.push({action:{type:'attack',id:u.id,target:t.id},rank:attackRank(s,u,t)});
        if(u.skill==='extraShot'&&skillTargets(s,u).some(v=>v.id===t.id))
          shots.push({action:{type:'skill',id:u.id,target:t.id},rank:attackRank(s,u,t)-1});
      }
    }
    shots.sort((a,b)=>b.rank-a.rank);
    return shots[0]?.action||null;
  }
  function evaluate(s,side){
    if(s.winner!==null)return s.winner===side?1000000:-1000000;
    let value=0;
    for(const u of entities(s)){
      const sign=u.side===side?1:-1,foe=s.bases[1-u.side];
      if(u.base){value+=sign*u.hp*18;continue;}
      const plan=strategy(s,u.side),friends=s.units.filter(v=>v.side===u.side),enemies=s.units.filter(v=>v.side!==u.side);
      // A wall's value comes from covering a firing line, not from stacking HP.
      let v=0;
      if(u.produce)v=10+Math.min(8,u.hp)*1.3+plan.economy*14/(1+s.structures.filter(v=>v.side===u.side&&v.produce).length*.3);
      else if(u.barrier||u.card==='wall'){
        const covered=friends.filter(v=>v.troop==='弓兵'&&dist(v,u)<=2).length;
        const intercept=enemies.filter(v=>dist(v,u)<=2).length;
        v=1+Math.min(u.hp,12)*.25+Math.min(covered,2)*3+Math.min(intercept,2)*3;
        const home=s.bases[u.side],gap=dist(u,home);
        v+=gap===1?18:gap===2?7:0;
        if(plan.melee)v-=friends.filter(v=>dist(v,u)<=1).length*3;
      }else if(u.outpost){
        const covered=friends.find(v=>v.x===u.x&&v.z===u.z);
        const view=covered?readyBoard(s,u.side):null;
        const active=covered&&entities(s).some(t=>t.side!==u.side&&(t.base||s.units.includes(t))&&canAttack(view,get(view,covered.id),t));
        v=covered?(active?8+Math.min(u.hp,6)*1.2+attackValue(covered,s)*2:2+Math.min(u.hp,6)*.4):1;
      }else if(u.launch){
        v=2+friends.filter(v=>v.troop==='步兵'&&dist(v,u)<=1).length*2;
        if(s.players[u.side].hand.some(id=>cards[id]?.troop==='步兵')&&!friends.some(v=>v.x===u.x&&v.z===u.z))v+=8;
        v+=Math.max(0,6-dist(u,foe))*.8;
      }else v=Math.min(u.hp,8)*.8+(u.atk||0)*3;
      if(s.units.includes(u)){
        const permanent={...u,bonusAtk:0,bonusRange:0};
        const atk=attackValue(permanent,s),r=range(s,permanent);
        const gap=Math.max(0,dist(u,foe)-r)+(sight(s,permanent,foe,r)?0:dist(u,foe)*.6);
        v=u.hp*2+atk*4+Math.min(r,5)*1.2+8-gap*plan.advance*1.5;
        const projected=readyBoard(s,u.side),ready=get(projected,u.id);
        let best=0;
        for(const t of entities(s).filter(t=>t.side!==u.side)){
          if(canAttack(projected,ready,t))best=Math.max(best,damageValue(projected,ready,t)*(t.base?7:2)+(t.hp<=attackValue(ready,s)&&!t.base?8:0));
        }
        v+=best;
        const danger=plan.bows?reachableDamage(s,u):exposure(s,u);
        v-=Math.min(u.hp,danger)*plan.safety+(danger>=u.hp?8*plan.safety:0);
        if(u.poison)v-=Math.min(u.hp,u.poison)*1.8;
        if(protection(s,u))v+=best>6?5:1;
        if(plan.bows&&u.troop==='弓兵'){
          const closest=Math.min(8,...enemies.map(t=>dist(u,t)));
          if(closest===1)v-=7;
          if(u.alliedAttack)v+=adjacentBows(s,u)*3;
          if((u.equipment||[]).some(id=>cards[id].poison))v+=best>0?5:1;
        }
        if(u.sleep)v-=3;
      }
      value+=sign*v;
    }
    value+=(s.players[side].energy-s.players[1-side].energy)*1.2;
    for(const base of s.bases){
      const incoming=reachableDamage(s,base);
      const danger=incoming*(incoming>=base.hp?45:incoming*2>=base.hp?20:8);
      value+=(base.side===side?-1:1)*danger;
    }
    for(let i=0;i<s.terrain.length;i++){
      const t=s.terrain[i];if(t.owner===null)continue;
      const u=at(s,i%6,Math.floor(i/6));
      value+=(t.owner===side?1:-1)*(.6+(u?.side===t.owner?1:0));
    }
    return value;
  }
  function moveRank(s,u,t){
    const foe=s.bases[1-u.side],plan=strategy(s,u.side);
    const projected={...s,units:s.units.map(v=>v.id===u.id?{...u,x:t.x,z:t.z,moved:true}:v)},moved=get(projected,u.id);
    const hits=entities(s).filter(e=>canAttack(projected,moved,e));
    const best=Math.max(0,...hits.map(e=>damageValue(projected,moved,e)*(e.base?12:4)+(e.hp<=attackValue(moved,projected)?25:0)));
    const trap=u.troop!=='飞行'&&t.path?.some(p=>s.structures.some(v=>v.card==='trap'&&v.side!==u.side&&v.x===p.x&&v.z===p.z));
    return 30+(dist(u,foe)-dist(t,foe))*plan.advance*4+best-exposure(projected,moved)*plan.safety*3-(trap?35:0)+(protection(projected,moved)?12:0);
  }
  function placementRank(s,c,t){
    const side=s.side,foe=s.bases[1-side],u=t.id?get(s,t.id):null,plan=strategy(s,side);
    if(c.produce)return 100-dist(t,s.bases[side])*3-s.units.filter(v=>v.side!==side&&dist(v,t)<=2).length*30;
    if(c.launch)return 75-dist(t,foe)*4+s.units.filter(v=>v.side===side&&v.troop==='步兵'&&dist(v,t)<=1).length*8;
    if(c.outpost)return u?.troop==='弓兵'?90+attackValue(u,s)*4+exposure(s,u)*3:10-dist(t,foe);
    if(c.type==='单位'){
      let rank=65-dist(t,foe)*plan.advance*2;
      if(c.troop==='步兵'&&s.structures.some(v=>v.side===side&&v.launch&&v.x===t.x&&v.z===t.z))rank+=45;
      if(c.troop==='弓兵'){
        rank+=adjacentBows(s,{...t,side})*(c.allianceSummon?10:3);
        if(s.structures.some(v=>v.side===side&&v.outpost&&v.x===t.x&&v.z===t.z))rank+=20;
        rank-=s.units.filter(v=>v.side!==side&&dist(v,t)<=1).length*30;
      }
      return rank;
    }
    if(c.type==='装备'){
      if(!u)return 0;
      const upgraded={...u,equipment:[...(u.equipment||[]),c.id]};
      if(c.stat==='hp'){upgraded.hp+=c.value;upgraded.maxHp+=c.value;}
      else if(c.stat)upgraded[c.stat]=(upgraded[c.stat]||0)+c.value;
      upgraded.defense=(upgraded.defense||0)+(c.defense||0);
      const projected={...s,units:s.units.map(v=>v.id===u.id?upgraded:v)};
      // Staff utility includes either stance, including targets opened by its range.
      const variants=c.equipmentAbility==='stance'?
        [upgraded,{...upgraded,bonusAtk:(upgraded.bonusAtk||0)+2},
          {...upgraded,bonusRange:(upgraded.bonusRange||0)+3}]:[upgraded];
      const opportunity=(state,source)=>{
        const positions=[source,...paths(state,source).map(v=>({...source,x:v.x,z:v.z}))];
        const result=new Map();
        for(const moved of positions){
          const view={...state,units:state.units.map(v=>v.id===source.id?moved:v)};
          for(const enemy of entities(state))if(canAttack(view,moved,enemy))
            result.set(enemy.id,Math.max(result.get(enemy.id)||0,damageValue(view,moved,enemy)));
        }
        return result;
      };
      const before=opportunity(s,u),after=new Map();
      for(const variant of variants)for(const [id,n]of opportunity(projected,variant))
        after.set(id,Math.max(after.get(id)||0,n));
      let gain=0,newKill=0,hasTarget=false;
      for(const [id,n]of after){
        const enemy=get(s,id),old=before.get(id)||0;hasTarget=true;
        gain=Math.max(gain,(n-old)*(enemy.base?10:6));
        if(n>=enemy.hp&&old<enemy.hp)newKill=Math.max(newKill,enemy.base?160:55);
      }
      const threats=exposure(s,u),survival=c.stat==='hp'?
        Math.min(c.value,threats+(u.poison?1:0))*4+(c.defense?threats*2:0)+
        (threats+(u.poison?1:0)>=u.hp&&threats+(u.poison?1:0)<upgraded.hp?45:0):0;
      const duplicates=(u.equipment||[]).filter(id=>id===c.id).length;
      const concentration=(u.equipment?.length||0)*10+duplicates*8;
      const poisonDeath=u.poison&&u.hp<=1&&c.stat!=='hp';
      return 45+(hasTarget?20:0)+gain+newKill+survival-concentration-
        (u.attacked?35:0)-(u.sleep?15:0)-dist(u,foe)-
        (threats+(u.poison?1:0)>=upgraded.hp?40+(u.equipment?.length||0)*8:0)-
        (poisonDeath?180:0)-(c.equipmentAbility==='stance'&&duplicates?25:0);
    }
    if(['bolt','volley','damage'].includes(c.effect))return 110+(u.hp<=(c.value|| (c.effect==='bolt'?3:5))?40:0);
    if(['heal','repair'].includes(c.effect))return 55+Math.min(c.value||4,u.maxHp-u.hp)*5;
    if(c.effect==='infantryBuff')return 110;
    if(c.effect==='barriers')return wallRank(s,c,t);
    return 20-dist(t,foe);
  }
  // Walls already at the height cap (and undamaged) are never a useful target —
  // reinforcing them is a no-op. Filtering here keeps both strategicPlay and the
  // rl/v1/v2 candidate enumerator from dumping a whole barriers card onto a full wall.
  const wallIsFull=(s,t)=>{const w=t.id?get(s,t.id):null;return !!(w&&w.barrier&&w.maxHp>=barrierMaxHp&&w.hp>=w.maxHp);};
  function wallTargets(s,c){
    const base=s.bases[s.side],enemies=s.units.filter(u=>u.side!==s.side);
    const options=targets(s,c).filter(t=>!wallIsFull(s,t));
    const pool=options.length?options:targets(s,c);
    const protective=pool.filter(t=>dist(t,base)<=2||enemies.some(u=>
      u.troop!=='飞行'&&dist(u,t)<=1&&dist(u,t)+dist(t,base)===dist(u,base)));
    return protective.length?protective:options;
  }
  function wallRank(s,c,t){
    const base=s.bases[s.side],gap=dist(t,base),existing=t.id?get(s,t.id):null;
    const enemies=s.units.filter(u=>u.side!==s.side);
    const intercept=enemies.reduce((n,u)=>n+(dist(u,t)+dist(t,base)===dist(u,base)&&
      dist(t,base)<dist(u,base)?attackValue(u,s)*5:0),0);
    const forward=t.x===base.x?12:0;
    return 25+(gap===1?70:gap===2?35:0)+forward+intercept-
      (existing?Math.min(existing.hp,25)*2+10:0);
  }
  function strategicPlay(s,index,target){
    const c=cards[s.players[s.side].hand[index]],action=playAction(s,index,target);
    if(c.launch){
      const options=targets(s,c).filter(t=>t.x!==target.x||t.z!==target.z)
        .sort((a,b)=>placementRank(s,c,b)-placementRank(s,c,a));
      action.targets=[target,...options].slice(0,c.placements);
    }
    if(c.effect==='barriers'){
      const options=wallTargets(s,c).map(t=>({t,rank:wallRank(s,c,t)}))
        .sort((a,b)=>b.rank-a.rank);
      // Compare a spread, a reinforced anchor, and a mixed allocation.
      const rest=options.filter(v=>v.t.x!==target.x||v.t.z!==target.z);
      action.targets=[target,...Array.from({length:c.placements-1},(_,i)=>rest[i%rest.length]?.t||target)];
    }
    return action;
  }
  function preAttack(s){
    const p=s.players[s.side];
    const ready=s.units.filter(u=>u.side===s.side&&!u.sleep&&
      (!u.attacked&&attacksRemaining(s)>0||u.skill==='extraShot'&&p.energy>=2));
    const reserve=u=>u.skill==='extraShot'&&(u.attacked||!attacksRemaining(s))?2:0;
    const plays=[];
    for(let index=0;index<p.hand.length;index++){
      const c=cards[p.hand[index]];
      if(c?.type!=='装备')continue;
      for(const target of targets(s,c)){
        const u=ready.find(v=>v.id===target.id);
        if(c.poison&&u){
          const view=readyBoard(s,s.side);
          if((u.equipment||[]).some(id=>cards[id].poison)||
            !view.units.some(t=>canAttack(view,get(view,u.id),t)))continue;
        }
        if(u&&p.energy-playCost(c)>=reserve(u)){
          const rank=placementRank(s,c,target);
          if(rank>0)plays.push({action:strategicPlay(s,index,target),rank});
        }
      }
    }
    plays.sort((a,b)=>b.rank-a.rank);
    if(plays.length)return plays[0].action;
    for(let index=0;index<p.hand.length;index++){
      const c=cards[p.hand[index]];
      if(!['infantryBuff','buff','wind','march'].includes(c?.effect))continue;
      const ts=targets(s,c).filter(t=>c.effect==='infantryBuff'?
        ready.some(u=>u.troop==='步兵'):ready.some(u=>u.id===t.id));
      if(ts.length)return strategicPlay(s,index,ts.sort((a,b)=>placementRank(s,c,b)-placementRank(s,c,a))[0]);
    }
    const buffs=[];
    for(const u of ready)for(const action of equipmentActions(s,u)){
      if(p.energy-(action.ability==='empower'?1:0)<reserve(u))continue;
      const trial=simulate(s,action);if(!trial)continue;
      const view=readyBoard(trial,u.side),source=get(view,u.id);
      const targets=entities(view).filter(t=>canAttack(view,source,t));
      const rank=Math.max(0,...targets.map(t=>damageValue(view,source,t)*(t.base?10:3)+(t.hp<=attackValue(source,view)?20:0)))-dist(u,s.bases[1-u.side]);
      buffs.push({action,rank});
    }
    buffs.sort((a,b)=>b.rank-a.rank);
    return buffs[0]?.action||null;
  }
  function silicaSetup(s){
    if(s.players[s.side].deckId!=='silica')return null;
    const p=s.players[s.side],bows=s.units.filter(u=>u.side===s.side&&u.troop==='弓兵');
    const post=p.hand.findIndex(id=>cards[id]?.outpost);
    if(post>=0){
      const choices=targets(s,cards[p.hand[post]]).filter(t=>{
        const u=bows.find(v=>v.id===t.id);
        return u&&!protection(s,u)&&exposure(s,u)>0;
      }).sort((a,b)=>placementRank(s,cards[p.hand[post]],b)-placementRank(s,cards[p.hand[post]],a));
      if(choices.length)return strategicPlay(s,post,choices[0]);
    }
    const ally=p.hand.findIndex(id=>cards[id]?.allianceSummon);
    if(ally>=0){
      const c=cards[p.hand[ally]],choices=targets(s,c).filter(t=>{
        const trial=simulate(s,strategicPlay(s,ally,t));
        const u=trial?.units.find(v=>v.side===s.side&&v.x===t.x&&v.z===t.z);
        return u&&exposure(trial,u)<u.hp;
      }).sort((a,b)=>placementRank(s,c,b)-placementRank(s,c,a));
      if(choices.length)return strategicPlay(s,ally,choices[0]);
    }
    return null;
  }
  function attackRank(s,u,t){
    const damage=damageValue(s,u,t),lethal=damage>=t.hp;
    let rank=100+damage*4+(t.base?60:0)+(lethal?40:0);
    if(s.units.includes(t)){
      rank+=20+attackValue(t,s)*2+(t.poison?8:0);
      // A one-HP poisoned enemy dies before it can act; use scarce shots elsewhere.
      if(t.hp===1&&t.poison)rank-=45;
    }
    if(t.barrier||t.card==='wall')rank+=25/(1+Math.ceil(t.hp/Math.max(1,damage)));
    return rank;
  }
  function breachAttack(s){
    const attackers=entities(s).filter(u=>u.side===s.side&&!u.sleep&&!u.attacked&&attacksRemaining(s)>0);
    const enemies=entities(s).filter(t=>t.side!==s.side);
    if(attackers.some(u=>enemies.some(t=>!(t.barrier||t.card==='wall')&&canAttack(s,u,t))))return null;
    // Prefer a route to a defender over spending the turn on an obstruction.
    if(attackers.some(u=>paths(s,u).some(t=>{
      const view={...s,units:s.units.map(v=>v.id===u.id?{...v,x:t.x,z:t.z}:v)};
      return enemies.some(e=>(e.base||s.units.includes(e)||e.outpost)&&canAttack(view,get(view,u.id),e));
    })))return null;
    const hits=[];
    for(const u of attackers)for(const t of enemies){
      if(!(t.barrier||t.card==='wall')||!canAttack(s,u,t))continue;
      const combined=attackers.filter(v=>canAttack(s,v,t)).map(v=>damageValue(s,v,t))
        .sort((a,b)=>b-a).slice(0,attacksRemaining(s)).reduce((n,v)=>n+v,0);
      hits.push({action:{type:'attack',id:u.id,target:t.id},
        rank:(combined>=t.hp?100:0)-t.hp/Math.max(1,combined)*10+damageValue(s,u,t)});
    }
    hits.sort((a,b)=>b.rank-a.rank);
    return hits[0]?.action||null;
  }
  function candidates(s){
    if(s.structures.some(u=>canProduce(s,u)))return [{type:'produceAll'}];
    const defense=silicaDefense(s);
    // Equipment is still prepared before defensive shots.
    if(defense?.type==='play')return [defense];
    const setup=preAttack(s);if(setup)return [setup];
    if(defense)return [defense];
    const cover=silicaSetup(s);if(cover)return [cover];
    const breach=breachAttack(s);if(breach)return [breach];
    const actions=[],side=s.side,p=s.players[side],foe=s.bases[1-side];
    const push=(action,rank)=>actions.push({action,rank});
    for(const a of graveActions(s))push(a,40);
    if(s.structures.some(u=>canProduce(s,u)))push({type:'produceAll'},80);
    for(const u of entities(s).filter(u=>u.side===side)){
      for(const a of equipmentActions(s,u))if(!u.attacked&&attacksRemaining(s))push(a,a.ability==='empower'?60:90);
      for(const t of entities(s).filter(t=>canAttack(s,u,t)))
        push({type:'attack',id:u.id,target:t.id},attackRank(s,u,t));
      for(const t of skillTargets(s,u)){
        const variants=u.skill==='recover'?[...new Set(p.discard.filter(id=>u.recoverIds.includes(id)))]:[null];
        for(const recoverCard of variants)push({type:'skill',id:u.id,target:t.id,...(recoverCard?{recoverCard}:{})},u.skill==='sprint'?25:85);
      }
      const moves=paths(s,u).filter(t=>{
        if(!strategy(s,side).bows||u.troop!=='弓兵')return true;
        const projected={...s,units:s.units.map(v=>v.id===u.id?{...u,x:t.x,z:t.z}:v)};
        const moved=get(projected,u.id);
        // Do not walk a surviving shooter into a next-turn melee execution.
        if(reachableDamage(projected,moved)<u.hp||reachableDamage(s,u)>=u.hp)return true;
        return canAttack(projected,moved,foe)&&damageValue(projected,moved,foe)>=foe.hp;
      }).map(t=>({t,rank:moveRank(s,u,t)})).sort((a,b)=>b.rank-a.rank);
      for(const {t,rank}of moves.slice(0,3))push({type:'move',id:u.id,x:t.x,z:t.z},rank);
    }
    const seen=new Set();
    for(let index=0;index<p.hand.length;index++){
      const c=cards[p.hand[index]],key=c?.id+':'+!!p.handExile?.[index];if(!c||seen.has(key))continue;seen.add(key);
      // Fire available arrows first, then push the survivors back to buy another volley.
      if(c.effect==='gale'&&s.units.some(u=>u.side===side&&u.troop==='弓兵'&&
        (entities(s).some(t=>s.units.includes(t)&&canAttack(s,u,t))||
          u.skill==='extraShot'&&skillTargets(s,u).some(t=>s.units.some(v=>v.id===t.id)))))continue;
      const options=(c.effect==='barriers'?wallTargets(s,c):targets(s,c)).map(t=>{
        return {t,rank:placementRank(s,c,t)};
      }).sort((a,b)=>b.rank-a.rank);
      for(const {t,rank}of options.slice(0,3)){
        if(c.launch&&options.length<2)continue;
        if(c.type==='装备'&&rank<=0)continue;
        const action=strategicPlay(s,index,t);
        if(c.effect==='gale'&&!usefulGale(s,action))continue;
        if(c.poison){
          const u=get(s,t.id),view=readyBoard(s,side),ready=get(view,t.id);
          if(!u||(u.equipment||[]).some(id=>cards[id].poison)||
            !s.units.some(v=>v.side!==side&&canAttack(view,ready,v)))continue;
        }
        if(c.effect==='infantrySwap'){
          for(const partner of swapPairs(s,get(s,t.id)))push({...action,swapTarget:partner.id},rank);
        }else push(action,rank);
        if(c.effect==='barriers'&&(s.units.some(u=>u.side!==side&&dist(u,s.bases[side])<=3)||
          !wallTargets(s,c).some(t=>!t.id&&dist(t,s.bases[side])===1))){
          push({...action,targets:Array(c.placements).fill(t)},rank-2);
          push({...action,targets:[t,t,...action.targets.slice(2)]},rank-1);
        }
      }
    }
    for(const card of p.extra){
      const c=cards[card],pool=sacrificeCandidates(s,c),groups=[];
      const visit=(i,ids,cost)=>{
        if(ids.length&&sacrifices(s,c,ids))groups.push([...ids]);
        if(c.sacrificeCost?cost>=c.sacrificeCost:ids.length>=Object.values(sacrificeRequirements(c)).reduce((a,b)=>a+b,0))return;
        for(let j=i;j<pool.length;j++)visit(j+1,[...ids,pool[j].id],cost+(pool[j].cost||0));
      };
      visit(0,[],0);
      groups.sort((a,b)=>{
        const loss=ids=>ids.reduce((n,id)=>{const u=get(s,id);return n+u.hp+attackValue(u,s)*2+(u.equipment?.length||0)*5-(u.sleep?3:0);},0);
        return loss(a)-loss(b);
      });
      for(const ids of groups.slice(0,3))for(const id of ids){
        const u=get(s,id),target={id,x:u.x,z:u.z};
        for(const option of entryOptions(c).length?entryOptions(c):[null])
          push({type:'extra',card,target,sacrifices:ids,...(option?{entryCard:option.id}:{})},65);
      }
    }
    actions.sort((a,b)=>b.rank-a.rank);
    // Always retain an end-turn branch; beam search can elect to conserve resources.
    // Keep each action family visible even when many units can already attack.
    const chosen=actions.slice(0,22),families=new Set(chosen.map(v=>v.action.type==='play'?'play'+v.action.index:v.action.type));
    for(const v of actions){const family=v.action.type==='play'?'play'+v.action.index:v.action.type;if(!families.has(family)){chosen.push(v);families.add(family);}}
    return [...chosen.map(v=>v.action),{type:'end'}];
  }
  function simulate(s,a){
    const trial=copy(s);trial.log=[];
    if(apply(trial,a))return null;
    trial.log=[];return trial;
  }
  function beam(s,side,depth,width,leaf=evaluate){
    let frontier=[{s,first:null,value:leaf(s,side)}],leaves=[];
    for(let d=0;d<depth;d++){
      const next=[];
      for(const node of frontier){
        if(node.s.side!==s.side||node.s.winner!==null){leaves.push(node);continue;}
        for(const a of candidates(node.s)){
          const trial=simulate(node.s,a);if(!trial)continue;
          next.push({s:trial,first:node.first||a,value:leaf(trial,side)-d*.02});
        }
      }
      next.sort((a,b)=>b.value-a.value);
      const seen=new Set();
      frontier=next.filter(node=>{
        const key=JSON.stringify([node.s.side,node.s.players,node.s.units,node.s.structures,node.s.bases,node.s.terrain]);
        if(seen.has(key))return false;seen.add(key);return true;
      }).slice(0,width);
      if(!frontier.length)break;
    }
    return [...leaves,...frontier].sort((a,b)=>b.value-a.value);
  }
  // --- Reinforcement-learning value network (the "强化学习" difficulty) ---
  // Mirrors scripts/formation_rl_model.cjs so the deployed network matches training.
  const RL_INPUT=8*36+20,RL_HIDDEN=24;
  // v2 leaf-eval blend: network (trained on game outcomes) is the primary signal,
  // a sliver of the handcrafted heuristic keeps material reality grounded.
  const RL_LEAF_NET=90,RL_LEAF_HEUR=.25;
  const rlClip=(x,lo=-1,hi=1)=>Math.max(lo,Math.min(hi,x));
  let rlModel=null;
  function rlLoad(){
    if(rlModel)return rlModel;
    const cp=typeof globalThis!=='undefined'&&globalThis.FormationRL?.checkpoint;
    if(cp&&cp.schema===1&&cp.input===RL_INPUT&&cp.hidden===RL_HIDDEN&&
      cp.w1.length===RL_INPUT*RL_HIDDEN&&cp.b1.length===RL_HIDDEN&&cp.w2.length===RL_HIDDEN&&
      [cp.b2,...cp.w1,...cp.b1,...cp.w2].every(Number.isFinite))rlModel=cp;
    return rlModel;
  }
  function rlFeatures(s,side){
    const x=Array(RL_INPUT).fill(0),global=8*36;
    const tile=u=>(side?5-u.z:u.z)*6+(side?5-u.x:u.x);
    for(const u of s.units){
      const offset=u.side===side?0:2;
      x[offset*36+tile(u)]=rlClip(u.hp/12,0,3);
      x[(offset+1)*36+tile(u)]=rlClip(attackValue(u,s)/10,0,3);
    }
    for(const u of s.structures){
      const own=u.side===side;
      x[(own?4:5)*36+tile(u)]=rlClip(u.hp/15,0,3);
      x[(own?6:7)*36+tile(u)]=u.outpost?1:u.barrier?.7:u.produce?.4:u.launch?.2:0;
    }
    for(let relative=0;relative<2;relative++){
      const who=relative?1-side:side,units=s.units.filter(u=>u.side===who),p=s.players[who];
      const k=global+relative*9;
      x[k]=s.bases[who].hp/20;
      x[k+1]=rlClip(units.length/8,0,3);
      x[k+2]=rlClip(units.reduce((n,u)=>n+u.hp,0)/50,0,3);
      x[k+3]=rlClip(units.reduce((n,u)=>n+attackValue(u,s),0)/25,0,3);
      x[k+4]=rlClip(units.reduce((n,u)=>n+(u.defense||0),0)/8,0,3);
      x[k+5]=rlClip(units.reduce((n,u)=>n+Math.min(u.poison||0,u.hp),0)/20,0,3);
      x[k+6]=rlClip(s.structures.filter(u=>u.side===who&&u.produce).length/5,0,2);
      x[k+7]=rlClip((p.energy||0)/5,0,3);
      x[k+8]=(p.attacksUsed||0)/3;
    }
    x[global+18]=s.side===side?1:-1;
    x[global+19]=Math.min(s.turn,40)/40;
    return x;
  }
  function rlForward(m,x){
    const h=Array(RL_HIDDEN);
    for(let j=0;j<RL_HIDDEN;j++){
      let sum=m.b1[j],start=j*RL_INPUT;
      for(let i=0;i<RL_INPUT;i++)sum+=m.w1[start+i]*x[i];
      h[j]=Math.tanh(sum);
    }
    let sum=m.b2;for(let j=0;j<RL_HIDDEN;j++)sum+=m.w2[j]*h[j];
    return Math.tanh(sum);
  }
  function rlPotential(s,side){
    if(s.winner!==null)return s.winner===side?1:-1;
    let own=0,enemy=0;
    for(const u of s.units){
      const base=s.bases[1-u.side],pressure=attackValue(u,s)/Math.max(1,dist(u,base)-(u.range||1));
      const v=u.hp*.007+attackValue(u,s)*.008+pressure*.025;
      if(u.side===side)own+=v;else enemy+=v;
    }
    return rlClip((s.bases[side].hp-s.bases[1-side].hp)/25+(own-enemy)*.3);
  }
  function rlChoose(s,side){
    // One-step value-network greedy: enumerate every legal action, simulate it,
    // and pick the highest (potential + 0.7 * network value). Matches --evaluate.
    const view=observation(s,side,'normal');
    const choices=candidates(view);
    if(!choices.length)return {type:'end'};
    const m=rlLoad();
    let best=null,bestScore=-Infinity;
    for(const action of choices){
      const trial=simulate(view,action);if(!trial)continue;
      if(trial.winner===side)return action;
      const value=m?rlForward(m,rlFeatures(trial,side)):0;
      const score=rlPotential(trial,side)+(m?.7:0)*value;
      if(score>bestScore){bestScore=score;best=action;}
    }
    return best||{type:'end'};
  }
  // --- v2: multi-step beam search whose LEAF evaluation is the RL value network ---
  // The search supplies planning (our move -> enemy best reply -> follow-up); the
  // network judges the resulting position, fixing v1's one-step-greedy blindness.
  function rlLeafValue(s,side){
    if(s.winner!==null)return s.winner===side?1000000:-1000000;
    const m=rlLoad();
    if(!m)return evaluate(s,side);
    return rlForward(m,rlFeatures(s,side))*RL_LEAF_NET+evaluate(s,side)*RL_LEAF_HEUR;
  }
  function rl2Choose(s,side){
    const view=observation(s,side,'normal');
    const leaves=beam(view,side,4,5,rlLeafValue);
    const finalists=leaves.slice(0,4);
    for(const node of finalists){
      let response=node.s;
      if(response.side===side&&response.winner===null)response=simulate(response,{type:'end'});
      const replies=response.winner===null?beam(response,1-side,2,3,rlLeafValue):[];
      node.value=replies.length?-replies[0].value:rlLeafValue(response,side);
    }
    leaves.splice(finalists.length);leaves.sort((a,b)=>b.value-a.value);
    return leaves[0]?.first||heuristicAI(view,side);
  }
  function ai(s,side=1,level=s.aiDifficulty||'normal'){
    if(s.side!==side||s.winner!==null||s.pending)return null;
    if(canRedraw(s,side)&&!hasResource(s,side))return {type:'redraw'};
    if(!difficulties.some(d=>d.id===level))level='normal';
    if(s.structures.some(u=>canProduce(s,u)))return {type:'produceAll'};
    if(level==='rl')return rlChoose(s,side);
    if(level==='rl2')return rl2Choose(s,side);
    const defense=silicaDefense(s);
    if(defense?.type==='play')return defense;
    const setup=preAttack(s);if(setup)return setup;
    if(defense)return defense;
    const cover=silicaSetup(s);if(cover)return cover;
    const breach=breachAttack(s);if(breach)return breach;
    const filter=s.players[side].hand.findIndex(id=>cards[id]?.effect==='filter');
    if(filter>=0&&targets(s,cards[s.players[side].hand[filter]]).length&&!s.structures.some(u=>canProduce(s,u))){
      const p=s.players[side],useful=p.hand.some((id,i)=>i!==filter&&cards[id].effect!=='filter'&&targets(s,cards[id]).length)||
        entities(s).some(u=>u.side===side&&(entities(s).some(t=>canAttack(s,u,t))||paths(s,u).some(t=>moveRank(s,u,t)>45)));
      if(!useful){
        const action=playAction(s,filter,s.bases[side]);
        return action;
      }
    }
    const view=observation(s,side,level);
    if(level==='weak'){
      const source=view.structures.find(u=>canProduce(view,u));
      if(source)return {type:'produceAll'};
      const choices=candidates(view).filter(a=>a.type!=='end');
      // Stable pseudo-random selection, independent of hidden state and deck shuffle seed.
      const n=view.turn*31+view.nextId*17+view.units.reduce((n,u)=>n+u.hp+u.x+u.z,0)+view.players[side].hand.length*7;
      return choices.length?choices[n%choices.length]:{type:'end'};
    }
    const source=view.structures.find(u=>canProduce(view,u));
    if(source)return {type:'produceAll'};
    const leaves=beam(view,side,level==='extreme'?5:4,level==='extreme'?7:5);
    if(level!=='weak'){
      const finalists=leaves.slice(0,level==='extreme'?6:4);
      for(const node of finalists){
        let response=node.s;
        if(response.side===side&&response.winner===null)response=simulate(response,{type:'end'});
        const replies=response.winner===null?beam(response,1-side,level==='extreme'?3:2,3):[];
        node.value=replies.length?-replies[0].value:evaluate(response,side);
      }
      leaves.splice(finalists.length);leaves.sort((a,b)=>b.value-a.value);
    }
    return leaves[0]?.first||heuristicAI(view,side);
  }
  return {board,attackLimit,barrierMaxHp,attacksRemaining,aiRevision,cards,decks,deck,copy,create,act,prepare,confirm,needsConfirmation,describe,targets,paths,attackRange,canAttack,canProduce,skillTargets,skillCost,entities,get,range,attackValue,playCost,protection,adjacentBows,entryOptions,equipmentActions,filterOptions,canRedraw,hasResource,graveActions,ai,strategies,difficulties,formation,sacrificeRequirements,sacrificeCandidates,sacrifices,dist,trapCapacity,trapBatch,playAction,training:{candidates,simulate,observation}};
})();
if(typeof module!=='undefined')module.exports=FormationRules;
