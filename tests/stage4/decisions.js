/* Stage 3 decisions: dates out of plan.js (and off supporters' phones), laser stops after 5 s, no JustGiving
   live total, default JustGiving page. 8262 = bare copy (no config.js), 8263 = emulator copy. */
const { chromium } = require('playwright');
const lib = require('../kit/lib.js');
const BARE = 'http://localhost:8262/index.html', EMU = 'http://localhost:8263/index.html';
/* The old built-in dates, read from git history at run time so they are never written into a file here */
const OLD = require('../kit/dates.js').oldBuiltIn();
if (!OLD) { console.log('SKIP: this test needs the git history (the old built-in dates are read from it)'); process.exit(0); }
const OLD_CHEMO = OLD.chemo, OLD_AWAY = OLD.away, NC = OLD_CHEMO.length;
const MO3 = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dm = (iso) => +iso.slice(8) + ' ' + MO3[+iso.slice(5, 7) - 1];
const AWAY_DAYS = [OLD_AWAY[0].from, OLD_AWAY[0].to];
let fails = 0, n = 0;
const errs = [], jgCalls = [];
const ok = (name, cond, extra) => { n++; if (!cond) { fails++; console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra).slice(0, 500)); } else { console.log('ok  ', name); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/* A version 4 log exactly as an old copy of the app saved it on a phone that only looked */
const v4 = (extra) => Object.assign({ v: 4, settings: { dumbbells: [], hasChair: false, easyAfterChemo: false, helpline: '', sound: true, jgUrl: '', intro: '', raised: null },
  plan: { chemo: OLD_CHEMO.slice(), away: OLD_AWAY.map((a) => Object.assign({}, a)), cancelled: {}, repeats: [], repeatNo: {}, ack: {} },
  sessions: {}, tests: {}, diary: [], updates: [], pub: {}, stamps: {}, safety: [],
  ui: { region: 'session', view: 'diary', histN: 14, focus: null, focusOn: null, pretend: null, draft: { feeling: null, energy: null, text: '', shared: false, photo: null, alt: '' } } }, extra || {});
(async () => {
  const b = await chromium.launch();
  await lib.clear('demo-rounds');
  const mk = async (init, opt) => {
    const c = await b.newContext(Object.assign({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' }, opt || {}));
    await c.addInitScript((o) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); Object.keys(o).forEach((k) => localStorage.setItem(k, o[k])); } }, init || {});
    const p = await c.newPage(); p.setDefaultTimeout(10000);
    p.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
    p.on('request', (r) => { if (/justgiving\.com/.test(r.url()) && !/\/page\//.test(r.url())) { jgCalls.push(r.url()); } });
    return p;
  };
  const st = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('rounds262')));

  /* ---- 1. dates ---- */
  let p = await mk();
  await p.goto(BARE + '#/plan'); await p.waitForSelector('#main h2');
  let txt = await p.textContent('#main');
  ok('1a a new device starts with no chemo days and no away dates', !OLD_CHEMO.some((d) => txt.includes(d)) && !txt.includes(dm(OLD_AWAY[0].from)), txt.slice(0, 300));
  const src = await (await fetch('http://localhost:8262/content/plan.js')).text();
  ok('1b plan.js holds none of the dates', !OLD_CHEMO.concat(AWAY_DAYS).some((d) => src.includes(d)));
  await p.context().close();

  p = await mk({ rounds262: JSON.stringify(v4()) });
  await p.goto(EMU); await p.waitForFunction(() => /#\/supporters/.test(location.hash), null, { timeout: 10000 }).catch(() => {});
  let s = await st(p);
  ok('1c a supporter phone holding the old starting dates: they are taken off', s.plan.chemo.length === 0 && s.plan.away.length === 0 && s.v >= 5, s.plan);
  ok('1d ...without noting a change, and it is still treated as a supporter phone', Object.keys(s.stamps).length === 0 && /#\/supporters/.test(p.url()), [s.stamps, p.url()]);
  await p.context().close();

  p = await mk({ rounds262: JSON.stringify(v4({ diary: [{ id: 'd1765000000000', date: '2026-12-14', time: '08:00', feeling: 3, energy: 3, text: 'Mine', shared: false }] })) });
  await p.goto(BARE); await p.waitForSelector('#main h2');
  s = await st(p);
  ok('1e Mark\'s device with his log keeps its chemo and away dates', s.plan.chemo.length === NC && s.plan.away.length === 1, s.plan.chemo.length);
  await p.goto(BARE + '#/plan'); await p.waitForSelector('#main h2'); txt = await p.textContent('#main');
  ok('1f ...and the Change the plan screen still lists them', txt.includes(dm(OLD_CHEMO[0])) && txt.includes(dm(OLD_AWAY[0].from)), txt.slice(0, 400));
  await p.context().close();

  p = await mk({ rounds262: JSON.stringify(v4({ settings: { dumbbells: [4, 6], hasChair: true, easyAfterChemo: false, helpline: '', sound: true, jgUrl: '', intro: '', raised: null } })) });
  await p.goto(BARE); await p.waitForSelector('#main h2');
  s = await st(p);
  ok('1g a device with only changed settings keeps them too', s.plan.chemo.length === NC, s.plan.chemo.length);
  await p.context().close();

  const a = await lib.storedAuth();
  p = await mk({ rounds262: JSON.stringify(v4()), 'rounds262.auth': a.json });
  await p.goto(EMU); await p.waitForSelector('#main h2');
  s = await st(p);
  ok('1h a signed-in device keeps them, and they sync to the private copy only', s.plan.chemo.length === NC, s.plan.chemo.length);
  await p.waitForFunction(() => { const m = JSON.parse(localStorage.getItem('rounds262.sync') || '{}'); return m.dirty === false && m.base != null; }, null, { timeout: 20000 });
  const priv = await lib.j(lib.docs('demo-rounds') + '/private/state', null, a.s.idToken);
  const pj = JSON.parse(priv.data.fields.json.stringValue);
  const sum = await lib.j(lib.docs('demo-rounds') + '/public_progress/summary');
  ok('1i the private copy has them', pj.plan.chemo.length === NC && pj.plan.away.length === 1);
  const sj = sum.status === 200 ? JSON.parse(sum.data.fields.json.stringValue) : null, rest = sj ? JSON.stringify(Object.assign({}, sj, { days: [] })) : '';
  ok('1j the public summary has none of them: chemo days in the week strip say only "Rest day"', sj && !/chemo|away/i.test(JSON.stringify(sj)) && !OLD_CHEMO.concat([OLD_AWAY[0].from]).some((d) => rest.includes(d)) && sj.days.filter((d) => OLD_CHEMO.includes(d.d)).every((d) => d.t === 'Rest day'), sj);
  /* a second, empty device signs in: it gets Mark's dates from the private copy */
  const q = await mk({ 'rounds262.auth': (await lib.storedAuth()).json });
  await q.goto(EMU); await q.waitForFunction((n) => { const x = JSON.parse(localStorage.getItem('rounds262') || 'null'); return x && x.plan.chemo.length === n; }, NC, { timeout: 20000 }).catch(() => {});
  s = await st(q);
  ok('1k a new device that signs in gets the dates from the private copy', s && s.plan.chemo.length === NC && s.plan.away.length === 1, s && s.plan);

  /* ---- 3 and 5: JustGiving ---- */
  await p.goto(EMU + '#/settings'); await p.waitForSelector('[data-act="jg-url"]');
  txt = await p.textContent('[data-act="jg-url"]');
  ok('5a Settings shows the main JustGiving page when none is set', /justgiving\.com\/page\/manchestermarathon2027-markbrown/.test(txt) && /main page/.test(txt), txt);
  const g = await mk();
  await g.goto(EMU + '#/supporters'); await g.waitForSelector('a.donate');
  ok('5b the supporter page Donate button opens the main page', (await g.getAttribute('a.donate', 'href')) === 'https://www.justgiving.com/page/manchestermarathon2027-markbrown');
  await p.click('[data-act="jg-url"]'); await p.fill('#fx', 'https://www.justgiving.com/page/someone-else'); await p.keyboard.press('Enter');
  await p.waitForFunction(() => { const m = JSON.parse(localStorage.getItem('rounds262.sync') || '{}'); return m.dirty === false; }, null, { timeout: 20000 });
  await sleep(500);
  await g.reload(); await g.waitForSelector('a.donate');
  await g.waitForFunction(() => /someone-else/.test(document.querySelector('a.donate').href), null, { timeout: 10000 }).catch(() => {});
  ok('5c Mark\'s own page in Settings always wins', /someone-else/.test(await g.getAttribute('a.donate', 'href')), await g.getAttribute('a.donate', 'href'));
  await p.click('[data-act="jg-url"]'); await p.fill('#fx', ''); await p.keyboard.press('Enter');
  await p.waitForSelector('#main [data-msg]');
  ok('5d emptying it goes back to the main page', /main JustGiving page/.test(await p.textContent('#main [data-msg]')) && /manchestermarathon2027-markbrown/.test(await p.textContent('[data-act="jg-url"]')));
  const nb = await mk();
  await nb.goto(BARE + '#/supporters'); await nb.waitForSelector('#main h2');
  ok('5e without config.js the supporter page still has the Donate button', (await nb.getAttribute('a.donate', 'href').catch(() => null)) === 'https://www.justgiving.com/page/manchestermarathon2027-markbrown');
  const csp = await g.evaluate(() => document.querySelector('meta[http-equiv="Content-Security-Policy"]').content);
  ok('3a no JustGiving service in the page rules, and no call to it', !/api\.justgiving/.test(csp) && jgCalls.length === 0, jgCalls);
  const code = await (await fetch('http://localhost:8262/js/scripts.js')).text();
  ok('3b no app ID or live total left in the code', !/justGivingAppId|api\.justgiving|live from JustGiving/.test(code));
  await g.context().close(); await nb.context().close(); await q.context().close(); await p.context().close();

  /* ---- 2. laser ---- */
  const seedMark = v4({ diary: [{ id: 'd1765000000000', date: '2026-12-14', time: '08:00', feeling: 3, energy: 3, text: 'Mine', shared: false }] });
  p = await mk({ rounds262: JSON.stringify(seedMark) });
  const lasers = () => p.evaluate(() => document.getAnimations().filter((x) => x.animationName === 'laser').map((x) => x.playState));
  await p.goto(BARE); await p.waitForSelector('.laser');
  await sleep(1000);
  let L = await lasers();
  ok('2a the laser turns when the screen opens', L.length > 0 && L.every((x) => x === 'running'), L);
  await sleep(4600);
  L = await lasers();
  ok('2b ...and has stopped after 5 seconds', L.length > 0 && L.every((x) => x === 'finished'), L);
  /* something on the screen is drawn again: it must not start over */
  await p.evaluate(() => { const b2 = document.querySelector('[data-act="region"][data-r="progress"]'); if (b2) { b2.click(); } });
  await sleep(300);
  await p.goto(BARE + '#/settings'); await p.waitForSelector('#main h2');
  await p.goto(BARE + '#/'); await p.waitForSelector('.laser'); await sleep(400);
  L = await lasers();
  ok('2c opening the screen again plays it again', L.length > 0 && L.some((x) => x === 'running'), L);
  await sleep(5000);
  L = await lasers();
  ok('2d ...and stops again', L.every((x) => x === 'finished'), L);
  await p.context().close();
  p = await mk({ rounds262: JSON.stringify(seedMark) }, { reducedMotion: 'reduce' });
  await p.goto(BARE); await p.waitForSelector('.laser'); await sleep(300);
  L = await lasers();
  ok('2e with reduced motion the laser does not move at all', L.length === 0, L);
  await p.context().close();

  console.log('ERRORS', JSON.stringify(errs.filter((e) => !/Access is denied for this document/.test(e))));
  const bad = fails || errs.filter((e) => !/Access is denied for this document/.test(e)).length;
  console.log(bad ? fails + ' FAILED of ' + n : 'ALL ' + n + ' PASS');
  await b.close();
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('CRASH', e.stack); process.exit(2); });
