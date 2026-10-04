// The keyboard on the page, and what is said for the player to act on. The
// page's keys (Space, Backspace, D, U, H, O, R, S, Esc; the arrows, Home, End,
// PgUp and PgDn step through the game; the letters of the show toggles,
// TOGGLES): as data, keyAction(e, context), the action a key takes or null,
// and keyKept(e, context), whether the page keeps it from the browser, both
// pure (test/keys.test.js); the document's keydown listener (setupKeys) reads
// the context (keyContext) and runs the action (ACTIONS). The board's
// cursor: what is on the point it reaches, said (onCursor, the view's callback,
// with owns), and the board's name, which says whose turn it is and the dice
// (labelBoard). The prompt for what to do now (sayPrompt) and the roll said
// (sayRoll). The board's own keys (the arrows and Enter on the cursor, Enter
// and Space on the dice) are view.js's; Enter on the cursor is a click there
// (no onActivate is given), so onPoint stays in app.js. T and P on the
// take-or-pass dialog are page.cubeUI's. Moved from the top, "helpers", "game
// flow", "rendering" and "dialogs & controls" sections of src/app.js; only how
// it reaches the page changed (the hooks below), and the lines from inside
// setupControls are wrapped in a function of their own, called where they
// were; the key handler's chain of ifs then became the table below and a
// dispatch, which do what it did, key for key.
//
// Owns: TOGGLES (each show toggle: its setting, label, help and key; app.js
// reads it for the toggles' markup), keyAction(e, context), keyKept(e,
// context); owns(side), sayPrompt(node), sayRoll(node), onCursor(slot),
// labelBoard(), setupKeys().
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

// The page's keys as data. The context of a key (keyContext reads it from the page):
//   inDialog   the focus is inside a dialog (the take-or-pass dialog has its own T and P)
//   target     what has the focus: 'select', 'input' (a field to type in), 'textarea',
//              'button' (a button, link, summary, checkbox or radio), 'board' or 'other'
//   atGame     the focus is on the board, its buttons, the graph or the variations
//   shortcuts  single-key shortcuts are on (settings.shortcuts; off for speech input, WCAG 2.1.4)
//   aiTurn     the AI's turn, from its roll to its last checker (page.aiNode)
//   repeat     the key is held: its repeat
// Named keys by e.key as it is, letters in either case (Shift+D doubles too).
const NAMED = new Map([
  ['ArrowLeft', 'prev'], ['ArrowRight', 'next'], ['Home', 'first'], ['End', 'last'], ['PageUp', 'prev'], ['PageDown', 'next'],
  [' ', 'roll'], ['Backspace', 'undoStep'], ['Escape', 'clear'],
]);
const LETTERS = new Map([
  ['s', 'speech'], ['r', 'repeat'], ['d', 'double'], ['u', 'takeBack'], ['h', 'hint'], ['o', 'threat'],
  ...TOGGLES.map(([key, , , k]) => [k.toLowerCase(), `show:${key}`]),
]);
// The player's moves on the game that wait while the AI plays (each would do
// nothing then). Not Take back: deliberate, also while the AI is thinking, it
// cancels the AI and says where it went back to. roll(), undoStep() and
// double() refuse during the AI's turn as well: this guard repeats theirs.
const NOT_IN_AI_TURN = new Set(['roll', 'undoStep', 'double']);

// The key is the page's to look at: no Ctrl, Meta or Alt. Leave typing alone,
// but a focused toggle must not swallow the game shortcuts; a select has its
// own keys, and typeahead.
const pagesKey = (e, { inDialog, target }) =>
  !(e.ctrlKey || e.metaKey || e.altKey) && !inDialog && target !== 'input' && target !== 'textarea' && target !== 'select';
