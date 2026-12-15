/* Findings 6, 7, 9, 10 and the two-tab risk. No Firestore data is written. SITE=... node e3.js */
const H = require('./h.js');
const BASE = H.SITE.replace('index.html', '');
let fails = 0;
function check(name, got, want) { const ok = typeof want === 'function' ? want(got) : JSON.stringify(got) === JSON.stringify(want); if (!ok) { fails++; } console.log((ok ? '  ok   ' : '  FAIL ') + name + (ok && typeof want !== 'function' ? '' : '  -> ' + JSON.stringify(got))); }
async function freshCode(email) {
  await H.lib.j(H.lib.AU + '/identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=k', { requestType: 'EMAIL_SIGNIN', email, continueUrl: BASE, canHandleCodeInApp: true });
  return (await H.lib.j(H.lib.AU + '/emulator/v1/projects/demo-rounds/oobCodes')).data.oobCodes.filter((x) => x.email === email).pop().oobCode;
}
const acts = (p) => p.$$eval('#main .card [data-act^="si-"], #main .card [data-act="own-check"]', (e) => e.map((x) => x.dataset.act));
(async () => {
  const b = await H.chromium.launch();
  const email = 'cor2-' + Date.now() + '@example.com';

  console.log('6a. what the card says while the link is checked');
  let code = await freshCode(email);
  const p = await H.device(b, { goto: false, extra: { 'rounds262.signin': JSON.stringify({ email, at: Date.now() }) } });
  await p.route('**/accounts:signInWithEmailLink**', async (r) => { await H.sleep(1500); r.continue(); });
  await p.goto(BASE + '?apiKey=x&mode=signIn&oobCode=' + code + '&lang=en');
  await p.waitForTimeout(700);
  check('status text', await p.$$eval('#main .card [role="status"]', (e) => e.map((x) => x.textContent).filter((t) => !/Sync|Saved|Offline/.test(t))), ['Signing in...']);
  await p.waitForTimeout(3000);
  check('then signed in (not the owner, so one more step)', await acts(p), ['own-check', 'si-out']);

  console.log('6b. the same link, now used, opened in a browser that did not ask for it');
  const q = await H.device(b, { goto: false });
  await q.goto(BASE + '?apiKey=x&mode=signIn&oobCode=' + code + '&lang=en');
  await q.waitForTimeout(700);
  check('before', await acts(q), ['si-finish']);
  await q.click('[data-act="si-finish"]'); await q.fill('#fx', email); await q.click('[data-act="tool-ok"]');
  await q.waitForTimeout(1500);
  check('message', await q.$$eval('#main [data-msg]', (e) => e.map((x) => x.textContent.trim())), ['That link has been used already or is too old. Send yourself a new one.']);
  check('the normal Sign in button is back', await acts(q), ['si-open']);
  console.log('6c. a good link with the wrong email typed: the code is kept so it can be typed again');
  code = await freshCode(email);
  const r = await H.device(b, { goto: false });
  await r.goto(BASE + '?apiKey=x&mode=signIn&oobCode=' + code + '&lang=en');
  await r.waitForTimeout(700);
  await r.click('[data-act="si-finish"]'); await r.fill('#fx', 'someone-else@example.com'); await r.click('[data-act="tool-ok"]');
  await r.waitForTimeout(1500);
  check('still offers Finish signing in', await acts(r), ['si-finish']);
  await r.click('[data-act="si-finish"]'); await r.fill('#fx', email); await r.click('[data-act="tool-ok"]');
  await r.waitForTimeout(2500);
  check('right email then works', !!(await r.evaluate(() => localStorage.getItem('rounds262.auth'))), true);

  console.log('7. whose device is it');
  const where = async (seed, extra) => { const d = await H.device(b, { seed, extra }); await d.waitForTimeout(900); const h = await d.evaluate(() => location.hash); const link = await d.$$eval('.sup-own a', (e) => e.map((x) => x.getAttribute('href'))); await d.ctx.close(); return [h, link]; };
  check('blank device (a supporter): supporter page, with a way to Settings', await where(null), ['#/supporters', ['#/settings']]);
  check('v0.3.2 phone with only a helpline number: Today', (await where({ v: 3, settings: { helpline: '0161 000 0000' }, ui: {} }))[0], '');
  check('v0.3.2 phone with only a plan change: Today', (await where({ v: 3, plan: { chemo: ['2026-12-21'], away: [], cancelled: {}, repeats: [], repeatNo: {}, ack: {} }, ui: {} }))[0], '');
  check('v0.3.2 phone with only a safety log entry: Today', (await where({ v: 3, safety: [{ id: 's1700000000002', date: H.today, time: '09:00', iso: null, what: '', why: 'dizzy', note: 'x' }], ui: {} }))[0], '');
  check('v0.3.2 phone with only sound switched off: Today', (await where({ v: 3, settings: { sound: false }, ui: {} }))[0], '');
  check('saved but untouched log (only screen choices): supporter page', (await where({ v: 4, ui: { region: 'feel', histN: 21 } }))[0], '#/supporters');
  {
    const d = await H.device(b, { seed: { v: 3, settings: { dumbbells: [4] }, sessions: {}, ui: {} }, hash: '#/settings' });
    await d.click('[data-act="clear-ask"]'); await d.click('[data-act="clear-yes"], [data-act="clear-dev"]');
    await d.goto(H.SITE + '#/'); await d.waitForTimeout(600);
    check('after a clear the device is a blank one again: supporter page, Settings one press away', [await d.evaluate(() => location.hash), await d.$$eval('.sup-own a', (e) => e.map((x) => x.getAttribute('href')))], ['#/supporters', ['#/settings']]);
    await d.ctx.close();
  }

  console.log('9. a sign-in that Firebase no longer accepts');
  const bad = await H.device(b, { auth: JSON.stringify({ uid: H.lib.OWNER_UID, email: 'owner@example.com', refresh: 'not-a-real-token', owner: true }), seed: { v: 4, settings: { dumbbells: [4] }, ui: {} } });
  await bad.waitForTimeout(2500);
  check('signed out', await bad.evaluate(() => localStorage.getItem('rounds262.auth')), null);
  await bad.click('#gear'); await bad.waitForTimeout(400);
  check('Settings says why', await bad.$$eval('#main [data-msg]', (e) => e.map((x) => x.textContent.trim())), ['You have been signed out. Your log is still on this device. Sign in again to carry on syncing.']);
  await bad.goto(H.SITE + '#/'); await bad.waitForTimeout(200); await bad.click('#gear'); await bad.waitForTimeout(300);
  check('and only the once', await bad.$$eval('#main [data-msg]', (e) => e.length), 0);

  console.log('10. config.js slow or failing, on a supporter\'s device');
  const snap = (d) => d.evaluate(() => location.hash + ' | ' + document.title + ' | ' + document.querySelector('#main').innerText.replace(/\s+/g, ' ').trim().slice(0, 70));
  const slow = await H.device(b, { goto: false });
  await slow.route('**/js/config.js*', async (r2) => { await H.sleep(7000); r2.continue().catch(() => {}); });
  await slow.goto(BASE, { waitUntil: 'domcontentloaded' });
  await slow.waitForTimeout(1500); console.log('     root at 1.5 s: ' + await snap(slow));
  check('root at 1.5 s is not blank and not Today', await snap(slow), (s) => / \| Loading\.\.\.$/.test(s));
  await slow.waitForTimeout(4000); console.log('     root at 5.5 s: ' + await snap(slow));
  check('root at 5.5 s is still not Mark\'s Today, and can be tried again', [await slow.$$eval('#main .region, #main #diary', (e) => e.length), await slow.$$eval('[data-act="cfg-retry"]', (e) => e.length)], [0, 1]);
  await slow.waitForTimeout(3000); console.log('     root at 8.5 s: ' + await snap(slow));
  check('root once config.js arrives: supporter page', await slow.evaluate(() => location.hash), '#/supporters');
  const slow2 = await H.device(b, { goto: false });
  await slow2.route('**/js/config.js*', async (r2) => { await H.sleep(7000); r2.continue().catch(() => {}); });
  await slow2.goto(BASE + '#/supporters', { waitUntil: 'domcontentloaded' });
  await slow2.waitForTimeout(1500); console.log('     #/supporters at 1.5 s: ' + await slow2.$eval('#sp-prog', (e) => e.innerText.replace(/\s+/g, ' ')));
  await slow2.waitForTimeout(4000); console.log('     #/supporters at 5.5 s: ' + await slow2.$eval('#sp-prog', (e) => e.innerText.replace(/\s+/g, ' ')));
  check('#/supporters at 5.5 s: still loading, not "not switched on"', await slow2.$eval('#sp-prog', (e) => e.innerText), (s) => /Loading/.test(s) && !/not switched on/.test(s));
  const fail = await H.device(b, { goto: false });
  let n = 0; await fail.route('**/js/config.js*', (r2) => { n++; if (n === 1) { r2.abort(); } else { r2.continue(); } });
  await fail.goto(BASE + '#/supporters'); await fail.waitForTimeout(800);
  console.log('     config failed: ' + await fail.$eval('#sp-prog', (e) => e.innerText.replace(/\s+/g, ' ')));
  check('config failed: there is a Try again', await fail.$$eval('#sp-prog [data-act="cfg-retry"]', (e) => e.length), 1);
  if (await fail.$('#sp-prog [data-act="cfg-retry"]')) { await fail.click('#sp-prog [data-act="cfg-retry"]'); await fail.waitForTimeout(1500); check('Try again loads the page', await fail.$eval('#sp-prog', (e) => e.innerText), (s) => !/Try again/.test(s)); }
  /* Mark's own device is never held up */
  const own = await H.device(b, { goto: false, seed: { v: 4, settings: { dumbbells: [4] }, ui: {} } });
  await own.route('**/js/config.js*', async (r2) => { await H.sleep(7000); r2.continue().catch(() => {}); });
  await own.goto(BASE, { waitUntil: 'domcontentloaded' }); await own.waitForTimeout(600);
  check('Mark\'s own device shows Today straight away', await own.$$eval('#main .region', (e) => e.length > 0), true);

  console.log('Two tabs on one device (no config.js, so nothing but this device is involved)');
  const c = await b.newContext({ serviceWorkers: 'block' });
  await c.route('**/js/config.js*', (r2) => r2.abort());
  const t1 = await c.newPage(), t2 = await c.newPage();
  await t1.goto(H.SITE + '#/settings'); await t2.goto(H.SITE + '#/settings');
  await t2.click('[data-act="db"][data-w="10"]');       /* the second tab adds a dumbbell */
  await t1.waitForTimeout(500);
  await t1.click('[data-act="set-chair"]');              /* the first tab, opened before that, changes something else */
  await t1.waitForTimeout(300);
  const st = await t1.evaluate(() => JSON.parse(localStorage.getItem('rounds262')));
  check('both changes are in the saved log', [st.settings.dumbbells, st.settings.hasChair], [[10], true]);
  check('first tab shows the dumbbell too', await t1.$$eval('[data-act="db"][aria-pressed="true"]', (e) => e.map((x) => x.dataset.w)), ['10']);
  await b.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
})().catch((e) => { console.error(e); process.exit(1); });
