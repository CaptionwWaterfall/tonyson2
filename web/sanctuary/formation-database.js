/* The editable database contains user designs only. Built-in legacy content is never imported. */
const FormationDatabase=(()=>{
  'use strict';
  const R=FormationRules,key='formation-user-database-v1',copy=R.copy;
  const seed={version:1,catalogRevision:9,cards:Object.values(R.cards).filter(c=>c.designed).map(copy),decks:R.decks.filter(d=>d.designed).map(copy)};
  const number=(v,min=0,max=99)=>Number.isInteger(v)&&v>=min&&v<=max;
  function validate(data){
    if(!data||data.version!==1||!Array.isArray(data.cards)||!Array.isArray(data.decks)||data.cards.length>500||data.decks.length>100)throw Error('数据库格式不正确');
    const ids=new Set();
    const cards=data.cards.map(c=>{
      if(!c||!/^tony_[a-z0-9_]+$|^silica(?:_[a-z0-9_]+)?$|^user_[a-z0-9_]+$/.test(c.id)||ids.has(c.id)||typeof c.name!=='string'||!c.name.trim()||c.name.length>40||!['单位','装备','设施','法术','额外'].includes(c.type)||!number(c.cost,0,20))throw Error('卡牌名称、费用或编号无效');
      ids.add(c.id);
      const out={id:c.id,name:c.name.trim(),type:c.type,cost:c.cost,designed:true,text:typeof c.text==='string'?c.text.slice(0,1000):''};
      if(c.type==='单位'||c.type==='额外'){
        if(!['步兵','枪兵','弓兵','骑兵','飞行'].includes(c.troop)||!number(c.hp,1)||!number(c.atk)||!number(c.range,1,12)||!number(c.move,1,12))throw Error('单位数值无效');
        Object.assign(out,{troop:c.troop,hp:c.hp,atk:c.atk,range:c.range,move:c.move});
        if(c.alliedAttack)out.alliedAttack=true;if(c.allianceSummon)out.allianceSummon=true;
        if(c.type==='额外'){
          if(c.sacrificeCount){if(!number(c.sacrificeCount,1,6)||c.sacrificeCost)throw Error('额外卡祭品数量无效');out.sacrificeCount=c.sacrificeCount;if(c.sacrificeAdjacent)out.sacrificeAdjacent=true;}
          else{if(!number(c.sacrificeCost,1,20))throw Error('额外卡祭品费用无效');out.sacrificeCost=c.sacrificeCost;}
          if(c.entryNames){if(!Array.isArray(c.entryNames)||c.entryNames.length>10||c.entryNames.some(n=>typeof n!=='string'||!n.trim()||n.length>40))throw Error('入场选牌名称无效');out.entryNames=[...c.entryNames];}
        }
        if(c.skill==='recover'){if(!Array.isArray(c.recoverIds)||c.recoverIds.length>20||c.recoverIds.some(id=>typeof id!=='string'))throw Error('回收目标无效');out.skill='recover';out.recoverIds=[...c.recoverIds];}
        if(c.skill==='extraShot')out.skill='extraShot';
      }
      if(c.type==='设施'){
        if(!number(c.hp,1)||!number(c.produce||0,0,10))throw Error('设施数值无效');
        out.hp=c.hp;
        if(c.launch)Object.assign(out,{launch:true,placements:2});
        else if(c.outpost)out.outpost=true;
        else if(c.produce)Object.assign(out,{produce:c.produce,basicLand:!!c.basicLand});
      }
      if(c.type==='装备'){
        if(c.stat){if(!['atk','hp','range','move'].includes(c.stat)||!number(c.value,1))throw Error('装备增益无效');out.stat=c.stat;out.value=c.value;}
        if(c.defense){if(!number(c.defense,0,20))throw Error('防御数值无效');out.defense=c.defense;}
        if(c.poison){if(!number(c.poison,1,20))throw Error('中毒层数无效');out.poison=c.poison;}
        if(c.equipmentAbility){if(!['stance','empower'].includes(c.equipmentAbility))throw Error('装备能力无效');out.equipmentAbility=c.equipmentAbility;}
        if(!out.stat&&!out.defense&&!out.equipmentAbility&&!out.poison)throw Error('装备需要至少一项效果');
      }
      if(c.type==='法术'){
        if(!['filter','damage','heal','repair','draw','energy','buff','march','barriers','gale','infantryBuff','infantrySwap'].includes(c.effect))throw Error('法术效果无效');
        out.effect=c.effect;
        if(!['filter','barriers','infantrySwap'].includes(c.effect)){if(!number(c.value,1))throw Error('法术数值无效');out.value=c.value;}
        if(c.effect==='infantrySwap')out.graveRecover=!!c.graveRecover;
        if(c.effect==='barriers'){if(!number(c.placements,1,12)||!number(c.wallHp,1))throw Error('壁垒参数无效');out.placements=c.placements;out.wallHp=c.wallHp;}
        if(c.effect==='buff'){if(!['atk','hp','range','move'].includes(c.stat))throw Error('增益属性无效');out.stat=c.stat;}
      }
      return out;
    });
    const deckIds=new Set(),decks=data.decks.map(d=>{
      if(!d||!/^tony$|^silica$|^userdeck_[a-z0-9_]+$/.test(d.id)||deckIds.has(d.id)||typeof d.name!=='string'||!d.name.trim()||d.name.length>40||!d.list||typeof d.list!=='object'||Array.isArray(d.list))throw Error('卡组格式无效');
      deckIds.add(d.id);
      const list={};
      for(const [id,n]of Object.entries(d.list)){if(!ids.has(id)||cards.find(c=>c.id===id).type==='额外'||!number(n,0,30))throw Error('主卡组包含额外卡、数据库以外的卡牌或数量无效');if(n)list[id]=n;}
      const extra=d.extra||[];if(!Array.isArray(extra)||extra.length>20||new Set(extra).size!==extra.length||extra.some(id=>!ids.has(id)||cards.find(c=>c.id===id).type!=='额外'))throw Error('额外卡组无效');
      return {id:d.id,name:d.name.trim(),list,extra:[...extra],designed:true,noOpeningLand:true,tag:'自定义卡组',desc:'使用你设计的卡牌构筑。'};
    });
    if(!decks.length)throw Error('至少保留一个卡组');
    return {version:1,catalogRevision:data.catalogRevision||1,cards,decks};
  }
  let data=copy(seed),error='';
  try{const saved=FormationStorage.get(key);if(saved)data=validate(JSON.parse(saved));}catch(e){error=`数据库读取失败：${e.message}。原存储未覆盖，请先导出备份。`;}
  if(!error&&(data.catalogRevision||1)<2){
    const additions=seed.cards.filter(c=>c.id.startsWith('silica')||c.id==='tony_land');
    for(const c of additions)if(!data.cards.some(v=>v.id===c.id))data.cards.push(copy(c));
    if(!data.decks.some(d=>d.id==='silica'))data.decks.push(copy(seed.decks.find(d=>d.id==='silica')));
    data.catalogRevision=2;data=validate(data);if(!FormationStorage.set(key,JSON.stringify(data)))error='西莉卡已加入当前数据库，浏览器暂时无法保存，请导出备份。';
  }
  if(!error&&(data.catalogRevision||1)<3){
    if(!data.cards.some(c=>c.id==='tony_commander'))data.cards.push(copy(seed.cards.find(c=>c.id==='tony_commander')));
    const tony=data.decks.find(d=>d.id==='tony');if(tony&&!tony.extra.includes('tony_commander'))tony.extra.push('tony_commander');
    data.catalogRevision=3;data=validate(data);if(!FormationStorage.set(key,JSON.stringify(data)))error='托尼生已加入当前数据库，浏览器暂时无法保存，请导出备份。';
  }
  if(!error&&(data.catalogRevision||1)<4){
    for(const id of ['tony_tactics_attack','tony_tactics_swap'])if(!data.cards.some(c=>c.id===id))data.cards.push(copy(seed.cards.find(c=>c.id===id)));
    data.catalogRevision=4;data=validate(data);if(!FormationStorage.set(key,JSON.stringify(data)))error='步兵战术已加入当前数据库，请导出备份。';
  }
  if(!error&&(data.catalogRevision||1)<5){
    for(const c of data.cards)if(c.produce)c.text=c.text.replace(/(?:己方)?回合结束(?:剩余)?费用清零|费用在回合结束清零/g,'费用仅在己方回合开始产费前清零')+' 己方回合开始自动产费，新设施可一键产费，每回合一次。';
    const tactics=data.cards.find(c=>c.id==='tony_tactics_attack');
    if(tactics?.effect==='infantryBuff')tactics.text=`${tactics.cost}费。本回合己方全体步兵攻击+${tactics.value}、移动+${tactics.value}；回合结束清除。`;
    data.catalogRevision=5;data=validate(data);if(!FormationStorage.set(key,JSON.stringify(data)))error='规则说明已更新，请导出备份。';
  }
  if(!error&&(data.catalogRevision||1)<6){
    for(const c of data.cards)if(c.equipmentAbility==='empower')c.text=c.text.replace(/永久攻击\s*\+\s*2/g,'本回合攻击 +2');
    data.catalogRevision=6;data=validate(data);if(!FormationStorage.set(key,JSON.stringify(data)))error='神刀说明已更新，请导出备份。';
  }
  if(!error&&(data.catalogRevision||1)<7){
    const c=data.cards.find(c=>c.id==='silica');
    if(c?.skill==='recover'){c.recoverIds=[...new Set([...c.recoverIds,'silica_wall','silica_wall2'])];c.text=c.text.replace(/从墓地回收一张0费壁垒设置。/g,'选择墓地的一张壁垒设置或壁垒设置2回到手牌。');}
    data.catalogRevision=7;data=validate(data);if(!FormationStorage.set(key,JSON.stringify(data)))error='西莉卡回收规则已更新，请导出备份。';
  }
  if(!error&&(data.catalogRevision||1)<8){
    const c=data.cards.find(c=>c.id==='silica');
    if(c?.skill==='recover'&&!c.text.includes('再次发动'))c.text+=' 如此回收的牌再次发动时效果正常结算，卡牌除外。';
    data.catalogRevision=8;data=validate(data);if(!FormationStorage.set(key,JSON.stringify(data)))error='西莉卡回收除外规则已更新，请导出备份。';
  }
  if(!error&&(data.catalogRevision||1)<9){
    const silica=data.cards.find(c=>c.id==='silica');
    if(silica){silica.skill='extraShot';delete silica.recoverIds;silica.text=R.cards.silica.text;}
    for(const c of data.cards)if(c.effect==='barriers'){const old=c.wallHp;c.wallHp=5;c.text=c.text.replace(new RegExp(`${old}(体力|血)`,'g'),'5$1').replace(new RegExp(`\\+${old}(?!\\d)`,'g'),'+5');}
    data.catalogRevision=9;data=validate(data);if(!FormationStorage.set(key,JSON.stringify(data)))error='西莉卡额外射击与5血壁垒已更新，请导出备份。';
  }
  function install(){
    for(const c of data.cards)R.cards[c.id]=copy(c);
    for(let i=R.decks.length-1;i>=0;i--)if(R.decks[i].designed)R.decks.splice(i,1);
    R.decks.push(...copy(data.decks));
  }
  function save(next){
    const safe=validate(next);
    if(!FormationStorage.set(key,JSON.stringify(safe)))throw Error('浏览器无法保存数据库，请导出备份');
    data=safe;error='';return copy(data);
  }
  const playable=d=>Object.values(d.list).reduce((a,b)=>a+b,0)===30;
  install();
  return {get data(){return copy(data);},get error(){return error;},save,validate,install,playable};
})();

