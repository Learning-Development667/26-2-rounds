/* 26.2 Rounds health bridge: a small Cloudflare Worker on the free plan.
   Health Auto Export (on Mark's iPhone) sends his Apple Health readings here; the bridge saves them, one document a day,
   in his private area of the app's Firebase project (private/state/health/{YYYY-MM-DD}). Nothing here is public, nothing
   is interpreted: readings are kept as recorded, with simple totals and averages worked out for the app to show.

   Routes:
     GET  /ping     is it running
     POST /health   Health Auto Export's JSON, with the header X-Rounds-Key: <HEALTH_KEY>
     GET  /last     what the last send held (counts, names, any problems), same header

   Secrets (set by the deploy workflow from GitHub repository secrets, never in the repo):
     HEALTH_KEY                the key Health Auto Export sends in the X-Rounds-Key header
     FIREBASE_SERVICE_ACCOUNT  the Firebase service account JSON for the project (Project settings > Service accounts)
   For the tests only: FIRESTORE_URL and FIRESTORE_TOKEN point it at the local emulator instead. */

const MAX_BODY = 25 * 1024 * 1024;
const MAX_DOC = 900 * 1024;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname === '/ping') { return json({ ok: true, name: '26.2 Rounds health bridge' }); }
      if (url.pathname === '/health' && request.method === 'POST') {
        if (!(await keyOk(request, env))) { return json(keyProblem(request), 401); }
        const len = Number(request.headers.get('content-length') || 0);
        if (len > MAX_BODY) { return json({ error: 'too-big' }, 413); }
        const text = await request.text();
        if (text.length > MAX_BODY) { return json({ error: 'too-big' }, 413); }
        let body;
        try { body = JSON.parse(text); } catch (e) { return json({ error: 'not-json' }, 400); }
        return json(await ingest(await firestore(env), body));
      }
      if (url.pathname === '/last' && request.method === 'GET') {
        if (!(await keyOk(request, env))) { return json(keyProblem(request), 401); }
        const fs = await firestore(env);
        const d = await fs.get('private/bridge');
        return json(d ? { at: num(d.at), result: d.result ? JSON.parse(d.result) : null } : { at: null });
      }
      return json({ error: 'not-found' }, 404);
    } catch (e) {
      return json({ error: 'failed', message: String(e && e.message || e).slice(0, 300) }, 500);
    }
  }
};

function json(o, status) { return new Response(JSON.stringify(o), { status: status || 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } }); }
function num(v) { return v == null ? null : Number(v); }

/* The key is compared by its SHA-256, so the comparison takes the same time whatever was sent */
async function keyOk(request, env) {
  /* Spaces or a line break picked up when copying and pasting the key are ignored */
  const want = String(env.HEALTH_KEY || '').trim();
  const got = String(request.headers.get('x-rounds-key') || '').trim();
  if (want.length < 16 || !got) { return false; }
  const [a, b] = await Promise.all([sha256(want), sha256(got)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) { diff |= a[i] ^ b[i]; }
  return diff === 0;
}
/* Says why a send was turned away, without giving away anything about the real key */
function keyProblem(request) {
  const got = String(request.headers.get('x-rounds-key') || '').trim();
  if (!got) { return { error: 'key', reason: 'No X-Rounds-Key header arrived. Check the header name, and that the Value box holds the password.' }; }
  return { error: 'key', reason: 'An X-Rounds-Key header arrived, ' + got.length + ' characters long, but it does not match the key the bridge holds.' };
}
async function sha256(s) { return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))); }

/* ---------------- Reading the send ---------------- */

