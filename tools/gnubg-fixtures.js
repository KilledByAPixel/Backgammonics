// Exports GNU Backgammon's own evaluations for every position in
// test/fixtures/positions.json into test/fixtures/gnubg.json.
//   node tools/gnubg-fixtures.js <path-to-gnubg-cli.exe>
// It drives gnubg through its Python interface (gnubg-cli -t -q -p worker.py), so every
// number is gnubg's own, with no text parsing. gnubg's output for a position is appended
// to local/gnubg-export/<hash>.jsonl as it goes; running the tool again resumes there.
// The hash covers the worker script and the position list, so results from other settings
// are never reused.
//
// Settings applied (recorded in docs/progress.md):
//   money game, Jacoby off, beavers 0, automatic doubles 0, cube use on;
//   evaluation noise 0, deterministic, pruning off everywhere;
//   ply0/ply2/plays0/plays2 are cubeless; cube0/cube2 are cubeful (a cube decision is);
//   chequer play ranking uses gnubg's default move filters (MOVEFILTER_NORMAL, eval.c).
// Hint reads its settings from "analysis" when `set eval sameasanalysis on`; with it off
// gnubg 1.08.003's hint ranks at 0-ply whatever `set evaluation` says, so the analysis
// settings are what is set here.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fromPositionId, legalPlays, positionId, parsePlay } from '../src/board.js';

const cli = process.argv[2];
if (!cli) { console.error('usage: node tools/gnubg-fixtures.js <path-to-gnubg-cli>'); process.exit(2); }
const root = new URL('..', import.meta.url);
const posFile = new URL('test/fixtures/positions.json', root);
const outFile = new URL('test/fixtures/gnubg.json', root);
const workDir = new URL('local/gnubg-export/', root);

// ClassifyPosition (eval.c) names, folded into the five classes the tests use.
const CLASS = { 0: 'over', 4: 'bearoff', 5: 'bearoff', 6: 'bearoff', 7: 'bearoff', 8: 'race', 9: 'crashed', 10: 'contact' };

const MOVEFILTER_NORMAL = [   // defaultFilters in eval.c: [ply][level] = [accept, extra, threshold]
  [[0, 8, 0.16]],
  [[0, 8, 0.16], [-1]],
  [[0, 8, 0.16], [-1], [0, 2, 0.04]],
  [[0, 8, 0.16], [-1], [0, 2, 0.04], [-1]],
];

const setup = [
  'set player 0 human', 'set player 1 human',
  'set matchlength 0', 'set jacoby off', 'set beavers 0', 'set automatic doubles 0', 'set cube use on',
  'set eval sameasanalysis on',
  'set analysis chequerplay evaluation prune off', 'set analysis chequerplay evaluation cubeful off',
  'set analysis chequerplay evaluation noise 0', 'set analysis chequerplay evaluation deterministic on',
  'set analysis cubedecision evaluation prune off', 'set analysis cubedecision evaluation noise 0',
  'set analysis cubedecision evaluation deterministic on',
  ...MOVEFILTER_NORMAL.flatMap((levels, i) => levels.map((f, level) =>
    f[0] < 0 ? `set analysis movefilter ${i + 1} ${level} -1` : `set analysis movefilter ${i + 1} ${level} ${f.join(' ')}`)),
];

