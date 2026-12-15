const withDates = (o) => { const M = require('../kit/dates.js'); o = o || {}; if (!(o.plan && o.plan.chemo)) { o.plan = Object.assign({ chemo: M.CHEMO.slice(), away: M.AWAY.map((a) => Object.assign({}, a)) }, o.plan || {}); } return o; };
const { chromium } = require('playwright');
const out = process.argv[2] || require('path').join(__dirname, '..', '.work', 'shots-t2');
require('fs').mkdirSync(out, { recursive: true });
const seed = (o) => JSON.stringify(Object.assign({ v: 1, settings: { dumbbells: [4, 6, 8, 10, 12, 15], hasChair: true }, tests: { start: { date: '2026-12-14', saved: true, style: 'full', breath: {}, notes: '', bench10: 12, shoulder10: 9, row10: 14, curl10: 8, tri10: 6 } } }, o));
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true, acceptDownloads: true });
  await require('../kit/dates.js').seedDates(ctx);
  const p = await ctx.newPage();
  const errs = [];
  p.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) errs.push(m.text()); });
  p.on('pageerror', e => errs.push('PAGEERROR ' + e.message));
  const open = async (pretend, hash) => {
    await p.goto('http://localhost:8262/index.html');
    await p.evaluate((s) => localStorage.setItem('rounds262', s), JSON.stringify(withDates(JSON.parse(seed({ ui: { pretend } })))));
    await p.goto('about:blank'); await p.goto('http://localhost:8262/index.html' + (hash || '')); await p.waitForTimeout(900);
  };
  const log = (...a) => console.log(...a);

  // Bag session, Tue 22 Dec
  await open('2026-12-22');
  await p.screenshot({ path: out + '/20-bag-today.png', fullPage: true });
  await p.click('text=Start session'); await p.waitForTimeout(900);
  await p.screenshot({ path: out + '/21-bag-session.png', fullPage: true });

  // Strength B Thu 24 Dec: timed set
  await open('2026-12-24', '#/session/2026-12-24');
  await p.click('[data-act="ex"][data-ex="farmer"]'); await p.waitForTimeout(300);
  await p.click('[data-act="secs"][data-ex="farmer"][data-i="0"]'); await p.waitForTimeout(300);
  await p.click('#tm-go'); await p.waitForTimeout(2300);
  await p.screenshot({ path: out + '/22-timer.png' });
  // back button closes tool, timer keeps running
  await p.goBack(); await p.waitForTimeout(400);
  log('after back: tool hidden =', await p.$eval('#tool', e => e.hidden), 'hash', await p.evaluate(() => location.hash));
  await p.click('[data-act="secs"][data-ex="farmer"][data-i="0"]'); await p.waitForTimeout(1200);
  log('timer resumed display', await p.textContent('#tm-d'), await p.textContent('#tm-go'));
  await p.click('#tm-go'); await p.click('[data-act="tool-ok"]'); await p.waitForTimeout(400);
  log('farmer set0', await p.evaluate(() => JSON.stringify(JSON.parse(localStorage.rounds262).sessions['2026-12-24'].ex.farmer.sets[0])));
  // type it instead
  await p.click('[data-act="secs"][data-ex="farmer"][data-i="1"]'); await p.click('[data-act="tm-type"]'); await p.waitForTimeout(300);
  await p.keyboard.press('4'); await p.keyboard.press('0'); await p.keyboard.press('Enter'); await p.waitForTimeout(400);
  log('farmer set1', await p.evaluate(() => JSON.stringify(JSON.parse(localStorage.rounds262).sessions['2026-12-24'].ex.farmer.sets[1])), 'hash', await p.evaluate(() => location.hash), 'tool hidden', await p.$eval('#tool', e => e.hidden));
  // escape closes without saving
  await p.click('[data-act="w-note"]'); await p.fill('#tx', 'Felt strong'); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  log('note after escape:', await p.evaluate(() => JSON.stringify(JSON.parse(localStorage.rounds262).sessions['2026-12-24'].note)));
  log('focus after close:', await p.evaluate(() => document.activeElement && document.activeElement.dataset.act));

  // Long push Sun 14 Feb (week 8, fuel note)
  await open('2027-02-14', '#/session/2027-02-14');
  await p.screenshot({ path: out + '/23-long.png', fullPage: true });
  await p.click('[data-act="p-mins"]'); await p.click('[data-k="6"]'); await p.click('[data-k="2"]'); await p.click('[data-act="tool-ok"]'); await p.waitForTimeout(300);
  await p.click('[data-act="p-steve"]');
  await p.click('[data-act="finish"]'); await p.waitForTimeout(700);
  log('long saved', await p.evaluate(() => JSON.stringify(JSON.parse(localStorage.rounds262).sessions['2027-02-14'].push)));

  // Chemo day yoga
  await open('2027-02-09');
  await p.screenshot({ path: out + '/24-chemo.png', fullPage: true });
  await p.click('text=Start 20 min yoga'); await p.waitForTimeout(600);
  await p.click('[data-act="y-timer"]'); await p.waitForTimeout(300);
  await p.screenshot({ path: out + '/25-yoga-timer.png' });
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);

  // Chair intervals Fri 12 Feb + diary swipe + keyboard
  await open('2027-02-12');
  await p.screenshot({ path: out + '/26-chair.png', fullPage: true });
  const box = await p.$eval('#diary', e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  const swipe = async (x1, y1, x2, y2) => {
    const c = await ctx.newCDPSession(p);
    await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x1, y: y1 }] });
    for (let i = 1; i <= 6; i++) await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x1 + (x2 - x1) * i / 6, y: y1 + (y2 - y1) * i / 6 }] });
    await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await p.waitForTimeout(450);
  };
  const focus = () => p.evaluate(() => JSON.parse(localStorage.rounds262).ui.focus + ' ' + JSON.parse(localStorage.rounds262).ui.view);
  await swipe(box.x + box.w / 2, box.y + 60, box.x + box.w / 2 - 70, box.y + 62); log('swipe left ->', await focus());
  await swipe(box.x + box.w / 2, box.y + 60, box.x + box.w / 2 + 130, box.y + 62); log('swipe right ->', await focus());
  await swipe(box.x + box.w / 2, box.y + 30, box.x + box.w / 2 + 3, box.y + 110); log('pull down ->', await focus());
  await p.screenshot({ path: out + '/27-history21.png' });
  const hb = await p.$eval('#diary', e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await p.click('[data-act="view"][data-v="diary"]').catch(e => log('no days button', e.message)); log('days button ->', await focus());
  await p.focus('.focus-day'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(300);
  log('arrow keys ->', await focus(), 'focused el:', await p.evaluate(() => document.activeElement.className));
  await p.keyboard.press('Home'); await p.waitForTimeout(300); log('home ->', await focus());
  // diary entry
  await p.evaluate(() => document.querySelector('#rg-feel').scrollIntoView()); await p.waitForTimeout(400);
  await p.click('[data-act="feel-save"]'); await p.waitForTimeout(200);
  await p.click('[data-act="feel"][data-v="4"]'); await p.click('[data-act="energy"][data-v="3"]');
  await p.click('[data-act="feel-note"]'); await p.fill('#tx', 'Arms tired, head clear.'); await p.click('[data-act="tool-ok"]'); await p.waitForTimeout(300);
  await p.click('[data-act="feel-save"]'); await p.waitForTimeout(500);
  await p.screenshot({ path: out + '/28-feel.png', fullPage: true });
  // Daybook file
  await p.goto('http://localhost:8262/index.html#/settings'); await p.waitForTimeout(500);
  const pg2 = await b.newPage(); // desktop UA path for download
  await pg2.goto('http://localhost:8262/index.html');
  await pg2.evaluate((s) => localStorage.setItem('rounds262', s), JSON.stringify(withDates(JSON.parse(seed({ ui: { pretend: '2027-02-12' } })))));
  await pg2.goto('http://localhost:8262/index.html#/settings'); await pg2.waitForTimeout(500);
  const [dl] = await Promise.all([pg2.waitForEvent('download'), pg2.click('[data-act="dayb-get"]')]);
  await dl.saveAs(out + '/' + dl.suggestedFilename());
  log('download', dl.suggestedFilename());
  log('ERRORS', JSON.stringify(errs));
  await b.close();
})();
