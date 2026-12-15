const withDates = (o) => { const M = require('../kit/dates.js'); o = o || {}; if (!(o.plan && o.plan.chemo)) { o.plan = Object.assign({ chemo: M.CHEMO.slice(), away: M.AWAY.map((a) => Object.assign({}, a)) }, o.plan || {}); } return o; };
/* Stage 2: reflow at 200% text and small screens, and touch target sizes, on the new screens and tools */
const { chromium } = require('playwright');
const URL = 'http://localhost:8262/index.html';
const doneA = (kg, r, effort) => ({ kind: 'strengthA', phase: 'foundation', week: 3, status: 'done', ex: { 'db-bench': { effort: effort, sets: [{ r: r, kg: kg, done: true }, { r: r, kg: kg, done: true }, { r: r, kg: kg, done: true }] } }, warm: [], timers: {}, effort: 7, breath: 3, note: '' });
const mk = (pretend, more) => JSON.stringify(Object.assign({ v: 3, settings: { dumbbells: [4, 6, 8, 9, 10, 12, 15], hasChair: true, easyAfterChemo: true, helpline: '+44 (0)161 496 0000', sound: false },
  tests: { start: { date: '2026-12-14', saved: true, style: 'full', breath: {}, notes: '', bench10: 12, shoulder10: 9, row10: 14, curl10: 8, tri10: 6 } },
  safety: [{ id: 's1', date: '2027-01-05', time: '08:20', iso: '2027-01-05', what: 'Bag of Cancer + core', why: 'tired', note: 'Legs like lead' }],
  plan: { cancelled: { '2027-01-15': { reason: 'unwell' } }, repeats: [8] },
  sessions: { '2027-01-04': doneA(8, 12, 7), '2027-01-11': doneA(8, 12, 6) }, ui: { pretend: pretend, focus: pretend, focusOn: pretend } }, more || {}));
let bad = 0;
(async () => {
  const b = await chromium.launch();
  const cases = [
    ['Today day tools + cancel', mk('2027-01-18'), '', ['[data-act="day-more"]', '[data-act="cancel-ask"]']],
    ['Today chemo tools', mk('2027-01-19'), '', ['[data-act="day-more"]']],
    ['Today repeat preview', mk('2027-02-22', { plan: {} }), '', ['[data-act="repeat-see"]']],
    ['Session strength nudge', mk('2027-01-18'), '#/session/2027-01-18', []],
    ['Session bag', mk('2027-01-19'), '#/session/2027-01-19', []],
    ['Round timer', mk('2027-01-12'), '#/session/2027-01-12', ['[data-act="rounds"]', '[data-act="rt-go"]', '[data-act="rt-skip"]']],
    ['Round timer end', mk('2027-01-12'), '#/session/2027-01-12', ['[data-act="rounds"]', '[data-act="rt-go"]', '[data-act="rt-skip"]', '#tool [data-act="tool-ok"]']],
    ['Safety card', mk('2027-01-19'), '#/session/2027-01-19', ['.sticky-foot [data-act="not-right"]']],
    ['Stop tool', mk('2027-01-19'), '#/session/2027-01-19', ['.sticky-foot [data-act="not-right"]', '#tool [data-act="tool-ok"]']],
    ['Exercise timer', mk('2027-01-21'), '#/session/2027-01-21', ['[data-act="ex"][data-ex="farmer"]', '[data-act="secs"][data-ex="farmer"]']],
    ['Test', mk('2027-01-22'), '#/test/retest1', []],
    ['Plan', mk('2027-01-18'), '#/plan', ['[data-act="past-chemo"]', '[data-act="chemo-ask"]']],
    ['Plan range tool', mk('2027-01-18'), '#/plan', ['[data-act="away-add"]']],
    ['Settings', mk('2027-01-18'), '#/settings', []],
    ['Helpline tool', mk('2027-01-18'), '#/settings', ['[data-act="helpline"]']]
  ];
  const sizes = [[390, 844, 200], [320, 640, 200], [320, 640, 100], [360, 740, 100]];
  for (const [w, h, pct] of sizes) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block', reducedMotion: 'reduce' });
    await require('../kit/dates.js').seedDates(ctx);
    const p = await ctx.newPage();
    p.setDefaultTimeout(4000);
    for (const [name, seed, hash, clicks] of cases) {
      await p.goto(URL); await p.evaluate(s => { localStorage.clear(); localStorage.setItem('rounds262', s); }, JSON.stringify(withDates(JSON.parse(seed))));
      await p.goto('about:blank');
      await p.addInitScript(x => { const set = () => { if (document.documentElement) { document.documentElement.style.fontSize = x + '%'; } }; set(); new MutationObserver(set).observe(document, { childList: true }); }, pct);
      await p.goto(URL + hash); await p.waitForTimeout(350);
      for (const sel of clicks) { await p.locator(sel).first().click(); await p.waitForTimeout(200); }
      const r = await p.evaluate(() => {
        const tool = document.querySelector('#tool'), inTool = !tool.hidden, root = inTool ? tool : document.documentElement;
        const sw = inTool ? tool.scrollWidth : document.documentElement.scrollWidth, vw = window.innerWidth;
        const wide = [];
        (inTool ? tool : document.body).querySelectorAll('*').forEach(el => { const q = el.getBoundingClientRect(); if (q.width && (q.right > vw + 1 || q.left < -1) && !el.closest('.vh') && !el.closest('.laser') && !el.closest('#diary') && el.offsetParent !== null) { wide.push(el.tagName + '.' + el.className + ' ' + Math.round(q.left) + '..' + Math.round(q.right)); } });
        const small = [];
        (inTool ? tool : document.querySelector('#app')).querySelectorAll('button, a[href], input, textarea, [role="switch"]').forEach(el => {
          const q = el.getBoundingClientRect();
          if (!q.width || el.closest('.vh') || el.classList.contains('skip')) { return; }
          if (el.matches('input[type="checkbox"]') && el.closest('label')) { return; }
          if (q.width < 47.5 || q.height < 47.5) { small.push((el.dataset.act || el.getAttribute('href') || el.tagName) + ' ' + Math.round(q.width) + 'x' + Math.round(q.height)); }
        });
        return { sw, vw, wide: wide.slice(0, 5), small: small.slice(0, 8) };
      });
      const over = r.sw > r.vw + 1 || r.wide.length;
      const smallBad = pct === 100 && r.small.length;
      if (over || smallBad) { bad++; console.log('FAIL ' + w + 'px ' + pct + '% ' + name + ' scrollWidth ' + r.sw + '/' + r.vw + ' wide ' + JSON.stringify(r.wide) + ' small ' + JSON.stringify(r.small)); }
    }
    console.log('done ' + w + 'px at ' + pct + '%');
    await ctx.close();
  }
  console.log(bad ? 'FAILED ' + bad : 'ALL PASS');
  await b.close();
})().catch(e => { console.log('CRASH', e.message.split('\n').slice(0, 5).join(' / ')); process.exit(1); });
