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
  await ctx.clock.setFixedTime(new Date((o.day || '2027-01-04') + 'T09:00:00'));
  if (o.auth) { await ctx.addInitScript((a) => { if (!localStorage.getItem('rounds262.auth') && !sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1'); localStorage.setItem('rounds262.auth', a); } }, o.auth); }
  const p = await ctx.newPage(); p.setDefaultTimeout(8000);
  p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message));
  p.day = (d) => ctx.clock.setFixedTime(new Date(d + 'T09:00:00'));
  p.go = async (h) => { await p.evaluate((x) => { location.hash = x; }, h); await p.waitForTimeout(120); };
  p.text = () => p.evaluate(() => document.querySelector('main').innerText);
  p.data = () => p.evaluate(() => JSON.parse(localStorage.getItem('rounds262.v2') || 'null'));
  return p;
}
module.exports = { chromium, BARE, EMU, ok, end, phone };