// The script gnubg runs. Python 3, inside gnubg-cli.
const WORKER = String.raw`
import gnubg, json, sys, os

job = json.load(open(JOB_PATH))
SETUP = job['setup']
for c in SETUP:
    gnubg.command(c)

EC = lambda plies, cubeful: {'cubeful': cubeful, 'plies': plies, 'deterministic': 1, 'prune': 0, 'noise': 0.0}

def r6(x):
    return round(float(x), 6)

def ranked(board_id, dice, plies):
    # every legal play with gnubg's own equity; one fresh game per call so hint's cache never leaks
    gnubg.command('set analysis chequerplay evaluation plies %d' % plies)
    gnubg.command('new game')
    gnubg.command('set board ' + board_id)
    flush()
    gnubg.command('set dice %d %d' % (dice[0], dice[1]))
    h = gnubg.hint(9999)['hint']
    out = []
    for m in h:
        assert m['type'] == 'eval', m
        assert not m['context']['cubeful'] and not m['context']['prune'] and m['context']['noise'] == 0.0 and m['context']['deterministic'], m
        p = m['context']['plies']
        assert p <= plies, m
        e = {'play': m['move'], 'equity': r6(m['equity'])}
        if p != plies:
            e['ply'] = p
        out.append(e)
    return out

def cube(board, plies, owner):
    ci = gnubg.cubeinfo()
    assert ci['cube'] == 1 and ci['matchto'] == 0 and ci['jacoby'] == 0 and ci['beavers'] == 0 and ci['crawford'] == 0, ci
    ci['cubeowner'] = ci['move'] if owner else -1
    flush()
    r = gnubg.cfevaluate(board, ci, EC(plies, 1))
    # (optimal, nodouble, take, drop, recommendation, text)
    assert r[3] == 1.0, r
    return {'nd': r6(r[1]), 'dt': r6(r[2]), 'dp': r6(r[3])}

def flush():
    # gnubg's evaluation cache makes 2-ply cubeful results depend on what was evaluated
    # before (cube2 differed by up to 0.004 between a warm and a cold run), so every call starts cold.
    gnubg.command('set cache 0')
    gnubg.command('set cache 1048576')

def selfcheck():
    # Shows that the EC keys really reach evaluate/cfevaluate: prune and noise must change
    # the result, repeated cold noise-0 calls must agree exactly. Stops the export if not.
    gnubg.command('new game')
    ci = gnubg.cubeinfo()
    b = gnubg.positionfromid('PK5BwDC6zwkCAg')
    ec = lambda cf, prune, noise, det: {'cubeful': cf, 'plies': 2, 'deterministic': det, 'prune': prune, 'noise': noise}
    res = {}
    for name, fn, cf in (('evaluate', gnubg.evaluate, 0), ('cfevaluate', gnubg.cfevaluate, 1)):
        def cold(*a):
            flush()
            return fn(b, ci, ec(cf, *a))[:4]
        a, a2 = cold(0, 0.0, 1), cold(0, 0.0, 1)
        p = cold(1, 0.0, 1)
        n1, n2 = cold(0, 0.3, 0), cold(0, 0.3, 0)
        assert a == a2, (name, 'cold noise-0 calls disagree', a, a2)
        assert a != p, (name, 'prune key has no effect', a, p)
        assert a != n1 and n1 != n2, (name, 'noise key has no effect', a, n1, n2)
        flush()
        w1 = fn(b, ci, ec(cf, 0, 0.0, 1))[:4]
        w2 = fn(b, ci, ec(cf, 0, 0.0, 1))[:4]   # same call again with a warm cache
        assert w1 == a, (name, 'cold call changed', w1, a)
        res[name] = {'cold_noise0_repeat_identical': True, 'prune_on_differs': True, 'noise_differs': True,
                     'warm_repeat_max_diff': max(abs(x - y) for x, y in zip(w1, w2)), 'prune_max_diff': max(abs(x - y) for x, y in zip(a, p))}
    flush()
    return res

check = selfcheck()
done = set()
if os.path.exists(job['out']):
    for line in open(job['out']):
        if line.strip():
            done.add(json.loads(line)['i'])

with open(job['out'], 'a') as f:
    if not os.path.getsize(job['out']):
        f.write(json.dumps({'header': True, 'selfcheck': check}) + '\n')
    for i, p in enumerate(job['positions']):
        if i in done:
            continue
        pid, dice = p['id'], p['dice']
        board = gnubg.positionfromid(pid)
        assert gnubg.positionid(board) == pid, (pid, gnubg.positionid(board))
        cls = gnubg.classifypos(board, 0)
        gnubg.command('new game')
        ci = gnubg.cubeinfo()
        ec0, ec2 = EC(0, 0), EC(2, 0)
        flush()
        r0 = gnubg.evaluate(board, ci, ec0)
        flush()
        r2 = gnubg.evaluate(board, ci, ec2)
        rec = {
            'i': i, 'id': pid, 'dice': dice, 'cls': cls,
            'ply0': [r6(x) for x in r0[:5]], 'ply2': [r6(x) for x in r2[:5]],
            'eq0': r6(r0[5]), 'eq2': r6(r2[5]),
            'plays0': ranked(pid, dice, 0), 'plays2': ranked(pid, dice, 2),
            'cube0': {'centre': cube(board, 0, False), 'owned': cube(board, 0, True)},
            'cube2': {'centre': cube(board, 2, False), 'owned': cube(board, 2, True)},
        }
        # a roll with no legal play: gnubg lists nothing; the equity is the position handed over
        for key, plies in (('plays0', 0), ('plays2', 2)):
            if not rec[key]:
                sw = (board[1], board[0])
                flush()
                rr = gnubg.evaluate(sw, ci, EC(plies, 0))
                rec[key] = [{'play': 'no play', 'equity': r6(-rr[5])}]
        f.write(json.dumps(rec) + '\n')
        f.flush()
        print('PROGRESS %d/%d' % (i + 1, len(job['positions'])))
        sys.stdout.flush()
    gnubg.command('show analysis')
print('WORKER DONE')
sys.stdout.flush()
`;

