/* Runs every suite in order and prints one line each. Start the kit first: sh kit/serve.sh
   node run-all.js           everything (about 25 minutes)
   node run-all.js --quick   skips the two slowest (the full accessibility grid and correctness e2)
   node run-all.js sync      only the suites whose name contains "sync"
   Each suite's full output is saved in tests/.work/logs. */
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const K = require('./kit/paths.js');
const OWNER = 'tNfOFI7l7ERnOxdK9Cs3KFWMOCOf';
/* [file, extra arguments, 'slow', what the output must contain, what it must not]. Most suites print PASS or ok
   lines and FAIL on a failure; the rest print what they saw, so those carry their own check here. */
const SUITES = [
  ['device/fx'], ['device/fx3'], ['device/layout'], ['device/s2a'], ['device/s2b'], ['device/s2c'], ['device/s2d'], ['device/s2e'],
  ['device/t1', [], '', /^ERRORS \[/m, /TypeError|ReferenceError|SyntaxError/],
  ['device/t2', [], '', /^ERRORS \[\]$/m],
  ['device/t4', [], '', /after clear keys/, /errors [1-9]|xss true/],
  ['stage4/decisions'], ['stage4/stage4'], ['stage4/testday', [], '', /^2026-12-18: Start Line test/m], ['stage4/supporter-fallback'],
  ['sync/j2a'], ['sync/j2b'], ['sync/j2c'], ['sync/j2d'],
  ['rules/size-test'], ['rules/rules-test'],
  ['correctness/unit', [], '', /^0 differ of \d+/m], ['correctness/e1'], ['correctness/e2', [], 'slow'], ['correctness/e3'], ['correctness/e4'], ['correctness/e5'], ['correctness/j2a-cor2'], ['bridge/bridge-test'],
  ['a11y/axe-screens', [], '', /TOTAL VIOLATIONS 0\b/], ['a11y/axe-grid', [], 'slow', /TOTAL violations 0, pages with sideways scroll 0/]
];
const args = process.argv.slice(2), quick = args.includes('--quick'), only = args.filter((a) => !a.startsWith('--'));
const logs = K.work('logs/');
/* Most suites expect the rules with the test owner in them; the sync suites swap in their own user and put it back */
function ownerRules() {
  const want = fs.readFileSync(K.REPO_RULES, 'utf8').replace('PASTE_YOUR_USER_ID_HERE', OWNER);
  if (!fs.existsSync(K.RULES_OUT) || fs.readFileSync(K.RULES_OUT, 'utf8') !== want) { fs.writeFileSync(K.RULES_OUT, want); spawnSync('sleep', ['2']); }
}
let bad = 0, ran = 0;
const t0 = Date.now();
for (const [name, extra, tag, must, mustNot] of SUITES) {
  if (only.length && !only.some((o) => name.includes(o))) { continue; }
  if (quick && tag === 'slow') { console.log('skip ' + name + ' (slow)'); continue; }
  ownerRules();
  const t = Date.now();
  const r = spawnSync('node', [path.join(__dirname, name + '.js')].concat(extra || []), {
    cwd: path.join(__dirname, path.dirname(name)), encoding: 'utf8', timeout: 30 * 60 * 1000, maxBuffer: 64 * 1024 * 1024,
    env: Object.assign({}, process.env, { SITE: 'http://localhost:8352/index.html' })
  });
  const out = (r.stdout || '') + (r.stderr || '');
  fs.writeFileSync(path.join(logs, name.replace('/', '-') + '.log'), out);
  const fails = (out.match(/^\s*FAIL(ED)?\b|PAGEERROR|^CRASH/gm) || []).length + (must && !must.test(out) ? 1 : 0) + (mustNot && mustNot.test(out) ? 1 : 0);
  const okRun = r.status === 0 && fails === 0;
  const last = out.trim().split('\n').filter((l) => !/agent-proxy|jsdelivr|Don't test|README|Use the Read/.test(l)).pop() || '';
  ran++; if (!okRun) { bad++; }
  console.log((okRun ? 'pass ' : 'FAIL ') + name.padEnd(28) + String(Math.round((Date.now() - t) / 1000)).padStart(4) + ' s  ' + (okRun ? '' : '(exit ' + r.status + (r.signal ? ' ' + r.signal : '') + ', ' + fails + ' failing lines) ') + last.slice(0, 90));
}
console.log('\n' + (bad ? bad + ' of ' + ran + ' suites FAILED' : 'all ' + ran + ' suites pass') + ' in ' + Math.round((Date.now() - t0) / 60000) + ' min. Logs: tests/.work/logs');
process.exit(bad ? 1 : 0);
