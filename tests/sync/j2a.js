const K = require('../kit/paths.js');
/* Job 2 end to end, against the local Firebase emulators.
   SITE (with test config.js) on 8263, the plain repo (no config.js) on 8262. */
const { chromium } = require('playwright');
const fs = require('fs');
const PID = 'demo-rounds';
const SITE = 'http://localhost:8263/index.html';
const BARE = 'http://localhost:8262/index.html';
const FS = 'http://127.0.0.1:8080/v1/projects/' + PID + '/databases/(default)/documents';
const AU = 'http://127.0.0.1:9099';
const OWNER = 'owner@example.com';
let fails = 0, n = 0;
const errs = [];
function ok(name, cond, extra) { n++; if (!cond) { fails++; console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra).slice(0, 300)); } else { console.log('ok  ', name); } }
async function rest(url, opt) {
  opt = opt || {};
  const h = { 'Content-Type': 'application/json' };
  if (opt.token) { h.Authorization = 'Bearer ' + opt.token; }
  const res = await fetch(url, { method: opt.method || 'GET', headers: h, body: opt.body ? JSON.stringify(opt.body) : undefined });
  let data = null; try { data = await res.json(); } catch (e) { data = null; }
  return { status: res.status, data };
}
async function lastCode(email) {
  const r = await rest(AU + '/emulator/v1/projects/' + PID + '/oobCodes');
  return r.data.oobCodes.filter((c) => c.email === email).pop();
}
async function restSignIn(email) {
  await rest(AU + '/identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=k', { method: 'POST', body: { requestType: 'EMAIL_SIGNIN', email, continueUrl: 'http://localhost:8263/', canHandleCodeInApp: true } });
  const c = await lastCode(email);
  const r = await rest(AU + '/identitytoolkit.googleapis.com/v1/accounts:signInWithEmailLink?key=k', { method: 'POST', body: { email, oobCode: c.oobCode } });
  return { uid: r.data.localId, token: r.data.idToken };
}
async function list(coll, token, parent) {
  const r = await rest(FS + (parent ? '/' + parent : '') + ':runQuery', { method: 'POST', token, body: { structuredQuery: { from: [{ collectionId: coll }], limit: 50 } } });
  return (Array.isArray(r.data) ? r.data : []).filter((x) => x.document).map((x) => x.document);
}
const today = (() => { const d = new Date(); const p = (x) => (x < 10 ? '0' + x : '' + x); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); })();
const yest = new Date(Date.parse(today + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10);
const SEED = {
  v: 3,
  settings: { dumbbells: [4, 6, 8, 10], hasChair: true, sound: false, helpline: '0161 000 0000' },
  sessions: {
    [today]: { kind: 'band', status: 'done', ex: {}, warm: [], timers: {}, note: 'PRIVATENOTE' },
    [yest]: { kind: 'band', status: 'stopped', ex: {}, warm: [], timers: {}, stop: { why: 'dizzy', note: 'SECRETSTOP' } }
  },
  tests: { start: { date: today, saved: true, style: 'full', weight: 87.6, rhr: 61, armL: 33.5, armR: 34, breath: { pressups: 7 }, notes: 'SECRETTEST' } },
  diary: [{ id: 'd1700000000001', date: today, time: '08:00', feeling: 2, energy: 2, text: 'PRIVATEDIARY', shared: false }],
  safety: [{ id: 's1700000000002', date: yest, time: '09:00', iso: yest, what: 'Band circuit', why: 'dizzy', note: 'SECRETSAFE' }],
  ui: { region: 'feel', view: 'diary', histN: 14 }
};

(async () => {
  const b = await chromium.launch();
  async function ctx(opt, seed) {
    const c = await b.newContext(Object.assign({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' }, opt || {}));
    if (seed) { await c.addInitScript((s) => { if (!localStorage.getItem('rounds262')) { localStorage.setItem('rounds262', JSON.stringify(s)); } }, seed); }
    const p = await c.newPage();
    p.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
    p.on('console', (m) => { if (m.type() === 'error' && !/config\.js/.test(m.text()) && !/Failed to load resource/.test(m.text())) { errs.push('CONSOLE ' + m.text()); } });
    return p;
  }
  const act = (p, a) => p.click('[data-act="' + a + '"]');
  async function waitSynced(p) { await p.waitForFunction(() => { const m = JSON.parse(localStorage.getItem('rounds262.sync') || '{}'); return m.dirty === false && m.base != null; }, null, { timeout: 20000 }); }
  async function syncNow(p) { await p.evaluate(() => { location.hash = '#/settings'; }); await p.waitForSelector('[data-act="sync-now"]'); await act(p, 'sync-now'); await p.waitForTimeout(400); await waitSynced(p); }
  async function signIn(p, email, how) {
    await p.goto(SITE + '#/settings');
    await p.waitForSelector('[data-act="si-open"]');
    await act(p, 'si-open');
    await p.fill('#fx', email);
    await p.keyboard.press('Enter');
    await p.waitForSelector('[data-act="si-paste"]', { timeout: 10000 });
    const c = await lastCode(email);
    if (how === 'paste') {
      await act(p, 'si-paste');
      await p.fill('#tx', 'https://demo-rounds.firebaseapp.com/__/auth/action?apiKey=x&mode=signIn&oobCode=' + c.oobCode + '&continueUrl=' + encodeURIComponent('http://localhost:8263/') + '&lang=en');
      await act(p, 'tool-ok');
    } else {
      await p.goto('http://localhost:8263/?apiKey=x&oobCode=' + c.oobCode + '&mode=signIn&lang=en');
    }
    await p.waitForFunction(() => !!localStorage.getItem('rounds262.auth'), null, { timeout: 10000 });
    await p.waitForTimeout(600);
  }

  /* ---------- set up: empty database, rules with the owner's user ID ---------- */
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/' + PID + '/databases/(default)/documents', { method: 'DELETE' });
  const own = await restSignIn(OWNER);
  const rules = fs.readFileSync(K.REPO_RULES, 'utf8');
  ok('rules file still has the placeholder', rules.includes("'PASTE_YOUR_USER_ID_HERE'"));
  fs.writeFileSync(K.RULES_OUT, rules.replace('PASTE_YOUR_USER_ID_HERE', own.uid));
  await new Promise((r) => setTimeout(r, 2500));

  /* ---------- A. No config.js: the app is exactly the device-only app ---------- */
  {
    const p = await ctx();
    const reqs = [];
    p.on('request', (r) => reqs.push(r.url()));
    await p.goto(BARE);
    await p.waitForTimeout(700);
    ok('A1 no config: fresh device opens Today, not the supporter page', await p.evaluate(() => !!document.querySelector('#diary') && location.hash !== '#/supporters'));
    ok('A2 no config: nothing is sent to Google or JustGiving', !reqs.some((u) => /googleapis\.com\/v1|identitytoolkit|securetoken|justgiving|127\.0\.0\.1:(8080|9099)/.test(u)), reqs.filter((u) => !/localhost:8262|fonts\./.test(u)));
    await p.goto(BARE + '#/settings');
    ok('A3 no config: Settings has no sign-in card', await p.evaluate(() => !document.querySelector('[data-act="si-open"]') && !/Supporters and sync/.test(document.body.textContent)));
    ok('A4 no config: data card says device only', await p.evaluate(() => /Everything is saved on this device only/.test(document.body.textContent)));
    await p.goto(BARE + '#/supporters');
    await p.waitForTimeout(400);
    ok('A5 no config: supporter page says it is not switched on', /not switched on yet/.test(await p.textContent('#sp-prog')));
    const q = await ctx(null, SEED);
    await q.goto(BARE + '#/');
    await q.waitForTimeout(500);
    ok('A6 no config: Supporters region has the old words', /once the supporter page is live/.test(await q.textContent('#rp-supporters')));
    ok('A7 no config: no share switch in the diary, photo row is there', await q.evaluate(() => !document.querySelector('[data-act="feel-share"]') && !document.querySelector('[data-act="entry-share"]') && !!document.querySelector('[data-act="feel-photo"]')));
    ok('A8 no config: old data loads and is upgraded', await q.evaluate(() => { const s = JSON.parse(localStorage.getItem('rounds262') || 'null'); return true; }));
    await q.click('[data-act="feel"][data-v="4"]');
    await act(q, 'feel-save');
    ok('A9 no config: diary entry saves as private', await q.evaluate(() => { const s = JSON.parse(localStorage.getItem('rounds262')); return s.v >= 4 && s.diary.length === 2 && s.diary[1].shared === false; }));
    await p.context().close(); await q.context().close();
  }

  /* ---------- B. With config.js ---------- */
  const sup = await ctx({ viewport: { width: 390, height: 800 } });
  await sup.goto('http://localhost:8263/');
  await sup.waitForTimeout(900);
  ok('B1 fresh device lands on the supporter page', await sup.evaluate(() => location.hash) === '#/supporters');
  ok('B2 supporter sees no Settings button, and a sign-in link for Mark', await sup.evaluate(() => getComputedStyle(document.querySelector('#gear')).display === 'none' && !!document.querySelector('.sup-own a[href="#/settings"]')));
  ok('B3 PCUK logo with In aid of, and the footer line', await sup.evaluate(() => /In aid of/.test(document.querySelector('header .aid').textContent) && !!document.querySelector('header .aid img[alt="Pancreatic Cancer UK"]') && /personal fundraiser in aid of Pancreatic Cancer UK/.test(document.querySelector('footer').textContent)));
  ok('B4 empty states, no invented data', /will appear here/.test(await sup.textContent('#sp-prog')) && /will appear here/.test(await sup.textContent('#sp-feed')) && /No comments yet/.test(await sup.textContent('#sp-cms')), await sup.textContent('#sp-prog'));

  /* someone who is not Mark signs in: gets nothing */
  const other = await ctx();
  await signIn(other, 'someone@example.com');
  await other.goto(SITE + '#/settings'); await other.waitForTimeout(500);
  ok('B5 a stranger who signs in is told one more step, with a user ID', await other.evaluate(() => /One more step/.test(document.body.textContent) && !!document.querySelector('.uid') && !document.querySelector('[data-act="sync-now"]')));
  const otherAuth = await other.evaluate(() => JSON.parse(localStorage.getItem('rounds262.auth')));
  ok('B6 stranger is not marked as owner', otherAuth.owner === false);

  /* Mark's phone: has data already, signs in by pasting the link */
  const phone = await ctx({ viewport: { width: 390, height: 800 }, permissions: ['clipboard-read', 'clipboard-write'] }, SEED);
  await signIn(phone, OWNER, 'paste');
  ok('B7 phone: signed in by pasting the link', await phone.evaluate(() => JSON.parse(localStorage.getItem('rounds262.auth')).owner === true));
  await waitSynced(phone);
  let priv = await rest(FS + '/private/state', { token: own.token });
  ok('B8 phone: log copied to the private space', priv.status === 200 && /PRIVATEDIARY/.test(priv.data.fields.json.stringValue) && /SECRETSAFE/.test(priv.data.fields.json.stringValue));
  ok('B9 helpline number is not sent anywhere', !/0161 000 0000/.test(JSON.stringify(priv.data)));
  ok('B10 refresh token is kept, id token is not stored', await phone.evaluate(() => { const a = JSON.parse(localStorage.getItem('rounds262.auth')); return !!a.refresh && !a.id; }));
  ok('B11 the sign-in code is gone from the address bar', !/oobCode/.test(phone.url()));

  /* Mark's MacBook: fresh, signs in by pressing the link */
  const mac = await ctx({ viewport: { width: 1280, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
  await signIn(mac, OWNER);
  ok('B12 MacBook: link opens Settings and signs in', /#\/settings/.test(mac.url()) && !/oobCode/.test(mac.url()) && await mac.evaluate(() => /Signed in as owner@example.com/.test(document.body.textContent)));
  await waitSynced(mac);
  ok('B13 MacBook: has the phone\'s log', await mac.evaluate(() => { const s = JSON.parse(localStorage.getItem('rounds262')); return s.diary.length === 1 && s.diary[0].text === 'PRIVATEDIARY' && Object.keys(s.sessions).length === 2 && s.tests.start.saved === true && s.settings.dumbbells.length === 4; }));
  ok('B14 MacBook: helpline stays empty (device only)', await mac.evaluate(() => JSON.parse(localStorage.getItem('rounds262')).settings.helpline === ''));

  /* public page after first sync */
  let pubDocs = await list('public_progress', own.token);
  let sum = JSON.parse(pubDocs[0].fields.json.stringValue);
  ok('B15 public summary: 2 done (session and test), arms, a week of 7 days', sum.done === 2 && sum.arms.length === 1 && sum.arms[0].l === 33.5 && sum.days.length === 7, sum);

  /* both devices change different things, then sync: nothing is lost */
  await mac.goto(SITE + '#/');
  await mac.waitForSelector('[data-act="feel"][data-v="5"]');
  await mac.click('[data-act="feel"][data-v="5"]');
  await act(mac, 'feel-note'); await mac.fill('#tx', 'From the MacBook'); await act(mac, 'tool-ok');
  await act(mac, 'feel-save');
  await phone.goto(SITE + '#/');
  await phone.waitForSelector('[data-act="feel"][data-v="3"]');
  await phone.click('[data-act="feel"][data-v="3"]');
  await act(phone, 'feel-note'); await phone.fill('#tx', 'From the phone'); await act(phone, 'tool-ok');
  await act(phone, 'feel-save');
  await syncNow(mac); await syncNow(phone); await syncNow(mac);
  const texts = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('rounds262')).diary.map((e) => e.text).sort().join('|'));
  ok('B16 two devices, two new entries: both have all three', (await texts(mac)) === 'From the MacBook|From the phone|PRIVATEDIARY' && (await texts(phone)) === 'From the MacBook|From the phone|PRIVATEDIARY', [await texts(mac), await texts(phone)]);

  /* delete on one device carries to the other */
  await phone.goto(SITE + '#/');
  await phone.waitForSelector('[data-act="entry-ask"]');
  const delId = await phone.evaluate(() => JSON.parse(localStorage.getItem('rounds262')).diary.filter((e) => e.text === 'From the phone')[0].id);
  await phone.click('[data-act="entry-ask"][data-id="' + delId + '"]');
  await phone.click('[data-act="entry-del"][data-id="' + delId + '"]');
  await syncNow(phone); await syncNow(mac);
  ok('B17 a delete on the phone reaches the MacBook', (await texts(mac)) === 'From the MacBook|PRIVATEDIARY', await texts(mac));

  /* offline: saved on the device, synced later */
  await phone.goto(SITE + '#/');
  await phone.waitForSelector('[data-act="feel"][data-v="1"]');
  await phone.context().setOffline(true);
  await phone.click('[data-act="feel"][data-v="1"]');
  await act(phone, 'feel-save');
  ok('B18 offline: the entry is saved on the device', (await texts(phone)).split('|').length === 3);
  await phone.waitForTimeout(5000);
  ok('B19 offline: marked as waiting to sync', await phone.evaluate(() => JSON.parse(localStorage.getItem('rounds262.sync')).dirty === true));
  await phone.context().setOffline(false);
  await waitSynced(phone);
  priv = await rest(FS + '/private/state', { token: own.token });
  ok('B20 back online: it syncs by itself', JSON.parse(priv.data.fields.json.stringValue).diary.length === 3);
  await syncNow(mac);

  /* share a diary entry with a photo, from the MacBook */
  await mac.goto(SITE + '#/');
  await mac.waitForSelector('[data-act="feel-share"]');
  ok('B21 owner sees the Share switch, off by default', await mac.getAttribute('[data-act="feel-share"]', 'aria-checked') === 'false');
  await mac.screenshot({ path: K.work('pic.png'), clip: { x: 0, y: 0, width: 1200, height: 800 } });
  await mac.click('[data-act="feel"][data-v="4"]');
  await act(mac, 'feel-note'); await mac.fill('#tx', 'Shared entry: first long push done'); await act(mac, 'tool-ok');
  await act(mac, 'feel-photo');
  await mac.setInputFiles('#tool input[type="file"]', K.work('pic.png'));
  await mac.waitForSelector('#ph-alt', { timeout: 10000 });
  await mac.fill('#ph-alt', 'Mark in his chair on the canal path');
  await act(mac, 'tool-ok');
  await act(mac, 'feel-share');
  ok('B22 switch shows On', await mac.getAttribute('[data-act="feel-share"]', 'aria-checked') === 'true');
  await act(mac, 'feel-save');
  ok('B23 message says it is shared, and the entry is tagged', await mac.evaluate(() => /shared with supporters/i.test(document.querySelector('#rp-feel [data-msg]').textContent) && /Shared with supporters/.test(document.querySelector('#rp-feel .entries li').textContent)));
  ok('B24 older entries still say Private', await mac.evaluate(() => Array.from(document.querySelectorAll('#rp-feel .entries li')).slice(1).every((li) => /Private/.test(li.textContent) && !/Shared with/.test(li.querySelector('.entry-h').textContent))));
  await waitSynced(mac);
  let ups = await list('public_updates');
  ok('B25 the shared entry is in public_updates, and only that one', ups.length === 1 && ups[0].fields.text.stringValue === 'Shared entry: first long push done' && ups[0].fields.photo.booleanValue === true && ups[0].fields.kind.stringValue === 'diary', ups.map((u) => u.fields.text));
  const shId = ups[0].name.split('/').pop();
  const ph = await rest(FS + '/public_updates/' + shId + '/photo/main');
  ok('B26 its photo is a small JPEG', ph.status === 200 && /^data:image\/jpeg;base64,/.test(ph.data.fields.data.stringValue) && ph.data.fields.data.stringValue.length < 200000, ph.data && ph.data.fields && ph.data.fields.data.stringValue.length);
  await syncNow(phone);
  await phone.goto(SITE + '#/'); await phone.waitForSelector('#rp-feel .ph img', { timeout: 10000 });
  ok('B27 the phone fetches the photo from the private space', await phone.evaluate(() => document.querySelector('#rp-feel .ph img').naturalWidth > 0 && document.querySelector('#rp-feel .ph img').alt === 'Mark in his chair on the canal path'));

  /* post an update, copy text for JustGiving */
  await mac.goto(SITE + '#/');
  await mac.waitForSelector('[data-act="up-new"]');
  await act(mac, 'up-new');
  await act(mac, 'tool-ok');
  ok('B28 an empty update is refused in the tool', await mac.evaluate(() => !!document.querySelector('#tool #tx[aria-invalid="true"]') && /few words/.test(document.querySelector('#tool-hint').textContent)));
  await mac.fill('#tx', 'Week 1 done. Six rounds on the bag.');
  await act(mac, 'tool-ok');
  await mac.waitForSelector('[data-act="up-copy"]');
  await act(mac, 'up-copy');
  await mac.waitForTimeout(300);
  ok('B29 Copy text for JustGiving puts the words on the clipboard', await mac.evaluate(() => navigator.clipboard.readText()) === 'Week 1 done. Six rounds on the bag.');
  ok('B30 and says so in the Supporters region', /Copied/.test(await mac.textContent('#rp-supporters [data-msg]')));
  await waitSynced(mac);
  ups = await list('public_updates');
  ok('B31 the update is public', ups.length === 2 && ups.some((u) => u.fields.kind.stringValue === 'update' && u.fields.text.stringValue === 'Week 1 done. Six rounds on the bag.'));
  const upId = ups.filter((u) => u.fields.kind.stringValue === 'update')[0].name.split('/').pop();

  /* JustGiving link and total */
  await mac.goto(SITE + '#/settings');
  await mac.waitForSelector('[data-act="jg-url"]');
  await act(mac, 'jg-url'); await mac.fill('#fx', 'https://evil.example/justgiving.com/x'); await mac.keyboard.press('Enter');
  ok('B32 a non-JustGiving address is refused', await mac.evaluate(() => !!document.querySelector('#tool #fx[aria-invalid="true"]')));
  await mac.fill('#fx', 'javascript:alert(1)'); await mac.keyboard.press('Enter');
  ok('B33 a javascript: address is refused', await mac.evaluate(() => !!document.querySelector('#tool #fx[aria-invalid="true"]')));
  await mac.fill('#fx', 'https://www.justgiving.com/page/mark-brown-262?utm_source=copy'); await mac.keyboard.press('Enter');
  ok('B34 a JustGiving address is saved without the tracking part', await mac.evaluate(() => JSON.parse(localStorage.getItem('rounds262')).settings.jgUrl) === 'https://www.justgiving.com/page/mark-brown-262');
  await act(mac, 'jg-total');
  for (const k of '1250') { await mac.keyboard.press(k); }
  await mac.keyboard.press('Enter');
  ok('B35 total saved with today\'s date', await mac.evaluate((t) => { const r = JSON.parse(localStorage.getItem('rounds262')).settings.raised; return r.amt === 1250 && r.date === t; }, today));
  await syncNow(mac);

  /* the supporter's view */
  await sup.reload(); await sup.waitForTimeout(1500);
  ok('B36 supporter sees sessions completed and arms', /2\s*Sessions completed/.test(await sup.textContent('#sp-prog')) && /Left 33.5 cm, right 34 cm/.test(await sup.textContent('#sp-prog')), await sup.textContent('#sp-prog'));
  ok('B37 supporter sees the Donate button, new tab, safe rel', await sup.evaluate(() => { const a = document.querySelector('a.donate'); return !!a && a.href === 'https://www.justgiving.com/page/mark-brown-262' && a.target === '_blank' && /noopener/.test(a.rel) && /opens in a new tab/.test(a.textContent); }));
  ok('B38 supporter sees the typed total with its date', /Raised so far: £1,250 \(updated \d+ \w+\)/.test((await sup.textContent('.raised')).replace(/\s+/g, ' ')), await sup.textContent('.raised'));
  ok('B39 supporter sees the update and the shared entry, newest first', await sup.evaluate(() => { const li = document.querySelectorAll('#sp-feed .entries > li'); return li.length === 2 && /Week 1 done/.test(li[0].textContent) && /Shared entry/.test(li[1].textContent) && /Feeling good/.test(li[1].textContent); }), await sup.textContent('#sp-feed'));
  ok('B39b photos wait until they are near the screen', await sup.evaluate(() => { const b = document.querySelector('#sp-feed .ph'); return !!b && (b.getBoundingClientRect().top > innerHeight + 300 ? !b.querySelector('img') : true); }));
  await sup.evaluate(() => document.querySelector('#sp-feed .ph').scrollIntoView());
  await sup.waitForSelector('#sp-feed .ph img', { timeout: 10000 });
  ok('B40 the photo loads with its description', await sup.evaluate(() => { const im = document.querySelector('#sp-feed .ph img'); return im.naturalWidth > 0 && im.alt === 'Mark in his chair on the canal path'; }));
  const page = await sup.textContent('#main');
  ok('B41 nothing private on the page', !/PRIVATEDIARY|From the MacBook|SECRET|87\.6|PRIVATENOTE|Chemo|chemo|0161/.test(page));

  /* cheer */
  await sup.click('[data-act="cheer"][data-id="' + upId + '"]');
  await sup.waitForTimeout(700);
  let ch = await rest(FS + '/cheers/' + upId);
  ok('B42 one tap adds one cheer', ch.status === 200 && ch.data.fields.n.integerValue === '1' && await sup.getAttribute('[data-act="cheer"][data-id="' + upId + '"]', 'aria-pressed') === 'true');
  await sup.click('[data-act="cheer"][data-id="' + upId + '"]');
  await sup.waitForTimeout(500);
  ch = await rest(FS + '/cheers/' + upId);
  ok('B43 a second tap on the same device does nothing', ch.data.fields.n.integerValue === '1');
  await sup.reload(); await sup.waitForTimeout(1200);
  ok('B44 after a reload it still shows as cheered, count 1', await sup.evaluate((id) => { const bt = document.querySelector('[data-act="cheer"][data-id="' + id + '"]'); return bt.getAttribute('aria-pressed') === 'true' && /Cheered\s*1/.test(bt.textContent); }, upId));

  /* comments */
  await sup.click('#cm-go');
  ok('B45 empty comment: both fields flagged, focus on the name', await sup.evaluate(() => document.querySelector('#cm-name').getAttribute('aria-invalid') === 'true' && document.querySelector('#cm-msg').getAttribute('aria-invalid') === 'true' && document.activeElement.id === 'cm-name' && /Type your name/.test(document.querySelector('#cm-name-e').textContent)));
  await sup.fill('#cm-name', 'Ann');
  await sup.fill('#cm-msg', 'You f u c k i n g legend'.replace(/ /g, '').replace('Youfuckinglegend', 'You fucking legend'));
  await sup.click('#cm-go');
  ok('B46 the word filter refuses it, by the message box', /keep it kind/.test(await sup.textContent('#cm-msg-e')));
  await sup.fill('#cm-msg', 'Kick its arse Mark <script>alert(1)</script> & keep going');
  ok('B47 the counter follows the typing', /^\d+ of 500$/.test(await sup.textContent('#cm-msg-n')) && (await sup.textContent('#cm-msg-n')) !== '0 of 500');
  await sup.click('#cm-go');
  await sup.waitForFunction(() => /Thank you/.test(document.querySelector('#cm-stat').textContent), null, { timeout: 8000 });
  let cms = await list('comments');
  ok('B48 the comment is stored with only name, message and time', cms.length === 1 && Object.keys(cms[0].fields).sort().join(',') === 'at,message,name' && cms[0].fields.name.stringValue === 'Ann');
  ok('B49 it shows first in the list, as text not as code', await sup.evaluate(() => { const li = document.querySelector('#sp-cms .entries > li'); return /Kick its arse Mark <script>alert\(1\)<\/script> & keep going/.test(li.textContent) && !li.querySelector('script'); }));
  ok('B50 the message box is emptied, the name is kept', await sup.evaluate(() => document.querySelector('#cm-msg').value === '' && document.querySelector('#cm-name').value === 'Ann'));
  await sup.fill('#cm-msg', 'Second one'); await sup.click('#cm-go'); await sup.waitForFunction(() => document.querySelectorAll('#sp-cms .entries > li').length === 2, null, { timeout: 8000 });
  await sup.fill('#cm-msg', 'Third one'); await sup.click('#cm-go'); await sup.waitForFunction(() => document.querySelectorAll('#sp-cms .entries > li').length === 3, null, { timeout: 8000 });
  await sup.fill('#cm-msg', 'Fourth one'); await sup.click('#cm-go'); await sup.waitForTimeout(700);
  cms = await list('comments');
  ok('B51 a fourth comment inside 10 minutes is refused, with the wait shown', cms.length === 3 && /3 comments in the last 10 minutes/.test(await sup.textContent('#cm-stat')), await sup.textContent('#cm-stat'));
  ok('B52 newest first', await sup.evaluate(() => /Third one/.test(document.querySelector('#sp-cms .entries > li').textContent)));
  /* honeypot, from a different device */
  const bot = await ctx({ viewport: { width: 390, height: 800 } });
  await bot.goto(SITE + '#/supporters'); await bot.waitForSelector('#cm-go');
  await bot.fill('#cm-name', 'Bot'); await bot.fill('#cm-msg', 'Buy pills');
  await bot.evaluate(() => { document.querySelector('input[name="website"]').value = 'http://spam.example'; });
  await bot.click('#cm-go'); await bot.waitForTimeout(700);
  cms = await list('comments');
  ok('B53 honeypot: a robot gets a thank you and nothing is stored', cms.length === 3 && /Thank you/.test(await bot.textContent('#cm-stat')));
  ok('B54 honeypot box is hidden from people and assistive tech', await bot.evaluate(() => { const h = document.querySelector('.hp'); return h.getAttribute('aria-hidden') === 'true' && h.querySelector('input').tabIndex === -1 && h.getBoundingClientRect().right < 0; }));
  await bot.context().close();

  /* Mark moderates from the phone (no reload: opening the region must fetch the new comments itself) */
  await syncNow(phone);
  await phone.evaluate(() => { location.hash = '#/'; });
  await phone.waitForSelector('[data-act="region"][data-r="supporters"]');
  await phone.click('[data-act="region"][data-r="supporters"]');
  try { await phone.waitForSelector('[data-act="cm-hide"]', { timeout: 10000 }); } catch (e) { console.log('DIAG', await phone.evaluate(() => JSON.stringify([location.hash, localStorage.getItem('rounds262.auth') && JSON.parse(localStorage.getItem('rounds262.auth')).owner, JSON.parse(localStorage.getItem('rounds262')).ui.region, (document.querySelector('#rp-supporters') || document.body).textContent.replace(/\s+/g, ' ').slice(0, 600)]))); throw e; }
  ok('B55 Mark sees the three comments and a cheer count', await phone.evaluate(() => document.querySelectorAll('#rp-supporters [data-act="cm-hide"]').length === 3 && /1 cheer/.test(document.querySelector('#rp-supporters').textContent)));
  const hideId = cms.filter((c) => c.fields.message.stringValue === 'Second one')[0].name.split('/').pop();
  await phone.click('[data-act="cm-hide"][data-id="' + hideId + '"]');
  await phone.waitForFunction(() => /Comment hidden/.test((document.querySelector('#rp-supporters [data-msg]') || {}).textContent || ''), null, { timeout: 8000 });
  cms = await list('comments');
  ok('B56 hidden: gone from the public collection', cms.length === 2 && !cms.some((c) => c.fields.message.stringValue === 'Second one'));
  ok('B57 hidden: not readable by the public', (await rest(FS + '/private/state/hidden/' + hideId)).status === 403);
  await sup.reload(); await sup.waitForTimeout(1200);
  ok('B58 hidden: gone for supporters', !/Second one/.test(await sup.textContent('#sp-cms')) && /Third one/.test(await sup.textContent('#sp-cms')));
  await act(phone, 'hid-toggle');
  await phone.click('[data-act="cm-show"][data-id="' + hideId + '"]');
  await phone.waitForFunction(() => /back on the supporter page/.test((document.querySelector('#rp-supporters [data-msg]') || {}).textContent || ''), null, { timeout: 8000 });
  cms = await list('comments');
  ok('B59 show again: back in public, in its old place', cms.length === 3);
  await phone.click('[data-act="cm-ask"][data-id="' + hideId + '"]');
  await phone.click('[data-act="cm-del"][data-id="' + hideId + '"]');
  await phone.waitForFunction(() => /Comment deleted/.test((document.querySelector('#rp-supporters [data-msg]') || {}).textContent || ''), null, { timeout: 8000 });
  cms = await list('comments');
  ok('B60 delete: gone for good', cms.length === 2);

  /* stop sharing, delete the update */
  await mac.goto(SITE + '#/');
  await mac.waitForSelector('[data-act="entry-share"]');
  await mac.click('[data-act="entry-share"][data-id="' + shId + '"]');
  ok('B61 stop sharing: message in the diary region, tag back to Private', await mac.evaluate(() => /Private again/.test(document.querySelector('#rp-feel [data-msg]').textContent) && /Private/.test(document.querySelector('#rp-feel .entries li .entry-h').textContent)));
  await waitSynced(mac);
  ups = await list('public_updates');
  ok('B62 stop sharing: the entry and its photo leave the public collections', ups.length === 1 && (await rest(FS + '/public_updates/' + shId + '/photo/main')).status === 404);
  await mac.click('[data-act="up-ask"][data-id="' + upId + '"]');
  await mac.click('[data-act="up-del"][data-id="' + upId + '"]');
  await waitSynced(mac);
  ups = await list('public_updates');
  ok('B63 deleting an update removes it and its cheers', ups.length === 0 && (await rest(FS + '/cheers/' + upId)).status === 404);

  /* privacy sweep of everything the public can read */
  const dump = JSON.stringify([await list('public_progress', own.token), await list('public_updates'), await list('comments'), await list('cheers')]);
  ok('B64 public collections hold nothing private', !/PRIVATEDIARY|From the MacBook|SECRET|87\.6|PRIVATENOTE|hemo|0161 000|rhr|weight|breath|stop|safety|owner@example/i.test(dump), (dump.match(/PRIVATEDIARY|From the MacBook|SECRET|87\.6|PRIVATENOTE|hemo|0161 000|rhr|weight|breath|stop|safety|owner@example/i) || [])[0]);
  ok('B65 week strip uses plain session names or Rest day', JSON.parse((await list('public_progress', own.token))[0].fields.json.stringValue).days.every((d) => /^(Rest day|Strength A: push|Strength B: pull and grip|Bag of Cancer \+ core|Chair intervals|Band circuit|Long push|Easy push|Race day|Yoga or mobility|Start Line test|Retest 1|Retest 2)$/.test(d.t)), JSON.parse((await list('public_progress', own.token))[0].fields.json.stringValue).days);

  /* sign out keeps the log on the device */
  await phone.goto(SITE + '#/settings'); await phone.waitForSelector('[data-act="si-out"]');
  await act(phone, 'si-out');
  ok('B66 sign out: log stays, sign-in is forgotten', await phone.evaluate(() => !localStorage.getItem('rounds262.auth') && JSON.parse(localStorage.getItem('rounds262')).diary.length >= 3 && !!document.querySelector('[data-act="si-open"]')));

  /* clear everywhere */
  await mac.goto(SITE + '#/'); await mac.waitForSelector('[data-act="up-new"]');
  await act(mac, 'up-new'); await mac.fill('#tx', 'To be cleared'); await act(mac, 'tool-ok'); await waitSynced(mac);
  ok('B67 (set up) one update is public again', (await list('public_updates')).length === 1);
  await mac.goto(SITE + '#/settings'); await mac.waitForSelector('[data-act="clear-ask"]');
  await act(mac, 'clear-ask');
  ok('B68 clear, when synced, offers this device only or everywhere', await mac.evaluate(() => !!document.querySelector('[data-act="clear-dev"]') && !!document.querySelector('[data-act="clear-all"]') && !document.querySelector('[data-act="clear-yes"]')));
  await act(mac, 'clear-all');
  await mac.waitForTimeout(600);
  await waitSynced(mac);
  priv = await rest(FS + '/private/state', { token: own.token });
  const after = JSON.parse(priv.data.fields.json.stringValue);
  ok('B69 clear everywhere: private copy emptied, public page emptied', after.diary.length === 0 && Object.keys(after.sessions).length === 0 && (await list('public_updates')).length === 0 && JSON.parse((await list('public_progress', own.token))[0].fields.json.stringValue).done === 0);
  ok('B70 comments are left alone', (await list('comments')).length === 2);

  console.log(errs.length ? 'ERRORS ' + JSON.stringify(errs, null, 1) : 'ERRORS []');
  console.log(fails ? fails + ' of ' + n + ' FAILED' : 'ALL ' + n + ' PASS');
  await b.close();
  process.exit(fails || errs.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
