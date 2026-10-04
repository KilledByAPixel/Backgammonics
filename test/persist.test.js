// Saving and loading (src/page/persist.js), with real games and a storage of
// the test's own: the saved settings checked one by one, the path from the
// root to the node the game stands at (and back, stopping at the deepest node
// that exists), what a save holds, saves that can't be read, the "not being
// saved" line, and Load game.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makePersist, pathOf, STORE } from '../src/page/persist.js';
import { Game } from '../src/game.js';
import { legalPlays } from '../src/board.js';
import { LEVELS } from '../src/levels.js';
import { safeStorage, SETTINGS_VERSION } from '../src/session.js';

// The page's defaults and coach depths, as app.js has them (the module is given them).
const DEFAULTS = {
  v: SETTINGS_VERSION, human: 1, level: 2, cube: true, autoRoll: false, ladder: true,
  coachDepth: 'normal', coachFor: 'auto', gradeAI: false, findYourself: false, speak: false, sound: true, shortcuts: true,
  show: { pips: true, shots: false, make: false, targets: true, last: true, hints: false, grades: true, numbers: true },
};
const COACH_DEPTHS = { quick: { plies: 0 }, normal: { plies: 2 }, deep: { plies: 2, wide: true } };
const SIDE_NAME = { 1: 'Light', 2: 'Dark' };
const NOT_SAVED = 'Your game is not being saved in this browser. Use Save game to keep it.';
const UNREADABLE = 'Your saved game could not be read, so a new one was started.';

// A browser storage that works until told to refuse writes.
function browserStorage() {
  const kept = new Map();
  const b = {
    refuse: false, kept,
    getItem: k => kept.has(k) ? kept.get(k) : null,
    setItem: (k, v) => { if (b.refuse) throw new Error('QuotaExceededError'); kept.set(k, String(v)); },
    removeItem: k => { kept.delete(k); },
  };
  return b;
}

// The module with fakes for the page: what it said, what it called, the note's element.
function setup({ vars: over = {}, storage } = {}) {
  const browser = browserStorage();
  storage ??= safeStorage(() => browser);
  const said = [], calls = [];
  const note = { hidden: true, textContent: '' };
  const vars = { game: null, settings: structuredClone(DEFAULTS), turn: null, turnNode: null, resumePaths: 'unset', overShown: 'unset', live: true, ...over };
  const call = name => () => { calls.push(name); };
  const persist = makePersist({
    vars, DEFAULTS, COACH_DEPTHS, SIDE_NAME,
    level: () => LEVELS[vars.settings.level],
    plural: (n, w) => `${n} ${n === 1 ? w : w + 's'}`,
    flash: (text, kind = '') => { said.push({ text, kind }); },
    saveNote: () => note,
    cancelAI: call('cancelAI'), stopCoach: call('stopCoach'), clearCoachViews: call('clearCoachViews'),
    resetCoachHeight: call('resetCoachHeight'), syncOptions: call('syncOptions'), afterChange: call('afterChange'),
    storage,
  });
  return { persist, vars, said, calls, note, browser, storage };
}

const playFirst = g => g.play(legalPlays(g.current.pos, g.current.dice)[0].steps);
const playSecond = g => g.play(legalPlays(g.current.pos, g.current.dice)[1].steps);

// A game of a few turns with a variation: root → 6-5 → (play A | play B) → …
// The main line ends at depth 6; the variation (play B) is the roll's second child.
function sampleGame() {
  const g = new Game({ cube: false });
  g.roll([6, 5]);
  playFirst(g);
  const main = g.current;
  g.undo();
  playSecond(g);
  const variation = g.current;
  g.goTo(main);
  g.roll([3, 1]); playFirst(g);
  g.roll([4, 2]); playFirst(g);
  return { g, variation };
}
// The node reached by a path from a root, or null where it leads nowhere.
const nodeAt = (root, path) => path.reduce((n, i) => n && n.children[i], root);
const saveOf = (g, extra = {}) => JSON.stringify({ settings: DEFAULTS, text: g.toText(), path: pathOf(g.current), steps: [], scored: false, ...extra });

// ------------------------------------------------------------------ readSettings

