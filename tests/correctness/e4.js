/* Findings 3, 4, 5, 8 and the schema-version risk. SITE=... node e4.js */
const H = require('./h.js');
const root = 'projects/' + H.PID + '/databases/(default)/documents';
let fails = 0;
function check(name, got, want) { const ok = typeof want === 'function' ? want(got) : JSON.stringify(got) === JSON.stringify(want); if (!ok) { fails++; } console.log((ok ? '  ok   ' : '  FAIL ') + name + (ok && typeof want !== 'function' ? '' : '  -> ' + JSON.stringify(got))); }
const idle = (p) => p.waitForFunction(() => { const m = JSON.parse(localStorage.getItem('rounds262.sync') || 'null'); return m && m.base != null && !m.dirty; }, null, { timeout: 20000 });
const sess = (note) => ({ kind: 'band', status: 'done', ex: {}, warm: [], timers: {}, note });
const only = process.argv[2];
(async () => {
  const b = await H.chromium.launch();
  const a = await H.lib.storedAuth(), tok = a.s.idToken;
  const auth = async () => (await H.lib.storedAuth()).json;

  if (!only || only === '3') {
    console.log('3. comments past the newest 45');
    await H.lib.clear(H.PID);
    const N = 120, writes = [];
    for (let i = 1; i <= N; i++) { writes.push({ update: { name: root + '/comments/c' + String(i).padStart(3, '0'), fields: { name: { stringValue: 'N' + i }, message: { stringValue: 'msg ' + i }, at: { timestampValue: new Date(Date.now() - (N + 1 - i) * 60000).toISOString() } } } }); }
    /* three that share one time exactly, across where a page of 50 ends */
    await H.lib.j(H.FS + ':commit', { writes }, tok);
    const q = (limit, t) => H.lib.j(H.FS + ':runQuery', { structuredQuery: { from: [{ collectionId: 'comments' }], orderBy: [{ field: { fieldPath: 'at' }, direction: 'DESCENDING' }], limit } }, t).then((r) => r.status);
    check('rules: anyone may list 50, not 51; the owner (with a token) may list 500', [await q(50), await q(51), await q(500, tok)], [200, 403, 200]);
    const sup = await H.device(b, { hash: '#/supporters' });
    await sup.waitForSelector('#sp-cms .entry');
    let presses = 0;
    for (; presses < 20; presses++) { const m = await sup.$('[data-act="sup-more-cm"]'); if (!m) { break; } const n0 = await sup.$$eval('#sp-cms .entry', (e) => e.length); await m.click(); await sup.waitForFunction((n) => document.querySelectorAll('#sp-cms .entry').length > n || !document.querySelector('[data-act="sup-more-cm"]'), n0, { timeout: 8000 }).catch(() => {}); }
    const shown = await sup.$$eval('#sp-cms .entry p', (e) => e.map((x) => x.textContent));
    check('a supporter can page to all ' + N + ' (no repeats, newest first)', [shown.length, new Set(shown).size, shown[0], shown[shown.length - 1]], [N, N, 'msg ' + N, 'msg 1']);
    const own = await H.device(b, { auth: a.json, seed: { v: 4, settings: { dumbbells: [4] }, ui: { region: 'supporters' } } });
    await own.waitForSelector('#rg-supporters [data-sid^="ocm:"]', { timeout: 15000 });
    for (let i = 0; i < 40; i++) { const m = await own.$('#rg-supporters [data-act="sup-more-cm"]'); if (!m) { break; } const n0 = await own.$$eval('#rg-supporters [data-sid^="ocm:"]', (e) => e.length); await own.click('#rg-supporters [data-act="sup-more-cm"]', { timeout: 3000 }).catch(() => {}); await own.waitForFunction((n) => document.querySelectorAll('#rg-supporters [data-sid^="ocm:"]').length > n || !document.querySelector('#rg-supporters [data-act="sup-more-cm"]'), n0, { timeout: 8000 }).catch(() => {}); }
    check('Mark can reach all of them on Today', await own.$$eval('#rg-supporters [data-sid^="ocm:"]', (e) => e.length), N);
    if (await own.$('[data-sid="ocm:c001"] [data-act="cm-hide"]')) {
      await own.click('[data-sid="ocm:c001"] [data-act="cm-hide"]'); await own.waitForTimeout(1200);
      await own.click('[data-sid="ocm:c002"] [data-act="cm-ask"]'); await own.click('[data-sid="ocm:c002"] [data-act="cm-del"]'); await own.waitForTimeout(1200);
    }
    const st = async (path) => (await H.lib.j(H.FS + '/' + path, null, tok)).status;
    check('and hide the oldest and delete the next', [await st('comments/c001'), await st('private/state/hidden/c001'), await st('comments/c002'), await st('comments/c003')], [404, 200, 404, 200]);
    await sup.ctx.close(); await own.ctx.close();
  }

  if (!only || only === '4') {
    console.log('4. a device whose clock is an hour slow');
    await H.lib.clear(H.PID);
    const mac = await H.device(b, { seed: { v: 4, settings: { dumbbells: [4] }, ui: {} }, auth: await auth(), hash: '#/settings' }); await idle(mac);
    const c = await b.newContext({ serviceWorkers: 'block' });
    await c.addInitScript((au) => { const n = Date.now; Date.now = () => n() - 3600000; if (!localStorage.getItem('rounds262.auth')) { localStorage.setItem('rounds262.auth', au); } }, await auth());
    const phone = await c.newPage(); await phone.goto(H.SITE + '#/settings'); await idle(phone);
    await mac.click('[data-act="db"][data-w="10"]'); await idle(mac); await mac.waitForTimeout(300);          /* Mac: 4, 10 */
    await phone.reload(); await phone.waitForFunction(() => JSON.parse(localStorage.getItem('rounds262')).settings.dumbbells.length === 2, null, { timeout: 15000 });
    /* the phone has seen the Mac's list. Now it changes it, while the Mac changes something else */
    await phone.route('**/127.0.0.1:8080/**', async (r) => { await H.sleep(2500); r.continue(); });   /* hold the phone back so the Mac gets in first */
    await phone.click('[data-act="db"][data-w="12"]');                                                   /* phone: 4, 10, 12 */
    await mac.click('[data-act="set-chair"]'); await idle(mac);
    await phone.waitForFunction(() => { const m = JSON.parse(localStorage.getItem('rounds262.sync')); return m && !m.dirty; }, null, { timeout: 30000 }); await phone.waitForTimeout(500);
    const r = (await H.remote(tok)).json;
    check('the phone\'s later change is kept, with the Mac\'s other change', [r.settings.dumbbells, r.settings.hasChair], [[4, 10, 12], true]);
    await mac.ctx.close(); await c.close();
  }

  if (!only || only === '5') {
    console.log('5. Clear everywhere, on a device that has not seen what another device added');
    await H.lib.clear(H.PID);
    const y = H.addDays(H.today, -1);
    const A = await H.device(b, { seed: { v: 4, settings: { dumbbells: [4] }, sessions: { [y]: sess('a') }, ui: {} }, auth: await auth(), hash: '#/settings' }); await idle(A);
    const B = await H.device(b, { auth: await auth(), seed: { v: 4, ui: { region: 'supporters' } } }); await idle(B);
    await B.evaluate(() => document.querySelector('#rg-supporters').scrollIntoView());
    await B.click('[data-act="up-new"]'); await B.fill('#tx', 'From the other device'); await B.click('[data-act="tool-ok"]');
    await B.waitForFunction(() => { const m = JSON.parse(localStorage.getItem('rounds262.sync')); return m && !m.dirty; }, null, { timeout: 20000 }); await B.waitForTimeout(500);
    check('the update is public', (await H.list('public_updates', tok)).length, 1);
    await A.click('[data-act="clear-ask"]'); await A.click('[data-act="clear-all"]');
    await A.waitForTimeout(6000);
    const r = (await H.remote(tok)).json;
    check('synced copy is empty', [Object.keys(r.sessions).length, r.updates.length], [0, 0]);
    check('supporter page is empty', (await H.list('public_updates', tok)).length, 0);
    check('message', await A.$$eval('#main [data-msg]', (e) => e.map((x) => x.textContent.trim())), ['Everything is cleared, here and in your synced copy. The supporter page will empty in a few seconds.']);
    console.log('5b. the same when the synced copy cannot be reached');
    const C = await H.device(b, { seed: { v: 4, settings: { dumbbells: [4] }, sessions: { [H.addDays(y, -4)]: sess('c') }, ui: {} }, auth: await auth(), hash: '#/settings' }); await idle(C);
    await C.route('**/127.0.0.1:8080/**', (r2) => r2.abort());
    await C.click('[data-act="clear-ask"]'); await C.click('[data-act="clear-all"]'); await C.waitForTimeout(2500);
    console.log('     says: ' + JSON.stringify(await C.$$eval('#main [data-msg]', (e) => e.map((x) => x.textContent.trim()))));
    check('nothing is cleared when it cannot be reached', Object.keys((await C.st()).sessions), [H.addDays(y, -4)]);
    await A.ctx.close(); await B.ctx.close(); await C.ctx.close();
  }

  if (!only || only === '8') {
    console.log('8a. a week strip left over from last week');
    await H.lib.clear(H.PID);
    const mon = H.addDays(H.today, -7 - ((new Date(H.today + 'T00:00:00Z').getUTCDay() + 6) % 7));
    const days = [0, 1, 2, 3, 4, 5, 6].map((i) => ({ d: H.addDays(mon, i), t: 'Band circuit', done: true }));
    await H.lib.j(H.FS + ':commit', { writes: [{ update: { name: root + '/public_progress/summary', fields: { json: { stringValue: JSON.stringify({ v: 1, done: 7, wk: { done: 7, planned: 7 }, days, long: [], arms: [], jg: '', raised: null, intro: '' }) }, at: { integerValue: String(Date.now()) } } } }] }, tok);
    const sup = await H.device(b, { hash: '#/supporters' }); await sup.waitForSelector('#sp-prog .stats');
    const txt = await sup.$eval('#sp-prog', (e) => e.innerText.replace(/\s+/g, ' '));
    console.log('     ' + txt.slice(0, 150));
    check('total still shown; no "7 of 7 this week", no last week\'s days', [await sup.$eval('#sp-prog [data-ck="sp-done"]', (e) => e.dataset.count), /Sessions this week/i.test(txt), /Band circuit/i.test(txt)], ['7', false, false]);
    await sup.ctx.close();
    console.log('8a. this week\'s strip still shows');
    const mon2 = H.addDays(mon, 7), days2 = [0, 1, 2, 3, 4, 5, 6].map((i) => ({ d: H.addDays(mon2, i), t: 'Band circuit', done: false }));
    await H.lib.j(H.FS + ':commit', { writes: [{ update: { name: root + '/public_progress/summary', fields: { json: { stringValue: JSON.stringify({ v: 1, done: 7, wk: { done: 0, planned: 7 }, days: days2, long: [], arms: [], jg: '', raised: null, intro: '' }) }, at: { integerValue: String(Date.now()) } } } }] }, tok);
    const sup2 = await H.device(b, { hash: '#/supporters' }); await sup2.waitForSelector('#sp-prog .stats');
    const txt2 = await sup2.$eval('#sp-prog', (e) => e.innerText.replace(/\s+/g, ' '));
    check('ring and seven days', [/Sessions this week/i.test(txt2), (txt2.match(/Band circuit/gi) || []).length], [true, 7]);
    await sup2.ctx.close();
    console.log('8b. a diary entry shared while "Try another day" is on');
    await H.lib.clear(H.PID);
    for (const [label, pretend, want] of [['20 days ahead', H.addDays(H.today, 20), H.today], ['3 days back', H.addDays(H.today, -3), H.addDays(H.today, -3)]]) {
      const p = await H.device(b, { seed: { v: 4, settings: { dumbbells: [4] }, ui: { region: 'feel', pretend } }, auth: await auth() }); await idle(p);
      await p.evaluate(() => document.querySelector('#rg-feel').scrollIntoView());
      await p.click('[data-act="feel"][data-v="4"]'); await p.click('[data-act="feel-share"]'); await p.click('[data-act="feel-save"]');
      await p.waitForFunction(() => { const m = JSON.parse(localStorage.getItem('rounds262.sync')); return m && !m.dirty; }, null, { timeout: 20000 }); await p.waitForTimeout(500);
      const docs = (await H.list('public_updates', tok)).map((d) => d.fields.date.stringValue);
      check('pretending ' + label + ': log keeps ' + pretend + ', supporters see ' + want, [(await p.st()).diary.map((e) => e.date).pop(), docs.includes(want), docs.includes(pretend) && pretend !== want], [pretend, true, false]);
      await p.ctx.close();
    }
  }

  if (!only || only === 'v') {
    console.log('Risk: the synced copy was saved by a newer version of the app');
    await H.lib.clear(H.PID);
    const newer = { v: 99, settings: { dumbbells: [20], newThing: 'keep me' }, plan: {}, sessions: {}, tests: {}, diary: [], updates: [], safety: [], pub: {}, stamps: {}, future: { a: 1 } };
    await H.lib.j(H.FS + ':commit', { writes: [{ update: { name: root + '/private/state', fields: { json: { stringValue: JSON.stringify(newer) }, rev: { integerValue: '5' }, v: { integerValue: '99' } } } }] }, tok);
    const p = await H.device(b, { seed: { v: 4, settings: { dumbbells: [4] }, ui: {} }, auth: await auth(), hash: '#/settings' });
    await p.waitForTimeout(2500);
    await p.click('[data-act="set-chair"]'); await p.waitForTimeout(6500);
    const r = await H.remote(tok);
    check('the newer copy is left exactly as it was', [r.rev, r.json.future, r.json.settings.newThing], [5, { a: 1 }, 'keep me']);
    check('this device keeps its own log', (await p.st()).settings.dumbbells, [4]);
    console.log('     sync line: ' + await p.$eval('#sync-line', (e) => e.textContent).catch(() => '(none)'));
    await p.ctx.close();
  }
  await b.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
})().catch((e) => { console.error(e); process.exit(1); });
