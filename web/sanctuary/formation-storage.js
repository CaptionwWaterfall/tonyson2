/* Optional browser persistence. Failure never prevents an in-memory duel. */
const FormationStorage=(()=>{
  let available=true;
  function get(key,fallback=null){try{return localStorage.getItem(key)??fallback;}catch(e){available=false;return fallback;}}
  function set(key,value){try{localStorage.setItem(key,String(value));return true;}catch(e){available=false;return false;}}
  function restoreData(text){
    const s=JSON.parse(text),R=FormationRules,side=v=>v===0||v===1,integer=v=>Number.isInteger(v)&&v>=0;
    const fail=()=>{throw Error('存档数据不完整，请开始新对局');};
    if(!s||![2,3].includes(s.version)||!integer(s.turn)||s.turn<1||!side(s.side)||![null,0,1].includes(s.winner))fail();
    const legacy=s.version===2,shrinking=s.version===3&&s.terrain?.length===48,height=shrinking?8:R.board.height;
    if(!Array.isArray(s.players)||s.players.length!==2||!Array.isArray(s.bases)||s.bases.length!==2||!Array.isArray(s.units)||!Array.isArray(s.structures)||!Array.isArray(s.terrain)||s.terrain.length!==R.board.width*height||!Array.isArray(s.log))fail();
    for(const p of s.players){
      if(!R.deck(p.deckId)||!integer(p.energy))fail();
      if(p.openingRedraw!==undefined&&typeof p.openingRedraw!=='boolean')fail();
      if(p.openingRedraw===undefined)p.openingRedraw=false;
      if(!legacy&&(!integer(p.attacksUsed)||p.attacksUsed>R.attackLimit))fail();
      if(p.basicLandsPlayed!==undefined&&(!integer(p.basicLandsPlayed)||p.basicLandsPlayed>1))fail();
      for(const key of ['hand','deck','discard','extra'])if(!Array.isArray(p[key])||p[key].some(id=>!R.cards[id]))fail();
      if(p.banished!==undefined&&(!Array.isArray(p.banished)||p.banished.some(id=>!R.cards[id])))fail();
      for(const zone of ['hand','deck'])if(p[zone+'Exile']!==undefined&&(!Array.isArray(p[zone+'Exile'])||p[zone+'Exile'].length>p[zone].length||p[zone+'Exile'].some(v=>typeof v!=='boolean')))fail();
      if(p.extra.some(id=>R.cards[id].type!=='额外'))fail();
    }
    const ids=new Set(),positions=new Map();
    for(const u of [...s.units,...s.structures,...s.bases]){
      if(!u||typeof u.id!=='string'||ids.has(u.id)||!side(u.side)||!integer(u.x)||u.x>=R.board.width||!integer(u.z)||u.z>=height||!integer(u.hp)||!integer(u.maxHp)||u.maxHp<1||u.hp>u.maxHp)fail();
      const position=`${u.x},${u.z}`,occupants=positions.get(position)||[];
      if(occupants.length){
        const both=[...occupants,u],block=both.find(v=>s.structures.includes(v)),unit=both.find(v=>s.units.includes(v));
        if(both.length!==2||!block||!unit||!(block.launch||block.card==='trap'||block.outpost&&block.side===unit.side))fail();
      }
      positions.set(position,[...occupants,u]);ids.add(u.id);
      if(!u.base&&!R.cards[u.card])fail();
      if(s.units.includes(u)&&(!Array.isArray(u.equipment)||u.equipment.some(id=>R.cards[id]?.type!=='装备')))fail();
    }
    if(s.bases.some((b,i)=>!b.base||b.side!==i))fail();
    if(s.terrain.some(t=>!t||!['plain','grass','road','ridge','mud'].includes(t.type)))fail();
    if(s.log.some(l=>!l||typeof l.text!=='string'||!integer(l.turn)||!side(l.side)))fail();
    if(!integer(s.seed)||!integer(s.nextId)||s.nextId<1)fail();
    if(legacy){
      for(let side=0;side<2;side++){
        const lastEnd=s.log.findLastIndex(l=>l.side===1-side&&l.kind==='行动'&&l.text.includes('结束回合'));
        const actions=s.log.slice(lastEnd+1).filter(l=>l.side===side&&l.kind==='行动'&&l.text.includes(' 攻击 →')).length;
        const flags=[...s.units,...s.structures].filter(u=>u.side===side&&u.attacked).length;
        s.players[side].attacksUsed=Math.min(R.attackLimit,Math.max(actions,flags));
      }
      s.version=3;
      s.log.push({turn:s.turn,side:s.side,kind:'规则',text:'旧存档已恢复到6×6棋盘；每方每回合最多普通攻击3次。'});
    }
    if((s.rulesRevision||0)<2){
      for(const u of s.structures)if(u.card==='well'||u.card==='camp'){
        const c=R.cards[u.card],missing=u.maxHp-u.hp;
        u.maxHp=c.hp;u.hp=u.hp>0?Math.max(1,c.hp-missing):0;u.produce=c.produce;u.name=c.name;
        u.basicLand=!!c.basicLand;
      }
      s.rulesRevision=2;
      s.log.push({turn:s.turn,side:s.side,kind:'规则',text:'卡组规则更新：供能井6生命、每回合产1费。'});
      if(s.pending?.description){
        const c=R.cards[s.pending.description.card];
        if(c){
          s.pending.description.text=c.text;
          if(s.pending.action?.type==='play')s.pending.description.cost=c.cost||0;
        }
      }
    }
    if((s.rulesRevision||0)<3){
      s.rulesRevision=3;
      s.log.push({turn:s.turn,side:s.side,kind:'规则',text:'费用保留到自己的下一回合开始，再清零并自动产费；新地可一键产费。装备数量不限。载入不重复产费，当前费用与产费状态保留。'});
    }
    if((s.rulesRevision||0)<4){
      const oldText={
        shortbow:'0 费。射程 2，直线射击，穿过己方单位。',
        crossbow:'1 费。射程 2，直线射击，穿过己方单位。',
        bow:'召唤 2 费。射程 3，沿直线射击，不被己方单位阻挡。特技：1 费精准射击，射程内敌军受 2 伤害，每回合一次。',
        basebolt:'1 费。己方基地 3 格内一名敌方单位或设施受 3 伤害；无需直线视野。'
      };
      for(const c of [...s.units,...s.structures,...(s.cardDefinitions||[]),...(s.pending?.description?[s.pending.description]:[])]){
        const id=c.card||c.id;
        if(oldText[id]&&c.text===oldText[id])c.text=R.cards[id].text;
      }
      s.rulesRevision=4;
      s.log.push({turn:s.turn,side:s.side,kind:'规则',text:'攻击范围按横纵格数之和计算，范围2可打斜对角。射线按格子中心连线检查；擦单侧格角可通过，两侧均阻挡则不能穿角。'});
    }
    if((s.rulesRevision||0)<5){
      const oldRecovery=s.pending?.action?.type==='skill'&&s.units.some(u=>u.id===s.pending.action.id&&u.card==='silica'&&u.skill==='recover');
      for(const c of [...s.units,...(s.cardDefinitions||[])]){
        if((c.card||c.id)==='silica'){c.skill='extraShot';c.skillUsed=false;delete c.recoverIds;c.text=R.cards.silica.text;}
        if(c.effect==='barriers'){c.wallHp=5;c.text=R.cards[c.card||c.id]?.text||c.text;}
      }
      for(const wall of s.structures)if(wall.barrier){
        wall.hp=Math.ceil(wall.hp*5/6);wall.maxHp=Math.ceil(wall.maxHp*5/6);
        wall.text=R.cards.barrier_token.text;
      }
      if(oldRecovery){delete s.pending;s.log.push({turn:s.turn,side:s.side,kind:'规则',text:'旧版西莉卡回收待确认效果取消，未支付费用。'});}
      else if(s.pending?.action){s.pending.description=R.describe(s,s.pending.action);}
      s.rulesRevision=5;
      s.log.push({turn:s.turn,side:s.side,kind:'规则',text:'西莉卡可重复支付2费额外射击，不占普通攻击额度；壁垒每次5生命，既有壁垒生命按5/6适配。'});
    }
    if(shrinking){
      const shift=z=>z<3?z:z<5?z===3?2:3:z-2,occupied=new Set(),mapped=new Map(),oldTerrain=s.terrain;
      const groups=new Map();
      for(const u of [...s.bases,...s.structures,...s.units]){
        const key=`${u.x},${u.z}`,group=groups.get(key)||{x:u.x,z:u.z,members:[]};group.members.push(u);groups.set(key,group);
      }
      if(groups.size>36)throw Error('旧对局棋子位置超过36格，无法无损缩图；原存档保留，请开始6×6新对局');
      const priority=g=>g.members.some(u=>u.base)?0:g.z===3||g.z===4?2:1;
      for(const g of [...groups.values()].sort((a,b)=>priority(a)-priority(b))){
        const aim={x:g.x,z:shift(g.z)},cells=[];
        for(let z=0;z<6;z++)for(let x=0;x<6;x++)if(!occupied.has(`${x},${z}`))cells.push({x,z});
        cells.sort((a,b)=>Number((a.z<3)!==(g.z<4))-Number((b.z<3)!==(g.z<4))||R.dist(a,aim)-R.dist(b,aim)||a.z-b.z||a.x-b.x);
        const cell=cells[0];occupied.add(`${cell.x},${cell.z}`);mapped.set(`${g.x},${g.z}`,cell);
        for(const u of g.members){u.x=cell.x;u.z=cell.z;}
      }
      s.terrain=Array.from({length:36},()=>({type:'plain',owner:null}));
      for(const z of [0,1,2,5,6,7])for(let x=0;x<6;x++)s.terrain[shift(z)*6+x]=oldTerrain[z*6+x];
      for(const z of [3,4])for(let x=0;x<6;x++){
        const t=oldTerrain[z*6+x];if(t.type==='plain')continue;
        const choices=s.terrain.map((v,i)=>({x:i%6,z:Math.floor(i/6),v})).filter(v=>v.v.type==='plain');
        choices.sort((a,b)=>R.dist(a,{x,z:shift(z)})-R.dist(b,{x,z:shift(z)}));
        if(!choices.length)throw Error('旧对局地形超过36格，原存档保留，请开始6×6新对局');
        s.terrain[choices[0].z*6+choices[0].x]=t;
      }
      const remap=(t,identity=true)=>{
        if(!t||typeof t!=='object'||!Number.isInteger(t.z))return;
        const u=identity&&t.id&&R.get(s,t.id),cell=u||mapped.get(`${t.x},${t.z}`)||{x:t.x,z:shift(t.z)};t.x=cell.x;t.z=cell.z;
      };
      if(s.cardChoice?.targets)for(const t of s.cardChoice.targets)remap(t);
      if(s.pending?.action){const a=s.pending.action;remap(a,false);remap(a.target);for(const t of a.targets||[])remap(t);s.pending.description=R.describe(s,a);}
      s.log.push({turn:s.turn,side:s.side,kind:'规则',text:'正式棋盘已改为6×6，双方各占三行。旧棋子和地形迁移到最近可用格，生命、费用、手牌和回合状态保留；历史战报坐标保留。'});
    }
    if(s.cardChoice){
      const c=s.cardChoice,p=s.players[0];
      const card=R.cards[p.hand[c.index]],limit=card?.launch||card?.effect==='barriers'?card.placements:Math.min(R.cards.trap.placements,R.trapCapacity(s));
      if(s.side!==0||!Number.isInteger(c.index)||!(card?.launch||card?.id==='trap'||card?.effect==='barriers')||!Array.isArray(c.targets)||c.targets.length>limit||c.targets.some(t=>!t||!R.targets(s,card).some(v=>v.x===t.x&&v.z===t.z))||card.effect!=='barriers'&&new Set(c.targets.map(t=>`${t.x},${t.z}`)).size!==c.targets.length)delete s.cardChoice;
    }
    if(s.pending){
      const p=s.pending,d=p.description;
      if(!integer(p.token)||p.token<1||!p.action||!d||['name','source','target','text'].some(k=>typeof d[k]!=='string')||!integer(d.cost)||d.card&&!R.cards[d.card])fail();
      if(!R.confirm(R.copy(s),p.token).ok){
        if(shrinking||legacy&&p.action.type==='move'){
          delete s.pending;
          s.log.push({turn:s.turn,side:s.side,kind:'规则',text:'棋盘更新后原待确认操作不再合法，请重新选择；尚未移动、触发陷阱或支付费用。'});
        }else fail();
      }
    }
    return s;
  }
  function restore(text){
    const parsed=JSON.parse(text),R=FormationRules,originalDecks=R.copy(R.decks),originals=new Map();
    try{
      if(parsed.cardDefinitions||parsed.deckDefinitions){
        if(!Array.isArray(parsed.cardDefinitions)||!Array.isArray(parsed.deckDefinitions))throw Error('对局卡牌快照不完整');
        const snapshot=typeof FormationDatabase!=='undefined'?FormationDatabase.validate({version:1,cards:parsed.cardDefinitions,decks:parsed.deckDefinitions}):{cards:parsed.cardDefinitions,decks:parsed.deckDefinitions};
        if(snapshot.cards.some(c=>!c.designed)||snapshot.decks.some(d=>!d.designed))throw Error('对局卡牌快照无效');
        for(const c of snapshot.cards)if(c.equipmentAbility==='empower')c.text=c.text.replace(/永久攻击\s*\+\s*2/g,'本回合攻击 +2');
        if(parsed.pending?.action?.type==='equipment'&&parsed.pending.action.ability==='empower')parsed.pending.description.text='本回合攻击 +2，回合结束清除。';
        parsed.cardDefinitions=snapshot.cards;parsed.deckDefinitions=snapshot.decks;
        for(const c of snapshot.cards){originals.set(c.id,R.cards[c.id]);R.cards[c.id]=R.copy(c);}
        for(const d of snapshot.decks){const i=R.decks.findIndex(v=>v.id===d.id);if(i>=0)R.decks[i]=R.copy(d);else R.decks.push(R.copy(d));}
      }
      return restoreData(JSON.stringify(parsed));
    }finally{
      for(const [id,c]of originals){if(c)R.cards[id]=c;else delete R.cards[id];}
      R.decks.splice(0,R.decks.length,...originalDecks);
    }
  }
  return {get,set,restore,get available(){return available;}};
})();
