// The coach's card: the win bar and the stake line, the luck of the roll on
// the board, the last two plays and the cube's part in their turns (who did
// what, the grade, the coach's verdict and reasons, and the buttons Try it
// instead, Back to my move, Try again and Show answer), the hint box, the
// Their idea box and the note that the coach is off; and the words the coach
// says about a graded play or cube decision. Moved from the "coach" and
// "rendering" sections of src/app.js; only how it reaches the page changed
// (the hooks below).
//
// Owns: which nodes the card is about (recentPlays, cardEntries, cubeShown,
// feedbackNode, cubeFeedbackNode); the coach badge beside the logo, for
// narrow screens (badge, renderBadge; its tap from setupCoachCard); the words of a verdict (sideCtx,
// reasonsFor, praiseFor, findIt, answerTexts, found, gradeSpeech, CUBE_DID, CUBE_TRY,
// CUBE_BETTER, cubeWords, cubeSpeech); the plays the card names, as chips
// (chip, and chipSpec: what a chip's key shows on the board); the card's markup (openingTip,
// stakeHtml, hintHtml, moveEntry, cubeEntry) and renderCoach(); the card's
// height, which only grows during a game (coachHeight, holdCoachHeight,
// resetCoachHeight, and the window's resize listener, registered by
// setupCoachCard(), which setupControls calls).
//
// Needs from the page (makeCoachCard's argument):
//   vars           the page's variables, as accessors (read): game, settings,
//                  turn, turnNode, aiNode, coachOff, coachNote, lastPointer,
//                  threat, peek; armed (read and written: a first tap on Try);
//                  the last three are page.coachActions'
//   $(selector)    the page's elements
//   coach          the coach's queue: coach.wants(node), whether a position is still to be read
//   SIDE_NAME, who(side), whoIn(side), diceText(dice)   names and dice in words
//   isGraded(node), coachLevel(), heldBack(node)   whose grades are shown, at what level, and what is kept back
//   setHTML(el, html), announce(text)   the page's drawing and speech
//   hintsWanted(), hintsFor(node), cubeHint(node), threatHtml()   the hint box and Their idea
//                  (page.coachActions'; cubeHint is page.cubeUI's)
//   peekAt(node), tryInstead(node), tryCube(node), backToMine(node), retry(node), reveal(node)
//                  what the card's buttons do (page.coachActions'; tryCube page.cubeUI's)
import { formatPlay } from '../board.js';
import { luckLabel, stakeLine, GRADES } from '../coach.js';
import { playFacts, playDid, holds } from '../explain.js';
import { gradeLabel, levelGrade, lossText, verdict, describe, praise, playWords, cubeVerdict, describeCube, luckText, hideAnswer } from '../wording.js';
import { linkPoints, stepWords } from '../access.js';

