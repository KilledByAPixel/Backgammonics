// Saving and loading: the game, where it stands, the turn on the board and the
// settings, kept in the browser's storage after every change and read back at
// the start; the line that says when that is not happening; Save game and
// Load game. Moved from the "persistence" section of src/app.js; only how it
// reaches the page changed (the hooks below).
//
// Owns: the page's storage (session.js safeStorage) and the key the game is
// kept under (STORE); pathOf(node); save() and load(); readSettings(), which
// checks saved settings one by one; the "not being saved" line (kept(), and
// notSaved, read by gammon.state()); exportGame() and importGame().
//
// Needs from the page (makePersist's argument):
//   vars           the page's variables, as accessors: game, settings, turn,
//                  turnNode (read and written); resumePaths, overShown, live (written)
//   DEFAULTS, COACH_DEPTHS   the settings' defaults and the coach depths, which saved settings are checked against
//   SIDE_NAME, level(), plural()   for the header of a game saved to a file
//   flash(text, kind)   the status line
//   saveNote()     the "not being saved" line's element (#saveNote)
//   cancelAI(), stopCoach(), clearCoachViews(), resetCoachHeight(), syncOptions(), afterChange()
//                  what a game loaded from a file does to the page
//   storage        the storage: the browser's by default; tests pass their own
import { APP_NAME } from '../name.js';
import { Game } from '../game.js';
import { LEVELS } from '../levels.js';
import { COACH_FOR } from '../wording.js';
import { safeStorage, migrateSettings } from '../session.js';

export const STORE = 'backgammon.v1';

// Child-index path from the root to node.
export const pathOf = node => { const p = []; for (let n = node; n.parent; n = n.parent) p.unshift(n.parent.children.indexOf(n)); return p; };

// The page saves by itself, and says so when that is not happening: the
// storage is full or refuses writes, or it is the stand-in in memory
// (session.js safeStorage, `durable`). One line by the Save game button for as
// long as it lasts, and the same sentence in the status line once, when it
// starts; not again with every move. Play goes on as usual. A later write
// that works takes the line away.
const NOT_SAVED = 'Your game is not being saved in this browser. Use Save game to keep it.';

