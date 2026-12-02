/* Three-card sandbox rules. Pure state transitions; no DOM or AI. */
const ThreeCardRules = (() => {
  'use strict';
  const WIDTH = 6, HEIGHT = 6, ATTACK_LIMIT = 3, INVINCIBLE_HP = 99;
  const cards = {
    infantry: Object.freeze({id:'infantry',role:'infantry',name:'步兵',cost:0,hp:5,atk:2,defense:0,move:1,range:1}),
    archer: Object.freeze({id:'archer',role:'archer',name:'弓兵',cost:0,hp:3,atk:1,defense:0,move:1,range:3}),
    cavalry: Object.freeze({id:'cavalry',role:'cavalry',name:'骑兵',cost:1,hp:6,atk:2,defense:0,move:2,range:1}),
    cover: Object.freeze({id:'cover',role:'cover',name:'掩体',cost:0,hp:3,atk:0,defense:0,move:0,range:1})
  };
  const builtinIds=Object.freeze(Object.keys(cards));
  function normalizeCard(c){
    if(!c||typeof c!=='object')throw Error('单位资料格式错误');
    const result={name:String(c.name||'测试单位').trim().slice(0,24)};
    for(const [key,min,max,fallback] of [['hp',1,40,4],['atk',0,20,2],['defense',0,20,0],['range',1,8,1],['move',0,8,1]]){
      const v=c[key]===undefined?fallback:Number(c[key]);
      if(!Number.isInteger(v)||v<min||v>max)throw Error('单位属性超出允许范围：'+key);
      result[key]=v;
    }
    result.role=['infantry','archer','cavalry','cover'].includes(c.role)?c.role:result.range>1?'archer':result.move>1?'cavalry':'infantry';
    if(result.role==='cover'){result.atk=0;result.move=0;result.range=1;}
    return result;
  }
  function registerCard(id,c){
    if(typeof id!=='string'||!/^custom_[a-z0-9_-]{1,70}$/i.test(id))throw Error('自定义单位编号错误');
    cards[id]=Object.freeze({id,cost:0,...normalizeCard(c)});
    return cards[id];
  }
  const copy = s => JSON.parse(JSON.stringify(s));
  const inside = (x,y) => Number.isInteger(x)&&Number.isInteger(y)&&x>=0&&x<WIDTH&&y>=0&&y<HEIGHT;
  const owner = x => x<WIDTH/2?0:1;
  const distance = (a,b) => Math.abs(a.x-b.x)+Math.abs(a.y-b.y);
  const at = (s,x,y) => s.units.find(u=>u.hp>0&&u.x===x&&u.y===y);
  const wallAt = (s,x,y) => (s.walls||[]).some(p=>p.x===x&&p.y===y);
  function normalizeWalls(walls=[]){
    if(!Array.isArray(walls)||walls.length>WIDTH*HEIGHT)throw Error('障碍资料错误');
    const seen=new Set();
    return walls.map(p=>{
      if(!p||!inside(p.x,p.y)||seen.has(p.x+','+p.y))throw Error('障碍格子非法或重复');
      seen.add(p.x+','+p.y);return {x:p.x,y:p.y};
    });
  }
  const get = (s,id) => s.units.find(u=>u.id===id&&u.hp>0);
  const coordinate = u => String.fromCharCode(65+u.x)+(u.y+1);
  function create(placement=[],first=0,walls=[]) {
    walls=normalizeWalls(walls);
    const occupied=new Set();
    const units=placement.map((p,i)=>{
      if(!cards[p.card]||!inside(p.x,p.y))throw Error('阵型包含未知卡牌或非法格子');
      const key=p.x+','+p.y;if(occupied.has(key))throw Error('同一格不能放置两个单位');
      if(wallAt({walls},p.x,p.y))throw Error('墙上不能放置单位');
      if(p.invincible!==undefined&&typeof p.invincible!=='boolean')throw Error('无敌设置必须为布尔值');
      occupied.add(key);
      const c=p.stats?{...cards[p.card],...normalizeCard({...cards[p.card],...p.stats})}:cards[p.card];
      const hp=p.invincible===true?INVINCIBLE_HP:c.hp;
      return {...c,hp,...(p.invincible===true?{invincible:true}:{}),card:p.card,id:'u'+(i+1),side:owner(p.x),x:p.x,y:p.y,maxHp:hp,
        moved:false,attacked:false,damage:0,taken:0,kills:0,attacks:0};
    });
    return {version:1,units,walls,side:first===1?1:0,first:first===1?1:0,turn:1,halfTurn:1,attacksUsed:[0,0],
      winner:null,result:null,actions:0,quietTurns:0,turnDamage:0,repetitions:{},totals:[{damage:0,kills:0},{damage:0,kills:0}]};
  }
  function paths(s,u) {
    if(!u||u.role==='cover'||u.side!==s.side||u.moved||s.result)return [];
    const seen=new Set([u.x+','+u.y]),queue=[{x:u.x,y:u.y,path:[]}],out=[];
    while(queue.length){
      const p=queue.shift();if(p.path.length>=u.move)continue;
      for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
        const x=p.x+dx,y=p.y+dy,key=x+','+y;
        if(!inside(x,y)||seen.has(key)||at(s,x,y)||wallAt(s,x,y))continue;
        seen.add(key);const q={x,y,path:[...p.path,{x,y}]};out.push(q);queue.push(q);
      }
    }
    return out;
  }
  function sight(s,a,b) {
    if(a.x!==b.x&&a.y!==b.y)return false;
    const dx=Math.sign(b.x-a.x),dy=Math.sign(b.y-a.y);
    for(let x=a.x+dx,y=a.y+dy;x!==b.x||y!==b.y;x+=dx,y+=dy){
      const o=at(s,x,y);if(wallAt(s,x,y)||o&&o.side!==a.side)return false;
    }
    return true;
  }
  function canAttack(s,a,b) {
    return !!(a&&b&&a.hp>0&&b.hp>0&&a.role!=='cover'&&!s.result&&a.side===s.side&&b.side!==a.side&&!a.attacked&&
      s.attacksUsed[a.side]<ATTACK_LIMIT&&distance(a,b)<=a.range&&
      (a.range===1||sight(s,a,b)));
  }
  function targets(s,u) { return s.units.filter(v=>canAttack(s,u,v)); }
  function invincibleLosses(s){
    const units=(s?.units||[]).filter(u=>u.invincible===true).map(u=>({
      id:u.id,name:u.name,side:u.side,initialHp:u.maxHp,remainingHp:Math.max(0,u.hp),
      lostHp:Math.max(0,Number.isFinite(u.taken)?u.taken:u.maxHp-u.hp)
    }));
    const bySide=[0,0];for(const u of units)bySide[u.side]+=u.lostHp;
    return {units,bySide,total:bySide[0]+bySide[1]};
  }
  function fingerprint(s) {
    return JSON.stringify([s.side,s.walls||[],s.units.map(u=>[u.id,u.side,u.x,u.y,u.hp]).sort((a,b)=>a[0].localeCompare(b[0]))]);
  }
  function act(s,a) {
    if(s.result)return {ok:false,error:'战斗已结束'};
    const events=[],side=s.side;
    if(a.type==='move'){
      const u=get(s,a.id),p=paths(s,u).find(p=>p.x===a.x&&p.y===a.y);
      if(!p)return {ok:false,error:'移动不合法'};
      const from={x:u.x,y:u.y};u.x=p.x;u.y=p.y;u.moved=true;
      events.push({type:'move',side,id:u.id,name:u.name,from,to:{x:u.x,y:u.y},path:p.path});
    } else if(a.type==='attack'){
      const u=get(s,a.id),t=get(s,a.target);
      if(!canAttack(s,u,t))return {ok:false,error:'攻击不合法'};
      const mitigated=Math.max(0,u.atk-t.defense),amount=Math.min(t.hp,mitigated),before=t.hp;
      u.attacked=true;u.attacks++;u.damage+=amount;t.hp-=amount;t.taken+=amount;
      s.attacksUsed[side]++;s.turnDamage+=amount;s.totals[side].damage+=amount;
      events.push({type:'attack',side,id:u.id,target:t.id,name:u.name,targetName:t.name,
        from:{x:u.x,y:u.y},to:{x:t.x,y:t.y},raw:u.atk,blocked:Math.min(u.atk,t.defense),amount,before,after:t.hp});
      if(t.hp===0){if(t.role!=='cover'){u.kills++;s.totals[side].kills++;}events.push({type:'death',side:t.side,id:t.id,name:t.name,at:{x:t.x,y:t.y}});}
      const alive=s.units.filter(v=>v.hp>0&&v.role!=='cover');
      if(!alive.some(v=>v.side!==side)){s.winner=side;s.result='victory';events.push({type:'result',winner:side,reason:'对方单位全部阵亡'});}
    } else if(a.type==='end'){
      s.quietTurns=s.turnDamage===0?s.quietTurns+1:0;s.turnDamage=0;
      s.side=1-side;s.halfTurn++;s.turn=Math.floor((s.halfTurn-1)/2)+1;s.attacksUsed[s.side]=0;
      for(const u of s.units.filter(u=>u.side===s.side&&u.hp>0)){u.moved=false;u.attacked=false;}
      const key=fingerprint(s);s.repetitions[key]=(s.repetitions[key]||0)+1;
      events.push({type:'turn',side:s.side,turn:s.turn});
      if(s.repetitions[key]>=3||s.turn>100){
        s.result='draw';events.push({type:'result',winner:null,reason:s.turn>100?'达到100回合上限':'双方反复回到同一局面'});
      }
    } else return {ok:false,error:'未知行动'};
    s.actions++;return {ok:true,events};
  }
  return {WIDTH,HEIGHT,ATTACK_LIMIT,INVINCIBLE_HP,cards,builtinIds,normalizeCard,registerCard,normalizeWalls,wallAt,copy,inside,owner,distance,at,get,coordinate,create,paths,sight,canAttack,targets,invincibleLosses,act};
})();
if(typeof module!=='undefined')module.exports=ThreeCardRules;
