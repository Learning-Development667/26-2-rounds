const K = require('../kit/paths.js');
/* Supporter page: the chart library fails while a list toggle has focus. Focus must not drop to body. */
const { chromium } = require('playwright'); const fs = require('fs');
const CHART = fs.readFileSync(K.CHART);
(async () => {
  const b = await chromium.launch(); const c = await b.newContext({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  await c.clock.setFixedTime(new Date('2027-02-15T10:00:00Z'));
  let release; const gate = new Promise((r) => { release = r; });
  await c.route('https://cdn.jsdelivr.net/**', async (r) => { await gate; r.abort(); });
  const p = await c.newPage(); await p.goto('http://localhost:8263/index.html#/supporters', { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(5000); console.log((await p.textContent('#main')).replace(/\s+/g, ' ').slice(0, 600));
  await p.waitForSelector('[data-act="ch-table"][data-c="sp-arms"]', { timeout: 5000 });
  const name = (await p.textContent('[data-act="ch-table"][data-c="sp-arms"]')).trim();
  await p.focus('[data-act="ch-table"][data-c="sp-arms"]'); release(); await p.waitForTimeout(1500);
  const f = await p.evaluate(() => { const a = document.activeElement; return a === document.body ? 'BODY' : a.tagName + '#' + a.id; });
  console.log(name.startsWith('Show as a list') && f === 'P#cw-sp-arms' ? 'PASS' : 'FAIL', name, f);
  await b.close();
})();