/* Health Auto Export dates look like "2026-12-18 07:05:00 +0000": the phone's own local time with its offset */
function dayOf(s) { const m = String(s || '').match(/^(\d{4}-\d{2}-\d{2})/); return m ? m[1] : null; }
function timeOf(s) { const m = String(s || '').match(/^\d{4}-\d{2}-\d{2}[ T](\d{2}:\d{2}(?::\d{2})?)/); return m ? (m[1].length === 5 ? m[1] + ':00' : m[1]) : '00:00:00'; }
function hhmm(s) { const m = String(s || '').match(/^\d{4}-\d{2}-\d{2}[ T](\d{2}:\d{2})/); return m ? m[1] : null; }
function ms(s) {
  const m = String(s || '').match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)(?:\.\d+)?\s*([+-]\d{2}:?\d{2}|Z)?/);
  if (!m) { return NaN; }
  const off = m[3] ? (m[3] === 'Z' ? 'Z' : m[3].replace(/^([+-]\d{2})(\d{2})$/, '$1:$2')) : 'Z';
  return Date.parse(m[1] + 'T' + (m[2].length === 5 ? m[2] + ':00' : m[2]) + off);
}
/* Sleep belongs to the day it ends. Anything that ends from 6 in the evening is the start of the next day's night. */
function wakeDay(s) {
  const d = dayOf(s);
  return d && timeOf(s) >= '18:00:00' ? new Date(Date.parse(d + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10) : d;
}
function fin(v) { const n = Number(v); return isFinite(n) ? n : null; }
function r2(n) { return Math.round(n * 100) / 100; }
function qtyOf(v) { return v && typeof v === 'object' ? fin(v.qty) : fin(v); }

/* Gathers everything in one send, day by day, before anything is written */
function gather(body) {
  const data = (body && body.data) || {};
  const metrics = Array.isArray(data.metrics) ? data.metrics : [];
  const workouts = Array.isArray(data.workouts) ? data.workouts : [];
  const days = {};
  const at = (d) => (days[d] = days[d] || { m: {}, seg: {}, w: {}, nights: [] });
  const result = { metrics: [], readings: 0, workouts: 0, days: 0, skipped: [] };

  for (const m of metrics) {
    const name = String(m.name || '').toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 60);
    const units = String(m.units || '').slice(0, 20);
    const rows = Array.isArray(m.data) ? m.data : [];
    if (!name) { continue; }
    result.metrics.push(name);
    if (name === 'sleep_analysis') {
      for (const r of rows) {
        if (r.startDate && r.endDate && r.value) {
          /* One stage at a time (not grouped): kept by its start date and time, so a night that crosses midnight stays in
             order and a second send of the same night changes nothing */
          const d = wakeDay(r.endDate), a = ms(r.startDate), b = ms(r.endDate);
          if (!d || !(b > a)) { continue; }
          at(d).seg[dayOf(r.startDate) + ' ' + timeOf(r.startDate)] = { v: String(r.value).toLowerCase().slice(0, 20), min: r2((b - a) / 60000), s: hhmm(r.startDate), e: hhmm(r.endDate) };
          result.readings++;
        } else {
          /* A night, or a piece of one, as one row, in hours, against the morning it ended */
          const end = r.sleepEnd || r.inBedEnd || r.date, start = r.sleepStart || r.inBedStart;
          const d = wakeDay(end);
          if (!d) { continue; }
          const h = (k) => { const v = fin(r[k]); return v != null && v > 0 ? Math.round(v * 60) : 0; };
          const night = { asleep: Math.max(h('asleep'), h('totalSleep'), h('core') + h('deep') + h('rem')), core: h('core'), deep: h('deep'), rem: h('rem'), awake: h('awake'), inBed: h('inBed'), start: hhmm(start), end: hhmm(end) };
          if (!night.asleep && !night.inBed) { result.skipped.push('sleep ' + d + ' (no totals)'); continue; }
          at(d).nights.push(night);
          result.readings++;
        }
      }
      continue;
    }
    for (const r of rows) {
      const d = dayOf(r.date || r.startDate);
      if (!d) { continue; }
      let v;
      if (r.Avg != null || r.Min != null || r.Max != null) {
        const lo = fin(r.Min), mid = fin(r.Avg), hi = fin(r.Max);
        if (mid == null && lo == null && hi == null) { continue; }
        v = [lo != null ? r2(lo) : null, mid != null ? r2(mid) : null, hi != null ? r2(hi) : null];
      } else {
        const q = fin(r.qty);
        if (q == null) { continue; }
        v = r2(q);
      }
      const day = at(d);
      const box = day.m[name] = day.m[name] || { u: units, p: {} };
      box.p[timeOf(r.date || r.startDate)] = v;
      result.readings++;
    }
  }

  for (const w of workouts) {
    const d = dayOf(w.start || w.date);
    if (!d) { continue; }
    const a = ms(w.start), b = ms(w.end);
    let mins = a < b ? (b - a) / 60000 : fin(w.duration) || 0;
    if (!(a < b) && mins > 600) { mins = mins / 60; }
    const item = { name: String(w.name || w.workoutActivityType || 'Workout').slice(0, 60), start: hhmm(w.start), end: hhmm(w.end), min: Math.round(mins) };
    /* Every plain figure the workout carries (energy, distance, elevation, intensity, pushes...), as recorded */
    const extra = {};
    for (const [k, v] of Object.entries(w)) {
      if (/^(id|name|start|end|date|duration|heartRateData|heartRateRecovery|route|heartRate|avgHeartRate|maxHeartRate|minHeartRate)$/.test(k)) { continue; }
      const q = qtyOf(v);
      if (q != null && typeof v === 'object') { extra[k.slice(0, 40)] = { q: r2(q), u: String(v.units || '').slice(0, 20) }; }
    }
    if (Object.keys(extra).length) { item.x = extra; }
    const hr = w.heartRate || {};
    let lo = qtyOf(hr.min) ?? qtyOf(w.minHeartRate), mid = qtyOf(hr.avg) ?? qtyOf(w.avgHeartRate), hi = qtyOf(hr.max) ?? qtyOf(w.maxHeartRate);
    /* The heart rate through the workout, a point a minute at most, for the little line on the day */
    const pts = (Array.isArray(w.heartRateData) ? w.heartRateData : []).map((p) => ({ t: ms(p.date), v: fin(p.Avg != null ? p.Avg : p.qty), lo: fin(p.Min), hi: fin(p.Max) })).filter((p) => isFinite(p.t) && p.v != null).sort((x, y) => x.t - y.t);
    if (pts.length) {
      const byMin = new Map();
      for (const p of pts) { const k = Math.floor(p.t / 60000); const e = byMin.get(k) || { s: 0, n: 0 }; e.s += p.v; e.n++; byMin.set(k, e); }
      let curve = [...byMin.values()].map((e) => Math.round(e.s / e.n));
      if (curve.length > 300) { const step = curve.length / 300; curve = Array.from({ length: 300 }, (_, i) => curve[Math.floor(i * step)]); }
      item.curve = curve;
      if (mid == null) { mid = pts.reduce((s, p) => s + p.v, 0) / pts.length; }
      if (hi == null) { hi = Math.max(...pts.map((p) => p.hi != null ? p.hi : p.v)); }
      if (lo == null) { lo = Math.min(...pts.map((p) => p.lo != null ? p.lo : p.v)); }
    }
    if (mid != null) { item.hrAvg = Math.round(mid); }
    if (hi != null) { item.hrMax = Math.round(hi); }
    if (lo != null) { item.hrMin = Math.round(lo); }
    const rec = Array.isArray(w.heartRateRecovery) ? w.heartRateRecovery.map((p) => fin(p.Avg != null ? p.Avg : p.qty)).filter((v) => v != null) : [];
    if (rec.length) { item.recovery = rec.slice(0, 30).map(Math.round); }
    const id = String(w.id || (d + ' ' + (item.start || '') + ' ' + item.name)).slice(0, 80);
    at(d).w[id] = item;
    result.workouts++;
  }
  result.days = Object.keys(days).length;
  return { days, result };
}

