/* Made-up chemo and away dates for the tests. They are NOT Mark's: his real dates are private, live only in his
   own log and his private synced copy, and must never be written into any file in this repo. */
const { execSync } = require('child_process');
const vm = require('vm');
const K = require('./paths.js');
const CHEMO = ['2026-12-23', '2026-12-30', '2027-01-19', '2027-02-09', '2027-03-09', '2027-03-25'];
const AWAY = [{ from: '2027-04-05', to: '2027-04-09' }];
/* Seeds the made-up dates on a fresh device before the first page load */
async function seedDates(ctx) {
  await ctx.addInitScript((d) => {
    try { if (!localStorage.getItem('rounds262') && !sessionStorage.getItem('dates-seeded')) { sessionStorage.setItem('dates-seeded', '1'); localStorage.setItem('rounds262', JSON.stringify({ v: 5, plan: { chemo: d.c, away: d.a } })); } } catch (e) { /* about:blank */ }
  }, { c: CHEMO, a: AWAY });
}
/* The starting dates that versions before 0.5.0 came with. They are read from git history, where they already
   are, so the clean-up of old phones can be tested without writing them into a file. Null without history. */
function oldBuiltIn() {
  try {
    const src = execSync('git show 071799d:content/plan.js', { cwd: K.ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const box = { window: {} };
    vm.runInNewContext(src + ';window.__P = PLAN;', box);
    const P = box.window.__P;
    return { chemo: P.chemo.slice(), away: P.away.map((a) => ({ from: a.from, to: a.to })) };
  } catch (e) { return null; }
}
module.exports = { CHEMO, AWAY, seedDates, oldBuiltIn };
