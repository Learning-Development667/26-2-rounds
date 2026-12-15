/* Shows which days of the plan differ between a saved version and the working copy, day by day, as Today shows
   them. Use it before committing any change to the plan, to see that only the intended days moved.
   node plan/compare.js [git ref]   (default HEAD: compares the working copy with the last commit)
   Needs kit/serve.sh running (8262). Uses the made-up chemo and away dates. */
const { chromium } = require('playwright');
const { execSync, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const K = require('../kit/paths.js');
const D = require('../kit/dates.js');
const ref = process.argv[2] || 'HEAD';
const OLD = K.work('old/');
const add = (iso, k) => new Date(Date.parse(iso + 'T00:00:00Z') + k * 86400000).toISOString().slice(0, 10);
(async () => {
  fs.rmSync(OLD, { recursive: true, force: true }); fs.mkdirSync(OLD, { recursive: true });
  execSync('git archive ' + JSON.stringify(ref) + " -- . ':!js/config.js' ':!tests' | tar -x -C " + JSON.stringify(OLD), { cwd: K.ROOT, shell: '/bin/sh' });
  const srv = spawn('python3', ['-m', 'http.server', '8395', '--bind', '127.0.0.1', '--directory', OLD], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 1200));
  const range = (src) => { const m = /start: '([\d-]+)'[\s\S]*?race: '([\d-]+)'/.exec(src); return [m[1], m[2]]; };
  const [s1, r1] = range(fs.readFileSync(path.join(OLD, 'content/plan.js'), 'utf8'));
  const [s2, r2] = range(fs.readFileSync(path.join(K.ROOT, 'content/plan.js'), 'utf8'));
  const from = s1 < s2 ? s1 : s2, to = r1 > r2 ? r1 : r2;
  const b = await chromium.launch(); const out = {};
  try {
    for (const [name, url] of [['old', 'http://localhost:8395/index.html'], ['new', 'http://localhost:8262/index.html']]) {
      const c = await b.newContext({ serviceWorkers: 'block', reducedMotion: 'reduce' }); const p = await c.newPage();
      await p.route('https://cdn.jsdelivr.net/**', (r) => r.abort());
      await p.goto(url); out[name] = {};
      for (let d = from; d <= to; d = add(d, 1)) {
        await p.evaluate((s) => localStorage.setItem('rounds262', s), JSON.stringify({ v: 5, settings: { dumbbells: [4, 6, 8], hasChair: true }, plan: { chemo: D.CHEMO, away: D.AWAY }, ui: { pretend: d, focus: d, focusOn: d } }));
        await p.reload(); await p.waitForSelector('.hero-t');
        out[name][d] = (await p.textContent('.hero-t')).trim();
      }
      await c.close();
    }
  } finally { await b.close(); srv.kill(); }
  let n = 0;
  Object.keys(out.new).forEach((d) => { if (out.old[d] !== out.new[d]) { n++; console.log(d + ': ' + out.old[d] + ' -> ' + out.new[d]); } });
  console.log(n + ' of ' + Object.keys(out.new).length + ' days differ from ' + ref);
})().catch((e) => { console.log('CRASH', e.stack); process.exit(2); });
