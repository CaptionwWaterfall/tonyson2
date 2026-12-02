/* Placement, unit editing, local persistence, playback and presentation. */
(() => {
  'use strict';
  const R=ThreeCardRules,AI=ThreeCardAI,$=id=>document.getElementById(id);
  const STORAGE='three-card-lab.v1',FIELDS=['atk','defense','hp','range','move'];
  let placement=[],walls=[],customTemplates=[],selectedCard='infantry',selectedPos=null,erase=false,wallBrush=false,painting=false,lastPaint=null;
  let combat=null,history=[],logRows=[],running=false,timer=null,viewFrame=null,selectedCombatId=null;
  let undoStack=[],dragEnded=-Infinity,generation=0;
  let worker=null,pending=null,thinking=false,lastSearch=null;
  function cancelSearch(){
    if(worker){worker.terminate();worker=null;}
    if(pending){pending.resolve(null);pending=null;}
    thinking=false;generation++;
  }
  function compute(state){
    if(!worker){
      const source=$('lab-rules').textContent+'\n'+$('lab-ai').textContent+
        '\nself.onmessage=e=>{try{self.postMessage({result:ThreeCardAI.search(e.data)});}catch(error){self.postMessage({error:String(error)});}};';
      const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
      try{worker=new Worker(url);}finally{URL.revokeObjectURL(url);}
      const activeWorker=worker;
      worker.onmessage=e=>{if(worker!==activeWorker)return;const job=pending;pending=null;if(!job)return;
        if(e.data.error)job.reject(Error(e.data.error));else job.resolve(e.data.result);};
      worker.onerror=e=>{if(worker!==activeWorker)return;const job=pending;pending=null;worker.terminate();worker=null;if(job)job.reject(Error(e.message||'AI计算失败'));};
    }
    return new Promise((resolve,reject)=>{pending={resolve,reject};worker.postMessage(state);});
  }
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const team=s=>s?'B方':'A方';
  const coord=p=>R.coordinate(p);
  const pieceAt=(x,y)=>placement.find(p=>p.x===x&&p.y===y);
  const isWall=(x,y)=>R.wallAt({walls},x,y);
  const selectedPlacement=()=>selectedPos?pieceAt(selectedPos.x,selectedPos.y):null;
  const stats=p=>p.stats?{...R.cards[p.card],...p.stats}:R.cards[p.card];
  const displayStats=p=>p.invincible?{...stats(p),hp:R.INVINCIBLE_HP,invincible:true}:stats(p);
  const hasArmy=side=>placement.some(p=>R.owner(p.x)===side&&stats(p).role!=='cover');
  const viewedState=()=>viewFrame===null?combat:history[viewFrame];
  function notice(text,error=false){$('notice').textContent=text;$('notice').classList.toggle('error',error);}
  function icon(card){
    const kind=card.role==='cover'?'cover':card.range>1?'archer':card.move>1?'cavalry':'infantry';
    const paths={
      infantry:'<path d="M19 4l5 6-7 13-5-3zM12 20l-6 9m2-10l12 7M19 4l-2 8 5-2M5 30l3 2"/>',
      archer:'<path d="M11 4c17 8 17 20 0 28M11 4l7 14-7 14M4 18h28m-6-5l6 5-6 5M11 4l-1-2m1 30l-1 2"/>',
cavalry:'<path d="M10 31h18l-2-9 3-9-7-5-2-5-3 6-7 6-3 8 8 2-5 6zM19 12h1m-9 8l5-2m10 4l5-1"/>',
      cover:'<path d="M4 12h28v17H4zM4 20h28M13 12v8m10 0v9M4 29h28M7 7h22v5"/>'
    };
    return '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths[kind]+'</svg>';
  }
  function dataForSave(){
    return {version:1,boardWidth:R.WIDTH,boardHeight:R.HEIGHT,templates:R.copy(customTemplates),placement:R.copy(placement),walls:R.copy(walls),first:Number($('first').value),speed:Number($('speed').value)};
  }
  function persist(){
    try{localStorage.setItem(STORAGE,JSON.stringify(dataForSave()));$('save-status').textContent='已自动保存 · 刷新后可继续摆阵。';}
    catch(e){$('save-status').textContent='浏览器无法保存，请使用“导出阵型”备份。';}
  }
  function validateData(raw){
    if(!raw||raw.version!==1||!Array.isArray(raw.placement)||!Array.isArray(raw.templates))throw Error('不是有效的三卡测试器阵型');
    const oldWidth=raw.boardWidth===undefined?8:raw.boardWidth;
    if(![6,8].includes(oldWidth)||(raw.boardHeight!==undefined&&raw.boardHeight!==6))throw Error('不支持的棋盘尺寸');
    if(raw.placement.length>oldWidth*R.HEIGHT||raw.templates.length>200)throw Error('阵型或模板数量过多');
    const library={...R.cards},templates=[];
    for(const c of raw.templates){
      if(!c||!/^custom_[a-z0-9_-]{1,70}$/i.test(c.id||''))throw Error('测试单位编号不合法');
      if(templates.some(t=>t.id===c.id))throw Error('测试单位编号重复');
      const t={id:c.id,...R.normalizeCard(c)};library[t.id]=t;templates.push(t);
    }
    const validPosition=p=>p&&Number.isInteger(p.x)&&Number.isInteger(p.y)&&p.x>=0&&p.x<oldWidth&&p.y>=0&&p.y<R.HEIGHT;
    const rawWalls=raw.walls===undefined?[]:raw.walls;
    if(!Array.isArray(rawWalls)||rawWalls.length>oldWidth*R.HEIGHT)throw Error('障碍资料错误');
    const wallKeys=new Set(),obstacles=rawWalls.map(p=>{
      const key=p?.x+','+p?.y;
      if(!validPosition(p)||wallKeys.has(key))throw Error('障碍格子非法或重复');
      wallKeys.add(key);return {x:p.x,y:p.y};
    });
    const occupied=new Set(),list=raw.placement.map(p=>{
      if(!p||!library[p.card]||(!R.builtinIds.includes(p.card)&&!templates.some(t=>t.id===p.card))||!validPosition(p))throw Error('阵型包含无法识别的单位');
      const key=p.x+','+p.y;if(occupied.has(key))throw Error('阵型包含重复格子');occupied.add(key);
      if(wallKeys.has(key))throw Error('单位不能与墙重叠');
      if(p.invincible!==undefined&&typeof p.invincible!=='boolean')throw Error('无敌设置必须为布尔值');
      return {card:p.card,x:p.x,y:p.y,...(p.stats?{stats:R.normalizeCard({...library[p.card],...p.stats})}:{}),...(p.invincible===true?{invincible:true}:{})};
    });
    let dropped=0;
    if(oldWidth!==R.WIDTH){
      const used=new Set();
      const fit=items=>items.flatMap(p=>{
        const side=p.x<oldWidth/2?0:1,x=side?Math.max(R.WIDTH/2,p.x-(oldWidth-R.WIDTH)):Math.min(R.WIDTH/2-1,p.x);
        const candidates=[];
        for(let y=0;y<R.HEIGHT;y++)for(let cx=side*R.WIDTH/2;cx<(side+1)*R.WIDTH/2;cx++)candidates.push({x:cx,y});
        candidates.sort((a,b)=>(Math.abs(a.x-x)+Math.abs(a.y-p.y))-(Math.abs(b.x-x)+Math.abs(b.y-p.y))||a.y-b.y||a.x-b.x);
        const cell=candidates.find(c=>!used.has(c.x+','+c.y));
        if(!cell){dropped++;return [];}
        used.add(cell.x+','+cell.y);return [{...p,...cell}];
      });
      const units=fit(list),walls=fit(obstacles);
      return {templates,placement:units,walls,migrated:true,dropped,first:raw.first===1?1:0,speed:[20,180,700].includes(raw.speed)?raw.speed:180};
    }
    return {templates,placement:list,walls:R.normalizeWalls(obstacles),migrated:false,dropped,first:raw.first===1?1:0,speed:[20,180,700].includes(raw.speed)?raw.speed:180};
  }
  function loadData(raw){
    const validated=validateData(raw);
    if(validated.migrated){try{localStorage.setItem(STORAGE+'.8x6-backup',JSON.stringify(raw));}catch(_){notice('旧阵型备份失败，原数据尚未改动。',true);throw Error('无法备份旧阵型，请先导出备份或释放浏览器存储空间');}}
    for(const id of Object.keys(R.cards))if(!R.builtinIds.includes(id))delete R.cards[id];
    for(const c of validated.templates)R.registerCard(c.id,c);
    customTemplates=validated.templates;placement=validated.placement;walls=validated.walls;
    $('first').value=String(validated.first);$('speed').value=String(validated.speed);
    selectedCard='infantry';selectedPos=null;erase=false;wallBrush=false;undoStack=[];persist();renderAll();
    notice('已恢复'+placement.length+'个单位与'+customTemplates.length+'个测试模板。'+migrationNote(validated)+
      (hasArmy(0)&&hasArmy(1)?'可以开始战斗。':'请在两边各摆至少1个作战单位，掩体不算作战单位。'));
    return validated;
  }
  function migrationNote(v){return v.migrated?'旧8×6阵型已适配6×6并备份，保留双方归属。'+(v.dropped?v.dropped+'个单位或墙超出半场容量，未摆入棋盘。':''):'';}
  function checkpoint(){undoStack.push(R.copy({placement,walls,templates:customTemplates}));if(undoStack.length>60)undoStack.shift();}
  function changed(message){persist();renderAll();if(message)notice(message);}
  function setBrush(id){
    if(combat)return;
    selectedCard=id;selectedPos=null;erase=false;wallBrush=false;renderAll();
    notice('已选择'+R.cards[id].name+'，点空格摆放。'+(R.cards[id].role==='cover'?'3血；己方射击可穿过，敌方射击被挡住，可攻击摧毁。':''));
  }
  function renderTemplates(){
    const el=$('templates');el.replaceChildren();
    for(const id of [...R.builtinIds,...customTemplates.map(c=>c.id)]){
      const c=R.cards[id],button=document.createElement('button');
      button.type='button';button.className='template'+(!erase&&!wallBrush&&selectedCard===id?' selected':'');
      button.dataset.card=id;button.draggable=!combat;button.disabled=!!combat;
      button.setAttribute('aria-pressed',String(!erase&&selectedCard===id));
      button.setAttribute('aria-label',c.role==='cover'?c.name+'，体力'+c.hp+'，己方射击可穿过，敌方射击被阻挡':c.name+'，体力'+c.hp+'，攻击'+c.atk+'，防御'+c.defense+'，移动'+c.move+'，范围'+c.range);
      button.innerHTML='<span class="template-icon">'+icon(c)+'</span><span><span class="template-title">'+esc(c.name)+
        '<span class="cost">'+(id.startsWith('custom_')?'测试':c.cost?'<i class="cost-token"></i>':'免费')+
        '</span></span><span class="template-values"><span>体 <b>'+c.hp+'</b></span><span>攻 <b>'+c.atk+'</b></span><span>防 <b>'+c.defense+
        '</b></span><span>移 <b>'+c.move+'</b></span><span>距 <b>'+c.range+'</b></span></span></span>';
      if(c.role==='cover')button.querySelector('.template-values').innerHTML='<span>体 <b>'+c.hp+'</b></span><span>己方穿射 · 敌方阻挡</span>';
      button.addEventListener('click',()=>setBrush(id));
      button.addEventListener('dragstart',e=>{if(combat)return e.preventDefault();e.dataTransfer.setData('application/x-three-card',JSON.stringify({card:id}));e.dataTransfer.effectAllowed='copy';});
      const row=document.createElement('div');row.className='template-row';row.append(button);
      const actions=document.createElement('div');actions.className='template-actions';
      const fork=document.createElement('button');fork.type='button';fork.textContent='复制';fork.dataset.fork=id;fork.disabled=!!combat;
      fork.setAttribute('aria-label','复制'+c.name);fork.addEventListener('click',()=>forkTemplate(c));actions.append(fork);
      if(id.startsWith('custom_')){
        const remove=document.createElement('button');remove.type='button';remove.textContent='删除';remove.dataset.delete=id;remove.disabled=!!combat;
        remove.setAttribute('aria-label','删除测试模板'+c.name);remove.addEventListener('click',()=>deleteTemplate(id));actions.append(remove);
      }
      row.append(actions);el.append(row);
    }
  }
  function forkTemplate(c){
    if(combat)return;checkpoint();
    const id='custom_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,8),copy=R.normalizeCard({...c,name:(c.name.slice(0,20)+' 副本')});
    R.registerCard(id,copy);customTemplates.push({id,...copy});selectedCard=id;selectedPos=null;erase=false;wallBrush=false;
    changed('已复制“'+c.name+'”，可修改属性后另存，或直接摆放。');
  }
  function deleteTemplate(id){
    if(combat)return;checkpoint();const c=R.cards[id];
    for(const p of placement.filter(p=>p.card===id)){p.stats=R.normalizeCard(stats(p));p.card=c.role||'infantry';}
    customTemplates=customTemplates.filter(c=>c.id!==id);delete R.cards[id];if(selectedCard===id)selectedCard='infantry';
    changed('已删除测试模板，棋盘上的单位保留原属性。');
  }
  function paintCell(x,y){
    if(combat||!R.inside(x,y))return;
    if(wallBrush){
      if(isWall(x,y))return;
      if(pieceAt(x,y)){notice('这里有单位，先移走或擦除后再画墙。',true);return;}
      walls.push({x,y});
    }else if(erase){
      if(!isWall(x,y)&&!pieceAt(x,y))return;
      walls=walls.filter(p=>p.x!==x||p.y!==y);placement=placement.filter(p=>p.x!==x||p.y!==y);
    }else return;
    selectedPos=null;changed(wallBrush?'已设置障碍：墙阻挡移动与射线。':'已擦除单位或墙。');
  }
  function pieceHTML(c,hp=c.hp,maxHp=c.hp,preview=false){
    return '<span class="piece'+(c.role==='cover'?' cover-piece':'')+(preview?' preview-piece':'')+'"><span class="piece-main">'+icon(c)+'<span class="piece-value">'+hp+
      '</span></span><span class="piece-name">'+esc(c.name)+'</span><span class="hp-track"><span class="hp-fill" style="display:block;width:'+
      Math.max(0,Math.min(100,hp/maxHp*100))+'%"></span></span><span class="piece-stats">'+(c.role==='cover'?'己方穿射 · 敌方阻挡':'攻'+c.atk+' 防'+c.defense+' 移'+c.move+' 距'+c.range)+'</span></span>';
  }
  function renderBoard(){
    const board=$('board'),state=viewedState();board.replaceChildren();
    const units=state?state.units.filter(u=>u.hp>0):[];
    for(let y=0;y<R.HEIGHT;y++)for(let x=0;x<R.WIDTH;x++){
      const p=state?units.find(u=>u.x===x&&u.y===y):pieceAt(x,y),c=p?(state?p:displayStats(p)):null;
      const cell=document.createElement('button');cell.type='button';cell.className='cell side-'+(p&&state?p.side:R.owner(x));
      cell.dataset.x=x;cell.dataset.y=y;
      const wall=state?R.wallAt(state,x,y):isWall(x,y);if(wall)cell.classList.add('wall');
      if(p){cell.classList.add('occupied');if(state)cell.dataset.unit=p.id;}
      if((!state&&selectedPos?.x===x&&selectedPos?.y===y)||(state&&p?.id===selectedCombatId))cell.classList.add('selected');
      if(state&&p?.attacked)cell.classList.add('acted');
      cell.setAttribute('aria-label',coord({x,y})+'，'+team(p&&state?p.side:R.owner(x))+(wall?'，墙障碍':c?'，'+c.name+'，体力'+(state?p.hp:c.hp)+'，攻击'+c.atk+'，防御'+c.defense:'，空格'));
      cell.innerHTML='<span class="cell-coordinate">'+coord({x,y})+'</span>'+
        (wall?'<span class="wall-block" aria-hidden="true"></span><span class="wall-label">墙</span>':c?pieceHTML(c,state?p.hp:c.hp,state?p.maxHp:c.hp):!state&&!erase&&!wallBrush?pieceHTML(R.cards[selectedCard],undefined,undefined,true):'');
      cell.addEventListener('click',()=>clickCell(x,y));
      cell.addEventListener('mouseenter',()=>{if(state&&p)highlightRanges(p,state);});
      cell.addEventListener('mouseleave',clearRanges);
      if(!state){
        cell.draggable=!!p&&!erase&&!wallBrush;
        cell.addEventListener('dragstart',e=>{if(!p)return e.preventDefault();e.dataTransfer.setData('application/x-three-card',JSON.stringify({x,y}));e.dataTransfer.effectAllowed='move';});
        cell.addEventListener('dragend',()=>{dragEnded=performance.now();});
        cell.addEventListener('dragover',e=>{e.preventDefault();cell.classList.add('drop-target');});
        cell.addEventListener('dragleave',()=>cell.classList.remove('drop-target'));
        cell.addEventListener('drop',e=>dropCell(e,x,y));
        cell.addEventListener('contextmenu',e=>{e.preventDefault();if(pieceAt(x,y)||isWall(x,y)){checkpoint();placement=placement.filter(p=>p.x!==x||p.y!==y);walls=walls.filter(p=>p.x!==x||p.y!==y);selectedPos=null;changed('已擦除'+coord({x,y})+'。');}});
      }
      cell.addEventListener('keydown',e=>{
        const arrows={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
        if(arrows[e.key]){e.preventDefault();const [dx,dy]=arrows[e.key],next=board.querySelector('[data-x="'+(x+dx)+'"][data-y="'+(y+dy)+'"]');next?.focus();}
      });
      board.append(cell);
    }
  }
  function clearRanges(){for(const c of $('board').querySelectorAll('.reach-move,.reach-attack'))c.classList.remove('reach-move','reach-attack');}
  function highlightRanges(unit,state){
    clearRanges();const view=R.copy(state);view.result=null;view.side=unit.side;view.attacksUsed[unit.side]=0;
    const u=R.get(view,unit.id);u.moved=false;u.attacked=false;
    for(const p of R.paths(view,u))$('board').querySelector('[data-x="'+p.x+'"][data-y="'+p.y+'"]')?.classList.add('reach-move');
    for(const t of R.targets(view,u))$('board').querySelector('[data-x="'+t.x+'"][data-y="'+t.y+'"]')?.classList.add('reach-attack');
  }
  function clickCell(x,y){
    if(performance.now()-dragEnded<180)return;
    if(combat){const u=R.at(viewedState(),x,y);selectedCombatId=u?.id||null;renderBoard();return;}
    const p=pieceAt(x,y);
    if(erase||wallBrush){checkpoint();paintCell(x,y);return;}
    if(isWall(x,y)){notice('墙上不能放单位，可用擦除笔刷移除墙。',true);return;}
    if(p){selectedPos={x,y};selectedCard=p.card;renderAll();notice('正在编辑'+coord(p)+'的'+stats(p).name+'。');}
    else {checkpoint();placement.push({card:selectedCard,x,y});selectedPos={x,y};changed('已在'+coord({x,y})+'放置'+R.cards[selectedCard].name+'，归'+team(R.owner(x))+'。');}
  }
  function dropCell(e,x,y){
    e.preventDefault();if(combat)return;
    let data;try{data=JSON.parse(e.dataTransfer.getData('application/x-three-card'));}catch(_){return;}
    if(data.x===x&&data.y===y)return;
    if(pieceAt(x,y)||isWall(x,y)){notice('这个格子已有单位或墙，请换一个空格。',true);return;}
    if(data.card&&R.cards[data.card]){checkpoint();placement.push({card:data.card,x,y});selectedCard=data.card;}
    else {const p=pieceAt(data.x,data.y);if(!p)return;checkpoint();p.x=x;p.y=y;selectedCard=p.card;}
    selectedPos={x,y};dragEnded=performance.now();changed('单位已放到'+coord({x,y})+'，归'+team(R.owner(x))+'。');
  }
  function fillEditor(c){
    $('unit-name').value=c.name;
    for(const key of FIELDS)$('unit-'+key).value=c[key];
    scoreEditor();
  }
  function readEditor(){const p=selectedPlacement(),c={name:$('unit-name').value,role:stats(p||{card:selectedCard}).role};for(const key of FIELDS)c[key]=key==='hp'&&p?.invincible?stats(p).hp:Number($('unit-'+key).value);return R.normalizeCard(c);}
  function scoreEditor(){
    try{const c=readEditor(),hp=selectedPlacement()?.invincible?R.INVINCIBLE_HP:c.hp,value=(c.range+1)/2*(c.move+2)/3*c.atk*hp;$('unit-score').value=value.toFixed(2);}
    catch(_){$('unit-score').value='—';}
  }
  function renderEditor(){
    const p=selectedPlacement(),c=p?stats(p):R.cards[selectedCard];
    fillEditor(c);$('selection-label').textContent=p?coord(p)+' · '+team(R.owner(p.x)):c.name+'模板';
    $('unit-invincible').checked=!!p?.invincible;$('unit-invincible').disabled=!p||!!combat;
    $('unit-hp').max=p?.invincible?R.INVINCIBLE_HP:40;$('unit-hp').disabled=!!p?.invincible;
    if(p?.invincible)$('unit-hp').value=R.INVINCIBLE_HP;
    for(const key of ['atk','move','range'])$('unit-'+key).disabled=c.role==='cover';
    scoreEditor();
    $('apply-unit').disabled=!p||!!combat;$('remove-unit').disabled=!p||!!combat;
  }
  function renderHud(){
    $('board').classList.toggle('painting-mode',!combat&&(wallBrush||erase));
    const s=viewedState(),units=s?s.units.filter(u=>u.hp>0):placement.map(p=>({...displayStats(p),side:R.owner(p.x)}));
    for(const side of [0,1]){const us=units.filter(u=>u.side===side),covers=us.filter(u=>u.role==='cover').length;$('army-'+(side?'b':'a')).textContent=(us.length-covers)+'单位'+(covers?' · '+covers+'掩体':'')+' · '+us.reduce((v,u)=>v+u.hp,0)+'体力';}
    $('round').textContent=s?'第'+s.turn+'回合 · '+team(s.side)+(s.result?' · 已结束':''):'自由摆阵';
    $('phase-label').textContent=!combat?'准备阶段 · 三卡、掩体与测试单位':combat.result?'战斗结束 · 可复盘或调整阵型':running?'AI对战中 · '+team(combat.side)+'行动':'已暂停 · 可逐步查看';
    const complete=!!combat?.result;
    $('start').hidden=!!combat;$('pause').hidden=!combat||complete;$('pause').textContent=running?'暂停':'继续';
    $('start').disabled=!hasArmy(0)||!hasArmy(1);
    $('first').disabled=!!combat;$('battle-controls').hidden=!combat;$('editor').hidden=!!combat;
    $('battle-totals').hidden=!combat;$('download-log').hidden=!combat;$('replay-bar').hidden=!combat;
    $('step').disabled=thinking||!!combat?.result&&viewFrame===null;
    $('inspector')?.classList.toggle('combat-mode',!!combat);
    document.querySelector('.inspector').classList.toggle('combat-mode',!!combat);
    for(const id of ['wall','fork-unit','erase','undo','mirror','example','clear','new-unit','import','export'])$(id).disabled=!!combat;
    $('wall').classList.toggle('secondary',wallBrush);
    $('undo').disabled=!!combat||undoStack.length===0;$('erase').classList.toggle('secondary',erase);
    $('timeline').max=Math.max(0,history.length-1);$('timeline').value=viewFrame===null?history.length-1:viewFrame;
    $('timeline-label').textContent=Number($('timeline').value)===0?'开局':$('timeline').value+'步';
    $('log-count').textContent=combat?combat.actions+'步':'0步';
    if(s){$('damage-a').textContent=s.totals[0].damage;$('damage-b').textContent=s.totals[1].damage;}
    $('result-summary').textContent=complete?(combat.result==='draw'?'平局':team(combat.winner)+'获胜')+' · '+combat.turn+'回合':'';
    const losses=R.invincibleLosses(combat),showLosses=combat?.result==='victory'&&losses.units.length>0;
    $('invincible-report').hidden=!showLosses;$('invincible-loss-list').replaceChildren();
    if(showLosses){
      $('invincible-loss-total').textContent=losses.total;
      $('invincible-loss-sides').textContent='A方 '+losses.bySide[0]+' · B方 '+losses.bySide[1];
      for(const unit of losses.units){
        const origin=history[0].units.find(u=>u.id===unit.id),row=document.createElement('li'),label=document.createElement('span'),amount=document.createElement('strong');
        label.textContent=team(unit.side)+' '+unit.name+' · '+coord(origin);amount.textContent='−'+unit.lostHp;
        row.append(label,amount);$('invincible-loss-list').append(row);
      }
      $('result-summary').textContent+=' · 无敌掉血 '+losses.total;
    }
    $('instruction').textContent=combat?'悬停单位预览移动与攻击目标；拖动复盘条查看过去的局面。':wallBrush?'墙笔刷：点击或按住拖动设置障碍；擦除可移除墙。':erase?'擦除笔刷：点击或按住拖动删除单位与墙。':'选单位后点空格摆阵；点已有单位可编辑，拖动可换位置。';
  }
  function renderAll(){renderTemplates();renderBoard();renderEditor();renderHud();}
  function download(name,data){
    const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'})),a=document.createElement('a');
    a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function appendLog(event,frame){
    let text='',kind=event.type,side=event.side;
    if(kind==='move')text=team(side)+' '+event.name+'：'+coord(event.from)+' → '+coord(event.to);
    if(kind==='attack')text=team(side)+' '+event.name+'攻击'+event.targetName+' '+coord(event.to)+'：−'+event.amount+'，剩'+event.after+'体力'+(event.blocked?'（防御抵消'+event.blocked+'）':'');
    if(kind==='death')text=team(side)+' '+event.name+' '+coord(event.at)+'阵亡';
    if(kind==='turn')text='第'+event.turn+'回合 · '+team(side)+'行动';
    if(kind==='result')text=(event.winner===null?'平局':team(event.winner)+'获胜')+' · '+event.reason;
    if(!text)return;
    logRows.push({frame,event:R.copy(event),text});
    const item=document.createElement('li');item.className=kind==='turn'?'turn-entry':'';
    item.innerHTML=(kind!=='turn'?'<small>STEP '+frame+' · <span class="'+(side===1?'b-text':'a-text')+'">'+(side===undefined?'结果':team(side))+'</span></small>':'')+esc(text);
    item.addEventListener('click',()=>{pause();viewFrame=frame;renderBoard();renderHud();});
    const list=$('log');list.append(item);if(list.children.length>180)list.firstChild.remove();list.scrollTop=list.scrollHeight;
  }
  function animate(events){
    const fx=$('fx');fx.replaceChildren();const duration=Number($('speed').value)===20?80:400;
    for(const e of events){
      if(e.type==='move'){
        const cell=$('board').querySelector('[data-x="'+e.to.x+'"][data-y="'+e.to.y+'"]');cell?.classList.add('moving');
        setTimeout(()=>cell?.classList.remove('moving'),160);
      }
      if(e.type==='attack'){
        const from={x:e.from.x*100+50,y:e.from.y*100+50},to={x:e.to.x*100+50,y:e.to.y*100+50},color=e.side?'var(--b)':'var(--a)';
        fx.innerHTML+='<line class="fx-hit" x1="'+from.x+'" y1="'+from.y+'" x2="'+to.x+'" y2="'+to.y+'" stroke="'+color+'"/>'+
          '<circle class="fx-circle" cx="'+to.x+'" cy="'+to.y+'" r="28" stroke="'+color+'"/>';
        const cell=$('board').querySelector('[data-x="'+e.to.x+'"][data-y="'+e.to.y+'"]');cell?.classList.add('hit');
        const stamp=generation;
        setTimeout(()=>{if(stamp!==generation)return;const text=document.createElementNS('http://www.w3.org/2000/svg','text');text.setAttribute('x',to.x);text.setAttribute('y',to.y-4);text.setAttribute('text-anchor','middle');text.setAttribute('class','damage-float');text.textContent=e.amount?'−'+e.amount:'0';fx.append(text);},Number($('speed').value)===20?0:60);
        setTimeout(()=>cell?.classList.remove('hit'),220);
      }
      if(e.type==='death'){$('board').querySelector('[data-x="'+e.at.x+'"][data-y="'+e.at.y+'"]')?.classList.add('dead-flash');}
    }
    const stamp=generation;setTimeout(()=>{if(stamp===generation)fx.replaceChildren();},duration);
  }
  function schedule(){clearTimeout(timer);if(running&&!combat?.result)timer=setTimeout(async()=>{await advance();schedule();},Number($('speed').value));}
  function pause(){running=false;clearTimeout(timer);cancelSearch();renderHud();}
  async function advance(){
    if(!combat||combat.result||thinking)return;
    viewFrame=null;const stamp=generation;thinking=true;renderHud();
    let search;
    try{search=await compute(R.copy(combat));}catch(e){if(stamp===generation){pause();notice('AI计算失败：'+e.message,true);}return;}
    if(stamp!==generation||!search)return;
    thinking=false;lastSearch=search.stats;
    const result=R.act(combat,search.action);
    if(!result.ok){pause();notice('结算错误：'+result.error,true);return;}
    history.push(R.copy(combat));const frame=history.length-1;
    for(const event of result.events)appendLog(event,frame);
    renderBoard();renderHud();animate(result.events);
    if(combat.result){pause();notice(combat.result==='draw'?'平局：'+(result.events.find(e=>e.type==='result')?.reason||'无法分出胜负'):
      team(combat.winner)+'获胜。'+(R.invincibleLosses(combat).units.length?'无敌单位累计掉血：'+R.invincibleLosses(combat).total+'。':'')+'实际输出 A：'+combat.totals[0].damage+' / B：'+combat.totals[1].damage+'。可复盘或返回摆阵修改单位。');}
    else notice(team(combat.side)+'行动 · 本回合剩余'+(R.ATTACK_LIMIT-combat.attacksUsed[combat.side])+'次攻击');
  }
  function start(){
    if(!hasArmy(0)||!hasArmy(1)){notice('请在两边各放至少1个作战单位，掩体不算作战单位。',true);return;}
    clearTimeout(timer);cancelSearch();lastSearch=null;combat=R.create(placement,Number($('first').value),walls);history=[R.copy(combat)];logRows=[];viewFrame=null;selectedCombatId=null;
    $('log').replaceChildren();appendLog({type:'turn',side:combat.side,turn:1},0);
    running=true;renderAll();notice('战斗开始。掩体允许己方穿射、阻挡敌方射击，可被摧毁；墙阻挡双方射线。');schedule();
  }
  $('start').addEventListener('click',start);
  $('pause').addEventListener('click',()=>{if(running)pause();else{viewFrame=null;running=true;renderBoard();renderHud();schedule();}});
  $('speed').addEventListener('change',()=>{persist();if(running)schedule();});
  $('first').addEventListener('change',persist);
  $('step').addEventListener('click',()=>{if(thinking)return;pause();if(viewFrame!==null&&viewFrame<history.length-1){viewFrame++;renderBoard();renderHud();}else advance();});
  $('replay').addEventListener('click',start);
  $('edit').addEventListener('click',()=>{pause();generation++;combat=null;history=[];logRows=[];viewFrame=null;selectedCombatId=null;$('fx').replaceChildren();$('log').innerHTML='<li class="empty-log">调整阵型或单位，再次开始战斗。</li>';renderAll();notice('已回到原阵型。点选棋子即可调整属性。');});
  $('timeline').addEventListener('input',e=>{const frame=Number(e.target.value);pause();viewFrame=frame;renderBoard();renderHud();});
  $('latest').addEventListener('click',()=>{viewFrame=null;renderBoard();renderHud();});
  $('unit-form').addEventListener('input',scoreEditor);
  $('unit-invincible').addEventListener('change',()=>{
    const p=selectedPlacement();if(!p||combat)return;checkpoint();
    if($('unit-invincible').checked)p.invincible=true;else delete p.invincible;
    changed(p.invincible?'已开启此单位无敌：99体力，胜利时统计其掉血。':'已关闭此单位无敌，恢复原体力。');
  });
  $('unit-form').addEventListener('submit',e=>{e.preventDefault();if(combat)return;const p=selectedPlacement();if(!p)return;try{const c=readEditor();checkpoint();p.stats=c;changed('已更新'+coord(p)+'的单位。');}catch(e){notice(e.message,true);}});
  $('save-unit').addEventListener('click',()=>{
    if(combat||!$('unit-form').reportValidity())return;
    try{const c=readEditor(),id='custom_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,8);checkpoint();R.registerCard(id,c);customTemplates.push({id,...c});
      const p=selectedPlacement();if(p){p.card=id;delete p.stats;}
      selectedCard=id;changed('已保存“'+c.name+'”为新测试单位，刷新后仍可使用。');
    }catch(e){notice(e.message,true);}
  });
  $('new-unit').addEventListener('click',()=>{selectedCard='infantry';selectedPos=null;erase=false;wallBrush=false;renderAll();fillEditor({name:'测试单位 '+(customTemplates.length+1),hp:4,atk:2,defense:0,move:1,range:1});$('selection-label').textContent='新模板';$('unit-name').focus();notice('填写属性后点击“另存为测试单位”。');});
  $('fork-unit').addEventListener('click',()=>forkTemplate(stats(selectedPlacement()||{card:selectedCard})));
  $('wall').addEventListener('click',()=>{wallBrush=!wallBrush;erase=false;selectedPos=null;renderAll();notice(wallBrush?'墙笔刷：点击或连续拖动设置障碍。':'恢复摆阵模式。');});
  $('remove-unit').addEventListener('click',()=>{const p=selectedPlacement();if(!p||combat)return;checkpoint();placement=placement.filter(v=>v!==p);selectedPos=null;changed('已移除所选单位。');});
  $('erase').addEventListener('click',()=>{erase=!erase;wallBrush=false;selectedPos=null;renderAll();notice(erase?'擦除模式：点选或拖动移除单位和墙。':'恢复摆阵模式。');});
  $('undo').addEventListener('click',()=>{if(undoStack.length&&!combat){const old=undoStack.pop();placement=old.placement;walls=old.walls;customTemplates=old.templates;for(const id of Object.keys(R.cards))if(!R.builtinIds.includes(id))delete R.cards[id];for(const c of customTemplates)R.registerCard(c.id,c);if(!R.cards[selectedCard])selectedCard='infantry';selectedPos=null;changed('已撤销上一次改动。');}});
  $('clear').addEventListener('click',()=>{if(combat)return;checkpoint();placement=[];walls=[];selectedPos=null;changed('单位和墙已清空，保存的测试单位仍保留。');});
  $('mirror').addEventListener('click',()=>{if(combat)return;const left=placement.filter(p=>R.owner(p.x)===0),leftWalls=walls.filter(p=>R.owner(p.x)===0);if(!left.length&&!leftWalls.length){notice('先在左半场布置单位或墙。',true);return;}checkpoint();placement=[...left,...left.map(p=>({...R.copy(p),x:R.WIDTH-1-p.x}))];walls=[...leftWalls,...leftWalls.map(p=>({x:R.WIDTH-1-p.x,y:p.y}))];selectedPos=null;changed('已将左侧单位与墙镜像到右侧。');});
  $('example').addEventListener('click',()=>{if(combat)return;checkpoint();placement=[
    {card:'infantry',x:1,y:1},{card:'archer',x:0,y:3},{card:'cavalry',x:1,y:4},
    {card:'infantry',x:4,y:1},{card:'archer',x:5,y:3},{card:'cavalry',x:4,y:4}];walls=[];selectedPos=null;changed('已摆放只包含原始三卡的示例阵型。');});
  $('export').addEventListener('click',()=>download('三卡测试器-阵型.json',dataForSave()));
  $('import').addEventListener('click',()=>$('import-file').click());
  $('import-file').addEventListener('change',async e=>{
    const file=e.target.files[0];if(!file)return;
    try{if(file.size>2*1024*1024)throw Error('阵型文件过大');const v=loadData(JSON.parse(await file.text()));notice('已导入'+placement.length+'个单位、'+customTemplates.length+'个测试模板。'+migrationNote(v));}
    catch(e){notice('导入失败：'+e.message,true);}finally{$('import-file').value='';}
  });
  $('download-log').addEventListener('click',()=>download('三卡测试器-完整战报.json',{version:1,setup:dataForSave(),result:combat,invincibleLosses:R.invincibleLosses(combat),actions:logRows,frames:history}));
  document.addEventListener('keydown',e=>{
    if(/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))return;
    if(e.code==='Space'){e.preventDefault();if(combat){if(running)pause();else if(!combat.result){viewFrame=null;running=true;renderHud();schedule();}}else start();}
    if(!combat&&['1','2','3','4'].includes(e.key))setBrush(R.builtinIds[Number(e.key)-1]);
    if(!combat&&(e.metaKey||e.ctrlKey)&&e.key==='z'){e.preventDefault();$('undo').click();}
  });
  window.ThreeCardLab={
    get placement(){return R.copy(placement);},get state(){return combat?R.copy(combat):null;},
    get walls(){return R.copy(walls);},
    get templates(){return R.copy(customTemplates);},get running(){return running;},
    get thinking(){return thinking;},get searchStats(){return lastSearch?{...lastSearch}:null;},
    get historyLength(){return history.length;},start,pause,advance,loadData,dataForSave
  };
  // Delegate pointer drawing so replacing cells during a stroke keeps the gesture alive.
  $('board').addEventListener('pointerdown',e=>{
    if(combat||(!wallBrush&&!erase)||e.button!==0)return;
    const cell=e.target.closest('.cell');if(!cell)return;e.preventDefault();checkpoint();painting=true;
    lastPaint={x:Number(cell.dataset.x),y:Number(cell.dataset.y)};paintCell(lastPaint.x,lastPaint.y);
  });
  document.addEventListener('pointermove',e=>{
    if(!painting)return;e.preventDefault();const cell=document.elementFromPoint(e.clientX,e.clientY)?.closest('#board .cell');
    if(!cell){lastPaint=null;return;}
    const next={x:Number(cell.dataset.x),y:Number(cell.dataset.y)},from=lastPaint||next,n=Math.max(Math.abs(next.x-from.x),Math.abs(next.y-from.y),1);
    for(let i=1;i<=n;i++)paintCell(Math.round(from.x+(next.x-from.x)*i/n),Math.round(from.y+(next.y-from.y)*i/n));
    lastPaint=next;
  },{passive:false});
  document.addEventListener('pointerup',()=>{if(painting){painting=false;lastPaint=null;dragEnded=performance.now();}});
  document.addEventListener('pointercancel',()=>{painting=false;lastPaint=null;});
  try{const raw=localStorage.getItem(STORAGE);if(raw)loadData(JSON.parse(raw));else renderAll();}
  catch(e){renderAll();notice('旧存档无法读取，可重新摆阵或导入备份。',true);}
})();
