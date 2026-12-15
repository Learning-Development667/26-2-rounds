/* Stage 2 checks, part E: performance fixes */
const { chromium } = require('playwright');
const URL = 'http://localhost:8262/index.html';
/* The version under test, read from the app so this file never needs bumping */
const V = /var VERSION = '([^']+)'/.exec(require('fs').readFileSync(require('../kit/paths.js').ROOT + '/js/scripts.js', 'utf8'))[1];
let fails = 0;
const ok = (name, cond, extra) => { if (!cond) { fails++; } console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra !== undefined && !cond ? '  -> ' + JSON.stringify(extra) : '')); };
(async () => {
  const browser = await chromium.launch();
  const errors = [];
  /* ---- audio rests when the clock stops; clock text only written on change ---- */
  let ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  let page = await ctx.newPage();
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    window.__osc = 0;
    const C = window.AudioContext;
    window.AudioContext = function () { const a = new C(); window.__ac = a; return a; };
    const orig = C.prototype.createOscillator; C.prototype.createOscillator = function () { window.__osc++; return orig.call(this); };
  });
  await page.clock.install({ time: new Date('2027-01-05T08:00:00') });
  await page.goto(URL);
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('rounds262', JSON.stringify({ v: 3, settings: { dumbbells: [4, 6, 8], hasChair: true, sound: true } })); });
  await page.goto('about:blank'); await page.goto(URL + '#/session/2027-01-05'); await page.clock.runFor(300);
  const acState = async () => { await page.waitForTimeout(150); return page.evaluate(() => window.__ac ? window.__ac.state : 'none'); };
  await page.click('[data-act="rounds"]'); await page.clock.runFor(200);
  await page.click('[data-act="rt-go"]'); await page.clock.runFor(200);
  ok('sound engine running while the clock runs', (await acState()) === 'running', await acState());
  await page.evaluate(() => { window.__mut = 0; new MutationObserver(l => { window.__mut += l.length; }).observe(document.querySelector('#rnd-time'), { childList: true, characterData: true, subtree: true }); });
  await page.clock.runFor(8000);
  const mut = await page.evaluate(() => window.__mut);
  ok('clock text written once a second, not five times', mut >= 7 && mut <= 9, mut);
  ok('still running after 8 seconds of the clock', (await acState()) === 'running');
  await page.clock.runFor(2500);
  ok('round 1 bell rang', await page.evaluate(() => window.__osc >= 4), await page.evaluate(() => window.__osc));
  await page.click('[data-act="rt-go"]'); await page.clock.runFor(200);
  ok('still awake just after Pause', (await acState()) === 'running');
  await page.clock.runFor(4500);
  ok('sound engine rests a few seconds after Pause', (await acState()) === 'suspended', await acState());
  const o1 = await page.evaluate(() => window.__osc);
  await page.click('[data-act="rt-go"]'); await page.clock.runFor(200);
  ok('awake again on Carry on', (await acState()) === 'running', await acState());
  await page.clock.runFor(6000);
  ok('stays awake past the rest timeout while the clock runs', (await acState()) === 'running');
  await page.click('[data-act="rt-skip"]'); await page.clock.runFor(300);
  ok('bell rings after carrying on', await page.evaluate(o => window.__osc > o, o1));
  await page.click('#tool .tool-x'); await page.clock.runFor(4500);
  ok('rests after the timer is closed with X', (await acState()) === 'suspended', await acState());
  /* the exercise timer */
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('rounds262')); s.ui = s.ui || {}; s.ui.pretend = '2027-01-21'; localStorage.setItem('rounds262', JSON.stringify(s)); });
  await page.goto('about:blank'); await page.goto(URL + '#/session/2027-01-21'); await page.clock.runFor(300);
  const hasSecs = await page.locator('[data-act="ex"][data-ex="farmer"]').count();
  if (hasSecs) {
    await page.click('[data-act="ex"][data-ex="farmer"]'); await page.clock.runFor(200);
    await page.locator('[data-act="secs"][data-ex="farmer"]').first().click(); await page.clock.runFor(200);
    await page.click('[data-act="tm-go"]'); await page.clock.runFor(200);
    await page.evaluate(() => { window.__mut = 0; new MutationObserver(l => { window.__mut += l.length; }).observe(document.querySelector('#tool .tool-body'), { childList: true, characterData: true, subtree: true }); });
    await page.clock.runFor(8000);
    const m2 = await page.evaluate(() => window.__mut);
    ok('exercise timer writes about once a second', m2 >= 7 && m2 <= 10, m2);
    ok('exercise timer still counts', (await page.locator('#tm-d').innerText()) === '0:08', await page.locator('#tm-d').innerText());
  } else { ok('exercise timer case found', false, 'no farmer hold on 2027-01-21'); }
  await ctx.close();

  /* ---- service worker: one page copy, network first, offline works ---- */
  ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  page = await ctx.newPage();
  await page.goto(URL); await page.waitForTimeout(1200);
  await page.reload(); await page.waitForTimeout(800);
  for (const q of ['?source=pwa', '?utm=1', '?utm=2', '?utm=3']) { await page.goto(URL + q); await page.waitForTimeout(500); }
  await page.goto('http://localhost:8262/'); await page.waitForTimeout(500);
  const keys = await page.evaluate(async () => { const names = await caches.keys(); const out = {}; for (const n of names) { out[n] = (await (await caches.open(n)).keys()).map(r => r.url.replace(location.origin, '')); } return out; });
  const mine = keys['rounds262-v' + V] || [];
  ok('cache is named for this version', Object.keys(keys).join() === 'rounds262-v' + V, Object.keys(keys));
  ok('one copy of the page per address, no query copies', mine.filter(u => u.indexOf('utm') >= 0 || u.indexOf('source') >= 0).length === 0 && mine.indexOf('/index.html') >= 0 && mine.indexOf('/') >= 0, mine);
  ok('scripts keep their version in the cache', mine.indexOf('/js/scripts.js?v=' + V) >= 0 && mine.indexOf('/content/plan.js?v=' + V) >= 0, mine);
  await ctx.setOffline(true);
  await page.goto(URL + '?utm=77#/settings'); await page.waitForTimeout(600);
  ok('offline: the page opens from the cache, with any query', (await page.locator('main').innerText()).includes('version ' + V), (await page.locator('main').innerText()).slice(0, 80));
  await ctx.setOffline(false);
  await ctx.close();
  await browser.close();
  console.log('ERRORS', JSON.stringify(errors));
  console.log(fails ? 'FAILED ' + fails : 'ALL PASS');
})().catch(e => { console.log('CRASH', e.message.slice(0, 600)); process.exit(1); });
