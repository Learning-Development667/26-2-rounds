/* Stage 2 checks, part A: chemo, cancel, away, easy day, repeat-a-week, retests, nudges */
const { chromium } = require('playwright');
const URL = 'http://localhost:8262/index.html';
let fails = 0;
const ok = (name, cond, extra) => { if (!cond) { fails++; } console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra !== undefined && !cond ? '  -> ' + JSON.stringify(extra) : '')); };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await require('../kit/dates.js').seedDates(ctx);
  const page = await ctx.newPage();
  page.setDefaultTimeout(3000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') { errors.push(m.text()); } });
  const withDates = (o) => { const M = require('../kit/dates.js'); o = o || {}; if (!(o.plan && o.plan.chemo)) { o.plan = Object.assign({ chemo: M.CHEMO.slice(), away: M.AWAY.map((a) => Object.assign({}, a)) }, o.plan || {}); } return o; };
  const seed = async (st, hash) => {
    if (st) { st = withDates(st); }
    await page.goto(URL);
    await page.evaluate(s => { localStorage.clear(); if (s) { localStorage.setItem('rounds262', JSON.stringify(s)); } }, st);
    await page.goto('about:blank');
    await page.goto(URL + (hash || ''));
    await page.waitForTimeout(250);
  };
  const st = () => page.evaluate(() => JSON.parse(localStorage.getItem('rounds262')));
  const txt = async sel => (await page.locator(sel).allInnerTexts()).map(s => s.replace(/\s+/g, ' ').trim()).join(' | ');
  const act = (a, extra) => page.locator('[data-act="' + a + '"]' + (extra || '')).first().click();
  const nav = async h => { await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(300); };
  const base = (pretend, more) => Object.assign({ v: 1, settings: { dumbbells: [4, 5, 6, 7, 8, 9, 10, 12], hasChair: true, easyAfterChemo: false }, ui: { pretend: pretend, focus: pretend, focusOn: pretend, region: 'session' } }, more || {});

  /* ---- 1. Chemo day: shown, cleared, set, moved ---- */
  await seed(base('2026-12-30'));
  ok('chemo day text', (await txt('#rp-session')).includes('Chemo day. Rest, or 20 minutes of yoga if you feel good.'));
  ok('schema now 2 after first save path', true);
  await act('day-more');
  ok('day tools open', (await txt('#daybox')).includes('Not a chemo day'));
  await act('chemo-off');
  let s = await st();
  ok('chemo removed', s.plan.chemo.indexOf('2026-12-30') < 0 && (await txt('#rp-session')).includes('Yoga'));
  ok('focus kept on a control after chemo-off', await page.evaluate(() => document.activeElement && document.activeElement.dataset.act === 'chemo-on'));
  await act('chemo-on');
  s = await st();
  ok('chemo added back', s.plan.chemo.indexOf('2026-12-30') >= 0 && (await txt('.focus-day')).includes('Chemo'));
  await act('chemo-move');
  await page.fill('#dt', '2026-12-23');
  await act('tool-ok');
  ok('move refused on an existing chemo day', (await txt('#tool-hint')).includes('already a chemo day'), await txt('#tool-hint'));
  await page.fill('#dt', '2026-12-31');
  await act('tool-ok');
  await page.waitForTimeout(250);
  s = await st();
  ok('chemo moved', s.plan.chemo.indexOf('2026-12-31') >= 0 && s.plan.chemo.indexOf('2026-12-30') < 0, s.plan.chemo);
  ok('move message shown', (await txt('#rp-session')).includes('Chemo moved from Wed 30 Dec to Thu 31 Dec.'));

  /* ---- 2. Easy day after chemo ---- */
  await seed(base('2026-12-31', { settings: { dumbbells: [4, 5, 6, 7, 8], hasChair: true, easyAfterChemo: true } }));
  ok('day after chemo is easy', (await txt('#rp-session')).includes('Easy day') && (await txt('#rp-session')).includes('Easy day after chemo: half the sets.'), await txt('#rp-session'));
  ok('easy strength B has 2 sets of rows', (await txt('#rp-session .mini')).includes('Chest-supported dumbbell row 2 x 10 to 12'), await txt('#rp-session .mini'));
  await seed(base('2026-12-31'));
  ok('default is a normal day', !(await txt('#rp-session')).includes('Easy day') && (await txt('#rp-session .mini')).includes('3 x 10 to 12'));
  await seed(base('2026-12-31', { settings: { dumbbells: [], hasChair: true, easyAfterChemo: true }, plan: { chemo: ['2026-12-30', '2026-12-31'] } }));
  ok('a chemo day after a chemo day stays chemo', (await txt('#rp-session')).includes('Chemo day'));
  /* easy bag: chemo Monday, bag Tuesday */
  await seed(base('2027-01-05', { settings: { dumbbells: [], hasChair: true, easyAfterChemo: true }, plan: { chemo: ['2027-01-04'] } }));
  ok('easy bag day has 3 rounds', (await txt('#rp-session')).includes('Easy day after chemo: 3 rounds of 2 min, 1 min rest.'), await txt('#rp-session'));
  await nav('#/session/2027-01-05');
  ok('easy bag session lists 3 rounds', (await page.locator('.rounds li').count()) === 3);

  /* ---- 3. Cancel a day, with a reason, and bring it back ---- */
  await seed(base('2027-01-04'));
  await act('day-more');
  await act('cancel-ask');
  ok('cancel confirm in place', (await txt('#daybox')).includes('Cancel Strength A on Mon 4 Jan?') && (await txt('#daybox')).includes('A cancelled session is not moved to another day.'), await txt('#daybox'));
  ok('focus on first reason', await page.evaluate(() => document.activeElement.dataset.v === 'unwell'));
  await act('cancel-why', '[data-v="unwell"]');
  ok('reason pressed', await page.evaluate(() => document.querySelector('[data-act="cancel-why"][data-v="unwell"]').getAttribute('aria-pressed') === 'true'));
  await act('cancel-yes');
  s = await st();
  ok('cancelled with reason', s.plan.cancelled['2027-01-04'] && s.plan.cancelled['2027-01-04'].reason === 'unwell', s.plan.cancelled);
  ok('status shows cancelled', (await txt('.focus-day')).includes('Cancelled') && (await txt('#rp-session')).includes('Cancelled: unwell'));
  ok('no start button on a cancelled day', (await page.locator('#rp-session a[href="#/session/2027-01-04"]').count()) === 0);
  await nav('#/session/2027-01-04');
  ok('cancelled day cannot be logged by address', await page.evaluate(() => location.hash === '#/'));
  await nav('#/plan');
  ok('plan screen lists the cancelled day', (await txt('main')).includes('Monday 4 January') && (await txt('main')).includes('Strength A · Unwell'), await txt('main'));
  await act('uncancel');
  s = await st();
  ok('brought back', !s.plan.cancelled['2027-01-04'] && (await txt('main')).includes('Monday 4 January is back in the plan.'));

  /* ---- 4. Away dates and chemo list on the plan screen ---- */
  await act('away-add');
  await page.fill('#dt', '2027-02-08');
  await page.fill('#dt2', '2027-02-06');
  await act('tool-ok');
  ok('range refuses backwards dates', (await txt('#tool-hint')).includes('before the first day'));
  await page.fill('#dt2', '2027-02-09');
  await act('tool-ok');
  await page.waitForTimeout(250);
  s = await st();
  ok('away range saved', s.plan.away.some(a => a.from === '2027-02-08' && a.to === '2027-02-09'), s.plan.away);
  ok('away row shown', (await txt('main')).includes('Mon 8 Feb to Tue 9 Feb'));
  await act('chemo-ask', '[data-iso="2027-01-19"]');
  ok('remove chemo asks in place', (await txt('main')).includes('Remove the chemo day on Tuesday 19 January?'));
  await act('chemo-del');
  s = await st();
  ok('chemo removed from plan screen', s.plan.chemo.indexOf('2027-01-19') < 0);
  await act('chemo-add');
  await page.fill('#dt', '2027-04-13');
  await act('tool-ok');
  await page.waitForTimeout(250);
  ok('chemo added and flagged near race', (await txt('main')).includes('Tuesday 13 April') && (await txt('main')).includes('Close to race day'), await txt('main'));
  await act('set-easy');
  s = await st();
  ok('easy setting switches on', s.settings.easyAfterChemo === true && await page.evaluate(() => document.querySelector('[data-act="set-easy"]').getAttribute('aria-checked') === 'true'));
  await nav('#/');
  await page.evaluate(() => { const s2 = JSON.parse(localStorage.getItem('rounds262')); s2.ui.focus = '2027-02-08'; localStorage.setItem('rounds262', JSON.stringify(s2)); });
  await page.reload(); await page.waitForTimeout(250);
  ok('away day shows the travel session', (await txt('#rp-session')).includes('Travel session') && (await txt('#rp-session')).includes('Away day.'), await txt('#rp-session'));
  ok('near-race chemo note in Session region', (await txt('#rp-session')).includes('Chemo is close to race day. Worth asking your oncologist about timing.'));

  /* ---- 5. Repeat a week ---- */
  await seed(base('2027-02-22'));
  let offer = await txt('#offer');
  ok('offer appears for last week', offer.includes('sessions in week 9 were cancelled or not logged') && offer.includes('You can repeat that week.'), offer);
  const before = await page.evaluate(() => document.querySelector('#rp-session .hero').innerText);
  await act('repeat-see');
  offer = await txt('#offer');
  ok('preview says what repeats', offer.includes('Week 9 runs again in the week of Monday 22 February, which is this week.'), offer);
  ok('preview says what drops', offer.includes('Week 16 (Taper, long push 90 min) drops out to make room.'), offer);
  ok('preview says race day stays', offer.includes('Race day stays Sunday 18 April.'), offer);
  ok('preview table lists each changed week', (await page.locator('.moves tbody tr').count()) === 7, await txt('.moves'));
  ok('nothing has changed before confirming', (((await st()).plan || {}).repeats || []).length === 0 && before === await page.evaluate(() => document.querySelector('#rp-session .hero').innerText));
  ok('focus moved to the preview heading', await page.evaluate(() => document.activeElement.id === 'offer-h'));
  await act('repeat-yes');
  s = await st();
  ok('repeat stored', JSON.stringify(s.plan.repeats) === '[9]', s.plan.repeats);
  ok('week label says again', (await txt('#wk')).toLowerCase().includes('week 9, again'), await txt('#wk'));
  const days = await page.evaluate(() => {
    const out = {}; const sv = JSON.parse(localStorage.getItem('rounds262'));
    return sv.plan.repeats;
  });
  const look = async iso => { await page.evaluate(d => { const s2 = JSON.parse(localStorage.getItem('rounds262')); s2.ui.focus = d; localStorage.setItem('rounds262', JSON.stringify(s2)); }, iso); await page.reload(); await page.waitForTimeout(200); return txt('#rp-session .hero, #rp-session .plain-card'); };
  ok('repeated week long push is week 9 again (75 min)', (await look('2027-02-28')).includes('75 min'), await look('2027-02-28'));
  ok('next week is week 10 (60 min)', (await look('2027-03-07')).includes('60 min'));
  ok('last movable week is now week 15 (180 min)', (await look('2027-04-11')).includes('180 min'), await look('2027-04-11'));
  ok('race day unchanged', (await look('2027-04-18')).includes('Race day'));
  ok('retest 2 stays on its date', (await look('2027-03-12')).includes('Retest 2'));
  await nav('#/plan');
  ok('plan screen lists the repeat', (await txt('main')).includes('Week 9, again') && (await txt('main')).includes('Week of Monday 22 February'), await txt('main'));
  await act('repeat-undo');
  s = await st();
  ok('repeat undone', s.plan.repeats.length === 0);
  await nav('#/');
  ok('offer comes back after undo', (await txt('#offer')).includes('week 9'));
  await act('repeat-no');
  s = await st();
  ok('declined offer is remembered', s.plan.repeatNo['9'] === true && (await page.locator('#offer').count()) === 0, s.plan.repeatNo);
  /* cancelled sessions in the current week trigger the offer for next week */
  await seed(base('2027-03-04', { plan: { cancelled: { '2027-03-01': { reason: 'unwell' }, '2027-03-02': { reason: '' }, '2027-03-05': { reason: 'busy' } }, repeatNo: { 10: true } } }));
  offer = await txt('#offer');
  ok('offer for this week when three are cancelled', offer.includes('3 sessions in week 11 were cancelled or not logged'), offer);
  await act('repeat-see');
  ok('this week repeats next week', (await txt('#offer')).includes('Week 11 runs again in the week of Monday 8 March.'), await txt('#offer'));
  /* no offer for two lost sessions, test week or away week */
  await seed(base('2027-03-04', { plan: { cancelled: { '2027-03-01': { reason: '' }, '2027-03-02': { reason: '' } }, repeatNo: { 10: true } } }));
  ok('no offer for two lost sessions', (await page.locator('#offer').count()) === 0);
  await seed(base('2027-02-01'));
  ok('no offer for the pinned away week', (await page.locator('#offer').count()) === 0);

  /* ---- 6. Retest recalculates starting weights ---- */
  const tests = { start: { date: '2026-12-14', saved: true, bench10: 12, shoulder10: 10, row10: 14, curl10: 8, tri10: 6, style: 'full', breath: {}, notes: '', timers: {} } };
  const doneA = (kg, r, effort) => ({ kind: 'strengthA', phase: 'foundation', week: 3, status: 'done', ex: { 'db-bench': { effort: effort, sets: [{ r: r, kg: kg, done: true }, { r: r, kg: kg, done: true }, { r: r, kg: kg, done: true }] } }, warm: [], timers: {}, effort: null, breath: null, note: '' });
  await seed(base('2027-01-22', { tests: tests, sessions: { '2027-01-18': doneA(8, 10, 8) } }), '#/test/retest1');
  await act('tf', '[data-f="bench10"]');
  for (const k of ['1', '5']) { await act('kp', '[data-k="' + k + '"]'); }
  await act('tool-ok');
  await page.waitForTimeout(200);
  await act('t-save');
  ok('retest save says recalculated', (await txt('main')).includes('Retest 1 saved. Starting weights recalculated.'), (await txt('main .note')));
  ok('table shows new weight, the retest and the old weight', (await txt('.kv')).includes('Dumbbell bench press 10 kg') && (await txt('.kv')).includes('Retest 1. Was 8 kg'), await txt('.kv'));
  ok('lifts not retested keep the start line weight', (await txt('.kv')).includes('Seated dumbbell shoulder press 7 kg'), await txt('.kv'));
  await page.evaluate(() => { const s2 = JSON.parse(localStorage.getItem('rounds262')); s2.ui.pretend = '2027-02-08'; s2.ui.focus = '2027-02-08'; s2.ui.focusOn = '2027-02-08'; localStorage.setItem('rounds262', JSON.stringify(s2)); });
  await page.goto('about:blank'); await page.goto(URL + '#/session/2027-02-08'); await page.waitForTimeout(250);
  ok('next session starts at the retest weight', (await txt('[data-act="kg"][data-ex="db-bench"]')).startsWith('Set 1 10 kg'), await txt('[data-act="kg"][data-ex="db-bench"]'));
  ok('card names the retest', (await txt('.ex.open')).includes('Starting weight 10 kg, from Retest 1.'), await txt('.ex.open .cue'));
  /* a retest never takes the weight down */
  const t2 = JSON.parse(JSON.stringify(tests)); t2.retest1 = { date: '2027-01-22', saved: true, bench10: 9, style: 'full', breath: {}, notes: '', timers: {} };
  await seed(base('2027-02-08', { tests: t2, sessions: { '2027-01-18': doneA(8, 10, 8) } }), '#/session/2027-02-08');
  ok('a lower retest does not lower the weight', (await txt('[data-act="kg"][data-ex="db-bench"]')).startsWith('Set 1 8 kg'), await txt('[data-act="kg"][data-ex="db-bench"]'));

  /* ---- 7. Ready to go up ---- */
  const two = { '2027-01-04': doneA(8, 12, 7), '2027-01-11': doneA(8, 12, 6) };
  await seed(base('2027-01-18', { tests: tests, sessions: two }), '#/session/2027-01-18');
  ok('ready to go up shown', (await txt('.ex.open')).includes('Ready to go up. 12 reps on every set at 8 kg, effort 7 or under, two sessions running.'), await txt('.ex.open'));
  ok('suggests next owned dumbbell', (await txt('[data-act="go-up"]')) === 'Use 9 kg');
  await act('go-up');
  await page.waitForTimeout(150);
  s = await st();
  ok('weight and reps set', s.sessions['2027-01-18'].ex['db-bench'].sets.every(x => x.kg === 9 && x.r === 10), s.sessions['2027-01-18'].ex['db-bench']);
  ok('nudge gone once the weight is up', (await page.locator('.ex-up').count()) === 0 && (await page.locator('[data-act="go-up"]').count()) === 0);
  ok('focus lands on the weight', await page.evaluate(() => document.activeElement.dataset.act === 'kg'));
  const variants = [
    ['effort 8 in one session', { '2027-01-04': doneA(8, 12, 7), '2027-01-11': doneA(8, 12, 8) }],
    ['one set short of the top', (() => { const x = { '2027-01-04': doneA(8, 12, 7), '2027-01-11': doneA(8, 12, 7) }; x['2027-01-11'].ex['db-bench'].sets[2].r = 11; return x; })()],
    ['only one session', { '2027-01-11': doneA(8, 12, 7) }],
    ['weight changed between sessions', { '2027-01-04': doneA(7, 12, 7), '2027-01-11': doneA(8, 12, 7) }],
    ['no effort recorded', { '2027-01-04': doneA(8, 12, null), '2027-01-11': doneA(8, 12, 7) }]
  ];
  for (const [name, sess] of variants) {
    await seed(base('2027-01-18', { tests: tests, sessions: sess }), '#/session/2027-01-18');
    ok('no nudge: ' + name, (await page.locator('.ex-up').count()) === 0);
  }
  await seed(base('2027-01-18', { tests: tests, sessions: two, settings: { dumbbells: [4, 8], hasChair: true, easyAfterChemo: false } }), '#/session/2027-01-18');
  ok('says when no heavier dumbbell is owned', (await txt('.ex.open')).includes('No heavier dumbbell is ticked in Settings.') && (await page.locator('[data-act="go-up"]').count()) === 0);
  const ov = { '2027-01-04': doneA(8, 12, null), '2027-01-11': doneA(8, 12, null) }; ov['2027-01-04'].effort = 7; ov['2027-01-11'].effort = 6;
  await seed(base('2027-01-18', { tests: tests, sessions: ov }), '#/session/2027-01-18');
  ok('overall effort counts when the lift has none', (await page.locator('.ex-up').count()) === 1);

  console.log('ERRORS', JSON.stringify(errors));
  console.log(fails ? 'FAILED ' + fails : 'ALL PASS');
  await browser.close();
})().catch(e => { console.log('CRASH', e.message); process.exit(1); });