/* ---------------- Working out a day's figures ---------------- */

/* Readings that are added up over the day; everything else is averaged */
const TOTALS = /^(step_count|active_energy|basal_energy_burned|apple_exercise_time|apple_stand_hour|apple_stand_time|apple_move_time|flights_climbed|walking_running_distance|distance_\w+|wheelchair_distance|push_count|time_in_daylight|swimming_stroke_count|dietary_\w+|mindful_minutes|handwashing|toothbrushing)$/;

/* Pieces of sleep for one day. The phone can send a night in several parts, or send it again in full, so pieces that do
   not overlap are added together, and where two overlap only the longer one counts. Answers the pieces that count. */
function sleepPieces(list) {
  const at = (t, end) => { if (!t) { return null; } const m = Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)); return m >= 1080 || (end != null && m > end) ? m - 1440 : m; };
  const out = [];
  for (const n of list.slice().sort((a, b) => b.asleep - a.asleep || b.inBed - a.inBed)) {
    const to = at(n.end), from = at(n.start, to);
    const clash = out.some((o) => { const b = at(o.end), a = at(o.start, b); return to == null || from == null || a == null || b == null || (from < b && to > a); });
    if (!clash) { out.push(n); }
  }
  return out.sort((a, b) => at(a.start, at(a.end)) - at(b.start, at(b.end)));
}
function sleepFromRows(rows) {
  const list = sleepPieces(rows);
  if (!list.length) { return null; }
  const t = { asleep: 0, core: 0, deep: 0, rem: 0, awake: 0, inBed: 0 };
  for (const n of list) { for (const k of Object.keys(t)) { t[k] += n[k] || 0; } }
  t.start = list[0].start; t.end = list[list.length - 1].end;
  return t;
}
/* Stage by stage. Two devices can record the same minutes, so time asleep is counted once however many say so. */
function sleepFromStages(day, seg) {
  const t = { asleep: 0, core: 0, deep: 0, rem: 0, awake: 0, inBed: 0 }, spans = [];
  let first = null, last = null;
  for (const k of Object.keys(seg).sort()) {
    const g = seg[k];
    if (k.slice(0, 10) === day && g.e >= '18:00') { continue; }   /* saved before evenings counted towards the next day */
    const v = /core/.test(g.v) ? 'core' : /deep/.test(g.v) ? 'deep' : /rem/.test(g.v) ? 'rem' : /awake/.test(g.v) ? 'awake' : /bed/.test(g.v) ? 'inBed' : 'asleep';
    t[v] += g.min;
    if (v !== 'inBed' && v !== 'awake') {
      const a = Date.parse(k.slice(0, 10) + 'T' + k.slice(11) + 'Z') / 60000;
      spans.push([a, a + g.min]); first = first || g.s; last = g.e;
    }
  }
  let asleep = 0, upTo = -Infinity;
  for (const [a, b] of spans) { if (b > upTo) { asleep += b - Math.max(a, upTo); upTo = b; } }
  if (!asleep && !t.inBed) { return null; }
  return { asleep: Math.round(asleep), core: Math.round(t.core), deep: Math.round(t.deep), rem: Math.round(t.rem), awake: Math.round(t.awake), inBed: Math.round(t.inBed), start: first, end: last };
}

