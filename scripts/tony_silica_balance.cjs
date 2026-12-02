'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'reports/tony-silica-balance/pre-diagonal');
const sha = source => crypto.createHash('sha256').update(source).digest('hex');
const variants = {
  baseline: {},
  knife_1: { tony_knife: { value: 1 } },
  divine_2: { tony_divine: { value: 2 } },
  staff_cost_2: { tony_staff: { cost: 2 } },
  survival_no_defense: { tony_survival: { defense: 0 } },
  wall_hp_4: { silica_wall: { wallHp: 4 }, silica_wall2: { wallHp: 4 } },
  outpost_hp_3: { silica_outpost: { hp: 3 } },
};
function load(source, variant) {
  const sandbox = { module: { exports: {} }, console, JSON, Math };
  vm.runInNewContext(source, sandbox, { filename: 'isolated-formation-rules.js' });
  const R = sandbox.module.exports;
  for (const [id, patch] of Object.entries(variants[variant])) Object.assign(R.cards[id], patch);
  return R;
}
function match(R, task, level, limits) {
  const started = Date.now();
  const s = R.create(task.decks[0], task.decks[1], task.seed);
  let actions = 0, phaseActions = 0, endedTurns = 0, reason = null;
  const plays = [{}, {}], extras = [{}, {}], damage = [0, 0], baseDamage = [0, 0];
  const mulligans = [0, 0], attacks = [0, 0], equipmentAbilities = [{}, {}];
  while (s.winner === null && s.turn <= limits.rounds) {
    if (actions >= limits.actions || phaseActions >= limits.phaseActions) {
      reason = 'action_limit'; break;
    }
    if (Date.now() - started > limits.milliseconds) { reason = 'wallclock_timeout'; break; }
    const side = s.side;
    const a = R.ai(s, side, level);
    if (!a) throw Error('AI returned no action');
    const card = a.type === 'play' ? s.players[side].hand[a.index] : a.card;
    const entities = new Map(R.entities(s).map(u => [u.id, { side: u.side, base: !!u.base }]));
    const ability = a.type === 'equipment' ? `${R.get(s, a.id).equipment[a.slot]}:${a.ability}:${a.mode || ''}` : null;
    const result = R.act(s, a);
    if (!result.ok) throw Error(JSON.stringify({ task, a, error: result.error }));
    if (a.type === 'play') plays[side][card] = (plays[side][card] || 0) + 1;
    if (a.type === 'extra') extras[side][card] = (extras[side][card] || 0) + 1;
    if (a.type === 'redraw') mulligans[side]++;
    if (a.type === 'attack') {
      attacks[side]++;
      assert.ok(s.players[side].attacksUsed <= 3, 'More than three attacks');
    }
    if (ability) equipmentAbilities[side][ability] = (equipmentAbilities[side][ability] || 0) + 1;
    for (const e of result.events || []) if (e.type === 'damage') {
      const t = entities.get(e.id);
      if (t && t.side !== side) {
        damage[side] += e.amount;
        if (t.base) baseDamage[side] += e.amount;
      }
    }
    s.log = [];
    actions++; phaseActions++;
    if (a.type === 'end') { endedTurns++; phaseActions = 0; }
  }
  if (s.winner === null && !reason) reason = 'round_limit';
  return {
    ...task, winner: s.winner, winnerDeck: s.winner === null ? null : task.decks[s.winner],
    outcome: s.winner === null ? reason : 'base_destroyed',
    rounds: s.turn, endedTurns, actions, elapsedMs: Date.now() - started,
    baseHp: s.bases.map(u => u.hp), remainingUnits: s.players.map((_, side) => s.units.filter(u => u.side === side).length),
    plays, extras, mulligans, attacks, equipmentAbilities, damageOnActingSide: damage, baseDamageOnActingSide: baseDamage,
  };
}
const mean = xs => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
function wilson(wins, n) {
  if (!n) return [null, null];
  const z = 1.959963984540054, p = wins / n, d = 1 + z * z / n;
  const center = (p + z * z / (2 * n)) / d;
  const radius = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d;
  return [Math.max(0, center - radius), Math.min(1, center + radius)];
}
function bootstrap(values) {
  if (!values.length) return [null, null];
  let seed = 719382;
  const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const samples = Array.from({ length: 10000 }, () => {
    let total = 0;
    for (let j = 0; j < values.length; j++) total += values[Math.floor(rand() * values.length)];
    return total / values.length;
  }).sort((a, b) => a - b);
  return [samples[250], samples[9750]];
}
function summary(games) {
  const wins = games.filter(g => g.winnerDeck === 'tony').length;
  const losses = games.filter(g => g.winnerDeck === 'silica').length;
  const groups = [...new Set(games.map(g => g.pair))].map(pair => games.filter(g => g.pair === pair));
  return {
    games: games.length, seedPairs: groups.length, tonyWins: wins, silicaWins: losses,
    unfinished: games.length - wins - losses,
    unfinishedReasons: Object.fromEntries(['round_limit', 'action_limit', 'wallclock_timeout'].map(k => [k, games.filter(g => g.outcome === k).length])),
    tonyWinRateAllGames: games.length ? wins / games.length : null,
    tonyWinRateDecisive: wins + losses ? wins / (wins + losses) : null,
    tonyWinRateWilson95: wilson(wins, games.length),
    tonyWinRateSeedClusterBootstrap95: bootstrap(groups.map(gs => mean(gs.map(g => +(g.winnerDeck === 'tony'))))),
    unresolvedNotAdjudicatedBounds: games.length ? [wins / games.length, 1 - losses / games.length] : null,
    tonyFirst: seat(games.filter(g => g.decks[0] === 'tony')),
    tonySecond: seat(games.filter(g => g.decks[1] === 'tony')),
    averageRounds: mean(games.map(g => g.rounds)), averageActions: mean(games.map(g => g.actions)),
    averageSeconds: mean(games.map(g => g.elapsedMs / 1000)),
  };
}
function seat(games) {
  const wins = games.filter(g => g.winnerDeck === 'tony').length;
  return { games: games.length, tonyWins: wins, unfinished: games.filter(g => g.winner === null).length, winRate: games.length ? wins / games.length : null, wilson95: wilson(wins, games.length) };
}
function pairedDelta(base, test) {
  const changes = [...new Set(base.map(g => g.pair))].map(pair => {
    const originals = base.filter(g => g.pair === pair);
    return mean(originals.map(g => {
      const t = test.find(v => v.pair === g.pair && v.order === g.order);
      assert.ok(t);
      return +(t.winnerDeck === 'tony') - +(g.winnerDeck === 'tony');
    }));
  });
  const transitions = {};
  for (const g of base) {
    const t = test.find(v => v.pair === g.pair && v.order === g.order);
    const key = `${g.winnerDeck || 'unfinished'} -> ${t.winnerDeck || 'unfinished'}`;
    transitions[key] = (transitions[key] || 0) + 1;
  }
  const delta = mean(changes);
  return {
    tonyWinRateDelta: delta, seedPairBootstrap95: bootstrap(changes), transitions,
    unresolvedSensitivityBounds: [
      delta - base.filter(g => g.winner === null).length / base.length,
      delta + test.filter(g => g.winner === null).length / test.length,
    ],
    note: 'Unfinished games are not wins or losses. Delta measures recorded Tony wins per scheduled game, not an adjudicated eventual win rate. Sensitivity bounds are not confidence intervals.',
  };
}
function pool(source, tasks, variant, level, limits, workers, onRecord = () => {}) {
  let next = 0;
  return Promise.all(Array.from({ length: Math.min(workers, tasks.length) }, () => new Promise((resolve, reject) => {
    const rows = [];
    const w = new Worker(__filename, { workerData: { source, variant, level, limits } });
    w.on('error', reject);
    w.on('exit', code => { if (code) reject(Error(`Worker exit ${code}`)); else resolve(rows); });
    w.on('message', row => {
      rows.push(row);
      onRecord(row);
      console.log(`${variant} ${row.pair}/${row.order}: ${row.winnerDeck || row.outcome}, ${row.rounds} rounds, ${(row.elapsedMs / 1000).toFixed(1)}s`);
      dispatch();
    });
    function dispatch() {
      if (next < tasks.length) w.postMessage(tasks[next++]);
      else w.postMessage(null);
    }
    dispatch();
  }))).then(groups => groups.flat().sort((a, b) => a.pair - b.pair || a.order - b.order));
}
function save(dir, name, value) { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, name), JSON.stringify(value, null, 2) + '\n'); }
const pct = x => x === null ? 'n/a' : `${(100 * x).toFixed(1)}%`;
const interval = xs => xs.map(pct).join(' to ');
function markdown(report) {
  const rows = ['# Tony vs Silica Balance Simulation', '', `Status: ${report.status}`, '',
    `Engine SHA-256: \`${report.engineSha256}\``, `Generated: ${report.createdAt}`, '',
    '## Protocol', '',
    `Both sides use production **${report.protocol.ai}** AI. ${report.protocol.pairs} paired seeds, two seat orders per seed, ${report.protocol.gamesPerVariant} games per scenario.`,
    report.protocol.pairing, report.protocol.mirrors,
    `Limits: ${report.protocol.limits.rounds} rounds, ${report.protocol.limits.actions} total actions, ${report.protocol.limits.phaseActions} actions per turn, ${report.protocol.limits.milliseconds / 1000} seconds per game.`,
    report.protocol.opening, report.protocol.confidence, '',
    '## Results', '',
    '| Scenario | Tony / Silica wins | Unfinished | Tony win rate (all) | Wilson 95% | Seed-cluster 95% |',
    '|---|---:|---:|---:|---|---|'];
  for (const [id, scenario] of Object.entries(report.scenarios)) {
    const s = scenario.summary;
    rows.push(`| ${id} | ${s.tonyWins} / ${s.silicaWins} | ${s.unfinished} | ${pct(s.tonyWinRateAllGames)} | ${interval(s.tonyWinRateWilson95)} | ${interval(s.tonyWinRateSeedClusterBootstrap95)} |`);
  }
  const baseline = report.scenarios.baseline?.summary;
  if (baseline) rows.push('', `Tony first: ${baseline.tonyFirst.tonyWins}/${baseline.tonyFirst.games}, ${pct(baseline.tonyFirst.winRate)} (Wilson 95% ${interval(baseline.tonyFirst.wilson95)}).`,
    `Tony second: ${baseline.tonySecond.tonyWins}/${baseline.tonySecond.games}, ${pct(baseline.tonySecond.winRate)} (Wilson 95% ${interval(baseline.tonySecond.wilson95)}).`,
    `Unfinished breakdown: ${JSON.stringify(baseline.unfinishedReasons)}. No unresolved game is silently scored as a draw or awarded to the material leader.`,
    `Mean ${baseline.averageRounds.toFixed(1)} rounds, ${baseline.averageActions.toFixed(1)} actions per game.`);
  rows.push('', '## Isolated Nerf Tests', '', report.protocol.ablations);
  for (const [id, scenario] of Object.entries(report.scenarios)) if (scenario.pairedDelta) rows.push('',
    `- **${id}**: \`${JSON.stringify(scenario.patch)}\`; Tony win-rate change ${(100 * scenario.pairedDelta.tonyWinRateDelta).toFixed(1)} percentage points; paired-seed bootstrap 95% ${interval(scenario.pairedDelta.seedPairBootstrap95)}.`);
  rows.push('', 'These are candidate interventions, not applied balance changes. A zero observed effect does not prove a card is balanced; a saturated matchup or unchanged AI choices can hide its value.',
    '', '## Deck Lists', '');
  for (const deck of report.decks) {
    rows.push(`### ${deck.name}`, '', '| Card | Copies | Cost | HP / ATK / Range / Move |', '|---|---:|---:|---|');
    for (const card of deck.cards) rows.push(`| ${card.name} (\`${card.id}\`) | ${card.count} | ${card.cost || 0} | ${['hp', 'atk', 'range', 'move'].map(k => card[k] ?? '-').join(' / ')} |`);
    rows.push('', `Extra: ${deck.extraCards.map(c => `${c.name} (${c.hp}/${c.atk}/${c.range}/${c.move})`).join(', ')}.`, '');
  }
  rows.push('## Limitations', '', ...report.protocol.limitations.map(s => `- ${s}`),
    '- Win-rate deltas are exploratory across several candidates; no multiple-comparison correction or independent confirmation set.',
    '- Damage diagnostics count damage inflicted during the acting side\'s action; passive poison damage is not credited to the poisoning card.',
    '', `Engine unchanged on disk at completion: ${report.engineUnchangedSinceSnapshot}.`,
    `Elapsed wall time: ${report.elapsedSeconds.toFixed(1)} seconds. Detailed per-game records and full card effects are in report.json.`, '');
  return rows.join('\n');
}
async function main() {
  const args = process.argv.slice(2);
  const get = (k, fallback) => args.find(a => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? fallback;
  const benchmark = args.includes('--benchmark');
  assert.ok(benchmark || args.includes('--parent-ready'), 'Final simulation requires explicit parent notification and --parent-ready.');
  const pairs = Number(get('pairs', benchmark ? 1 : 100)), workers = Number(get('workers', 2));
  const engine = get('engine', process.env.ENGINE);
  assert.ok(engine, 'Explicit --engine=SNAPSHOT.cjs (or ENGINE) is required; production is never loaded implicitly.');
  const enginePath = fs.realpathSync(engine);
  assert.notEqual(enginePath, path.join(ROOT, 'web/sanctuary/formation-rules.js'), 'Use a preserved engine snapshot, not changing production.');
  assert.ok(Number.isInteger(pairs) && pairs > 0 && Number.isInteger(workers) && workers > 0);
  const level = get('ai', 'normal'), source = fs.readFileSync(enginePath, 'utf8');
  const selected = get('variants', 'baseline').split(',');
  for (const id of selected) assert.ok(variants[id], `Unknown variant ${id}`);
  const limits = { rounds: Number(get('rounds', 100)), actions: 12000, phaseActions: 160, milliseconds: Number(get('timeout-ms', 600000)) };
  const tasks = Array.from({ length: pairs }, (_, pair) => [0, 1].map(order => ({
    pair, order, seed: (20261201 + pair * 100003) >>> 0, decks: order ? ['silica', 'tony'] : ['tony', 'silica'],
  }))).flat();
  const R = load(source, 'baseline');
  const report = {
    status: benchmark ? 'BENCHMARK ONLY - PRE-READY RULES; NOT A BALANCE RESULT' : 'final_snapshot',
    createdAt: new Date().toISOString(), node: process.version, enginePath, engineSha256: sha(source),
    protocol: {
      ai: level, symmetricAI: true, pairs, gamesPerVariant: tasks.length, limits,
      pairing: 'Same engine seed in both deck-seat orders; seat 0 starts. Shuffle streams are seat-based, so identical seed does not imply identical deck-specific draws after swapping.',
      mirrors: 'No same-deck mirrors; both Tony/Silica seat orders are included.',
      opening: 'Unmodified R.create and R.ai: 3 initial cards, resource-free hand mulligan, no opening land in either designed deck, 3 cards drawn at own turn start.',
      confidence: '95% Wilson intervals are descriptive independent-game reference; 10,000-resample seed-pair cluster bootstrap preserves paired outcomes. Extreme samples can give degenerate bootstrap intervals; inspect Wilson too.',
      ablations: 'One card parameter change per scenario (wall HP changes both versions). Isolated VM card tables only; no production file writes; same seed pairs, AI and limits.',
      limitations: ['Normal AI uses depth-3 width-3 beam with pruned candidates, not optimal play.', 'AI hides opponent hand and deck order, but production filter-card shortcut uses revealed top-three choice.', 'Seat-swapping balances starting order, not every spatial or draw-stream bias.', 'No human skill inference, no proof of global card balance; card play counts are diagnostic, not causal attribution.', 'Round/action/wall-clock cutoffs remain unresolved, not adjudicated draws.'],
    },
    decks: ['tony', 'silica'].map(id => ({ ...JSON.parse(JSON.stringify(R.deck(id))), cards: Object.entries(R.deck(id).list).map(([card, count]) => ({ ...JSON.parse(JSON.stringify(R.cards[card])), count })), extraCards: R.deck(id).extra.map(card => JSON.parse(JSON.stringify(R.cards[card]))) })),
    scenarios: {},
  };
  const dir = get('outdir', benchmark ? '/tmp/tony-silica-benchmark' : OUT);
  const resume = get('resume', '');
  assert.ok(resume || !fs.existsSync(path.join(dir, 'report.json')), 'Existing report: supply --resume to avoid overwriting results.');
  if (resume) {
    assert.ok(!benchmark, 'Cannot resume a benchmark as final results');
    const previous = JSON.parse(fs.readFileSync(resume, 'utf8'));
    assert.equal(previous.status, 'final_snapshot');
    assert.equal(previous.engineSha256, report.engineSha256, 'Engine changed: rerun baseline');
    assert.deepEqual(previous.protocol, report.protocol, 'Protocol changed: rerun baseline');
    report.scenarios = previous.scenarios;
    report.resumedFrom = path.resolve(resume);
  }
  save(dir, 'protocol.json', report);
  const batchGames = Number(get('batch-games', tasks.length));
  assert.ok(Number.isInteger(batchGames) && batchGames > 0);
  const started = Date.now();
  for (const variant of selected) {
    const byKey = new Map();
    function accept(row) {
      const task = tasks.find(t => t.pair === row.pair && t.order === row.order);
      assert.ok(task, 'Record outside requested seed set');
      for (const key of ['seed', 'decks']) assert.deepEqual(row[key], task[key], `Mismatched ${key}`);
      assert.ok([null, 0, 1].includes(row.winner), 'Missing completed result');
      assert.equal(row.winnerDeck, row.winner === null ? null : row.decks[row.winner]);
      assert.ok(['base_destroyed', 'round_limit', 'action_limit', 'wallclock_timeout'].includes(row.outcome));
      assert.equal(row.outcome === 'base_destroyed', row.winner !== null);
      const key = `${row.pair}/${row.order}`;
      if (byKey.has(key)) assert.deepEqual(byKey.get(key), row, 'Conflicting duplicate result');
      else byKey.set(key, row);
    }
    const prior = report.scenarios[variant];
    if (prior) {
      assert.deepEqual(prior.patch, variants[variant]);
      prior.games.forEach(accept);
    }
    const checkpointName = `${variant}.checkpoint.json`;
    const checkpointPath = path.join(dir, checkpointName);
    if (fs.existsSync(checkpointPath)) {
      const checkpoint = JSON.parse(fs.readFileSync(checkpointPath, 'utf8'));
      assert.equal(checkpoint.engineSha256, report.engineSha256);
      assert.deepEqual(checkpoint.protocol, report.protocol);
      assert.deepEqual(checkpoint.patch, variants[variant]);
      checkpoint.games.forEach(accept);
    }
    const pending = tasks.filter(t => !byKey.has(`${t.pair}/${t.order}`)).slice(0, batchGames);
    console.log(`${variant}: reuse ${byKey.size}/${tasks.length}; run ${pending.length} games from frozen ${report.engineSha256}`);
    await pool(source, pending, variant, level, limits, workers, row => {
      accept(row);
      save(dir, checkpointName, {
        engineSha256: report.engineSha256, protocol: report.protocol,
        patch: variants[variant], games: [...byKey.values()],
      });
      save(dir, 'progress.json', {
        variant, completed: byKey.size, expected: tasks.length,
        updatedAt: new Date().toISOString(), engineSha256: report.engineSha256,
      });
    });
    const games = [...byKey.values()].sort((a, b) => a.pair - b.pair || a.order - b.order);
    const complete = games.length === tasks.length;
    report.scenarios[variant] = { patch: variants[variant], complete, summary: summary(games), games };
    if (complete && variant !== 'baseline' && report.scenarios.baseline?.games.length === tasks.length) report.scenarios[variant].pairedDelta = pairedDelta(report.scenarios.baseline.games, games);
    report.elapsedSeconds = (Date.now() - started) / 1000;
    report.elapsedSecondsScope = 'This invocation only; per-game elapsedMs is preserved on resume.';
    report.engineUnchangedSinceSnapshot = sha(fs.readFileSync(enginePath, 'utf8')) === sha(source);
    report.productionRead = false;
    save(dir, 'report.json', report);
    fs.writeFileSync(path.join(dir, 'report.md'), markdown(report));
    console.log(JSON.stringify({ variant, ...report.scenarios[variant].summary, totalSeconds: report.elapsedSeconds }, null, 2));
  }
}
if (isMainThread && require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
else if (isMainThread) module.exports = { load, match, summary, pairedDelta, variants, sha };
else {
  const R = load(workerData.source, workerData.variant);
  parentPort.on('message', task => {
    if (task === null) { parentPort.close(); return; }
    parentPort.postMessage(match(R, task, workerData.level, workerData.limits));
  });
}
