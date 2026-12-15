const { chromium } = require('playwright'); const M = require('../kit/dates.js');
(async () => {
  const b = await chromium.launch(); const out = [];
  const week = [...Array(8)].map((_, i) => new Date(Date.UTC(2026, 11, 14 + i)).toISOString().slice(0, 10));
  for (const d of week) {
    const c = await b.newContext({ serviceWorkers: 'block', reducedMotion: 'reduce' });
    await c.addInitScript((s) => { if (!sessionStorage.getItem('x')) { sessionStorage.setItem('x', 1); localStorage.setItem('rounds262', s); } }, JSON.stringify({ v: 6, settings: { dumbbells: [4, 6, 8], hasChair: true, easyAfterChemo: true }, plan: { chemo: M.CHEMO, away: M.AWAY }, ui: { pretend: d, focus: d, focusOn: d } }));
    const p = await c.newPage(); await p.goto('http://localhost:8262/index.html'); await p.waitForSelector('.hero-t');
    const t = (await p.textContent('.hero-t')).trim(); const nudge = !!(await p.$('a[href="#/test/start"].link-btn'));
    let date = '';
    if (d === '2026-12-18') { await p.goto('http://localhost:8262/index.html#/test/start'); await p.waitForSelector('[data-act="t-date"]'); date = (await p.textContent('[data-act="t-date"]')).replace(/\s+/g, ' ').trim(); }
    out.push(d + ': ' + t + (nudge ? ' [not-saved link]' : '') + (date ? ' | test form date: ' + date : ''));
    await c.close();
  }
  console.log(out.join('\n')); await b.close();
})();
