// The words for playing by keyboard and screen reader: what the cursor is on,
// what a play, a cube action or a result sounds like. Pure functions, no DOM.
//
// Speech reads numbers and notation aloud, so plays are written for the ear
// ("24 to 18, 13 to 10", "bar to 22, hitting", "6 off, twice"), never as
// "24/18 13/10". Who is speaking is passed in (a name such as 'You', 'The AI',
// 'Light'; or a function from a side to one), so app.js stays the one place
// that knows how the sides are called.
import { BAR, OFF, stepsFrom } from './board.js';
import { pointOf } from './slots.js';

const plural = (n, w) => `${n} ${n === 1 ? w : w + 's'}`;
const cap = s => s[0].toUpperCase() + s.slice(1);
// A name inside a sentence: "the AI", "you", but "Light" stays as it is.
const mid = s => s === 'You' ? 'you' : s.startsWith('The ') ? 'the ' + s.slice(4) : s;
const verb = (who, plain, third) => who === 'You' ? plain : third;
const poss = who => who === 'You' ? 'yours' : `${mid(who)}'s`;

// ------------------------------------------------------------------ the coach's text

// Wraps the points the coach mentions ("your 5-point", "the bar-point") in
// <span class="pt">, outside tags only, so hovering one shows where it is. The
// numbers in a sentence are in the numbering of the side it is about, so the
// span carries that side (data-side) and the point's index in its numbering
// (data-pt, 0 is the 1-point, as in board.js).
export function linkPoints(html, side) {
  return html.split(/(<[^>]*>)/).map(part => part.startsWith('<') ? part
    : part.replace(/\b(bar-point|(\d{1,2})-point)\b/g, (m, name, n) => {
      const i = name === 'bar-point' ? 6 : +n - 1;
      return i < 0 || i > 23 ? m : `<span class="pt" data-side="${side}" data-pt="${i}">${name}</span>`;
    })).join('');
}

