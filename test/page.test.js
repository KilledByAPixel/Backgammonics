// The page text (index.html): nothing left over from the sibling apps, the
// Learn section is all there, every id the code looks up exists, and the
// credits name GNU Backgammon.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { APP_NAME } from '../src/name.js';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const app = fs.readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
// The page controller's modules (src/page/*.js, split out of app.js): their ids are checked with app.js's.
const pageDir = new URL('../src/page/', import.meta.url);
const pageModules = fs.readdirSync(pageDir).filter(f => f.endsWith('.js')).sort()
  .map(f => ({ file: `src/page/${f}`, code: fs.readFileSync(new URL(f, pageDir), 'utf8') }));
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
  // The logo is the page's one heading of the first rank, for screen readers.
  const h1 = html.match(/<h1[^>]*>[\s\S]*?<\/h1>/g) || [];
  assert.equal(h1.length, 1, 'one h1');
  assert.ok(text(h1[0]).includes(APP_NAME), h1[0]);
});

test('page: the share tags are there, with the published address and the share image', () => {
  for (const p of ['og:title', 'og:description', 'og:image:alt', 'twitter:title', 'twitter:description', 'twitter:image:alt']) {
    assert.ok(new RegExp(`(property|name)="${p}" content="[^"]{20,}"`).test(html), p);
  }
  assert.ok(html.includes('Learn backgammon with a coach that explains every move'));
  const ADDRESS = 'https://killedbyapixel.github.io/Backgammonics/';
  assert.ok(html.includes(`<link rel="canonical" href="${ADDRESS}">`), 'canonical');
  assert.ok(html.includes(`<meta property="og:url" content="${ADDRESS}">`), 'og:url');
  for (const p of ['property="og:image"', 'name="twitter:image"']) assert.ok(html.includes(`<meta ${p} content="${ADDRESS}social.png">`), p);
  // The size the tags give is the image's own.
  const png = fs.readFileSync(new URL('../social.png', import.meta.url));
  assert.ok(html.includes(`og:image:width" content="${png.readUInt32BE(16)}"`) && html.includes(`og:image:height" content="${png.readUInt32BE(20)}"`), 'og:image size');
});

