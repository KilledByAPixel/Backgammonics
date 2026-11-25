// After a game: game over (said once, the score counted once, the fanfare),
// the result in words, the outcome for the player and where the ladder goes
// next, and the score panel under the board: the result, the score so far,
// the note on the next game, each side's totals (what its mistakes cost, what
// the dice gave it) and the key moments as links. Moved from the "game over"
// and "rendering" sections of src/app.js; only how it reaches the page changed
// (the hooks below).
//
// Owns: gameOver(); resultText(r); gameOutcome(), ladderLevel(),
// ladderSentence() and nextGameNote(), the ladder; afterGameHtml() (the
// totals line and the key moments) and renderScorePanel(). No state of its
// own: the score and the finished position already announced (overShown)
// are the page's.
//
// Needs from the page (makeReview's argument):
//   vars           the page's variables, as accessors: game, settings,
//                  coachOff, storage (read); score, overShown (read and written)
//   $(selector)    the page's elements (#scorePanel)
//   coach          the coach's queue: coach.queue(), the positions still to read
//   SIDE_NAME, name(side), diceText(dice), plural(n, word), turnOf(node)   names, dice, counts and turns in words
//   coachLevel()   the level the coach explains for
//   reasonsFor(node, opts), answerTexts(node), sideCtx(side), CUBE_DID   the coach's words (page.coachCard's)
//   setHTML(el, html), announce(text), flash(text)   the page's drawing, speech and status line
//   playSound(name)   sound.js's, passed in: importing sound.js needs an AudioContext (node tests have none)
//   save(), kept(written)   page.persist's: the game saved, and whether the score's write will last
//   render(), goTo(node), openNewGame(), exportGame()   the page redrawn; the score panel's links and buttons
import { saveScore } from '../session.js';
import { isTried, scoreGame } from '../cube-flow.js';
import { LEVELS, nextLevel } from '../levels.js';
import { gradeOf, keyMoments, totals } from '../coach.js';
import { levelGrade, lossText, describeCube, hideAnswer, playWords } from '../wording.js';
import { resultPhrase, linkPoints } from '../access.js';

