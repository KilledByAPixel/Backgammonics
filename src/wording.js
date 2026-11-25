// What the coach says about a decision, for the player's level: turns grades
// (coach.js) and facts (explain.js) into sentences. Levels: 'beginner' (plain
// words, whole numbers), 'club' (an improving player: the beginner's sentence,
// with percentages where it has no number of its own) and 'strong' (terse, in the game's own terms).
// The sentences say what the facts say and no more.
import { formatPlay, opp } from './board.js';
import { GRADES } from './coach.js';
import { shots, contact, pipLead } from './concepts.js';
import { PRIME_MIN } from './explain.js';
import { stepWords } from './access.js';

export const COACH_FOR = [
  { key: 'auto', name: 'Match the AI level' },
  { key: 'beginner', name: 'Beginner' },
  { key: 'club', name: 'Improving player' },
  { key: 'strong', name: 'Strong player' },
];

// 'auto' follows the AI level (index into LEVELS): Pebble to Sprout are for
// beginners, the rest for improving players. Auto never gives 'strong': the
// notation and the bare equities are chosen, not assumed from a strong AI.
export function resolveLevel(coachFor, aiLevel) {
  if (coachFor !== 'auto') return coachFor;
  return aiLevel <= 2 ? 'beginner' : 'club';
}

// A play as the coach says it: in words ("13 to 9, 6 to 5") below 'strong',
// in the game's notation ("13/9 6/5") at 'strong'. steps are the mover's own.
export const playWords = (steps, level) => level === 'strong' ? formatPlay(steps) : stepWords(steps);

// The grade each level shows for each underlying grade: beginners are not
// shown inaccuracies as faults.
const SHOWN = {
  beginner: { best: 'best', good: 'good', inaccuracy: 'good', mistake: 'mistake', blunder: 'blunder' },
  club: { best: 'best', good: 'good', inaccuracy: 'inaccuracy', mistake: 'mistake', blunder: 'blunder' },
  strong: { best: 'best', good: 'good', inaccuracy: 'inaccuracy', mistake: 'mistake', blunder: 'blunder' },
};
const BEGINNER_LABELS = { best: 'Best move', good: 'Good move', mistake: 'Mistake', blunder: 'Big mistake' };

export const gradeLabel = (key, level) => (level === 'beginner' && BEGINNER_LABELS[key]) || GRADES[key].label;

// The grade as a level shows it. Flagged decisions are the ones marked on the
// board, the graph and in the review.
export function levelGrade(g, level, facts = []) {
  const key = SHOWN[level][g.grade];
  return { key, label: gradeLabel(key, level), color: GRADES[key].color, ink: GRADES[key].ink, flagged: key !== 'best' && key !== 'good' };
}

const FAULTS = ['inaccuracy', 'mistake', 'blunder'];
const games = n => `${n} ${n === 1 ? 'game' : 'games'}`;
const pct = x => `${Math.round(x * 100)}%`;

// What a decision cost: for beginners and improving players in games out of
// 100 (from the winning chance given up), for strong players in equity. A fault that costs under 1 game
// in 100 costs gammons instead, so the beginner is told the points
// (equity times 100): never "less than 1 game" beside a fault.
export function lossText(g, level) {
  if (level === 'strong') return `−${g.loss.toFixed(3)}`;
  const n = Math.round(g.wrLoss * 100);
  if (n >= 1) return `gave up about ${games(n)} in 100`;
  if (!FAULTS.includes(g.grade)) return 'gave up less than 1 game in 100';
  const points = Math.round(g.loss * 100);
  return `gave up about ${points} ${points === 1 ? 'point' : 'points'} in 100 games`;
}

// The headline, as plain text (it is also what is spoken): the grade, the
// play, and the better play, each a sentence.
export function verdict(g, level, shown = levelGrade(g, level)) {
  if (g.grade === 'best') return 'Best move.';
  const played = playWords(g.played.steps, level), best = playWords(g.best.steps, level);
  return `${shown.label}. Played ${played}. ${shown.flagged ? 'Better' : 'A little better'} was ${best}.`;
}

// Words for the side whose decision it is. ctx.who is 'You' (the default),
// or a name to start a sentence with ('The AI', 'Light', 'Dark'); ctx.whose is
// its possessive ('your', 'its', "Light's"; 'its' when not given).
function words(ctx = {}) {
  const you = !ctx.who || ctx.who === 'You';
  const Who = you ? 'You' : ctx.who;
  return {
    you, Who,
    who: you ? 'you' : Who.replace(/^The /, 'the '),      // inside a sentence
    they: you ? 'you' : 'it',                               // once the side has been named
    whose: you ? 'your' : ctx.whose || 'its',
    their: you ? 'their' : 'the other side\'s',            // the opponent's
    verb: (plain, third) => you ? plain : third,
  };
}