test('persist: readSettings, nothing or not an object reads as the defaults, a fresh copy', () => {
  const { persist } = setup();
  for (const d of [undefined, null, 42, 'settings', true]) {
    const s = persist.readSettings(d);
    assert.deepEqual(s, DEFAULTS, String(d));
    assert.notEqual(s, DEFAULTS);
    assert.notEqual(s.show, DEFAULTS.show, 'show is copied too');
  }
});

test('persist: readSettings keeps every value that is right', () => {
  const { persist } = setup();
  const d = {
    v: SETTINGS_VERSION, human: 0, level: 6, cube: false, autoRoll: true, ladder: false,
    coachDepth: 'deep', coachFor: 'strong', gradeAI: true, findYourself: true, speak: true, sound: false, shortcuts: false,
    show: { pips: false, shots: true, make: true, targets: false, last: false, hints: true, grades: false, numbers: false },
  };
  assert.deepEqual(persist.readSettings(d), d);
  for (const human of [0, 1, 2]) assert.equal(persist.readSettings({ v: 2, human }).human, human);
  for (const coachFor of ['auto', 'beginner', 'club', 'strong']) assert.equal(persist.readSettings({ v: 2, coachFor }).coachFor, coachFor);
  for (const coachDepth of ['quick', 'normal', 'deep']) assert.equal(persist.readSettings({ v: 2, coachDepth }).coachDepth, coachDepth);
});

test('persist: readSettings, anything odd falls back to its default; a level out of range is brought in', () => {
  const { persist } = setup();
  const s = persist.readSettings({
    v: 2, human: 3, level: '5', cube: 'no', autoRoll: 1, ladder: null, coachDepth: 'toString', coachFor: 'nobody',
    gradeAI: 'true', findYourself: 0, speak: {}, sound: [], shortcuts: 'off', extra: 'kept?',
    show: { pips: 'off', shots: true, unknown: true },
  });
  assert.deepEqual(s, { ...DEFAULTS, show: { ...DEFAULTS.show, shots: true } });
  assert.equal(persist.readSettings({ v: 2, level: 1.5 }).level, DEFAULTS.level, 'not a whole number');
  assert.equal(persist.readSettings({ v: 2, level: -3 }).level, 0);
  assert.equal(persist.readSettings({ v: 2, level: 99 }).level, LEVELS.length - 1);
  assert.deepEqual(persist.readSettings({ v: 2, show: 'all' }).show, DEFAULTS.show, 'show that is not an object');
});

test('persist: readSettings, a save from before feel pass 1 is read with "Roll for me" off, once (migrateSettings)', () => {
  const { persist } = setup();
  const old = { human: 2, level: 4, autoRoll: true };
  const s = persist.readSettings(old);
  assert.deepEqual({ v: s.v, human: s.human, level: s.level, autoRoll: s.autoRoll }, { v: SETTINGS_VERSION, human: 2, level: 4, autoRoll: false });
  assert.deepEqual(old, { human: 2, level: 4, autoRoll: true }, 'the object read is not changed');
  assert.equal(persist.readSettings({ v: 1, autoRoll: true }).autoRoll, false, 'an older version too');
  assert.equal(persist.readSettings({ v: SETTINGS_VERSION, autoRoll: true }).autoRoll, true, 'a tick made since is kept');
});

// ------------------------------------------------------------------ the path, both ways

test('persist: pathOf is the child indexes from the root, a variation included', () => {
  const { g, variation } = sampleGame();
  assert.deepEqual(pathOf(g.root), []);
  assert.deepEqual(pathOf(g.root.children[0]), [0]);
  assert.deepEqual(pathOf(variation), [0, 1]);
  assert.deepEqual(pathOf(g.current), [0, 0, 0, 0, 0, 0]);
  for (const n of [variation, g.current, g.current.parent.parent]) assert.equal(nodeAt(g.root, pathOf(n)), n);
});

test('persist: load walks the saved path in the game read back, to the node it was saved at', () => {
  const { g, variation } = sampleGame();
  for (const [what, node] of [['the end of the main line', g.current], ['the variation', variation], ['the start', g.root]]) {
    const { persist, vars, said, storage } = setup();
    storage.setItem(STORE, saveOf(g, { path: pathOf(node) }));
    assert.equal(persist.load(), true, what);
    assert.notEqual(vars.game, g, `${what}: a game read from the text`);
    assert.equal(vars.game.toText(), g.toText(), `${what}: the same game`);
    assert.deepEqual(pathOf(vars.game.current), pathOf(node), what);
    assert.equal(vars.game.current.pos.key(), node.pos.key(), `${what}: the same position`);
    assert.deepEqual(said, [], `${what}: nothing said`);
  }
});

