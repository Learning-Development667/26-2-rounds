/* Finding 2: "This device only" clear, or plain sign-out, pressed at each waiting point of a sync. SITE=... node e2.js */
const H = require('./h.js');
const y = H.addDays(H.today, -1);
const seed = () => ({ v: 3, settings: { dumbbells: [4, 6, 8], hasChair: true }, sessions: { [y]: { kind: 'band', status: 'done', ex: {}, warm: [], timers: {}, note: 'first' } }, tests: {},
  diary: [{ id: 'd1700000000001', date: H.today, time: '08:00', feeling: 2, energy: 2, text: 'hello', shared: false }], ui: { region: 'feel' } });
let fails = 0;
function check(name, got, want) { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) { fails++; } console.log((ok ? '  ok   ' : '  FAIL ') + name + (ok ? '' : ' got ' + JSON.stringify(got) + ' want ' + JSON.stringify(want))); }
const POINTS = {
  'reading the private copy': (r) => r.method() === 'GET' && /documents\/private\/state(\?mask[^/]*)?$/.test(r.url()),
  'publishing': (r) => r.method() === 'POST' && /:commit$/.test(r.url()) && /public_updates\//.test(r.postData() || ''),
  'writing the private copy': (r) => r.method() === 'POST' && /:commit$/.test(r.url()) && /documents\/private\/state"/.test(r.postData() || '')
};
async function run(b, point, act) {
  console.log('--- ' + act + ' while ' + point);
  await H.lib.clear(H.PID);
  const a1 = await H.lib.storedAuth(), a2 = await H.lib.storedAuth(), tok = a1.s.idToken;
  const p = await H.device(b, { seed: seed(), auth: a1.json }); await H.waitSync(p);
  const q = await H.device(b, { auth: a2.json }); await H.waitSync(q);
  let hit, held = false; const seen = new Promise((res) => { hit = res; });
  await p.route('**/127.0.0.1:8080/**', async (r) => { if (!held && POINTS[point](r.request())) { held = true; hit(); await H.sleep(2500); } r.continue(); });
  await p.evaluate(() => document.querySelector('#rg-feel').scrollIntoView());
  await p.click('[data-act="entry-share"]');
  await p.evaluate(() => { location.hash = '#/settings'; });
  await seen;
  if (act === 'clear') { await p.click('[data-act="clear-ask"]'); await p.click('[data-act="clear-dev"]'); } else { await p.click('[data-act="si-out"]'); }
  await p.waitForTimeout(7000);
  const r1 = await H.remote(tok), st = await p.st(), m = await p.meta();
  const pubDocs = (await H.list('public_updates', tok)).map((d) => d.name.split('/').pop());
  check('cloud copy still has the log', [Object.keys(r1.json.sessions), r1.json.diary.length, r1.json.settings.dumbbells], [[y], 1, [4, 6, 8]]);
  if (act === 'clear') {
    check('device is empty, with no sync notes left over', [Object.keys(st.sessions).length, st.diary.length, st.pub, m && m.base, m && m.dirty], [0, 0, {}, null, false]);
  } else {
    check('device still has its log', [Object.keys(st.sessions), st.diary.length], [[y], 1]);
    check('what went on the supporter page is noted on the device', Object.keys(st.pub).filter((k) => k !== '~sum'), pubDocs);
  }
  await q.reload(); await q.waitForTimeout(2500);
  check('second device still has the log', [Object.keys((await q.st()).sessions), (await q.st()).diary.length], [[y], 1]);
  /* sign in again on the first device */
  const a3 = await H.lib.storedAuth();
  await p.unroute('**/127.0.0.1:8080/**');
  await p.evaluate((x) => localStorage.setItem('rounds262.auth', x), a3.json); await p.reload();
  await p.waitForTimeout(5000);
  const st2 = await p.st(), r2 = await H.remote(tok);
  check('after signing in again: device has the log', [Object.keys(st2.sessions), st2.diary.length, st2.settings.dumbbells], [[y], 1, [4, 6, 8]]);
  check('after signing in again: cloud has the log', [Object.keys(r2.json.sessions), r2.json.diary.length], [[y], 1]);
  const pub2 = (await H.list('public_updates', tok)).map((d) => d.name.split('/').pop());
  check('supporter page matches the log', pub2, st2.diary.filter((e) => e.shared).map((e) => e.id));
  check('no page errors', p.errs, []);
  await p.ctx.close(); await q.ctx.close();
}
(async () => {
  const b = await H.chromium.launch();
  const only = process.argv[2];
  for (const act of ['clear', 'signout']) { for (const point of Object.keys(POINTS)) { if (!only || only === act) { await run(b, point, act); } } }
  await b.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
})().catch((e) => { console.error(e); process.exit(1); });
