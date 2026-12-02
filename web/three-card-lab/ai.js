/* Turn-aware Minimax, iterative deepening and Alpha-Beta. No DOM dependencies. */
const ThreeCardAI = ((R) => {
  'use strict';
  const alive = s => s.units.filter(u=>u.hp>0);
  // Strategic distance allows movable allies to vacate in later actions.
  // Legal movement always comes from R.paths on the complete occupied board.
  function approach(s,u,foes){
    const queue=[{x:u.x,y:u.y,d:0}],seen=new Set([u.x+','+u.y]);
    while(queue.length){
      const p=queue.shift(),a={...u,...p};
      if(foes.some(v=>R.distance(a,v)<=u.range&&(u.range===1||R.sight(s,a,v))))return p.d;
      for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
        const x=p.x+dx,y=p.y+dy,key=x+','+y,o=R.at(s,x,y);
        if(!R.inside(x,y)||seen.has(key)||R.wallAt(s,x,y)||
          o&&o.id!==u.id&&(o.side!==u.side||o.move===0))continue;
        seen.add(key);queue.push({x,y,d:p.d+1});
      }
    }
    return Infinity;
  }
  function threats(s,side) {
    const view=R.copy(s);view.side=1-side;view.attacksUsed[1-side]=0;view.result=null;
    for(const u of view.units){u.moved=false;u.attacked=false;}
    const foes=alive(view).filter(u=>u.side!==side),friends=alive(view).filter(u=>u.side===side);
    const risk=new Map(friends.map(u=>[u.id,[]])),attacks=[];
    for(const foe of foes){
      // Static risk conservatively allows movable allies to vacate firing lanes.
      // Actual search transitions still use the complete board and legal R.act.
      const mobility={...view,units:view.units.filter(v=>v.side===side||v.id===foe.id||v.move===0)};
      const positions=[{x:foe.x,y:foe.y},...R.paths(mobility,foe)];
      let chosen=null;
      for(const target of friends){
        if(positions.some(p=>{
          const oldX=foe.x,oldY=foe.y;foe.x=p.x;foe.y=p.y;
          const hit=R.canAttack(mobility,foe,target);foe.x=oldX;foe.y=oldY;return hit;
        })){
          const damage=Math.min(target.hp,Math.max(0,foe.atk-target.defense));
          const value=damage+(damage>=target.hp?3:0);
          if(!chosen||value>chosen.value)chosen={target:target.id,damage,value};
        }
      }
      if(chosen&&chosen.damage>0)attacks.push(chosen);
    }
    // A forecast must obey the same three-attack team budget.
    for(const hit of attacks.sort((a,b)=>b.value-a.value).slice(0,R.ATTACK_LIMIT))risk.get(hit.target).push(hit.damage);
    let damage=0,loss=0;const byUnit={};
    for(const u of friends){
      const hits=risk.get(u.id).sort((a,b)=>b-a).slice(0,R.ATTACK_LIMIT),sum=hits.reduce((a,b)=>a+b,0);
      damage+=Math.min(u.hp,sum);
      byUnit[u.id]=Math.min(u.hp,sum);
      if(sum>=u.hp)loss+=2+u.atk*.8+u.range*.3;
    }
    return {damage,loss,byUnit};
  }
  function positional(s,side){
    const units=alive(s),friends=units.filter(u=>u.side===side),foes=units.filter(u=>u.side!==side);
    let value=0;
    for(const u of friends){
      if(u.role==='cover')continue;
      if(u.range===1){
        const killable=foes.filter(v=>u.atk>v.defense);
        if(killable.length)value-=Math.min(50,approach(s,u,killable))*.55;
        continue;
      }
      let best=-100;
      for(const v of foes){
        const d=R.distance(u,v),myDamage=Math.max(0,u.atk-v.defense),theirDamage=Math.max(0,v.atk-u.defense);
        const myHits=myDamage?Math.ceil(v.hp/myDamage):Infinity,theirHits=theirDamage?Math.ceil(u.hp/theirDamage):Infinity;
        const stronger=myHits<=theirHits;
        if(u.range>v.range){
          const aligned=u.x===v.x||u.y===v.y;
          const ideal=Math.min(u.range,v.move+v.range+1);
          best=Math.max(best,.9-Math.abs(d-ideal)*.13+(aligned?.25:0));
        } else if(stronger){
          best=Math.max(best,-Math.max(0,d-u.range)*.55);
        } else {
          // Ranged units may keep distance against stronger ranged opponents.
          best=Math.max(best,Math.min(d,v.move+v.range+2)*.16);
        }
      }
      if(foes.length)value+=best;
    }
    return value;
  }
  const material = (s,side) => alive(s).reduce((v,u)=>v+(u.side===side?1:-1)*
    (u.role==='cover'?u.hp*.65:u.hp+2+u.atk*.55+u.range*.18+u.defense*.6),0);
  function score(s,side,riskCache){
    if(s.result==='victory')return s.winner===side?10000:-10000;
    if(s.result==='draw')return 0;
    const key=alive(s).map(u=>[u.id,u.x,u.y,u.hp].join(',')).join(';');
    let risk=riskCache.get(key);if(!risk){risk=threats(s,side);riskCache.set(key,risk);}
    return material(s,side)+positional(s,side)-risk.damage*.35-risk.loss*.25;
  }
  // Search keys include action availability and repetition history, not just positions.
  function stateKey(s){
    return JSON.stringify([s.side,s.halfTurn,s.attacksUsed,s.result,s.winner,s.walls,
      s.units.map(u=>[u.id,u.side,u.x,u.y,u.hp,u.atk,u.defense,u.move,u.range,u.role,u.moved,u.attacked]),
      Object.entries(s.repetitions).sort((a,b)=>a[0].localeCompare(b[0]))]);
  }
  function actions(s){
    if(s.result)return [];
    const out=[];let mustAdvance=false,mustAttack=false;
    for(const u of alive(s).filter(u=>u.side===s.side)){
      if(u.role==='cover')continue;
      for(const t of R.targets(s,u)){
        const damage=Math.min(t.hp,Math.max(0,u.atk-t.defense));
        if(damage){
          if(u.range===1)mustAttack=true;
          out.push({action:{type:'attack',id:u.id,target:t.id},order:100+damage*4+(damage===t.hp?80:0)});
        }
      }
      const foes=alive(s).filter(v=>v.side!==u.side),killable=foes.filter(v=>u.atk>v.defense);
      const before=u.range===1&&killable.length?approach(s,u,killable):null;
      const moves=R.paths(s,u).filter(p=>before===null||approach(s,{...u,x:p.x,y:p.y},killable)<before);
      for(const p of moves){
        const after=before===null?null:approach(s,{...u,x:p.x,y:p.y},killable);
        if(before!==null)mustAdvance=true;
        const distance=q=>Math.min(50,...foes.map(v=>R.distance(q,v)));
        const gain=before===null?distance(u)-distance(p):Math.min(50,before)-after;
        out.push({action:{type:'move',id:u.id,x:p.x,y:p.y},order:gain*3});
      }
    }
    if(!mustAdvance&&!mustAttack)out.push({action:{type:'end'},order:-10});
    return out.sort((a,b)=>b.order-a.order).map(x=>x.action);
  }
  const sameAction=(a,b)=>a&&b&&a.type===b.type&&a.id===b.id&&a.target===b.target&&a.x===b.x&&a.y===b.y;
  function search(s,options={}){
    const started=performance.now(),side=s.side,cache=new Map(),table=new Map();
    const maxNodes=options.maxNodes??18000,timeMs=options.timeMs??300,maxDepth=options.maxDepth??12;
    const stats={nodes:0,depth:0,cutoffs:0,cacheHits:0,opponentNodes:0,completedOpponentNodes:0,limited:false,elapsedMs:0};
    const stop={};let best=null,value=null;
    function visit(state,depth,alpha,beta){
      if(++stats.nodes>maxNodes||performance.now()-started>=timeMs)throw stop;
      if(state.side!==side)stats.opponentNodes++;
      if(!depth||state.result)return {value:score(state,side,cache),action:null};
      const key=stateKey(state),entry=options.cache===false?null:table.get(key),alpha0=alpha,beta0=beta;
      if(entry&&entry.depth>=depth){
        stats.cacheHits++;
        if(entry.flag==='exact')return entry;
        if(entry.flag==='lower')alpha=Math.max(alpha,entry.value);
        else beta=Math.min(beta,entry.value);
        if(alpha>=beta)return entry;
      }
      const choices=actions(state),preferred=entry?.action;
      if(preferred){const i=choices.findIndex(a=>sameAction(a,preferred));if(i>0)choices.unshift(...choices.splice(i,1));}
      const maximizing=state.side===side;
      let value=maximizing?-Infinity:Infinity,action=choices[0];
      for(const a of choices){
        const next=R.copy(state);const result=R.act(next,a);
        if(!result.ok)throw Error('AI generated an illegal action: '+result.error);
        // Moving/attacking retains the same maximizing player; only end flips it.
        const child=visit(next,depth-1,alpha,beta).value;
        if(maximizing?child>value:child<value){value=child;action=a;}
        if(maximizing)alpha=Math.max(alpha,value);else beta=Math.min(beta,value);
        if(alpha>=beta){stats.cutoffs++;break;}
      }
      const result={value,action,depth,flag:value<=alpha0?'upper':value>=beta0?'lower':'exact'};
      if(options.cache!==false)table.set(key,result);
      return result;
    }
    if(!s.result){
      best=actions(s)[0]||{type:'end'};
      for(let depth=1;depth<=maxDepth;depth++){
        try{
          const repliesBefore=stats.opponentNodes;
          const result=visit(s,depth,-Infinity,Infinity);
          best=result.action;value=result.value;stats.depth=depth;
          stats.completedOpponentNodes=stats.opponentNodes-repliesBefore;
          if(Math.abs(value)>=10000)break;
        }catch(e){if(e!==stop)throw e;stats.limited=true;break;}
      }
    }
    stats.elapsedMs=Math.round((performance.now()-started)*10)/10;
    return {action:best,value,stats};
  }
  const choose=(s,options)=>search(s,options).action;
  return {choose,search,actions,stateKey,evaluate:(s,side)=>score(s,side,new Map()),approach};
})(typeof ThreeCardRules!=='undefined'?ThreeCardRules:require('./rules.js'));
if(typeof module!=='undefined')module.exports=ThreeCardAI;
