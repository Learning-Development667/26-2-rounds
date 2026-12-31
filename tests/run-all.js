/* Runs every suite in order and prints one line each. Start the kit first: sh kit/serve.sh
   node run-all.js           everything (about two minutes)
   node run-all.js sync      only the suites whose name contains "sync"
   Each suite's full output is saved in tests/.work/logs. */
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const K = require('./kit/paths.js');
const OWNER = 'tNfOFI7l7ERnOxdK9Cs3KFWMOCOf';
/* [file, extra arguments, 'slow', what the output must contain, what it must not]. Most suites print PASS or ok
   lines and FAIL on a failure; the rest print what they saw, so those carry their own check here. */
const SUITES = [['app/plan'], ['app/screens'], ['app/pdf'], ['app/timer'], ['app/signin'], ['app/sync'], ['rules/rules'], ['bridge/bridge-test']];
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