// A point by its number in its owner's numbering; the 7-point is the bar-point.
const pointText = i => i === 6 ? 'bar-point' : `${i + 1}-point`;
const HIT_PIPS = 4;   // a hit that sends a checker back fewer pips than this is said without the number
const pips = n => `${n} ${n === 1 ? 'pip' : 'pips'}`;
// Club is the beginner's sentence. Where that sentence has no number and the
// strong form has percentages (gammons and backgammons won or lost by a
// play), they are added in brackets before the full stop. Where the
// beginner's sentence states the number already (the cube sentences),
// nothing is added.
const withFigures = (sentence, figures) => `${sentence.slice(0, -1)} (${figures}).`;

// Where a point lies, as a clause to follow it (", a strong point in your home
// board"), or nothing for an outer point. Only the 4-, 5- and 6-points are called strong.
function pointWhere(f, w) {
  return f.name === 'home' ? (f.point >= 3 ? `, a strong point in ${w.whose} home board` : `, in ${w.whose} home board`)
    : f.name === 'bar' ? `, next to ${w.whose} home board` : f.name === 'anchor' ? `, a safe point in ${w.their} home board` : '';
}

// One fact about a checker play as a sentence, or null when it is not a
// reason against the played play (a hit or point it made, fewer shots left).
function playSentence(f, level, w) {
  const B = level !== 'strong', C = level === 'club';
  switch (f.kind) {
    case 'hit': {
      if (f.which !== 'missed' || f.playedHits) return null;
      // Under HIT_PIPS the pips are not worth the words: the hit is.
      const pt = pointText(f.point), far = f.pips >= HIT_PIPS;
      if (f.count > 1) return B ? `${w.Who} could have hit ${f.count} checkers${far ? ` and sent them back ${pips(f.pips)} in all` : ''}.` : `Missed hits on ${f.count} checkers${far ? ` (${pips(f.pips)})` : ''}.`;
      return B ? `${w.Who} could have hit the checker on ${w.whose} ${pt}${far ? ` and sent it back ${pips(f.pips)}` : ''}.` : `Missed hit on the ${pt}${far ? ` (${pips(f.pips)})` : ''}.`;
    }
    case 'shots': {
      if (f.played <= f.best) return null;
      if (!B) return `Leaves ${f.played} ${f.played === 1 ? 'shot' : 'shots'}; the better play leaves ${f.best || 'none'}.`;
      const rolls = f.played === 36 ? 'every roll hits' : f.played === 1 ? '1 roll in 36 hits' : `${f.played} rolls in 36 hit`;
      const left = f.blots > 1 ? `That leaves checkers alone where ${rolls} one of them` : `That leaves a checker alone where ${rolls} it`;
      return f.best ? `${left}; after the better play only ${f.best} ${f.best === 1 ? 'roll hits' : 'rolls hit'}.` : `${left}; the better play leaves none.`;
    }
    case 'point': {
      const pt = pointText(f.point), anchor = f.name === 'anchor';
      if (f.which === 'made') return null;
      if (!B) return `${f.which === 'missed' ? 'Misses' : 'Breaks'} the ${pt}${anchor ? ' anchor' : ''}.`;
      const where = pointWhere(f, w);
      if (f.which === 'missed') return `${w.Who} could have made ${w.whose} ${pt}${where}.`;
      return `That gives up ${w.whose} ${pt}${anchor ? where : ''}; the better play keeps it.`;
    }
    case 'prime': {
      if (f.best < PRIME_MIN || f.best <= f.played) return null;
      const builds = f.best > f.before;
      if (!B) return builds ? `The better play makes a ${f.best}-prime.` : `The better play keeps the ${f.best}-prime.`;
      return `The better play ${builds ? 'builds' : 'has'} a wall of ${f.best} points in a row, which is hard to get past.`;
    }
    case 'race': {
      const n = Math.abs(f.lead), side = f.lead > 0 ? 'ahead' : 'behind';
      if (!n) return B ? 'It is a race, and the pip counts are level.' : 'Race: level.';
      return B ? `It is a race, and ${w.who} ${w.verb('are', 'is')} ${pips(n)} ${side}.` : `Race: ${pips(n)} ${side}.`;
    }
    case 'gammon': case 'backgammon': {
      // Won: the best play's chance against the played one's. Lost: the other way round.
      const figures = f.side === 'win' ? `${pct(f.best)} against ${pct(f.played)}` : `${pct(f.played)} against ${pct(f.best)}`;
      if (!B) return f.side === 'win' ? `Gives up ${f.kind} chances (${figures}).` : `Risks more ${f.kind}s (${figures}).`;
      const game = f.kind === 'gammon' ? 'double game' : 'triple game';
      const s = f.side === 'win' ? `The better play wins a ${game} more often.` : `That loses a ${game} more often than the better play.`;
      return C ? withFigures(s, figures) : s;
    }
    case 'bearoff': {
      if (f.which === 'off') {
        if (!B) return f.played ? `Bearing off ${f.best} checkers was better.` : 'Bearing off was better.';
        return `Taking ${f.best === 1 ? 'a checker' : f.played ? `${f.best} checkers` : 'checkers'} off was better.`;
      }
      if (!B) return f.best ? 'Bearing off fewer was better.' : 'Not bearing off was better.';
      return f.best ? 'It was better to take fewer checkers off here.' : 'It was better not to take a checker off here.';
    }
  }
  return null;
}

