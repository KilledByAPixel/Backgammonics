// What the coach shows and does on request: the hint (the Hint button, H),
// Their idea (O), and the buttons of the coach's card: Try it instead (with
// its preview of the coach's play, kept on by a first tap), Back to my move,
// and Find better moves yourself (Try again, Show answer). Moved from the
// "coach" section of src/app.js; only how it reaches the page changed (the
// hooks below).
//
// Owns: hintOn, threat (the node Their idea was asked at), peek (the play
// shown on the board: a chip pointed at, focused or tapped, or the coach's
// play previewed from a Try button), pinned (the key of the chip a tap keeps
// shown), armed (the graded play whose Try was tapped once) and ending (a
// preview being ended), read by the page as page.hintOn, page.threat,
// page.peek, page.pinned, page.armed and page.ending (armed is also written by
// the card: a first tap; pinned by the page: a tap on a chip);
// clearCoachViews(), which a new position calls; hintsFor(), hintsWanted(),
// toggleHint(); threatPlay(), toggleThreat(), threatHtml(); showPlay(),
// disarm(), peekAt(); tryInstead(), backToMine(), retry(), reveal().
//
// Needs from the page (makeCoachActions' argument):
//   vars           the page's variables, as accessors: game, settings,
//                  coachOff, turn, turnNode, aiNode (read); live, overShown (written)
//   coach          the coach's queue: coach.inGame(node), whether a node is still in the game
//   whoIn(side), diceText(dice), coachLevel()   names, dice and the coach's level
//   canRoll(node), cubeHint(node)   whether the player may roll; the cube's hint (page.cubeUI's)
//   feedbackNode(), sideCtx(side), cubeSpeech(node)   from the coach's card (page.coachCard)
//   cancelAI(), afterChange(), goTo(node, opts), gameOver()   the game moved on
//   startLinger(node)   the coach's play tried is a play made: its arrows stay up a moment, as any play's
//   render(), renderBoard(), renderStatus(), announce(text), flash(text)
//   playSound(name)   sound.js's, passed in: importing sound.js needs an AudioContext (node tests have none)
import { formatPlay } from '../board.js';
import { hintList, GRADES } from '../coach.js';
import { levelGrade, verdict, positionNotes, playWords } from '../wording.js';
import { linkPoints } from '../access.js';

