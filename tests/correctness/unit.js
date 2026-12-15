/* Truth table for mergeStates, run inside the real script (a hook is added on the fly; the site copy is not changed) */
const { chromium } = require('playwright');
const fs = require('fs');
/* the correctness copy of the site that kit/serve.sh builds, or a folder given on the command line */
const which = process.argv[2] || require('../kit/paths.js').work('cor/');
const PORT = 8352;
(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ serviceWorkers: 'block' });
  const p = await c.newPage();
  const src = fs.readFileSync(require('path').join(which, 'js/scripts.js'), 'utf8');
  const i = src.lastIndexOf('})();');
  const hooked = src.slice(0, i) + 'window.__T = { mergeStates: mergeStates, explode: explode, fresh: fresh, migrate: migrate };\n' + src.slice(i);
  await p.route('**/js/scripts.js*', (r) => r.fulfill({ contentType: 'application/javascript', body: hooked }));
  await p.route('**/js/config.js*', (r) => r.abort());
  p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await p.goto('http://localhost:' + PORT + '/index.html');
  await p.waitForFunction(() => !!window.__T);
  const res = await p.evaluate(() => {
    const T = window.__T, out = [];
    const F = () => T.fresh();
    const D = F();
    const mk = (fn, stamps) => { const s = F(); fn(s); const m = T.migrate(JSON.parse(JSON.stringify(s))); m.stamps = stamps || {}; return m; };
    const sess = (note) => ({ kind: 'band', status: 'done', ex: {}, warm: [], timers: {}, note });
    const de = (id, text) => ({ id, date: '2026-12-01', time: '08:00', feeling: 3, energy: 3, text, shared: false });
    const sf = (id, date, note) => ({ id, date, time: '09:00', iso: date, what: 'Band circuit', why: '', note });
    function row(name, how, L, R, pick, want) {
      let got;
      try { got = JSON.stringify(pick(T.mergeStates(L, R, how))); } catch (e) { got = 'THROW ' + e.message; }
      out.push((got === JSON.stringify(want) ? 'ok   ' : 'DIFF ') + how.padEnd(5) + ' ' + name + (got === JSON.stringify(want) ? '' : '\n        got  ' + got + '\n        want ' + JSON.stringify(want)));
    }
    const db = (s) => s.settings.dumbbells, st = (k) => (s) => s.stamps[k] || 0;
    ['join', 'merge'].forEach((how) => {
      /* always-present part (dumbbells): default / undated / dated on each side */
      row('set: L default,  R default', how, mk(() => {}), mk(() => {}), db, []);
      row('set: L undated,  R default            -> L', how, mk((s) => { s.settings.dumbbells = [4, 6]; }), mk(() => {}), db, [4, 6]);
      row('set: L default,  R undated            -> R', how, mk(() => {}), mk((s) => { s.settings.dumbbells = [4, 6]; }), db, [4, 6]);
      row('set: L dated,    R default            -> L', how, mk((s) => { s.settings.dumbbells = [4, 6]; }, { 'set/dumbbells': 500 }), mk(() => {}), db, [4, 6]);
      row('set: L dated back to default, R undated -> L', how, mk(() => {}, { 'set/dumbbells': 500 }), mk((s) => { s.settings.dumbbells = [8]; }), db, []);
      row('set: L default,  R dated              -> R', how, mk(() => {}), mk((s) => { s.settings.dumbbells = [8]; }, { 'set/dumbbells': 500 }), db, [8]);
      row('set: L undated,  R dated              -> R', how, mk((s) => { s.settings.dumbbells = [4]; }), mk((s) => { s.settings.dumbbells = [8]; }, { 'set/dumbbells': 500 }), db, [8]);
      row('set: L undated,  R dated back to default -> R', how, mk((s) => { s.settings.dumbbells = [4]; }), mk(() => {}, { 'set/dumbbells': 500 }), db, []);
      row('set: L dated,    R undated            -> L', how, mk((s) => { s.settings.dumbbells = [4]; }, { 'set/dumbbells': 500 }), mk((s) => { s.settings.dumbbells = [8]; }), db, [4]);
      row('set: L newer,    R older              -> L', how, mk((s) => { s.settings.dumbbells = [4]; }, { 'set/dumbbells': 900 }), mk((s) => { s.settings.dumbbells = [8]; }, { 'set/dumbbells': 500 }), db, [4]);
      row('set: L older,    R newer              -> R', how, mk((s) => { s.settings.dumbbells = [4]; }, { 'set/dumbbells': 500 }), mk((s) => { s.settings.dumbbells = [8]; }, { 'set/dumbbells': 900 }), db, [8]);
      row('set: stamp kept is the newer real one', how, mk((s) => { s.settings.dumbbells = [4]; }, { 'set/dumbbells': 500 }), mk((s) => { s.settings.dumbbells = [8]; }, { 'set/dumbbells': 900 }), st('set/dumbbells'), 900);
      row('set: no made-up stamp for undated winner', how, mk((s) => { s.settings.dumbbells = [4]; }), mk(() => {}), st('set/dumbbells'), 0);
      /* boolean and text */
      row('chair: L undated true, R default      -> true', how, mk((s) => { s.settings.hasChair = true; }), mk(() => {}), (s) => s.settings.hasChair, true);
      row('sound: L undated off,  R default      -> off', how, mk((s) => { s.settings.sound = false; }), mk(() => {}), (s) => s.settings.sound, false);
      row('intro: both undated, differ           -> ' + (how === 'join' ? 'R' : 'L'), how, mk((s) => { s.settings.intro = 'mine'; }), mk((s) => { s.settings.intro = 'cloud'; }), (s) => s.settings.intro, how === 'join' ? 'cloud' : 'mine');
      /* keyed part (a session, a diary entry) */
      const day = '2026-12-01';
      row('s: only L, undated                    -> kept', how, mk((s) => { s.sessions[day] = sess('L'); }), mk(() => {}), (s) => (s.sessions[day] || {}).note, 'L');
      row('s: only R, undated                    -> taken', how, mk(() => {}), mk((s) => { s.sessions[day] = sess('R'); }), (s) => (s.sessions[day] || {}).note, 'R');
      row('s: both undated, differ               -> ' + (how === 'join' ? 'R' : 'L'), how, mk((s) => { s.sessions[day] = sess('L'); }), mk((s) => { s.sessions[day] = sess('R'); }), (s) => (s.sessions[day] || {}).note, how === 'join' ? 'R' : 'L');
      row('s: L undated, R deleted (dated)       -> deleted', how, mk((s) => { s.sessions[day] = sess('L'); }), mk(() => {}, { ['s/' + day]: 500 }), (s) => !!s.sessions[day], false);
      row('s: L dated older, R deleted later     -> deleted', how, mk((s) => { s.sessions[day] = sess('L'); }, { ['s/' + day]: 400 }), mk(() => {}, { ['s/' + day]: 500 }), (s) => !!s.sessions[day], false);
      row('s: L dated newer, R deleted earlier   -> kept', how, mk((s) => { s.sessions[day] = sess('L'); }, { ['s/' + day]: 600 }), mk(() => {}, { ['s/' + day]: 500 }), (s) => (s.sessions[day] || {}).note, 'L');
      row('s: L deleted later, R dated older     -> deleted', how, mk(() => {}, { ['s/' + day]: 600 }), mk((s) => { s.sessions[day] = sess('R'); }, { ['s/' + day]: 500 }), (s) => !!s.sessions[day], false);
      row('s: L deleted (dated), R undated       -> deleted', how, mk(() => {}, { ['s/' + day]: 600 }), mk((s) => { s.sessions[day] = sess('R'); }), (s) => !!s.sessions[day], false);
      row('s: L deleted earlier, R dated newer   -> R', how, mk(() => {}, { ['s/' + day]: 400 }), mk((s) => { s.sessions[day] = sess('R'); }, { ['s/' + day]: 500 }), (s) => (s.sessions[day] || {}).note, 'R');
      row('s: cleared L (no stamps), R has it    -> R', how, mk(() => {}), mk((s) => { s.sessions[day] = sess('R'); }, { ['s/' + day]: 500 }), (s) => (s.sessions[day] || {}).note, 'R');
      row('d: only L undated + only R undated    -> both', how, mk((s) => { s.diary.push(de('d1700000000001', 'L')); }), mk((s) => { s.diary.push(de('d1700000000002', 'R')); }), (s) => s.diary.map((e) => e.text), ['L', 'R']);
    });
    /* first join, both undated and different: lists are blended against the starting values */
    const ch = D.plan.chemo, aw = D.plan.away;
    row('blend dumbbells', 'join', mk((s) => { s.settings.dumbbells = [4, 6]; }), mk((s) => { s.settings.dumbbells = [6, 8]; }), db, [4, 6, 8]);
    row('blend dumbbells gets a real stamp', 'join', mk((s) => { s.settings.dumbbells = [4, 6]; }), mk((s) => { s.settings.dumbbells = [6, 8]; }), (s) => s.stamps['set/dumbbells'] > 1e12, true);
    row('blend chemo: each device moved a different date', 'join',
      mk((s) => { s.plan.chemo = ch.filter((d) => d !== ch[0]).concat(['2027-04-20']); }), mk((s) => { s.plan.chemo = ch.filter((d) => d !== ch[1]).concat(['2027-04-21']); }),
      (s) => s.plan.chemo, ch.filter((d) => d !== ch[0] && d !== ch[1]).concat(['2027-04-20', '2027-04-21']).sort());
    row('blend away: L removed the default, R added one', 'join',
      mk((s) => { s.plan.away = []; }), mk((s) => { s.plan.away = aw.concat([{ from: '2027-03-01', to: '2027-03-02' }]); }), (s) => s.plan.away, [{ from: '2027-03-01', to: '2027-03-02' }]);
    row('blend safety: union, oldest first', 'join',
      mk((s) => { s.safety = [sf('s1700000000002', '2026-11-20', 'L')]; }), mk((s) => { s.safety = [sf('s1700000000001', '2026-11-10', 'R1'), sf('s1700000000003', '2026-11-30', 'R2')]; }), (s) => s.safety.map((e) => e.note), ['R1', 'L', 'R2']);
    row('blend cancelled: union of days, cloud wins a clash', 'join',
      mk((s) => { s.plan.cancelled = { '2026-12-02': { reason: 'unwell' }, '2026-12-03': { reason: 'unwell' } }; }), mk((s) => { s.plan.cancelled = { '2026-12-03': { reason: 'busy' }, '2026-12-04': { reason: 'busy' } }; }),
      (s) => Object.keys(s.plan.cancelled).sort().map((k) => k + ':' + s.plan.cancelled[k].reason), ['2026-12-02:unwell', '2026-12-03:busy', '2026-12-04:busy']);
    row('no blend once either side is dated (L dated wins whole)', 'join', mk((s) => { s.settings.dumbbells = [4, 6]; }, { 'set/dumbbells': 500 }), mk((s) => { s.settings.dumbbells = [6, 8]; }), db, [4, 6]);
    row('no blend in an ordinary merge', 'merge', mk((s) => { s.settings.dumbbells = [4, 6]; }), mk((s) => { s.settings.dumbbells = [6, 8]; }), db, [4, 6]);
    row('repeats are not blended (cloud wins)', 'join', mk((s) => { s.plan.repeats = [2]; }), mk((s) => { s.plan.repeats = [3, 3]; }), (s) => s.plan.repeats, [3, 3]);
    /* pub: what either copy lists is checked again */
    row('pub join: L newer, R lists another item', 'join', mk((s) => { s.pub = { d1700000000001: 'h1' }; }, { pub: 900 }), mk((s) => { s.pub = { d1700000000002: 'h2', '~sum': 'x' }; }, { pub: 500 }), (s) => s.pub, { d1700000000001: 'h1', d1700000000002: '', '~sum': '' });
    row('pub join: R newer, L lists another item', 'join', mk((s) => { s.pub = { d1700000000001: 'h1' }; }, { pub: 500 }), mk((s) => { s.pub = { d1700000000002: 'h2' }; }, { pub: 900 }), (s) => s.pub, { d1700000000002: 'h2', d1700000000001: '' });
    row('pub merge: same', 'merge', mk((s) => { s.pub = { d1700000000001: 'h1' }; }, { pub: 500 }), mk((s) => { s.pub = { d1700000000002: 'h2' }; }, { pub: 900 }), (s) => s.pub, { d1700000000002: 'h2', d1700000000001: '' });
    row('pub adopt: cloud as it is', 'adopt', mk((s) => { s.pub = { d1700000000001: 'h1' }; }, { pub: 900 }), mk((s) => { s.pub = { d1700000000002: 'h2' }; }, { pub: 500 }), (s) => s.pub, { d1700000000002: 'h2' });
    row('adopt: cloud as it is', 'adopt', mk((s) => { s.settings.dumbbells = [4]; }, { 'set/dumbbells': 900 }), mk(() => {}), db, []);
    /* helpline and ui always stay local */
    row('helpline stays local', 'join', mk((s) => { s.settings.helpline = '0161 000 0000'; }), mk(() => {}), (s) => s.settings.helpline, '0161 000 0000');
    /* idempotence: joining the result with the cloud again changes nothing */
    (function () {
      const L = mk((s) => { s.settings.dumbbells = [4, 6]; s.safety = [sf('s1700000000002', '2026-11-20', 'L')]; s.sessions['2026-12-01'] = sess('L'); }), R = mk((s) => { s.settings.dumbbells = [6, 8]; s.safety = [sf('s1700000000001', '2026-11-10', 'R1')]; });
      const one = T.mergeStates(L, R, 'join'), two = T.mergeStates(one, R, 'join');
      const same = JSON.stringify(T.explode(one)) === JSON.stringify(T.explode(two));
      out.push((same ? 'ok   ' : 'DIFF ') + 'join  joining twice gives the same parts');
    })();
    return out;
  });
  console.log(which.toUpperCase() + '\n' + res.join('\n'));
  console.log(res.filter((x) => x.startsWith('DIFF')).length + ' differ of ' + res.length);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