// The coach's reasons for a graded play: at most two sentences, in the order
// of the facts (the ones holds() let through), worded for ctx.level.
// The race says where things stand, not what the played play did worse: it
// is said only beside exactly one other sentence, never alone, and gives way
// when there are two other things to say.
// ctx: { level, who, whose }.
export function describe(facts, ctx = {}) {
  const level = ctx.level || 'beginner', w = words(ctx);
  const said = facts.map(f => ({ f, s: playSentence(f, level, w) })).filter(x => x.s);
  const plays = said.filter(x => x.f.kind !== 'race');
  return (plays.length === 1 ? said : plays).slice(0, 2).map(x => x.s);
}

// One fact about what a good play did, as a sentence for ctx.level (playDid's
// facts, explain.js), or null for a fact there is no praise for. It says what
// the play did on the board and nothing the engine did not measure.
function praiseSentence(f, level, w) {
  const B = level !== 'strong';
  switch (f.kind) {
    case 'hit': {
      const far = f.pips >= HIT_PIPS, many = f.count > 1;
      if (!B) return `Hits${many ? ` ${f.count} checkers` : ''}${far ? ` (${pips(f.pips)})` : ''}.`;
      if (!far) return many ? `That hit ${f.count} checkers.` : 'That hit a checker.';
      return many ? `That hit ${f.count} checkers and sent them back ${pips(f.pips)} in all.` : `That hit a checker and sent it back ${pips(f.pips)}.`;
    }
    case 'point': {
      const pt = pointText(f.point);
      return B ? `That made ${w.whose} ${pt}${pointWhere(f, w)}.` : `Makes the ${pt}${f.name === 'anchor' ? ' anchor' : ''}.`;
    }
    case 'prime': return B ? `That builds a wall of ${f.length} points in a row, which is hard to get past.` : `Makes a ${f.length}-prime.`;
    case 'safe': return B ? 'That leaves no checker alone to be hit.' : 'Leaves no shot.';
    case 'race': {
      const n = Math.abs(f.lead), side = f.lead > 0 ? 'ahead' : 'behind';
      if (!B) return n ? `Race: ${pips(n)} ${side}.` : 'Race: level.';
      return `That gets past the last of ${w.their} checkers: now it is a race, and ${n ? `${w.who} ${w.verb('are', 'is')} ${pips(n)} ${side}` : 'the pip counts are level'}.`;
    }
    case 'off': return B ? `That took ${f.count === 1 ? 'a checker' : `${f.count} checkers`} off.` : `Bears off ${f.count}.`;
  }
  return null;
}

// The coach's praise for a play graded Best or Good: at most two sentences,
// in the order of the facts (playDid's), worded for ctx.level. Club has the
// beginner's sentences. ctx: { level, who, whose } as for describe.
export function praise(facts, ctx = {}) {
  const level = ctx.level || 'beginner', w = words(ctx);
  return facts.map(f => praiseSentence(f, level, w)).filter(Boolean).slice(0, 2);
}

