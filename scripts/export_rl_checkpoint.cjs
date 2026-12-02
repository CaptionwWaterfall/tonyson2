'use strict';
// Export the trained value-network weights (model only, no game history) into a
// browser-loadable file that formation-rules.js reads via globalThis.FormationRL.
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const tmp=path.join(require('node:os').tmpdir(),'island-rl','checkpoint.json');
const stable=path.join(root,'.rl-work','checkpoint.json');
const rootModel=path.join(root,'AI强化学习-实验模型.json');
const out=path.join(root,'web','sanctuary','formation-rl-checkpoint.js');
let source,c,m;
if(fs.existsSync(stable)){source=stable;c=JSON.parse(fs.readFileSync(stable,'utf8'));m=c.model||c;}
else if(fs.existsSync(tmp)){source=tmp;c=JSON.parse(fs.readFileSync(tmp,'utf8'));m=c.model;}
else if(fs.existsSync(rootModel)){source=rootModel;m=JSON.parse(fs.readFileSync(rootModel,'utf8'));c={history:[]};}
else{console.error('No RL checkpoint found (looked in',stable,tmp,'and',rootModel+')');process.exit(1);}
console.log('Reading weights from',source);
if(m.schema!==1||!Array.isArray(m.w1)||!Array.isArray(m.b1)||!Array.isArray(m.w2)){console.error('Unsupported checkpoint schema');process.exit(1);}
// Round to keep the embedded file small; 6 decimals is far below training noise.
const round=x=>Math.round(x*1e6)/1e6;
const statusPath=path.join(root,'AI强化学习-训练状态.json');
const status=fs.existsSync(statusPath)?JSON.parse(fs.readFileSync(statusPath,'utf8')):{};
const payload={schema:m.schema,input:m.input,hidden:m.hidden,
  w1:m.w1.map(round),b1:m.b1.map(round),w2:m.w2.map(round),b2:round(m.b2),
  trainingGames:c.history?.length||status.completedGames||0,updates:m.updates,
  aiRevision:status.aiRevision||c.aiRevision||null};
const body=`/* Reinforcement-learning value-network checkpoint. Regenerate with: node scripts/export_rl_checkpoint.cjs */
(function(g){g.FormationRL=g.FormationRL||{};g.FormationRL.checkpoint=${JSON.stringify(payload)};g.FormationRL.loaded=true;})(typeof globalThis!=='undefined'?globalThis:this);\n`;
fs.writeFileSync(out,body);
console.log(`Wrote ${out} (${(fs.statSync(out).size/1024).toFixed(1)} KiB, ${payload.updates} updates, ${payload.trainingGames} games)`);
