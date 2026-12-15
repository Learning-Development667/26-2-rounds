const K = require('../kit/paths.js');
/* Stage 4: weight and fuel note, Progress screen charts and tables, CDN failure, milestones and confetti,
   export, weight sync, supporter charts. 8262 = bare copy, 8263 = emulator copy. */
const { chromium } = require('playwright');
const fs = require('fs');
const lib = require('../kit/lib.js');
const M = require('../kit/dates.js');
const BARE = 'http://localhost:8262/index.html', EMU = 'http://localhost:8263/index.html';
const CHART = fs.readFileSync(K.CHART);
const SHOTS = K.work('shots/');
fs.mkdirSync(SHOTS, { recursive: true });
let fails = 0, n = 0;
const errs = [];
const ok = (name, cond, extra) => { n++; if (!cond) { fails++; console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra).slice(0, 600)); } else { console.log('ok  ', name); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const T0 = '2027-02-15';
const add = (iso, k) => new Date(Date.parse(iso + 'T00:00:00Z') + k * 86400000).toISOString().slice(0, 10);
const START = { date: '2026-12-14', saved: true, style: 'full', weight: 90.2, rhr: 62, armL: 33, armR: 32.5, pressups: 12, bench10: 8, shoulder10: 6, row10: 8, curl10: 6, tri10: 5, plank: 45, stroke: 60, bagEffort: 6 };
const RE1 = { date: '2027-01-22', saved: true, style: 'full', weight: 89.6, armL: 33.6, armR: 33.1, pressups: 16, bench10: 10, shoulder10: 7, row10: 10, curl10: 7, tri10: 6, plank: 70, stroke: 75, bagEffort: 7 };
const seedState = (o) => JSON.stringify(Object.assign({ v: 6, settings: { dumbbells: [4, 5, 6, 7, 8, 9, 10, 12], hasChair: true },
  plan: { chemo: M.CHEMO.slice(), away: M.AWAY.slice() }, ui: { pretend: T0, focus: T0, focusOn: T0, region: 'progress' } }, o || {}));
(async () => {
  const b = await chromium.launch();
  await lib.clear('demo-rounds');
  const mk = async (init, opt, cdn) => {
    const c = await b.newContext(Object.assign({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block', acceptDownloads: true }, opt || {}));
    await c.route('https://cdn.jsdelivr.net/**', (r) => cdn === 'down' ? r.abort() : r.fulfill({ status: 200, contentType: 'application/javascript', headers: { 'Access-Control-Allow-Origin': '*' }, body: CHART }));
    await c.addInitScript((o) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); Object.keys(o).forEach((k) => localStorage.setItem(k, o[k])); } }, init || {});
    const p = await c.newPage(); p.setDefaultTimeout(10000);
    p.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
    p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|config\.js/.test(m.text())) { errs.push('CONSOLE ' + m.text()); } });
    return p;
  };
  const st = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('rounds262')));

  /* ---- 1. weight in the Progress region ---- */
  let p = await mk({ rounds262: seedState({ tests: { start: START } }) });
  await p.goto(BARE); await p.waitForSelector('[data-act="wt-log"]');
  ok('1a Progress region has the weight row and the Charts link', !!(await p.$('a.row[href="#/progress"]')) && /Weigh in once a week|Last:/.test(await p.textContent('[data-act="wt-log"]')));
  ok('1b the old "charts will appear here" line has gone', !/Charts for arms, tests and long pushes will appear/.test(await p.textContent('#main')));
  await p.click('[data-act="wt-log"]'); await p.waitForSelector('#tool:not([hidden])');
  await p.keyboard.type('20'); await p.keyboard.press('Enter'); await sleep(200);
  ok('1c a weight under 30 kg is refused in the tool', !!(await p.$('#tool:not([hidden])')) && /too low\. The least is 30\./.test(await p.textContent('#tool')));
  await p.keyboard.press('Backspace'); await p.keyboard.press('Backspace'); await p.keyboard.press('Backspace');
  await p.keyboard.type('89.4'); await p.keyboard.press('Enter');
  await p.waitForSelector('#tool', { state: 'hidden' });
  let s = await st(p);
  ok('1d the weight is saved for today, privately', s.weights[T0] === 89.4 && s.v === 6, s.weights);
  ok('1e the message says it is saved and private', /Weight saved: 89\.4 kg\. Private/.test(await p.textContent('#rg-progress')), await p.textContent('#rg-progress'));
  /* The app keeps the focus on the Weight row when the row and the message both fit on screen, else moves it to the message */
  ok('1e2 the saved message is on screen, and so is the focus (on the message or the Weight row)', await p.evaluate(() => { const m = document.querySelector('#rg-progress [data-msg]'), a = document.activeElement; const r = m.getBoundingClientRect(), q = a.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && (m === a || m.contains(a) || (a.dataset.act === 'wt-log' && q.top >= 0 && q.bottom <= innerHeight)); }));
  ok('1f the row shows the last weight', /Last: 89\.4 kg/.test(await p.textContent('[data-act="wt-log"]')));
  await p.context().close();

  /* ---- 2. fuel note ---- */
  const wDrop = { [add(T0, -14)]: 91, [add(T0, -7)]: 90.4, [T0]: 89.8 };
  p = await mk({ rounds262: seedState({ weights: wDrop }) });
  await p.goto(BARE); await p.waitForSelector('#rg-progress');
  let rt = await p.textContent('#rg-progress');
  ok('2a a 1.2 kg drop in two weeks shows the fuel note in the Progress region', /Down 1\.2 kg since Mon 1 Feb\. Add a 300 to 500 kcal snack a day\. Tell your dietitian if it keeps dropping\./.test(rt), rt.slice(0, 300));
  await p.context().close();
  for (const [name, w] of [['a 0.9 kg drop', { [add(T0, -14)]: 90.7, [T0]: 89.8 }], ['a drop over three weeks', { [add(T0, -21)]: 92, [T0]: 89.8 }], ['an old latest weigh-in', { [add(T0, -30)]: 92, [add(T0, -20)]: 89 }]]) {
    p = await mk({ rounds262: seedState({ weights: w }) });
    await p.goto(BARE); await p.waitForSelector('#rg-progress');
    ok('2b no fuel note for ' + name, !/kcal/.test(await p.textContent('#rg-progress')));
    await p.context().close();
  }

  /* ---- 3. Progress screen ---- */
  const sessions = {};
  sessions['2027-01-10'] = { kind: 'long', status: 'done', ex: {}, warm: [], timers: {}, push: { secs: 1500, miles: 2, route: '', steve: false } };
  sessions['2027-01-17'] = { kind: 'long', status: 'done', ex: {}, warm: [], timers: {}, push: { secs: 2100, miles: null, route: '', steve: true } };
  const full = seedState({ tests: { start: START, retest1: RE1 }, weights: wDrop, sessions, diary: [{ id: 'd1797000000000', date: '2027-02-11', time: '09:00', feeling: 4, energy: 3, text: '=HYPERLINK("http://x","y") felt good, "strong"', shared: false }] });
  fs.writeFileSync(K.work('full.json'), full);
  p = await mk({ rounds262: full });
  await p.goto(BARE + '#/progress'); await p.waitForSelector('canvas[data-chart="wt"]');
  await p.waitForFunction(() => window.Chart && document.querySelectorAll('canvas[data-chart]').length === 4 && [...document.querySelectorAll('canvas[data-chart]')].every((c) => window.Chart.getChart(c)), null, { timeout: 10000 }).catch(() => {});
  const info = await p.evaluate(() => [...document.querySelectorAll('canvas[data-chart]')].map((c) => ({ id: c.dataset.chart, label: c.getAttribute('aria-label'), role: c.getAttribute('role'), drawn: !!(window.Chart && window.Chart.getChart(c)) })));
  ok('3a four charts drawn: arms, tests, long pushes, weight', info.map((x) => x.id).join() === 'arms,tests,long,wt' && info.every((x) => x.drawn), info);
  ok('3b each chart has role img and a summary label', info.every((x) => x.role === 'img' && x.label.length > 30), info.map((x) => x.label));
  ok('3c the labels give the latest numbers', /left 33\.6 cm, right 33\.1 cm/.test(info[0].label) && /89\.8 kg/.test(info[3].label) && /60 of/.test(info[2].label), info.map((x) => x.label));
  ok('3d weight card is marked private and shows the band and fuel note', /Private\. Only you can see this\.[\s\S]*Down 1\.2 kg[\s\S]*88 to 90 kg/.test(await p.textContent('#main')));
  const tb = '[data-act="ch-table"][data-c="arms"]';
  ok('3d2 each table button has its own name, and the legend cannot hide a series', await p.evaluate(() => { const n = [...document.querySelectorAll('[data-act="ch-table"]')].map((b) => b.textContent); return new Set(n).size === n.length && n.length === 4 && window.Chart.defaults.plugins.legend.onClick === null; }));
  ok('3e tables start hidden', await p.$eval('#tb-arms', (e) => e.hidden) && (await p.getAttribute(tb, 'aria-expanded')) === 'false');
  await p.click(tb);
  ok('3f Show as table opens it, says so, and keeps the chart', !(await p.$eval('#tb-arms', (e) => e.hidden)) && (await p.getAttribute(tb, 'aria-expanded')) === 'true' && (await p.textContent(tb)) === 'Hide the table: arm sizes' && await p.evaluate(() => !!window.Chart.getChart(document.querySelector('canvas[data-chart="arms"]'))));
  const armT = await p.textContent('#tb-arms table');
  ok('3g the arms table has every number', /Start Line[\s\S]*33 cm[\s\S]*32\.5 cm[\s\S]*Retest 1[\s\S]*33\.6 cm[\s\S]*33\.1 cm/.test(armT), armT);
  await p.click('[data-act="ch-table"][data-c="long"]');
  const lt = await p.textContent('#tb-long table');
  ok('3h the long push table has plan and pushed minutes, and future weeks', /25 min|35 min/.test(lt) && /Still to come/.test(lt), lt.slice(0, 300));
  await p.click('[data-act="ch-table"][data-c="tests"]');
  const tt = await p.textContent('#tb-tests table');
  ok('3i the tests table has raw values with units', /Press-ups[\s\S]*12 reps[\s\S]*16 reps/.test(tt) && /Resting heart rate/.test(tt), tt.slice(0, 300));
  const counts = await p.evaluate(() => Object.keys(window.Chart.instances).length);
  await p.goto(BARE + '#/'); await p.waitForSelector('#rg-progress');
  await p.goto(BARE + '#/progress'); await p.waitForSelector('canvas[data-chart="wt"]'); await sleep(700);
  await p.evaluate(() => { location.hash = '#/'; }); await sleep(300); await p.evaluate(() => { location.hash = '#/progress'; }); await sleep(900);
  const counts2 = await p.evaluate(() => Object.keys(window.Chart.instances).length);
  ok('3j charts are destroyed before they are drawn again (no build-up)', counts === 4 && counts2 === 4, [counts, counts2]);
  ok('3k open tables stay open after the screen is drawn again', !(await p.$eval('#tb-arms', (e) => e.hidden)));
  await p.screenshot({ path: SHOTS + 'progress-1280.png', fullPage: true });
  /* delete a weigh-in */
  await p.click('[data-act="ch-table"][data-c="wt"]').catch(() => {});
  if (await p.$eval('#tb-wt', (e) => e.hidden)) { await p.click('[data-act="ch-table"][data-c="wt"]'); }
  await p.click('[data-act="wt-ask"][data-d="' + T0 + '"]');
  ok('3l deleting asks first, with the question visible and Keep it focused', /Delete this weigh-in\?/.test(await p.textContent('#tb-wt')) && await p.evaluate(() => document.activeElement.dataset.act === 'wt-keep'));
  await p.click('[data-act="wt-del"][data-d="' + T0 + '"]');
  s = await st(p);
  ok('3m the weigh-in is deleted and the screen says so', !(T0 in s.weights) && /Weight for Mon 15 Feb deleted\./.test(await p.textContent('#main')));
  ok('3n test weights are listed but cannot be deleted here', /From the Start Line/.test(await p.textContent('#tb-wt')));
  await p.setViewportSize({ width: 375, height: 800 }); await sleep(500);
  const sideways = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  ok('3o no sideways scroll on a 375 px phone', !sideways);
  await p.screenshot({ path: SHOTS + 'progress-375.png', fullPage: true });

  /* ---- 4. export ---- */
  await p.setViewportSize({ width: 1280, height: 900 });
  await p.goto(BARE + '#/settings'); await p.waitForSelector('[data-act="exp-json"]');
  let [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-act="exp-json"]')]);
  const js = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
  ok('4a JSON has everything: plan with chemo dates, sessions, tests, diary, weights, safety, helpline field', /26-2-rounds-all-\d{4}-\d\d-\d\d\.json/.test(dl.suggestedFilename()) && js.data.plan.chemo.length === M.CHEMO.length && Object.keys(js.data.sessions).length === 2 && js.data.tests.retest1 && js.data.diary.length === 1 && Object.keys(js.data.weights).length === 2 && Array.isArray(js.data.safety) && 'helpline' in js.data.settings && typeof js.photos === 'object', Object.keys(js.data));
  ok('4b JSON leaves out sync bookkeeping', !('pub' in js.data) && !('stamps' in js.data));
  ok('4c the screen says it is done and to keep it safe', /Done: 26-2-rounds-all-.*keep it safe/.test(await p.textContent('#main')));
  await p.click('[data-act="exp-kind"][data-k="diary"]');
  [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-act="exp-csv"]')]);
  let csv = fs.readFileSync(await dl.path(), 'utf8');
  ok('4d diary CSV: BOM, header, and a formula-looking text made safe', csv.charCodeAt(0) === 0xFEFF && /^﻿Date,Time,Feeling/.test(csv) && /"'=HYPERLINK\(""http:\/\/x"",""y""\) felt good, ""strong"""/.test(csv), csv.slice(0, 300));
  for (const k of ['sessions', 'sets', 'tests', 'weight', 'safety', 'updates']) {
    await p.click('[data-act="exp-kind"][data-k="' + k + '"]');
    [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-act="exp-csv"]')]);
    csv = fs.readFileSync(await dl.path(), 'utf8');
    const lines = csv.trim().split('\r\n');
    const want = { sessions: 3, sets: 1, tests: 20, weight: 4, safety: 1, updates: 1 }[k];
    ok('4e ' + k + ' CSV has a header and its rows', dl.suggestedFilename().startsWith('26-2-rounds-' + k + '-') && lines.length >= want, [k, lines.length, lines.slice(0, 3)]);
  }
  ok('4f the chip shows which table is chosen', (await p.getAttribute('[data-act="exp-kind"][data-k="updates"]', 'aria-pressed')) === 'true' && (await p.getAttribute('[data-act="exp-kind"][data-k="diary"]', 'aria-pressed')) === 'false');
  await p.context().close();

  /* ---- 5. the CDN does not answer ---- */
  p = await mk({ rounds262: full }, null, 'down');
  await p.goto(BARE + '#/progress'); await p.waitForSelector('#main h2');
  await p.waitForFunction(() => /could not load just now/.test(document.querySelector('#main').textContent), null, { timeout: 15000 }).catch(() => {});
  const open = await p.evaluate(() => [...document.querySelectorAll('.ch-tb')].map((x) => !x.hidden));
  ok('5a with no chart library, every table is shown instead, with a plain message', open.length === 4 && open.every(Boolean) && !(await p.$('canvas[data-chart]')) && (await p.$$('[data-act="ch-table"]')).length === 0, open);
  await p.context().close();

  /* ---- 6. milestones ---- */
  const unsavedStart = Object.assign({}, START, { saved: false });
  p = await mk({ rounds262: seedState({ tests: { start: unsavedStart }, ui: { pretend: '2026-12-14', focus: '2026-12-14', focusOn: '2026-12-14', region: 'session' } }) });
  await p.goto(BARE); await p.waitForSelector('#main h2');
  ok('6a nothing is celebrated on opening the app', !(await p.$('canvas.confetti')));
  await p.goto(BARE + '#/test/start'); await p.waitForSelector('[data-act="t-save"]');
  await p.click('[data-act="t-save"]');
  await sleep(150);
  ok('6b saving the first test: confetti, and the message says so', !!(await p.$('canvas.confetti')) && /That is your first session done\./.test(await p.textContent('#main')), await p.textContent('#main [data-msg]').catch(() => ''));
  ok('6c the confetti is hidden from screen readers and cannot be clicked', await p.$eval('canvas.confetti', (c) => c.getAttribute('aria-hidden') === 'true' && getComputedStyle(c).pointerEvents === 'none'));
  await sleep(3000);
  ok('6d the confetti is gone after about 3 seconds', !(await p.$('canvas.confetti')));
  await p.click('[data-act="t-save"]'); await sleep(150);
  ok('6e saving it again does not celebrate twice', !(await p.$('canvas.confetti')));
  s = await st(p);
  ok('6f the milestone is noted on this device only (not in the synced parts)', s.ui.cele && s.ui.cele.seen.first === 1 && !Object.keys(s.stamps || {}).some((k) => /cele/.test(k)));
  await p.context().close();
  p = await mk({ rounds262: seedState({ tests: { start: unsavedStart }, ui: { pretend: '2026-12-14', region: 'session' } }) }, { reducedMotion: 'reduce' });
  await p.goto(BARE + '#/test/start'); await p.waitForSelector('[data-act="t-save"]');
  await p.click('[data-act="t-save"]'); await sleep(150);
  ok('6g with reduced motion: no confetti, but the message still says it', !(await p.$('canvas.confetti')) && /first session done/.test(await p.textContent('#main')));
  await p.context().close();
  const raceDev = async (ui, real) => { const q = await mk({ rounds262: seedState({ tests: { start: START }, ui: Object.assign({ pretend: null, region: 'session' }, ui) }) }); if (real) { await q.context().clock.setFixedTime(new Date('2027-04-18T09:00:00')); } await q.goto(BARE); await q.waitForSelector('#main h2'); await sleep(200); return q; };
  p = await raceDev({}, true);
  ok('6h race day on a device that had nothing celebrated yet: quiet the first time (old achievements are not replayed)', !(await p.$('canvas.confetti')));
  await p.context().close();
  p = await raceDev({ cele: { seen: { first: 1 }, best: 0 } }, true);
  ok('6i race day: confetti once', !!(await p.$('canvas.confetti')));
  await p.context().close();
  p = await raceDev({ pretend: '2027-04-18', cele: { seen: { first: 1 }, best: 0 } }, false);
  s = await st(p);
  ok('6j looking at race day with Try another day: no confetti, and race day is not used up', !(await p.$('canvas.confetti')) && !s.ui.cele.seen.race);
  await p.context().close();

  /* ---- 7. weights sync privately; supporter page charts ---- */
  const a = await lib.storedAuth();
  p = await mk({ rounds262: full, 'rounds262.auth': a.json });
  await p.context().clock.setFixedTime(new Date('2027-02-15T10:00:00Z'));
  await p.goto(EMU); await p.waitForFunction(() => { const m = JSON.parse(localStorage.getItem('rounds262.sync') || '{}'); return m.dirty === false && m.base != null; }, null, { timeout: 20000 });
  const priv = await lib.j(lib.docs('demo-rounds') + '/private/state', null, a.s.idToken);
  const pj = JSON.parse(priv.data.fields.json.stringValue);
  ok('7a weights are in the private copy, schema 6', Object.keys(pj.weights || {}).length === 3 && +priv.data.fields.v.integerValue === 6, pj.weights);
  const sum = await lib.j(lib.docs('demo-rounds') + '/public_progress/summary');
  const sumTxt = sum.data.fields.json.stringValue;
  ok('7b the public summary has no weight or heart rate', !/weight|rhr|89\.8|90\.4|"91"/.test(sumTxt) && /"arms":\[\{/.test(sumTxt), sumTxt.slice(0, 200));
  const q = await mk({ 'rounds262.auth': (await lib.storedAuth()).json });
  await q.context().clock.setFixedTime(new Date('2027-02-15T10:00:00Z'));
  await q.goto(EMU); await q.waitForFunction(() => { const x = JSON.parse(localStorage.getItem('rounds262') || 'null'); return x && x.weights && Object.keys(x.weights).length === 3; }, null, { timeout: 20000 }).catch(() => {});
  s = await st(q);
  ok('7c a second device gets the weights', s && s.weights && Object.keys(s.weights).length === 3);
  ok('7d ...and the milestones from the first device are not celebrated on it', !(await q.$('canvas.confetti')));
  const g = await mk();
  await g.context().clock.setFixedTime(new Date('2027-02-15T10:00:00Z'));
  await g.goto(EMU + '#/supporters'); await g.waitForSelector('canvas[data-chart="sp-arms"]');
  await g.waitForFunction(() => window.Chart && [...document.querySelectorAll('canvas[data-chart]')].every((c) => window.Chart.getChart(c)), null, { timeout: 10000 }).catch(() => {});
  const sp = await g.evaluate(() => [...document.querySelectorAll('canvas[data-chart]')].map((c) => c.dataset.chart + ':' + !!window.Chart.getChart(c)));
  ok('7e supporter page draws the buildings chart and the long push chart', sp.join() === 'sp-long:true,sp-arms:true', sp);
  await g.click('[data-act="ch-table"][data-c="sp-arms"]');
  ok('7e2 the supporter button says it shows a list', /^Hide the list/.test(await g.textContent('[data-act="ch-table"][data-c="sp-arms"]')));
  ok('7f the supporter table shows the arm sizes', /Left 33\.6 cm/.test(await g.textContent('#tb-sp-arms')));
  ok('7g no weight, heart rate or chemo on the supporter page', !/kg|bpm|chemo/i.test(await g.textContent('#main')));
  await g.screenshot({ path: SHOTS + 'supporters-1280.png', fullPage: true });
  await g.context().close(); await q.context().close(); await p.context().close();

  /* ---- 8. release fixes ---- */
  {
    let down = true;
    const c = await b.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
    await c.route('https://cdn.jsdelivr.net/**', (r) => down ? r.abort() : r.fulfill({ status: 200, contentType: 'application/javascript', body: CHART }));
    await c.addInitScript((s) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('rounds262', s); } }, full);
    const q = await c.newPage();
    await q.goto(BARE + '#/progress'); await q.waitForFunction(() => /could not load just now/.test(document.querySelector('#main').textContent), null, { timeout: 15000 }).catch(() => {});
    const tags1 = await q.evaluate(() => document.querySelectorAll('script[src*="jsdelivr"]').length);
    down = false;
    await q.evaluate(() => { location.hash = '#/'; }); await sleep(300); await q.evaluate(() => { location.hash = '#/progress'; });
    await q.waitForFunction(() => window.Chart && document.querySelectorAll('canvas[data-chart]').length === 4, null, { timeout: 10000 }).catch(() => {});
    ok('8a after a failed load, opening the screen again brings the charts back, and the failed script tag is removed', tags1 === 0 && (await q.$$('canvas[data-chart]')).length === 4 && await q.evaluate(() => document.querySelectorAll('script[src*="jsdelivr"]').length === 1), tags1);
    await c.close();
  }
  for (const [who, dates] of [['Mark', true], ['a guest phone', false]]) {
    const c = await b.newContext({ serviceWorkers: 'block' });
    const base = { v: 6, settings: { dumbbells: [4, 6], hasChair: true }, tests: { start: Object.assign({}, START, { date: '2026-12-18' }) }, ui: {} };
    /* a made-up one-day away range on the Tuesday of week 6 */
    if (dates) { base.plan = { chemo: M.CHEMO.slice(), away: [{ from: '2027-01-26', to: '2027-01-26' }] }; }
    const days = {};
    for (const d of ['2027-01-25', '2027-01-26']) {
      const q = await c.newPage(); await q.addInitScript((s) => localStorage.setItem('rounds262', s), JSON.stringify(Object.assign({}, base, { ui: { pretend: d, focus: d, focusOn: d } })));
      await q.goto(BARE); await q.waitForSelector('.hero-t'); days[d] = (await q.textContent('.hero-t')).trim() + ' / ' + (await q.textContent('.hero .eyebrow')).trim(); await q.close();
    }
    const want = dates ? /Bands session/.test(days['2027-01-25']) && /Travel session/.test(days['2027-01-26']) : /Bands session/.test(days['2027-01-25']) && !/Travel/.test(days['2027-01-26']) && !/away|travel/i.test(JSON.stringify(days));
    ok('8b week 6 on ' + who + (dates ? ': bands on Monday, travel on his private away days' : ': a lighter week of band sessions, nothing about being away'), want, days);
    await c.close();
  }
  console.log('ERRORS', JSON.stringify(errs));
  console.log(fails || errs.length ? fails + ' FAILED of ' + n : 'ALL ' + n + ' PASS');
  await b.close();
  process.exit(fails || errs.length ? 1 : 0);
})().catch((e) => { console.log('CRASH', e.stack); process.exit(2); });
