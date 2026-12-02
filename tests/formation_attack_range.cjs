'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const R=require('../web/sanctuary/formation-rules.js');
const fresh=()=>{
  const s=R.create('tony','silica',42);
  s.players.forEach(p=>{p.hand=[];p.handExile=[];p.extra=[];p.energy=2;p.openingRedraw=false;});
  return s;
};
const put=(s,card,side,x,z)=>{
  const c=R.cards[card],u={...R.copy(c),card,id:'range'+s.nextId++,side,x,z,
    hp:c.hp,maxHp:c.hp,equipment:[],sleep:false,moved:false,attacked:false};
  (c.type==='设施'?s.structures:s.units).push(u);return u;
};
const has=(cells,u)=>cells.some(t=>t.x===u.x&&t.z===u.z);
let checks=0;
const test=(name,fn)=>{fn();checks++;console.log('PASS',name);};

test('ranges 1/2/3 use Manhattan distance in every direction, including empty highlights',()=>{
  for(const side of [0,1])for(const range of [1,2,3])for(const dx of [-2,-1,0,1,2])for(const dz of [-2,-1,0,1,2]){
    if(!dx&&!dz)continue;
    const s=fresh();s.side=side;s.bases=[];
    const a=put(s,'shortbow',side,2,2),b=put(s,'heavy',1-side,2+dx,2+dz);
    a.range=range;
    const expected=Math.abs(dx)+Math.abs(dz)<=range;
    assert.equal(!!R.canAttack(s,a,b),expected,`${range}: ${dx},${dz}`);
    assert.equal(R.attackRange(s,a).some(t=>t.id===b.id&&t.target),expected);
    s.units.pop();
    assert.equal(has(R.attackRange(s,a),b),expected);
  }
});

test('non-archer range 2 attacks diagonally and consumes exactly one normal attack',()=>{
  const s=fresh(),a=put(s,'phalanx',0,1,3),b=put(s,'heavy',1,2,2);
  b.hp=b.maxHp=20;
  assert.ok(R.canAttack(s,a,b));
  const result=R.act(s,{type:'attack',id:a.id,target:b.id});
  assert.ok(result.ok,result.error);
  assert.equal(R.get(s,b.id).hp,12);
  assert.equal(s.players[0].attacksUsed,1);
  assert.equal(R.get(s,a.id).attacked,true);
});

test('straight diagonal shots check enemy blockers in both directions and teams',()=>{
  for(const side of [0,1])for(const reverse of [false,true])for(const swap of [false,true]){
    const start={x:1,z:3},end=swap?{x:2,z:1}:{x:3,z:2};
    const crossed=swap?[[1,2],[2,2]]:[[2,3],[2,2]];
    for(const [x,z]of crossed)for(const kind of ['ally','enemy','wall0','wall1','barrier0','barrier1','trap','base','outpost','launch']){
      const s=fresh();s.side=side;s.bases=[];
      const from=reverse?end:start,to=reverse?start:end;
      const a=put(s,'bow',side,from.x,from.z),b=put(s,'heavy',1-side,to.x,to.z);
      if(kind==='ally'||kind==='enemy')put(s,'militia',kind==='ally'?side:1-side,x,z);
      else if(kind==='base')s.bases.push({id:'blockbase',side,x,z,hp:20,base:true});
      else put(s,kind.startsWith('wall')?'wall':kind.startsWith('barrier')?'barrier_token':kind==='outpost'?'silica_outpost':kind==='launch'?'tony_launch':'trap',
        kind.endsWith('1')?1-side:side,x,z);
      const expected=['ally','wall0','barrier0','trap','base','outpost','launch'].includes(kind);
      assert.equal(!!R.canAttack(s,a,b),expected,`${kind} side${side} reverse${reverse} at${x},${z}`);
      assert.equal(has(R.attackRange(s,a),b),expected);
      assert.equal(R.skillTargets(s,a).some(t=>t.id===b.id),expected);
      for(const card of ['bolt','volley']){
        // The second bow qualifies volley but cannot reach the target.
        const extra=put(s,'shortbow',side,5,5);extra.range=1;
        assert.equal(R.targets(s,R.cards[card]).some(t=>t.id===b.id),expected,card);
        s.units.pop();
      }
    }
  }
});

