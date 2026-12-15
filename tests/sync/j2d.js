/* Checks on the security review fixes, on the final build: guest route guard, Pause comments, take-down of anything
   public that the log no longer wants. Site: 8263 (demo-rounds). */
const { chromium } = require('playwright');
const lib = require('../kit/lib.js');
const PID = 'demo-rounds', SITE = 'http://localhost:8263/index.html', FS = lib.docs(PID);
let fails = 0, n = 0;
const errs = [];
const ok = (name, cond, extra) => { n++; if (!cond) { fails++; console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra).slice(0, 600)); } else { console.log('ok  ', name); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch();
  await lib.clear(PID);
  const mk = async (init) => {
    const c = await b.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
    if (init) { await c.addInitScript((o) => { if (!localStorage.getItem('__seeded')) { localStorage.setItem('__seeded', '1'); Object.keys(o).forEach((k) => localStorage.setItem(k, o[k])); } }, init); }
    const p = await c.newPage(); p.setDefaultTimeout(10000);
    p.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
    return p;
  };
  const synced = (p) => p.waitForFunction(() => { const m = JSON.parse(localStorage.getItem('rounds262.sync') || '{}'); return m.dirty === false && m.base != null; }, null, { timeout: 20000 });

  /* ---- 1. a guest cannot open Mark's screens ---- */
  const g = await mk();
  for (const h of ['#/plan', '#/session', '#/test', '#/']) {
    await g.goto('about:blank'); await g.goto(SITE + h);
    await g.waitForFunction(() => /#\/supporters/.test(location.hash), null, { timeout: 8000 }).catch(() => {});
    const txt = await g.textContent('#main');
    ok('1 guest at ' + h + ' lands on the supporter page, no chemo or plan screen', /#\/supporters/.test(g.url()) && !/chemo/i.test(txt), g.url());
  }
  await g.goto('about:blank'); await g.goto(SITE + '#/settings');
  await g.waitForSelector('[data-act="si-open"]');
  ok('1e guest can still reach Settings to sign in', /#\/settings/.test(g.url()));

  /* ---- 2. owner signs in, posts an update, pauses comments ---- */
  const a = await lib.storedAuth();
  const o = await mk({ 'rounds262.auth': a.json });
  await o.goto(SITE + '#/'); await synced(o);
  await o.waitForSelector('[data-act="up-new"]', { state: 'attached' });
  await o.evaluate(() => document.querySelector('[data-act="up-new"]').click());
  await o.waitForSelector('#tool textarea');
  await o.fill('#tool textarea', 'Pause test update');
  await o.click('[data-act="tool-ok"]');
  await synced(o);
  await o.waitForFunction(async (fs) => { const r = await fetch(fs + ':runQuery', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'public_updates' }], limit: 5 } }) }); const d = await r.json(); return d.some((x) => x.document); }, FS, { timeout: 15000 }).catch(() => {});
  const ups = (await lib.j(FS + ':runQuery', { structuredQuery: { from: [{ collectionId: 'public_updates' }], limit: 5 } })).data.filter((x) => x.document);
  ok('2a the update is public', ups.length === 1, ups.length);
  await o.waitForSelector('[data-act="cm-pause"]', { state: 'attached' });
  await o.evaluate(() => document.querySelector('[data-act="cm-pause"]').click());
  await o.waitForFunction(() => document.querySelector('[data-act="cm-pause"]') && document.querySelector('[data-act="cm-pause"]').getAttribute('aria-checked') === 'true');
  let pz = null;
  for (let i = 0; i < 20 && !(pz && pz.status === 200); i++) { await sleep(300); pz = await lib.j(FS + '/public_progress/paused'); }
  ok('2b Pause comments writes the public pause flag', pz.status === 200, pz.status);
  const raw = await lib.j(FS + '/comments?documentId=AAAAAAAAAAAAAAAAAAA1', { fields: { name: { stringValue: 'Bot' }, message: { stringValue: 'spam' }, at: { timestampValue: new Date().toISOString() } } });
  ok('2c while paused the rules refuse a comment sent straight to Firestore', raw.status === 403, raw.status);
  const s = await mk();
  await s.goto(SITE + '#/supporters'); await s.waitForSelector('#cm-name, .cform', { timeout: 10000 }).catch(() => {});
  const hasForm = await s.$('#cm-name');
  if (hasForm) {
    await s.fill('#cm-name', 'Sam'); await s.fill('#cm-msg', 'Go on Mark'); await s.click('#cm-go');
    await s.waitForFunction(() => /switched off/.test(document.querySelector('#main').textContent), null, { timeout: 8000 }).catch(() => {});
  }
  ok('2d the supporter is told comments are switched off', /switched off/i.test(await s.textContent('#main')), (await s.textContent('#main')).slice(-300));
  await o.evaluate(() => document.querySelector('[data-act="cm-pause"]').click());
  await o.waitForFunction(() => document.querySelector('[data-act="cm-pause"]').getAttribute('aria-checked') === 'false');
  for (let i = 0; i < 20 && pz.status === 200; i++) { await sleep(300); pz = await lib.j(FS + '/public_progress/paused'); }
  ok('2e switching it off removes the flag', pz.status === 404, pz.status);
  await s.reload(); await s.waitForSelector('#cm-name');
  await s.fill('#cm-name', 'Sam'); await s.fill('#cm-msg', 'Go on Mark'); await s.click('#cm-go');
  let cm = [];
  for (let i = 0; i < 25 && !cm.length; i++) { await sleep(300); cm = (await lib.j(FS + ':runQuery', { structuredQuery: { from: [{ collectionId: 'comments' }], limit: 5 } })).data.filter((x) => x.document); }
  ok('2f after that a comment goes through', cm.length === 1, cm.length);

  /* ---- 3. something public that the log no longer wants is taken down on the next sync ---- */
  const stray = await lib.j(FS + '/public_updates?documentId=u1600000000000', { fields: { text: { stringValue: 'left behind' }, date: { stringValue: '2026-12-01' }, time: { stringValue: '08:00' }, kind: { stringValue: 'update' }, at: { timestampValue: new Date().toISOString() } } }, a.s.idToken);
  ok('3a (set-up) a stray public update exists', stray.status === 200, stray.status + ' ' + JSON.stringify(stray.data).slice(0, 200));
  await o.goto('about:blank'); await o.goto(SITE + '#/settings'); await o.waitForSelector('[data-act="sync-now"]'); await o.click('[data-act="sync-now"]');
  let gone = null;
  for (let i = 0; i < 30 && !(gone && gone.status === 404); i++) { await sleep(400); gone = await lib.j(FS + '/public_updates/u1600000000000'); }
  ok('3b the next sync takes it down', gone.status === 404, gone.status);
  const still = (await lib.j(FS + ':runQuery', { structuredQuery: { from: [{ collectionId: 'public_updates' }], limit: 5 } })).data.filter((x) => x.document);
  ok('3c the wanted update is still there', still.length === 1, still.length);

  const real = errs.filter((e) => !/Access is denied for this document/.test(e)); errs.length = 0; real.forEach((e) => errs.push(e));
  console.log('ERRORS', JSON.stringify(errs));
  console.log(fails || errs.length ? fails + ' FAILED of ' + n : 'ALL ' + n + ' PASS');
  await b.close();
  process.exit(fails || errs.length ? 1 : 0);
})().catch((e) => { console.log('CRASH', e.stack); process.exit(2); });
