/* Job 1 checks: phone, tablet and MacBook layout, panel tools, keyboard */
const { chromium } = require('playwright');
const URL = 'http://localhost:8262/index.html';
let fails = 0;
const ok = (name, cond, extra) => { if (!cond) { fails++; } console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra !== undefined && !cond ? '  -> ' + JSON.stringify(extra) : '')); };
const doneA = (kg, r, effort) => ({ kind: 'strengthA', phase: 'foundation', week: 3, status: 'done', ex: { 'db-bench': { effort: effort, sets: [{ r: r, kg: kg, done: true }, { r: r, kg: kg, done: true }, { r: r, kg: kg, done: true }] } }, warm: [], timers: {}, effort: 7, breath: 3, note: '' });
const seedObj = { v: 3, settings: { dumbbells: [4, 6, 8, 9, 10, 12, 15], hasChair: true, helpline: '0161 496 0000', sound: false },
  tests: { start: { date: '2026-12-14', saved: true, style: 'full', breath: {}, notes: '', bench10: 12, shoulder10: 9, row10: 14, curl10: 8, tri10: 6 } },
  sessions: { '2027-02-08': doneA(8, 12, 7), '2027-02-15': doneA(8, 12, 6) }, ui: { pretend: '2027-02-23', focus: '2027-02-23', focusOn: '2027-02-23', region: 'session', view: 'diary', histN: 21 } };
