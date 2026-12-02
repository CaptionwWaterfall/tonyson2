/* Duel UI and presentation. No rules are implemented here. */
(async()=>{
  'use strict';
  const R=FormationRules,$=s=>document.querySelector(s);
  let state=null,world=null,fx=null,selected=null,choice=null,mode='direct',available=[],notice='选择预组，开始对战。';
  let busy=false,auto=false,aiTimer=null,epoch=0,visualState=null;
  let maximumBoard=false,panelExpanded=true,layoutSize='',saveOK=true;
  const audio=new FormationAudio(),motionQuery=matchMedia('(prefers-reduced-motion: reduce)');
  let reduced=FormationStorage.get('formation-motion')==='reduced'||motionQuery.matches;
  let hiddenSince=document.hidden?performance.now():null,pausedMs=0;
  const presentationNow=()=>performance.now()-pausedMs-(hiddenSince===null?0:performance.now()-hiddenSince);
  const sleep=ms=>new Promise(resolve=>{const start=presentationNow();const tick=()=>{if(!document.hidden&&presentationNow()-start>=ms)resolve();else requestAnimationFrame(tick);};requestAnimationFrame(tick);});
  const labels=new Map(),storage='island-formation-v2';
  let aiDifficulty=FormationStorage.get('formation-ai-difficulty','normal');
  if(!R.difficulties.some(d=>d.id===aiDifficulty))aiDifficulty='normal';
  const difficultyInfo=()=>R.difficulties.find(d=>d.id===(state?.aiDifficulty||aiDifficulty));
  const enemyStrategy=()=>R.strategies[state?.players[1].deckId]?.name||'';
  function setDifficulty(level){
    if(!R.difficulties.some(d=>d.id===level))return;
    aiDifficulty=level;FormationStorage.set('formation-ai-difficulty',level);
    if(state){state.aiDifficulty=level;save();}
  }
  function difficultyDialog(){
    const d=document.createElement('dialog');d.className='fc-difficulty-dialog';
    d.innerHTML=`<h2>AI 难度 · ${enemyStrategy()}</h2>${R.difficulties.map(v=>`<button data-difficulty="${v.id}" aria-pressed="${v.id===difficultyInfo().id}"><strong>${v.name}</strong><small>${v.text}</small></button>`).join('')}<button data-close>返回对战</button>`;
    document.body.append(d);d.showModal();
    d.querySelectorAll('[data-difficulty]').forEach(b=>b.onclick=()=>{setDifficulty(b.dataset.difficulty);notice=`AI 难度：${difficultyInfo().name}。${difficultyInfo().text}`;d.remove();render();});
    d.querySelector('[data-close]').onclick=()=>d.remove();d.addEventListener('cancel',()=>d.remove());
  }
  const skippedEffects=new Set();
  try{const saved=JSON.parse(FormationStorage.get('formation-skipped-effects','[]'));if(Array.isArray(saved))saved.filter(k=>typeof k==='string').forEach(k=>skippedEffects.add(k));}catch(e){}
  const effectKey=p=>`${p.action.type}:${p.description.card||''}:${p.action.type==='skill'?R.get(state,p.action.id)?.skill||'':''}`;
  function settlePending(pending,remember=false,dialog=null){
    if(busy||state?.pending?.token!==pending.token)return;
    busy=true;
    const key=effectKey(pending),before=R.copy(state),result=R.confirm(state,pending.token);
    if(!result.ok){busy=false;notice=result.error;render();return;}
    if(remember){skippedEffects.add(key);FormationStorage.set('formation-skipped-effects',JSON.stringify([...skippedEffects]));}
    dialog?.remove();finishAction(before,pending.action,result);
  }
  let hovered=null,hoverTimer=null;
  const hoverPanel=document.createElement('div');hoverPanel.className='fc-unit-hover';hoverPanel.hidden=true;document.body.append(hoverPanel);
  const keepHover=()=>{clearTimeout(hoverTimer);hoverTimer=null;};
  hoverPanel.onpointerenter=keepHover;
  hoverPanel.onpointerleave=()=>hover(null);
  hoverPanel.onfocusin=keepHover;
  hoverPanel.onfocusout=e=>{if(!hoverPanel.contains(e.relatedTarget))hover(null);};
  const insideHover=e=>!hoverPanel.hidden&&e&&(()=>{const r=hoverPanel.getBoundingClientRect();return e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom;})();
  document.addEventListener('pointermove',e=>{if(insideHover(e))keepHover();});
  function hoveredObject(){
    if(!state||!hovered)return null;
    if(!hovered.startsWith('terrain:'))return R.get(state,hovered);
    const [x,z]=hovered.slice(8).split(',').map(Number),t=(visualState||state).terrain[z*6+x];
    return t&&t.type!=='plain'?{id:hovered,x,z,side:t.owner,card:t.type,name:R.cards[t.type].name,terrain:true}:null;
  }
  const groundHTML=u=>{const t=(visualState||state).terrain[u.z*6+u.x],c=R.cards[t.type];return c?`<div class="fc-hover-ground"><img src="${ASSETS['formation_'+c.id]}" alt="${escape(c.name)}地牌"><div><b>${escape(c.name)} · ${String.fromCharCode(65+u.x)}${u.z+1}</b><small>${escape(c.text)}</small></div></div>`:'';};
  function activateSkill(u){
    if(!u||busy||state.pending||state.side||!R.skillTargets(state,u).length)return;
    selected=u.id;choice=null;mode='skill';hovered=null;hoverPanel.hidden=true;
    if(u.skill==='recover')chooseRecovery(u);
    else if(u.skill==='sprint')execute({type:'skill',id:u.id,target:u.id});
    else {notice=`点击高亮目标发动特技，消耗 ${R.skillCost(u)} 费。`;render();}
  }
  function equipmentButtons(u){
    return R.equipmentActions(state,u).map((a,i)=>`<button data-equipment="${i}">${escape(R.cards[u.equipment[a.slot]].name)} · ${a.ability==='empower'?'本回合攻击 +2 '+tokens(1):a.mode==='range'?'范围 +3':'攻击 +2'}</button>`).join('');
  }
  function chooseRecovery(u){
    if(document.querySelector('.fc-recovery'))return;
    const run=epoch,player=state.players[0],options=[...new Set(player.discard.filter(id=>u.recoverIds.includes(id)))];
    const d=document.createElement('dialog');d.className='fc-library fc-recovery';
    let submitted=false;
    const close=()=>{submitted=true;d.remove();mode='direct';};
    d.innerHTML=`<h2>西莉卡 · 回收壁垒</h2><p>选择一张墓地卡牌，支付 ${tokens(1)} 回到手牌。每回合一次。回收的牌再次发动后除外，效果正常结算。</p><div class="fc-list">${options.map(id=>`<article>${cardHTML(R.cards[id])}<button data-recover="${id}">回收 ${escape(R.cards[id].name)}</button></article>`).join('')}</div><button data-close>取消</button>`;
    document.body.append(d);d.showModal();d.querySelector('[data-close]').onclick=close;d.addEventListener('cancel',close);
    d.querySelectorAll('[data-recover]').forEach(b=>b.onclick=e=>{
      e.preventDefault();e.stopPropagation();
      if(submitted)return;
      if(run!==epoch||state?.players[0]!==player||busy||state.pending||state.side){close();return;}
      submitted=true;d.querySelectorAll('button').forEach(button=>button.disabled=true);d.remove();
      execute({type:'skill',id:u.id,target:u.id,recoverCard:b.dataset.recover});
    });
  }
  function bindEquipment(element,u){
    const actions=R.equipmentActions(state,u);
    element.querySelectorAll('[data-equipment]').forEach(b=>b.onclick=()=>execute(actions[+b.dataset.equipment]));
  }
  function hover(hit,event){
    if(insideHover(event)){keepHover();return;}
    let u=state&&hit&&(hit.id?R.get(state,hit.id):R.entities(state).find(v=>v.x===hit.x&&v.z===hit.z));
    if(!u&&state&&hit&&hit.x>=0&&hit.x<R.board.width&&hit.z>=0&&hit.z<R.board.height){const t=(visualState||state).terrain[hit.z*6+hit.x];if(t.type!=='plain')u={id:`terrain:${hit.x},${hit.z}`};}
    if(!u){if(hovered&&hoverTimer===null)hoverTimer=setTimeout(()=>{hoverTimer=null;hovered=null;hoverPanel.hidden=true;if(state)world.highlights(available);},1000);return;}
    keepHover();
    if(hovered===u.id)return;
    hovered=u.id;showHover();
  }
  function showHover(){
    const u=hoveredObject();
    if(!u||busy||state.pending||state.winner!==null||document.querySelector('dialog[open]')){hovered=null;hoverPanel.hidden=true;return;}
    const locked=state.side!==0,skill=R.skillTargets(state,u).length>0;
    hoverPanel.innerHTML=u.terrain?groundHTML(u):`<strong>${escape(u.name)}</strong>${u.side===0?(u.produce?`<button data-hover-produce ${locked||!R.canProduce(state,u)?'disabled':''}>${u.produced?'本回合已产费':'发动产费 '+tokens(u.produce)}</button>`:u.skill?`<button data-hover-skill ${locked||!skill?'disabled':''}>发动${({sprint:'冲刺',snipe:'精准射击',airstrike:'空袭',extraShot:'额外射击'})[u.skill]||'特技'} ${tokens(R.skillCost(u))}</button>${!skill?`<small>${u.sleep?'待命：下回合可行动':u.skillUsed?'本回合已发动':state.players[0].energy<R.skillCost(u)?'费用不足':'当前无合法目标'}</small>`:''}`:'<small>点击单位，直接移动或攻击</small>'):'<small>绿色：移动 · 红色：攻击<br>按可行动状态预览，受阻挡与地形影响</small>'}${groundHTML(u)}`;
    hoverPanel.hidden=false;
    if(u.side===0&&!u.terrain){hoverPanel.insertAdjacentHTML('beforeend',equipmentButtons(u));bindEquipment(hoverPanel,u);}
    const produce=hoverPanel.querySelector('[data-hover-produce]'),button=hoverPanel.querySelector('[data-hover-skill]');
    if(button&&u.skill==='recover')button.innerHTML='回收壁垒 '+tokens(1);
    if(produce)produce.onclick=()=>{if(state.side===0)execute({type:'produce',id:u.id});};
    if(button)button.onclick=()=>activateSkill(R.get(state,u.id));
    if(!u.terrain&&u.side===1&&!choice&&mode!=='skill'){
      const view=R.copy(state);view.side=1;const enemy=R.get(view,u.id);enemy.moved=false;enemy.attacked=false;enemy.sleep=false;
      if(state.side!==1)view.players[1].attacksUsed=0;
      world.highlights([...R.paths(view,enemy).map(t=>({...t,action:'move'})),...R.attackRange(view,enemy).map(t=>({...t,action:'attack'}))]);
    }else world.highlights(available);
  }
  let tweens=[],keyboardCell={x:2,z:3};
  const point=(x,z)=>FormationArena.point(x,z);
  const Field=FormationArena;
  const root=document.createElement('main');root.id='formation';document.body.append(root);
  document.body.className='formation-mode';
  for(const el of document.body.children)if(el!==root&&el.id!=='world'&&el.id!=='loading'&&el.tagName!=='SCRIPT')el.hidden=true;
  const tokens=(n,empty='免费')=>`<span class="fc-tokens" data-value="${n}" role="img" aria-label="${n} 个费用 token">${n?Array.from({length:n},()=>'<i class="fc-token" aria-hidden="true"><span>◆</span></i>').join(''):`<span class="fc-token-empty">${empty}</span>`}</span>`;
  const feeText=text=>String(text).replace(/费用 (\d+)→(\d+)/g,(_,a,b)=>`费用 ${tokens(+a,'无')}→${tokens(+b,'无')}`).replace(/(\d+)\s*费/g,(_,n)=>tokens(+n,'无'));
  const escape=text=>String(text).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const safeFee=text=>feeText(escape(text));
  const artHTML=(id,cls='fc-art')=>ASSETS['formation_'+id]?`<img class="${cls}" src="${ASSETS['formation_'+id]}" alt="${escape(R.cards[id]?.name||'卡牌')}插画">`:'';
  const deckArt=d=>[...(d.extra||[]),...Object.keys(d.list)].find(id=>R.cards[id]?.troop&&ASSETS['formation_'+id]);
  const cardHTML=(c,extra='')=>`<span class="fc-type" data-type="${c.type}">${escape(c.troop||c.type)} · ${c.type==='额外'?'额外召唤':tokens(c.cost||0)}</span>${artHTML(c.id)}<strong>${escape(c.name)}</strong>${c.hp?`<span class="fc-stats"><b>ATK ${c.alliedAttack?'X':c.atk||0}</b><b>HP ${c.hp}</b><span>移动 ${c.move||0} · 射程 ${c.range||0}</span></span>`:''}<p>${safeFee(c.text)}</p>${extra}`;
  function chooser(){
    FormationDatabase.install();
    keepHover();hovered=null;hoverPanel.hidden=true;
    const userDecks=R.decks.filter(d=>d.designed),playable=userDecks.filter(FormationDatabase.playable);
    root.innerHTML=`<section class="fc-chooser"><p class="fc-kicker">TONY 2 / 托尼生2</p><h1>我的卡组</h1><p class="fc-menu-subtitle">使用你设计的卡牌，构筑并开始对战。</p><div class="fc-decks">${userDecks.map(d=>`<button data-deck="${d.id}" ${!FormationDatabase.playable(d)||!playable.length?'disabled':''}>${artHTML(deckArt(d))}<div><small>${escape(d.tag)}</small><h2>${escape(d.name)}</h2><p>${escape(d.desc)}</p><span>${Object.values(d.list).reduce((a,b)=>a+b,0)} / 30 张主卡组</span><b class="fc-deck-enter">${FormationDatabase.playable(d)?'开始对战 ↗':'请到编辑器补齐卡组'}</b></div></button>`).join('')}</div><div class="fc-menu-options"><label>敌方卡组 <select id="fc-opponent">${playable.map(d=>`<option value="${d.id}">${escape(d.name)}</option>`).join('')}</select></label><div class="fc-menu"><button id="fc-resume">继续上次对战</button><button id="fc-editor">卡牌数据库 / 卡组编辑</button><button id="fc-library">查看卡组牌表</button></div></div><p class="fc-help">${R.board.width} × ${R.board.height} 战场 · 基地生命 20 · 每回合抽 3 张 · 每方每回合普通攻击最多 ${R.attackLimit} 次 · 开局不赠送地</p></section>`;
    root.querySelectorAll('[data-deck]').forEach(b=>b.onclick=()=>{if(!audio.muted)audio.enable();audio.turn();start(R.create(b.dataset.deck,$('#fc-opponent').value));});
    $('#fc-editor').onclick=()=>FormationEditor.open({onClose:chooser});
    $('#fc-library').onclick=()=>library();
    const difficulty=document.createElement('label');difficulty.className='fc-difficulty-choice';
    difficulty.innerHTML=`AI 难度 <select id="fc-ai-difficulty">${R.difficulties.map(d=>`<option value="${d.id}" ${d.id===aiDifficulty?'selected':''}>${d.name}</option>`).join('')}</select><small id="fc-ai-description">${difficultyInfo().text}</small>`;
    $('.fc-decks').before(difficulty);
    $('#fc-ai-difficulty').onchange=e=>{setDifficulty(e.target.value);$('#fc-ai-description').textContent=difficultyInfo().text;};
    const saved=FormationStorage.get(storage);let resumable=false;
    if(saved)try{FormationStorage.restore(saved);resumable=true;}catch(e){$('#fc-resume').textContent='存档无法读取';}
    $('#fc-resume').disabled=!resumable;
    $('#fc-resume').onclick=()=>{try{const s=FormationStorage.restore(FormationStorage.get(storage));if(!audio.muted)audio.enable();start(s);}catch(e){$('#fc-resume').textContent='存档无法读取，请开始新对战';}};
    if(!FormationStorage.available){const p=document.createElement('p');p.className='fc-storage-help';p.textContent='当前浏览器无法保存，仍可开始并完成对局；关闭页面后进度不会保留。';$('.fc-chooser').append(p);}
  }
  function library(){
    const dialog=document.createElement('dialog');dialog.className='fc-library';dialog.innerHTML=`<button class="fc-close">关闭</button><h2>我的卡组牌表</h2>${R.decks.filter(d=>d.designed).map(d=>`<h3>${escape(d.name)} · ${Object.values(d.list).reduce((a,b)=>a+b,0)} 张</h3><div class="fc-list">${Object.entries(d.list).map(([id,n])=>`<article>${cardHTML(R.cards[id],`<b>× ${n}</b><button data-preview="${id}">看大图</button>`)}</article>`).join('')}</div>`).join('')}`;document.body.append(dialog);dialog.showModal();dialog.querySelector('button').onclick=()=>dialog.remove();dialog.querySelectorAll('[data-preview]').forEach(b=>b.onclick=()=>preview(b.dataset.preview));dialog.addEventListener('cancel',()=>dialog.remove());
    for(const d of R.decks.filter(d=>d.designed&&d.extra.length)){
      dialog.insertAdjacentHTML('beforeend',`<h3>${escape(d.name)} · 额外卡组</h3><div class="fc-list">${d.extra.map(id=>`<article>${cardHTML(R.cards[id])}<button data-preview="${id}">看大图</button></article>`).join('')}</div>`);
    }
    const listed=new Set(R.decks.filter(d=>d.designed).flatMap(d=>[...Object.keys(d.list),...(d.extra||[])]));
    const others=Object.values(R.cards).filter(c=>c.designed&&!listed.has(c.id));
    if(others.length)dialog.insertAdjacentHTML('beforeend',`<h3>其他可用卡牌</h3><div class="fc-list">${others.map(c=>`<article>${cardHTML(c)}<button data-preview="${c.id}">看大图</button></article>`).join('')}</div>`);
    dialog.querySelectorAll('[data-preview]').forEach(b=>b.onclick=()=>preview(b.dataset.preview));
  }
  function chooseFilter(index){
    if(!state||busy||state.pending||state.side||state.winner!==null||document.querySelector('.fc-filter'))return;
    const run=epoch,player=state.players[0],c=R.cards[player.hand[index]];
    if(c?.effect!=='filter')return;
    if(!R.targets(state,c).length){notice='费用不足或牌库为空。';render();return;}
    const options=R.filterOptions(state),d=document.createElement('dialog');d.className='fc-library fc-filter';
    let submitted=false;
    const close=()=>{submitted=true;d.remove();};
    d.innerHTML=`<h2>过滤抽卡 · 选择一张</h2><p>确认后支付 ${tokens(c.cost)}。选中的牌加入手牌，其余两张洗回牌库。</p><div class="fc-list">${options.map((id,i)=>`<article>${cardHTML(R.cards[id])}<button data-filter="${i}">选择 ${escape(R.cards[id].name)}</button></article>`).join('')}</div><button data-close>取消</button>`;
    document.body.append(d);d.showModal();d.querySelector('[data-close]').onclick=close;d.addEventListener('cancel',close);
    d.addEventListener('keydown',e=>{if(e.repeat&&(e.key==='Enter'||e.key===' ')){e.preventDefault();e.stopPropagation();}},true);
    d.querySelectorAll('[data-filter]').forEach(b=>b.onclick=e=>{
      e.preventDefault();e.stopPropagation();
      if(submitted)return;
      // Rules commits replace player objects; an old picker must never follow new indices.
      if(run!==epoch||!state||state.players[0]!==player||busy||state.pending||state.side||state.winner!==null){close();return;}
      submitted=true;d.querySelectorAll('button').forEach(button=>button.disabled=true);
      try{execute({type:'play',index,target:{id:state.bases[0].id,x:state.bases[0].x,z:state.bases[0].z},selection:+b.dataset.filter});}
      finally{d.remove();}
    });
  }
  function extraLibrary(){
    if(!state||busy||state.pending||state.side||state.winner!==null)return;
    const d=document.createElement('dialog');d.className='fc-library';
    d.innerHTML=`<button class="fc-close">返回棋盘</button><h2>额外卡组</h2><div class="fc-list">${state.players[0].extra.map(id=>`<article>${cardHTML(R.cards[id])}<button data-extra-select="${id}">选择 ${escape(R.cards[id].name)}</button></article>`).join('')||'<p>额外卡组已用完。</p>'}</div>`;
    document.body.append(d);d.showModal();d.querySelector('.fc-close').onclick=()=>d.remove();d.addEventListener('cancel',()=>d.remove());
    d.querySelectorAll('[data-extra-select]').forEach(b=>b.onclick=()=>{d.remove();extraSummon(b.dataset.extraSelect);});
  }
  function extraSummon(id,restored=null){
    if(!state||busy||state.pending||state.side||state.winner!==null||!state.players[0].extra.includes(id))return;
    const c=R.cards[id],req=R.sacrificeRequirements(c),pool=R.sacrificeCandidates(state,c),total=Object.values(req).reduce((a,b)=>a+b,0);
    let phase=restored?.phase==='sacrifices'?'sacrifices':'details',ids=Array.isArray(restored?.ids)?[...new Set(restored.ids)].filter(id=>pool.some(u=>u.id===id)):[],anchor=restored?.anchor||null;
    let entryCard=restored?.entryCard||R.entryOptions(c)[0]?.id;
    const d=document.createElement('dialog');d.className='fc-library fc-extra-dialog';
    const persist=()=>{state.ui={...state.ui,extraSummon:{card:id,phase,ids:[...ids],anchor,entryCard}};save();};
    const close=()=>{if(state?.ui)delete state.ui.extraSummon;save();d.remove();};
    const draw=()=>{
      const focused=d.querySelector('[data-sacrifice]:focus')?.dataset.sacrifice;
      const enough=c.sacrificeCost||c.sacrificeAdjacent?pool.some(u=>R.formation(state,c,u)):Object.entries(req).every(([troop,n])=>pool.filter(u=>u.troop===troop).length>=n);
      d.innerHTML=`<button class="fc-close">取消召唤</button><h2>${escape(c.name)} · ${phase==='details'?'额外召唤':'选择祭品'}</h2><p>无需摆阵型；新召唤单位也能作祭品。仅献祭你选中的单位，不额外支付费用。</p><p class="fc-sacrifice-requirements">${Object.entries(req).map(([troop,n])=>`${troop}：${phase==='details'?pool.filter(u=>u.troop===troop).length:ids.filter(id=>R.get(state,id)?.troop===troop).length} / ${n}${phase==='details'?' 可选':''}`).join(' · ')}</p>${phase==='details'?`${cardHTML(c)}<button id="fc-extra-summon" ${enough?'':'disabled'}>召唤 · 选择祭品</button>${enough?'':'<p>场上祭品不足，需满足祭品条件后召唤。</p>'}`:`<div class="fc-list fc-sacrifice-list">${pool.map(u=>`<article><button data-sacrifice="${u.id}" class="${ids.includes(u.id)?'selected':''}" aria-pressed="${ids.includes(u.id)}">${artHTML(u.card)}<b>${escape(u.name)}</b><small>${u.troop} · ${tokens(u.cost||0)} · ${String.fromCharCode(65+u.x)}${u.z+1} · 生命 ${u.hp}</small><span>${ids.includes(u.id)?'已选祭品':'选择祭品'}</span></button></article>`).join('')}</div><div class="fc-extra-footer"><p role="status">已选 ${ids.length} / ${total} 名祭品。未选中的单位会保留。</p><label>召唤落点 <select id="fc-extra-anchor">${ids.map(id=>{const u=R.get(state,id);return `<option value="${id}" ${id===anchor?'selected':''}>${String.fromCharCode(65+u.x)}${u.z+1} · ${escape(u.name)}</option>`;}).join('')||'<option value="">先选择祭品</option>'}</select></label><div><button id="fc-extra-clear">清空祭品</button><button id="fc-extra-confirm" ${R.sacrifices(state,c,ids)?'':'disabled'}>确认召唤 ${escape(c.name)}</button></div></div>`}`;
      d.querySelector('.fc-close').onclick=close;
      if(c.sacrificeAdjacent)d.querySelector('h2').nextElementSibling.textContent='选择两名彼此上下左右相邻的己方步兵献祭；新召唤单位也可作祭品，在任一祭品格召唤。';
      if(c.entryNames?.length&&phase==='sacrifices'){
        const options=R.entryOptions(c),label=document.createElement('label');label.textContent='入场加入手牌 ';
        const select=document.createElement('select');select.id='fc-entry-card';select.innerHTML=options.map(v=>`<option value="${v.id}" ${v.id===entryCard?'selected':''}>${escape(v.name)}</option>`).join('');label.append(select);d.querySelector('.fc-extra-footer').prepend(label);
        select.onchange=()=>{entryCard=select.value;persist();};
      }
      if(c.sacrificeCost){
        d.querySelector('.fc-sacrifice-requirements').innerHTML=`己方${c.troop}祭品费用：${tokens(ids.reduce((n,id)=>n+(R.get(state,id)?.cost||0),0),'尚未选择')} / ${tokens(c.sacrificeCost)}`;
        const status=d.querySelector('[role=status]');if(status)status.textContent=`已选${ids.length}名；费用总和必须恰好为${c.sacrificeCost}。`;
      }
      const summon=d.querySelector('#fc-extra-summon');if(summon)summon.onclick=()=>{phase='sacrifices';persist();draw();};
      d.querySelectorAll('[data-sacrifice]').forEach(b=>b.onclick=()=>{
        const unit=R.get(state,b.dataset.sacrifice);
        if(ids.includes(unit.id))ids=ids.filter(id=>id!==unit.id);
        else if(c.sacrificeCost?ids.reduce((n,id)=>n+(R.get(state,id)?.cost||0),0)+(unit.cost||0)<=c.sacrificeCost:ids.filter(id=>R.get(state,id)?.troop===unit.troop).length<req[unit.troop])ids.push(unit.id);
        if(!ids.includes(anchor))anchor=ids[0]||null;
        persist();draw();
      });
      const select=d.querySelector('#fc-extra-anchor');if(select)select.onchange=()=>{anchor=select.value;persist();};
      const clear=d.querySelector('#fc-extra-clear');if(clear)clear.onclick=()=>{ids=[];anchor=null;persist();draw();};
      const confirm=d.querySelector('#fc-extra-confirm');if(confirm)confirm.onclick=()=>{
        const members=R.sacrifices(state,c,ids),u=R.get(state,anchor||ids[0]);if(!members||!u||!ids.includes(u.id))return;
        const action={type:'extra',card:id,sacrifices:[...ids],target:{id:u.id,x:u.x,z:u.z},...(entryCard?{entryCard}:{})};
        close();execute(action);
      };
      if(focused)d.querySelector(`[data-sacrifice="${CSS.escape(focused)}"]`)?.focus({preventScroll:true});
    };
    d.addEventListener('cancel',e=>{e.preventDefault();close();});
    d.addEventListener('keydown',e=>{if(e.repeat&&(e.key==='Enter'||e.key===' '))e.preventDefault();},true);
    draw();document.body.append(d);d.showModal();persist();
  }
  let monitorTimer=null,monitorSending=false;
  function sendLiveReport(){
    if(!state||!['127.0.0.1','localhost'].includes(location.hostname))return;
    if(monitorSending){clearTimeout(monitorTimer);monitorTimer=setTimeout(sendLiveReport,150);return;}
    if(!state.monitorId)state.monitorId=crypto.randomUUID?.()||`battle-${Date.now()}`;
    const snapshot={session:state.monitorId,turn:state.turn,side:state.side,winner:state.winner,
      decks:state.players.map(p=>R.deck(p.deckId)?.name||p.deckId),baseHp:state.bases.map(b=>b.hp),
      difficulty:state.aiDifficulty||aiDifficulty,aiRevision:R.aiRevision,log:state.log,
      units:state.units,structures:state.structures};
    monitorSending=true;
    fetch('http://127.0.0.1:8766/battle',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify(snapshot),signal:AbortSignal.timeout(2000)}).catch(()=>{}).finally(()=>{monitorSending=false;});
  }
  function save(){try{if(!state.monitorId)state.monitorId=crypto.randomUUID?.()||`battle-${Date.now()}`;const c=choice?.type==='play'&&R.cards[state.players[0].hand[choice.index]];if(c?.id==='trap'||c?.launch||c?.effect==='barriers')state.cardChoice={index:choice.index,targets:R.copy(choice.targets||[])};else delete state.cardChoice;saveOK=FormationStorage.set(storage,JSON.stringify(state));}catch(e){saveOK=false;}
    clearTimeout(monitorTimer);monitorTimer=setTimeout(sendLiveReport,150);
  }
  function preview(id){
    const c=R.cards[id];if(!c)return;
    const d=document.createElement('dialog');d.className='fc-library fc-preview';
    d.innerHTML=`<button class="fc-close">返回</button><h2>${escape(c.name)}</h2>${cardHTML(c)}<p>仅查看牌面，不出牌、不支付费用。</p>`;
    document.body.append(d);d.showModal();d.querySelector('button').onclick=()=>d.remove();
    d.addEventListener('cancel',()=>d.remove());
  }
  function history(){
    const report=R.copy(state),logs=report.log.slice(),d=document.createElement('dialog');d.className='fc-library fc-history';
    const kinds=[...new Set(logs.map(l=>l.kind||'结算'))];
    d.innerHTML=`<button class="fc-close">返回棋盘</button><h2>完整战报 · ${logs.length} 条</h2><div class="fc-history-controls"><label>搜索战报<input id="fc-history-search" type="search" placeholder="卡名、坐标或效果" autocomplete="off"></label><label>行动方<select id="fc-history-side"><option value="">双方</option><option value="0">我方</option><option value="1">敌方</option></select></label><label>记录类型<select id="fc-history-kind"><option value="">全部类型</option>${kinds.map(k=>`<option value="${escape(k)}">${escape(k)}</option>`).join('')}</select></label></div><p id="fc-history-count" role="status" aria-live="polite"></p><div class="fc-history-list"></div><button id="fc-history-earlier">查看更早记录</button>`;
    let limit=100;
    const draw=()=>{
      const text=d.querySelector('input').value.trim().toLocaleLowerCase(),side=d.querySelector('#fc-history-side').value,kind=d.querySelector('#fc-history-kind').value;
      const matches=logs.filter(l=>(side===''||String(l.side)===side)&&(!kind||(l.kind||'结算')===kind)&&(!text||`第 ${l.turn} 回合 ${l.side?'敌方':'我方'} ${l.kind||'结算'} ${l.text}`.toLocaleLowerCase().includes(text)));
      const entries=matches.slice(-limit);
      d.querySelector('#fc-history-count').textContent=`匹配 ${matches.length} 条，显示最近 ${entries.length} 条（本局共 ${logs.length} 条）`;
      d.querySelector('.fc-history-list').innerHTML=entries.length?entries.map(l=>`<p><small>第 ${l.turn} 回合 · ${l.side?'敌方':'我方'} · ${escape(l.kind||'结算')}</small><br>${safeFee(l.text)}</p>`).join(''):'<p>没有符合条件的记录。可清空搜索或切换筛选。</p>';
      d.querySelector('#fc-history-earlier').hidden=matches.length<=limit;
    };
    d.querySelectorAll('input,select').forEach(e=>e.addEventListener(e.tagName==='INPUT'?'input':'change',()=>{limit=100;draw();}));
    d.querySelector('#fc-history-earlier').onclick=()=>{limit+=100;draw();};
    const download=document.createElement('button');download.id='fc-history-download';download.textContent='下载完整战报';
    d.querySelector('h2').after(download);
    download.onclick=()=>{
      const names=report.players.map(p=>R.deck(p.deckId)?.name||p.deckId),now=new Date();
      const stamp=now.toISOString().replace(/[:.]/g,'-');
      const outcome=report.winner===null?'进行中':`${report.winner?'敌方':'我方'}获胜`;
      const lines=['# 托尼生2 · 完整战报','',`导出时间：${now.toLocaleString('zh-CN')}`,`我方：${names[0]}`,`敌方：${names[1]}`,`当前：第 ${report.turn} 回合 · ${report.side?'敌方':'我方'}行动 · ${outcome}`,`基地生命：我方 ${report.bases[0].hp} / 敌方 ${report.bases[1].hp}`,`随机种子状态：${report.seed}`,`规则版本：${report.rulesRevision||0}`,`导出时 AI 版本：${R.aiRevision}`,`导出时 AI 难度：${R.difficulties.find(d=>d.id===(report.aiDifficulty||aiDifficulty))?.name||report.aiDifficulty||aiDifficulty}`,`记录总数：${logs.length}`,'','## 对局记录',''];
      logs.forEach((l,i)=>lines.push(`${i+1}. 第 ${l.turn} 回合 · ${l.side?'敌方':'我方'} · ${l.kind||'结算'}：${l.text}`));
      const url=URL.createObjectURL(new Blob(['\uFEFF'+lines.join('\n')+'\n'],{type:'text/markdown;charset=utf-8'})),a=document.createElement('a');
      a.href=url;a.download=`托尼生2-战报-${stamp}.md`;document.body.append(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    };
    d.querySelector('.fc-close').onclick=()=>d.remove();d.addEventListener('cancel',()=>d.remove());
    draw();document.body.append(d);d.showModal();
  }
  function scheduleAI(){
    clearTimeout(aiTimer);
    if(state?.side===1&&state.winner===null&&!busy&&!state.pending&&!document.hidden&&!document.querySelector('dialog[open]'))aiTimer=setTimeout(()=>execute(R.ai(state)),950);
  }
  function pendingDialog(){
    if(!state?.pending||document.querySelector('.fc-confirm'))return;
    const pending=state.pending,d=document.createElement('dialog'),desc=pending.description;
    if(['produce','produceAll'].includes(pending.action.type)||skippedEffects.has(effectKey(pending))){queueMicrotask(()=>settlePending(pending));return;}
    d.className='fc-library fc-confirm fc-preview';
    d.innerHTML=`<p class="fc-kicker">效果待确认 · 尚未结算</p><h2>${escape(desc.name)}</h2>${desc.card?artHTML(desc.card,'fc-confirm-art'):''}<p>${escape(desc.source)}</p><p><b>公开目标：</b>${escape(desc.target)}</p><p>${safeFee(desc.text)}</p><p>支付 ${tokens(desc.cost)}${pending.action.type==='extra'?'；献祭指定祭品':''}</p><p>确定后才更新棋盘与费用。“下次不再提醒”仅对同一种效果生效。</p><div class="fc-confirm-actions"><button id="fc-confirm-effect">确定</button><button id="fc-confirm-skip">确定，下次不再提醒</button></div>`;
    document.body.append(d);d.addEventListener('cancel',e=>e.preventDefault());
    d.addEventListener('keydown',e=>{if(e.repeat&&(e.key==='Enter'||e.key===' ')){e.preventDefault();e.stopPropagation();}},true);
    d.showModal();
    $('#fc-confirm-effect').onclick=()=>settlePending(pending,false,d);
    $('#fc-confirm-skip').onclick=()=>settlePending(pending,true,d);
  }
  function updateTargets(){
    available=[];
    if(!state||state.side||state.winner!==null||state.pending||busy)return;
    if(choice){const c=R.cards[choice.card||state.players[0].hand[choice.index]];if(c)available=R.targets(state,c);}
    else {const u=R.get(state,selected);if(u)available=mode==='skill'?R.skillTargets(state,u).map(t=>({...t,action:'skill',target:true})):[...R.paths(state,u).map(t=>({...t,action:'move'})),...R.attackRange(state,u).map(t=>({...t,action:'attack'}))];}
  }
  function render(){
    if(!state)return;updateTargets();const shown=visualState||state,p=shown.players[0],u=R.get(shown,selected),c=choice&&R.cards[choice.card||p.hand[choice.index]];
    const oldHandScroll=$('.fc-cards')?.scrollLeft||0,inspection=c?.id||u?.id||'',oldSideScroll=root.dataset.inspection===inspection?$('.fc-sidebar')?.scrollTop||0:0;
    const details=new Map([...root.querySelectorAll('.fc-sidebar>details')].map(e=>[e.querySelector('summary')?.textContent,e.open]));
    const active=document.activeElement;
    const focusSelector=root.contains(active)?active.id?'#'+CSS.escape(active.id):['data-card','data-extra','data-preview','data-inspect-unit'].filter(k=>active.hasAttribute(k)).map(k=>`[${k}="${CSS.escape(active.getAttribute(k))}"]`)[0]:null;
    const usability=new Map();
    for(const id of p.hand)if(!usability.has(id)){
      const card=R.cards[id],ready=!busy&&!state.pending&&shown.side===0&&shown.winner===null&&R.targets(shown,card).length>0;
      const text=busy?'演出中':state.pending?'等待确认':shown.side?'敌方回合':shown.winner!==null?'已结束':p.energy<R.playCost(card)?'缺费用':ready?card.allianceSummon?'可免费部署':({'单位':'可部署','设施':'可建造','法术':'可发动','装备':'可装备','地':'可改造'})[card.type]:'无目标';
      usability.set(id,{ready,text});
    }
    document.body.classList.toggle('formation-board-max',maximumBoard);document.body.classList.toggle('formation-panel-open',panelExpanded);
    root.innerHTML=`<header class="fc-top"><div><small>ISLAND TACTICS</small><strong>${escape(R.deck(p.deckId).name)}</strong></div><div class="fc-bases">${[0,1].map(side=>`<span data-side="${side}"><small>${side?'敌方':'我方'}基地</small><b>${shown.bases[side].hp}</b><em> / 20</em><i style="--life:${shown.bases[side].hp/20*100}%"></i></span>`).join('')}</div><div class="fc-round"><small>TURN ${state.turn.toString().padStart(2,'0')}</small><b>${state.winner!==null?'对战结束':state.side?'敌方行动':'我方行动'}</b></div><div class="fc-tools"><button id="fc-board-max" aria-pressed="${maximumBoard}">${maximumBoard?'展开手牌':'最大棋盘'}</button><button id="fc-panel" aria-expanded="${panelExpanded}">${panelExpanded?'收起详情':'对局详情'}</button><button id="fc-reset">复位</button><button id="fc-new">换预组</button><button id="fc-library">牌表</button><button id="fc-audio">${audio.enabled?'音效开':'音效关'}</button><label class="fc-volume" title="音效音量"><span>音量</span><input id="fc-volume" type="range" min="0" max="1" step=".05" value="${audio.volume}" aria-label="音效音量"></label><button id="fc-motion">${reduced?'减少动态':'完整动态'}</button></div></header>
      <aside class="fc-sidebar"><p class="fc-kicker">${c?c.type:u?u.side?'敌方公开单位':'我方单位':'CARD INFORMATION'}</p>${(c||u?.card)?artHTML(c?.id||u.card,'fc-inspect-art'):'<div class="fc-inspect-empty"><span>◇</span><small>选择卡牌 · 查看详情</small></div>'}<h2>${state.winner!==null?(state.winner===0?'胜利':'败北'):c?escape(c.name):u?escape(u.name):'构筑你的阵地'}</h2><p>${state.winner!==null?'基地已被摧毁，本局结束。':c?safeFee(c.text):u?`生命 ${u.hp}/${u.maxHp} · 攻击 ${R.attackValue(u)} · 射程 ${R.range(state,u)}${u.defense?` · 防御 ${u.defense}`:''}<br>${u.sleep?'新召唤：下次己方回合才能行动':`移动${u.moved?'已用':'可用'} / 攻击${u.attacked?'已用':'可用'}`}${u.card?'<br>'+safeFee(R.cards[u.card].text):''}`:'点击友军，再点绿色格移动、点红色范围内的敌军攻击。'}</p>
      ${u&&!c&&u.side===0?`<div class="fc-range-legend"><span><i class="fc-green"></i>移动范围</span><span><i class="fc-red"></i>攻击范围</span></div><div class="fc-actions">${u.skill?`<button id="fc-skill" ${!R.skillTargets(state,u).length?'disabled':''}>${u.skill==='extraShot'?'额外射击':'特技'} ${tokens(R.skillCost(u))}${u.skillUsed?' / 已用':''}</button>`:''}${u.produce?`<button id="fc-produce" ${!R.canProduce(state,u)?'disabled':''}>${u.produced?'本回合已产费':'产生 '+tokens(u.produce)}</button>`:''}</div>`:''}
      ${u?`<p class="fc-status">${(u.equipment||[]).map(id=>`<button data-preview="${id}">${escape(R.cards[id].name)}</button>`).join('')}${u.bonusMove?`额外移动 +${u.bonusMove} · 本回合`:''}${u.bonusAtk?` · 攻击 +${u.bonusAtk}（本回合）`:''}${u.bonusRange?` · 范围 +${u.bonusRange}（本回合）`:''}${u.skill?` · 特技${u.skillUsed?'已用':'未用'}`:''}${u.card?`<button data-preview="${u.card}">看大图</button>`:''}</p>`:''}
      <p class="fc-notice" role="status">${safeFee(notice)}</p>${c?`<p class="fc-cost-comparison">所需 ${tokens(c.cost||0)} / 持有 ${tokens(p.energy,'暂无')}</p>`:''}<button id="fc-cancel">取消选择</button>
      <button id="fc-history">完整战报</button><button id="fc-keyboard" aria-label="键盘棋盘，方向键选格，回车操作，P看牌">键盘棋盘</button><p class="fc-ready">可移动 ${state.units.filter(v=>v.side===state.side&&R.paths(state,v).length).length} · 可攻击 ${[...state.units,...state.structures].filter(v=>v.side===state.side&&R.entities(state).some(t=>R.canAttack(state,v,t))).length} · 产费设施 ${state.structures.filter(v=>R.canProduce(state,v)).length}</p>
      <h3>额外卡组</h3>${p.extra.map(id=>`<button class="fc-extra ${choice?.card===id?'selected':''}" data-extra="${id}" title="${R.cards[id].text}">${R.cards[id].name}<small>${R.cards[id].text}</small></button>`).join('')}
      <div class="fc-active"><h3>双方持续状态</h3>${[0,1].map(side=>`<p><b>${side?'敌方':'我方'}</b> ${state.units.filter(v=>v.side===side&&(v.equipment?.length||v.bonusMove)).map(v=>`${escape(v.name)} ${String.fromCharCode(65+v.x)}${v.z+1}：${(v.equipment||[]).map(id=>escape(R.cards[id].name)).join('、')}${v.bonusMove?' 移动+'+v.bonusMove+'（本回合）':''}`).join('；')||'无单位附加状态'}</p>`).join('')}<p>地形 ${state.terrain.flatMap((t,i)=>t.type!=='plain'?[`${t.owner?'敌':'我'}${String.fromCharCode(65+i%6)}${Math.floor(i/6)+1} ${({grass:'草地',road:'道路',ridge:'高地',mud:'泥地'})[t.type]}`]:[]).join('；')||'未改造'}</p></div>
      <details><summary>规则与操作</summary><p>供能井生命6，产生 ${tokens(1)}，特技消耗 ${tokens(1)}。每回合最多打出一张供能井；每座设施每回合只产一次，己方回合开始先清零剩余费用，再自动产费。费用保留整个对方回合，新设施可一键产费。单位装备数量不限。绊马索一次可选择1～3处，全場最多6处，选好后确认布置。单位没有等级。基地生命 20，降到 0 即胜。每回合抽 3 张，牌库不重洗。单位在后两排或己方前哨旁召唤；新单位下次己方回合行动。点击单位直接显示绿色移动范围、红色攻击范围，移动与攻击各一次。攻击范围按横纵格数之和计算，范围2可打斜对角。视线连接格子中心，穿过格子内部则检查阻挡；擦单侧格角可通过，两侧均阻挡则不能穿角。弓兵可穿过己方单位，所有攻击者可穿过己方壁垒，绊索不挡射线；敌军、其他设施和基地仍阻挡。同格哨站保护单位，须先攻击哨站。额外召唤只需选齐卡面要求的祭品，无需阵型，可在任一所选祭品格召唤。</p><p>镜头自动适配棋盘；最大棋盘进一步腾出场地。右下方按钮逐条执行敌方行动，每一步都保留战报。</p></details>
      <details open><summary>战报</summary><div class="fc-log">${shown.log.slice(-10).reverse().map(l=>`<p><small>${l.turn}</small> ${safeFee(l.text)}</p>`).join('')}</div></details></aside>
      <section class="fc-hand"><div class="fc-handhead"><div class="fc-energy"><strong>费用</strong>${tokens(p.energy,'暂无 token')}</div><strong>手牌 ${p.hand.length}</strong><span class="fc-pilecounts">牌库 ${p.deck.length} / 已用牌 ${p.discard.length} · 敌方手牌 ${shown.players[1].hand.length}</span><button id="fc-piles">牌堆</button><div class="fc-turn"><strong>${busy?'正在演出…':state.winner!==null?'对战结束':state.pending?'效果待确认':state.side?(auto?'敌方行动中':'敌方已暂停'):'我方行动'}</strong>${state.side?`<button id="fc-auto" ${state.winner!==null?'disabled':''}>${auto?'暂停敌方':'恢复自动'}</button>`:''}<button id="fc-end" ${state.winner!==null||busy||state.pending?'disabled':''}>${state.side?'下一步':'结束回合 →'}</button></div></div><div class="fc-cards">${p.hand.map((id,i)=>`<article class="fc-card-wrap"><button class="fc-card ${choice?.index===i?'selected':''}" data-card="${i}" data-ready="${usability.get(id).ready}" title="${escape(R.cards[id].name+' · '+usability.get(id).text)}" ${state.side||state.winner!==null||busy?'disabled':''}>${cardHTML(R.cards[id])}<span class="fc-availability">${usability.get(id).text}</span></button><button class="fc-preview-button" data-preview="${id}">看大图</button></article>`).join('')||'<p>手中没有牌。仍可操作场上单位。</p>'}</div></section>
      <div class="fc-effect-rails">${[0,1].map(side=>{
        const effects=shown.units.filter(v=>v.side===side&&(v.equipment?.length||v.bonusMove));
        return effects.length?`<section class="fc-effect-rail" data-side="${side}"><h3>${side?'敌方':'我方'}持续效果</h3>${effects.map(v=>`<button data-inspect-unit="${v.id}">${artHTML(v.card,'fc-effect-art')}<span><b>${escape(v.name)} · ${String.fromCharCode(65+v.x)}${v.z+1}</b><small>${v.equipment.map(id=>escape(R.cards[id].name)).join(' / ')}${v.bonusMove?` 移动 +${v.bonusMove} · 本回合`:''}</small></span></button>`).join('')}</section>`:'';
      }).join('')}<section class="fc-opponent-public"><span>敌方费用</span>${tokens(shown.players[1].energy,'暂无')}<small>手牌 ${shown.players[1].hand.length} · 牌库 ${shown.players[1].deck.length}</small></section></div><p class="fc-latest" aria-live="polite">${safeFee(notice)}</p>`;
    $('#fc-new').onclick=()=>{epoch++;auto=false;clearTimeout(aiTimer);busy=false;visualState=null;tweens=[];fx.reset();world.clearEntities();document.querySelectorAll('.fc-float,.fc-projectile,.fc-impact').forEach(el=>el.remove());labels.forEach(el=>el.remove());labels.clear();state=null;choice=null;selected=null;chooser();};
    const editorButton=document.createElement('button');editorButton.id='fc-editor';editorButton.textContent='卡组编辑';editorButton.disabled=busy||!!state.pending;editorButton.onclick=()=>FormationEditor.open({onClose:render});$('.fc-tools').append(editorButton);
    if(u&&!c&&u.side===0){$('.fc-actions').insertAdjacentHTML('beforeend',equipmentButtons(u));bindEquipment($('.fc-actions'),u);}
    root.querySelectorAll('img').forEach(img=>{if(img.getAttribute('src')==='undefined')img.remove();});
    if(p.extra.length===0){root.querySelector('.fc-sidebar>h3')?.remove();}
    const rulesText=root.querySelector('.fc-sidebar>details>p');
    if(R.deck(p.deckId).designed)rulesText.textContent='地4体力，每回合产费一次，每回合限打出一张；费用保留到己方回合开始，先清零再自动产费，新地可一键产费。单位在后两排召唤，步兵也可在己方弹射块召唤并立即行动。每名步兵每回合只弹射一次，移动+2。每名单位装备数量不限。防御后正数伤害至少为1。炮杖每回合选择一次，神刀可反复支付。每回合抽3张，过滤抽卡查看牌库顶3张选1张加入手牌，其余两张洗回牌库。';
    if(p.deckId==='silica')rulesText.textContent='地4血、产1费，每回合限打出一张，开局不送地；费用保留到己方回合开始，先清零再自动产费，新地可一键产费。单位装备数量不限。每回合抽3张，全队普通攻击最多3次，各单位最多一次。相邻按上下左右己方弓兵计算。同盟弓兵只能在相邻至少两名己方弓兵的空格免费召唤。壁垒在己方半场设置，每次新建5血或当前及最大生命+5，可重复点同格加高；己方射线可穿过，敌方不可。哨站保护同格单位并使其范围+1，单位可自由进出。毒弓命中单位加3层中毒，目标自己的回合开始掉1血并消耗1层。大风向敌方后场推退3格，阻挡即停。西莉卡献祭弓兵印刷费用合计恰好3，在祭品格召唤；可重复支付2费，西莉卡额外弓箭攻击一次，结算装备中毒，不占全队普通攻击额度。';
    rulesText.textContent+=' 所有远程攻击沿攻击者与目标之间的直线检查，可以斜向，不能拐弯或绕行。横向格数加纵向格数不超过射程；途中敌方单位和设施阻挡，己方单位和设施不阻挡。同格哨站仍需先打哨站。';
    $('#fc-reset').onclick=()=>world.resetCamera();$('#fc-library').onclick=library;
    const difficultyButton=document.createElement('button');difficultyButton.id='fc-difficulty';
    difficultyButton.textContent=`AI · ${difficultyInfo().name}`;
    difficultyButton.title=`${enemyStrategy()}。${difficultyInfo().text}`;difficultyButton.onclick=difficultyDialog;
    $('.fc-opponent-public').append(difficultyButton);
    const ownBudget=document.createElement('span');ownBudget.className='fc-attack-budget';ownBudget.dataset.side='0';
    ownBudget.textContent=`我方攻击剩余 ${R.attacksRemaining(shown,0)} / ${R.attackLimit}`;
    $('.fc-energy').after(ownBudget);
    const produceAll=document.createElement('button');produceAll.id='fc-produce-all';produceAll.textContent='一键产费';
    produceAll.title='己方回合开始自动产费；新设施可在此一次性产费，每座每回合一次。费用仅在己方下回合开始清零。';
    produceAll.disabled=!!(busy||state.pending||state.side||state.winner!==null||!state.structures.some(v=>R.canProduce(state,v)));
    produceAll.onclick=()=>execute({type:'produceAll'});$('.fc-energy').after(produceAll);
    const enemyBudget=document.createElement('small');enemyBudget.className='fc-attack-budget';enemyBudget.dataset.side='1';
    enemyBudget.textContent=`敌方攻击剩余 ${R.attacksRemaining(shown,1)} / ${R.attackLimit}`;
    $('.fc-opponent-public').append(enemyBudget);
    const ruleHelp=document.createElement('p');ruleHelp.textContent='棋盘为 6 列 × 6 行，各占三行；单位默认在后两行召唤。每位玩家每回合普通攻击最多 3 次，单位和箭塔共用次数，各单位仍只能攻击一次；特技和法术依各自规则结算。自己的下一回合开始时恢复 3 次攻击。';
    root.querySelector('.fc-sidebar>details')?.append(ruleHelp);
    $('#fc-board-max').onclick=()=>{maximumBoard=!maximumBoard;FormationStorage.set('formation-board-max',maximumBoard?'yes':'no');panelExpanded=false;render();$('#fc-board-max')?.focus();};
    $('#fc-panel').onclick=()=>{panelExpanded=!panelExpanded;render();$('#fc-panel')?.focus();};
    $('#fc-audio').onclick=()=>{audio.enabled?audio.disable():audio.enable();render();};
    $('#fc-volume').oninput=e=>audio.setVolume(+e.target.value);
    $('#fc-motion').onclick=()=>{reduced=!reduced;world.reduced=reduced;FormationStorage.set('formation-motion',reduced?'reduced':'full');render();};
    $('#fc-history').onclick=history;
    const extraButton=document.createElement('button');extraButton.id='fc-extras';extraButton.textContent='额外卡组';extraButton.disabled=!!(busy||state.pending||state.side||state.winner!==null);extraButton.onclick=extraLibrary;$('#fc-piles').after(extraButton);
    if(!state.side)for(const a of R.graveActions(state)){
      const recover=document.createElement('button');recover.textContent='回收步兵置换 '+ '◆';recover.disabled=busy||!!state.pending;
      recover.onclick=()=>execute(a);$('#fc-piles').after(recover);
    }
    if(state.players[0].banished?.length){const exile=document.createElement('small');exile.textContent=`除外 ${state.players[0].banished.length} 张`;$('#fc-piles').after(exile);}
    root.querySelectorAll('[data-card]').forEach(b=>{if(p.handExile?.[+b.dataset.card])b.insertAdjacentHTML('beforeend','<small>再次使用后除外</small>');});
    if(R.canRedraw(state,0)){
      const redraw=document.createElement('button');redraw.id='fc-redraw';redraw.textContent='开局重抽一次';redraw.disabled=busy||!!state.pending;
      redraw.title='原手牌洗回牌库，重新随机抽3张；首次行动后不可使用。';redraw.onclick=()=>execute({type:'redraw'});$('.fc-handhead').append(redraw);
    }
    const resetEffects=document.createElement('button');resetEffects.id='fc-effect-reminders';resetEffects.textContent='恢复所有效果提醒';resetEffects.disabled=!skippedEffects.size;
    resetEffects.onclick=()=>{skippedEffects.clear();FormationStorage.set('formation-skipped-effects','[]');notice='已恢复所有效果提醒；敌方产费仍直接结算。';render();};
    root.querySelector('.fc-sidebar>details')?.append(resetEffects);
    $('#fc-keyboard').onkeydown=e=>{
      if(e.key.startsWith('Arrow')){e.preventDefault();keyboardCell.x=Math.max(0,Math.min(R.board.width-1,keyboardCell.x+(e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0)));keyboardCell.z=Math.max(0,Math.min(R.board.height-1,keyboardCell.z+(e.key==='ArrowDown'?1:e.key==='ArrowUp'?-1:0)));const target=R.entities(state).find(u=>u.x===keyboardCell.x&&u.z===keyboardCell.z);$('#fc-keyboard').textContent=`${String.fromCharCode(65+keyboardCell.x)}${keyboardCell.z+1} ${target?.name||'空格'}`;}
      if(e.key==='Enter'||e.key===' '){e.preventDefault();pick(keyboardCell);$('#fc-keyboard')?.focus();}
      if(e.key.toLowerCase()==='p'){const u=R.entities(state).find(u=>u.x===keyboardCell.x&&u.z===keyboardCell.z);if(u?.card)preview(u.card);}
    };
    root.querySelectorAll('[data-preview]').forEach(b=>b.onclick=()=>preview(b.dataset.preview));
    root.querySelectorAll('[data-inspect-unit]').forEach(b=>b.onclick=()=>pick({id:b.dataset.inspectUnit}));
    $('#fc-auto')?.remove();
    if(state.side)$('#fc-end')?.remove();
    const turnStatus=root.querySelector('.fc-turn > strong');
    if(turnStatus&&state.side&&!busy&&!state.pending&&state.winner===null)turnStatus.textContent='敌方自动行动中';
    if(state.side&&!busy&&!state.pending)scheduleAI();
    $('#fc-cancel').onclick=()=>{choice=null;selected=null;save();render();};
    if($('#fc-skill'))$('#fc-skill').onclick=()=>activateSkill(u);
    if($('#fc-produce'))$('#fc-produce').onclick=()=>execute({type:'produce',id:u.id});
    if($('#fc-end'))$('#fc-end').onclick=()=>{choice=null;selected=null;execute({type:'end'});};
    root.querySelectorAll('[data-card]').forEach(b=>b.onclick=()=>{audio.select();const i=+b.dataset.card;if(R.cards[p.hand[i]].effect==='filter'){chooseFilter(i);return;}if(R.cards[p.hand[i]].effect==='infantryBuff'){execute({type:'play',index:i,target:state.bases[0]});return;}choice={type:'play',index:i};selected=null;notice=R.cards[p.hand[i]].effect==='infantrySwap'?'依次点击两名己方步兵，交换位置。':p.energy<R.playCost(R.cards[p.hand[i]])?'费用不足，可点击一键产费使用新设施。':R.targets(state,R.cards[p.hand[i]]).length?'点击高亮地格或目标。':'当前没有合法目标，先满足卡牌条件。';save();render();});
    root.querySelectorAll('[data-extra]').forEach(b=>b.onclick=()=>extraSummon(b.dataset.extra));
    $('#fc-piles').onclick=()=>{const d=document.createElement('dialog');d.className='fc-library';d.innerHTML=`<button>关闭</button><h2>我方牌堆 · 仅查看</h2><p>按牌名排列，不展示牌库顺序；本游戏没有检索取牌规则。</p>${['deck','discard'].map((k,i)=>`<h3>${i?'已用牌':'牌库'} · ${p[k].length}</h3><div class="fc-list">${Object.entries(p[k].reduce((a,id)=>(a[id]=(a[id]||0)+1,a),{})).sort(([a],[b])=>R.cards[a].name.localeCompare(R.cards[b].name,'zh')).map(([id,n])=>`<article>${cardHTML(R.cards[id])}<b>${i?'已用牌':'牌库'} ×${n}</b><button data-preview="${id}">看大图</button></article>`).join('')||'空'}</div>`).join('')}`;document.body.append(d);d.showModal();d.querySelector('button').onclick=()=>d.remove();d.querySelectorAll('[data-preview]').forEach(b=>b.onclick=()=>preview(b.dataset.preview));d.addEventListener('cancel',()=>d.remove());};
    if(busy)root.querySelectorAll('#fc-new,#fc-cancel,#fc-skill,#fc-produce,#fc-motion,#fc-board-max,[data-extra]').forEach(b=>b.disabled=true);
    const rect=world.canvas.getBoundingClientRect(),size=`${rect.width},${rect.height}`;if(size!==layoutSize){layoutSize=size;world.resize();}
    world.sync({...shown,selected});world.highlights(available,choice?'card':mode);world.activeTargets=available;
    if(u&&!c){
      const info=$('.fc-sidebar>h2')?.nextElementSibling;
      if(info){info.innerHTML=info.innerHTML.replace(/攻击 \d+/,`攻击 ${R.attackValue(u,shown)}`);if(u.poison)info.insertAdjacentHTML('beforeend',`<br>中毒 ${u.poison} 层`);if(R.protection(shown,u))info.insertAdjacentHTML('beforeend','<br>哨站保护 · 范围+1');}
    }
    root.dataset.inspection=inspection;
    if(!saveOK){const badge=document.createElement('span');badge.className='fc-save-status';badge.textContent='存档不可用';badge.title='当前对局可继续，关闭页面后进度不会保留';$('.fc-tools').prepend(badge);}
    $('.fc-cards').scrollLeft=oldHandScroll;$('.fc-sidebar').scrollTop=oldSideScroll;
    for(const e of root.querySelectorAll('.fc-sidebar>details'))if(details.has(e.querySelector('summary')?.textContent))e.open=details.get(e.querySelector('summary').textContent);
    if(focusSelector&&!document.querySelector('dialog[open]')){const target=root.querySelector(focusSelector);if(target&&!target.disabled)target.focus({preventScroll:true});}
    if((c?.id==='trap'||c?.launch||c?.effect==='barriers')&&choice){
      const controls=document.createElement('div');controls.className='fc-trap-selection';
      controls.innerHTML=`<span>${escape(c.name)}：已选 ${(choice.targets||[]).length} / ${c.launch?c.placements:Math.min(R.cards.trap.placements,R.trapCapacity(state))} 处 ${(choice.targets||[]).map(t=>String.fromCharCode(65+t.x)+(t.z+1)).join('、')}</span><button id="fc-trap-clear">清空</button><button id="fc-trap-confirm" ${c.launch?choice.targets?.length===c.placements?'':'disabled':choice.targets?.length?'':'disabled'}>确认布置</button>`;
      $('.fc-handhead').after(controls);
      if(busy){$('#fc-trap-clear').disabled=true;$('#fc-trap-confirm').disabled=true;}
      const marked=available.map(t=>({...t,chosen:choice.targets?.some(v=>v.x===t.x&&v.z===t.z)}));world.highlights(marked);
      $('#fc-trap-clear').onclick=()=>{choice.targets=[];save();render();};
      $('#fc-trap-confirm').onclick=()=>execute({type:'play',index:choice.index,target:choice.targets[0],targets:choice.targets});
      if(c.effect==='barriers'){
        controls.querySelector('span').textContent=`${c.name}：已分配 ${(choice.targets||[]).length} / ${c.placements} 次；重复点击同格可加高。${(choice.targets||[]).map(t=>String.fromCharCode(65+t.x)+(t.z+1)).join('、')}`;
        $('#fc-trap-confirm').disabled=busy||choice.targets?.length!==c.placements;
        const undo=document.createElement('button');undo.textContent='撤销一次';undo.disabled=busy||!choice.targets?.length;undo.onclick=()=>{choice.targets.pop();save();render();};controls.append(undo);
      }
      $('#fc-end').disabled=true;
    }
    pendingDialog();
    if(hovered)showHover();else hoverPanel.hidden=true;
  }
  function execute(action){
    if(!action||!state||busy||state.pending)return;
    clearTimeout(aiTimer);busy=true;
    if(state.side===0&&R.needsConfirmation(state,action)){const result=R.prepare(state,action);busy=false;if(result.ok){notice='效果待确认，棋盘与费用尚未变化。';choice=null;save();render();}else{notice=result.error;render();}return;}
    const before=R.copy(state),result=R.act(state,action);
    if(!result.ok){busy=false;notice=result.error;render();return;}
    finishAction(before,action,result);
  }
  function floating(e,text,kind){
    const pos=world.projectTile(e.x,e.z,2),el=document.createElement('div');
    el.className=`fc-float ${kind}${reduced?' fc-still':''}`;el.textContent=text;el.style.left=pos.x+'px';el.style.top=pos.y+'px';el.setAttribute('role','status');document.body.append(el);sleep(reduced?1300:1600).then(()=>el.remove());
  }
  function tween(duration,update,end=()=>{}){
    if(reduced){update(1);end();return;}
    tweens.push({start:presentationNow(),duration,update,end,epoch});
  }
  function impact(e){
    if(e.type==='heal'){fx.burst(e,{heal:true});world.portal(e,'#83efc4');audio.heal();floating(e,`＋${e.amount} · ${e.before}→${e.after}`,'heal');return;}
    if(e.armor){floating({...e,x:e.x+.28},'护甲 −'+e.armor,'armor');audio.armor();}
    const heavy=e.amount>=4||e.after===0;fx.burst(e,{armor:!!e.armor,heavy});audio.hit(heavy,(e.x-2.5)/5);world.cameraKick(heavy?.24:.12);
    if(!reduced){const stop=heavy?90:55;world.hitStop(stop);for(const t of tweens){t.start+=stop;t.freezeUntil=presentationNow()+stop;}}
    const actionEpoch=epoch;sleep(reduced?0:110).then(()=>{if(actionEpoch===epoch)floating(e,`−${e.amount}`,'damage');});
    const pos=world.projectTile(e.x,e.z,.7),ring=document.createElement('div');ring.className='fc-impact';ring.style.left=pos.x+'px';ring.style.top=pos.y+'px';document.body.append(ring);sleep(450).then(()=>ring.remove());
    const rec=world.characters.get(e.id),g=rec?.model||world.structures.get(e.id);if(!g)return;
    const original=g.position.clone();
    tween(360,t=>{g.position.x=original.x+Math.sin(t*32)*(1-t)*.17;g.position.y=original.y+Math.sin(t*Math.PI)*.08;},()=>g.position.copy(original));
  }
  async function finishAction(before,action,result){
    const run=epoch;busy=true;visualState=R.copy(before);delete visualState.pending;
    notice=action.type==='play'&&R.cards[before.players[before.side].hand[action.index]]?.effect==='filter'?`过滤抽卡：「${R.cards[before.players[before.side].deck[before.players[before.side].deck.length-1-(action.selection||0)]]?.name}」加入手牌，其余两张洗回牌库。`:`${result.description.name} → ${result.description.target}`;choice=null;mode='direct';save();render();fx.reduced=reduced;
    const events=result.events||[],move=events.find(e=>e.type==='move'),damage=events.find(e=>e.type==='damage');
    const source=(['attack','skill'].includes(action.type)?R.get(before,action.id):null)|| (action.type==='play'&&['bolt','volley'].includes(R.cards[before.players[before.side].hand[action.index]]?.effect)?before.units.find(u=>u.side===before.side&&u.troop==='弓兵'&&damage&&R.dist(u,damage)<=R.range(before,u)):null);
    const removed=events.filter(e=>e.type==='remove');
    for(const e of removed){const c=world.characters.get(e.id),g=world.structures.get(e.id);if(c)c.ghost=true;if(g)g.userData.ghost=true;}
    const card=action.type==='extra'?action.card:action.type==='play'?before.players[before.side].hand[action.index]:null;
    if(card&&action.target){audio.summon(action.type==='extra');await fx.reveal(card,action.target,{extra:action.type==='extra',side:before.side});if(run!==epoch)return;}
    if(action.type==='end'){audio.turn();fx.banner(state.side?'敌方回合':'我方回合',`第 ${state.turn} 回合 · 抽 3 张`);await sleep(reduced?120:550);if(run!==epoch)return;}
    if(move){const moves=events.filter(e=>e.type==='move');audio.whoosh((move.from.x-2.5)/5);world.playEvents(moves.map(e=>({type:'move',unit:e.id,from:e.from,path:e.path})));await sleep(reduced?30:Math.max(480,...moves.map(e=>e.path.length*250)));if(run!==epoch)return;for(const e of moves){const v=R.get(visualState,e.id);if(v){const last=e.path.at(-1);v.x=last.x;v.z=last.z;}}}
    if(damage&&!reduced){
      if(source){
        const from=world.projectTile(source.x,source.z,.5),to=world.projectTile(damage.x,damage.z,.5);
        const ranged=(source.range||0)>1||action.type==='skill'||action.type==='play';
        const rec=world.characters.get(source.id);
        if(rec){const scale=rec.model.scale.clone();tween(130,t=>rec.model.scale.copy(scale).multiplyScalar(1+Math.sin(t*Math.PI)*.1),()=>rec.model.scale.copy(scale));}
        await sleep(130);if(run!==epoch)return;audio.whoosh((source.x-2.5)/5);
        if(ranged){
          const projectile=document.createElement('i');projectile.className='fc-projectile';projectile.style.left=from.x+'px';projectile.style.top=from.y+'px';projectile.style.transform=`rotate(${Math.atan2(to.y-from.y,to.x-from.x)}rad)`;document.body.append(projectile);
          tween(280,t=>{const v=t*t;projectile.style.left=(from.x+(to.x-from.x)*v)+'px';projectile.style.top=(from.y+(to.y-from.y)*v)+'px';},()=>projectile.remove());
        }else{
          const c=world.characters.get(source.id),dir=point(damage.x,damage.z).sub(point(source.x,source.z)).normalize();
          if(c){const original=c.model.position.clone();tween(480,t=>{const l=t<.55?Math.pow(t/.55,2):Math.pow((1-t)/.45,2);c.model.position.copy(original).addScaledVector(dir,l*1.05);c.model.position.y+=l*.15;},()=>c.model.position.copy(original));}
        }
      }
      await sleep(300);if(run!==epoch)return;
    }
    visualState=R.copy(state);delete visualState.pending;render();
    for(const e of events){
      if(e.type==='damage'||e.type==='heal')impact(e);
      if(e.type==='resource'&&e.after>e.before){const facility=R.get(before,action.id)||state.bases[e.side];floating(facility,'◆'.repeat(e.after-e.before),'resource');world.portal(facility,'#e6c676');audio.resource();}
      if(e.type==='summon'){
        world.portal(e,before.side?'#e2769a':'#6fe6cf',action.type==='extra');world.cameraKick(action.type==='extra'?.16:.06);
        audio.layer({freq:120,end:45,length:.3,gain:action.type==='extra'?.3:.14});
        const rec=world.characters.get(e.id)||world.structures.get(e.id)?.userData.record;
        if(rec)tween(500,t=>{rec.model.position.y=(1-t)*1.2;rec.model.scale.setScalar(.7+t*.3);},()=>{rec.model.position.y=0;rec.model.scale.setScalar(1);});
        floating(e,action.type==='extra'?'统领降临':'入场 · 待命','resource');
      }
    }
    for(const e of removed){
      const c=world.characters.get(e.id),g=world.structures.get(e.id),object=c?.root||g;if(!object)continue;
      fx.destroy(e);
      tween(700,t=>{object.scale.setScalar(1-t*.8);if(c)c.model.rotation.z=-t*.7;},()=>{object.visible=false;world.releaseRecord(e.id);});
    }
    await sleep(reduced?180:events.length?850:280);if(run!==epoch)return;
    busy=false;visualState=null;notice=state.log.slice(before.log.length).map(l=>l.text).join('；')||'行动完成。';render();
    if(state.winner!==null){fx.banner(state.winner===0?'胜 利':'败 北','主基地已被摧毁','victory');audio.victory(state.winner===0);}
    scheduleAI();
  }
  function pick(hit){
    if(!state||busy||state.pending||state.winner!==null)return;let u=hit.id?R.get(state,hit.id):R.entities(state).find(u=>u.x===hit.x&&u.z===hit.z);
    if(u?.side===1)u=R.protection(state,u)||u;
    if(choice&&u){const match=available.find(v=>v.x===u.x&&v.z===u.z);if(match?.id)u=R.get(state,match.id);}
    const t=u?{x:u.x,z:u.z,id:u.id}:hit;
    if(state.side){if(u){selected=u.id;notice='查看公开单位状态；敌方动作仍由下方按钮控制。';render();}return;}
    if(choice&&u?.side===0&&u.produce&&!available.some(p=>p.x===t.x&&p.z===t.z)){choice=null;selected=u.id;notice='回合开始自动产费；新设施可一键产费，每座每回合一次。';save();render();return;}
    if(choice&&u?.side===0&&!available.some(p=>p.x===t.x&&p.z===t.z)){choice=null;selected=u.id;mode='direct';notice='点击绿色格直接移动，点击红色范围内的敌军直接攻击。';save();render();return;}
    if(choice){
      const card=R.cards[state.players[0].hand[choice.index]];
      if(card?.effect==='infantrySwap'){
        if(!u||u.side!==0||u.troop!=='步兵'||!state.units.includes(u)){notice='请选择己方步兵。';render();return;}
        if(!choice.first){choice.first=u.id;notice='再点击另一名己方步兵。';render();return;}
        if(choice.first===u.id){choice.first=null;notice='已取消第一个步兵，请重新选择。';render();return;}
        const first=R.get(state,choice.first);execute({type:'play',index:choice.index,target:{id:first.id,x:first.x,z:first.z},swapTarget:u.id});return;
      }
      if(card?.id==='trap'||card?.launch||card?.effect==='barriers'){
        const tiles=choice.targets||(choice.targets=[]),index=tiles.findIndex(v=>v.x===t.x&&v.z===t.z);
        if(card.effect==='barriers'){
          if(available.some(v=>v.x===t.x&&v.z===t.z)&&tiles.length<card.placements)tiles.push({x:t.x,z:t.z});
          else notice=`请在己方半场分配${card.placements}次设置；可重复点击同格，或撤销一次。`;
          save();render();return;
        }
        if(index>=0)tiles.splice(index,1);
        else if(R.targets(state,card).some(v=>v.x===t.x&&v.z===t.z)&&tiles.length<(card.launch?card.placements:Math.min(R.cards.trap.placements,R.trapCapacity(state))))tiles.push({x:t.x,z:t.z});
        else {notice=card.launch?'请选择两个不同的己方半场空格。':'请选择空格，最多布置3处，场上总计不超过6处。';render();return;}
        notice='点格可选中或取消；选好后点击确认布置。';save();render();return;
      }
      execute({...choice,target:t});return;
    }
    const active=R.get(state,selected);
    if(active&&mode==='skill'&&available.some(v=>v.id===u?.id)){execute({type:'skill',id:active.id,target:u.id});return;}
    if(active&&mode!=='skill'&&u?.card==='trap'&&u.side!==active.side&&R.canAttack(state,active,u)&&available.some(v=>v.action==='move'&&v.x===t.x&&v.z===t.z)){
      const d=document.createElement('dialog');d.className='fc-library fc-route';
      const flying=active.troop==='飞行';
      d.innerHTML=`<h2>绊索格有两种合法行动</h2><p>${escape(active.name)} → ${String.fromCharCode(65+t.x)}${t.z+1}</p><p>攻击会消耗本回合攻击；移动进入会消耗移动，${flying?'飞行不触发地面绊索':'并触发敌方地面绊索'}。</p><button data-trap-action="attack">攻击绊索</button><button data-trap-action="move">${flying?'飞行进入（不触发）':'移动进入（将触发绊索）'}</button><button data-trap-action="cancel">取消</button>`;
      document.body.append(d);d.showModal();d.querySelectorAll('button').forEach(b=>b.onclick=()=>{d.remove();if(b.dataset.trapAction==='attack')execute({type:'attack',id:active.id,target:u.id});if(b.dataset.trapAction==='move')execute({type:'move',id:active.id,x:t.x,z:t.z});});d.addEventListener('cancel',()=>d.remove());return;
    }
    if(active&&mode!=='skill'&&u?.side===1&&R.canAttack(state,active,u)){execute({type:'attack',id:active.id,target:u.id});return;}
    if(active&&mode!=='skill'&&(!u||u.card==='trap'||u.launch||u.outpost&&u.side===active.side)&&available.some(v=>v.action==='move'&&v.x===t.x&&v.z===t.z)){execute({type:'move',id:active.id,x:t.x,z:t.z});return;}
    if(u?.side===0){selected=u.id;mode='direct';notice=u.sleep?'新召唤单位下次己方回合行动。':'点击绿色格直接移动，点击红色范围内的敌军直接攻击。';render();}
    else if(u){selected=u.id;mode='direct';notice='查看敌军公开状态，选择友军后可直接攻击合法目标。';render();}
    else if(hit.x>=0&&hit.x<R.board.width&&hit.z>=0&&hit.z<R.board.height){selected=null;mode='direct';const type=state.terrain[hit.z*6+hit.x].type;notice=`${String.fromCharCode(65+hit.x)}${hit.z+1} · ${({plain:'平地：无额外效果',grass:'草地：拥有者的单位在回合开始恢复 2 生命',road:'道路：地面单位在此开始回合时移动 +2',ridge:'高地：此格弓兵射程 +2',mud:'泥地：地面单位进入后停止移动，敌军受1伤害'})[type]}`;render();}
  }
  function frame(){
    const now=presentationNow();for(const t of tweens){if(t.epoch!==epoch||now<(t.freezeUntil||0))continue;const progress=Math.max(0,Math.min(1,(now-t.start)/t.duration));t.update(progress);if(progress===1)t.end();}tweens=tweens.filter(t=>t.epoch===epoch&&now<t.start+t.duration);
    if(!state)return;
    let cursor=$('#fc-key-cursor');if(!cursor){cursor=document.createElement('div');cursor.id='fc-key-cursor';document.body.append(cursor);}cursor.hidden=document.activeElement?.id!=='fc-keyboard';if(!cursor.hidden){const p=world.projectTile(keyboardCell.x,keyboardCell.z,.2);cursor.style.left=p.x+'px';cursor.style.top=p.y+'px';cursor.textContent=`${String.fromCharCode(65+keyboardCell.x)}${keyboardCell.z+1}`;}
    const all=R.entities(visualState||state).filter(u=>u.hp>0),live=new Set(all.map(u=>u.id));for(const [id,el]of labels)if(!live.has(id)){el.remove();labels.delete(id);}
    for(const u of all){
      let el=labels.get(u.id);if(!el){el=document.createElement('button');el.className='fc-label';el.onclick=()=>{pick({id:u.id,x:u.x,z:u.z});if(!busy&&!choice&&mode!=='skill')hover({id:u.id});};el.onpointerenter=()=>hover({id:u.id});el.onpointerleave=()=>hover(null);el.onfocus=()=>hover({id:u.id});document.body.append(el);labels.set(u.id,el);}
      const ready=u.produce?(u.produced?'已产费':'可产费'):u.launch?'弹射':u.sleep?'待命':u.atk?`${u.moved?'':'↗'}${u.attacked||!R.attacksRemaining(state,u.side)?'':'⚔'}`:'';
      const html=`<span class="fc-label-name">${escape(u.name)} </span>${u.atk||u.alliedAttack?`<b class="fc-live-attack">⚔${R.attackValue(u,visualState||state)}</b> `:''}<b>♥${u.hp}${u.defense?' ◇'+u.defense:''}${u.equipment?.length?' ▣'+u.equipment.length:''}</b>${u.poison?`<small>中毒 ${u.poison}</small>`:''}${R.protection(visualState||state,u)?'<small>哨站保护 · 范围+1</small>':''}<small class="fc-unit-ready">${ready}</small><i class="fc-unit-life" style="--health:${Math.max(0,Math.min(100,u.hp/(u.maxHp||u.hp)*100))}%"></i>`;
      if(el._label!==html){el.innerHTML=html;el._label=html;}
      el.title=`${u.name} · 生命 ${u.hp}/${u.maxHp||u.hp} · 当前攻击 ${u.atk||0} · ${u.sleep?'新召唤待命':u.produce?u.produced?'本回合已产费':'本回合可产费':`移动${u.moved?'已用':'可用'}，攻击${u.attacked?'已用':'可用'}`}`;
      el.setAttribute('aria-label',el.title);el.dataset.side=u.side;el.dataset.sleep=!!u.sleep;
      const rec=world.characters.get(u.id),shared=all.some(v=>v.id!==u.id&&v.x===u.x&&v.z===u.z),unit=!!rec;
      el.dataset.shared=shared?'yes':'no';el.dataset.layer=unit?'unit':'facility';
      const x=rec?.moving?rec.root.position.x/2.2+(R.board.width-1)/2:u.x,z=rec?.moving?rec.root.position.z/2.2+(R.board.height-1)/2:u.z;
      const pos=world.projectTile(x,z+(shared?(unit?.28:.38):.7),shared&&unit?1.3:.26);
      el.style.left=pos.x+'px';el.style.top=pos.y+'px';el.hidden=!pos.visible;
      if(u.outpost&&all.some(v=>v!==u&&v.x===u.x&&v.z===u.z))el.style.top=(pos.y+32)+'px';
    }
    if(!hoverPanel.hidden){
      const u=hoveredObject();
      if(!u||busy||state.pending||document.querySelector('dialog[open]')){hoverPanel.hidden=true;hovered=null;}
      else {const p=world.projectTile(u.x,u.z,.7),rect=world.canvas.getBoundingClientRect(),w=hoverPanel.offsetWidth,h=hoverPanel.offsetHeight;
        const candidates=[[p.x+38,p.y-h/2],[p.x-w-38,p.y-h/2],[p.x-w/2,p.y-h-35],[p.x-w/2,p.y+45],[rect.right-w-4,rect.top+4],[rect.left+4,rect.top+4],[rect.right-w-4,rect.bottom-h-4],[rect.left+4,rect.bottom-h-4]].map(([x,y])=>({x:Math.max(rect.left+4,Math.min(rect.right-w-4,x)),y:Math.max(rect.top+4,Math.min(rect.bottom-h-4,y))}));
        const obstacles=[...labels.values()].filter(el=>!el.hidden).map(el=>el.getBoundingClientRect());
        for(const t of available){const corners=[[-.48,-.48],[.48,-.48],[-.48,.48],[.48,.48]].map(([dx,dz])=>world.projectTile(t.x+dx,t.z+dz,.3));obstacles.push({left:Math.min(...corners.map(p=>p.x)),right:Math.max(...corners.map(p=>p.x)),top:Math.min(...corners.map(p=>p.y)),bottom:Math.max(...corners.map(p=>p.y))});}
        const score=c=>obstacles.reduce((n,r)=>n+Math.max(0,Math.min(c.x+w,r.right+5)-Math.max(c.x,r.left-5))*Math.max(0,Math.min(c.y+h,r.bottom+5)-Math.max(c.y,r.top-5)),0);
        const best=candidates.reduce((a,b)=>score(b)<score(a)?b:a);
        hoverPanel.style.left=best.x+'px';hoverPanel.style.top=best.y+'px';}
    }
  }
  function start(s){
    for(const c of s.cardDefinitions||[])R.cards[c.id]=R.copy(c);
    for(const d of s.deckDefinitions||[]){const i=R.decks.findIndex(v=>v.id===d.id);if(i>=0)R.decks[i]=R.copy(d);else R.decks.push(R.copy(d));}
    keepHover();hovered=null;hoverPanel.hidden=true;
    epoch++;tweens=[];auto=false;busy=false;visualState=null;clearTimeout(aiTimer);fx.reset();
    document.querySelectorAll('.fc-confirm,.fc-filter,.fc-float,.fc-projectile,.fc-impact').forEach(el=>el.remove());
    world.clearEntities();
    labels.forEach(el=>el.remove());labels.clear();
    state=s;state.aiDifficulty=R.difficulties.some(d=>d.id===s.aiDifficulty)?s.aiDifficulty:aiDifficulty;
    selected=null;choice=s.cardChoice?{type:'play',index:s.cardChoice.index,targets:R.copy(s.cardChoice.targets)}:null;mode='direct';notice=s.pending?'已恢复待确认效果，尚未支付或结算。':choice?'已恢复设施待选位置，点击确认布置。':R.deck(s.players[0].deckId).designed?'开局不送地。先部署手中的地，产费后召唤；也可用弹射块部署敏捷步兵。':'先点击供能井产出 token，再付费召唤单位；新单位下次己方回合行动。';world.resetPresentation();world.resetCamera();world.updateCamera(true);save();render();
    if(s.ui?.extraSummon)extraSummon(s.ui.extraSummon.card,s.ui.extraSummon);
    if(s.players[0].deckId==='silica'&&!s.pending&&!choice){notice='开局不送地。部署地产费后召唤弓兵；壁垒可重复点同格加高，哨站可与己方单位同格。';render();}
  }
  try{
    world=new Field($('#world'),{pick,frame,hover});world.now=presentationNow;fx=new FormationFX(world,audio);fx.now=presentationNow;world.reduced=reduced;world.setQuality('medium');world.resetCamera();world.updateCamera(true);$('#loading').hidden=true;chooser();
    new MutationObserver(records=>{if(records.some(r=>[...r.removedNodes].some(n=>n.nodeName==='DIALOG')))scheduleAI();}).observe(document.body,{childList:true});
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]')&&!busy&&state&&!state.pending){choice=null;selected=null;mode='direct';save();render();}});
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden){if(hiddenSince===null)hiddenSince=performance.now();clearTimeout(aiTimer);}
      else{if(hiddenSince!==null)pausedMs+=performance.now()-hiddenSince;hiddenSince=null;scheduleAI();}
      fx.visibility(document.hidden);
      audio.visibility(document.hidden);
      for(const el of document.querySelectorAll('.fc-float,.fc-impact'))for(const a of el.getAnimations())document.hidden?a.pause():a.play();
    });
    window.Formation={get state(){return state&&R.copy(state);},get busy(){return busy;},get auto(){return auto;},rules:R,start,act:execute,projectTile:(x,z,y)=>world.projectTile(x,z,y),get world(){return world;},get audio(){return audio;}};
  }catch(e){console.error(e);$('#loading').innerHTML='<p>场景载入失败，请使用支持 WebGL 的 Chrome。</p><small>'+e.message+'</small>';}
})();
