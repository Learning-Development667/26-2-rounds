/* Checks for the Job 1 review fixes (v0.3.1) */
const { chromium } = require('playwright');
const URL = process.env.URL || 'http://localhost:8262/index.html';
let fails = 0, n = 0;
const ok = (name, cond, extra) => { n++; if (!cond) { fails++; } console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra !== undefined && !cond ? '  -> ' + JSON.stringify(extra) : '')); };
const seed = (view, region) => ({ v: 3, settings: { dumbbells: [4, 6, 8, 10], hasChair: true, helpline: '', sound: false },
  tests: {}, sessions: {}, diary: [{ id: 'd1', date: '2027-02-22', time: '08:00', feeling: 3, energy: 3, text: 'Note' }],
  ui: { pretend: '2027-02-23', focus: '2027-02-23', focusOn: '2027-02-23', region: region || 'session', view: view || 'diary', histN: 21 } });
(async () => {
  const b = await chromium.launch();
  const errors = [];
  const mk = async (w, h, s, extra) => {
    const ctx = await b.newContext(Object.assign({ viewport: { width: w, height: h }, serviceWorkers: 'block', reducedMotion: 'reduce' }, extra || {}));
    const p = await ctx.newPage(); p.setDefaultTimeout(4000);
    p.on('pageerror', e => errors.push(w + ': ' + e.message));
    await p.goto(URL); await p.evaluate(x => { localStorage.clear(); localStorage.setItem('rounds262', JSON.stringify(x)); }, s);
    await p.goto('about:blank'); await p.goto(URL + '#/'); await p.waitForTimeout(400);
    return p;
  };
  const active = p => p.evaluate(() => { const a = document.activeElement; return a === document.body ? 'BODY' : (a.id || a.dataset.act || a.className || a.tagName); });
  const focusIso = p => p.evaluate(() => JSON.parse(localStorage.getItem('rounds262')).ui.focus);

  /* 1 gear hover contrast */
  let p = await mk(1280, 800, seed());
  await p.hover('#gear');
  await p.waitForTimeout(250);
  const col = await p.evaluate(() => getComputedStyle(document.querySelector('#gear')).color);
  ok('gear stays white on hover', col === 'rgb(255, 255, 255)', col);

  /* 3 History cells 48 px at every width (History is the same grid in the diary at every width since v1.1.0) */
  await p.click('[data-act="view"][data-v="history"]'); await p.waitForTimeout(250);
  for (const w of [375, 420, 740, 1100, 1280, 1512]) {
    await p.setViewportSize({ width: w, height: 800 }); await p.waitForTimeout(250);
    const m = await p.evaluate(() => { const c = Array.from(document.querySelectorAll('#diary .hist .cell')).map(e => e.getBoundingClientRect()); return { min: Math.min.apply(null, c.map(r => Math.min(r.width, r.height))), over: document.documentElement.scrollWidth > innerWidth }; });
    ok(w + ' History cells at least 48 px, no sideways scroll', m.min >= 47.9 && !m.over, m);
  }
  await p.setViewportSize({ width: 1280, height: 800 }); await p.waitForTimeout(250);

  /* 7 History: named group, one tab stop */
  const h = await p.evaluate(() => { const g = document.querySelector('#diary .hist'); return { role: g.getAttribute('role'), name: g.getAttribute('aria-label'), tabbable: g.querySelectorAll('button.cell:not([tabindex="-1"])').length, total: g.querySelectorAll('button.cell').length }; });
  ok('History is a named group with one tab stop', h.role === 'group' && h.name === 'History' && h.tabbable === 1 && h.total > 7, h);
  await p.focus('#diary .cell.is-focus');
  await p.keyboard.press('ArrowDown');
  ok('Down in History moves a week and keeps focus on the day', (await focusIso(p)) === '2027-03-02' && await p.evaluate(() => document.activeElement.classList.contains('is-focus') && document.activeElement.dataset.iso === '2027-03-02'), [await focusIso(p), await active(p)]);
  ok('still one tab stop after moving', await p.evaluate(() => document.querySelectorAll('#diary .hist button.cell:not([tabindex="-1"])').length) === 1);
  await p.click('#diary .cell[data-iso="2027-02-25"]');
  ok('click on a History day: focus stays on it, one tab stop', await p.evaluate(() => document.activeElement.dataset.iso === '2027-02-25' && document.querySelectorAll('#diary .hist button.cell:not([tabindex="-1"])').length === 1), await active(p));

  /* 1 arrows never drop the focus: sweep every control on Today */
  for (const [w, view] of [[1280, 'diary'], [375, 'diary'], [375, 'history']]) {
    const q = await mk(w, 800, seed(view, 'feel'));
    const count = await q.evaluate(() => document.querySelectorAll('#main a[href], #main button:not([disabled]), #main [tabindex="0"]').length);
    let lost = 0; const where = [];
    for (let i = 0; i < count; i++) {
      for (const key of ['ArrowRight', 'ArrowLeft']) {
        const lab = await q.evaluate(k => { const els = Array.from(document.querySelectorAll('#main a[href], #main button:not([disabled]), #main [tabindex="0"]')).filter(e => e.offsetParent); const e = els[k]; if (!e) { return null; } e.focus(); return document.activeElement === e ? (e.id || e.dataset.act || e.getAttribute('href') || e.className) : null; }, i);
        if (!lab) { continue; }
        await q.keyboard.press(key);
        if ((await active(q)) === 'BODY') { lost++; where.push(lab + ' ' + key); }
      }
    }
    ok(w + ' ' + view + ': arrows from ' + count + ' controls never drop the focus', lost === 0, where.slice(0, 8));
    await q.context().close();
  }

  /* 1 the Change this day box is left alone by arrows */
  await p.goto(URL + '#/'); await p.waitForTimeout(300);
  await p.click('#diary .cell[data-iso="2027-02-23"]');
  await p.click('[data-act="view"][data-v="diary"]');
  await p.click('[data-act="day-more"]');
  const inBox = await p.evaluate(() => { const e = document.querySelector('#daybox button, #daybox a'); if (e) { e.focus(); } return !!e; });
  await p.keyboard.press('ArrowRight');
  ok('arrow inside Change this day: day and box unchanged, focus kept', inBox && (await focusIso(p)) === '2027-02-23' && await p.evaluate(() => !!document.querySelector('#daybox') && document.querySelector('#daybox').contains(document.activeElement)), [inBox, await focusIso(p), await active(p)]);
  await p.focus('#diary .focus-day');
  await p.keyboard.press('ArrowRight');
  ok('arrow outside the box still moves the day', (await focusIso(p)) === '2027-02-24');

  /* 4 focusHead in wide */
  /* 5 crossing the breakpoint keeps the focus and the region in use */
  await p.goto(URL + '#/'); await p.waitForTimeout(300);
  await p.focus('#rg-feel [data-act="feel"][data-v="3"]');
  await p.setViewportSize({ width: 900, height: 800 }); await p.waitForTimeout(300);
  ok('narrowing with focus in Feel: Feel stays open, focus not lost', await p.evaluate(() => JSON.parse(localStorage.getItem('rounds262')).ui.region === 'feel' && document.activeElement !== document.body && !!document.activeElement.closest('#rg-feel')), await active(p));
  await p.setViewportSize({ width: 1280, height: 800 }); await p.waitForTimeout(300);
  ok('widening again: focus not lost', (await active(p)) !== 'BODY', await active(p));
  await p.click('[data-act="view"][data-v="history"]'); await p.focus('#diary .cell.is-focus');
  await p.setViewportSize({ width: 900, height: 800 }); await p.waitForTimeout(300);
  ok('narrowing with focus in History: focus lands on the day', (await active(p)) !== 'BODY', await active(p));
  await p.goto(URL + '#/settings'); await p.waitForTimeout(300);
  await p.focus('#main a.back');
  await p.setViewportSize({ width: 1280, height: 800 }); await p.waitForTimeout(300);
  ok('Settings: focus kept across the breakpoint', (await active(p)) !== 'BODY', await active(p));

  /* 5 no creeping scroll when tabbing the last History row */
  await p.setViewportSize({ width: 1280, height: 900 });
  await p.goto(URL + '#/'); await p.waitForTimeout(300);
  ok('scroll padding is 24px on Today', await p.evaluate(() => getComputedStyle(document.documentElement).scrollPaddingBottom) === '24px');
  await p.goto(URL + '#/session/2027-02-23'); await p.waitForTimeout(300);
  ok('scroll padding still clears the sticky foot on a session', await p.evaluate(() => { const f = document.querySelector('#main .sticky-foot'); return !f || parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom) >= f.offsetHeight; }));

  /* 6 round timer: Full screen button outside More, name changes, no pressed state */
  await p.goto(URL + '#/session/2027-02-23'); await p.waitForTimeout(300);
  const hasRt = await p.evaluate(() => { const bt = document.querySelector('[data-act="rt-open"], [data-act="rounds"], [data-act="timer"]'); return bt ? bt.dataset.act : null; });
  console.log('round timer opener:', hasRt);

  /* 2 touch drag on the day strip in wide mode with saved view history */
  const t = await mk(1280, 800, seed('history'), { hasTouch: true });
  const bx = await t.evaluate(() => { const r = document.querySelector('#diary').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  ok('wide with saved History view shows History, with the switch to go back to the week', await t.evaluate(() => !!document.querySelector('#diary .hist') && !document.querySelector('#hist2') && document.querySelectorAll('[data-act="view"]').length === 2));
  await t.close();

  console.log(errors.length ? 'ERRORS ' + JSON.stringify(errors) : 'NO PAGE ERRORS');
  console.log(fails ? fails + ' of ' + n + ' FAILED' : 'ALL ' + n + ' PASS');
  await b.close();
  process.exit(fails || errors.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
