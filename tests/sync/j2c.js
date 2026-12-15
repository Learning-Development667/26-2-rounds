const K = require('../kit/paths.js');
/* Job 2 edge cases: service worker, JustGiving total, sign-in oddities, photos, offline */
const { chromium } = require('playwright');
const fs = require('fs');
const PID = 'demo-rounds', ROOT = 'http://localhost:8263/', SITE = ROOT + 'index.html', AU = 'http://127.0.0.1:9099';
const FS = 'http://127.0.0.1:8080/v1/projects/' + PID + '/databases/(default)/documents';
let fails = 0, n = 0;
const errs = [];
const ok = (name, cond, extra) => { n++; if (!cond) { fails++; console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra).slice(0, 500)); } else { console.log('ok  ', name); } };
async function lastCode(email) { const r = await (await fetch(AU + '/emulator/v1/projects/' + PID + '/oobCodes')).json(); return r.oobCodes.filter((c) => c.email === email).pop(); }
async function send(email) { await fetch(AU + '/identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=k', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ requestType: 'EMAIL_SIGNIN', email, continueUrl: ROOT, canHandleCodeInApp: true }) }); return (await lastCode(email)).oobCode; }
const SEED = { v: 3, settings: { dumbbells: [4, 6], hasChair: true, sound: false, helpline: '' }, sessions: {}, tests: {}, diary: [{ id: 'd1700000000001', date: '2026-12-13', time: '08:00', feeling: 3, energy: 3, text: 'Mine', shared: false }], ui: { region: 'feel' } };
(async () => {
  const b = await chromium.launch();
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/' + PID + '/databases/(default)/documents', { method: 'DELETE' });
  const mk = async (opt, seed) => {
    const c = await b.newContext(Object.assign({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' }, opt || {}));
    if (seed) { await c.addInitScript((s) => { if (!localStorage.getItem('rounds262')) { localStorage.setItem('rounds262', JSON.stringify(s)); } }, seed); }
    const p = await c.newPage(); p.setDefaultTimeout(8000);
    p.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
    p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) { errs.push('CONSOLE ' + m.text()); } });
    return p;
  };
  const synced = (p) => p.waitForFunction(() => { const m = JSON.parse(localStorage.getItem('rounds262.sync') || '{}'); return m.dirty === false && m.base != null; }, null, { timeout: 20000 });
  /* owner in the rules */
  const code0 = await send('owner@example.com');
  const who = await (await fetch(AU + '/identitytoolkit.googleapis.com/v1/accounts:signInWithEmailLink?key=k', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'owner@example.com', oobCode: code0 }) })).json();
  fs.writeFileSync(K.RULES_OUT, fs.readFileSync(K.REPO_RULES, 'utf8').split('PASTE_YOUR_USER_ID_HERE').join(who.localId));
  await new Promise((r) => setTimeout(r, 2500));

  /* ---- 1. the link is opened in a browser that did not ask for it (iPhone Mail opens Safari, not the home screen app) ---- */
  let p = await mk(null, SEED);
  let code = await send('owner@example.com');
  await p.goto(ROOT + '?apiKey=x&oobCode=' + code + '&mode=signIn&lang=en');
  await p.waitForSelector('[data-act="si-finish"]');
  ok('1a link opened in another browser: asks for the email, on Settings, code gone from the address', /#\/settings/.test(p.url()) && !/oobCode/.test(p.url()));
  await p.click('[data-act="si-finish"]'); await p.fill('#fx', 'wrong@example.com'); await p.keyboard.press('Enter');
  await p.waitForFunction(() => /not the one the link was sent to|does not look right/.test((document.querySelector('#main [data-msg]') || document.body).textContent), null, { timeout: 8000 }).catch(() => {});
  ok('1b the wrong email is refused with a plain message, still signed out', await p.evaluate(() => !localStorage.getItem('rounds262.auth')) && /email|link/i.test(await p.evaluate(() => (document.querySelector('#main [data-msg]') || {}).textContent || '')), await p.evaluate(() => (document.querySelector('#main [data-msg]') || {}).textContent));
  code = await send('owner@example.com');
  await p.goto(ROOT + '?apiKey=x&oobCode=' + code + '&mode=signIn&lang=en');
  await p.waitForSelector('[data-act="si-finish"]');
  await p.click('[data-act="si-finish"]'); await p.fill('#fx', 'owner@example.com'); await p.keyboard.press('Enter');
  await p.waitForFunction(() => !!localStorage.getItem('rounds262.auth'));
  ok('1c the right email signs in', await p.evaluate(() => JSON.parse(localStorage.getItem('rounds262.auth')).email === 'owner@example.com'));
  await synced(p);
  /* a used link */
  const q = await mk(null, SEED);
  await q.goto(SITE + '#/settings'); await q.click('[data-act="si-open"]'); await q.fill('#fx', 'owner@example.com'); await q.keyboard.press('Enter');
  await q.waitForSelector('[data-act="si-paste"]');
  await q.goto(ROOT + '?apiKey=x&oobCode=' + code + '&mode=signIn&lang=en');
  await q.waitForFunction(() => /used already|too old/.test(document.body.textContent), null, { timeout: 8000 }).catch(() => {});
  ok('1d a used link says so and offers a new one', /used already or is too old/.test(await q.textContent('#main')) && !(await q.evaluate(() => localStorage.getItem('rounds262.auth'))), (await q.textContent('#main')).slice(0, 200));
  /* pasting rubbish */
  await q.click('[data-act="si-paste"]'); await q.fill('#tx', 'hello there'); await q.click('[data-act="tool-ok"]');
  ok('1e pasting something that is not the link is refused in the tool', await q.evaluate(() => !!document.querySelector('#tool #tx[aria-invalid="true"]')));
  await q.keyboard.press('Escape');
  await q.context().close();

  /* ---- 2. photos ---- */
  await p.goto(SITE + '#/'); await p.waitForSelector('[data-act="feel-photo"]');
  await p.click('[data-act="feel-photo"]');
  fs.writeFileSync(K.work('not-a-photo.txt'), 'hello');
  await p.setInputFiles('#tool input[type="file"]', K.work('not-a-photo.txt'));
  await p.waitForTimeout(700);
  ok('2a a file that is not a photo is refused in the tool', /photo|picture|image/i.test(await p.textContent('#tool-hint')) && !(await p.$('#ph-alt')), await p.textContent('#tool-hint'));
  /* a big noisy photo is shrunk under the limit */
  const big = await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 4000; c.height = 3000; const x = c.getContext('2d'); const d = x.createImageData(4000, 3000); for (let i = 0; i < d.data.length; i += 4) { d.data[i] = Math.random() * 255; d.data[i + 1] = Math.random() * 255; d.data[i + 2] = Math.random() * 255; d.data[i + 3] = 255; } x.putImageData(d, 0, 0); return c.toDataURL('image/jpeg', 0.95).split(',')[1]; });
  fs.writeFileSync(K.work('big.jpg'), Buffer.from(big, 'base64'));
  console.log('   big photo is', Math.round(fs.statSync(K.work('big.jpg')).size / 1024), 'KB');
  await p.setInputFiles('#tool input[type="file"]', K.work('big.jpg'));
  await p.waitForSelector('#ph-alt', { timeout: 20000 });
  await p.click('[data-act="tool-ok"]');
  await p.click('[data-act="feel"][data-v="4"]'); await p.click('[data-act="feel-share"]'); await p.click('[data-act="feel-save"]');
  await synced(p);
  const ups = (await (await fetch(FS + ':runQuery', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'public_updates' }], limit: 5 } }) })).json()).filter((x) => x.document);
  const ph = await (await fetch(FS + '/public_updates/' + ups[0].document.name.split('/').pop() + '/photo/main')).json();
  const len = ph.fields ? ph.fields.data.stringValue.length : -1;
  ok('2b a 12 megapixel noisy photo is shrunk to fit and published', len > 1000 && len <= 190000 && +ups[0].document.fields.pw.integerValue <= 1000, { len, pw: ups[0].document.fields.pw });
  ok('2c no alt text typed: a plain default is used', ups[0].document.fields.alt === undefined || ups[0].document.fields.alt.stringValue === '', ups[0].document.fields.alt);

  /* ---- 3. JustGiving live total, when an app ID is set and their service answers ---- */
  await p.goto(SITE + '#/settings'); await p.waitForSelector('[data-act="jg-url"]');
  await p.click('[data-act="jg-url"]'); await p.fill('#fx', 'https://www.justgiving.com/page/mark-brown-262'); await p.keyboard.press('Enter');
  await p.click('[data-act="jg-total"]'); for (const k of '900') { await p.keyboard.press(k); } await p.keyboard.press('Enter');
  await p.evaluate(() => { location.hash = '#/settings'; });
  await p.click('[data-act="sync-now"]'); await p.waitForTimeout(500); await synced(p);
  const cfg = (id) => 'window.ROUNDS_CONFIG = { firebase: { apiKey: "fake-api-key-for-local-tests-0001", projectId: "demo-rounds" }, justGivingAppId: "' + id + '", emulator: { firestore: "http://127.0.0.1:8080", auth: "http://127.0.0.1:9099" } };';
  for (const mode of ['live', 'down', 'none']) {
    const s = await mk({ viewport: { width: 390, height: 800 } });
    let asked = '';
    await s.route('**/js/config.js*', (r) => r.fulfill({ contentType: 'text/javascript', body: cfg(mode === 'none' ? '' : 'abc12345') }));
    await s.route('https://api.justgiving.com/**', (r) => { asked = r.request().url(); if (mode === 'live') { r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ grandTotalRaisedExcludingGiftAid: '1234.50', currencySymbol: '£' }) }); } else { r.abort(); } });
    await s.goto(ROOT); await s.waitForSelector('.raised'); await s.waitForTimeout(1200);
    const t = (await s.textContent('.raised')).replace(/\s+/g, ' ').trim();
    if (mode === 'live') { ok('3a an old config.js with an app ID: the typed total shows and JustGiving is never asked (live total dropped in 0.5.0)', /Raised so far: £900 \(updated/.test(t) && asked === '', [t, asked]); }
    if (mode === 'down') { ok('3b same when JustGiving is down: the typed total shows, nothing asked', /Raised so far: £900 \(updated/.test(t) && asked === '', [t, asked]); }
    if (mode === 'none') { ok('3c no app ID: JustGiving is never called, the typed total shows', /Raised so far: £900 \(updated/.test(t) && asked === '', [t, asked]); }
    await s.context().close();
  }

  /* ---- 4. service worker: Firebase answers are never cached, the page still opens offline ---- */
  const sw = await mk({ serviceWorkers: 'allow', viewport: { width: 390, height: 800 } });
  await sw.goto(ROOT); await sw.waitForSelector('#sp-feed .entries');
  await sw.waitForFunction(() => navigator.serviceWorker.controller || navigator.serviceWorker.ready.then(() => true)); await sw.waitForTimeout(800);
  await sw.reload(); await sw.waitForSelector('#sp-feed .entries'); await sw.waitForTimeout(1200);
  const cached = await sw.evaluate(async () => { const out = []; for (const k of await caches.keys()) { const c = await caches.open(k); for (const r of await c.keys()) { out.push(r.url); } } return out; });
  ok('4a the cache holds this site and the fonts only', cached.length > 3 && cached.every((u) => /^http:\/\/localhost:8263\/|^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(u)), cached.filter((u) => !/^http:\/\/localhost:8263\//.test(u)));
  ok('4b config.js is kept for offline use', cached.some((u) => /\/js\/config\.js/.test(u)), cached);
  await sw.context().setOffline(true);
  await sw.reload(); await sw.waitForSelector('#sp-prog'); await sw.waitForTimeout(1500);
  ok('4c offline: the supporter page opens and says it cannot load, with a Try again button', await sw.evaluate(() => !!document.querySelector('[data-act="sup-retry"]') && /connection|offline|online/i.test(document.querySelector('#main').textContent)), (await sw.textContent('#main')).replace(/\s+/g, ' ').slice(0, 300));
  await sw.fill('#cm-name', 'Ann'); await sw.fill('#cm-msg', 'Hello'); await sw.click('#cm-go'); await sw.waitForTimeout(800);
  ok('4d offline: a comment is not lost, and the form says why it did not send', await sw.evaluate(() => document.querySelector('#cm-msg').value === 'Hello' && /connection|online/i.test(document.querySelector('#cm-stat').textContent)), await sw.textContent('#cm-stat'));
  await sw.context().setOffline(false);
  await sw.waitForSelector('#sp-feed .entries');
  ok('4e back online: the page loads by itself', true);
  await sw.context().close();

  /* ---- 5. the rate limit survives a reload ---- */
  const r = await mk({ viewport: { width: 390, height: 800 } });
  await r.goto(ROOT); await r.waitForSelector('#cm-go');
  for (let i = 0; i < 3; i++) { await r.fill('#cm-name', 'Bo'); await r.fill('#cm-msg', 'Message ' + i); await r.click('#cm-go'); await r.waitForFunction(() => /Thank you/.test(document.querySelector('#cm-stat').textContent)); await r.waitForTimeout(100); }
  await r.reload(); await r.waitForSelector('#cm-go');
  ok('5a the name is remembered on this device', (await r.inputValue('#cm-name')) === 'Bo');
  await r.fill('#cm-msg', 'One more'); await r.click('#cm-go'); await r.waitForTimeout(600);
  ok('5b a fourth comment after a reload is still refused', /3 comments in the last 10 minutes/.test(await r.textContent('#cm-stat')), await r.textContent('#cm-stat'));
  await r.context().close();

  /* ---- 6. Mark's own device goes to his training, not the supporter page ---- */
  await p.goto(ROOT); await p.waitForTimeout(800);
  ok('6a signed in: the root opens Today', await p.evaluate(() => location.hash === '#/' || location.hash === '') && !!(await p.$('#diary')));
  await p.goto(SITE + '#/supporters'); await p.waitForSelector('#sp-feed .entries');
  ok('6b Mark can see the supporter page with a way back, and the Settings button', await p.evaluate(() => !!document.querySelector('.sup-own a[href="#/"]') && getComputedStyle(document.querySelector('#gear')).display !== 'none'));

  console.log(errs.length ? 'ERRORS ' + JSON.stringify(errs, null, 1) : 'ERRORS []');
  console.log(fails ? fails + ' of ' + n + ' FAILED' : 'ALL ' + n + ' PASS');
  await b.close();
  process.exit(fails || errs.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