function summarise(day, detail) {
  const sum = { d: day, m: {} };
  for (const [name, box] of Object.entries(detail.m || {})) {
    const keys = Object.keys(box.p).sort();
    if (!keys.length) { continue; }
    let n = 0, tot = 0, lo = Infinity, hi = -Infinity;
    for (const k of keys) {
      const v = box.p[k];
      const mid = Array.isArray(v) ? (v[1] != null ? v[1] : v[0] != null ? v[0] : v[2]) : v;
      const a = Array.isArray(v) && v[0] != null ? v[0] : mid, b = Array.isArray(v) && v[2] != null ? v[2] : mid;
      if (mid == null) { continue; }
      n++; tot += mid; lo = Math.min(lo, a); hi = Math.max(hi, b);
    }
    if (!n) { continue; }
    const last = box.p[keys[keys.length - 1]];
    const s = { u: box.u, n, min: r2(lo), max: r2(hi), avg: r2(tot / n), last: Array.isArray(last) ? last[1] : last };
    if (TOTALS.test(name)) { s.tot = r2(tot); }
    sum.m[name] = s;
  }
  /* Heart rate hour by hour, so a night or a session can be seen at a glance */
  const hrBox = detail.m && detail.m.heart_rate;
  if (hrBox) {
    const hours = Array.from({ length: 24 }, () => ({ s: 0, n: 0 }));
    for (const [k, v] of Object.entries(hrBox.p)) {
      const mid = Array.isArray(v) ? v[1] : v;
      if (mid == null) { continue; }
      const h = Number(k.slice(0, 2));
      if (h >= 0 && h < 24) { hours[h].s += mid; hours[h].n++; }
    }
    sum.hrH = hours.map((e) => (e.n ? Math.round(e.s / e.n) : null));
  }
  /* Sleep: from whole rows or from the stages, whichever holds more of the night */
  const rows = sleepFromRows(detail.nights || []), stages = sleepFromStages(day, detail.seg || {});
  const night = rows && stages ? (stages.asleep > rows.asleep ? stages : rows) : rows || stages;
  if (night) { sum.sleep = night; }
  const ws = Object.values(detail.w || {}).sort((a, b) => String(a.start).localeCompare(String(b.start)));
  if (ws.length) { sum.w = ws; }
  return sum;
}

