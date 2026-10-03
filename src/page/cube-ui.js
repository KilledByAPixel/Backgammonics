// The doubling cube on the page: the player's double and answer (double,
// answer), the double and the answer made on the record by either side
// (offer, answered), the take-or-pass dialog (syncDoubleDlg, its T and P keys,
// Escape refused and a dialog the browser closes all the same opened again),
// the Double button, Take and Pass, the coach's word on the cube before a roll
// (cubeHint) and Try it instead for a cube decision (tryCube). The cube's
// rules and what the coach makes of a cube decision are in cube-flow.js and
// coach.js; this is the page's part. Moved from the "game flow", "coach",
// "rendering" and "dialogs & controls" sections of src/app.js; only how it
// reaches the page changed (the hooks below), and the lines from inside
// renderNav and setupControls are each wrapped in a function of their own,
// called where they were.
//
// Owns: dlgFrom (what had focus when the dialog came up); double(), offer(mine),
// answer(take), answered(take, mine), syncDoubleDlg(), syncDoubleBtn(node),
// setupCubeControls(keep), cubeHint(node), tryCube(node).
//
// Needs from the page (makeCubeUI's argument):
//   vars           the page's variables, as accessors: game, settings, coachOff
//                  (read); live, overShown, flashMsg (written)
//   $(selector)    the page's elements (#doubleDlg, #doubleText, #btnDouble, #btnTake, #btnPass)
//   coach          the coach's queue: coach.inGame(node), whether a node is still in the game
//   SIDE_NAME, name(side), who(side), diceText(dice)   names and dice in words
//   humanActs(side), canDouble(node), mustAnswer(node)   whose decisions are the player's; whether the player may double, must answer
//   freshDice(node), focusBoard()   the dice for a roll; the board's focus given back
//   cubeFeedbackNode(), CUBE_DID   the coach's card's (page.coachCard): its latest cube decision, and a cube decision in words
//   clearCoachViews(), cancelAI()   page.coachActions' and page.ai's
//   announce(text), announceGrade(node), afterChange(), gameOver()   said, the coach's verdict said, the page moved on, the game over
//   playSound(name)   sound.js's, passed in as in the coach's modules
import { keepLine, offerText } from '../cube-flow.js';
import { hush } from '../announce.js';
import { cubePhrase } from '../access.js';