export function makeReview({
  vars, $, coach, SIDE_NAME, name, diceText, plural, turnOf, coachLevel, reasonsFor, answerTexts, sideCtx, CUBE_DID,
  setHTML, announce, flash, playSound, save, kept, render, goTo, openNewGame, exportGame,
}) {
  function gameOver() {
    const node = vars.game.current, r = vars.game.result(node);
    if (!r || vars.overShown === node) return;
    vars.overShown = node;
    // A game counts once, however it is taken back and finished again.
    const added = scoreGame(vars.game, node, vars.score, vars.settings.human);
    if (added) { vars.score = added; kept(saveScore(vars.storage, vars.score)); }
    // A line only being tried is not the game's result: no score, no ladder, no fanfare.
    if (isTried(node)) announce(`The line you tried ends here. ${resultText(r)} It doesn't count.`);
    else {
      announce(`Game over. ${resultText(r)} ${ladderSentence()}`.trim());
      playSound(vars.settings.human && r.winner !== vars.settings.human ? 'lose' : 'win');
    }
    save(); render();
    // Stacked below the board on phones; it glides unless the player asked their system for reduced motion.
    const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    $('#scorePanel').scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' });
  }

  const resultText = r => resultPhrase(r, name);

  // The finished game's result for the player: 1 won, -1 lost, null when
  // there's no finished game against the AI (still playing, study mode).
  function gameOutcome() {
    if (!vars.settings.human) return null;
    const end = vars.game.line().at(-1), r = vars.game.result(end);
    return !r || isTried(end) ? null : r.winner === vars.settings.human ? 1 : -1;   // a tried line is not the game's result
  }

  // The level the next game starts at: one step along the ladder from a finished game.
  function ladderLevel() {
    const o = vars.settings.ladder ? gameOutcome() : null;
    return o === null ? vars.settings.level : nextLevel(vars.settings.level, o).level;
  }

  // What the ladder does after this game, as a sentence ('' with it off or no finished game).
  function ladderSentence() {
    const o = vars.settings.ladder ? gameOutcome() : null;
    if (o === null) return '';
    const { level: n, step } = nextLevel(vars.settings.level, o);
    const name = `level ${n + 1} · ${LEVELS[n].name}`;
    return {
      up: `Next game: ${name}, one step up.`,
      down: `Next game: ${name}, one step down.`,
      same: `Next game: ${name} again.`,
      top: `You beat ${LEVELS[n].name}, the strongest level!`,
      bottom: `Next game: ${name} again.`,
    }[step];
  }

  // After a game: what each side's decisions cost and what the dice gave it, in
  // points (coach.js totals: at the cube's value when each happened), so the
  // result reads as skill plus luck, and the few plays most worth another look
  // (coach.js keyMoments) as links, cube decisions among them. A key moment says how big it was and why,
  // without naming the coach's play: that is on the play's own card.
  function afterGameHtml() {
    if (vars.coachOff) return '';
    const line = vars.game.line(), level = coachLevel(), waiting = coach.queue().length;
    const signed = x => `${x < 0 ? '−' : '+'}${Math.abs(x).toFixed(2)}`;
    // One decimal, and "almost nothing" for what rounds to 0.0 (never "about 0.0 points").
    const one = x => Math.abs(x).toFixed(1);
    const about = (x, unit = '') => one(x) === '0.0' ? 'almost nothing' : `about ${one(x)}${unit}`;
    const total = c => {
      const t = totals(line, c), mine = !!vars.settings.human && c === vars.settings.human;
      const whose = !vars.settings.human ? `${SIDE_NAME[c]}'s` : mine ? 'Your' : "The AI's";
      const self = !vars.settings.human ? SIDE_NAME[c] : mine ? 'you' : 'it';
      // Below strong: whole sentences, one decimal, and the dice "gave" or "cost" by their sign.
      if (level !== 'strong') return `<li>${whose} mistakes cost ${self} ${about(t.errors, ' points')}; the dice ${t.luck < 0 && one(t.luck) !== '0.0' ? 'cost' : 'gave'} ${self} ${about(t.luck)}.</li>`;
      return `<li>${whose} mistakes cost ${t.errors.toFixed(2)}; the dice gave ${self} ${signed(t.luck)}.</li>`;
    };
    const sides = vars.settings.human ? [vars.settings.human, 3 - vars.settings.human] : [1, 2];
    const item = n => {
      const play = n.kind === 'play', g = gradeOf(n), shown = levelGrade(g, level);
      const why = play ? hideAnswer(reasonsFor(n, { race: false }), answerTexts(n))[0] : describeCube(g.facts, { ...sideCtx(n.side), level })[0];
      const what = play ? `${diceText(n.dice)}: ${playWords(n.steps, level)}` : CUBE_DID[n.kind];
      return `<li><button class="chip" data-id="${n.id}" title="Jump to this ${play ? 'play' : 'decision'}">Turn ${turnOf(n)} · ${vars.settings.human ? '' : `${SIDE_NAME[n.side]} `}${what}</button> ` +
        `${level === 'beginner' ? shown.label : level === 'strong' ? `${shown.label} ${lossText(g, level)}` : `${shown.label}: ${lossText(g, level)}`}.${why ? ` <span class="muted">${linkPoints(why, n.side)}</span>` : ''}</li>`;
    };
    const picks = keyMoments(line, vars.settings.human);
    const moments = picks.length ? `<ul>${picks.map(item).join('')}</ul>` : !waiting ? '<p>No big mistakes this game. Nicely played.</p>' : '';
    return `<ul class="totals">${sides.map(total).join('')}</ul>` +
      '<p class="muted">In points: what each side\'s decisions gave away against the coach\'s best, and what the dice added.</p>' +
      `<div class="key-moments"><h3>Key moments</h3>${moments}` +
      (waiting ? `<p class="muted">The coach is still reading ${plural(waiting, 'position')}…</p>` : '') + '</div>';
  }

  // Below the result: where the ladder goes next, or with the ladder off, a
  // better-matched opponent to try.
  function nextGameNote() {
    const o = gameOutcome();
    if (o === null) return '';
    if (vars.settings.ladder) return `<p class="advice">${ladderSentence()}</p>`;
    const { level: n, step } = nextLevel(vars.settings.level, o);
    if (step === 'up') return `<p class="advice">Well played! Try level ${n + 1} · ${LEVELS[n].name} next (Settings → AI strength).</p>`;
    if (step === 'down') return `<p class="advice">A tough one. Level ${n + 1} · ${LEVELS[n].name} may be more fun for learning (Settings → AI strength).</p>`;
    return '';
  }

  // Shown whenever the line on the board ends in a finished game, not only at
  // its last position: a jump to a key moment keeps the list in reach.
  function renderScorePanel() {
    const el = $('#scorePanel');
    const r = vars.game.result(vars.game.line().at(-1));
    // Hidden, it keeps nothing of the game before (its "still reading" line, its key moments).
    if (!r) { el.hidden = true; setHTML(el, ''); return; }
    el.hidden = false;
    setHTML(el, `<h2>${isTried(vars.game.line().at(-1)) ? 'The line you tried' : 'Game over'}</h2><p class="big">${resultText(r)}${vars.settings.human && r.winner === vars.settings.human ? ' 🎉' : ''}</p>` +
      (vars.settings.human ? `<p class="muted">The score so far: You ${vars.score.you} · AI ${vars.score.ai}${isTried(vars.game.line().at(-1)) ? '. A line you tried doesn\'t count' : ''}</p>` : '') +
      nextGameNote() + afterGameHtml() +
      '<div class="fb-actions"><button data-act="review">Review the game</button><button data-act="save">Save game</button><button data-act="new" class="primary">New game</button></div>');
    el.onclick = e => {
      const act = e.target.dataset && e.target.dataset.act;
      const moment = !act && e.target.closest && e.target.closest('[data-id]');
      const node = moment && vars.game.line().find(n => n.id === +moment.dataset.id);
      if (node) { goTo(node); return; }
      if (act === 'review') { goTo(vars.game.root); flash('Review: step through the game with ◀ ▶, or click the graph. Dots mark mistakes.'); }
      if (act === 'save') exportGame();
      if (act === 'new') openNewGame();
    };
  }

  return {
    gameOver, resultText, gameOutcome, ladderLevel, ladderSentence, afterGameHtml, nextGameNote, renderScorePanel,
  };
}