test('persist: load stops the path at the deepest node that exists, and at the first step that is not a whole number', () => {
  const { g } = sampleGame();
  const cases = [
    // [path saved, the path reached] (scenario 21 of the browser suite: [99, 0, "at"] and [0, 0, 99])
    [[99, 0, 'at'], []],
    [[0, 0, 99], [0, 0]],
    [[0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0]],
    [[0, '1'], [0]],
    [[0, 1.5, 0], [0]],
    [[0, null], [0]],
    [[-1], []],
    [[0, 0, 0, 0, 0, 0].join(','), []],   // not an array: the start
    [undefined, []],
  ];
  for (const [path, reached] of cases) {
    const { persist, vars, said, storage } = setup();
    storage.setItem(STORE, saveOf(g, { path }));
    assert.equal(persist.load(), true, JSON.stringify(path));
    assert.equal(vars.game.toText(), g.toText(), `${JSON.stringify(path)}: the saved game`);
    assert.deepEqual(pathOf(vars.game.current), reached, JSON.stringify(path));
    assert.deepEqual(said, [], `${JSON.stringify(path)}: a stale path is not a broken save`);
  }
});

test('persist: load follows the saved line on (goTo): redo after a variation goes down the variation', () => {
  const { g, variation } = sampleGame();
  const { persist, vars, storage } = setup();
  storage.setItem(STORE, saveOf(g, { path: pathOf(variation) }));
  persist.load();
  assert.equal(vars.game.root.children[0].lastChild, vars.game.current);
});

test('persist: load hands the page the settings, the unfinished turn, the score flag, and stops play on', () => {
  const { g } = sampleGame();
  const steps = [[{ from: 23, to: 17, die: 6 }]];
  const { persist, vars, storage } = setup();
  storage.setItem(STORE, saveOf(g, { settings: { v: 2, human: 0, level: 5 }, steps, scored: true }));
  assert.equal(persist.load(), true);
  assert.deepEqual({ human: vars.settings.human, level: vars.settings.level, cube: vars.settings.cube }, { human: 0, level: 5, cube: true });
  assert.deepEqual(vars.resumePaths, steps);
  assert.equal(vars.game.root.scored, true);
  assert.equal(vars.live, false, 'a loaded game is not being played on until the player acts');
  assert.equal(vars.overShown, null, 'a game not over');
  assert.equal(vars.turn, null, 'the turn is left alone');

  const other = setup();
  other.storage.setItem(STORE, saveOf(g, { steps: 'not a list', scored: undefined, counted: true }));
  other.persist.load();
  assert.equal(other.vars.resumePaths, null, 'steps that are not a list');
  assert.equal(other.vars.game.root.scored, true, '"counted", the name before the cube');
  const neither = setup();
  neither.storage.setItem(STORE, saveOf(g, { scored: undefined }));
  neither.persist.load();
  assert.equal(neither.vars.game.root.scored, false);
});

test('persist: load of a finished game marks it shown, so the result is not cheered again', () => {
  const g = new Game({ cube: false });
  g.roll([6, 5]); playFirst(g); g.resign(1);
  const { persist, vars, storage } = setup();
  storage.setItem(STORE, saveOf(g));
  persist.load();
  assert.equal(vars.game.isOver(), true);
  assert.equal(vars.overShown, vars.game.current);
});

test('persist: load with nothing saved is false, and changes nothing', () => {
  const { persist, vars, said } = setup();
  assert.equal(persist.load(), false);
  assert.deepEqual({ game: vars.game, settings: vars.settings, resumePaths: vars.resumePaths, live: vars.live },
    { game: null, settings: DEFAULTS, resumePaths: 'unset', live: true });
  assert.deepEqual(said, []);
});

