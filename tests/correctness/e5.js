/* Two tabs on one device, signed in. SITE=... node e5.js */
const H = require('./h.js');
let fails = 0;
function check(name, got, want) { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) { fails++; } console.log((ok ? '  ok   ' : '  FAIL ') + name + (ok ? '' : '  -> ' + JSON.stringify(got))); }
(async () => {
  const b = await H.chromium.launch();
  await H.lib.clear(H.PID);
  const a = await H.lib.storedAuth(), tok = a.s.idToken;
  const y = H.addDays(H.today, -1);
  const seed = { v: 4, settings: { dumbbells: [4] }, sessions: { [y]: { kind: 'band', status: 'done', ex: {}, warm: [], timers: {}, note: 'x' } }, ui: {} };
  const c = await b.newContext({ serviceWorkers: 'block' });
  await c.addInitScript((o) => { if (!localStorage.getItem('__seeded')) { localStorage.setItem('__seeded', '1'); localStorage.setItem('rounds262', o.s); localStorage.setItem('rounds262.auth', o.a); } }, { s: JSON.stringify(seed), a: a.json });
  const t1 = await c.newPage(); const errs = []; t1.on('pageerror', (e) => errs.push(e.message));
  await t1.goto(H.SITE + '#/settings');
  await t1.waitForFunction(() => { const m = JSON.parse(localStorage.getItem('rounds262.sync') || 'null'); return m && m.base != null && !m.dirty; }, null, { timeout: 15000 });
  const t2 = await c.newPage(); t2.on('pageerror', (e) => errs.push(e.message));
  await t2.goto(H.SITE + '#/settings'); await t2.waitForTimeout(1500);
  await t2.click('[data-act="db"][data-w="10"]');
  await t1.waitForTimeout(400);
  await t1.click('[data-act="set-chair"]');
  await t1.waitForTimeout(9000);
  const r = (await H.remote(tok)).json, st = await t1.evaluate(() => JSON.parse(localStorage.getItem('rounds262')));
  check('both tabs\' changes are saved on the device', [st.settings.dumbbells, st.settings.hasChair], [[4, 10], true]);
  check('and in the synced copy', [r.settings.dumbbells, r.settings.hasChair, Object.keys(r.sessions)], [[4, 10], true, [y]]);
  const reqs = []; t1.on('request', (q) => { if (/127\.0\.0\.1:8080/.test(q.url())) { reqs.push(q.url()); } }); t2.on('request', (q) => { if (/127\.0\.0\.1:8080/.test(q.url())) { reqs.push(q.url()); } });
  await t1.waitForTimeout(6000);
  check('the two tabs settle: no more calls to Firebase', reqs.filter((u) => /private\/state|:commit/.test(u)).length, 0);
  /* the second tab clears this device; the first tab must not put the log back */
  await t2.click('[data-act="clear-ask"]'); await t2.click('[data-act="clear-dev"]');
  await t1.waitForTimeout(2500);
  check('first tab is signed out and empty too', [await t1.$$eval('[data-act="si-open"]', (e) => e.length), await t1.$$eval('[data-act="db"][aria-pressed="true"]', (e) => e.length)], [1, 0]);
  await t1.click('[data-act="set-sound"]'); await t1.waitForTimeout(500);
  const st2 = await t1.evaluate(() => JSON.parse(localStorage.getItem('rounds262')));
  check('a change in the first tab does not bring the old log back', [Object.keys(st2.sessions).length, st2.settings.dumbbells], [0, []]);
  check('synced copy untouched by the clear', Object.keys((await H.remote(tok)).json.sessions), [y]);
  check('no page errors', errs, []);
  await b.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
})().catch((e) => { console.error(e); process.exit(1); });