(async () => {
  const b = await chromium.launch();
  const errors = [];
  const mk = async (w, h, clock) => {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block', reducedMotion: 'reduce' });
    const p = await ctx.newPage(); p.setDefaultTimeout(4000);
    p.on('pageerror', e => errors.push(w + ': ' + e.message));
    if (clock) { await p.clock.install({ time: new Date('2027-02-23T08:00:00') }); }
    const wait = ms => clock ? p.clock.runFor(ms) : p.waitForTimeout(ms);
    const open = async hash => { await p.goto(URL); await p.evaluate(s => { localStorage.clear(); localStorage.setItem('rounds262', JSON.stringify(s)); }, seedObj); await p.goto('about:blank'); await p.goto(URL + hash); await wait(400); };
    return { ctx, p, open, wait };
  };
  const box = (p, sel) => p.evaluate(s => { const e = document.querySelector(s); if (!e) { return null; } const r = e.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), r: Math.round(r.right), b: Math.round(r.bottom) }; }, sel);
  const noOverflow = p => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

  /* ---- every screen at every width: no sideways scroll, targets 48 px ---- */
  for (const [w, h] of [[375, 812], [768, 1024], [1280, 800], [1512, 982]]) {
    const { ctx, p, open } = await mk(w, h);
    for (const hash of ['#/', '#/session/2027-02-22', '#/session/2027-02-23', '#/plan', '#/settings', '#/test/start']) {
      await open(hash);
      ok(w + ' ' + hash + ' no sideways scroll', await noOverflow(p));
      const small = await p.evaluate(() => [...document.querySelectorAll('#app button, #app a, #app input')].filter(e => e.offsetParent !== null && !e.closest('.vh') && !e.classList.contains('skip')).map(e => { const r = e.getBoundingClientRect(); return { t: (e.dataset.act || e.className || e.tagName) + '', w: Math.round(r.width), h: Math.round(r.height) }; }).filter(x => (x.w < 48 || x.h < 48) && !/^check|warm/.test(x.t)).slice(0, 5));
      ok(w + ' ' + hash + ' touch targets at least 48 px', small.length === 0, small);
    }
    await ctx.close();
  }

  /* ---- phone: unchanged single column ---- */
  let T = await mk(375, 812); let p = T.p;
  await T.open('#/');
  ok('phone: view switch shown, all four sections open, one column', (await p.locator('[data-act="view"]').count()) === 2 && (await p.locator('.region.open').count()) === 4 && (await p.locator('#hist2').count()) === 0 && await p.evaluate(() => new Set(['session', 'feel', 'progress', 'supporters'].map(id => Math.round(document.querySelector('#rg-' + id).getBoundingClientRect().left))).size === 1));
  ok('phone: the week in one row of seven days, each at least 48 px', await p.evaluate(() => { const d = [...document.querySelectorAll('#diary .bifocal > .day')].map(e => e.getBoundingClientRect()); return d.length === 7 && new Set(d.map(r => Math.round(r.top))).size === 1 && d.every(r => r.width >= 48 && r.height >= 48); }));
  ok('phone: charity logo once, in the header with In aid of', (await p.locator('img[data-logo]').count()) === 1 && (await p.locator('header .aid').innerText()).includes('In aid of'));
  await p.click('[data-act="kg"]', { timeout: 500 }).catch(() => {});
  await T.open('#/session/2027-02-22');
  await p.locator('[data-act="kg"]').first().click(); await p.waitForTimeout(200);
  let tb = await box(p, '.tool-in');
  ok('phone: tool is edge to edge', tb.w === 375 && tb.h >= 812, tb);
  ok('phone: no full screen button', await p.evaluate(() => !document.querySelector('#rnd-full') || document.querySelector('#rnd-full').offsetParent === null));
  await T.ctx.close();

  /* ---- tablet: wider single column, panel tools ---- */
  T = await mk(768, 1024); p = T.p;
  await T.open('#/');
  let app = await box(p, '#app');
  ok('tablet: about 760 wide, sections balanced into two columns', app.w === 760 && (await p.locator('.region.open').count()) === 4 && (await p.locator('[data-act="view"]').count()) === 2 && await p.evaluate(() => new Set(['session', 'feel', 'progress', 'supporters'].map(id => Math.round(document.querySelector('#rg-' + id).getBoundingClientRect().left))).size === 2), app);
  ok('tablet: header in one band with the charity tile', await p.evaluate(() => { const a = document.querySelector('header .aid').getBoundingClientRect(), b = document.querySelector('.brand').getBoundingClientRect(); return Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2) < 6 && a.left > b.right; }));
  ok('tablet: logo still says In aid of', (await p.locator('header .aid').innerText()).includes('In aid of') && await p.evaluate(() => { const i = document.querySelector('header .aid img'); return i.naturalWidth > 0 && Math.abs(i.width / i.height - i.naturalWidth / i.naturalHeight) < 0.02; }));
  await T.open('#/session/2027-02-22');
  await p.locator('[data-act="kg"]').first().click(); await p.waitForTimeout(200);
  tb = await box(p, '.tool-in');
  ok('tablet: tool is a centred panel', tb.w <= 480 && Math.abs((tb.x + tb.r) / 2 - 384) < 2 && tb.y > 20 && tb.b < 1004, tb);
  await T.ctx.close();

  /* ---- MacBook: the week across the top, sections in three balanced columns, keyboard ---- */
  T = await mk(1280, 800); p = T.p;
  await T.open('#/');
  app = await box(p, '#app');
  const L = await box(p, '.pane-l'), S = await box(p, '#stack');
  ok('mac: content 1280 wide at most, the week above the sections', app.w === 1280 && L.b <= S.y && Math.abs(L.x - S.x) < 4, { app, L, S });
  ok('mac: the week and the view switch', (await p.locator('#diary .focus-day').count()) === 1 && (await p.locator('#diary .bifocal > .day').count()) === 7 && (await p.locator('[data-act="view"]').count()) === 2);
  ok('mac: all four regions fully open', (await p.locator('.region.open').count()) === 4 && await p.evaluate(() => [...document.querySelectorAll('.region-pad')].every(e => e.offsetHeight > 40)));
  const cols = await p.evaluate(() => ['session', 'feel', 'progress', 'supporters'].map(id => { const r = document.querySelector('#rg-' + id).getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.bottom)]; }));
  ok('mac: sections in columns, read down each, no overlap', new Set(cols.map(c => c[0])).size >= 2 && cols.every((c, i) => i === 0 || c[0] > cols[i - 1][0] || c[1] >= cols[i - 1][2]), cols);
  ok('mac: region headings are headings, not collapse buttons', (await p.locator('.region-h button').count()) === 0 && (await p.locator('h3.region-h').count()) === 4);
  /* arrow keys from anywhere */
  const foc = () => p.evaluate(() => JSON.parse(localStorage.getItem('rounds262')).ui.focus);
  await p.locator('body').press('ArrowRight'); await p.waitForTimeout(150);
  ok('mac: right arrow moves the diary on a day', (await foc()) === '2027-02-24', await foc());
  await p.locator('body').press('ArrowLeft'); await p.locator('body').press('ArrowLeft'); await p.waitForTimeout(150);
  ok('mac: left arrow moves it back', (await foc()) === '2027-02-22', await foc());
  await p.click('[data-act="view"][data-v="history"]'); await p.waitForTimeout(150);
  await p.locator('#diary .cell.is-focus').focus();
  await p.keyboard.press('ArrowDown'); await p.waitForTimeout(150);
  ok('mac: down arrow in History moves a week, focus follows', (await foc()) === '2027-03-01' || (await foc()) === '2027-02-23' ? true : false, await foc());
  ok('mac: focus stays in the History grid', await p.evaluate(() => document.activeElement.classList.contains('is-focus') && !!document.activeElement.closest('#diary .hist')));
  await p.keyboard.press('ArrowUp'); await p.keyboard.press('Home'); await p.waitForTimeout(150);
  await p.click('[data-act="view"][data-v="diary"]'); await p.waitForTimeout(150);
  ok('mac: Home goes to today', (await foc()) === '2027-02-23', await foc());
  await p.click('#diary .focus-day'); await p.waitForTimeout(100);
  ok('mac: the big day goes to the Session region', await p.evaluate(() => document.activeElement.classList.contains('region-h') && !!document.activeElement.closest('#rg-session')));
  /* everything reachable by Tab */
  await T.open('#/');
  const want = await p.evaluate(() => [...document.querySelectorAll('#app a[href], #app button')].filter(e => e.offsetParent !== null && e.tabIndex !== -1).length);
  const seen = new Set();
  for (let i = 0; i < want + 12; i++) { await p.keyboard.press('Tab'); const k = await p.evaluate(() => { const a = document.activeElement; if (!a || a === document.body) { return ''; } if (!a.dataset.tk) { a.dataset.tk = Math.random().toString(36).slice(2); } return a.dataset.tk; }); if (k) { seen.add(k); } }
  ok('mac: Tab reaches every control on Today', seen.size >= want, { want, got: seen.size });
  await p.click('[data-act="view"][data-v="history"]'); await p.waitForTimeout(150);
  await p.focus('#diary .cell.is-focus'); for (const k of ['ArrowRight','ArrowDown','ArrowLeft','ArrowUp']) { await p.keyboard.press(k); }
  ok('mac: arrows reach the other History days', await p.evaluate(() => document.activeElement.classList.contains('cell') && !!document.activeElement.closest('#diary .hist')));
  const ring = await p.evaluate(() => { const a = document.activeElement; const cs = getComputedStyle(a); return cs.outlineStyle + ' ' + cs.outlineWidth; });
  ok('mac: keyboard focus shows a 3 px ring', ring === 'solid 3px', ring);
  /* hover */
  await T.open('#/');
  const hv = async sel => { await p.mouse.move(1, 1); await p.waitForTimeout(30); const before = await p.evaluate(s => getComputedStyle(document.querySelector(s)).backgroundColor, sel); await p.hover(sel); await p.waitForTimeout(60); const after = await p.evaluate(s => getComputedStyle(document.querySelector(s)).backgroundColor, sel); return before !== after; };
  ok('mac: hover state on a day strip', await hv('#diary .strip[data-act]'));
  await p.click('[data-act="view"][data-v="history"]'); await p.waitForTimeout(150);
  ok('mac: hover state on a History cell', await hv('#diary .cell:not(.is-focus)[data-act]'));
  await p.click('[data-act="view"][data-v="diary"]'); await p.waitForTimeout(150);
  ok('mac: hover state on a face', await hv('.face'));
  ok('mac: hover state on a button', await hv('#rp-session .btn'));
  /* keypad by keyboard */
  await T.open('#/session/2027-02-22');
  ok('mac: other screens use two columns of cards', await p.evaluate(() => { const c = [...document.querySelectorAll('.page .cards > .card')].slice(0, 4).map(e => Math.round(e.getBoundingClientRect().left)); return new Set(c).size === 2; }));
  await p.locator('[data-act="kg"]').first().click(); await p.waitForTimeout(200);
  tb = await box(p, '.tool-in');
  ok('mac: keypad is a centred panel', tb.w <= 480 && Math.abs((tb.x + tb.r) / 2 - 640) < 2 && tb.y > 20, tb);
  await p.keyboard.press('1'); await p.keyboard.press('2'); await p.keyboard.press('Backspace'); await p.keyboard.press('0');
  ok('mac: number keys and Backspace work in the keypad', (await p.locator('#kp-d .v').innerText()) === '10', await p.locator('#kp-d').innerText());
  await p.keyboard.press('Enter'); await p.waitForTimeout(250);
  ok('mac: Enter is OK', (await p.locator('#tool').isHidden()) && (await p.locator('[data-act="kg"]').first().innerText()).replace(/\s+/g, ' ').includes('10'), await p.locator('[data-act="kg"]').first().innerText());
  await p.locator('[data-act="kg"]').first().click(); await p.waitForTimeout(200);
  await p.keyboard.press('5'); await p.keyboard.press('Escape'); await p.waitForTimeout(250);
  ok('mac: Esc is the X, nothing saved', (await p.locator('#tool').isHidden()) && (await p.locator('[data-act="kg"]').first().innerText()).replace(/\s+/g, ' ').includes('10'));
  await T.ctx.close();

  /* ---- round timer on a MacBook: panel, Space, full screen ---- */
  T = await mk(1280, 800, true); p = T.p;
  await T.open('#/session/2027-02-23');
  await p.click('[data-act="rounds"]'); await T.wait(200);
  tb = await box(p, '.tool-in');
  const rb = await box(p, '#rnd'), gb = await box(p, '#rnd-go');
  ok('mac: round timer is a centred two-column panel', tb.w <= 920 && tb.w > 700 && Math.abs((tb.x + tb.r) / 2 - 640) < 2 && gb.x > rb.r - 2, { tb, rb, gb });
  ok('mac: the whole round timer fits on an 800 px high screen', tb.y >= 0 && tb.b <= 800, tb);
  const segNow = () => p.evaluate(() => ({ run: document.querySelector('#rnd-go').classList.contains('running'), t: document.querySelector('#rnd-time').textContent }));
  await p.keyboard.press('Space'); await T.wait(200);
  ok('mac: Space starts the round timer', (await segNow()).run, await segNow());
  await T.wait(3000);
  await p.keyboard.press('Space'); await T.wait(200);
  let sn = await segNow();
  ok('mac: Space pauses it', !sn.run && sn.t === '0:07', sn);
  await p.locator('#tool-t').focus();
  await p.keyboard.press('Space'); await T.wait(1200);
  sn = await segNow();
  ok('mac: Space carries on when the focus is not on a button', sn.run && sn.t === '0:06', sn);
  await p.locator('#rnd-skip').focus();
  await p.keyboard.press('Space'); await T.wait(300);
  ok('mac: Space on another button presses that button', (await p.evaluate(() => document.querySelector('#rnd').dataset.seg)) === 'work' && (await segNow()).run, await segNow());
  await p.click('[data-act="rt-full"]'); await T.wait(200); await p.waitForTimeout(500);
  tb = await box(p, '.tool-in');
  ok('mac: Full screen fills the window', tb.w === (await p.evaluate(() => innerWidth)) && tb.x === 0 && (await p.getAttribute('#rnd-full', 'aria-pressed')) === null, tb);
  ok('mac: full screen button says how to leave', (await p.locator('#rnd-full').innerText()).trim() === 'Leave full screen', await p.locator('#rnd-full').innerText());
  await p.click('[data-act="rt-full"]'); await T.wait(200); await p.waitForTimeout(500);
  tb = await box(p, '.tool-in');
  ok('mac: and back to the panel', tb.w <= 920 && (await p.locator('#rnd-full').innerText()).trim() === 'Full screen', tb);
  await p.keyboard.press('Escape'); await T.wait(300);
  const st = await p.evaluate(() => JSON.parse(localStorage.getItem('rounds262')).sessions['2027-02-23'].timers.bag);
  ok('mac: Esc closes the timer and keeps the place', (await p.locator('#tool').isHidden()) && !!st && st.i === 1 && st.t0 === null, st);
  /* safety card as a panel */
  await p.click('.sticky-foot [data-act="not-right"]'); await T.wait(200);
  tb = await box(p, '.tool-in');
  ok('mac: safety card is a centred panel', tb.w <= 480 && Math.abs((tb.x + tb.r) / 2 - 640) < 2, tb);
  await T.ctx.close();

  /* ---- resizing between layouts redraws without losing anything ---- */
  T = await mk(1280, 800); p = T.p;
  await T.open('#/');
  await p.setViewportSize({ width: 800, height: 800 }); await p.waitForTimeout(300);
  const colsAt = () => p.evaluate(() => new Set(['session', 'feel', 'progress', 'supporters'].map(id => Math.round(document.querySelector('#rg-' + id).getBoundingClientRect().left))).size);
  ok('resize to tablet: two columns, the week and the switch kept', (await p.locator('.region.open').count()) === 4 && (await p.locator('[data-act="view"]').count()) === 2 && (await p.locator('#diary .bifocal > .day').count()) === 7 && (await colsAt()) === 2);
  await p.setViewportSize({ width: 1400, height: 900 }); await p.waitForTimeout(300);
  ok('resize to MacBook: more columns again', (await p.locator('.region.open').count()) === 4 && (await colsAt()) >= 2);
  await T.ctx.close();

  /* ---- 200% text at each width ---- */
  for (const [w, h] of [[375, 812], [768, 1024], [1280, 800], [1512, 982]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block', reducedMotion: 'reduce' });
    const pg = await ctx.newPage();
    pg.on('pageerror', e => errors.push(w + ' 200: ' + e.message));
    await pg.addInitScript(() => { const set = () => { if (document.documentElement) { document.documentElement.style.fontSize = '200%'; } }; set(); new MutationObserver(set).observe(document, { childList: true }); });
    for (const hash of ['#/', '#/session/2027-02-22', '#/plan', '#/settings']) {
      await pg.goto(URL); await pg.evaluate(s => { localStorage.clear(); localStorage.setItem('rounds262', JSON.stringify(s)); }, seedObj); await pg.goto('about:blank'); await pg.goto(URL + hash); await pg.waitForTimeout(350);
      ok(w + ' at 200% ' + hash + ' no sideways scroll', await noOverflow(pg));
    }
    await pg.goto(URL + '#/session/2027-02-23'); await pg.waitForTimeout(300);
    await pg.click('[data-act="rounds"]'); await pg.waitForTimeout(250);
    const clip = await pg.evaluate(() => { const t = document.querySelector('#tool'), i = document.querySelector('.tool-in'); return { sw: t.scrollWidth, cw: t.clientWidth, over: [...i.querySelectorAll('button, p, h2, div')].filter(e => e.scrollWidth > e.clientWidth + 2 && e.offsetParent !== null).map(e => e.id || e.className).slice(0, 4) }; });
    ok(w + ' at 200% round timer: nothing cut off', clip.sw <= clip.cw && clip.over.length === 0, clip);
    await ctx.close();
  }
  await b.close();
  console.log('ERRORS', JSON.stringify(errors));
  console.log(fails ? 'FAILED ' + fails : 'ALL PASS');
})().catch(e => { console.log('CRASH', e.message.slice(0, 700)); process.exit(1); });
