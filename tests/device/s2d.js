/* Stage 2 checks, part D: the fixes that came out of the review */
const { chromium } = require('playwright');
const URL = 'http://localhost:8262/index.html';
let fails = 0;
const ok = (name, cond, extra) => { if (!cond) { fails++; } console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra !== undefined && !cond ? '  -> ' + JSON.stringify(extra) : '')); };

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const mk = async (w, h, pct, useClock) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block' });
    const page = await ctx.newPage();
    page.setDefaultTimeout(3000);
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') { errors.push(m.text()); } });
    if (pct) { await page.addInitScript(x => { const set = () => { if (document.documentElement) { document.documentElement.style.fontSize = x + '%'; } }; set(); new MutationObserver(set).observe(document, { childList: true }); }, pct); }
    if (useClock) { await page.clock.install({ time: new Date('2027-01-05T08:00:00') }); }
    const wait = ms => useClock ? page.clock.runFor(ms) : page.waitForTimeout(ms);
    const seed = async (st, hash) => {
      await page.goto(URL);
      await page.evaluate(s => { localStorage.clear(); if (s) { localStorage.setItem('rounds262', JSON.stringify(s)); } }, st);
      await page.goto('about:blank');
      await page.goto(URL + (hash || ''));
      await wait(300);
    };
    const st = () => page.evaluate(() => JSON.parse(localStorage.getItem('rounds262')));
    const txt = async sel => (await page.locator(sel).allInnerTexts()).map(s => s.replace(/\s+/g, ' ').trim()).join(' | ');
    const act = async (a, extra) => { await page.locator('[data-act="' + a + '"]' + (extra || '')).first().click(); await wait(150); };
    const nav = async h => { await page.evaluate(x => { location.hash = x; }, h); await wait(300); };
    /* Is the message on screen, and is the focus on screen (or on the message)? */
    const seen = () => page.evaluate(() => {
      const n = document.querySelector('#main [data-msg]'), a = document.activeElement, foot = document.querySelector('#main .sticky-foot');
      const lim = innerHeight - (foot ? foot.offsetHeight : 0) + 1;
      const inV = e => { const r = e.getBoundingClientRect(); return r.top >= -2 && r.bottom <= lim; };
      return { note: !!n && inV(n), focus: !!a && a !== document.body && inV(a), onNote: a === n, live: document.querySelector('#live').textContent, text: n ? n.innerText.replace(/\s+/g, ' ').trim() : '' };
    });
    return { ctx, page, wait, seed, st, txt, act, nav, seen };
  };
  const base = more => Object.assign({ v: 3, settings: { dumbbells: [4, 5, 6, 7, 8], hasChair: true, easyAfterChemo: false, helpline: '', sound: true } }, more || {});

  /* ---- A. Round timer on a small phone: safety button within reach, stop keeps what was done ---- */
  let T = await mk(375, 667, 0, true);
  let { page, seed, st, txt, act, wait, nav, seen } = T;
  await seed(base(), '#/session/2027-01-05');
  await act('rounds');
  ok('X on the round timer is labelled Close', (await page.locator('#tool .tool-x').getAttribute('aria-label')) === 'Close');
  await act('rt-go');
  let pos = await page.evaluate(() => { const b = document.querySelector('#tool [data-act="not-right"]'), g = document.querySelector('#rnd-go'), r = b.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, afterGo: r.top >= g.getBoundingClientRect().bottom, beforeSkip: r.bottom <= document.querySelector('#rnd-skip').getBoundingClientRect().top, ih: innerHeight }; });
  ok('safety button sits under Pause, above Skip', pos.afterGo && pos.beforeSkip, pos);
  ok('safety button is on screen on a 375 x 667 phone while the timer runs', pos.bottom <= pos.ih, pos);
  await wait(10300);
  ok('round start stays written up: Round 1: go', (await txt('#rnd-cue')) === 'Round 1: go', await txt('#rnd-cue'));
  ok('no warning style on the start cue', !(await page.evaluate(() => document.querySelector('#rnd').classList.contains('warn'))));
  await wait(6000);
  ok('start cue clears after a few seconds', (await txt('#rnd-cue')) === '', await txt('#rnd-cue'));
  await wait(104500);
  ok('warning cue and style in the last 10 seconds', (await txt('#rnd-cue')) === '10 seconds left' && await page.evaluate(() => document.querySelector('#rnd').classList.contains('warn')), await txt('#rnd-cue'));
  await wait(11000);
  ok('rest begins with its cue', (await page.evaluate(() => document.querySelector('#rnd').dataset.seg)) === 'rest' && (await txt('#rnd-cue')) === 'Rest', await txt('#rnd-cue'));
  await act('not-right', ':not([inert] *)');
  await page.locator('#tool [data-act="not-right"]').count();
  ok('safety card open, timer paused', (await txt('#tool-t')) === "Something's not right" && (await txt('#tool')).includes('Timer paused'));
  ok('X on the safety card is labelled Close', (await page.locator('#tool .tool-x').getAttribute('aria-label')) === 'Close');
  await act('tool-ok');
  ok('stop tool open', (await txt('#tool-t')) === 'Stopped early');
  await act('tool-x');
  ok('X in the stop tool steps back to the safety card', (await txt('#tool-t')) === "Something's not right" && (await txt('#tool')).includes('Timer paused'), await txt('#tool-t'));
  ok('nothing logged by stepping back', !((await st()).safety || []).length);
  await act('help-add');
  ok('helpline tool open from the card', (await txt('#tool-t')) === 'Chemo helpline');
  await page.keyboard.press('Escape'); await wait(150);
  ok('Escape in the helpline tool steps back to the card', (await txt('#tool-t')) === "Something's not right", await txt('#tool-t'));
  await act('tool-ok'); await act('tool-ok'); await wait(400);
  let s = await st(), L = s.sessions['2027-01-05'];
  ok('stopped session keeps the round that was finished', L.status === 'stopped' && L.ex['bag-rounds'].sets[0].done === true && L.ex['bag-rounds'].sets[0].r === 1, [L.status, L.ex['bag-rounds'].sets[0]]);
  ok('round timer place cleared after banking', !(L.timers && L.timers.bag), L.timers);
  let v = await seen();
  ok('lands on Today with the message on screen', (await page.evaluate(() => location.hash)) === '#/' && v.note && v.text.includes('Stopped and logged'), v);
  ok('the message is announced or holds the focus', v.onNote || v.live.includes('Stopped and logged'), v);
  ok('focus is on screen after stopping', v.focus, v);
  /* safety log: delete one entry */
  await nav('#/settings');
  ok('safety log shows the entry', (await txt('main')).includes('Stopped early'));
  await act('safe-ask');
  ok('delete confirm has a group label', (await page.evaluate(() => { const g = document.querySelector('[role="group"][aria-labelledby="cq"]'), q = document.getElementById('cq'); return !!g && !!q && g.contains(q) && q.textContent === 'Delete this entry from the safety log?' && document.querySelectorAll('#cq').length === 1; })));
  await act('safe-del');
  s = await st(); v = await seen();
  ok('safety log entry deleted', s.safety.length === 0);
  ok('delete message on screen, in the safety log card', v.note && v.text === 'Safety log entry deleted.' && v.focus, v);
  /* a saved session stays saved when stopped from the card */
  await seed(base({ sessions: { '2027-01-05': { kind: 'bag', phase: 'foundation', week: 3, status: 'done', ex: {}, warm: [], timers: {}, effort: 6, breath: 2, note: '' } } }), '#/session/2027-01-05');
  await act('not-right'); await act('tool-ok'); await act('tool-ok'); await wait(400);
  s = await st();
  ok('a saved session stays saved after stop and log', s.sessions['2027-01-05'].status === 'done' && !!s.sessions['2027-01-05'].stop && s.safety.length === 1, s.sessions['2027-01-05'].status);
  /* end screen keeps the safety button */
  await seed(base(), '#/session/2027-01-05');
  await act('rounds'); await act('rt-go'); await wait(11000); await act('tool-ok');
  ok('end screen still has the safety button', await page.evaluate(() => { const b = document.querySelector('#tool [data-act="not-right"]'); return !!b && b.offsetParent !== null; }));
  ok('end early says it once', (await page.evaluate(() => document.querySelector('#tool-live').textContent)) === 'Ended early.', await page.evaluate(() => document.querySelector('#tool-live').textContent));
  await T.ctx.close();

  /* ---- B. Helpline number and plan messages ---- */
  T = await mk(390, 844, 0, false);
  ({ page, seed, st, txt, act, wait, nav, seen } = T);
  await seed(base({ ui: { pretend: '2027-01-18', focus: '2027-01-18', focusOn: '2027-01-18' } }), '#/settings');
  await act('helpline');
  await page.fill('#tl', '12+34'); await act('tool-ok');
  ok('a plus sign in the middle is refused, and the field is marked', (await txt('#tool-t')) === 'Chemo helpline' && (await page.getAttribute('#tl', 'aria-invalid')) === 'true' && (await page.getAttribute('#tl', 'aria-describedby')) === 'tool-hint');
  await page.fill('#tl', '+44 (0)161 496 0000'); await act('tool-ok'); await wait(200);
  v = await seen();
  ok('helpline saved message is announced', v.live.includes('Chemo helpline number saved') || v.onNote, v);
  ok('helpline saved message is on screen with the focus', v.note && v.focus, v);
  await nav('#/session/2027-01-18');
  await act('not-right');
  ok('+44 (0) number dials without the extra 0', (await page.locator('#tool a[href^="tel:+"]').getAttribute('href')) === 'tel:+441614960000', await page.locator('#tool .calls a').evaluateAll(a => a.map(x => x.getAttribute('href'))));
  await act('tool-x');
  await nav('#/plan');
  await act('chemo-add');
  ok('chemo cannot be put on race day', (await page.getAttribute('#dt', 'max')) === '2027-04-17', await page.getAttribute('#dt', 'max'));
  await page.fill('#dt', '2027-02-11'); await act('tool-ok'); await wait(200);
  v = await seen();
  ok('chemo added: announced', v.live.includes('added as a chemo day') || v.onNote, v);
  ok('chemo added: message and focus on screen', v.note && v.focus, v);
  await act('chemo-ask', '[data-iso="2027-02-11"]');
  ok('plan confirm question is tied to its buttons', await page.evaluate(() => { const g = document.querySelector('[role="group"][aria-labelledby="cf-l"]'), l = document.querySelector('#cf-l'); return !!g && !!l && l.textContent.indexOf('Remove the chemo day on') === 0 && g.contains(document.activeElement); }));
  await act('chemo-del', '[data-iso="2027-02-11"]');
  v = await seen();
  ok('chemo removed: message and focus on screen', v.note && v.focus && v.text.includes('removed'), v);
  await act('away-add');
  await page.fill('#dt', '2027-03-20'); await page.fill('#dt2', '2027-03-11'); await act('tool-ok');
  ok('backwards range marks the field', (await page.getAttribute('#dt2', 'aria-invalid')) === 'true');
  await page.fill('#dt2', '2027-03-22'); await act('tool-ok'); await wait(200);
  v = await seen();
  ok('away added: announced, message and focus on screen', (v.live.includes('Away days added') || v.onNote) && v.note && v.focus, v);

  /* ---- C. Two repeats in a row keep the plan sound ---- */
  await seed(base({ ui: { pretend: '2027-03-01', focus: '2027-03-01', focusOn: '2027-03-01' } }), '#/');
  ok('offer is for last week first', (await txt('#offer')).includes('sessions in week 10 were cancelled or not logged'), await txt('#offer'));
  await act('repeat-see'); await act('repeat-yes');
  v = await seen();
  ok('repeat applied: message on screen', v.note && v.text.includes('Week 10 runs again from Monday 1 March'), v);
  ok('no second offer for the same week', (await page.locator('#offer').count()) === 0, await txt('#offer'));
  s = await st(); s.ui.pretend = '2027-03-08'; s.ui.focus = '2027-03-08'; s.ui.focusOn = '2027-03-08';
  await seed(s, '#/');
  ok('next week: offer names the week that was repeated and lost again', (await txt('#offer')).includes('sessions in week 10 were cancelled or not logged'), await txt('#offer'));
  await act('repeat-see');
  const pv = await txt('#offer');
  ok('second preview: week 9 runs again and one more week drops out', pv.includes('Week 10 runs again in the week of Monday 8 March') && pv.includes('Week 15 (Race-specific, long push 180 min) drops out'), pv);
  await act('repeat-yes');
  s = await st();
  ok('two repeats stored as plan weeks', JSON.stringify(s.plan.repeats) === '[10,10]', s.plan.repeats);
  ok('this week is week 9 again', (await txt('#wk')).toLowerCase().includes('week 10, again'), await txt('#wk'));
  const look = async iso => { await page.evaluate(d => { const s2 = JSON.parse(localStorage.getItem('rounds262')); s2.ui.focus = d; localStorage.setItem('rounds262', JSON.stringify(s2)); }, iso); await page.reload(); await wait(300); return txt('#rp-session'); };
  ok('week after is week 11 (90 min)', (await look('2027-03-21')).includes('90 min'), await look('2027-03-21'));
  ok('race day unchanged after two repeats', (await look('2027-04-18')).includes('Race day'));
  ok('retest 2 unchanged after two repeats', (await look('2027-03-12')).includes('Retest 2'));
  await nav('#/plan');
  const pl = await txt('main');
  ok('plan lists both repeats, the past one fixed', (pl.match(/Week 10, again/g) || []).length === 2 && pl.includes('Already done, so it stays') && (await page.locator('[data-act="repeat-undo"]').count()) === 1, pl);
  await act('repeat-undo');
  s = await st(); v = await seen();
  ok('undo removes one repeat only', JSON.stringify(s.plan.repeats) === '[10]', s.plan.repeats);
  ok('undo: message and focus on screen', v.note && v.focus && v.text.includes('Repeat undone'), v);
  /* old slot-based repeats are dropped on upgrade */
  await seed({ v: 2, plan: { repeats: [10] }, ui: { pretend: '2027-03-01' } }, '#/');
  await act('view', '[data-v="history"]').catch(() => {});
  s = await st();
  ok('version 2 repeats are not carried over', !s || !s.plan || s.plan.repeats.length === 0, s && s.plan);

  /* ---- D. Damaged saved data still opens ---- */
  await seed({ v: 3, plan: { ack: null, chemo: null, away: null, cancelled: null, repeats: null }, settings: null, sessions: null, tests: null, safety: null, ui: null }, '#/');
  ok('null fields: Today opens', !(await txt('main')).includes('would not open') && (await page.locator('#rp-session').count()) === 1, (await txt('main')).slice(0, 120));
  await seed({ v: 3, plan: { ack: 7, chemo: ['2027-04-18', '2027-04-15'] }, sessions: { '2027-01-05': { kind: 'toString', phase: 'constructor', status: 'done' } }, ui: { pretend: '2027-04-13', focus: '2027-04-13' } }, '#/');
  ok('odd values: Today opens, chemo on race day dropped', !(await txt('main')).includes('would not open'), (await txt('main')).slice(0, 120));
  await nav('#/plan');
  ok('race day is not listed as a chemo day', !(await txt('main')).includes('Sunday 18 April'), await txt('main'));
  await nav('#/session/2027-01-05');
  ok('a log with a made-up kind does not break its screen', !(await txt('main')).includes('would not open'), (await txt('main')).slice(0, 120));
  await T.ctx.close();

  /* ---- E. Large text on a small phone ---- */
  T = await mk(320, 640, 200, false);
  ({ page, seed, st, txt, act, wait, nav, seen } = T);
  await seed(base({ ui: { pretend: '2027-01-19', focus: '2027-01-19', focusOn: '2027-01-19' } }), '#/session/2027-01-19');
  const pad = await page.evaluate(() => ({ pad: parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom), foot: document.querySelector('.sticky-foot').offsetHeight }));
  ok('scroll padding follows the Save bar height', pad.pad === pad.foot + 12, pad);
  /* tab through the screen: nothing focused may sit under the Save bar */
  let hid = [];
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press('Tab');
    const r = await page.evaluate(() => { const a = document.activeElement, f = document.querySelector('.sticky-foot'); if (!a || a === document.body || f.contains(a)) { return null; } const r2 = a.getBoundingClientRect(), fr = f.getBoundingClientRect(); return r2.bottom > fr.top + 1 && r2.top < innerHeight ? (a.dataset.act || a.tagName) + ' ' + Math.round(r2.top) + '..' + Math.round(r2.bottom) + ' foot ' + Math.round(fr.top) : null; });
    if (r) { hid.push(r); }
  }
  ok('no focused control hidden behind the Save bar at 200% text', hid.length === 0, hid);
  await act('not-right');
  const tl = await page.evaluate(() => { const top = document.querySelector('.tool-top').getBoundingClientRect(), h = document.querySelector('#tool-t').getBoundingClientRect(), okb = document.querySelector('#tool [data-act="tool-ok"]'); return { top: [Math.round(top.top), Math.round(top.bottom)], h: [Math.round(h.top), Math.round(h.bottom)], okH: okb.offsetHeight, okS: okb.scrollHeight }; });
  ok('tool title is not squashed or overlapping at 200% text', tl.h[0] >= tl.top[0] - 1 && tl.h[1] <= tl.top[1] + 1, tl);
  ok('OK button is not squashed at 200% text', tl.okH >= tl.okS - 2, tl);
  await T.ctx.close();

  await browser.close();
  console.log('ERRORS', JSON.stringify(errors));
  console.log(fails ? 'FAILED ' + fails : 'ALL PASS');
})().catch(e => { console.log('CRASH', e.message); process.exit(1); });