test('range-2 diagonal attacks need at least one open cardinal path',()=>{
  for(const side of [0,1])for(const dx of [-1,1])for(const dz of [-1,1]){
    const s=fresh();s.side=side;s.bases=[];
    const a=put(s,'shortbow',side,2,2),b=put(s,'heavy',1-side,2+dx,2+dz);
    assert.ok(R.canAttack(s,a,b));
    put(s,'wall',1-side,2+dx,2);
    assert.ok(R.canAttack(s,a,b),'single grazing wall');
    const second=put(s,'wall',1-side,2,2+dz);
    assert.equal(R.canAttack(s,a,b),false,'both length-2 paths blocked');
    assert.equal(has(R.attackRange(s,a),b),false);
    second.barrier=true;second.side=side;
    assert.ok(R.canAttack(s,a,b),'friendly barrier opens corner');
    second.barrier=false;second.card='trap';
    assert.ok(R.canAttack(s,a,b),'trap opens corner');
    s.structures.pop();put(s,'militia',side,2,2+dz);
    assert.ok(R.canAttack(s,a,b),'friendly unit transparent to archer');
    a.troop='枪兵';
    assert.equal(R.canAttack(s,a,b),true,'diagonals ignore friendly units for all troops');
  }
});

test('towers can shoot through friendly units on straight paths',()=>{
  const s=fresh(),a=put(s,'tower',0,1,3),b=put(s,'heavy',1,1,0);
  assert.ok(R.canAttack(s,a,b));
  put(s,'militia',0,1,2);
  assert.equal(R.canAttack(s,a,b),true);
  assert.equal(has(R.attackRange(s,a),b),true);
});

test('diagonal sniper and arrow spells resolve damage with identical LOS',()=>{
  for(const action of ['skill','bolt','volley']){
    const s=fresh(),a=put(s,'bow',0,1,3),b=put(s,'heavy',1,3,2);
    put(s,'militia',0,2,3);put(s,'shortbow',0,5,5);
    const before=b.hp;
    let result;
    if(action==='skill')result=R.act(s,{type:'skill',id:a.id,target:b.id});
    else{s.players[0].hand=[action];result=R.act(s,{type:'play',index:0,target:{id:b.id,x:b.x,z:b.z}});}
    assert.ok(result.ok,result.error);
    assert.equal(R.get(s,b.id).hp,before-({skill:2,bolt:3,volley:5}[action]));
  }
});

test('outposts intercept diagonal targets without blocking attacks on the post',()=>{
  const s=fresh(),a=put(s,'bow',0,1,3),b=put(s,'heavy',1,2,2),post=put(s,'silica_outpost',1,2,2);
  assert.equal(R.canAttack(s,a,b),false);assert.ok(R.canAttack(s,a,post));
  assert.ok(R.attackRange(s,a).some(t=>t.id===post.id&&t.target));
  assert.equal(R.skillTargets(s,a).some(t=>t.id===b.id),false);
  assert.ok(R.skillTargets(s,a).some(t=>t.id===post.id));
  for(const card of ['bolt','volley']){
    put(s,'shortbow',0,5,5);
    assert.equal(R.targets(s,R.cards[card]).some(t=>t.id===b.id),false);
    assert.ok(R.targets(s,R.cards[card]).some(t=>t.id===post.id));
  }
  // Friendly outposts never obstruct the owner's shot.
  b.x=3;post.x=3;put(s,'silica_outpost',0,2,3);
  assert.equal(R.canAttack(s,a,post),true);
});

test('enemy preview uses shared range without altering live state; action restrictions remain',()=>{
  const s=fresh(),a=put(s,'shortbow',1,1,3),b=put(s,'heavy',0,2,2);
  a.attacked=a.sleep=true;s.players[1].attacksUsed=3;
  const before=JSON.stringify(s),view=R.copy(s),enemy=R.get(view,a.id);
  view.side=1;view.players[1].attacksUsed=0;enemy.attacked=enemy.sleep=false;
  assert.ok(R.attackRange(view,enemy).some(t=>t.id===b.id&&t.target));
  assert.equal(JSON.stringify(s),before);
  for(const flag of ['attacked','sleep']){
    enemy[flag]=true;assert.deepEqual(R.attackRange(view,enemy),[]);enemy[flag]=false;
  }
  view.players[1].attacksUsed=3;assert.deepEqual(R.attackRange(view,enemy),[]);
});