export function makeCubeUI({
  vars, $, coach, SIDE_NAME, name, who, diceText, humanActs, canDouble, mustAnswer, freshDice, focusBoard,
  cubeFeedbackNode, CUBE_DID, clearCoachViews, cancelAI, announce, announceGrade, afterChange, gameOver, playSound,
}) {
  // The cube's three moves. Each acts once: a second press finds the game moved on.
  // The player's double: the other side answers (the AI by itself, see aiMove).
  function double() {
    if (!canDouble()) return false;
    hush();
    vars.flashMsg = null;
    return offer(true);
  }
  // The side to move doubles: the player's Double (mine), or the AI's.
  function offer(mine = false) {
    const node = vars.game.current, next = vars.game.double();
    if (!next) return false;
    if (mine) keepLine(next);
    vars.live = true;
    clearCoachViews();
    playSound('dice');
    const v = node.pos.cube.value;
    if (next.cubeGrade) next.announced = false;
    announce(`${cubePhrase(name(node.pos.turn), 'double', v * 2)}${humanActs(3 - node.pos.turn) ? ' Press T to take or P to pass.' : ''}`);
    afterChange();
    announceGrade(next);
    return true;
  }
  // The player's answer to a double.
  function answer(take) {
    if (!mustAnswer()) return false;
    hush();
    vars.flashMsg = null;
    return answered(take, true);
  }
  // A double is taken or passed: by the player (mine), or by the AI.
  function answered(take, mine = false) {
    const next = take ? vars.game.take() : vars.game.pass();
    if (!next) return false;
    if (mine) keepLine(next);
    vars.live = true;
    clearCoachViews();
    if (next.cubeGrade) next.announced = false;
    announce(cubePhrase(name(next.side), take ? 'take' : 'pass', next.pos.cube.value));
    afterChange();
    // The coach on the double (kept back while the answer was the player's to find), then on the answer.
    announceGrade(next.parent);
    announceGrade(next);
    if (vars.game.isOver()) gameOver();
    return true;
  }

  // The take-or-pass dialog: up for as long as a double waits for the player's
  // answer, whatever else is drawn (a reload opens it again from the saved game).
  let dlgFrom = null;       // what had focus when the take-or-pass dialog came up
  function syncDoubleDlg() {
    const dlg = $('#doubleDlg'), node = vars.game.current;
    if (!mustAnswer(node)) {
      if (dlg.open) {
        dlg.close();
        // Back where the player was: the control that had focus, or the board.
        if (dlgFrom && dlgFrom.isConnected && !dlgFrom.disabled) dlgFrom.focus(); else focusBoard();
      }
      return;
    }
    const c = node.pos.turn;
    $('#doubleText').textContent = offerText(!vars.settings.human ? SIDE_NAME[c] : 'The AI', node.pos.cube.value);
    if (dlg.open) return;
    dlgFrom = document.activeElement;
    dlg.showModal();
    dlg.focus();   // not on Take: a Space meant for the dice must not answer
  }

  // Before a roll the player may double instead of: what the coach would do
  // with the cube, from the read it has of the position. '' while that is not
  // read yet; null when the cube is not the player's to turn here.
  function cubeHint(node = vars.game.current) {
    if (vars.coachOff || !canDouble(node)) return null;
    const an = node.analysisDone ? node.analysis : null;
    if (!an) return '';
    const c = !an.fallback && an.cube && an.cube.mayDouble ? an.cube.double : null;
    return c === 'take' ? 'The coach would double here.'
      : c === 'pass' ? 'The coach would double here: the other side does best to pass.'
      : c === 'toogood' ? 'The coach would roll without doubling: playing on can win a double game.'
      : c !== 'no' ? null
      // Too soon only for a side that is ahead; one that isn't has nothing to double with.
      : an.cube.nd > 0 ? 'The coach would roll without doubling: it is too soon.'
      : `The coach would roll without doubling: ${vars.settings.human ? 'you are' : `${SIDE_NAME[node.pos.turn]} is`} behind.`;
  }

  // The other choice in place of a graded cube decision, as a new branch from
  // the position it was made in: the double that was missed, a roll in place
  // of a double (the dice rolled there before, else new ones), the other answer
  // to a double. Remembers where the player was. Without a node: the latest
  // graded cube decision in the coach's card.
  function tryCube(node = cubeFeedbackNode()) {
    const g = node && node.cubeGrade;
    if (!g || !coach.inGame(node)) return false;
    // Right as it was: there is nothing to try.
    if (g.action === g.right || !(g.loss > 0)) return false;
    const back = vars.game.current, at = node.parent;
    node.revealed = true;
    cancelAI();
    clearCoachViews();
    vars.game.goTo(at);
    const tried = g.right === 'double' ? vars.game.double() : g.right === 'roll' ? vars.game.roll(freshDice(at)) : g.right === 'take' ? vars.game.take() : vars.game.pass();
    if (!tried) { vars.game.goTo(back); vars.live = false; afterChange(); return false; }
    tried.backTo = { node: back, text: CUBE_DID[g.action] };
    vars.live = true; vars.overShown = null;
    playSound('undo');
    announce(`The other choice: ${who(tried.side)} ${tried.kind === 'roll' ? `rolled ${diceText(tried.dice)} without doubling` : CUBE_DID[tried.kind]}.`);
    afterChange();   // a double made here is the AI's to answer
    if (vars.game.isOver()) gameOver();
    return true;
  }

  // The Double button (in renderNav): there with the cube in the game, live
  // when the player may double.
  function syncDoubleBtn(node) {
    $('#btnDouble').hidden = !vars.game.cubeOn;
    $('#btnDouble').disabled = !canDouble(node);
  }

  // The Double button's click, Take and Pass, and the take-or-pass dialog's
  // keys and listeners (in setupControls). keep: setupControls' wrapper, which
  // gives a keyboard user's place back to the board when the action was taken.
  function setupCubeControls(keep) {
    $('#btnDouble').onclick = keep(double);
    $('#btnTake').onclick = () => answer(true);
    $('#btnPass').onclick = () => answer(false);
    // The offer can't be put away without an answer: Esc does nothing, and a
    // dialog the browser closes all the same comes back.
    $('#doubleDlg').addEventListener('cancel', e => e.preventDefault());
    $('#doubleDlg').addEventListener('keydown', e => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k !== 't' && k !== 'p') return;
      e.preventDefault();
      if (!e.repeat) answer(k === 't');
    });
    $('#doubleDlg').addEventListener('close', () => syncDoubleDlg());
  }

  return {
    double, offer, answer, answered, syncDoubleDlg, syncDoubleBtn, setupCubeControls, cubeHint, tryCube,
  };
}
