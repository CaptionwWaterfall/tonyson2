/* Run with Node.js: node tests/sanctuary_rules.cjs */
const fs=require('fs'),vm=require('vm'),assert=require('assert/strict'),path=require('path');
const source=fs.readFileSync(path.join(__dirname,'../web/sanctuary/rules.js'),'utf8');
const R=vm.runInNewContext(source+'\nGameRules;');
let checks=0;
function test(name,fn){try{fn();checks++;console.log('PASS',name);}catch(e){console.error('FAIL',name,e.stack);process.exitCode=1;}}
function fresh(){return R.create(842);}
function total(u){return u.hand.length+u.deck.length+u.discard.length;}
function setup(){const s=fresh(),a=R.unit(s,'lancer'),t=R.unit(s,'guard1');a.x=8;a.z=14;t.x=8;t.z=12;t.hand=[];return {s,a,t};}
function cycle(s){assert(R.endTurn(s).ok);let n=0;while(s.phase==='enemy'&&!s.outcome){assert(n++<100);if(s.pending)R.respond(s,R.unit(s,s.pending.target).hand.includes('step'));else R.nextEnemy(s);}}
test('each hero owns exactly fifteen cards including three movement cards',()=>{
 const s=fresh();for(const u of R.alive(s,'ally')){assert.equal(total(u),15);assert.equal(u.hand.length,5);assert.equal([...u.hand,...u.deck].filter(c=>c==='step').length,3);}
});
test('ending one ally does not start enemy actions; all four must finish',()=>{
 const s=fresh(),enemyBefore=JSON.stringify(R.alive(s,'enemy'));
 for(const id of ['lancer','cavalry','engineer']){
  const r=R.finishUnit(s,id);assert(r.ok);assert.equal(r.enemyTurn,false);assert.equal(s.phase,'player');
  assert.equal(JSON.stringify(R.alive(s,'enemy')),enemyBefore);
 }
 assert(R.canPlay(s,R.unit(s,'lancer'),1).includes('已结束'));
 assert(!R.finishUnit(s,'lancer').ok);
 const r=R.finishUnit(s,'flying');assert(r.ok);assert.equal(r.enemyTurn,true);assert.equal(s.phase,'enemy');assert.equal(s.enemyQueue.length,6);
});
test('unit completion survives saves and resets on the next player turn',()=>{
 const s=fresh();assert(R.finishUnit(s,'lancer').ok);
 const loaded=R.restore(R.serialize(s));assert.equal(loaded.finishedUnits.join(','),'lancer');assert.equal(loaded.phase,'player');
 for(const id of ['cavalry','engineer','flying'])assert(R.finishUnit(loaded,id).ok);
 loaded.enemyQueue=[];R.nextEnemy(loaded);assert.equal(loaded.phase,'player');assert.equal(loaded.finishedUnits.length,0);assert.equal(loaded.turn,2);
});
test('same seed produces identical initial state',()=>assert.equal(R.serialize(fresh()),R.serialize(fresh())));
test('different seed changes draw order',()=>assert.notEqual(R.serialize(R.create(1)),R.serialize(R.create(2))));
test('energy is gained and a card drawn from the same unit',()=>{
 const s=fresh(),a=R.unit(s,'lancer'),b=R.unit(s,'cavalry'),before=JSON.stringify(b);assert(R.play(s,a.id,a.hand.indexOf('breath')).ok);assert.equal(a.energy,1);assert.equal(a.hand.length,5);assert.equal(JSON.stringify(b),before);assert.equal(total(a),15);
});
test('invalid unaffordable attack leaves every state field unchanged',()=>{
 const {s,a,t}=setup(),before=R.serialize(s);assert(!R.play(s,a.id,a.hand.indexOf('pierce'),{id:t.id}).ok);assert.equal(R.serialize(s),before);
});
test('invalid movement does not consume a card',()=>{
 const s=fresh(),a=R.unit(s,'lancer'),before=R.serialize(s);assert(!R.play(s,a.id,a.hand.indexOf('step'),{x:0,z:0}).ok);assert.equal(R.serialize(s),before);
});
test('movement cannot finish in an occupied tile',()=>{
 const s=fresh(),a=R.unit(s,'lancer'),b=R.unit(s,'cavalry');assert(!R.targets(s,a,'step').some(p=>p.x===b.x&&p.z===b.z));
});
test('closed gate is absent from reachable movement destinations',()=>{
 const s=fresh(),a=R.unit(s,'lancer');a.x=9;a.z=8;assert(!R.targets(s,a,'step').some(p=>p.z===7&&p.x>=7&&p.x<=11));
});
test('movement consumes a movement card without consuming energy',()=>{
 const s=fresh(),a=R.unit(s,'lancer');assert(R.play(s,a.id,a.hand.indexOf('step'),{x:7,z:15}).ok);assert.equal(a.z,15);assert.equal(a.energy,0);assert(a.discard.includes('step'));assert.equal(total(a),15);
});
test('stance plus piercing strike uses enhanced base damage',()=>{
 const {s,a,t}=setup();a.energy=1;assert(R.play(s,a.id,a.hand.indexOf('brace')).ok);assert.equal(R.damagePreview(s,a,t,R.CARD.pierce),8);const hp=t.hp;assert(R.play(s,a.id,a.hand.indexOf('pierce'),{id:t.id}).ok);assert.equal(hp-t.hp,8);assert(!a.status.brace);assert.equal(a.energy,0);
});
test('enemy dodge consumes an actual card',()=>{
 const {s,a,t}=setup();t.hand=['step'];a.energy=1;a.status.brace=s.turn+1;const hp=t.hp;assert(R.play(s,a.id,a.hand.indexOf('pierce'),{id:t.id}).ok);assert.equal(t.hp,hp);assert.equal(t.hand.length,0);assert(t.discard.includes('step'));assert.equal(t.dodgedTurn,s.turn);
});
test('splash explosion damages neighboring enemies',()=>{
 const s=fresh(),a=R.unit(s,'engineer'),t=R.unit(s,'guard1'),b=R.unit(s,'guard2');a.x=8;a.z=15;t.x=8;t.z=12;b.x=9;b.z=12;t.hand=[];b.hand=[];a.energy=1;t.status.mark=2;const hp=b.hp;assert(R.play(s,a.id,a.hand.indexOf('explode'),{id:t.id}).ok);assert.equal(hp-b.hp,3);assert(!t.status.mark);
});
test('marked attack cannot target an unmarked enemy',()=>{
 const s=fresh(),a=R.unit(s,'engineer');a.energy=1;assert.equal(R.targets(s,a,'explode').length,0);
});
test('friendly swap moves both pieces and adds guard',()=>{
 const s=fresh(),a=R.unit(s,'flying'),b=R.unit(s,'engineer'),p={x:a.x,z:a.z},q={x:b.x,z:b.z};assert(R.play(s,a.id,a.hand.indexOf('swap'),{id:b.id}).ok);assert.equal(a.x,q.x);assert.equal(a.z,q.z);assert.equal(b.x,p.x);assert.equal(b.z,p.z);assert.equal(a.guard,1);assert.equal(b.guard,1);
});
test('retention only accepts retainable cards',()=>{
 const s=fresh(),a=R.unit(s,'lancer');assert(!R.retain(s,a.id,a.hand.indexOf('probe')).ok);assert(R.retain(s,a.id,a.hand.indexOf('step')).ok);assert.equal(a.kept.length,1);
});
test('retention is capped at two cards per unit',()=>{
 const s=fresh(),a=R.unit(s,'lancer');a.hand=['step','step','riposte'];assert(R.retain(s,a.id,0).ok);assert(R.retain(s,a.id,1).ok);assert(!R.retain(s,a.id,2).ok);
});
test('energy persists and retained card adds to five new draws',()=>{
 const s=fresh(),a=R.unit(s,'lancer');for(const e of R.alive(s,'enemy')){e.hand=[];e.x=3;e.z=1;}a.energy=3;R.retain(s,a.id,0);cycle(s);assert.equal(a.energy,3);assert.equal(a.hand.length,6);assert.equal(a.hand[0],'step');assert.equal(total(a),15);assert.equal(s.turn,2);
});
test('response window retains movement cards until attacks resolve',()=>{
 const {s,a,t}=setup();t.x=8;t.z=13;assert(R.endTurn(s).ok);assert(a.hand.includes('step'));
 s.pending={attacker:t.id,target:a.id,card:'raid',damage:2};const hp=a.hp;assert(R.respond(s,true).ok);assert.equal(a.hp,hp);assert(!a.hand.includes('step'));assert(a.discard.includes('step'));
});
test('discarding a response card does not shift another retained card',()=>{
 const {s,a,t}=setup();a.hand=['step','riposte','probe'];a.deck=['step','breath','brace','probe','pierce'];a.discard=[];a.energy=2;R.retain(s,a.id,1);R.endTurn(s);
 s.pending={attacker:t.id,target:a.id,card:'raid',damage:2};R.respond(s,true);s.enemyQueue=[];R.nextEnemy(s);assert.equal(a.hand[0],'riposte');assert.equal(a.hand.length,6);
});
test('counterattack requires both dodge and energy',()=>{
 const {s,a,t}=setup();a.hand=['step','riposte'];a.energy=0;R.endTurn(s);s.pending={attacker:t.id,target:a.id,card:'raid',damage:2};const before=R.serialize(s);assert(!R.respond(s,true,true).ok);assert.equal(R.serialize(s),before);
});
test('successful counterattack consumes all response resources',()=>{
 const {s,a,t}=setup();a.hand=['step','riposte'];a.energy=1;R.endTurn(s);s.pending={attacker:t.id,target:a.id,card:'raid',damage:2};const hp=t.hp;assert(R.respond(s,true,true).ok);assert.equal(a.hand.length,0);assert.equal(a.energy,0);assert(t.hp<hp);assert.equal(s.stats.dodges,1);
});
test('beacon requires courtyard completion and proximity',()=>{
 const s=fresh(),a=R.unit(s,'lancer');a.x=2;a.z=10;assert(!R.interact(s,a.id,'beacon0').ok);s.courtyardClear=true;assert(R.interact(s,a.id,'beacon0').ok);assert.equal(s.beacons[0],true);assert.equal(a.energy,1);assert(!R.interact(s,a.id,'beacon0').ok);
});
test('both beacons open gate and awaken boss',()=>{
 const s=fresh(),a=R.unit(s,'lancer');s.courtyardClear=true;a.x=2;a.z=10;R.interact(s,a.id,'beacon0');a.x=16;R.interact(s,a.id,'beacon1');assert(s.gate);assert(R.unit(s,'warden').awake);assert.equal(a.energy,2);
});
test('relic heals up to maximum and can only be picked once',()=>{
 const s=fresh(),a=R.unit(s,'lancer');a.x=16;a.z=5;a.hp-=2;assert(R.interact(s,a.id,'relic').ok);assert.equal(a.hp,a.maxHp);assert(!R.interact(s,a.id,'relic').ok);
});
test('serialized enemy response can be restored',()=>{
 const s=fresh();R.endTurn(s);R.nextEnemy(s);const r=R.restore(R.serialize(s));assert.equal(R.serialize(r),R.serialize(s));
});
test('invalid cards and impossible positions reject imported saves',()=>{
 const s=fresh();s.units[0].hand=['not-a-card'];assert.throws(()=>R.restore(JSON.stringify(s)));s.units[0].hand=['step'];s.units[0].x=-5;assert.throws(()=>R.restore(JSON.stringify(s)));
});
test('sealed boss cannot be attacked or marked from a side path',()=>{
 const s=fresh(),a=R.unit(s,'engineer'),boss=R.unit(s,'warden');a.x=9;a.z=5;a.energy=3;
 assert(!R.targets(s,a,'bolt').some(t=>t.id===boss.id));assert(!R.targets(s,a,'plant').some(t=>t.id===boss.id));
 s.gate=true;s.beacons=[true,true];assert(R.targets(s,a,'bolt').some(t=>t.id===boss.id));
});
test('splash damage cannot bypass the sleeping boss seal',()=>{
 const s=fresh(),a=R.unit(s,'engineer'),boss=R.unit(s,'warden'),shade=R.unit(s,'shade');
 a.x=9;a.z=6;a.energy=1;shade.x=9;shade.z=4;shade.hand=[];shade.status.mark=2;
 assert(R.play(s,a.id,a.hand.indexOf('explode'),{id:shade.id}).ok);assert.equal(boss.hp,boss.maxHp);
});
test('all approaches to the high court use the same half-metre steps',()=>{
 for(const x of [2,9,16]){assert.equal(R.tile(x,6).height-R.tile(x,7).height,.5);assert.equal(R.tile(x,7).height-R.tile(x,8).height,.5);}
});
test('invalid imported identity and missing response target are rejected',()=>{
 for(const change of [s=>s.units[0].id='missing',s=>s.units[1].id=s.units[0].id,s=>s.units[0].name='<img onerror=bad>',
  s=>s.units[0].status=null,s=>s.units[0].hand.push('step'),s=>s.units[0].kept=[14],s=>s.units[0].x=7.5,
  s=>s.beacons=null,s=>s.stats.cards='broken',s=>s.phase='enemy',s=>s.pending={attacker:'missing',target:'lancer',card:'raid',damage:3}]){
  const s=fresh();change(s);assert.throws(()=>R.restore(R.serialize(s)));
 }
});
test('enemy cannot charge a target diagonally without a straight lane',()=>{
 const s=fresh(),e=R.unit(s,'guard1'),a=R.unit(s,'lancer');
 for(const other of R.alive(s,'ally'))other.hp=0;a.hp=a.maxHp;a.x=7;a.z=14;e.x=8;e.z=12;e.hand=['charge'];e.energy=1;
 R.endTurn(s);s.enemyQueue=[{id:e.id,step:1}];R.nextEnemy(s);assert.equal(s.pending,null);
});
test('repeat-mark draw cannot recycle a free card indefinitely',()=>{
 const s=fresh(),a=R.unit(s,'engineer'),t=R.unit(s,'guard1');a.x=8;a.z=15;a.hand=['plant','plant'];a.deck=[];a.discard=[];t.status.mark=2;
 assert(R.play(s,a.id,0,{id:t.id}).ok);assert.equal(a.hand.length,2);
 assert(R.play(s,a.id,0,{id:t.id}).ok);assert.equal(a.hand.length,1);
 assert(R.play(s,a.id,0,{id:t.id}).ok);assert.equal(a.hand.length,0);
});
test('defeat ends an enemy response sequence',()=>{
 const {s,a,t}=setup();for(const u of R.alive(s,'ally'))u.hp=0;a.hp=1;a.hand=[];R.endTurn(s);s.phase='enemy';s.pending={attacker:t.id,target:a.id,card:'pierce',damage:5};R.respond(s,false);assert.equal(s.outcome,'defeat');assert.equal(s.phase,'over');assert.equal(s.pending,null);
});
test('finite enemy turn always returns control to player',()=>{
 for(let seed=1;seed<=30;seed++){const s=R.create(seed);cycle(s);assert(['player','over'].includes(s.phase));}
});
test('card ownership and conservation hold over many turns',()=>{
 for(let seed=30;seed<45;seed++){
  const s=R.create(seed);
  for(let round=0;round<8&&!s.outcome;round++){
   for(const a of R.alive(s,'ally')){
    for(let i=a.hand.length-1;i>=0;i--){
     const c=R.CARD[a.hand[i]];
     if(c.type==='energy'&&!R.canPlay(s,a,i))R.play(s,a.id,i);
    }
    assert.equal(total(a),15);
   }
   cycle(s);for(const a of R.alive(s,'ally'))assert.equal(total(a),15);
  }
 }
});
console.log(`SANCTUARY_RULES checks=${checks} failures=${process.exitCode?1:0}`);
