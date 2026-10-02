// The page text (index.html): nothing left over from the sibling apps, the
// Learn section is all there, every id the code looks up exists, and the
// credits name GNU Backgammon.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { APP_NAME } from '../src/name.js';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const app = fs.readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
const learn = html.slice(html.indexOf('class="card learn'), html.indexOf('<footer'));
const text = s => s.replace(/<[^>]*>/g, ' ');

test('page: nothing is left over from the other apps', () => {
  for (const word of ['Reversi', 'Reversiology', 'disc', 'Edax', 'Egaroucid']) {
    assert.ok(!html.includes(word), `index.html mentions ${word}`);
  }
  assert.ok(!/AI coach/i.test(html), 'no "AI coach"');
});

test('page: the title names the app', () => {
  const title = /<title>([^<]*)<\/title>/.exec(html)[1];
  assert.ok(title.includes(APP_NAME), title);
});

test('page: the share tags are there, with no image and no address', () => {
  for (const p of ['og:title', 'og:description', 'twitter:title', 'twitter:description']) {
    assert.ok(new RegExp(`(property|name)="${p}" content="[^"]{20,}"`).test(html), p);
  }
  assert.ok(html.includes('Learn backgammon with a coach that explains every move'));
  assert.ok(!/og:image|twitter:image|rel="canonical"|og:url/.test(html), 'nothing published yet');
});

test('page: the Learn section has its eight parts, each with some text', () => {
  const parts = learn.match(/<details[\s\S]*?<\/details>/g) || [];
  assert.equal(parts.length, 8);
  assert.equal((learn.match(/<details open>/g) || []).length, 1, 'only the first is open');
  const names = parts.map(d => /<summary>([^<]*)<\/summary>/.exec(d)[1]);
  assert.deepEqual(names, [
    'The rules in one minute', 'Hitting and coming in from the bar', 'Making points and walls',
    'The race and the pip count', 'Bearing off', 'Gammons and backgammons', 'The doubling cube', 'Keyboard',
  ]);
  for (const d of parts) assert.ok(text(d).split(/\s+/).length > 40, 'a part is nearly empty');
});

test('page: the Learn section keeps the facts right', () => {
  const t = text(learn);
  for (const fact of ['15 checkers', 'two or more', 'bar', 'gammon', 'backgammon', 'double', 'triple', 'one game in four', 'rule of thumb']) {
    assert.ok(t.includes(fact), `the Learn text should say "${fact}"`);
  }
  assert.ok(!t.includes('!'), 'no exclamation marks');
});

test('page: every id the code looks up is in the page', () => {
  const ids = new Set();
  // A whole literal id only: $('#p' + c) builds its id and is not one.
  for (const m of app.matchAll(/(?:\$|querySelector)\(\s*['"`]#([\w-]+)['"`]\s*[,)]|getElementById\(\s*['"`]([\w-]+)['"`]\s*\)/g)) ids.add(m[1] || m[2]);
  assert.ok(ids.size > 30, 'the pattern should find the ids');
  const have = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]));
  const missing = [...ids].filter(id => !have.has(id));
  assert.deepEqual(missing, []);
});

test('page: no id is used twice', () => {
  const all = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(all.filter((id, i) => all.indexOf(id) !== i), []);
});

test('page: every button has text or a label', () => {
  for (const m of html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)) {
    assert.ok(/aria-label="[^"]+"/.test(m[1]) || text(m[2]).trim(), `a button has no name: ${m[0].slice(0, 60)}`);
  }
});

test('page: the footer credits GNU Backgammon and links the licence', () => {
  const footer = html.slice(html.indexOf('<footer'), html.indexOf('</footer>'));
  assert.ok(footer.includes('GNU Backgammon'));
  assert.ok(footer.includes('href="https://www.gnu.org/software/gnubg/"'));
  assert.ok(/href="https:\/\/www\.gnu\.org\/licenses\/gpl-3\.0/.test(footer), 'GPL link');
  assert.ok(footer.includes('Frank Force'));
});
