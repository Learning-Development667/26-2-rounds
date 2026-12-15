const K = require('../kit/paths.js');
const withDates = (o) => { const M = require('../kit/dates.js'); o = o || {}; if (!(o.plan && o.plan.chemo)) { o.plan = Object.assign({ chemo: M.CHEMO.slice(), away: M.AWAY.map((a) => Object.assign({}, a)) }, o.plan || {}); } return o; };
/* axe on every screen and tool, Stage 1 and Stage 2 */
const { chromium } = require('playwright');
const fs = require('fs');
const axeSrc = fs.readFileSync(K.AXE, 'utf8');
const doneA = (kg, r, effort) => ({ kind: 'strengthA', phase: 'foundation', week: 3, status: 'done', ex: { 'db-bench': { effort: effort, sets: [{ r: r, kg: kg, done: true }, { r: r, kg: kg, done: true }, { r: r, kg: kg, done: true }] } }, warm: [], timers: {}, effort: 7, breath: 3, note: '' });
const mk = (pretend, more) => JSON.stringify(Object.assign({ v: 3, settings: { dumbbells: [4, 6, 8, 9, 10, 12, 15], hasChair: true, easyAfterChemo: true, helpline: '0161 496 0000', sound: false },
  tests: { start: { date: '2026-12-14', saved: true, style: 'full', breath: { pressups: 4 }, notes: '', bench10: 12, shoulder10: 9, row10: 14, curl10: 8, tri10: 6, pressups: 14 } },
  diary: [{ id: 'd1', date: '2026-12-21', time: '09:10', feeling: 4, energy: 3, text: 'Arms tired, head clear.', shared: false }],
  safety: [{ id: 's1', date: '2027-01-05', time: '08:20', iso: '2027-01-05', what: 'Bag of Cancer + core', why: 'tired', note: 'Legs like lead' }],
  sessions: { '2027-01-04': doneA(8, 12, 7), '2027-01-11': doneA(8, 12, 6) }, ui: { pretend: pretend, focus: pretend, focusOn: pretend } }, more || {}));
