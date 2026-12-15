/* Finding 1 end to end: scenarios (a) to (f). SITE=... node e1.js */
const H = require('./h.js');
const y = H.addDays(H.today, -1), y2 = H.addDays(H.today, -2), y3 = H.addDays(H.today, -3);
const sess = (note) => ({ kind: 'band', status: 'done', ex: {}, warm: [], timers: {}, note });
const de = (id, text) => ({ id, date: y, time: '08:00', feeling: 2, energy: 2, text, shared: false });
const sf = (id, date, note) => ({ id, date, time: '09:00', iso: date, what: 'Band circuit', why: 'dizzy', note });
const old = (o) => Object.assign({ v: 3, settings: {}, plan: {}, sessions: {}, tests: {}, diary: [], ui: {} }, o);
let fails = 0;
function check(name, got, want) { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) { fails++; } console.log((ok ? '  ok   ' : '  FAIL ') + name + (ok ? '' : ' got ' + JSON.stringify(got) + ' want ' + JSON.stringify(want))); }
async function resync(p) {
  const at = ((await p.meta()) || {}).at || 0;
  await p.reload();
  await p.waitForFunction((a) => { const m = JSON.parse(localStorage.getItem('rounds262.sync') || 'null'); return m && m.base != null && !m.dirty && m.at > a; }, at, { timeout: 15000 });
}
async function signInAgain(p) { const a = await H.lib.storedAuth(); await p.evaluate((x) => localStorage.setItem('rounds262.auth', x), a.json); await resync(p); return a; }
const sum = (s) => ({ db: s.settings.dumbbells, chair: s.settings.hasChair, easy: s.settings.easyAfterChemo, sound: s.settings.sound, nChemo: s.plan.chemo.length, away: s.plan.away.length, canc: Object.keys(s.plan.cancelled).sort(), safety: s.safety.map((e) => e.note), sessions: Object.keys(s.sessions).sort(), diary: s.diary.map((e) => e.text) });
const phoneSeed = () => old({ settings: { dumbbells: [4, 6, 8], hasChair: true, easyAfterChemo: true, sound: false, helpline: '0161 000 0000' },
  plan: { chemo: ['2026-12-21', '2027-01-04'], away: [{ from: '2027-02-01', to: '2027-02-02' }], cancelled: { [y]: { reason: 'unwell' } }, repeats: [], repeatNo: {}, ack: {} },
  sessions: { [H.today]: sess('phone') }, diary: [de('d1700000000001', 'hello')], safety: [sf('s1700000000002', y, 'SAFE')] });