// The sentence for a graded cube decision. g is what gradeCube gives:
// { action: 'roll' | 'double' | 'take' | 'pass', right, cube, facts }, the
// facts from cubeFacts, whose win chance is that of the side deciding.
// The numbers go into a sentence only where they are its reason: a take that
// is wrong with 30 wins in 100 is not short of the 25 needed.
export function cubeVerdict(g, level, ctx = {}) {
  const w = words(ctx), B = level !== 'strong';
  const fact = kind => (g.facts || []).find(f => f.kind === kind);
  const win = fact('winchance'), n = win ? Math.round(win.value * 100) : null;
  const { action, right } = g;
  if (action === right) return action === 'double' ? 'Right to double.' : action === 'take' ? 'Right to take.' : action === 'pass' ? 'Right to pass.' : 'Right not to double.';
  if (action === 'roll') {
    if (n == null) return B ? `${w.Who} could have doubled.` : 'Missed double.';
    return B ? `${w.Who} could have doubled: ${w.they} ${w.verb('win', 'wins')} about ${n} games in 100 from here.` : `Missed double (${n}%).`;
  }
  if (action === 'double') {
    if (g.cube && g.cube.double === 'toogood') return B ? `Better not to double: ${w.they} can play on and win a double game.` : 'Too good to double: play on for the gammon.';
    if (n == null) return B ? 'Too soon to double.' : 'Not a double yet.';
    return B ? `Too soon to double: at about ${n} in 100 ${w.they} ${w.verb('give', 'gives')} away the cube for little.` : `Not a double yet (${n}%).`;
  }
  if (action === 'take') {
    if (n != null && n < 25) return B ? `Passing was better: ${w.they} ${w.verb('win', 'wins')} only about ${n} games in 100, and ${w.they} ${w.verb('need', 'needs')} about 25 to take.` : `Pass: ${n}% is below the take point.`;
    const gammons = fact('gammons');
    if (gammons && gammons.side === 'lose') return B ? 'Passing was better: too many of the losses from here are double games.' : 'Pass: too many gammons.';
    return B ? 'Passing was better.' : 'Pass.';
  }
  if (n != null && n > 25) return B ? `${w.Who} could have taken: ${w.they} still ${w.verb('win', 'wins')} about ${n} games in 100, more than the 25 ${w.they} ${w.verb('need', 'needs')}.` : `Take: ${n}% is enough.`;
  return B ? `${w.Who} could have taken.` : 'Take.';
}

// What else there is to say about a cube position: the gammons in it and how
// much the next roll can change. At most two sentences. The win chance and
// "too good" are in the verdict.
export function describeCube(facts, ctx = {}) {
  const level = ctx.level || 'beginner', w = words(ctx), B = level !== 'strong', out = [];
  for (const f of facts) {
    if (f.kind === 'gammons') {
      const n = Math.round(f.value * 100), won = f.side === 'win';
      if (!B) out.push(won ? `Gammons: ${n}%.` : `Gammon risk: ${n}%.`);
      else out.push(`${w.Who} ${won ? w.verb('win', 'wins') : w.verb('lose', 'loses')} a double game about ${n} times in 100 from here.`);
    } else if (f.kind === 'volatile') out.push(B ? 'The next roll can change a lot.' : 'Volatile position.');
    if (out.length === 2) break;
  }
  return out;
}

// "Lucky roll for you." from coach.js's luck label; nothing for an ordinary roll.
export function luckText(label, who = 'You') {
  if (!label) return '';
  return `${label[0].toUpperCase()}${label.slice(1)} roll for ${words({ who }).who}.`;
}

// Find better moves yourself: the lines with every play in `texts` blanked.
export function hideAnswer(lines, texts) {
  const longest = texts.filter(Boolean).sort((a, b) => b.length - a.length);
  return lines.map(line => longest.reduce((s, t) => s.split(t).join('…'), line));
}

// Short notes on a position for `side`: checkers on the bar, the race once
// contact is over, and, when the other side is about to roll, the rolls that
// hit. ctx: { who, whose } as for describe.
export function positionNotes(pos, side, ctx = {}) {
  const w = words(ctx), out = [];
  if (pos.off(1) === 15 || pos.off(2) === 15) return out;
  const bar = pos.pts[side][24];
  if (bar) out.push(`${w.Who} ${w.verb('have', 'has')} ${bar === 1 ? 'a checker' : `${bar} checkers`} on the bar.`);
  if (!contact(pos)) {
    const lead = pipLead(pos, side);
    out.push(!lead ? 'The race is level.' : lead > 0 ? `${w.Who} ${w.verb('lead', 'leads')} the race by ${pips(lead)}.` : `${w.Who} ${w.verb('trail', 'trails')} in the race by ${pips(-lead)}.`);
  } else if (pos.turn === opp(side)) {
    const s = shots(pos, side), open = s.blots.filter(b => b.rolls);
    if (open.length === 1) out.push(`${s.rolls} ${s.rolls === 1 ? 'roll' : 'rolls'} in 36 ${s.rolls === 1 ? 'hits' : 'hit'} the checker on ${w.whose} ${pointText(open[0].point)}.`);
    else if (open.length) out.push(`${s.rolls} rolls in 36 hit one of ${w.whose} checkers.`);
  }
  return out;
}