test('persist: a save that can\'t be read is thrown away and said so; its settings are kept when they can be', () => {
  const { g } = sampleGame();
  const text = g.toText();
  for (const [what, raw] of [
    ['not JSON', 'not json'],
    ['JSON null', 'null'],
    ['JSON that is not a save', '{"text":42}'],
    ['a save whose game is cut in half', saveOf(g, { text: text.slice(0, Math.floor(text.length / 2)) })],
    ['a save whose game is not a game', saveOf(g, { text: 'chess 1' })],
  ]) {
    const { persist, vars, said, storage } = setup();
    storage.setItem(STORE, raw);
    assert.equal(persist.load(), false, what);
    assert.deepEqual(said, [{ text: UNREADABLE, kind: '' }], what);
    assert.equal(storage.getItem(STORE), null, `${what}: removed`);
    assert.equal(vars.game, null, `${what}: no game`);
    assert.equal(vars.resumePaths, 'unset', what);
  }
  const { persist, vars, storage } = setup();
  storage.setItem(STORE, JSON.stringify({ settings: { v: 2, level: 7, human: 2 }, text: 42 }));
  assert.equal(persist.load(), false);
  assert.deepEqual({ level: vars.settings.level, human: vars.settings.human }, { level: 7, human: 2 }, 'the settings beside a broken game');
});

test('persist: a storage that throws when read is no save at all, and nothing is said', () => {
  const storage = { durable: true, getItem: () => { throw new Error('blocked'); }, setItem() {}, removeItem() {} };
  const { persist, said } = setup({ storage });
  assert.equal(persist.load(), false);
  assert.deepEqual(said, []);
});

// ------------------------------------------------------------------ save

test('persist: save writes the settings, the game, the path, the turn on the board and the score flag, in that order', () => {
  const { g } = sampleGame();
  g.roll([5, 2]);
  const turn = { paths: [[{ from: 12, to: 7, die: 5 }]], forced: false };
  const settings = { ...structuredClone(DEFAULTS), level: 4 };
  const { persist, storage, said, note } = setup({ vars: { game: g, settings, turn, turnNode: g.current } });
  persist.save();
  assert.equal(storage.getItem(STORE),
    JSON.stringify({ settings, text: g.toText(), path: [0, 0, 0, 0, 0, 0, 0], steps: turn.paths, scored: false }));
  assert.deepEqual(said, [], 'nothing to say');
  assert.equal(note.hidden, true);
  assert.equal(persist.notSaved, false);
});

test('persist: save keeps the turn\'s steps only for the turn on the node the game stands at, and not a forced one', () => {
  const { g } = sampleGame();
  const paths = [[{ from: 12, to: 7, die: 5 }]];
  for (const [what, turn, turnNode] of [
    ['no turn', null, 'current'],
    ['a turn on another node', { paths, forced: false }, 'parent'],
    ['a forced turn', { paths, forced: true }, 'current'],
  ]) {
    const { persist, storage } = setup({ vars: { game: g, turn, turnNode: turnNode === 'current' ? g.current : g.current.parent } });
    persist.save();
    assert.deepEqual(JSON.parse(storage.getItem(STORE)).steps, [], what);
  }
  g.root.scored = true;
  const { persist, storage } = setup({ vars: { game: g } });
  persist.save();
  assert.equal(JSON.parse(storage.getItem(STORE)).scored, true, 'a game counted in the score');
});

test('persist: a position set up by hand is not saved', () => {
  const { g } = sampleGame();
  g.unsaved = true;
  const { persist, storage, said } = setup({ vars: { game: g } });
  persist.save();
  assert.equal(storage.getItem(STORE), null);
  assert.deepEqual(said, []);
});

test('persist: a game that can\'t be written down is a warning in the console, and nothing is written', t => {
  const warn = t.mock.method(console, 'warn', () => {});
  const { g } = sampleGame();
  g.toText = () => { throw new Error('broken record'); };
  const { persist, storage, said } = setup({ vars: { game: g } });
  persist.save();
  assert.equal(storage.getItem(STORE), null);
  assert.equal(warn.mock.callCount(), 1);
  assert.equal(warn.mock.calls[0].arguments[0], 'The game could not be saved');
  assert.deepEqual(said, []);
});

