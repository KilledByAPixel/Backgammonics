// How fast the engine is, in node:  node tools/bench.js [--list]
// Times the decisions the coach asks for over 30 fixture positions (contact,
// crashed and race; the same 30 are embedded in bench.html, which times them
// through the workers in a browser): ranking the plays of a roll at 0, 1 and
// 2 ply, cubeless and cubeful, and reading a position before the roll at 2-ply
// with the cube. Then what the time goes on: 0-ply evaluations per second, and
// how a 2-ply ranking splits between the net's inputs, its forward pass and
// the search around them.
// --list prints the 30 jobs as JSON, for bench.html.
import fs from 'node:fs';
import { fromPositionId } from '../src/board.js';
import { Engine } from '../src/engine/engine.js';
import { CLASS, classify } from '../src/engine/classify.js';
import { contactInputs, crashedInputs, raceInputs } from '../src/engine/inputs.js';
import { sanityCheck } from '../src/engine/eval.js';
import { loadNets, loadBearoff } from './engine-io.js';

// The first of each kind in the fixture set that leave a choice.
const WANT = { contact: 16, crashed: 6, race: 8 };
const FIX = JSON.parse(fs.readFileSync(new URL('../test/fixtures/gnubg.json', import.meta.url), 'utf8'));
const JOBS = [];
for (const [kind, n] of Object.entries(WANT)) JOBS.push(...FIX.positions.filter(f => f.class === kind && f.plays0.length > 1).slice(0, n));

if (process.argv.includes('--list')) {
  console.log(JSON.stringify(JOBS.map(f => ({ id: f.id, dice: f.dice }))));
  process.exit(0);
}

const nets = loadNets(), bearoff = loadBearoff();
const jobOf = (f, dice) => { const pos = fromPositionId(f.id); return { pts1: [...pos.pts[1]], pts2: [...pos.pts[2]], turn: pos.turn, cube: { value: 1, owner: 0 }, dice }; };
const median = a => { const s = a.slice().sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
const ms = x => x.toFixed(x < 10 ? 2 : x < 100 ? 1 : 0).padStart(8);

// One engine for a series, as in a game: what one decision read is there for the next.
function series(opts, withDice = true) {
  const engine = new Engine({ nets, bearoff }), times = [];
  for (const f of JOBS) {
    const j = jobOf(f, withDice ? f.dice : null), t = performance.now();
    engine.run(j, opts);
    times.push(performance.now() - t);
  }
  return times;
}

console.log(`node ${process.version}, ${JOBS.length} positions (${Object.entries(WANT).map(([k, n]) => `${n} ${k}`).join(', ')}); times in ms\n`);
console.log('decision                             median     worst     total');
const report = (label, times) => console.log(`${label.padEnd(33)}${ms(median(times))}  ${ms(Math.max(...times))}  ${ms(times.reduce((a, b) => a + b, 0))}`);
series({ plies: 1 });       // warm up the compiler; not reported
let twoPly = null;
for (const plies of [0, 1, 2]) for (const cubeful of [false, true]) {
  const times = series({ plies, cubeful });
  if (plies === 2 && !cubeful) twoPly = times;
  report(`rank plays, ${plies}-ply${cubeful ? ', cubeful' : ''}`, times);
}
report('before the roll, 2-ply, cubeful', series({ plies: 2, cubeful: true }, false));
report('before the roll, 2-ply, cubeless', series({ plies: 2 }, false));

// The positions a 2-ply ranking evaluates, and how many there are.
const probe = new Engine({ nets, bearoff }), ev = probe.ev, evaluate = ev.evaluate.bind(ev);
const seen = [];
let evals = 0;
ev.evaluate = (me, them, out) => { if (evals++ % 16 === 0) seen.push([me.slice(), them.slice()]); evaluate(me, them, out); };
for (const f of JOBS) probe.run(jobOf(f, f.dice), { plies: 2 });
ev.evaluate = evaluate;

const out = new Float32Array(5), inputs = new Float32Array(250);
const fill = { [CLASS.CONTACT]: contactInputs, [CLASS.CRASHED]: crashedInputs, [CLASS.RACE]: raceInputs };
const timed = work => {
  for (const s of seen) work(s);        // warm up
  const reps = 3, t = performance.now();
  for (let r = 0; r < reps; r++) for (const s of seen) work(s);
  return (performance.now() - t) * 1000 / (reps * seen.length);     // microseconds each
};
const usEval = timed(([me, them]) => ev.evaluate(me, them, out));
const usInputs = timed(([me, them]) => { const f = fill[classify(me, them)]; if (f) f(me, them, inputs); });
const usCheck = timed(([me, them]) => sanityCheck(me, them, out, ev.maxTurns));
// what is left of an evaluation is the forward pass (and, for the few bearoffs, the table)
const usForward = usEval - usInputs - usCheck;
const noNet = seen.filter(([me, them]) => !fill[classify(me, them)]).length;

const total = twoPly.reduce((a, b) => a + b, 0), inEval = evals * usEval / 1000;
const pct = x => `${(100 * x / total).toFixed(0)}%`.padStart(4);
console.log(`\n0-ply evaluation: ${Math.round(1e6 / usEval).toLocaleString('en-US')} per second (${usEval.toFixed(1)} us each, over ${seen.length.toLocaleString('en-US')} positions of the 2-ply rankings; ${(100 * noNet / seen.length).toFixed(1)}% of them need no net)`);
console.log(`a 2-ply ranking: ${Math.round(evals / JOBS.length).toLocaleString('en-US')} evaluations on average, ${(total / JOBS.length).toFixed(0)} ms`);
console.log('where the time of the 2-ply rankings goes (evaluations counted; the parts of one timed apart, the forward pass by subtraction):');
console.log(`  the net's inputs      ${pct(evals * usInputs / 1000)}   ${usInputs.toFixed(1)} us an evaluation (with classing the position)`);
console.log(`  the forward pass      ${pct(evals * usForward / 1000)}   ${usForward.toFixed(1)} us`);
console.log(`  the sanity check      ${pct(evals * usCheck / 1000)}   ${usCheck.toFixed(1)} us`);
console.log(`  the search            ${pct(total - inEval)}   (move generation, the cache, sorting)`);
