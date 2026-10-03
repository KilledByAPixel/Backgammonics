// The keyboard on the page, and what is said for the player to act on. The
// page's keys: the document's keydown listener (Space, Backspace, D, U, H, O,
// R, S, Esc; the arrows, Home, End, PgUp and PgDn step through the game) and
// the letters of the show toggles (TOGGLES, the toggle-key table). The board's
// cursor: what is on the point it reaches, said (onCursor, the view's callback,
// with owns), and the board's name, which says whose turn it is and the dice
// (labelBoard). The prompt for what to do now (sayPrompt) and the roll said
// (sayRoll). The board's own keys (the arrows and Enter on the cursor, Enter
// and Space on the dice) are view.js's; Enter on the cursor is a click there
// (no onActivate is given), so onPoint stays in app.js. T and P on the
// take-or-pass dialog are page.cubeUI's. Moved from the top, "helpers", "game
// flow", "rendering" and "dialogs & controls" sections of src/app.js; only how
// it reaches the page changed (the hooks below), and the lines from inside
// setupControls are wrapped in a function of their own, called where they were.
//
// Owns: TOGGLES (each show toggle: its setting, label, help and key; app.js
// reads it for the toggles' markup); owns(side), sayPrompt(node),
// sayRoll(node), onCursor(slot), labelBoard(), setupKeys().
//
// Needs from the page (makeKeys's argument):
//   vars           the page's variables, as accessors: game, settings, turn,
//                  turnNode, aiNode (page.ai's), flowTimer (read); prompted
//                  (read and written); picked (written)
//   $(selector)    the page's elements (#optSpeak)
//   view           the board: view.setLabel(text)
//   SIDE_NAME, name(side)   the sides in words
//   humanActs(side), canRoll(node), canDouble(node)   whose decisions are the player's; whether the player may roll, double
//   shown(), shownDice()   what is on the board: the position as far as played, the dice
//   announce(text, opts)   said (opts.cursor: a cursor readout)
//   nav(where), roll(), focusBoard(), undoStep(), double(), takeBack()   the keys' actions on the game
//   toggleHint(), toggleThreat(), clearCoachViews()   page.coachActions': the hint, Their idea, put away
//   render(), syncOptions(), save()   redrawn, the options shown again, saved
import { APP_NAME } from '../name.js';
import { repeatLast } from '../announce.js';
import { pointReadout, rollPhrase, boardLabel } from '../access.js';

export const TOGGLES = [
  ['pips', 'Pip counts', 'How far each side still has to travel, beside the tray.', 'P'],
  ['shots', 'Shots', 'A badge on every checker that stands alone and can be hit, with how many of the 36 rolls hit it.', 'X'],
  ['make', 'Points to make', 'While you choose your play: the points this roll lets you make.', 'M'],
  ['targets', 'Destinations', 'Rings where the checker you picked up can land.', 'V'],
  ['last', 'Last play', 'Arrows along the play just made.', 'L'],
  ['hints', 'Best play', 'Always show the coach\'s best play for your roll. Press H for a one-off hint instead.', 'B'],
  ['grades', 'Grades', 'After every play the coach says how good it was and what it would have played.', 'G'],
  ['numbers', 'Point numbers', 'The points numbered from the side to move, as plays are written.', 'N'],
];

export function makeKeys({
  vars, $, view, SIDE_NAME, name, humanActs, canRoll, canDouble, shown, shownDice, announce,
  nav, roll, focusBoard, undoStep, double, takeBack, toggleHint, toggleThreat, clearCoachViews, render, syncOptions, save,
}) {
  // A side's possessive, for the cursor's readouts: "your", "their", "Light's".
  const owns = c => !vars.settings.human ? `${SIDE_NAME[c]}'s` : c === vars.settings.human ? 'your' : 'their';

  // What to do now, said once when it is the player's turn: a roll to make.
  function sayPrompt(node) {
    if (vars.prompted === node || vars.flowTimer || vars.aiNode || vars.game.isOver(node) || !humanActs(node.pos.turn)) return;
    let text = '';
    if (canRoll(node)) text = `${name(node.pos.turn)}${node.phase === 'opening' ? ': roll the opening dice' : ' to roll'}. Press Space to roll${canDouble(node) ? ', or D to double' : ''}.`;
    if (!text) return;
    vars.prompted = node;
    announce(text);
  }

  function sayRoll(node) {
    announce(rollPhrase(name(node.side), node.dice, node.parent.phase === 'opening'));
  }

  // The keyboard cursor moved: say what's there.
  function onCursor(slot) {
    const { pos } = shown();
    const mine = !vars.aiNode && vars.turn && vars.turnNode === vars.game.current ? vars.turn : null;
    announce(pointReadout(pos, vars.settings.human || pos.turn, slot, mine, { whose: owns }), { cursor: true });
  }

  // The board's name says whose turn it is and the dice.
  function labelBoard() {
    const node = vars.game.current, c = node.pos.turn, d = shownDice();
    view.setLabel(boardLabel({
      intro: `${APP_NAME} board.`,
      over: vars.game.isOver(node), phase: node.phase, name: name(node.phase === 'answer' ? 3 - c : c), other: name(c),
      dice: node.dice, left: d ? d.used.filter(u => !u).length : 0,
    }));
  }

  // The page's keys (in setupControls): the document's keydown listener and
  // the letters of the show toggles.
  function setupKeys() {
    const toggleKey = Object.fromEntries(TOGGLES.map(([key, , , k]) => [k.toLowerCase(), key]));
    document.addEventListener('keydown', e => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      let onButton = false;
      if (e.target instanceof Element) {
        // Leave typing alone, but a focused toggle or select must not swallow the game shortcuts.
        if (e.target.closest('textarea, dialog, input:not([type=checkbox]):not([type=radio])')) return;
        if (e.target.closest('select')) return;   // its own keys, and typeahead
        onButton = !!e.target.closest('button, summary, a, input');
      }
      const k = e.key.toLowerCase();
      // A held key does not act again, the navigation keys included.
      if (e.repeat) { if (e.key === ' ' || e.key === 'Enter') e.preventDefault(); return; }
      if (e.key === 'ArrowLeft') nav('prev');
      else if (e.key === 'ArrowRight') nav('next');
      else if (e.key === 'Home') nav('first');
      else if (e.key === 'End') nav('last');
      else if (e.key === 'PageUp') nav('prev');
      else if (e.key === 'PageDown') nav('next');
      // Space on a focused button presses that button, not Roll as well.
      else if (e.key === ' ' && !onButton) { if (roll()) focusBoard(); }
      else if (e.key === 'Backspace') undoStep();
      else if (k === 's') { if (!$('#optSpeak').disabled) $('#optSpeak').click(); }
      else if (k === 'r') repeatLast();
      else if (k === 'd') { if (double()) focusBoard(); }
      else if (k === 'u') takeBack();   // deliberate, also while the AI is thinking: it cancels the AI and says where it went back to
      else if (k === 'h') toggleHint();
      else if (k === 'o') toggleThreat();
      else if (e.key === 'Escape') { if (vars.turn && vars.turn.selected !== null) announce('Selection cleared.'); if (vars.turn) vars.turn.selected = null; vars.picked = [0, 0]; clearCoachViews(); render(); }
      else if (toggleKey[k]) {
        const key = toggleKey[k];
        vars.settings.show[key] = !vars.settings.show[key];
        syncOptions(); save(); render();
      } else return;
      e.preventDefault();
    });
  }

  return { sayPrompt, sayRoll, onCursor, labelBoard, setupKeys };
}