export function makeCoachCard({
  vars, $, coach, SIDE_NAME, who, whoIn, diceText, isGraded, coachLevel, heldBack, setHTML, announce,
  hintsWanted, hintsFor, cubeHint, threatHtml, peekAt, tryInstead, tryCube, backToMine, retry, reveal,
}) {
  // The last two plays at or before a node: the ones the coach's card is about.
  function recentPlays(node = vars.game.current) {
    const out = [];
    for (let n = node; n.parent && out.length < 2; n = n.parent) if (n.kind === 'play') out.unshift(n);
    return out;
  }
  // The latest of them with a grade on show.
  const feedbackNode = () => recentPlays().reverse().find(n => n.grade && isGraded(n)) || null;

  // A cube decision's grade the page shows.
  const cubeShown = node => !!node.cubeGrade && isGraded(node) && vars.settings.show.grades && !vars.coachOff;
  // The coach's card: those two plays, and the cube's part in their two turns:
  // every double, take and pass, and a roll that missed a double (or that was
  // tried in place of a double).
  function cardEntries(node = vars.game.current) {
    const out = [];
    let plays = 0;
    for (let n = node; n.parent; n = n.parent) {
      if (n.kind === 'play') { if (plays === 2) break; plays++; out.unshift(n); }
      else if (n.kind === 'double' || n.kind === 'take' || n.kind === 'pass' || (n.kind === 'roll' && (cubeShown(n) || n.backTo))) out.unshift(n);
    }
    return out;
  }
  // The latest cube decision in the card with a grade on show.
  const cubeFeedbackNode = () => cardEntries().reverse().find(n => n.kind !== 'play' && cubeShown(n)) || null;

  // The words for a side's own decision (wording.js).
  function sideCtx(side) {
    const level = coachLevel();
    if (!vars.settings.human) return { level, who: SIDE_NAME[side], whose: `${SIDE_NAME[side]}'s` };
    return side === vars.settings.human ? { level, who: 'You', whose: 'your' } : { level, who: 'The AI', whose: 'its' };
  }

  // Why the better play was better: only what holds for the grade as it is shown
  // (explain.js: a beginner told "Good move" is given no fault), in at most two
  // sentences. The facts are kept with the grade; what holds is worked out each
  // time, since it changes with the coach's level. race false: without where the race stands, which is no reason by
  // itself (for a place with room for one sentence).
  function reasonsFor(node, { race = true } = {}) {
    const g = node.grade, roll = node.parent, an = roll.analysis;
    if (!g || g.grade === 'best' || !an || !an.plays) return [];
    if (!g.facts) {
      const played = an.plays.find(p => p.key === node.pos.key()), best = an.plays[0];
      g.facts = playFacts({ before: roll.pos, played: { steps: node.steps, pos: node.pos }, best: { steps: g.best.steps }, mover: node.side, reads: { played, best } });
    }
    const kept = holds(g.facts, levelGrade(g, coachLevel()));
    return describe(race ? kept : kept.filter(f => f.kind !== 'race'), sideCtx(node.side));
  }

  // What a play shown as Best or Good did (explain.js playDid, wording.js
  // praise), in at most two sentences; nothing for a fault, for a roll with no
  // choice, or without the roll's read. The facts are kept with the grade
  // (g.did), as g.facts are: the "safe" fact plays out every other play's shots.
  function praiseFor(node) {
    const g = node.grade, roll = node.parent, an = roll.analysis;
    if (!g || node.noGrade || !an || !an.plays) return [];
    const key = levelGrade(g, coachLevel()).key;
    if (key !== 'best' && key !== 'good') return [];
    if (!g.did) {
      const mine = node.pos.key();
      g.did = playDid({ before: roll.pos, played: { steps: node.steps, pos: node.pos }, mover: node.side, others: an.plays.filter(p => p.key !== mine) });
    }
    return praise(g.did, sideCtx(node.side));
  }

  // Find better moves yourself: the player's flagged play against the AI, with
  // the coach's play kept back until they ask (Show answer).
  const findIt = (node, shown) => vars.settings.findYourself && !!vars.settings.human && node.side === vars.settings.human && !node.revealed && shown.flagged;
  // The coach's play, and any play just as good, as they are written and in
  // words: what the coach mustn't name.
  function answerTexts(node) {
    const g = node.grade, an = node.parent.analysis;
    const equal = an && an.plays ? an.plays.filter(p => p.equity >= g.best.equity - 1e-9) : [];
    return [...new Set([g.best, ...equal].flatMap(p => [p.text, formatPlay(p.steps), stepWords(p.steps)]))].filter(Boolean);
  }
  // A Good or Best play made from a roll the player went back to with Try again,
  // without being shown the answer (Show answer, Try instead and a hint all mark
  // the roll as helped).
  const found = (node, shown) => !!(node.parent.retry && !node.parent.helped) && (shown.key === 'best' || shown.key === 'good');

  // A play named in the card is a chip: a button whose label is the play as the
  // coach says it (wording.js playWords), and whose key, "<node id>:<which>",
  // chipSpec resolves to what it shows on the board. which: 'played' (a play
  // node's own play), 'best' (the better play of a graded one) or 'hint0'… (a
  // roll's hints, in the hint box).
  const chip = (node, which, steps) => `<button type="button" class="chip" data-chip="${node.id}:${which}">${playWords(steps, coachLevel())}</button>`;
  function nodeOf(id) {
    for (const stack = [vars.game.root]; stack.length;) {
      const n = stack.pop();
      if (n.id === id) return n;
      stack.push(...n.children);
    }
    return null;
  }
  // chipSpec(key) -> { node, steps, text, color, best } for coach-actions.js
  // showPlay: the roll the play is from, the play, its words, its colour (the
  // played play's shown grade, else none; the coach's plays in the best green);
  // best marks the coach's better play. null when the node is gone, there is
  // no such play, or Find better moves yourself keeps it back.
  function chipSpec(key) {
    const m = /^(\d+):(played|best|hint(\d+))$/.exec(key || '');
    const node = m && nodeOf(+m[1]);
    if (!node) return null;
    const spec = (roll, steps, color, best = false) => ({ node: roll, steps, text: playWords(steps, coachLevel()), color, best });
    if (m[3] !== undefined) {
      const h = (hintsFor(node) || [])[+m[3]];
      return h ? spec(node, h.steps, GRADES.best.color) : null;
    }
    if (node.kind !== 'play' || !node.steps.length) return null;
    const g = node.grade, graded = !!g && !vars.coachOff && vars.settings.show.grades && isGraded(node);
    const shown = graded ? levelGrade(g, coachLevel()) : null;
    if (m[2] === 'played') return spec(node.parent, node.steps, shown ? shown.color : undefined);
    if (!graded || g.grade === 'best' || findIt(node, shown)) return null;
    return spec(node.parent, g.best.steps, GRADES.best.color, true);
  }

  // What the coach says about a graded play, as plain text ("Coach: Mistake: … ").
  function gradeSpeech(node) {
    const level = coachLevel(), g = node.grade, shown = levelGrade(g, level), lines = reasonsFor(node);
    if (findIt(node, shown)) return ['Coach:', `${shown.label}.`, 'There was a better play here. Can you find it?', ...hideAnswer(lines, answerTexts(node))].join(' ');
    return ['Coach:', `${found(node, shown) ? 'You found it! ' : ''}${verdict(g, level, shown)}`, ...lines, ...praiseFor(node)].join(' ');
  }

  // A cube decision as the card puts it: what was done, and what to press to try the other choice.
  const CUBE_DID = { roll: 'rolled without doubling', double: 'doubled', take: 'took the double', pass: 'passed the double' };
  const CUBE_TRY = { roll: 'Try rolling instead', double: 'Try doubling instead', take: 'Try taking instead', pass: 'Try passing instead' };
  const CUBE_BETTER = { roll: 'not doubling', double: 'doubling', take: 'taking', pass: 'passing' };

  // What the coach says about a graded cube decision (wording.js cubeVerdict,
  // describeCube): the grade as the level shows it, the sentence, and the
  // reasons. As for plays the reasons follow the shown grade: a fault is
  // explained only when it is flagged as one, and one that isn't is not called
  // "too soon" but "a little better". hidden: Find better moves yourself keeps
  // the right choice back.
  function cubeWords(node) {
    const g = node.cubeGrade, level = coachLevel(), shown = levelGrade(g, level), ctx = { ...sideCtx(node.side), level };
    const wrong = g.action !== g.right;
    if (wrong && findIt(node, shown)) return { shown, wrong, hidden: true, sentence: 'There was a better choice here. Can you find it?', lines: [] };
    const sentence = !wrong || shown.flagged ? cubeVerdict(g, level, ctx) : `A little better was ${CUBE_BETTER[g.right]}.`;
    return { shown, wrong, hidden: false, sentence, lines: wrong && shown.flagged ? describeCube(g.facts, ctx) : [] };
  }
  function cubeSpeech(node) {
    const w = cubeWords(node);
    return ['Coach:', ...(w.wrong ? [`${w.shown.label}.`] : []), w.sentence, ...w.lines].join(' ');
  }

  // Narrow screens put the coach's card below the board: a badge beside the
  // logo shows the grade of the player's latest decision on the card (study
  // mode: the latest one), and a tap scrolls to the card. Shown only by the
  // one-column layout's rule in style.css. null: no badge, as the card would
  // show no grade for that decision (not an older grade instead).
  const BADGE_CUBE = { roll: 'no double', double: 'double', take: 'take', pass: 'pass' };
  const BADGE_PENDING = { text: 'grading…', color: '', ink: '', aria: 'Coach: still grading. Show the coach\'s comments.' };
  function badge(node = vars.game.current) {
    if (vars.coachOff || !vars.settings.show.grades) return null;
    const human = vars.settings.human;
    const n = cardEntries(node).reverse().find(e => !human || e.side === human);
    if (!n || !isGraded(n)) return null;
    const level = coachLevel();
    let shown;
    if (n.kind === 'play') {
      if (!n.grade) return n.noGrade ? null : BADGE_PENDING;
      shown = levelGrade(n.grade, level);
    } else {
      if (heldBack(n)) return null;
      if (!n.cubeGrade) return n.cubeDone || n.kind === 'roll' ? null : BADGE_PENDING;
      const w = cubeWords(n);
      shown = { label: w.wrong ? w.shown.label : gradeLabel('best', level), color: w.shown.color, ink: w.shown.ink };
    }
    // The badge sits beside the logo on a phone: the dice are "3-1" there, in words in what is read aloud.
    const play = n.kind === 'play', short = play ? `${n.dice[0]}-${n.dice[1]}` : BADGE_CUBE[n.kind];
    return { text: `${shown.label} · ${short}`, color: shown.color, ink: shown.ink, aria: `Coach: ${shown.label}. ${who(n.side)} ${play ? `played ${diceText(n.dice)}` : CUBE_DID[n.kind]}. Show the coach's comments.` };
  }
  function renderBadge() {
    const el = $('#coachBadge'), b = badge();
    el.hidden = !b;
    if (!b) return;
    el.textContent = `${b.text} ↓`;
    el.classList.toggle('pending', !b.color);
    el.style.setProperty('--pill', b.color);
    el.style.setProperty('--pill-ink', b.ink || '');
    el.setAttribute('aria-label', b.aria);
  }

  function openingTip() {
    if (!vars.settings.human) return 'Study mode: you play both sides, and you can set the dice by hand. Step through the game with ◀ ▶.';
    return `You play the ${SIDE_NAME[vars.settings.human].toLowerCase()} checkers, towards the bottom right. Click the dice to roll. The checkers that can move are ringed: click one to pick it up, then a ringed point to put it down. Your turn ends by itself when the dice are played. <kbd>Backspace</kbd> puts a checker back, and <b>Take back</b> (<kbd>U</kbd>) returns to your roll if you want to play it differently.`;
  }

  // "Expected result: You +0.42 of 1": the average result from here, in points.
  function stakeHtml(read) {
    const an = read && read.analysis;
    const equity = !an ? null : an.kind === 'plays' ? (an.plays[0] ? an.plays[0].equity : null) : an.kind === 'preroll' ? an.equity ?? an.cubeless : null;
    if (equity == null) return '&nbsp;';
    return `Expected result: <b>${stakeLine({ turn: an.turn, equity }, read.pos.cube, who)}</b>`;
  }

  function hintHtml(hints, node) {
    const strong = coachLevel() === 'strong';
    const item = (h, i) => `<li><i class="lg-dot" style="background:${h.color}"></i>${chip(node, `hint${i}`, h.steps)} ` +
      `<span class="muted">${strong ? `${h.label} · ${h.sub}` : `wins ${h.sub}`}</span></li>`;
    return `<p><b>The coach's plays</b> for ${diceText(node.dice)}, the best first${hints.length ? ' (shown on the board)' : ''}:</p><ol class="hints">${hints.map(item).join('')}</ol>`;
  }

  function renderCoach() {
    renderBadge();
    const node = vars.game.current;
    // coach.wants: not read yet, and not a position the engine failed on.
    $('#coachStatus').textContent = vars.coachOff ? 'off' : coach.wants(node) ? 'reading…' : '';
    const note = $('#coachNote');
    note.hidden = !vars.coachOff;
    note.textContent = vars.coachOff ? vars.coachNote : '';

    // The win bar and the stake line, from the latest read at or just before
    // this position: the player's chance on the left (in study mode, Light's).
    // Before the opening roll no side is on roll (the read of that position takes
    // side 1 to be): the bar stands in the middle and there is no stake line.
    let read = null;
    if (node.phase !== 'opening') for (let n = node, k = 0; n && k < 4 && !read; n = n.parent, k++) if (n.analysis && n.analysis.side1Win != null) read = n;
    const left = vars.settings.human || 1, bar = $('#winbar');
    bar.hidden = vars.coachOff;
    bar.classList.toggle('dark-left', left === 2);
    const p = !read ? 0.5 : left === 1 ? read.analysis.side1Win : 1 - read.analysis.side1Win;
    $('#winFill').style.width = `${(p * 100).toFixed(1)}%`;
    $('#winLabelL').textContent = read ? `${who(left)} ${Math.round(p * 100)}%` : who(left);
    $('#winLabelR').textContent = read ? `${100 - Math.round(p * 100)}% ${who(3 - left)}` : who(3 - left);
    bar.setAttribute('aria-label', read ? `Chance of winning: ${whoIn(left)} ${Math.round(p * 100)} percent, ${whoIn(3 - left)} ${100 - Math.round(p * 100)} percent.` : node.phase === 'opening' ? 'Chance of winning: even, before the opening roll.' : 'Chance of winning: not read yet.');
    const stake = $('#stake');
    stake.hidden = vars.coachOff || coachLevel() !== 'strong';   // "Expected result" is for a strong player
    setHTML(stake, stakeHtml(read));

    // How lucky the roll on the board was, when it was out of the ordinary.
    const r = node.kind === 'roll' ? node : node.kind === 'play' ? node.parent : null;
    const lucky = r ? luckText(luckLabel(r.luck), !vars.settings.human ? SIDE_NAME[r.side] : r.side === vars.settings.human ? 'You' : 'The AI') : '';
    const lk = $('#luck');
    lk.hidden = !lucky;
    lk.textContent = lucky ? `🎲 ${diceText(r.dice)}: ${lucky}` : '';

    // Feedback on the last two plays, so against the AI you see your own
    // play's grade as well as the reply.
    const fb = $('#feedback'), entries = cardEntries(node);
    setHTML(fb, entries.length ? entries.map((n, i) => (n.kind === 'play' ? moveEntry : cubeEntry)(n, i === entries.length - 1)).join('') : `<p class="tip">${openingTip()}</p>`);
    fb.onclick = e => {
      const btn = e.target.closest && e.target.closest('[data-act]');
      if (!btn) return;
      const target = entries.find(n => n.id === +btn.dataset.id);
      if (!target) return;
      if (btn.dataset.act === 'back') backToMine(target);
      if (btn.dataset.act === 'trycube') tryCube(target);
      if (btn.dataset.act === 'try') {
        // A mouse has already previewed it by pointing, and a keyboard by focusing: one
        // click plays. A tap (touch has no hover) first keeps the preview on and asks for a second.
        const touch = (e.pointerType || vars.lastPointer) === 'touch';
        if (!touch || vars.armed === target) { tryInstead(target); return; }
        vars.armed = target;
        peekAt(target);
        renderCoach();
        announce(`Coach's choice: ${vars.peek.text}. Tap again to play it.`);
      }
      if (btn.dataset.act === 'retry') retry(target);
      if (btn.dataset.act === 'reveal') reveal(target);
    };

    const hb = $('#hintBox'), hints = hintsWanted() ? hintsFor(node) : null, tip = hintsWanted() ? cubeHint(node) : null;
    hb.hidden = tip === null && !(hintsWanted() && !vars.coachOff && !vars.aiNode && vars.turn && vars.turnNode === node && !vars.turn.forced);
    if (tip !== null) setHTML(hb, tip ? `<p><b>Hint:</b> ${tip}</p>` : '<p class="muted">The coach is still reading this position…</p>');
    else if (!hb.hidden) setHTML(hb, hints ? hintHtml(hints, node) : '<p class="muted">The coach is still reading this roll…</p>');

    const tb = $('#threatBox');
    tb.hidden = vars.coachOff || vars.threat !== node;
    if (!tb.hidden) setHTML(tb, threatHtml());
    holdCoachHeight();
  }

  // The Coach card only grows during a game: its text changes with every play,
  // and a card that shrank and grew back would make everything below it jump.
  // A new game, or a change of window width, starts it afresh.
  let coachHeight = 0;
  function holdCoachHeight() {
    const card = $('.coach');
    coachHeight = Math.max(coachHeight, card.offsetHeight);
    card.style.minHeight = `${coachHeight}px`;
  }
  function resetCoachHeight() {
    coachHeight = 0;
    $('.coach').style.minHeight = '';
  }
  // A change of window width starts the held height afresh (once one is held).
  // The badge's tap goes to the card.
  function setupCoachCard() {
    addEventListener('resize', () => { if (coachHeight) { resetCoachHeight(); renderCoach(); } });
    $('#coachBadge').onclick = () => {
      const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
      $('.coach').scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
    };
  }

  // One play in the coach's card: who rolled what, its grade, the plays as
  // chips, the coach's reasons (against a fault, for a good play), and the
  // buttons to try the coach's play or to find it yourself.
  //   [Blunder] You rolled 4 and 3.          [Best move] You rolled 6 and 1. (13 to 7, 8 to 7)
  //   You played (bar to 22, 22 to 18)        › That made your bar-point, …
  //   Better was (bar to 22, 6 to 2) (gave up about 12 games in 100)
  //   [Try the better move]
  //   › You could have made your 2-point, …
  function moveEntry(node, latest) {
    // The play on the head line (beside the grade), or under it for a fault.
    const head = (pill, withPlay = true) => `<div class="fb-head">${pill}<span><b>${who(node.side)}</b> rolled ${diceText(node.dice)}` +
      (node.steps.length ? `.${withPlay ? ` ${chip(node, 'played', node.steps)}` : ''}` : ' and could not move.') + '</span></div>';
    const wrap = html => `<div class="fb-entry${latest ? ' latest' : ''}">${linkPoints(html, node.side)}</div>`;
    const list = lines => lines.length ? `<ul class="explain">${lines.map(t => `<li>${t}</li>`).join('')}</ul>` : '';
    const back = node.backTo ? `<div class="fb-actions"><button data-act="back" data-id="${node.id}">Back to my move</button></div>` : '';
    if (vars.coachOff || !vars.settings.show.grades || !isGraded(node)) return wrap(head('') + back);
    const g = node.grade;
    if (!g) {
      // Nothing to grade when there was nothing to choose.
      if (node.noGrade) return wrap(head('') + (node.steps.length ? '<p class="muted">The only legal play.</p>' : '') + back);
      return wrap(head('<span class="pill pending">grading…</span>') + back);
    }
    const level = coachLevel(), shown = levelGrade(g, level), lines = reasonsFor(node);
    const pill = `<span class="pill" style="--pill:${shown.color};--pill-ink:${shown.ink}">${shown.label}</span>`;
    if (findIt(node, shown)) {
      return wrap(head(pill) + '<p>There was a better play here. Can you find it?</p>' +
        `<div class="fb-actions"><button data-act="retry" data-id="${node.id}">Try again</button><button data-act="reveal" data-id="${node.id}">Show answer</button></div>` +
        list(hideAnswer(lines, answerTexts(node))));
    }
    const better = g.grade !== 'best' && g.loss > 0;
    const loss = ` <span class="muted">(${lossText(g, level)})</span>`;
    let html;
    if (shown.flagged) {
      html = head(pill, false) + `<p>${who(node.side)} played ${chip(node, 'played', node.steps)}</p>` +
        `<p>Better was ${chip(node, 'best', g.best.steps)}${loss}</p>`;
    } else {
      html = head(pill) + (found(node, shown) ? '<p><b>You found it!</b></p>' : '') +
        (better ? `<p>A little better was ${chip(node, 'best', g.best.steps)}${level === 'strong' ? loss : ''}</p>` : '');
    }
    if (better) html += `<div class="fb-actions"><button data-act="try" data-id="${node.id}">${vars.armed === node ? 'Play it' : 'Try the better move'}</button></div>`;
    return wrap(html + back + list(shown.flagged ? lines : praiseFor(node)));
  }

  // One cube decision in the coach's card: who did what with the cube, its
  // grade, the coach's sentence and reasons, and the buttons to try the other
  // choice or to make the choice again.
  function cubeEntry(node, latest) {
    const did = node.kind === 'roll' ? `rolled ${diceText(node.dice)} without doubling` : CUBE_DID[node.kind];
    const head = pill => `<div class="fb-head">${pill}<span><b>${who(node.side)}</b> ${did}</span></div>`;
    const back = node.backTo ? `<div class="fb-actions"><button data-act="back" data-id="${node.id}">Back to my move</button></div>` : '';
    const wrap = html => `<div class="fb-entry${latest ? ' latest' : ''}">${linkPoints(html, node.side)}${back}</div>`;
    if (vars.coachOff || !vars.settings.show.grades || !isGraded(node) || heldBack(node)) return wrap(head(''));
    const g = node.cubeGrade;
    if (!g) return wrap(head(node.cubeDone || node.kind === 'roll' ? '' : '<span class="pill pending">grading…</span>'));
    const w = cubeWords(node), level = coachLevel();
    const pill = `<span class="pill" style="--pill:${w.shown.color};--pill-ink:${w.shown.ink}">${w.wrong ? w.shown.label : gradeLabel('best', level)}</span>`;
    if (w.hidden) {
      return wrap(head(pill) + `<p>${w.sentence}</p>` +
        `<div class="fb-actions"><button data-act="retry" data-id="${node.id}">Try again</button><button data-act="reveal" data-id="${node.id}">Show answer</button></div>`);
    }
    let html = head(pill) + `<p>${w.sentence}${w.wrong ? ` <span class="muted">(${lossText(g, level)})</span>` : ''}</p>`;
    if (w.wrong && g.loss > 0) html += `<div class="fb-actions"><button data-act="trycube" data-id="${node.id}">${CUBE_TRY[g.right]}</button></div>`;
    return wrap(html + (w.lines.length ? `<ul class="explain">${w.lines.map(t => `<li>${t}</li>`).join('')}</ul>` : ''));
  }

  return {
    recentPlays, feedbackNode, cardEntries, cubeFeedbackNode, badge, sideCtx, reasonsFor, praiseFor, answerTexts, chipSpec,
    gradeSpeech, CUBE_DID, cubeSpeech, renderCoach, resetCoachHeight, setupCoachCard,
  };
}