export function makePersist({
  vars, DEFAULTS, COACH_DEPTHS, SIDE_NAME, level, plural, flash, saveNote,
  cancelAI, stopCoach, clearCoachViews, resetCoachHeight, syncOptions, afterChange,
  // Everything the page keeps goes through this: the browser's storage, or a
  // stand-in in memory when the browser refuses it (session.js safeStorage).
  // The bare `localStorage` is named nowhere else: reading it can throw.
  // storage.durable: what is written will still be there after a reload (see kept()).
  storage = safeStorage(() => localStorage),
}) {
  let notSaved = false;        // the game and the score are not reaching the browser's storage (kept())

  function save() {
    // A position set up by a test has no start the game record could be read back from: it is not kept.
    if (vars.game.unsaved) return;
    let data;
    // A game that can't be written down is a defect, not a full disk: say so.
    try {
      const steps = vars.turn && vars.turnNode === vars.game.current && !vars.turn.forced ? vars.turn.paths : [];
      data = JSON.stringify({ settings: vars.settings, text: vars.game.toText(), path: pathOf(vars.game.current), steps, scored: !!vars.game.root.scored });
    } catch (e) {
      console.warn('The game could not be saved', e);
      return;
    }
    let written = true;
    try { storage.setItem(STORE, data); } catch { written = false; /* storage full, or writing refused */ }
    kept(written);
  }

  // written: the write just made went through.
  function kept(written) {
    const failing = !(written && storage.durable);
    if (failing === notSaved) return;
    notSaved = failing;
    const note = saveNote();
    note.hidden = !notSaved;
    note.textContent = notSaved ? NOT_SAVED : '';
    if (notSaved) flash(NOT_SAVED);
  }

  // Saved settings, each one checked: anything odd falls back to its default.
  function readSettings(d) {
    const s = structuredClone(DEFAULTS);
    if (!d || typeof d !== 'object') return s;
    d = migrateSettings(d);   // an old save: "Roll for me" off, once
    if ([0, 1, 2].includes(d.human)) s.human = d.human;
    if (Number.isInteger(d.level)) s.level = Math.min(LEVELS.length - 1, Math.max(0, d.level));
    for (const k of ['cube', 'autoRoll', 'ladder', 'gradeAI', 'findYourself', 'speak', 'sound', 'shortcuts']) if (typeof d[k] === 'boolean') s[k] = d[k];
    if (Object.hasOwn(COACH_DEPTHS, d.coachDepth)) s.coachDepth = d.coachDepth;
    if (COACH_FOR.some(o => o.key === d.coachFor)) s.coachFor = d.coachFor;
    for (const k in s.show) if (d.show && typeof d.show[k] === 'boolean') s.show[k] = d.show[k];
    return s;
  }

  // The saved game, if there is one. A save that can't be read (cut short,
  // from another version, edited by hand) is thrown away and said so: it never
  // stops the page from starting.
  function load() {
    let raw = null;
    try { raw = storage.getItem(STORE); } catch { /* storage unavailable */ }
    if (raw === null) return false;
    try {
      const d = JSON.parse(raw);
      // The settings first: they are kept even when the game beside them is broken.
      if (d && typeof d === 'object') vars.settings = readSettings(d.settings);
      if (!d || typeof d.text !== 'string') throw new Error('not a saved game');
      const g = Game.fromText(d.text);
      let n = g.root;
      for (const i of Array.isArray(d.path) ? d.path : []) { if (!Number.isInteger(i) || !n.children[i]) break; n = n.children[i]; }
      g.goTo(n);
      g.root.scored = !!(d.scored ?? d.counted);   // counted: the name in saves from before the cube
      vars.game = g;
      vars.resumePaths = Array.isArray(d.steps) ? d.steps : null;
      vars.overShown = vars.game.isOver() ? vars.game.current : null; // don't cheer again on reload
      vars.live = false;
      return true;
    } catch {
      try { storage.removeItem(STORE); } catch { /* storage unavailable */ }
      flash('Your saved game could not be read, so a new one was started.');
      return false;
    }
  }

  function exportGame() {
    if (vars.game.unsaved) { flash('This position was set up by hand and can\'t be saved as a game.'); return; }
    const name = c => !vars.settings.human ? SIDE_NAME[c] : c === vars.settings.human ? 'Human' : `${APP_NAME} ${level().name}`;
    const r = vars.game.result(vars.game.line().at(-1));
    const date = new Date().toISOString().slice(0, 10);
    const head = [`# ${APP_NAME} game, ${date}`, `# Side 1 (${SIDE_NAME[1].toLowerCase()}): ${name(1)}`, `# Side 2 (${SIDE_NAME[2].toLowerCase()}): ${name(2)}`];
    if (r) head.push(`# Result: side ${r.winner} wins ${plural(r.points, 'point')}`);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([`${head.join('\n')}\n${vars.game.toText()}`], { type: 'text/plain' }));
    a.download = `${APP_NAME.toLowerCase()}-${date}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  function importGame(text) {
    try {
      const g = Game.fromText(text);
      cancelAI();
      stopCoach();
      clearCoachViews();
      resetCoachHeight();
      vars.game = g;
      vars.settings.human = 0;
      vars.turn = null; vars.turnNode = null; vars.resumePaths = null; vars.overShown = null; vars.live = false;
      syncOptions();
      flash('Game loaded in study mode (you play both sides). Step through it with ◀ ▶ and watch the coach.');
      afterChange();
      return true;
    } catch (e) {
      flash(`Could not load that game: ${e.message}`, 'bad');
      return false;
    }
  }

  return { storage, save, kept, readSettings, load, exportGame, importGame, get notSaved() { return notSaved; } };
}
