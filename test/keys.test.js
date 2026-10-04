// The page's keys as data (src/page/keys.js): keyAction(event, context), the
// action a key pressed on the page takes or null, and keyKept(event, context),
// whether the page keeps the key from the browser (preventDefault). The
// dispatch that runs the actions, and keyContext, which reads the context from
// the page, are DOM code: the browser tests hold them (keys 27, 28; mind 7, 8, 12).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { keyAction, keyKept, TOGGLES } from '../src/page/keys.js';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
// The Learn section's keyboard list: every <kbd> in its "Keyboard" details.
const kbdSection = html.slice(html.indexOf('<summary>Keyboard</summary>'));
const learnKeys = [...new Set([...kbdSection.slice(0, kbdSection.indexOf('</details>')).matchAll(/<kbd>([^<]*)<\/kbd>/g)].map(m => m[1]))];

// A key as the page sees it, focus on the game's controls unless the context says
// otherwise, with single-key shortcuts on.
const PAGE = { inDialog: false, target: 'other', atGame: true, shortcuts: true, aiTurn: false, repeat: false };
const ev = (key, mods = {}) => ({ key, ctrlKey: false, metaKey: false, altKey: false, ...mods });
const action = (key, ctx = {}, mods) => keyAction(ev(key, mods), { ...PAGE, ...ctx });
const kept = (key, ctx = {}, mods) => keyKept(ev(key, mods), { ...PAGE, ...ctx });

// Each key of the Learn list as e.key gives it, and what it does on the page. null: not the
// page's key (the board's, the browser's, or the take-or-pass dialog's: page.cubeUI's).
const KEY = { Space: ' ', Esc: 'Escape', '←': 'ArrowLeft', '→': 'ArrowRight', '↑': 'ArrowUp', '↓': 'ArrowDown', PgUp: 'PageUp', PgDn: 'PageDown' };
const eventKey = label => KEY[label] || (label.length === 1 ? label.toLowerCase() : label);
const PAGE_KEYS = {
  ' ': 'roll', Backspace: 'undoStep', d: 'double', u: 'takeBack', h: 'hint', o: 'threat', Escape: 'clear',
  ArrowLeft: 'prev', ArrowRight: 'next', Home: 'first', End: 'last', PageUp: 'prev', PageDown: 'next',
  r: 'repeat', s: 'speech',
  p: 'show:pips', x: 'show:shots', m: 'show:make', v: 'show:targets', l: 'show:last', b: 'show:hints', g: 'show:grades', n: 'show:numbers',
};
// The Learn list's keys that are not the page's: Tab (the browser's), the board's up and down
// arrows and Enter (view.js), and T, take, in the dialog (P, pass, there too; on the page P is pip counts).
const NOT_THE_PAGES = ['Tab', 'ArrowUp', 'ArrowDown', 'Enter', 't'];
const ACTION_KEYS = [' ', 'Backspace', 'd', 'u'];   // the keys that act on the game for the player

test('keys: every key in the Learn section\'s keyboard list maps to its action', () => {
  assert.ok(learnKeys.length >= 25, `the Learn list was found: ${learnKeys.join(' ')}`);
  for (const label of learnKeys) {
    const k = eventKey(label);
    assert.ok(k in PAGE_KEYS || NOT_THE_PAGES.includes(k), `${label} (${k}) is in this test's table`);
  }
  for (const [k, want] of Object.entries(PAGE_KEYS)) {
    assert.equal(action(k), want, `${JSON.stringify(k)} on the page`);
    assert.equal(kept(k), true, `${JSON.stringify(k)} is kept from the browser`);
    if (k.length === 1 && k !== ' ') assert.equal(action(k.toUpperCase(), {}, { shiftKey: true }), want, `${k.toUpperCase()}, with Shift`);
  }
  for (const k of NOT_THE_PAGES) {
    assert.equal(action(k), null, `${k} is not the page's`);
    assert.equal(kept(k), false, `${k} is left to the browser`);
  }
  // On the board too: the board's own keys (the arrows, Enter) never reach the page; Home and the rest do.
  assert.equal(action('Home', { target: 'board' }), 'first');
  assert.equal(action(' ', { target: 'board' }), 'roll');
  // In the take-or-pass dialog, T and P are the dialog's: nothing on the page.
  for (const k of ['t', 'p']) assert.equal(action(k, { inDialog: true }), null, `${k} in the dialog`);
});

test('keys: each show toggle\'s letter switches that toggle, and the Learn list names them all', () => {
  const learnToggles = kbdSection.slice(kbdSection.indexOf('These switch'), kbdSection.indexOf('</p>', kbdSection.indexOf('These switch')));
  const letters = [...learnToggles.matchAll(/<kbd>([^<]*)<\/kbd>/g)].map(m => m[1]);
  assert.deepEqual(letters, TOGGLES.map(t => t[3]), 'the Learn list gives the toggles\' letters in TOGGLES\' order');
  for (const [key, , , k] of TOGGLES) assert.equal(action(k.toLowerCase()), `show:${key}`, `${k}: ${key}`);
});