test('page: the Learn section has its nine parts, each with some text', () => {
  const parts = learn.match(/<details[\s\S]*?<\/details>/g) || [];
  assert.equal(parts.length, 9);
  assert.equal((learn.match(/<details open>/g) || []).length, 1, 'only the first is open');
  const names = parts.map(d => /<summary>([^<]*)<\/summary>/.exec(d)[1]);
  assert.deepEqual(names, [
    'The rules in one minute', 'Hitting and coming in from the bar', 'Making points and walls',
    'The race and the pip count', 'Bearing off', 'Gammons and backgammons', 'The doubling cube', 'Reading notation', 'Keyboard',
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

// The literal ids a file looks up. A whole literal id only: $('#p' + c) builds its id and is not one.
const idsIn = code => [...code.matchAll(/(?:\$|querySelector)\(\s*['"`]#([\w-]+)['"`]\s*[,)]|getElementById\(\s*['"`]([\w-]+)['"`]\s*\)/g)].map(m => m[1] || m[2]);

test('page: every id the code looks up is in the page (app.js and src/page/*.js)', () => {
  assert.ok(pageModules.some(m => m.file === 'src/page/timers.js'), 'src/page/ is read');
  const ids = new Map();   // id -> the file that looks it up first
  for (const { file, code } of [{ file: 'src/app.js', code: app }, ...pageModules]) for (const id of idsIn(code)) if (!ids.has(id)) ids.set(id, file);
  assert.ok(ids.size > 30, 'the pattern should find the ids');
  const have = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]));
  const missing = [...ids].filter(([id]) => !have.has(id)).map(([id, file]) => `#${id} (${file})`);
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
  // The notices for what came from GNU Backgammon: a file beside the page, in the repository and in the build.
  assert.ok(footer.includes('href="THIRD_PARTY_NOTICES.txt"'), 'notices link');
  assert.ok(fs.existsSync(new URL('../THIRD_PARTY_NOTICES.txt', import.meta.url)));
});

test('page: the browser\'s storage is reached in one place, through the safe accessor', () => {
  // Reading `localStorage` throws where site data is blocked: a bare use outside a try stops the page.
  const uncommented = code => code.split('\n').filter(l => !l.trim().startsWith('//')).join('\n');
  const files = [{ file: 'src/app.js', code: app }, ...pageModules].map(({ file, code }) => ({ file, code: uncommented(code) }));
  const uses = files.flatMap(({ file, code }) => (code.match(/\blocalStorage\b/g) || []).map(() => file));
  assert.deepEqual(uses, ['src/page/persist.js'], 'localStorage is named once, in src/page/persist.js');
  const persist = files.find(f => f.file === 'src/page/persist.js').code;
  assert.ok(persist.includes('storage = safeStorage(() => localStorage),'), 'as the storage makePersist uses unless given one');
  for (const { file, code } of files) assert.ok(!/\bsessionStorage\b/.test(code), file);
});

test('page: the take-or-pass window gives the rule of thumb, as part of what it says', () => {
  const dlg = /<dialog id="doubleDlg"[\s\S]*?<\/dialog>/.exec(html)[0];
  assert.ok(text(dlg).includes('As a rule of thumb, take if you still win about one game in four.'));
  const rule = /<p id="([\w-]+)"[^>]*>As a rule of thumb/.exec(dlg);
  assert.ok(rule, 'the rule has an id');
  assert.ok(new RegExp(`aria-describedby="[^"]*\\b${rule[1]}\\b[^"]*"`).test(dlg), 'and the window is described by it');
  assert.ok(dlg.indexOf('id="doubleText"') < dlg.indexOf('As a rule of thumb'), 'under the stake line');
});

test('page: the Learn text says what the page does about the cube in the middle, the race and the keys', () => {
  const t = text(learn).replace(/\s+/g, ' ');
  assert.ok(t.includes('In the middle the cube reads 1: the game is worth 1 until someone doubles.'));
  assert.ok(!t.includes('shows 64'), 'the cube in the middle no longer shows 64');
  assert.ok(!t.includes('changes who is ahead'), 'the coach mentions the race beside another reason; it does not announce a change of lead');
  assert.ok(/coach mentions the race/.test(t));
  // The arrows are the board's own while it has the focus; the other four step through the game from the game, and scroll the page elsewhere.
  assert.ok(t.includes('step through the game when the board does not have the focus'));
  assert.ok(/Home\s+End\s+PgUp\s+and\s+PgDn\s+do too, on the board, its buttons or the graph \(elsewhere they scroll the page\)/.test(t), t.slice(t.indexOf('step through the game') - 80, t.indexOf('step through the game') + 160));
});

test('page: the cube on the board is given its label by the page', () => {
  assert.ok(app.includes('cubeLabel('), 'app.js labels the cube (access.js cubeLabel)');
});

test('page: a game that is not being saved says so, in one line by Save game', () => {
  const at = html.indexOf('id="saveNote"');
  assert.ok(at > html.indexOf('id="btnImport"') && at < html.indexOf('</section>', html.indexOf('id="btnExport"')), 'the line is with the Save game and Load game buttons');
  assert.ok(/<small[^>]*id="saveNote"[^>]*\shidden>/.test(html), 'hidden until there is something to say');
  const code = [app, ...pageModules.map(m => m.code)].join('\n');
  const said = code.split('Your game is not being saved in this browser. Use Save game to keep it.').length - 1;
  assert.equal(said, 1, 'the sentence, once in the code (app.js and src/page/*.js)');
  assert.ok(!code.includes('catch { /* storage full */ }'), 'a failed write is not swallowed');
  assert.ok(/get storage\(\) \{ return storage; \}/.test(app), 'gammon.storage, for a test to make a write fail');
});
