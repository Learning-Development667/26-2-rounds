/* Shared by the app suites: a browser page with the date fixed, and a pass/fail counter. */
const { chromium } = require('playwright');
const BARE = 'http://localhost:8262/index.html', EMU = 'http://localhost:8263/index.html';
let bad = 0, n = 0;
const ok = (name, c, x) => { n++; if (!c) { bad++; } console.log((c ? 'ok   ' : 'FAIL ') + name + (c || x === undefined ? '' : ' ' + JSON.stringify(x))); };
const end = () => { console.log('\n' + (n - bad) + ' of ' + n + ' passed'); process.exit(bad ? 1 : 0); };
async function phone(b, o) {
  o = o || {};
  const ctx = await b.newContext({ viewport: { width: o.w || 420, height: o.h || 900 }, serviceWorkers: 'block', reducedMotion: 'reduce', acceptDownloads: true });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  /* tick: a clock the test can run forward, for the round timer */
  if (o.tick) { await ctx.clock.install({ time: new Date(o.day + 'T09:00:00') }); } else { await ctx.clock.setFixedTime(new Date((o.day || '2027-01-04') + 'T09:00:00')); }
  if (o.auth) { await ctx.addInitScript((a) => { if (!localStorage.getItem('rounds262.auth') && !sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1'); localStorage.setItem('rounds262.auth', a); } }, o.auth); }
  const p = await ctx.newPage(); p.setDefaultTimeout(8000);
  p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message));
  p.day = (d) => ctx.clock.setFixedTime(new Date(d + 'T09:00:00'));
  p.go = async (h) => { await p.evaluate((x) => { location.hash = x; }, h); await p.waitForTimeout(120); };
  p.text = () => p.evaluate(() => document.querySelector('main').innerText);
  p.data = () => p.evaluate(() => JSON.parse(localStorage.getItem('rounds262.v2') || 'null'));
  return p;
}
/* Made-up health readings, in the shape the bridge saves, for the 14 days up to a date */
function madeUpHealth(to) {
  const days = {};
  for (let i = 0; i < 14; i++) {
    const d = new Date(Date.parse(to + 'T12:00:00Z') - i * 864e5).toISOString().slice(0, 10), one = (u, v) => ({ u, n: 1, min: v, max: v, avg: v, last: v });
    days[d] = { d, m: { resting_heart_rate: one('count/min', 70 + i % 4), heart_rate: { u: 'count/min', n: 200, min: 56, max: 121, avg: 82, last: 80 }, blood_oxygen_saturation: { u: '%', n: 5, min: 94, max: 99, avg: 96 + i % 3, last: 97 }, respiratory_rate: { u: 'count/min', n: 9, min: 12, max: 17, avg: 15 + i % 2, last: 15 }, step_count: { u: 'count', n: 40, min: 5, max: 400, avg: 90, last: 60, tot: 4120 + i * 611 % 5000 }, active_energy: { u: 'kJ', n: 40, min: 1, max: 90, avg: 28, last: 20, tot: 1000 }, heart_rate_variability: one('ms', 30 + i % 5) },
      sleep: { asleep: 390 + (i * 37) % 90, start: '23:10', end: '06:40' }, hrH: Array.from({ length: 24 }, (x, h) => (h < 21 ? 60 + h : null)), w: i ? undefined : [{ name: 'Boxing', start: '10:00', min: 22, hrAvg: 104, hrMax: 121, curve: [80, 95, 110, 121, 100] }] };
  }
  return { at: Date.parse(to + 'T08:30:00'), got: Date.parse(to + 'T08:31:00'), days };
}
module.exports = { madeUpHealth, chromium, BARE, EMU, ok, end, phone };