test('persist: what save writes, load reads back: the same game, node, settings and turn', () => {
  const { g, variation } = sampleGame();
  g.goTo(variation);
  g.roll([4, 1]);
  const turn = { paths: [[{ from: 23, to: 19, die: 4 }]], forced: false };
  const settings = { ...structuredClone(DEFAULTS), human: 2, level: 3, coachFor: 'club', show: { ...DEFAULTS.show, shots: true } };
  const a = setup({ vars: { game: g, settings, turn, turnNode: g.current } });
  a.persist.save();
  const b = setup({ storage: a.storage });
  assert.equal(b.persist.load(), true);
  assert.equal(b.vars.game.toText(), g.toText());
  assert.deepEqual(pathOf(b.vars.game.current), pathOf(g.current));
  assert.deepEqual(b.vars.settings, settings);
  assert.deepEqual(b.vars.resumePaths, turn.paths);
});

// ------------------------------------------------------------------ the "not being saved" line

test('persist: a write refused shows the line and says it once; a write that works takes the line away', () => {
  const { g } = sampleGame();
  const { persist, browser, said, note } = setup({ vars: { game: g } });
  persist.save();
  assert.equal(persist.notSaved, false);
  browser.refuse = true;
  persist.save();
  assert.equal(persist.notSaved, true);
  assert.deepEqual({ hidden: note.hidden, text: note.textContent }, { hidden: false, text: NOT_SAVED });
  assert.deepEqual(said, [{ text: NOT_SAVED, kind: '' }]);
  persist.save();
  persist.kept(false);
  assert.equal(said.length, 1, 'not again with every move');
  browser.refuse = false;
  persist.save();
  assert.equal(persist.notSaved, false);
  assert.deepEqual({ hidden: note.hidden, text: note.textContent }, { hidden: true, text: '' });
  assert.equal(said.length, 1, 'nothing said when it is back');
  browser.refuse = true;
  persist.save();
  assert.equal(said.length, 2, 'said again when it starts again');
});

test('persist: a storage that keeps nothing (the stand-in in memory) is not saving from the start, whatever it accepts', () => {
  const storage = safeStorage(() => { throw new Error('SecurityError'); });
  const { persist, said, note } = setup({ storage });
  assert.equal(persist.storage, storage);
  persist.kept(true);
  assert.equal(persist.notSaved, true);
  assert.equal(note.hidden, false);
  assert.deepEqual(said, [{ text: NOT_SAVED, kind: '' }]);
});

test('persist: kept(true) on a storage that works says nothing and leaves the line hidden', () => {
  const { persist, said, note } = setup();
  persist.kept(true);
  assert.equal(persist.notSaved, false);
  assert.equal(note.hidden, true);
  assert.deepEqual(said, []);
});

// ------------------------------------------------------------------ Load game and Save game

test('persist: importGame puts the game read on the page in study mode, at its end, and stops what was going on', () => {
  const { g } = sampleGame();
  const { persist, vars, said, calls } = setup({ vars: { game: new Game(), turn: {}, turnNode: {}, resumePaths: [], overShown: {}, live: true } });
  assert.equal(persist.importGame(g.toText()), true);
  assert.equal(vars.game.toText(), g.toText());
  assert.equal(vars.settings.human, 0, 'study mode');
  assert.deepEqual({ turn: vars.turn, turnNode: vars.turnNode, resumePaths: vars.resumePaths, overShown: vars.overShown, live: vars.live },
    { turn: null, turnNode: null, resumePaths: null, overShown: null, live: false });
  assert.deepEqual(calls, ['cancelAI', 'stopCoach', 'clearCoachViews', 'resetCoachHeight', 'syncOptions', 'afterChange']);
  assert.equal(said.length, 1);
  assert.match(said[0].text, /^Game loaded in study mode/);
});

test('persist: importGame of text that is not a game says why and changes nothing', () => {
  const was = new Game();
  const { persist, vars, said, calls } = setup({ vars: { game: was } });
  assert.equal(persist.importGame('chess 1\ne4'), false);
  assert.equal(vars.game, was);
  assert.equal(vars.settings.human, DEFAULTS.human);
  assert.deepEqual(calls, []);
  assert.equal(said.length, 1);
  assert.match(said[0].text, /^Could not load that game: it isn't a game record/);
  assert.equal(said[0].kind, 'bad');
});

test('persist: exportGame of a position set up by hand says it can\'t be saved', () => {
  const g = new Game();
  g.unsaved = true;
  const { persist, said } = setup({ vars: { game: g } });
  persist.exportGame();
  assert.deepEqual(said, [{ text: 'This position was set up by hand and can\'t be saved as a game.', kind: '' }]);
});