const phoneWant = { db: [4, 6, 8], chair: true, easy: true, sound: false, nChemo: 2, away: 1, canc: [y], safety: ['SAFE'], sessions: [H.today], diary: ['hello'] };
(async () => {
  const b = await H.chromium.launch();
  const tok = (await H.lib.signIn(H.lib.OWNER_EMAIL)).idToken;
  const auth = async () => (await H.lib.storedAuth()).json;

  console.log('(a) blank Mac first, then phone with v0.3.2 data');
  await H.lib.clear(H.PID);
  let mac = await H.device(b, { auth: await auth() }); await H.waitSync(mac);
  let phone = await H.device(b, { seed: phoneSeed(), auth: await auth() }); await H.waitSync(phone);
  check('phone keeps everything', sum(await phone.st()), phoneWant);
  check('phone keeps helpline', (await phone.st()).settings.helpline, '0161 000 0000');
  check('cloud has it', sum((await H.remote(tok)).json), phoneWant);
  /* the Mac changes one thing before it has seen the phone's copy: an ordinary merge */
  await mac.goto(H.SITE + '#/settings'); await mac.click('[data-act="db"][data-w="10"]');
  await mac.waitForFunction(() => { const m = JSON.parse(localStorage.getItem('rounds262.sync')); return m && !m.dirty; }, null, { timeout: 15000 });
  await H.sleep(300);
  check('Mac (merge, its newer dumbbells win, the rest from the phone)', sum(await mac.st()), Object.assign({}, phoneWant, { db: [10] }));
  await resync(phone);
  check('phone then takes the Mac change', sum(await phone.st()), Object.assign({}, phoneWant, { db: [10] }));
  await mac.ctx.close(); await phone.ctx.close();

  console.log('(b) phone with old data first, then blank Mac');
  await H.lib.clear(H.PID);
  phone = await H.device(b, { seed: phoneSeed(), auth: await auth() }); await H.waitSync(phone);
  const revB = (await H.remote(tok)).rev;
  mac = await H.device(b, { auth: await auth() }); await H.waitSync(mac);
  check('Mac adopts everything', sum(await mac.st()), phoneWant);
  check('phone unchanged', sum(await phone.st()), phoneWant);
  check('Mac did not need to write the private copy', (await H.remote(tok)).rev, revB);

  console.log('(f) a third device: blank, then one with stale old data of its own');
  let third = await H.device(b, { auth: await auth() }); await H.waitSync(third);
  check('blank third adopts everything', sum(await third.st()), phoneWant);
  await third.ctx.close();
  await mac.goto(H.SITE + '#/settings'); await mac.click('[data-act="db"][data-w="10"]');   /* a dated change in the cloud */
  await mac.waitForFunction(() => { const m = JSON.parse(localStorage.getItem('rounds262.sync')); return m && !m.dirty; }, null, { timeout: 15000 }); await H.sleep(300);
  third = await H.device(b, { seed: old({ settings: { dumbbells: [2] }, sessions: { [y3]: sess('tablet') } }), auth: await auth() }); await H.waitSync(third);
  check('old third: dated cloud dumbbells win, its own session is added', sum(await third.st()), Object.assign({}, phoneWant, { db: [4, 6, 8, 10], sessions: [y3, H.today] }));
  await mac.ctx.close(); await phone.ctx.close(); await third.ctx.close();

  console.log('(c) two devices with real, different old data');
  await H.lib.clear(H.PID);
  const A = old({ settings: { dumbbells: [4, 6], intro: 'from A' }, plan: { cancelled: { [y]: { reason: 'unwell' } } }, sessions: { [y]: sess('A1'), [y2]: sess('A2') }, diary: [de('d1700000000001', 'A')], safety: [sf('s1700000000001', y2, 'A-safe')] });
  const B = old({ settings: { dumbbells: [6, 8], intro: 'from B', hasChair: true }, plan: { cancelled: { [y3]: { reason: 'busy' } } }, sessions: { [y]: sess('B1'), [y3]: sess('B3') }, diary: [de('d1700000000002', 'B')], safety: [sf('s1700000000002', y, 'B-safe')] });
  const dA = await H.device(b, { seed: A, auth: await auth() }); await H.waitSync(dA);
  const dB = await H.device(b, { seed: B, auth: await auth() }); await H.waitSync(dB);
  const wantC = { db: [4, 6, 8], chair: true, easy: false, sound: true, nChemo: (await dA.st()).plan.chemo.length, away: (await dA.st()).plan.away.length, canc: [y3, y], safety: ['A-safe', 'B-safe'], sessions: [y3, y2, y], diary: ['A', 'B'] };
  const sB = await dB.st();
  check('B: lists blended, nothing dropped', sum(sB), wantC);
  check('B: same-day session and intro are the cloud ones', [sB.sessions[y].note, sB.settings.intro], ['A1', 'from A']);
  await resync(dA);
  check('A takes the blend', sum(await dA.st()), wantC);
  check('cloud equals both', sum((await H.remote(tok)).json), wantC);
  await dA.ctx.close(); await dB.ctx.close();

  console.log('(d) sign out, change things, sign in again');
  await H.lib.clear(H.PID);
  const seedD = old({ settings: { dumbbells: [4, 6, 8], hasChair: true }, sessions: { [y]: sess('one'), [y2]: sess('two') }, diary: [de('d1700000000001', 'keep'), de('d1700000000002', 'bin')] });
  const p = await H.device(b, { seed: seedD, auth: await auth(), hash: '#/settings' }); await H.waitSync(p);
  const other = await H.device(b, { auth: await auth() }); await H.waitSync(other);
  await p.click('[data-act="si-out"]');
  await p.click('[data-act="db"][data-w="10"]'); await p.click('[data-act="set-chair"]');
  /* meanwhile the other device changes a different setting and deletes a session */
  await other.goto(H.SITE + '#/settings'); await other.click('[data-act="set-easy"]').catch(() => console.log('  (no set-easy button)'));
  await other.goto(H.SITE + '#/session/' + y2); await other.click('[data-act="log-ask"]'); await other.click('[data-act="log-del"]');
  await other.waitForFunction(() => { const m = JSON.parse(localStorage.getItem('rounds262.sync')); return m && !m.dirty; }, null, { timeout: 15000 }); await H.sleep(300);
  await signInAgain(p);
  const sD = await p.st();
  check('changes made while signed out are kept', [sD.settings.dumbbells, sD.settings.hasChair], [[4, 6, 8, 10], false]);
  check('change made elsewhere is taken', sD.settings.easyAfterChemo, true);
  check('session deleted elsewhere stays deleted', Object.keys(sD.sessions).sort(), [y]);
  check('cloud agrees', [(await H.remote(tok)).json.settings.dumbbells, Object.keys((await H.remote(tok)).json.sessions)], [[4, 6, 8, 10], [y]]);

  console.log('(e) "This device only" clear, then sign in again');
  const before = await H.remote(tok);
  await p.goto(H.SITE + '#/settings');
  await p.click('[data-act="clear-ask"]'); await p.click('[data-act="clear-dev"]');
  check('device is empty and signed out', [Object.keys((await p.st()).sessions).length, await p.evaluate(() => localStorage.getItem('rounds262.auth'))], [0, null]);
  await H.sleep(1500);
  check('cloud untouched by the clear', (await H.remote(tok)).rev, before.rev);
  await signInAgain(p);
  check('device gets the cloud copy back', sum(await p.st()), sum(before.json));
  check('cloud copy not rewritten', (await H.remote(tok)).rev, before.rev);
  check('deleted session not brought back', Object.keys((await H.remote(tok)).json.sessions), [y]);
  await b.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
})().catch((e) => { console.error(e); process.exit(1); });