// Home, End, Page Up and Page Down step through the game only from the game
// itself; elsewhere they scroll the page (on a phone the panels are below the board).
const SCROLL_KEYS = new Set(['Home', 'End', 'PageUp', 'PageDown']);
// The page's key, whether or not it can act now. Space on a focused button
// presses that button, not Roll as well. Letters only with single-key shortcuts on.
function keyOf(e, context) {
  if (!pagesKey(e, context) || (e.key === ' ' && context.target === 'button')) return null;
  if (SCROLL_KEYS.has(e.key) && !context.atGame) return null;
  return NAMED.get(e.key) || (context.shortcuts ? LETTERS.get(e.key.toLowerCase()) : null) || null;
}

// What a key pressed on the page does: the name of its action (ACTIONS, in
// makeKeys; 'show:<setting>' switches a show toggle), or null.
export function keyAction(e, context) {
  const action = keyOf(e, context);
  // A held key does not act again, the navigation keys included.
  if (!action || context.repeat) return null;
  return context.aiTurn && NOT_IN_AI_TURN.has(action) ? null : action;
}

// Whether the page keeps the key from the browser (preventDefault): each of its
// keys, also one that can't act now (Space during the AI's turn does not scroll
// the page); held, only Space and Enter.
export function keyKept(e, context) {
  if (!pagesKey(e, context)) return false;
  if (context.repeat) return e.key === ' ' || e.key === 'Enter';
  return keyOf(e, context) !== null;
}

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
      intro: 'Backgammon board.',
      over: vars.game.isOver(node), phase: node.phase, name: name(node.phase === 'answer' ? 3 - c : c), other: name(c),
      dice: node.dice, left: d ? d.used.filter(u => !u).length : 0,
    }));
  }

  // What each of keyAction's actions does.
  const ACTIONS = {
    prev: () => nav('prev'), next: () => nav('next'), first: () => nav('first'), last: () => nav('last'),
    roll: () => { if (roll()) focusBoard(); },
    undoStep: () => undoStep(),
    speech: () => { if (!$('#optSpeak').disabled) $('#optSpeak').click(); },
    repeat: () => repeatLast(),
    double: () => { if (double()) focusBoard(); },
    takeBack: () => takeBack(),   // deliberate, also while the AI is thinking: it cancels the AI and says where it went back to
    hint: () => toggleHint(),
    threat: () => toggleThreat(),
    clear: () => { if (vars.turn && vars.turn.selected !== null) announce('Selection cleared.'); if (vars.turn) vars.turn.selected = null; vars.picked = [0, 0]; clearCoachViews(); render(); },
  };
  // A show toggle switched by its letter.
  function show(key) {
    vars.settings.show[key] = !vars.settings.show[key];
    syncOptions(); save(); render();
  }

  // A key's context for keyAction, read from the page: where the focus is (a
  // text input is any input but a checkbox or a radio), whether it is on the
  // game, whether single-key shortcuts are on, whether the AI is at work.
  function keyContext(e) {
    const t = e.target instanceof Element ? e.target : null;
    const target = !t ? 'other'
      : t.closest('textarea') ? 'textarea'
      : t.closest('input:not([type=checkbox]):not([type=radio])') ? 'input'
      : t.closest('select') ? 'select'
      : t.closest('button, summary, a, input') ? 'button'
      : t.closest('.board-svg') ? 'board' : 'other';
    return {
      inDialog: !!(t && t.closest('dialog')), target, atGame: !!(t && t.closest('#board, .controls, .nav, #graph, .variations')),
      shortcuts: vars.settings.shortcuts, aiTurn: !!vars.aiNode, repeat: e.repeat,
    };
  }

  // The page's keys (in setupControls): the document's keydown listener.
  function setupKeys() {
    document.addEventListener('keydown', e => {
      const context = keyContext(e), action = keyAction(e, context);
      if (action) { if (action.startsWith('show:')) show(action.slice(5)); else ACTIONS[action](); }
      if (keyKept(e, context)) e.preventDefault();
    });
  }

  return { sayPrompt, sayRoll, onCursor, labelBoard, setupKeys };
}