export function makeCoachActions({
  vars, coach, whoIn, diceText, coachLevel, canRoll, cubeHint, feedbackNode, sideCtx, cubeSpeech,
  cancelAI, afterChange, goTo, gameOver, startLinger, render, renderBoard, renderStatus, announce, flash, playSound,
}) {
  let hintOn = false;          // the one-off hint is showing
  let threat = null;           // the node Their idea was asked at
  let peek = null;             // { node, steps, text, color, best }: the play shown on the board (showPlay)
  let pinned = null;           // the key of the chip a tap keeps shown ('12:best'), till the next tap
  let armed = null;            // the graded play whose Try was tapped once: its preview stays, the button says Play
  let ending = false;          // ending a preview: the redraw's focus restore mustn't start it again

  // What the coach shows on request (a hint, their idea, a previewed play) goes with the position it was for.
  function clearCoachViews() { hintOn = false; threat = null; peek = null; armed = null; pinned = null; }

  // The coach's best plays for the roll the player is playing here (coach.js
  // hintList), or null: not the player's roll to play, nothing to choose, or not read yet.
  function hintsFor(node = vars.game.current) {
    if (vars.coachOff || vars.aiNode || !vars.turn || vars.turnNode !== node || vars.turn.forced) return null;
    const an = node.analysis;
    return an && an.kind === 'plays' ? hintList(an) : null;
  }
  const hintsWanted = () => hintOn || vars.settings.show.hints;

  // The Hint button: the best plays for this roll, until the play is made; before
  // a roll with the cube in reach, whether to double. Returns what it shows.
  function toggleHint() {
    const node = vars.game.current;
    if (vars.coachOff) return [];
    if (hintOn) { hintOn = false; render(); return []; }
    const tip = cubeHint(node);
    if (tip !== null) {
      hintOn = true;
      render();
      if (tip) announce(`Hint: ${tip}`);
      return tip ? [tip] : [];
    }
    if (!vars.turn || vars.turnNode !== node) { flash(canRoll(node) ? 'Roll first: a hint shows the best plays for your roll.' : 'A hint shows the best plays for a roll of yours.'); return []; }
    if (vars.turn.forced) { flash('There is nothing to choose with this roll.'); return []; }
    hintOn = true;
    const list = hintsFor(node);
    if (!list) flash('The coach is still reading this roll…');
    render();
    return (list || []).map(h => h.text);
  }

  // The play Their idea looks from: the player's latest (in study mode, the
  // latest), with the other side about to roll.
  function threatPlay(node = vars.game.current) {
    for (let n = node; n.parent; n = n.parent) if (n.kind === 'play' && (!vars.settings.human || n.side === vars.settings.human)) return n.phase === 'roll' ? n : null;
    return null;
  }

  // Their idea: what the other side hopes to roll after that play and what it
  // can hit, from the read the coach has already made of the position.
  function toggleThreat() {
    if (vars.coachOff) return false;
    if (threat === vars.game.current) { threat = null; render(); return false; }
    if (!threatPlay()) { flash('Their idea shows what the other side hopes to roll after a play. Make a play first.'); return false; }
    threat = vars.game.current;
    render();
    return true;
  }

  const orList = list => list.length > 1 ? `${list.slice(0, -1).join(', ')} or ${list.at(-1)}` : list.join('');

  function threatHtml() {
    const n = threatPlay(), an = n && n.analysisDone ? n.analysis : null;
    if (!n) return '';
    if (!an || !an.rolls) return '<p class="muted">The coach is still reading that position…</p>';
    const them = n.pos.turn, me = n.side;
    // The rolls by what they are worth to the side about to roll, best first.
    const by = an.rolls.slice().sort((a, b) => b.equity - a.equity);
    const level = coachLevel();
    // The rolls in words at every level ("6 and 5", "double 6"); only the play is in notation at Strong.
    const names = list => orList(list.map(r => diceText([r.d1, r.d2])));
    const notes = positionNotes(n.pos, me, sideCtx(me));
    // The play as a chip (coach-card.js chipSpec resolves its key): pointed at, it is shown on the board.
    const chip = `<button type="button" class="chip" data-chip="${n.id}:played">${playWords(n.steps, level)}</button>`;
    return linkPoints(`<p><b>Their idea:</b> after ${n.steps.length ? chip : 'the roll that could not be played'}, ` +
      `${whoIn(them)} would most like to roll <b>${names(by.slice(0, 3))}</b>, and least <b>${names(by.slice(-3).reverse())}</b>.</p>` +
      (notes.length ? `<ul class="explain">${notes.map(t => `<li>${t}</li>`).join('')}</ul>` : '') +
      '<p class="muted small">Press <kbd>O</kbd> again to hide.</p>', me);
  }

  // Ends a Try preview kept on by a first tap.
  function disarm() {
    armed = null;
    peek = null;
    ending = true;
    try { render(); } finally { ending = false; }
  }

  // A play shown on the board: the roll it was played from (spec.node), with
  // arrows along the way and translucent checkers where they end, in
  // spec.color. spec: { node, steps, text, color, best } (coach-card.js
  // chipSpec), or null to put the board back. best: the coach's better play,
  // so a good play from this roll isn't "found" alone. Board and status line
  // only: the game stays put.
  function showPlay(spec) {
    if (!spec) {
      if (peek) { peek = null; renderBoard(); renderStatus(); }
      return;
    }
    if (spec.best) spec.node.helped = true;
    peek = spec;
    renderBoard(); renderStatus();
  }

  // Try's preview: the coach's play in place of the graded one.
  function peekAt(node) {
    const g = node && node.grade;
    if (!g || node.kind !== 'play') { showPlay(null); return; }
    showPlay({ node: node.parent, steps: g.best.steps, text: playWords(g.best.steps, coachLevel()), color: GRADES.best.color, best: true });
  }

  // Plays the coach's play in place of a graded one, as a new branch from the
  // same roll, and remembers where the player was. Without a node: the graded
  // play in the coach's card.
  function tryInstead(node = feedbackNode()) {
    const g = node && node.grade;
    if (!g || node.kind !== 'play' || !coach.inGame(node)) return false;
    // Already the coach's play (or as good): there is nothing to try, and
    // playing it again would only send the game on from it with new dice.
    if (g.grade === 'best' || !(g.loss > 0)) return false;
    const back = vars.game.current, roll = node.parent;
    roll.helped = true;
    cancelAI();
    clearCoachViews();
    vars.game.goTo(roll);
    const tried = vars.game.play(g.best.steps);
    // The coach's play can't be made: back to where the player was.
    if (!tried) { vars.game.goTo(back); vars.live = false; afterChange(); return false; }
    if (tried !== node) tried.backTo = { node: back, text: formatPlay(node.steps) };
    vars.live = true; vars.overShown = null;
    startLinger(tried);
    playSound('undo');
    announce(`Back to ${diceText(roll.dice)}. The coach's play: ${playWords(tried.steps, coachLevel())}.`);
    afterChange();
    if (vars.game.isOver()) gameOver();
    return true;
  }

  // From a tried coach play back to exactly where the player was. Without a
  // node: the nearest tried play at or before the position on the board.
  function backToMine(node) {
    let n = node || vars.game.current;
    if (!node) while (n && !n.backTo) n = n.parent;
    if (!n || !n.backTo || !coach.inGame(n.backTo.node)) return false;
    goTo(n.backTo.node, { verdict: false });
    return true;
  }

  // Find better moves yourself: back to the roll, with the same dice; for a
  // cube decision, back to where it was made, to make it again.
  function retry(node) {
    if (node.kind !== 'play') {
      cancelAI();
      clearCoachViews();
      vars.game.goTo(node.parent);
      vars.overShown = null; vars.live = true;   // live: a double to answer asks again
      flash('Make the choice again.');
      afterChange();
      return;
    }
    node.parent.retry = true;
    goTo(node.parent, { verdict: false });
    flash('Find a better play with the same roll.');
  }

  function reveal(node) {
    node.revealed = true;
    if (node.kind !== 'play') { render(); announce(cubeSpeech(node)); return; }
    node.parent.helped = true;
    render();
    const level = coachLevel();
    announce(`Coach: ${verdict(node.grade, level, levelGrade(node.grade, level))}`);
  }

  return {
    clearCoachViews, hintsFor, hintsWanted, toggleHint, threatPlay, toggleThreat, threatHtml,
    showPlay, disarm, peekAt, tryInstead, backToMine, retry, reveal,
    get hintOn() { return hintOn; },
    get threat() { return threat; },
    get peek() { return peek; },
    get pinned() { return pinned; }, set pinned(key) { pinned = key; },
    get armed() { return armed; }, set armed(n) { armed = n; },
    get ending() { return ending; },
  };
}