function mergeDay(old, add) {
  const d = old || { m: {}, seg: {}, w: {} };
  d.m = d.m || {}; d.seg = d.seg || {}; d.w = d.w || {};
  for (const [name, box] of Object.entries(add.m)) {
    const cur = d.m[name] = d.m[name] || { u: box.u, p: {} };
    if (box.u) { cur.u = box.u; }
    Object.assign(cur.p, box.p);
  }
  Object.assign(d.seg, add.seg);
  Object.assign(d.w, add.w);
  /* sleep: the single row kept by earlier versions of the bridge */
  d.nights = sleepPieces((d.nights || (d.sleep ? [d.sleep] : [])).concat(add.nights));
  delete d.sleep;
  return d;
}

/* A very busy day (heart rate every few seconds) is thinned to one reading a minute so it fits in one document */
function fit(detail) {
  let text = JSON.stringify(detail);
  if (text.length <= MAX_DOC) { return text; }
  for (const box of Object.values(detail.m)) {
    const thin = {};
    for (const [k, v] of Object.entries(box.p)) { thin[k.slice(0, 5) + ':00'] = v; }
    box.p = thin;
  }
  text = JSON.stringify(detail);
  if (text.length <= MAX_DOC) { return text; }
  for (const w of Object.values(detail.w)) { delete w.curve; }
  return JSON.stringify(detail).slice(0, MAX_DOC);
}

async function ingest(fs, body) {
  const { days, result } = gather(body);
  const now = Date.now();
  const list = Object.keys(days).sort();
  /* One read for every day in the send and as few writes as fit: the free plan allows about 50 calls out per send,
     so a catch-up of many days costs the same three or four calls as one day */
  const cur = await fs.getMany(list.map((d) => 'private/state/health/' + d));
  const writes = [];
  for (const day of list) {
    const doc = cur['private/state/health/' + day];
    let old = null;
    try { old = doc && doc.json ? JSON.parse(doc.json) : null; } catch (e) { old = null; }
    const detail = mergeDay(old, days[day]);
    const text = fit(detail);
    let kept;
    try { kept = JSON.parse(text); } catch (e) { kept = detail; }
    const sum = summarise(day, kept);
    writes.push(['private/state/health/' + day, { day: { stringValue: day }, at: { integerValue: String(now) }, sum: { stringValue: JSON.stringify(sum) }, json: { stringValue: text } }]);
  }
  result.metrics = [...new Set(result.metrics)].slice(0, 80);
  result.skipped = result.skipped.slice(0, 40);
  writes.push(['private/bridge', { at: { integerValue: String(now) }, result: { stringValue: JSON.stringify(result) } }]);
  await fs.commit(writes);
  return Object.assign({ ok: true }, result);
}