let total = 0;
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: +(process.env.VW || 390), height: +(process.env.VH || 844) }, reducedMotion: 'reduce', serviceWorkers: 'block' });
  const p = await ctx.newPage();
  p.setDefaultTimeout(4000);
  const run = async (name, seed, hash, prep) => {
    await p.goto('http://localhost:8262/index.html'); await p.evaluate(s => { localStorage.clear(); localStorage.setItem('rounds262', s); }, JSON.stringify(withDates(JSON.parse(seed))));
    await p.goto('about:blank'); await p.goto('http://localhost:8262/index.html' + hash); await p.waitForTimeout(700);
    if (prep) { await prep(); await p.waitForTimeout(450); }
    if (+(process.env.SCROLL || 0)) { await p.evaluate(y => window.scrollBy(0, y), +(process.env.SCROLL)); await p.waitForTimeout(100); }
    await p.evaluate(axeSrc);
    const r = await p.evaluate(() => axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }));
    total += r.violations.length;
    console.log('== ' + name + ': ' + r.violations.length + ' violations, ' + r.passes.length + ' passes, ' + r.incomplete.length + ' incomplete');
    r.violations.forEach(v => console.log('  [' + v.impact + '] ' + v.id + ': ' + v.help + '\n    ' + v.nodes.slice(0, 4).map(n => n.target.join(' ') + ' :: ' + (n.failureSummary || '').replace(/\s+/g, ' ').slice(0, 260)).join('\n    ')));
    r.incomplete.forEach(v => console.log('  (incomplete) ' + v.id + ': ' + v.nodes.length + ' nodes e.g. ' + v.nodes[0].target.join(' ')));
  };
  const c = async sel => { if (/data-act="(region|view)"/.test(sel) && !(await p.locator(sel).count())) { return; } await p.locator(sel).first().click(); };
  const scrollBy = +(process.env.SCROLL || 0);
  const A = mk('2027-01-18');
  await run('Today / session', A, '');
  await run('Today / change this day open', A, '', async () => { await c('[data-act="day-more"]'); });
  await run('Today / cancel confirm', A, '', async () => { await c('[data-act="day-more"]'); await c('[data-act="cancel-ask"]'); await c('[data-act="cancel-why"]'); });
  await run('Today / cancelled day', mk('2027-01-18', { plan: { cancelled: { '2027-01-18': { reason: 'unwell' } } } }), '', async () => { await c('[data-act="day-more"]'); });
  await run('Today / chemo day tools', mk('2027-01-19'), '', async () => { await c('[data-act="day-more"]'); });
  await run('Today / easy day', mk('2027-01-21'), '');
  await run('Today / repeat offer', mk('2027-02-22'), '');
  await run('Today / repeat preview', mk('2027-02-22'), '', async () => { await c('[data-act="repeat-see"]'); });
  await run('Today / feel after a stop', mk('2027-01-18', { ui: { pretend: '2027-01-18', region: 'feel' } }), '');
  await run('Today / progress + history', A, '', async () => { await c('[data-act="region"][data-r="progress"]'); await c('[data-act="view"][data-v="history"]'); });
  await run('Today / supporters', A, '', async () => { await c('[data-act="region"][data-r="supporters"]'); });
  await run('Session strength + ready to go up', A, '#/session/2027-01-18');
  await run('Session bag', mk('2027-01-19'), '#/session/2027-01-19');
  await run('Round timer, ready', mk('2027-01-12'), '#/session/2027-01-12', async () => { await c('[data-act="rounds"]'); });
  await run('Round timer, round running', mk('2027-01-12'), '#/session/2027-01-12', async () => { await c('[data-act="rounds"]'); await c('[data-act="rt-go"]'); await c('[data-act="rt-skip"]'); });
  await run('Round timer, rest paused', mk('2027-01-12'), '#/session/2027-01-12', async () => { await c('[data-act="rounds"]'); await c('[data-act="rt-skip"]'); await c('[data-act="rt-skip"]'); });
  await run('Round timer, end screen', mk('2027-01-12'), '#/session/2027-01-12', async () => { await c('[data-act="rounds"]'); await c('[data-act="rt-go"]'); await c('[data-act="tool-ok"]'); });
  await run('Safety card, number saved', mk('2027-01-19'), '#/session/2027-01-19', async () => { await c('.sticky-foot [data-act="not-right"]'); });
  await run('Safety card, no number', mk('2027-01-19', { settings: { dumbbells: [], hasChair: true, helpline: '' } }), '#/session/2027-01-19', async () => { await c('.sticky-foot [data-act="not-right"]'); });
  await run('Stopped early tool', mk('2027-01-19'), '#/session/2027-01-19', async () => { await c('.sticky-foot [data-act="not-right"]'); await c('[data-act="tool-ok"]'); await c('[data-act="stop-why"]'); });
  await run('Session stopped early', mk('2027-01-19', { sessions: { '2027-01-19': { kind: 'bag', phase: 'foundation', week: 5, status: 'stopped', stop: { why: 'tired', note: 'Legs like lead' }, ex: {}, warm: [], timers: {} } } }), '#/session/2027-01-19');
  await run('Session + keypad', A, '#/session/2027-01-18', async () => { await c('[data-act="reps"]'); });
  await run('Session + scale', A, '#/session/2027-01-18', async () => { await c('[data-act="w-breath"]'); });
  await run('Session + text', A, '#/session/2027-01-18', async () => { await c('[data-act="w-note"]'); });
  await run('Session + exercise timer', mk('2027-01-21'), '#/session/2027-01-21', async () => { await c('[data-act="ex"][data-ex="farmer"]'); await c('[data-act="secs"][data-ex="farmer"]'); });
  await run('Test', A, '#/test/retest1');
  await run('Test + timer', A, '#/test/start', async () => { await c('[data-act="tf"][data-f="plank"]'); });
  await run('Test + date', A, '#/test/start', async () => { await c('[data-act="t-date"]'); });
  await run('Plan', A, '#/plan');
  await run('Plan + earlier dates + remove confirm', A, '#/plan', async () => { await c('[data-act="past-chemo"]'); await c('[data-act="chemo-ask"]'); });
  await run('Plan with cancelled, repeat and away confirm', mk('2027-02-24', { plan: { cancelled: { '2027-02-23': { reason: 'busy' } }, repeats: [10] } }), '#/plan', async () => { await c('[data-act="away-ask"]'); });
  await run('Plan + away range tool', A, '#/plan', async () => { await c('[data-act="away-add"]'); });
  await run('Plan + move chemo tool', A, '#/plan', async () => { await c('[data-act="chemo-move"]'); });
  await run('Settings', A, '#/settings');
  await run('Settings + helpline tool', A, '#/settings', async () => { await c('[data-act="helpline"]'); });
  console.log('TOTAL VIOLATIONS ' + total);
  await b.close();
})().catch(e => { console.log('CRASH', e.message.split('\n').slice(0, 5).join(' / ')); process.exit(1); });