const posDoc = JSON.parse(fs.readFileSync(posFile, 'utf8'));
const positions = posDoc.positions;
const job = { setup, positions };
const hash = crypto.createHash('sha1').update(WORKER).update(JSON.stringify(job)).digest('hex').slice(0, 12);
fs.mkdirSync(workDir, { recursive: true });
const jobPath = new URL(`job-${hash}.json`, workDir), workerPath = new URL(`worker-${hash}.py`, workDir);
const resultPath = new URL(`out-${hash}.jsonl`, workDir), logPath = new URL(`gnubg-${hash}.log`, workDir);
const posix = u => decodeURIComponent(u.pathname).replace(/^\/([A-Za-z]:)/, '$1');
fs.writeFileSync(jobPath, JSON.stringify({ ...job, out: posix(resultPath) }));
fs.writeFileSync(workerPath, WORKER.replace('JOB_PATH', JSON.stringify(posix(jobPath))));

const readResults = () => fs.existsSync(resultPath)
  ? fs.readFileSync(resultPath, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];

async function run() {
  if (readResults().filter(r => !r.header).length < positions.length) {
    await new Promise((resolve, reject) => {
      const log = fs.openSync(logPath, 'a');
      const child = spawn(cli, ['-t', '-q', '-p', posix(workerPath)], { cwd: path.dirname(cli), stdio: ['ignore', 'pipe', log] });
      let buf = '', last = 0;
      child.stdout.on('data', d => {
        buf += d;
        let nl;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl); buf = buf.slice(nl + 1);
          fs.writeSync(log, line + '\n');
          const m = /^PROGRESS (\d+)\/(\d+)/.exec(line);
          if (m && (+m[1] - last >= 10 || m[1] === m[2])) { last = +m[1]; console.log(`${m[1]}/${m[2]} positions`); }
        }
      });
      child.on('error', reject);
      child.on('close', code => code === 0 ? resolve() : reject(new Error(`gnubg exited with ${code}; see ${posix(logPath)}`)));
    });
  }
  const results = readResults();
  const header = results.find(r => r.header);
  const byIndex = new Map(results.filter(r => !r.header).map(r => [r.i, r]));
  if (!header || byIndex.size !== positions.length) throw new Error(`export incomplete: ${byIndex.size}/${positions.length}; see ${posix(logPath)}`);

  const banner = /^(GNU Backgammon \d[^\r\n]*)/m.exec(fs.readFileSync(logPath, 'utf8'));
  if (!banner) throw new Error(`no gnubg version banner in ${posix(logPath)}`);
  const out = { gnubg: banner[1], settings: { setup, hint: 'analysis settings (eval sameasanalysis on)', ply: 'gnubg numbering, 0-ply = the net alone', cubes: 'cube 1, no Jacoby, no beavers; centre and owned by the side to move', precision: 'rounded to 6 decimals', selfcheck: header.selfcheck }, positions: [] };
  positions.forEach((p, i) => {
    const r = byIndex.get(i);
    if (r.id !== p.id || r.dice[0] !== p.dice[0] || r.dice[1] !== p.dice[1]) throw new Error(`position ${i} does not match the job`);
    const cls = CLASS[r.cls];
    if (!cls || cls === 'over') throw new Error(`position ${p.id}: gnubg class ${r.cls} not usable`);
    // Sanity: the ID reads back, and gnubg's play list is the same size as ours.
    if (positionId(fromPositionId(p.id)) !== p.id) throw new Error(`id ${p.id} does not read back`);
    const ours = legalPlays(fromPositionId(p.id), p.dice);
    for (const key of ['plays0', 'plays2']) {
      if (ours.length !== r[key].length) throw new Error(`${p.id} ${p.dice}: ${ours.length} legal plays here, gnubg lists ${r[key].length} in ${key}`);
      for (const g of r[key]) {
        if (g.play !== 'no play' && !parsePlay(g.play, fromPositionId(p.id), p.dice)) throw new Error(`${p.id} ${p.dice}: cannot read gnubg's play "${g.play}"`);
        if (!Number.isFinite(g.equity)) throw new Error(`${p.id}: bad equity in ${key}`);
      }
    }
    out.positions.push({ id: r.id, class: cls, dice: r.dice, ply0: r.ply0, ply2: r.ply2, plays0: r.plays0, plays2: r.plays2, cube0: r.cube0, cube2: r.cube2 });
  });
  fs.writeFileSync(outFile, JSON.stringify(out, null, 1) + '\n');
  console.log(`wrote ${out.positions.length} positions to test/fixtures/gnubg.json (${banner[1]})`);
}

run().catch(e => { console.error(e.message); process.exit(1); });
