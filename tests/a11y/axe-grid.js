const K = require('../kit/paths.js');
/* Release accessibility audit: axe (WCAG 2.2 AA + best practice), sideways scroll, small touch targets.
   Widths 375, 768, 1280, 1512, each at 100% and 200% text. Charts drawn from a local copy of Chart.js. */
const { chromium } = require('playwright');
const fs = require('fs');
const M = require('../kit/dates.js');
const axeSrc = fs.readFileSync(K.AXE, 'utf8');
const CHART = fs.readFileSync(K.CHART);
const BARE = 'http://localhost:8262/index.html', EMU = 'http://localhost:8263/index.html';
const T0 = '2027-02-15';
const full = JSON.parse(fs.readFileSync(K.work('full.json'), 'utf8'));
full.settings.helpline = '0161 496 0000';
const seed = (o) => JSON.stringify(Object.assign({}, full, o || {}, { ui: Object.assign({}, full.ui, (o && o.ui) || {}) }));
const widths = (process.env.WIDTHS || '375,768,1280,1512').split(',').map(Number);
const texts = (process.env.TEXTS || '100,200').split(',').map(Number);
let total = 0, sideways = 0;
const small = new Map();
(async () => {
  const b = await chromium.launch();
  for (const w of widths) {
    for (const tx of texts) {
      const ctx = await b.newContext({ viewport: { width: w, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
      await ctx.route('https://cdn.jsdelivr.net/**', (r) => r.fulfill({ status: 200, contentType: 'application/javascript', headers: { 'Access-Control-Allow-Origin': '*' }, body: CHART }));
      const p = await ctx.newPage(); p.setDefaultTimeout(5000);
      const run = async (name, base, s, hash, prep) => {
        await p.goto(base); await p.evaluate((x) => { localStorage.clear(); if (x) { localStorage.setItem('rounds262', x); } }, s);
        await p.goto('about:blank'); await p.goto(base + hash); await p.waitForTimeout(800);
        if (tx !== 100) { await p.evaluate((t) => { document.documentElement.style.fontSize = t + '%'; window.dispatchEvent(new Event('resize')); }, tx); await p.waitForTimeout(400); }
        if (prep) { await prep(); await p.waitForTimeout(500); }
        await p.evaluate(axeSrc);
        const r = await p.evaluate(async () => {
          const r = await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] });
          /* A button can look covered only because the sticky footer sits over it at this scroll position. Check it
             again scrolled into view, as a person would reach it; it only counts if it is still too small there. */
          for (const v of r.violations.filter((x) => x.id === 'target-size')) {
            const keep = [];
            for (const n of v.nodes) {
              const el = /partially obscured/.test(n.failureSummary || '') && document.querySelector(n.target[0]);
              if (el) { el.scrollIntoView({ block: 'center' }); const again = await axe.run(el, { runOnly: { type: 'rule', values: ['target-size'] } }); if (!again.violations.length) { continue; } }
              keep.push(n);
            }
            v.nodes = keep;
          }
          window.scrollTo(0, 0);
          r.violations = r.violations.filter((x) => x.nodes.length);
          return r;
        });
        const sw = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        const tiny = await p.evaluate(() => [...document.querySelectorAll('button, a[href], input, select, textarea, [role="button"], [tabindex="0"]')].filter((e) => {
          const r = e.getBoundingClientRect(); if (!r.width || e.closest('[hidden]')) { return false; }
          if (e.matches('a') && getComputedStyle(e).display === 'inline') { return false; }
          if (e.matches('.tbl-wrap')) { return false; }
          return r.width < 44 || r.height < 44;
        }).map((e) => (e.dataset.act || e.tagName.toLowerCase()) + ' ' + Math.round(e.getBoundingClientRect().width) + 'x' + Math.round(e.getBoundingClientRect().height)));
        tiny.forEach((t) => small.set(t.replace(/ \d+x\d+$/, ''), (small.get(t.replace(/ \d+x\d+$/, '')) || new Set()).add(name + ' @' + w + '/' + tx + ' ' + t.match(/\d+x\d+$/)[0])));
        total += r.violations.length; if (sw > 0) { sideways++; }
        if (r.violations.length || sw > 0) {
          console.log('== ' + w + ' px, ' + tx + '% text, ' + name + ': ' + r.violations.length + ' violations' + (sw > 0 ? ', SIDEWAYS SCROLL ' + sw + ' px' : ''));
          r.violations.forEach((v) => console.log('  [' + v.impact + '] ' + v.id + ': ' + v.help + '\n    ' + v.nodes.slice(0, 4).map((n) => n.target.join(' ') + ' :: ' + (n.failureSummary || '').replace(/\s+/g, ' ').slice(0, 220)).join('\n    ')));
        }
      };
      const c = async (sel) => { await p.locator(sel).first().click(); };
      const A = seed();
      await run('Today', BARE, A, '');
      await run('Today, progress region', BARE, seed({ ui: { region: 'progress' } }), '');
      await run('Weight keypad', BARE, seed({ ui: { region: 'progress' } }), '', async () => { await c('[data-act="wt-log"]'); });
      await run('Progress screen', BARE, A, '#/progress');
      await run('Progress, every table open', BARE, A, '#/progress', async () => { for (const id of ['arms', 'tests', 'long', 'wt']) { await c('[data-act="ch-table"][data-c="' + id + '"]'); } });
      await run('Progress, delete a weigh-in', BARE, A, '#/progress', async () => { await c('[data-act="ch-table"][data-c="wt"]'); await c('[data-act="wt-ask"]'); });
      await run('Progress, nothing logged', BARE, JSON.stringify({ v: 6, plan: { chemo: M.CHEMO, away: M.AWAY }, settings: { dumbbells: [4, 6] }, ui: { pretend: T0 } }), '#/progress');
      await run('Session', BARE, A, '#/session/' + T0);
      await run('Test', BARE, A, '#/test/retest1');
      await run('Plan', BARE, A, '#/plan');
      await run('Settings with export', BARE, A, '#/settings');
      await run('Settings, export done', BARE, A, '#/settings', async () => { await c('[data-act="exp-kind"][data-k="weight"]'); const [d] = await Promise.all([p.waitForEvent('download'), c('[data-act="exp-csv"]')]); await d.cancel().catch(() => {}); });
      await run('Supporter page with charts', EMU, null, '#/supporters');
      await run('Supporter page, tables open', EMU, null, '#/supporters', async () => { for (const id of ['sp-long', 'sp-arms']) { if (await p.$('[data-act="ch-table"][data-c="' + id + '"]')) { await c('[data-act="ch-table"][data-c="' + id + '"]'); } } });
      if (w === 375 && tx === 200) { await p.goto(BARE + '#/progress'); await p.evaluate(() => { document.documentElement.style.fontSize = '200%'; }); await p.waitForTimeout(600); await p.screenshot({ path: K.work('shots/progress-375-200.png'), fullPage: true }); }
      await ctx.close();
      console.log('-- done ' + w + ' px at ' + tx + '%');
    }
  }
  console.log('\nTargets under 44 px (first few places each):');
  small.forEach((v, k) => console.log('  ' + k + ': ' + [...v].slice(0, 3).join('; ')));
  console.log('\nTOTAL violations ' + total + ', pages with sideways scroll ' + sideways);
  await b.close();
})().catch((e) => { console.log('CRASH', e.stack); process.exit(2); });
