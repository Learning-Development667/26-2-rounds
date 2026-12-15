const { chromium } = require('playwright');
const URL = 'http://localhost:8262/index.html';
let fails = 0;
const ok = (n, c, x) => { if (!c) { fails++; } console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' -> ' + JSON.stringify(x))); };
(async () => {
  const b = await chromium.launch();
  for (const rm of ['reduce', 'no-preference']) {
    const ctx = await b.newContext({ viewport: { width: 820, height: 1000 }, serviceWorkers: 'block', reducedMotion: rm });
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(URL); await p.evaluate(() => { localStorage.setItem('rounds262', JSON.stringify({ v: 3, ui: { pretend: '2027-01-19', focus: '2027-01-19', focusOn: '2027-01-19', view: 'diary' } })); });
    const strips = () => p.evaluate(() => document.querySelectorAll('#diary .bifocal > *').length);
    const fresh = async (w) => { await p.setViewportSize({ width: w, height: 1000 }); await p.goto('about:blank'); await p.goto(URL + '#/'); await p.waitForTimeout(700); return strips(); };
    const want = {}; for (const w of [390, 820, 1180, 1280]) { want[w] = await fresh(w); }
    await fresh(820);
    for (const [from, to] of [[820, 1180], [1180, 820], [1280, 390], [390, 1280]]) {
      await p.setViewportSize({ width: from, height: 1000 }); await p.waitForTimeout(600);
      await p.setViewportSize({ width: to, height: 1000 }); await p.waitForTimeout(700);
      ok(rm + ' ' + from + ' to ' + to + ': day strip matches a fresh load', (await strips()) === want[to], { got: await strips(), want: want[to] });
    }
    /* other screens are not redrawn on a crossing */
    await p.goto(URL + '#/settings'); await p.waitForTimeout(400);
    await p.evaluate(() => { window.__n = 0; new MutationObserver(m => { window.__n += m.length; }).observe(document.querySelector('#main'), { childList: true }); });
    await p.setViewportSize({ width: 820, height: 1000 }); await p.waitForTimeout(500);
    ok(rm + ' Settings is not redrawn on a crossing', (await p.evaluate(() => window.__n)) === 0);
    await p.goto(URL + '#/'); await p.waitForTimeout(400);
    ok(rm + ' and Today is right afterwards', (await strips()) === want[820], await strips());
    /* full screen timer: page not blurred, focus returns */
    await p.setViewportSize({ width: 1280, height: 800 });
    await p.goto(URL + '#/session/2027-01-19'); await p.waitForTimeout(400);
    await p.click('[data-act="rounds"]'); await p.waitForTimeout(400);
    const f1 = await p.evaluate(() => getComputedStyle(document.querySelector('#app')).filter);
    await p.click('[data-act="rt-full"]'); await p.waitForTimeout(500);
    const f2 = await p.evaluate(() => getComputedStyle(document.querySelector('#app')).filter);
    await p.keyboard.press('Escape'); await p.waitForTimeout(500);
    const still = await p.evaluate(() => !!document.querySelector('#tool .tool-in'));
    if (still) { await p.keyboard.press('Escape'); await p.waitForTimeout(500); }
    const back = await p.evaluate(() => document.activeElement && document.activeElement.dataset.act);
    ok(rm + ' panel blurs the page, full screen does not, focus returns to the opener', /blur/.test(f1) && f2 === 'none' && back === 'rounds', [f1, f2, back, still]);
    ok(rm + ' no errors', errs.length === 0, errs);
    await ctx.close();
  }
  console.log(fails ? 'FAILED ' + fails : 'ALL PASS');
  await b.close();
})();