/* ---------------- Firestore over its REST API ---------------- */

async function firestore(env) {
  let base, token;
  if (env.FIRESTORE_URL) { base = env.FIRESTORE_URL.replace(/\/$/, ''); token = env.FIRESTORE_TOKEN || 'owner'; }
  else {
    const sa = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT || '{}');
    if (!sa.project_id || !sa.private_key) { throw new Error('The Firebase service account is not set up'); }
    base = 'https://firestore.googleapis.com/v1/projects/' + sa.project_id + '/databases/(default)/documents';
    token = await accessToken(sa);
  }
  const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
  const name = (path) => base.slice(base.indexOf('/v1/') + 4) + '/' + path;
  const plain = (doc) => {
    const out = {};
    for (const [k, v] of Object.entries(doc.fields || {})) { out[k] = v.stringValue != null ? v.stringValue : v.integerValue != null ? v.integerValue : v.doubleValue; }
    return out;
  };
  return {
    /* Several documents in one call. Answers { path: fields } for the ones that exist. */
    async getMany(paths) {
      const out = {};
      if (!paths.length) { return out; }
      const r = await fetch(base + ':batchGet', { method: 'POST', headers, body: JSON.stringify({ documents: paths.map(name) }) });
      if (!r.ok) { throw new Error('Firestore read ' + r.status); }
      for (const row of await r.json()) {
        if (row.found) { out[row.found.name.slice(row.found.name.indexOf('/documents/') + 11)] = plain(row.found); }
      }
      return out;
    },
    /* Whole documents written in as few calls as fit under Firestore's limits (about 10 MB and 500 writes a call) */
    async commit(list) {
      let chunk = [], size = 0;
      const send = async () => {
        if (!chunk.length) { return; }
        const r = await fetch(base + ':commit', { method: 'POST', headers, body: JSON.stringify({ writes: chunk }) });
        if (!r.ok) { throw new Error('Firestore write ' + r.status + ' ' + (await r.text()).slice(0, 200)); }
        chunk = []; size = 0;
      };
      for (const [path, fields] of list) {
        const w = { update: { name: name(path), fields } }, n = JSON.stringify(w).length;
        if (chunk.length && (size + n > 8 * 1024 * 1024 || chunk.length >= 400)) { await send(); }
        chunk.push(w); size += n;
      }
      await send();
    },
    async get(path) {
      const r = await fetch(base + '/' + path, { headers });
      if (r.status === 404) { return null; }
      if (!r.ok) { throw new Error('Firestore read ' + r.status); }
      return plain(await r.json());
    }
  };
}

let cached = null;
async function accessToken(sa) {
  const now = Math.floor(Date.now() / 1000);
  if (cached && cached.exp - 60 > now) { return cached.token; }
  const enc = (o) => b64url(new TextEncoder().encode(JSON.stringify(o)));
  const head = enc({ alg: 'RS256', typ: 'JWT' });
  const claims = enc({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/datastore', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 });
  const key = await crypto.subtle.importKey('pkcs8', pemToDer(sa.private_key), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(head + '.' + claims));
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=' + head + '.' + claims + '.' + b64url(new Uint8Array(sig))
  });
  const data = await r.json();
  if (!data.access_token) { throw new Error('Google sign-in for the bridge failed'); }
  cached = { token: data.access_token, exp: now + (Number(data.expires_in) || 3600) };
  return cached.token;
}
function pemToDer(pem) {
  const bin = atob(pem.replace(/-----[A-Z ]+-----/g, '').replace(/\s+/g, ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) { out[i] = bin.charCodeAt(i); }
  return out.buffer;
}
function b64url(bytes) {
  let s = '';
  for (const b of bytes) { s += String.fromCharCode(b); }
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