test('all AI levels recognize an immediately lethal diagonal range-2 attack',()=>{
  for(const side of [0,1])for(const level of ['weak','normal','extreme']){
    const s=fresh();s.side=side;s.turn=2;
    const a=put(s,'shortbow',side,1,3),b=put(s,'heavy',1-side,2,2);
    a.moved=true;b.hp=2;
    const before=JSON.stringify(s),action=R.ai(s,side,level);
    assert.equal(JSON.stringify(s),before);
    assert.equal(action.type,'attack',level);
    assert.equal(action.id,a.id);assert.equal(action.target,b.id);
    assert.ok(R.act(s,action).ok);assert.equal(R.get(s,b.id),undefined);
  }
});

test('every straight board ray matches interior intersection and is reversible',()=>{
  const s=fresh();s.bases=[];
  const a=put(s,'bow',0,0,0),b=put(s,'heavy',1,0,0),wall=put(s,'wall',1,0,0);
  a.range=12;
  function intersects(from,to,cell){
    let lo=0,hi=1;
    for(const axis of ['x','z']){
      const delta=to[axis]-from[axis];
      if(!delta){if(Math.abs(from[axis]-cell[axis])>=0.5)return false;continue;}
      const t1=(cell[axis]-0.5-from[axis])/delta,t2=(cell[axis]+0.5-from[axis])/delta;
      lo=Math.max(lo,Math.min(t1,t2));hi=Math.min(hi,Math.max(t1,t2));
    }
    return hi-lo>1e-10;
  }
  for(let i=0;i<36;i++)for(let j=i+1;j<36;j++)for(let k=0;k<36;k++){
    if(k===i||k===j)continue;
    a.x=i%6;a.z=Math.floor(i/6);b.x=j%6;b.z=Math.floor(j/6);wall.x=k%6;wall.z=Math.floor(k/6);
    const expected=!intersects(a,b,wall);
    assert.equal(!!R.canAttack(s,a,b),expected,`${i}->${j}, blocker ${k}`);
    [a.x,b.x]=[b.x,a.x];[a.z,b.z]=[b.z,a.z];
    assert.equal(!!R.canAttack(s,a,b),expected,`${j}->${i}, blocker ${k}`);
  }
});

test('save migration updates only exact default text and preserves custom text, stats and resources',()=>{
  const context=vm.createContext({FormationRules:R});
  vm.runInContext(fs.readFileSync(require.resolve('../web/sanctuary/formation-storage.js'),'utf8')+';this.Storage=FormationStorage;',context);
  const s=fresh();s.rulesRevision=3;s.players[0].energy=9;
  const a=put(s,'shortbow',0,1,3),b=put(s,'crossbow',1,2,2);
  a.text='0 费。射程 2，直线射击，穿过己方单位。';a.atk=7;a.attacked=true;
  b.text='我的说明：直线只是旧称，保留此备注。';b.range=3;
  s.cardDefinitions[0].text='用户修改的卡面说明';
  const once=context.Storage.restore(JSON.stringify(s)),twice=context.Storage.restore(JSON.stringify(once));
  assert.equal(once.rulesRevision,5);assert.equal(once.log.length,s.log.length+2);
  assert.equal(JSON.stringify(once),JSON.stringify(twice));
  assert.equal(R.get(once,a.id).text,R.cards.shortbow.text);
  assert.equal(R.get(once,a.id).atk,7);assert.equal(R.get(once,a.id).attacked,true);
  assert.equal(R.get(once,b.id).text,b.text);assert.equal(R.get(once,b.id).range,3);
  assert.equal(once.cardDefinitions[0].text,s.cardDefinitions[0].text);
  assert.equal(once.players[0].energy,9);
});
console.log(`${checks} attack-range checks passed`);
