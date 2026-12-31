/* The health bridge (bridge/src/index.js), run in Node against the local Firestore emulator. Every reading is made up (see hae-sample.js).
   Needs the test kit running: sh tests/kit/serve.sh */
const path = require('path');
const { pathToFileURL } = require('url');
const L = require('../kit/lib.js');
const S = require('./hae-sample.js');
const PID = 'demo-cor2';
const FS = L.docs(PID);
const KEY = 'test-key-not-a-real-one-0123456789';
const ENV = { HEALTH_KEY: KEY, FIRESTORE_URL: FS, FIRESTORE_TOKEN: 'owner' };
const D1 = '2027-03-23', D2 = '2027-03-24', D3 = '2027-03-25', DB = '2027-03-26';
let fails = 0, n = 0;
function ok(name, cond, extra) { n++; if (!cond) { fails++; console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra).slice(0, 300)); } else { console.log('ok  ', name); } }

(async () => {
  const bridge = (await import(pathToFileURL(path.join(__dirname, '..', '..', 'bridge', 'src', 'index.js')).href)).default;
  const call = async (method, route, body, key) => {
    const headers = {};
    if (key !== null) { headers['X-Rounds-Key'] = key || KEY; }
    let text;
    if (body !== undefined) { text = typeof body === 'string' ? body : JSON.stringify(body); headers['Content-Type'] = 'application/json'; headers['Content-Length'] = String(Buffer.byteLength(text)); }
    const res = await bridge.fetch(new Request('https://bridge.test' + route, { method, headers, body: text }), ENV);
    return { status: res.status, data: await res.json() };
  };
  const get = async (p) => {
    const r = await fetch(FS + '/' + p, { headers: { Authorization: 'Bearer owner' } });
    if (r.status !== 200) { return null; }
    const d = await r.json(), o = {};
    for (const [k, v] of Object.entries(d.fields || {})) { o[k] = v.stringValue != null ? v.stringValue : v.integerValue != null ? Number(v.integerValue) : v.doubleValue; }
    return o;
  };
  const sumOf = async (day) => { const d = await get('private/state/health/' + day); return d ? JSON.parse(d.sum) : null; };

  await L.clear(PID);

  /* ---- the door ---- */
  let r = await call('GET', '/ping', undefined, null);
  ok('H1 /ping answers without a key', r.status === 200 && r.data.ok === true);
  r = await call('POST', '/health', S.day(D1), null);
  ok('H2 no key: 401 and nothing saved', r.status === 401 && !(await get('private/state/health/' + D1)), r);
  ok('H2b no key: the answer says no header arrived', /No X-Rounds-Key header/.test(r.data.reason || ''), r.data);
  r = await call('POST', '/health', S.day(D1), 'wrong-key-wrong-key-wrong');
  ok('H3 wrong key: 401', r.status === 401);
  ok('H3b wrong key: the answer gives the length sent and nothing of the real key', /25 characters long/.test(r.data.reason || '') && !r.data.reason.includes(KEY) && !r.data.reason.includes(String(KEY.length)), r.data);
  r = await bridge.fetch(new Request('https://bridge.test/health', { method: 'POST', headers: { 'X-Rounds-Key': 'short' }, body: '{}' }), Object.assign({}, ENV, { HEALTH_KEY: 'short' }));
  ok('H4 a key under 16 characters is never accepted', r.status === 401);
  r = await bridge.fetch(new Request('https://bridge.test/last', { headers: { 'X-Rounds-Key': '  ' + KEY + ' ' } }), Object.assign({}, ENV, { HEALTH_KEY: KEY + '\n' }));
  ok('H4b spaces or a line break around a pasted key are ignored', r.status === 200, r.status);
  r = await call('POST', '/health', 'not json at all');
  ok('H5 not JSON: 400', r.status === 400 && r.data.error === 'not-json');
  r = await call('GET', '/nowhere', undefined);
  ok('H6 anything else: 404', r.status === 404);

  /* ---- a normal day ---- */
  r = await call('POST', '/health', S.day(D1));
  ok('H7 a day is accepted', r.status === 200 && r.data.ok === true && r.data.days === 1 && r.data.workouts === 1, r.data);
  const doc1 = await get('private/state/health/' + D1);
  ok('H8 saved under private/state/health/' + D1 + ' with day, at, sum and json', doc1 && doc1.day === D1 && doc1.at > 0 && typeof doc1.sum === 'string' && typeof doc1.json === 'string');
  let s = JSON.parse(doc1.sum);
  ok('H9 steps added up', s.m.step_count.tot === 3600, s.m.step_count);
  ok('H10 pushes added up', s.m.push_count.tot === 750, s.m.push_count);
  ok('H11 active energy added up', s.m.active_energy.tot === 307.5 && s.m.active_energy.u === 'kcal', s.m.active_energy);
  ok('H12 resting heart rate as recorded', s.m.resting_heart_rate.last === 58);
  ok('H13 HRV averaged, not added', s.m.heart_rate_variability.avg === 43 && s.m.heart_rate_variability.tot === undefined, s.m.heart_rate_variability);
  ok('H14 heart rate: 900 readings, lowest and highest kept', s.m.heart_rate.n === 900 && s.m.heart_rate.max === 156 && s.m.heart_rate.min < 70, s.m.heart_rate);
  ok('H15 heart rate hour by hour: 24 slots, empty at night, high in the session hour', s.hrH.length === 24 && s.hrH[3] === null && s.hrH[8] > 100 && s.hrH[12] < 90, s.hrH);
  ok('H16 sleep: the night in minutes against the morning it ended', s.sleep && s.sleep.asleep === 420 && s.sleep.deep === 75 && s.sleep.rem === 120 && s.sleep.start === '23:10' && s.sleep.end === '06:40', s.sleep);
  const w = s.w && s.w[0];
  ok('H17 workout: name, times and minutes', w && w.name === 'Boxing' && w.start === '08:00' && w.end === '08:45' && w.min === 45, w);
  ok('H18 workout heart rate: average and highest from the readings, a point a minute', w && w.hrAvg === 136 && w.hrMax === 154 && w.curve.length === 45, w && { a: w.hrAvg, m: w.hrMax, c: w.curve && w.curve.length });
  ok('H19 workout extras kept as recorded', w && w.x && w.x.activeEnergyBurned.q === 312.4 && w.x.intensity.q === 7.1 && w.recovery.length === 3, w && w.x);

  /* ---- sending again changes nothing ---- */
  await new Promise((res) => setTimeout(res, 20));
  r = await call('POST', '/health', S.day(D1));
  const doc1b = await get('private/state/health/' + D1);
  ok('H20 the same send again: same figures, later time', doc1b.sum === doc1.sum && doc1b.json === doc1.json && doc1b.at > doc1.at);

  /* ---- a later send adds to the day ---- */
  r = await call('POST', '/health', S.day(D1, { from: 22 * 60, to: 24 * 60, noSleep: true, noWorkout: true }));
  s = await sumOf(D1);
  ok('H21 a later send adds the evening to the same day', s.m.step_count.tot === 3600 + 320 + 330 && s.m.heart_rate.n === 1020 && s.sleep.asleep === 420 && s.w.length === 1, { st: s.m.step_count.tot, hr: s.m.heart_rate.n });

  /* ---- two days in one send, and a night sent stage by stage ---- */
  const two = S.day(D2);
  two.data.metrics = two.data.metrics.concat(S.day(D3, { noWorkout: true }).data.metrics);
  r = await call('POST', '/health', two);
  ok('H22 two days in one send: two documents', r.data.days === 2 && !!(await sumOf(D2)) && !!(await sumOf(D3)), r.data);
  /* A catch-up of 40 days in one send: the free plan allows about 50 calls out per send, so it must not cost one per day */
  const many = { data: { metrics: [], workouts: [] } }, manyDays = [];
  for (let i = 0; i < 40; i++) { const d = new Date(Date.parse('2027-05-01T00:00:00Z') + i * 86400000).toISOString().slice(0, 10); manyDays.push(d); const one = S.day(d, { from: 600, to: 660, noSleep: true }); many.data.metrics.push(...one.data.metrics); many.data.workouts.push(...one.data.workouts); }
  const realFetch = global.fetch; let calls = 0;
  global.fetch = (...a) => { calls++; return realFetch(...a); };
  r = await call('POST', '/health', many);
  global.fetch = realFetch;
  const got = await Promise.all(manyDays.map((d) => get('private/state/health/' + d)));
  ok('H22b 40 days in one send: all 40 saved, in no more than 4 calls out', r.data.days === 40 && got.every(Boolean) && calls <= 4, { days: r.data.days, saved: got.filter(Boolean).length, calls });
  r = await call('POST', '/health', S.stages(DB));
  s = await sumOf(DB);
  ok('H23 a night sent stage by stage is added up', s && s.sleep && s.sleep.asleep === 255 && s.sleep.deep === 45 && s.sleep.awake === 10 && s.sleep.start === '23:10' && s.sleep.end === '03:35', s && s.sleep);

  /* ---- sleep that arrives in pieces ---- */
  const row = (start, end, o) => ({ data: { metrics: [{ name: 'sleep_analysis', units: 'hr', data: [Object.assign({ date: end, sleepStart: start, sleepEnd: end }, o)] }] } });
  const N = '2027-02-10', N0 = '2027-02-09', t = (d, h) => d + ' ' + h + ':00 +0000';
  await call('POST', '/health', row(t(N0, '22:30'), t(N0, '23:50'), { totalSleep: 80 / 60, core: 80 / 60 }));
  await call('POST', '/health', row(t(N0, '23:50'), t(N, '05:10'), { totalSleep: 5, core: 3, deep: 1, rem: 1 }));
  await call('POST', '/health', row(t(N, '05:16'), t(N, '06:50'), { totalSleep: 94 / 60, core: 94 / 60 }));
  s = await sumOf(N);
  ok('H23b a night sent in three pieces is added together, evening included', s.sleep.asleep === 474 && s.sleep.start === '22:30' && s.sleep.end === '06:50', s.sleep);
  ok('H23c and none of it is counted on the evening before', !((await sumOf(N0)) || {}).sleep);
  await call('POST', '/health', row(t(N, '05:16'), t(N, '06:50'), { totalSleep: 94 / 60 }));
  ok('H23d sending a piece twice changes nothing', (await sumOf(N)).sleep.asleep === 474);
  await call('POST', '/health', row(t(N0, '22:30'), t(N, '06:50'), { totalSleep: 8, core: 6, deep: 1, rem: 1 }));
  s = await sumOf(N); ok('H23e the whole night sent later replaces the pieces', s.sleep.asleep === 480 && s.sleep.deep === 60, s.sleep);
  await call('POST', '/health', row(t(N, '14:00'), t(N, '14:40'), { totalSleep: 40 / 60 }));
  s = await sumOf(N); ok('H23f an afternoon nap is added on', s.sleep.asleep === 520 && s.sleep.end === '14:40', s.sleep);
  await call('POST', '/health', row(t('2027-02-11', '23:00'), t('2027-02-12', '06:00'), { asleep: 1.5, totalSleep: 6.5, core: 4, deep: 0.5, rem: 0.5 }));
  ok('H23g the full total is used, not only the part with no stage', (await sumOf('2027-02-12')).sleep.asleep === 390, (await sumOf('2027-02-12')).sleep);
  /* A short night saved by the earlier bridge, put right by sending the day again */
  const O = '2027-02-14';
  await fetch(FS + '/private/state/health/' + O, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { json: { stringValue: JSON.stringify({ m: {}, seg: {}, w: {}, sleep: { asleep: 94, core: 94, deep: 0, rem: 0, awake: 0, inBed: 0, start: '05:16', end: '06:50' } }) } } }) });
  await call('POST', '/health', row(t('2027-02-13', '22:40'), t(O, '06:50'), { totalSleep: 7.5, core: 5, deep: 1, rem: 1.5 }));
  ok('H23h a short night saved before is put right by sending it again', (await sumOf(O)).sleep.asleep === 450, (await sumOf(O)).sleep);
  /* Stage by stage, with a phone and a watch both recording, and part of it before midnight */
  const Q = '2027-02-16', Q0 = '2027-02-15', st = (a, b, v) => ({ startDate: a, endDate: b, value: v, qty: 1 });
  await call('POST', '/health', { data: { metrics: [{ name: 'sleep_analysis', units: 'hr', data: [st(t(Q0, '22:00'), t(Q0, '23:30'), 'Core'), st(t(Q0, '23:30'), t(Q, '01:00'), 'Deep'), st(t(Q0, '22:15'), t(Q, '01:00'), 'Asleep'), st(t(Q, '01:00'), t(Q, '01:10'), 'Awake'), st(t(Q, '01:10'), t(Q, '05:00'), 'REM')] }] } });
  s = await sumOf(Q); ok('H23i stages before midnight count, and the same minutes are never counted twice', s.sleep.asleep === 410 && s.sleep.start === '22:00' && s.sleep.end === '05:00', s.sleep);

  /* ---- a very busy day is thinned to fit ---- */
  r = await call('POST', '/health', S.busy(D3));
  const doc3 = await get('private/state/health/' + D3);
  let parsed = null; try { parsed = JSON.parse(doc3.json); } catch (e) { parsed = null; }
  ok('H24 a busy day still fits one document and is still whole JSON', r.status === 200 && doc3.json.length <= 900 * 1024 && parsed !== null, { st: r.status, len: doc3 && doc3.json.length });
  s = JSON.parse(doc3.sum);
  ok('H25 thinned to a reading a minute, and the day\'s earlier readings kept', s.m.heart_rate.n === 1440 && s.m.step_count.tot === 3600 && s.sleep.asleep === 420, { hr: s.m.heart_rate.n, st: s.m.step_count && s.m.step_count.tot });

  /* ---- what the last send held ---- */
  r = await call('GET', '/last', undefined);
  ok('H26 /last says what the last send held', r.status === 200 && r.data.at > 0 && r.data.result.metrics.includes('heart_rate') && r.data.result.days === 1, r.data);
  r = await call('GET', '/last', undefined, null);
  ok('H27 /last needs the key', r.status === 401);

  /* ---- the rules: nobody but the owner can read it ---- */
  const other = await L.signIn('someone@example.com');
  const res = await fetch(FS + '/private/state/health/' + D1, { headers: { Authorization: 'Bearer ' + other.idToken } });
  ok('H28 someone else signed in cannot read a health day', res.status === 403, res.status);
  const anon = await fetch(FS + '/private/state/health/' + D1);
  ok('H29 nobody signed out can read a health day', anon.status === 403, anon.status);

  console.log('\n' + (n - fails) + ' of ' + n + ' passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH', e && e.stack || e); process.exit(1); });
