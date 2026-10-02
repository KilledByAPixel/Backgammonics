// Shows the coach at work: plays a seeded game between two levels in node,
// grades every play with a 2-ply cubeless read (the play made is a key play
// of the read, so it is read as deep as the best: coach.js gradePlay) and prints the verdict and the
// reasons as a beginner and as a strong player are told them. For reading the
// sentences against the positions they are about.
//   node tools/explain-demo.js [seed=1] [level1=2] [level2=5]
// The two levels choose their plays at 0-ply (Sprout against River by
// default), so a game takes a minute or two; the coach's read is what costs.
// Each flagged play is printed with the position before it, both sides in the
// mover's numbering, and the facts as explain.js found them (a fact holds()
// kept for a strong player is marked +, one it dropped -).
import { Position, opp, applySteps, outcome, positionId, formatPlay } from '../src/board.js';
import { rng, rollDice } from '../src/dice.js';
import { Engine } from '../src/engine/engine.js';
import { loadNets, loadBearoff } from './engine-io.js';
import { LEVELS, levelSearch, pickLevelPlay } from '../src/levels.js';
import { annotate, gradePlay } from '../src/coach.js';
import { playFacts, holds } from '../src/explain.js';
import { levelGrade, lossText, verdict, describe } from '../src/wording.js';

const [seed = 1, l1 = 2, l2 = 5] = process.argv.slice(2).map(Number);
const levels = [null, LEVELS[l1], LEVELS[l2]];
if (!levels[1] || !levels[2]) { console.error('usage: node tools/explain-demo.js [seed] [level1] [level2]'); process.exit(1); }
const engine = new Engine({ nets: loadNets(), bearoff: loadBearoff() });
const NAMES = [null, 'Light', 'Dark'];

// A side's checkers as "24:2 13:5 bar:1", in `as`'s numbering.
function checkers(pos, side, as) {
  const out = [];
  for (let i = 24; i >= 0; i--) {
    const n = pos.pts[side][i];
    if (n) out.push(`${i === 24 ? 'bar' : side === as ? i + 1 : 24 - i}:${n}`);
  }
  return out.join(' ') || 'none';
}

const dice = rng(seed), rand = rng(seed + 77);
const count = { graded: 0, flagged: 0, reason: 0, none: 0 };
let pos = Position.start(1);
console.log(`Seed ${seed}: ${NAMES[1]} is ${levels[1].name}, ${NAMES[2]} is ${levels[2].name}. Coach at 2-ply, cubeless.\n`);
for (let turn = 1; turn <= 1000 && !outcome(pos); turn++) {
  const roll = rollDice(dice), me = pos.turn, lv = levels[me];
  const job = { pts1: [...pos.pts[1]], pts2: [...pos.pts[2]], turn: me, cube: { ...pos.cube }, dice: roll };
  // No time limits here (the page has them): the same seed gives the same game and the same reads on any machine.
  const steps = pickLevelPlay(engine.run(job, { ...levelSearch(lv), maxTime: Infinity }), lv, pos, roll, rand);
  const next = applySteps(pos, steps);
  next.turn = opp(me);

  // The play made is read as deep as the best play, as the page's coach does (coach-queue.js).
  const read = annotate(engine.run(job, { plies: 2, maxTime: Infinity, keys: [next.key()] }));
  const g = gradePlay(read, next.key());
  if (g && (g.shallow || g.played.plies !== g.best.plies)) throw new Error(`turn ${turn}: the play was graded from a read at ${g.played.plies}-ply against a best play at ${g.best.plies}-ply`);
  const head = `${String(turn).padStart(3)}. ${NAMES[me]} ${roll[0]}-${roll[1]}: `;
  if (!g) console.log(`${head}${formatPlay(steps)} (forced)`);
  else {
    count.graded++;
    const played = read.plays.find(p => p.key === next.key()), best = read.plays[0];
    const facts = playFacts({ before: pos, played, best, mover: me, reads: { played, best } });
    const kept = holds(facts, levelGrade(g, 'strong'));
    const flagged = levelGrade(g, 'strong').flagged;
    if (!flagged) console.log(`${head}${verdict(g, 'strong')}${g.grade === 'best' ? ` ${formatPlay(steps)}` : ` (${lossText(g, 'strong')})`}`);
    else {
      count.flagged++;
      count[describe(kept, { level: 'strong' }).length ? 'reason' : 'none']++;
      const ctx = level => ({ level, who: 'You', whose: 'your' });
      console.log(`${head}${positionId(pos)}`);
      console.log(`       ${NAMES[me]}: ${checkers(pos, me, me)}`);
      console.log(`       ${NAMES[opp(me)]}: ${checkers(pos, opp(me), me)} (in ${NAMES[me]}'s numbering)`);
      for (const level of ['beginner', 'strong']) {
        // The reasons follow the grade as this level is shown it.
        const lines = [verdict(g, level), `(${lossText(g, level)})`, ...describe(holds(facts, levelGrade(g, level)), ctx(level))];
        console.log(`     ${level.padEnd(8)} ${lines.join(' ')}`);
      }
      for (const f of facts) console.log(`       ${kept.includes(f) ? '+' : '-'} ${JSON.stringify(f)}`);
    }
  }
  pos = next;
}
const o = outcome(pos);
console.log(`\n${o ? `${NAMES[o.winner]} wins ${['', 'a single game', 'a gammon', 'a backgammon'][o.mult]}.` : 'The game did not finish.'}`);
console.log(`Graded plays: ${count.graded}. Inaccuracy or worse: ${count.flagged}, of which ${count.reason} with a reason and ${count.none} without.`);
