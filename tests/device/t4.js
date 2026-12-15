const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let fired = false; await p.exposeFunction('__xss', () => { fired = true; });
  const cases = {
    nullChemo: { v: 1, plan: { chemo: null, away: null } },
    strDumb: { v: 1, settings: { dumbbells: 'abc' }, tests: { start: { saved: true, bench10: 12 } } },
    badDiary: { v: 1, diary: [null, { id: 'x"><img src=x onerror=__xss()>', date: '2026-12-13', feeling: 3, energy: '<img src=x onerror=__xss()>', text: '<img src=x onerror=__xss()>' }], ui: { pretend: 'x' } },
    badSess: { v: 1, sessions: { '2026-12-21': null, '2026-12-22': { kind: 'bag', ex: { 'bag-rounds': { sets: [{ r: '<img src=x onerror=__xss()>', done: true }], effort: '<b>9' } } } }, ui: { pretend: '2026-12-22' }, settings: { dumbbells: ['5"><img src=x onerror=__xss()>', 8] } },
    arrayRoot: [1, 2, 3], truncated: '{"v":1,"diary":[{"id":"d1","text":"private"'
  };
  for (const [name, val] of Object.entries(cases)) {
    await p.goto('http://localhost:8262/index.html');
    await p.evaluate((v) => { localStorage.clear(); localStorage.setItem('rounds262', typeof v === 'string' ? v : JSON.stringify(v)); }, val);
    for (const h of ['', '#/settings', '#/session/2026-12-22', '#/test/start']) {
      await p.goto('about:blank'); await p.goto('http://localhost:8262/index.html' + h); await p.waitForTimeout(350);
    }
    const main = (await p.textContent('#main')).length;
    console.log(name, 'main chars', main, 'errors', errs.length, 'xss', fired, 'keys', await p.evaluate(() => Object.keys(localStorage).join(',')));
    errs.length = 0;
  }
  // clear removes damaged copy
  await p.goto('about:blank'); await p.goto('http://localhost:8262/index.html#/settings'); await p.click('[data-act="clear-ask"]'); await p.click('[data-act="clear-yes"]');
  console.log('after clear keys:', await p.evaluate(() => Object.keys(localStorage).join(',')));
  await b.close();
})();
