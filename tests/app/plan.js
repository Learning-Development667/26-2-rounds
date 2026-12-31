/* The programme file: every day of the 15 weeks, every session at every level. */
const P = require('../../content/programme.js');
let bad = 0, n = 0;
const ok = (name, c, x) => { n++; if (!c) { bad++; } console.log((c ? 'ok   ' : 'FAIL ') + name + (c || x === undefined ? '' : ' ' + JSON.stringify(x))); };
const add = (iso, d) => { const t = new Date(iso + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + d); return t.toISOString().slice(0, 10); };
ok('P1 week 1 starts on a Monday', new Date(P.start + 'T12:00:00Z').getUTCDay() === 1);
ok('P2 race day is the Sunday of the last week', add(P.start, P.weeks * 7 - 1) === P.race);
ok('P3 phases cover every week once', Array.from({ length: P.weeks }, (_, i) => P.phases.filter((f) => i + 1 >= f.from && i + 1 <= f.to).length).every((c) => c === 1));
ok('P4 no training on Wednesday, light on Thursday, every week', [P.week, P.taperWeek].every((w) => w[2] === 'rest' && w[3] === 'light'));
ok('P5 the two strength days are never next to each other', (() => { const w = P.week, a = w.indexOf('strengthA'), b = w.indexOf('strengthB'); return Math.abs(a - b) > 1 && Math.abs(a - b) < 6; })());
const sids = ['strengthA', 'strengthB', 'bag', 'walkShort', 'walkLong', 'light', 'test', 'taperStrength', 'taperWalk', 'loosen'];
let broken = [], heads = [];
for (const sid of sids) {
  for (let l = 1; l <= P.maxLevel; l++) {
    const s = P.session(sid, { strengthA: l, strengthB: l, bag: l, walk: l }, 5);
    if (!s || !s.title || !s.lead || !(s.minutes > 0) || /undefined|NaN|null/.test(JSON.stringify(s).replace(/"track":null/g, ''))) { broken.push(sid + l); }
    if (!s.parts.some((p) => /stretch/i.test(p.h))) { heads.push(sid + l); }
  }
}
ok('P6 every session builds at every level', !broken.length, broken);
ok('P7 every session ends with stretches', !heads.length, heads);
const main = ['strengthA', 'strengthB', 'bag', 'walkShort', 'walkLong', 'test'];
ok('P8 every main session has a warm-up and a cool-down', main.every((sid) => { const h = P.session(sid, {}, 1).parts.map((p) => p.h); return h.includes('Warm-up') && h.includes('Cool-down'); }));
const work = (t, l) => t === 'bag' ? P.bagLevels[l].rounds * P.bagLevels[l].mins : t === 'walk' ? P.walkMins('walkLong', l) : P.strengthLevels[l].rounds * (8 + 2 * P.strengthLevels[l].step);
const down = [], jump = [];
for (const t of Object.keys(P.tracks)) { for (let l = 2; l <= P.maxLevel; l++) { const a = work(t, l - 1), b = work(t, l); if (b <= a) { down.push([t, l, a, b]); } if (b > a * 1.35) { jump.push([t, l, a, b]); } } }
ok('P9 every level up is more work than the one before', !down.length, down);
ok('P10 no level up is more than about a third harder', !jump.length, jump);
ok('P11 the punch bag starts at 3 rounds of 2 minutes', P.bagLevels[1].rounds === 3 && P.bagLevels[1].mins === 2);
ok('P12 punch bag and walks carry the once-a-week limit', P.tracks.bag.cv && P.tracks.walk.cv && !P.tracks.strengthA.cv && !P.tracks.strengthB.cv);
const text = JSON.stringify(P) + sids.map((s) => JSON.stringify(P.session(s, {}, 1))).join('');
ok('P13 no em dashes', !/\u2014/.test(text));
console.log('\n' + (n - bad) + ' of ' + n + ' passed');
process.exit(bad ? 1 : 0);