const FormationEditor=(()=>{
  'use strict';
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function open({onClose=()=>{}}={}){
    const DB=FormationDatabase,d=document.createElement('dialog');d.className='fc-editor';
    let draft=DB.data,deckId=draft.decks[0].id,query='',type='',selected=null,dirty=false,message=DB.error;
    const current=()=>draft.decks.find(v=>v.id===deckId);
    const close=()=>{if(dirty){message='有未保存的修改，请先保存或点击“放弃修改并返回”。';draw();return;}d.remove();onClose();};
    const commit=()=>{
      const invalid=[...d.querySelectorAll('[data-quantity]')].find(input=>input.value===''||!input.checkValidity());
      if(invalid){message='卡牌数量需为 0～30 的整数。';d.querySelector('.fc-editor-message').textContent=message;invalid.focus();return;}
      try{draft=DB.save(draft);dirty=false;message='已保存。修改在下一场新对战生效。';draw();}catch(e){message=e.message;draw();}
    };
    const download=()=>{
      const blob=new Blob([JSON.stringify(draft,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');
      a.href=url;a.download='我的卡牌数据库.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    };
    function draw(){
      const deck=current(),total=Object.values(deck.list).reduce((a,b)=>a+b,0),counts=[0,0,0,0],lands=Object.entries(deck.list).reduce((n,[id,v])=>n+(draft.cards.find(c=>c.id===id)?.basicLand?v:0),0);
      for(const [id,n]of Object.entries(deck.list)){const c=draft.cards.find(v=>v.id===id);if(!c.basicLand)counts[Math.min(c.cost,3)]+=n;}
      const filtered=draft.cards.filter(c=>(!type||c.type===type)&&(!query||`${c.name} ${c.text}`.includes(query)));
      d.innerHTML=`<header class="fc-editor-head"><div><small>MY CARD DATABASE</small><h2>卡牌数据库 · 卡组编辑</h2><p>只收录你设计的卡牌。当前 ${draft.cards.length} 种，保存于此浏览器。</p></div><button data-close>返回</button></header>
      <div class="fc-editor-toolbar"><button data-new-card>新增卡牌</button><button data-save>${dirty?'保存全部修改':'已保存'}</button><button data-export>导出备份</button><label class="fc-import-label">导入备份<input type="file" data-import accept=".json,application/json"></label>${dirty?'<button data-discard>放弃修改并返回</button>':''}</div>
      <p class="fc-editor-message" role="status">${esc(message)}</p><div class="fc-editor-layout">
      <section class="fc-database"><div class="fc-editor-filters"><input data-search type="search" placeholder="搜索你的卡牌" value="${esc(query)}" aria-label="搜索卡牌"><select data-type aria-label="筛选类型"><option value="">所有类型</option>${['单位','装备','设施','法术'].map(v=>`<option ${type===v?'selected':''}>${v}</option>`).join('')}</select></div>
      <div class="fc-database-list">${filtered.map(c=>{const extra=c.type==='额外',n=extra?(deck.extra||[]).includes(c.id)?1:0:deck.list[c.id]||0;return `<article class="fc-database-row"><div><small>${esc(extra?'额外':c.troop||c.type)} · ${extra?c.sacrificeCount?`祭品 ${c.sacrificeCount} 名${c.sacrificeAdjacent?'，相邻':''}`:'祭品 '+c.sacrificeCost+' 费':c.cost+' 费'}</small><h3>${esc(c.name)}</h3>${c.troop?`<p class="fc-db-stats">体力 ${c.hp} / 攻击 ${c.alliedAttack?'X':c.atk} / 范围 ${c.range} / 移动 ${c.move}</p>`:''}<p>${esc(c.text)}</p></div><div class="fc-db-controls"><button data-edit="${c.id}">编辑</button><div class="fc-quantity"><button data-minus="${c.id}" aria-label="移除一张${esc(c.name)}" ${n?'':'disabled'}>−</button><input data-quantity="${c.id}" type="number" min="0" max="${extra?1:30}" step="1" value="${n}" aria-label="${esc(c.name)}数量"><button data-plus="${c.id}" aria-label="加入一张${esc(c.name)}">＋</button></div></div></article>`;}).join('')||'<p>没有符合条件的卡牌。</p>'}</div></section>
      <aside class="fc-deck-editor"><label>当前卡组<select data-deck-select>${draft.decks.map(v=>`<option value="${v.id}" ${v.id===deckId?'selected':''}>${esc(v.name)}</option>`).join('')}</select></label><label>卡组名称<input data-deck-name maxlength="40" value="${esc(deck.name)}"></label><div class="fc-editor-deck-tools"><button data-new-deck>新建卡组</button><button data-copy-deck>复制卡组</button></div><div class="fc-deck-total" data-valid="${total===30}"><strong>${total}<small> / 30 张</small></strong><span>${total===30?'可以对战':total<30?`还差 ${30-total} 张`:`多了 ${total-30} 张`}</span></div><p>费用分布：${counts.join(' / ')}<br><small>0费 / 1费 / 2费 / 3费及以上；地单列 ${lands} 张</small></p><div class="fc-deck-summary">${Object.entries(deck.list).filter(([,n])=>n).map(([id,n])=>`<p><span>${esc(draft.cards.find(c=>c.id===id).name)}</span><b>× ${n}</b></p>`).join('')||'<p>从左侧加入卡牌。</p>'}</div><p class="fc-editor-note">卡组恰好 30 张才可开始对战。未满 30 张也可以保存草稿。开局不赠送地。</p></aside></div>`;
      const $=s=>d.querySelector(s);
      const extras=document.createElement('div');extras.className='fc-editor-extras';extras.innerHTML=`<h3>额外卡组 · ${(deck.extra||[]).length} 张</h3>${(deck.extra||[]).map(id=>`<p>${esc(draft.cards.find(c=>c.id===id).name)}</p>`).join('')||'<p>未加入额外卡。</p>'}`;$('.fc-deck-editor').append(extras);
      const extraFilter=document.createElement('option');extraFilter.value='额外';extraFilter.textContent='额外';extraFilter.selected=type==='额外';$('[data-type]').append(extraFilter);
      $('[data-close]').onclick=close;$('[data-save]').onclick=commit;$('[data-export]').onclick=download;
      if($('[data-discard]'))$('[data-discard]').onclick=()=>{d.remove();onClose();};
      $('[data-new-card]').onclick=()=>edit(null);
      $('[data-import]').onchange=async e=>{
        const file=e.target.files[0];if(!file)return;
        try{if(file.size>2000000)throw Error('备份文件过大');draft=DB.validate(JSON.parse(await file.text()));deckId=draft.decks[0].id;dirty=true;message='备份已载入为草稿，保存后替换当前数据库。';draw();}catch(e){message=e.message;draw();}
      };
      $('[data-search]').oninput=e=>{const caret=e.target.selectionStart;query=e.target.value;draw();const input=$('[data-search]');input.focus();input.setSelectionRange(caret,caret);};
      $('[data-type]').onchange=e=>{type=e.target.value;draw();};
      $('[data-deck-select]').onchange=e=>{deckId=e.target.value;draw();};
      $('[data-deck-name]').oninput=e=>{deck.name=e.target.value.trim();dirty=true;$('[data-save]').textContent='保存全部修改';};
      const newDeck=clone=>{const id='userdeck_'+Date.now().toString(36);draft.decks.push({id,name:clone?deck.name+' 副本':'新卡组',list:clone?FormationRules.copy(deck.list):{},extra:clone?[...(deck.extra||[])]:[],designed:true,noOpeningLand:true});deckId=id;dirty=true;draw();};
      $('[data-new-deck]').onclick=()=>newDeck(false);$('[data-copy-deck]').onclick=()=>newDeck(true);
      const cardCount=id=>draft.cards.find(c=>c.id===id).type==='额外'?(deck.extra||[]).includes(id)?1:0:deck.list[id]||0;
      function quantity(id,n){const extra=draft.cards.find(c=>c.id===id).type==='额外';if(!Number.isInteger(n)||n<0||n>(extra?1:30)){message=extra?'每种额外卡最多一张。':'每种卡牌的数量需为 0～30 的整数。';draw();return;}if(extra)deck.extra=n?[...(deck.extra||[]).filter(v=>v!==id),id]:(deck.extra||[]).filter(v=>v!==id);else if(n)deck.list[id]=n;else delete deck.list[id];dirty=true;message='';draw();}
      d.querySelectorAll('[data-plus]').forEach(b=>b.onclick=()=>quantity(b.dataset.plus,cardCount(b.dataset.plus)+1));
      d.querySelectorAll('[data-minus]').forEach(b=>b.onclick=()=>quantity(b.dataset.minus,cardCount(b.dataset.minus)-1));
      d.querySelectorAll('[data-quantity]').forEach(b=>b.oninput=()=>{
        const n=Number(b.value),id=b.dataset.quantity;
        if(draft.cards.find(c=>c.id===id).type==='额外'){quantity(id,n);return;}
        if(!Number.isInteger(n)||n<0||n>30||b.value===''){message='数量需为 0～30 的整数。';$('[role=status]').textContent=message;return;}
        if(n)deck.list[id]=n;else delete deck.list[id];dirty=true;$('[data-save]').textContent='保存全部修改';
        const total=Object.values(deck.list).reduce((a,b)=>a+b,0),box=$('.fc-deck-total');
        box.dataset.valid=total===30;box.innerHTML=`<strong>${total}<small> / 30 张</small></strong><span>${total===30?'可以对战':total<30?`还差 ${30-total} 张`:`多了 ${total-30} 张`}</span>`;
        $('.fc-deck-summary').innerHTML=Object.entries(deck.list).map(([id,n])=>`<p><span>${esc(draft.cards.find(c=>c.id===id).name)}</span><b>× ${n}</b></p>`).join('');
        const curve=[0,0,0,0];let lands=0;for(const [id,n]of Object.entries(deck.list)){const c=draft.cards.find(v=>v.id===id);if(c.basicLand)lands+=n;else curve[Math.min(c.cost,3)]+=n;}
        box.nextElementSibling.innerHTML=`费用分布：${curve.join(' / ')}<br><small>0费 / 1费 / 2费 / 3费及以上；地单列 ${lands} 张</small>`;
        d.querySelector(`[data-minus="${id}"]`).disabled=n===0;$('[role=status]').textContent='';
      });
      d.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>edit(b.dataset.edit));
    }
    function edit(id){
      selected=id;const c=draft.cards.find(v=>v.id===id)||{name:'',type:'单位',cost:0,hp:5,atk:2,range:1,move:1,troop:'步兵'};
      const form=document.createElement('dialog');form.className='fc-card-form';document.body.append(form);
      let card=FormationRules.copy(c);
      const option=(values,value)=>values.map(([id,name])=>`<option value="${id}" ${value===id?'selected':''}>${name}</option>`).join('');
      const num=(key,label,value,min=0,max=99)=>`<label>${label}<input name="${key}" type="number" min="${min}" max="${max}" step="1" value="${value??min}" required></label>`;
      function fields(){
        form.innerHTML=`<form><h2>${selected?'编辑卡牌':'新增你设计的卡牌'}</h2><label>名称<input name="name" maxlength="40" required value="${esc(card.name)}"></label><div class="fc-form-grid"><label>类型<select name="type">${option(['单位','装备','设施','法术'].map(v=>[v,v]),card.type)}</select></label>${num('cost','费用',card.cost,0,20)}</div><div class="fc-form-grid">
        ${['单位','额外'].includes(card.type)?`<label>兵种<select name="troop">${option(['步兵','枪兵','弓兵','骑兵','飞行'].map(v=>[v,v]),card.troop||'步兵')}</select></label>${num('hp','体力',card.hp,1)}${num('atk','攻击',card.atk)}${num('range','范围',card.range,1,12)}${num('move','移动',card.move,1,12)}`:''}
        ${card.type==='设施'?`${num('hp','体力',card.hp||4,1)}<label>设施效果<select name="facility">${option([['produce','产费地'],['launch','双弹射块'],['wall','普通阻挡设施']],card.launch?'launch':card.produce?'produce':'wall')}</select></label>${num('produce','产费量（产费地）',card.produce||1,1,10)}<p>产费地每回合限打出一张。双弹射块一次放两个，体力分别使用左侧数值。</p>`:''}
        ${card.type==='装备'?`<label>被动增益<select name="stat">${option([['atk','攻击'],['hp','体力'],['range','范围'],['move','移动'],['','无属性增益']],card.stat||'')}</select></label>${num('value','增益值',card.value||1,1)}${num('defense','防御',card.defense||0,0,20)}<label>主动能力<select name="equipmentAbility">${option([['','无'],['stance','每回合选择：范围+3 / 攻击+2'],['empower','支付1费：本回合攻击+2']],card.equipmentAbility||'')}</select></label>`:''}
        ${card.type==='法术'?`<label>效果<select name="effect">${option([['damage','对敌方单位或设施造成伤害'],['heal','治疗友方单位'],['repair','修复基地或设施'],['draw','抽牌'],['filter','牌库顶3选1，其他手牌洗回'],['energy','获得费用'],['buff','友军属性增益'],['march','重置移动并增加本回合移动']],card.effect||'damage')}</select></label>${num('value','效果数值（过滤抽卡固定3选1）',card.value||1,1)}<label>增益属性（增益法术）<select name="stat">${option([['atk','攻击'],['hp','体力'],['range','范围'],['move','移动']],card.stat||'atk')}</select></label>`:''}</div>
        <label>卡面补充说明<textarea name="note" maxlength="600" rows="3">${esc(card.note||'')}</textarea></label><p>卡面规则由上面的数值和效果生成。补充说明仅用于文字备注。</p><p data-error role="alert"></p><div class="fc-form-actions"><button type="button" data-back>取消</button>${selected?'<button type="button" data-delete>删除卡牌</button>':''}<button type="submit">加入数据库</button></div></form>`;
        const f=form.querySelector('form');
        f.elements.type.insertAdjacentHTML('beforeend',`<option value="额外" ${card.type==='额外'?'selected':''}>额外</option>`);
        const grid=form.querySelectorAll('.fc-form-grid')[1];
        if(['单位','额外'].includes(card.type)){
          grid.insertAdjacentHTML('beforeend',`<label><input name="alliedAttack" type="checkbox" ${card.alliedAttack?'checked':''}>攻击等于相邻己方弓兵数量</label><label><input name="allianceSummon" type="checkbox" ${card.allianceSummon?'checked':''}>仅在相邻至少两名弓兵的空格免费召唤</label><label><input name="recover" type="checkbox" ${card.skill==='recover'?'checked':''}>每回合支付1费回收墓地卡牌</label><label>回收卡牌编号（逗号分隔）<input name="recoverIds" value="${esc((card.recoverIds||['silica_wall']).join(','))}"></label>${card.type==='额外'?num('sacrificeCost','祭品印刷费用之和',card.sacrificeCost||3,1,20):''}`);
          grid.insertAdjacentHTML('beforeend',`<label><input name="extraShot" type="checkbox" ${card.skill==='extraShot'?'checked':''}>可重复支付2费，额外弓箭攻击一次</label>`);
        }
        if(card.type==='额外'){
          grid.insertAdjacentHTML('beforeend',`<label>祭品条件<select name="recipe">${option([['count','按单位数量'],['cost','按印刷费用合计']],card.sacrificeCount?'count':'cost')}</select></label><label><input name="sacrificeAdjacent" type="checkbox" ${card.sacrificeAdjacent?'checked':''}>祭品必须彼此相邻（上下左右）</label><label>入场可选卡牌名称（逗号分隔）<input name="entryNames" value="${esc((card.entryNames||[]).join(','))}"></label>`);
          f.elements.sacrificeCost.value=card.sacrificeCount||card.sacrificeCost||3;
          f.elements.sacrificeCost.parentElement.firstChild.textContent='祭品数量或费用合计';
        }
        if(card.type==='设施')f.elements.facility.insertAdjacentHTML('beforeend',`<option value="outpost" ${card.outpost?'selected':''}>同格保护哨站，范围+1</option>`);
        if(card.type==='装备')grid.insertAdjacentHTML('beforeend',num('poison','伤害命中后中毒层数',card.poison||0,0,20));
        if(card.type==='法术'){
          f.elements.effect.insertAdjacentHTML('beforeend',`<option value="barriers" ${card.effect==='barriers'?'selected':''}>己方半场新建或加高壁垒</option><option value="gale" ${card.effect==='gale'?'selected':''}>敌方全体向后退</option>`);
          f.elements.effect.insertAdjacentHTML('beforeend',`<option value="infantryBuff" ${card.effect==='infantryBuff'?'selected':''}>全体步兵本回合攻击与移动增益</option><option value="infantrySwap" ${card.effect==='infantrySwap'?'selected':''}>两名步兵位置交换</option>`);
          grid.insertAdjacentHTML('beforeend',num('placements','壁垒设置次数',card.placements||3,1,12)+num('wallHp','每次壁垒体力',card.wallHp||5,1));
        }
        f.elements.type.onchange=()=>{card.name=f.elements.name.value;card.cost=Number(f.elements.cost.value);card.type=f.elements.type.value;fields();};
        form.querySelector('[data-back]').onclick=()=>form.remove();
        if(selected)form.querySelector('[data-delete]').onclick=()=>{
          const references=draft.decks.filter(v=>v.list[selected]||(v.extra||[]).includes(selected));
          if(references.length){form.querySelector('[data-error]').textContent='请先从这些卡组移除：'+references.map(v=>v.name).join('、');return;}
          draft.cards=draft.cards.filter(v=>v.id!==selected);dirty=true;form.remove();draw();
        };
        f.onsubmit=e=>{
          e.preventDefault();const fd=new FormData(f),v=k=>fd.get(k),n=k=>Number(v(k));
          const next={id:selected||'user_'+Date.now().toString(36),name:v('name').trim(),type:v('type'),cost:n('cost'),designed:true};
          if(['单位','额外'].includes(next.type)){
            Object.assign(next,{troop:v('troop'),hp:n('hp'),atk:n('atk'),range:n('range'),move:n('move')});
            if(v('alliedAttack'))next.alliedAttack=true;if(v('allianceSummon'))next.allianceSummon=true;
            if(next.type==='额外'){
              if(v('recipe')==='count'){next.sacrificeCount=n('sacrificeCost');if(v('sacrificeAdjacent'))next.sacrificeAdjacent=true;}
              else next.sacrificeCost=n('sacrificeCost');
              if(v('entryNames').trim())next.entryNames=v('entryNames').split(',').map(n=>n.trim()).filter(Boolean);
            }
            if(v('recover'))Object.assign(next,{skill:'recover',recoverIds:v('recoverIds').split(',').map(id=>id.trim()).filter(Boolean)});
            if(v('extraShot')){next.skill='extraShot';delete next.recoverIds;}
          }
          if(next.type==='设施'){next.hp=n('hp');if(v('facility')==='launch')Object.assign(next,{launch:true,placements:2});if(v('facility')==='produce')Object.assign(next,{produce:n('produce'),basicLand:true});}
          if(next.type==='装备'){if(v('stat'))Object.assign(next,{stat:v('stat'),value:n('value')});next.defense=n('defense');if(v('equipmentAbility'))next.equipmentAbility=v('equipmentAbility');}
          if(next.type==='法术'){next.effect=v('effect');if(next.effect!=='filter')next.value=n('value');if(next.effect==='buff')next.stat=v('stat');}
          if(next.effect==='infantrySwap'){delete next.value;next.graveRecover=true;}
          if(next.type==='设施'&&v('facility')==='outpost')next.outpost=true;
          if(next.type==='装备'&&n('poison'))next.poison=n('poison');
          if(next.effect==='barriers'){delete next.value;next.placements=n('placements');next.wallHp=n('wallHp');}
          if(selected&&draft.decks.some(d=>(next.type==='额外'?d.list[selected]:(d.extra||[]).includes(selected)))){form.querySelector('[data-error]').textContent='改变主卡/额外类型前，请先从卡组移除。';return;}
          next.text=describe(next)+(v('note')?' '+v('note'):'');
          try{const index=draft.cards.findIndex(c=>c.id===next.id),probe=FormationRules.copy(draft);if(index>=0)probe.cards[index]=next;else probe.cards.push(next);draft=DB.validate(probe);dirty=true;message='卡牌已加入草稿，请保存全部修改。';form.remove();draw();}catch(e){form.querySelector('[data-error]').textContent=e.message;}
        };
      }
      fields();form.showModal();form.addEventListener('cancel',()=>form.remove());
    }
    draw();document.body.append(d);d.showModal();d.addEventListener('cancel',e=>{e.preventDefault();close();});
  }
  function describe(c){
    const stat={atk:'攻击',hp:'当前及最大体力',range:'范围',move:'移动'},prefix=c.cost+' 费。';
    if(c.type==='额外'&&c.sacrificeCount)return `体力 ${c.hp} / 攻击 ${c.atk} / 范围 ${c.range} / 移动 ${c.move}。献祭${c.sacrificeCount}名${c.sacrificeAdjacent?'彼此上下左右相邻的':''}己方${c.troop}，在所选祭品格召唤。`+(c.entryNames?.length?`入场时：选择${c.entryNames.join('或')}，将一张加入手牌。`:'');
    if(['单位','额外'].includes(c.type))return prefix+`体力 ${c.hp} / 攻击 ${c.alliedAttack?'X（相邻己方弓兵数量）':c.atk} / 范围 ${c.range} / 移动 ${c.move}。`+(c.allianceSummon?'不能普通召唤；相邻至少两名己方弓兵的空格可免费召唤。':'')+(c.sacrificeCost?`献祭印刷费用之和恰好为${c.sacrificeCost}的己方${c.troop}，在祭品格召唤。`:'')+(c.skill==='recover'?`每回合一次，支付1费回收墓地中的${c.recoverIds.map(id=>FormationRules.cards[id]?.name||id).join('或')}。`:c.skill==='extraShot'?'可重复支付2费额外弓箭攻击一次，结算装备中毒，不占普通攻击额度。':'');
    if(c.outpost)return prefix+`${c.hp}体力，保护同格己方单位并使其范围+1；哨站破坏前不能攻击该单位。`;
    if(c.poison)return prefix+(c.stat?`${stat[c.stat]} +${c.value}。`:'')+`普通攻击伤害命中后给敌方单位${c.poison}层中毒；目标自己的回合开始掉1血并消耗1层。`;
    if(c.effect==='barriers')return prefix+`己方半场设置${c.placements}次壁垒，每次新建${c.wallHp}血壁垒或给已有壁垒当前及最大体力+${c.wallHp}。我方射线可穿过，对方不可。`;
    if(c.effect==='gale')return prefix+`敌方全体单位向后退${c.value}格，遇到阻挡或边界停止。`;
    if(c.effect==='infantryBuff')return prefix+`本回合己方全体步兵攻击+${c.value}、移动+${c.value}；回合结束清除。`;
    if(c.effect==='infantrySwap')return prefix+'交换两名己方步兵的位置，不重置行动。墓地时支付1费回到手牌；如此回收后再次使用除外。';
    if(c.type==='设施')return prefix+(c.launch?`放置2个 ${c.hp} 体力弹射块，步兵可在此召唤并立即行动；经过时本回合移动+2，每名步兵每回合一次。`:c.produce?`${c.hp} 体力，己方回合开始自动产 ${c.produce} 费，每回合一次；每回合限打出一张地。费用仅在己方回合开始产费前清零，新地可一键产费。`:`${c.hp} 体力，阻挡移动与射线。`);
    if(c.type==='装备')return prefix+(c.stat?`${stat[c.stat]} +${c.value}。`:'')+(c.defense?`防御 +${c.defense}，正数伤害至少承受1点。`:'')+(c.equipmentAbility==='stance'?'每回合选择一次：本回合范围+3或攻击+2。':c.equipmentAbility==='empower'?'支付1费：本回合攻击+2，可重复；回合结束清除支付获得的加成。':'');
    return prefix+({filter:'牌库顶3选1加入手牌，本牌、其他手牌和未选牌洗回牌库。',damage:`敌方单位或设施受到 ${c.value} 伤害。`,heal:`治疗友方单位 ${c.value} 体力。`,repair:`修复基地或设施 ${c.value} 体力。`,draw:`抽 ${c.value} 张牌。`,energy:`获得 ${c.value} 费用。`,buff:`友方单位${stat[c.stat]} +${c.value}。`,march:`重置已用移动，本回合移动 +${c.value}。`}[c.effect]||'');
  }
  return {open};
})();