const ENTITIES = { '&nbsp;': ' ', '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };
// The words of some HTML, for the live region.
export const plainText = html => html.replace(/<[^>]+>/g, '').replace(/&(nbsp|amp|lt|gt|quot|#39);/g, m => ENTITIES[m]).replace(/\s+/g, ' ').trim();

const STEP = '(?:bar|\\d{1,2})(?:/(?:bar|off|\\d{1,2})\\*?)+(?:\\(\\d\\))?';
const RUN = new RegExp(`(?<![\\w/])${STEP}(?: ${STEP})*(?![\\w/])`, 'g');
const COUNT = { 2: 'twice', 3: 'three times', 4: 'four times' };

// Notation inside a sentence, said aloud: "24/18* 13/10(2)" becomes "24 to 18,
// hitting, 13 to 10, twice", and a roll written "6-3" becomes "6 and 3".
export function forEar(text) {
  return text.replace(RUN, run => run.split(' ').map(tok => {
    const m = /^(.*?)(?:\((\d)\))?$/.exec(tok), hops = m[1].split('/'), out = [];
    for (let k = 1; k < hops.length; k++) {
      const hit = hops[k].endsWith('*'), to = hops[k].replace('*', ''), from = hops[k - 1].replace('*', '');
      out.push(to === 'off' ? `${from} off` : `${from} to ${to}${hit ? ', hitting' : ''}`);
    }
    return out.join(', ') + (m[2] ? `, ${COUNT[m[2]] || `${m[2]} times`}` : '');
  }).join(', ')).replace(/\b([1-6])-([1-6])\b(?!-)/g, (m, a, b) => a === b ? `double ${a}` : `${a} and ${b}`);
}

// ------------------------------------------------------------------ plays and rolls

// "6 and 3", "double 4".
export const diceWords = d => d[0] === d[1] ? `double ${d[0]}` : `${d[0]} and ${d[1]}`;

// "You rolled 6 and 3.", "Opening roll: 3 and 1. You start."
export function rollPhrase(who, dice, opening = false) {
  return opening ? `Opening roll: ${diceWords(dice)}. ${who} ${verb(who, 'start', 'starts')}.` : `${who} rolled ${diceWords(dice)}.`;
}

// The steps of a play for the ear, the highest point first, equal steps once
// with a count: "24 to 18, 13 to 10", "bar to 22, hitting", "6 off, twice".
export function stepWords(steps) {
  const sorted = steps.slice().sort((a, b) => b.from - a.from || b.to - a.to);
  const out = [];
  for (const s of sorted) {
    const from = s.from === BAR ? 'bar' : s.from + 1;
    const t = s.to === OFF ? `${from} off` : `${from} to ${s.to + 1}${s.hit ? ', hitting' : ''}`, last = out[out.length - 1];
    if (last && last.t === t) last.n++; else out.push({ t, n: 1 });
  }
  return out.map(o => o.n > 1 ? `${o.t}, ${COUNT[o.n]}` : o.t).join(', ');
}

// "You rolled 6 and 3 and played 24 to 18, 13 to 10." A roll that could be only
// partly played says so; one that couldn't be played at all, too.
export function playPhrase(who, steps, dice) {
  const head = `${who} rolled ${diceWords(dice)}`;
  if (!steps.length) return `${head} and could not move.`;
  const all = dice[0] === dice[1] ? 4 : 2;
  const rest = steps.length >= all ? '' : all === 2 ? ' Only one die could be played.' : ` Only ${steps.length === 1 ? 'one' : steps.length === 2 ? 'two' : 'three'} of the four dice could be played.`;
  return `${head} and played ${stepWords(steps)}.${rest}`;
}

// A checker was picked up: where it can go. targets: points in the mover's own
// numbering (OFF for the tray), as Turn.targets() gives them.
//   "Picked up. It can go to 7.", "Picked up. It can go to 7, 5 or bear off."
export function pickupPhrase(targets) {
  const list = targets.map(t => t === OFF ? 'bear off' : String(t + 1));
  if (list.length === 1 && targets[0] === OFF) return 'Picked up. It can bear off.';
  return `Picked up. It can go to ${list.length > 1 ? `${list.slice(0, -1).join(', ')} or ${list.at(-1)}` : list[0]}.`;
}

// ------------------------------------------------------------------ the cube and the result

// What the cube on the board means, for its accessible name and its tooltip.
// cube: { value, owner, offered } as the board draws it (offered: a double is
// waiting for its answer, and value is what the cube would be turned to).
// who: side -> its name inside a sentence ('you', 'the AI', 'Light').
// A cube in the middle shows 64 and the game is worth 1: this says so.
export function cubeLabel(cube, who) {
  const v = cube.value;
  if (cube.offered) return `The cube is offered at ${v}: taking plays on for ${plural(v, 'point')}, passing loses ${plural(v / 2, 'point')}.`;
  if (!cube.owner) return `The cube is in the middle: this game is worth ${plural(v, 'point')}.`;
  return `The cube is on ${v}: this game is worth ${plural(v, 'point')}. ${v >= 64 ? 'It cannot be turned again.' : `Only ${who(cube.owner)} may double.`}`;
}

// action: 'double' (value: what the cube goes to), 'take' (value: the cube now),
// 'pass' and 'resign' (value: the points lost).
export function cubePhrase(who, action, value) {
  switch (action) {
    case 'double': return `${who} ${verb(who, 'double', 'doubles')} to ${value}.`;
    case 'take': return `${who} ${verb(who, 'take', 'takes')}. The cube is ${poss(who)} at ${value}.`;
    case 'pass': return `${who} ${verb(who, 'pass', 'passes')} and ${verb(who, 'lose', 'loses')} ${plural(value, 'point')}.`;
    case 'resign': return `${who} ${verb(who, 'resign', 'resigns')} and ${verb(who, 'lose', 'loses')} ${plural(value, 'point')}.`;
    default: return '';
  }
}

// result: { winner, mult, cube, points, how } (game.js result). who: side -> name.
// "You win a gammon: 4 points.", "The AI wins: you passed the double. 1 point."
export function resultPhrase(r, who) {
  const w = who(r.winner), l = who(3 - r.winner), win = verb(w, 'win', 'wins');
  const how = r.how === 'resign' ? `${mid(l)} resigned` : r.how === 'pass' ? `${mid(l)} passed the double` : '';
  if (how) return `${w} ${win}: ${how}. ${plural(r.points, 'point')}.`;
  return `${w} ${win}${r.mult === 3 ? ' a backgammon' : r.mult === 2 ? ' a gammon' : ''}: ${plural(r.points, 'point')}.`;
}

// The turn a node belongs to, as the page counts them: the rolls up to it, and
// for a double and its answer the roll still to come.
function turnNumber(node) {
  let turns = node.kind === 'double' || node.kind === 'take' || node.kind === 'pass' ? 1 : 0;
  for (let n = node; n.parent; n = n.parent) if (n.kind === 'roll') turns++;
  return turns;
}

// What stepping to a node in the game says: "Turn 12. You rolled 6 and 3 and played 24 to 18, 13 to 10."
export function positionPhrase(node, who) {
  if (!node.parent) return 'The start of the game.';
  const name = who(node.side), v = node.pos.cube.value;
  const what = node.kind === 'roll' ? rollPhrase(name, node.dice, node.parent.phase === 'opening')
    : node.kind === 'play' ? playPhrase(name, node.steps, node.dice)
    : node.kind === 'double' ? cubePhrase(name, 'double', v * 2)
    : cubePhrase(name, node.kind, v);
  return `Turn ${turnNumber(node)}. ${what}`;
}

// The board's accessible name: whose turn it is, and the dice. s: { intro ("Backgammon board.", from the page), over, phase,
// name (who acts, as a sentence starts), other (the other side), dice, left (dice not yet played) }.
export function boardLabel(s) {
  const intro = s.intro;
  let state;
  if (s.over) state = 'The game is over.';
  else if (s.phase === 'opening') state = 'Waiting for the opening roll.';
  else if (s.phase === 'roll') state = `${s.name} to roll.`;
  else if (s.phase === 'answer') state = `${s.other} doubled. ${s.name} to take or pass.`;
  else if (s.phase === 'play') state = `${s.name} to play ${diceWords(s.dice)}${s.left < (s.dice[0] === s.dice[1] ? 4 : 2) ? `, ${s.left} ${s.left === 1 ? 'die' : 'dice'} left` : ''}.`;
  else state = '';
  return `${intro} ${state} Arrow keys move the cursor, Enter picks up or puts down.`.replace('  ', ' ');
}

// ------------------------------------------------------------------ the cursor

// What the keyboard cursor is on. pos: the position shown. side: the player's
// own side (the one "your" means; in study mode the side to move). slot: a
// board slot (view.js). turn: the Turn being played by hand, or null. names:
// { whose(side) }, 'your' / 'their' / "Light's".
//   "Your 6-point: 3 of your checkers. Can move."
//   "The bar: 1 of your checkers. Must enter first."
//   "Their 5-point: closed, 2 checkers."
//   "Your tray: 4 checkers off."
// A point is named in the numbering of the side whose checkers stand there
// (an empty one in the numbering of `side`), as plays are said.
export function pointReadout(pos, side, slot, turn, names) {
  const whose = c => names.whose(c);
  const act = turn && !turn.forced && !turn.complete ? turn : null;     // a turn being played checker by checker
  const mover = turn ? turn.pos.turn : 0;
  const targets = act ? act.targets() : [];
  const hits = act ? stepsFrom(act.pos, act.dice, act.steps).next.filter(s => s.hit).map(s => s.to) : [];

  if (typeof slot !== 'number') {
    const c = +slot.slice(-1), bar = slot.startsWith('bar');
    const n = bar ? pos.pts[c][BAR] : pos.off(c);
    if (!bar) {
      return `${cap(whose(c))} tray: ${n ? plural(n, 'checker') : 'no checkers'} off.${act && c === mover && targets.includes(OFF) ? ' Enter to bear off here.' : ''}`;
    }
    if (!n) return `The bar: none of ${whose(c)} checkers.`;
    const note = !turn || c !== mover || turn.complete ? '' : act && act.selected === BAR ? ' Picked up.' : ' Must enter first.';
    return `The bar: ${n} of ${whose(c)} checkers.${note}`;
  }

  const here = c => pos.pts[c][pointOf(c, slot)];
  const c = here(1) ? 1 : here(2) ? 2 : 0, n = c ? here(c) : 0;
  const at = mover ? pointOf(mover, slot) : null;       // the point in the mover's numbering
  const dest = act && act.selected !== null && targets.includes(at);
  const hit = dest && hits.includes(at);
  const end = dest ? (hit ? ' Enter to move here and hit.' : ' Enter to move here.') : '';
  if (!c) return `${cap(whose(side))} ${pointOf(side, slot) + 1}-point: empty.${end}`;
  const name = `${cap(whose(c))} ${pointOf(c, slot) + 1}-point`;
  if (c !== side) {
    // The other side's checkers: a closed point, or a blot that can be hit.
    if (n > 1) return `${name}: closed, ${n} checkers.${end}`;
    return `${name}: 1 checker.${end || (act && c !== mover && hits.includes(at) ? ' It can be hit.' : '')}`;
  }
  let note = end;
  if (!note && act && c === mover) note = act.selected === at ? ' Picked up.' : act.movable(at) ? ' Can move.' : ' Cannot move this turn.';
  return `${name}: ${n} of ${whose(c)} checkers.${note}`;
}