test('keys: nothing fires with repeat: true; held, only Space and Enter are kept from the browser', () => {
  for (const k of [...Object.keys(PAGE_KEYS), ...NOT_THE_PAGES]) {
    for (const ctx of [{}, { target: 'board' }, { target: 'button' }, { aiTurn: true }]) {
      assert.equal(action(k, { ...ctx, repeat: true }), null, `${JSON.stringify(k)} held, ${JSON.stringify(ctx)}`);
      assert.equal(kept(k, { ...ctx, repeat: true }), k === ' ' || k === 'Enter', `${JSON.stringify(k)} held, kept ${JSON.stringify(ctx)}`);
    }
  }
});

test('keys: letters typed into a select, a text field or a dialog map to null and are left alone', () => {
  for (const k of [...Object.keys(PAGE_KEYS), 'D', 'S', 'X']) {
    for (const ctx of [{ target: 'select' }, { target: 'input' }, { target: 'textarea' }, { inDialog: true }, { inDialog: true, target: 'button' }]) {
      assert.equal(action(k, ctx), null, `${JSON.stringify(k)} in ${JSON.stringify(ctx)}`);
      assert.equal(kept(k, ctx), false, `${JSON.stringify(k)} in ${JSON.stringify(ctx)}: not kept`);
      assert.equal(kept(k, { ...ctx, repeat: true }), false, `${JSON.stringify(k)} held in ${JSON.stringify(ctx)}: not kept`);
    }
  }
});

test('keys: during the AI\'s turn the action keys map to null, except Take back, a deliberate cancel', () => {
  for (const k of ACTION_KEYS) {
    for (const target of ['other', 'board']) {
      assert.equal(action(k, { aiTurn: true, target }), k === 'u' ? 'takeBack' : null, `${JSON.stringify(k)} during the AI's turn, on ${target}`);
      // Kept from the browser all the same, as before the AI's turn: Space does not scroll the page.
      assert.equal(kept(k, { aiTurn: true, target }), true, `${JSON.stringify(k)} during the AI's turn: kept`);
    }
  }
  // The other keys act as at any other time: stepping through the game, the coach's views, the toggles, speech.
  for (const [k, want] of Object.entries(PAGE_KEYS)) {
    if (!ACTION_KEYS.includes(k)) assert.equal(action(k, { aiTurn: true }), want, `${JSON.stringify(k)} during the AI's turn`);
  }
});

test('keys: Space on a focused button presses that button only; other keys on a button act', () => {
  assert.equal(action(' ', { target: 'button' }), null);
  assert.equal(kept(' ', { target: 'button' }), false, 'the button gets its Space');
  for (const [k, want] of Object.entries(PAGE_KEYS)) if (k !== ' ') assert.equal(action(k, { target: 'button' }), want, `${JSON.stringify(k)} on a button`);
});

test('keys: with Ctrl, Meta or Alt held, no key is the page\'s; other keys are not the page\'s', () => {
  for (const mod of ['ctrlKey', 'metaKey', 'altKey']) {
    for (const k of Object.keys(PAGE_KEYS)) {
      assert.equal(action(k, {}, { [mod]: true }), null, `${mod} + ${JSON.stringify(k)}`);
      assert.equal(kept(k, {}, { [mod]: true }), false);
      assert.equal(kept(k, { repeat: true }, { [mod]: true }), false);
    }
  }
  for (const k of ['a', 'Shift', 'F5', 'Delete', 'Tab', '1', 'constructor', 'toString']) {
    assert.equal(action(k), null, k);
    assert.equal(kept(k), false, k);
  }
});

test('keys: Home, End, Page Up and Page Down step through the game only from the game; elsewhere they scroll the page', () => {
  const steps = { Home: 'first', End: 'last', PageUp: 'prev', PageDown: 'next' };
  for (const [k, want] of Object.entries(steps)) {
    assert.equal(action(k, { atGame: true }), want, `${k} at the game`);
    assert.equal(action(k, { atGame: false }), null, `${k} elsewhere`);
    assert.equal(kept(k, { atGame: false }), false, `${k} elsewhere is left to the browser`);
  }
  // The arrows step from anywhere (they do not scroll the page), and so does every other key.
  assert.equal(action('ArrowLeft', { atGame: false }), 'prev');
  assert.equal(action('ArrowRight', { atGame: false }), 'next');
  assert.equal(action(' ', { atGame: false }), 'roll');
  assert.equal(action('h', { atGame: false }), 'hint');
});

test('keys: with single-key shortcuts off, letters do nothing and reach the browser; the named keys still act', () => {
  for (const k of ['s', 'r', 'd', 'u', 'h', 'o', ...TOGGLES.map(t => t[3].toLowerCase())]) {
    assert.equal(action(k, { shortcuts: false }), null, `${k} off`);
    assert.equal(action(k.toUpperCase(), { shortcuts: false }, { shiftKey: true }), null, `${k.toUpperCase()} off`);
    assert.equal(kept(k, { shortcuts: false }), false, `${k} off is left to the browser`);
  }
  for (const [k, want] of [[' ', 'roll'], ['Backspace', 'undoStep'], ['Escape', 'clear'], ['ArrowLeft', 'prev'], ['Home', 'first']]) {
    assert.equal(action(k, { shortcuts: false }), want, `${JSON.stringify(k)} still acts`);
  }
});
