/* 26.2 Rounds v2: Mark's training app for the Manchester Marathon, 18 April 2027.
   One person trains (Mark). His coach (Shelley, once Mark approves her) sees everything and can log for him.
   Works on this device with no sign-in. Signing in keeps Mark's phone and Mac in step through Firebase.
   The plan comes from content/programme.js. Nothing here interprets health data. */
(function () {
  'use strict';
  var VERSION = '2.3.2';
  var P = window.PROGRAMME;
  var KEY = 'rounds262';
  var DKEY = KEY + '.v2', AUTHKEY = KEY + '.auth', SIGNKEY = KEY + '.signin';
  var main = document.getElementById('main'), live = document.getElementById('live');

  /* ---------------- Small helpers ---------------- */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }[c]; }); }
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function lsGet(k) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } catch (e) { return null; } }
  function lsSet(k, v) { try { if (v == null) { localStorage.removeItem(k); } else { localStorage.setItem(k, JSON.stringify(v)); } return true; } catch (e) { return false; } }
  function pad(n) { return n < 10 ? '0' + n : String(n); }
  function isoOf(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parse(iso) { var p = iso.split('-'); return new Date(+p[0], +p[1] - 1, +p[2], 12); }
  function addDays(iso, n) { var d = parse(iso); d.setDate(d.getDate() + n); return isoOf(d); }
  function diff(a, b) { return Math.round((parse(b) - parse(a)) / 864e5); }
  function today() { return isoOf(new Date()); }
  function isIso(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s); }
  function dow(iso) { return (parse(iso).getDay() + 6) % 7; }
  function mondayOf(iso) { return addDays(iso, -dow(iso)); }
  function weekNo(iso) { var n = diff(P.start, iso); return n < 0 ? 0 : Math.floor(n / 7) + 1; }
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function longDate(iso) { var d = parse(iso); return P.dayNames[dow(iso)] + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()]; }
  function shortDate(iso) { var d = parse(iso); return P.dayNames[dow(iso)].slice(0, 3) + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()].slice(0, 3); }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); }
  function newId() {
    var abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789', out = '', r = new Uint8Array(20), i;
    crypto.getRandomValues(r);
    for (i = 0; i < 20; i++) { out += abc.charAt(r[i] % 62); }
    return out;
  }
  function num(v, lo, hi) { var n = parseFloat(String(v).replace(',', '.')); return isFinite(n) && n >= lo && n <= hi ? Math.round(n * 10) / 10 : null; }
  function say(t) { live.textContent = ''; setTimeout(function () { live.textContent = t; }, 50); }
  /* The same text for the same data, whatever order the keys were added in */
  function canon(v) {
    if (Array.isArray(v)) { return '[' + v.map(canon).join(',') + ']'; }
    if (v && typeof v === 'object') { return '{' + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ':' + canon(v[k]); }).join(',') + '}'; }
    return JSON.stringify(v);
  }

  /* ---------------- Mark's data ----------------
     log:  one entry per session done or skipped, keyed "date|session"
     lv:   the level of each track, with when it was set
     hist: every level change, keyed by a random id
     Each piece carries t (when it changed) so two devices merge without losing anything. */
  function blank() { return { v: 2, log: {}, lv: {}, hist: {} }; }
  function clean(d) {
    var out = blank();
    if (!d || typeof d !== 'object') { return out; }
    Object.keys(d.log || {}).forEach(function (k) { var e = d.log[k]; if (e && typeof e === 'object' && isIso(e.iso) && typeof e.sid === 'string' && typeof e.t === 'number') { e.min = +e.min || 0; e.lv = e.lv == null ? null : +e.lv || null; if (e.rounds && !Array.isArray(e.rounds)) { delete e.rounds; } out.log[k] = e; } });
    Object.keys(d.lv || {}).forEach(function (k) { var l = d.lv[k]; if (own(P.tracks, k) && l && typeof l.n === 'number' && l.n >= 1 && l.n <= P.maxLevel) { out.lv[k] = { n: l.n, t: +l.t || 0 }; } });
    Object.keys(d.hist || {}).forEach(function (k) { var h = d.hist[k]; if (h && own(P.tracks, h.track) && typeof h.t === 'number') { out.hist[k] = h; } });
    return out;
  }
  function merge(a, b) {
    var out = blank();
    [a, b].forEach(function (d) {
      Object.keys(d.log).forEach(function (k) { if (!out.log[k] || d.log[k].t > out.log[k].t) { out.log[k] = d.log[k]; } });
      Object.keys(d.lv).forEach(function (k) { if (!out.lv[k] || d.lv[k].t > out.lv[k].t) { out.lv[k] = d.lv[k]; } });
      Object.keys(d.hist).forEach(function (k) { out.hist[k] = d.hist[k]; });
    });
    return out;
  }
  var D = clean(lsGet(DKEY));
  /* The time of a change: always later than anything already saved, even if another device's clock runs ahead */
  function stamp() {
    var t = Date.now();
    Object.keys(D.log).forEach(function (k) { t = Math.max(t, D.log[k].t + 1); });
    Object.keys(D.lv).forEach(function (k) { t = Math.max(t, D.lv[k].t + 1); });
    return t;
  }
  function save() { lsSet(DKEY, D); }
  function changed() { save(); syncSoon(); }

  function level(track) { return (D.lv[track] && D.lv[track].n) || 1; }
  function levels() { var o = {}; Object.keys(P.tracks).forEach(function (t) { o[t] = level(t); }); return o; }
  function entries() { return Object.keys(D.log).map(function (k) { return D.log[k]; }).filter(function (e) { return !e.del; }); }
  function entry(iso, sid) { var e = D.log[iso + '|' + sid]; return e && !e.del ? e : null; }
  function dayEntries(iso) { return entries().filter(function (e) { return e.iso === iso; }).sort(function (a, b) { return a.t - b.t; }); }
  function putEntry(e) { if (!e.by) { e.by = isCoach() ? 'coach' : 'mark'; } e.t = stamp(); D.log[e.iso + '|' + e.sid] = e; changed(); }
  function lastKg(exId) {
    var best = null;
    entries().forEach(function (e) { var x = e.ex && e.ex[exId]; if (x && x.kg != null && (!best || e.iso > best.iso || e.iso === best.iso && e.t > best.t)) { best = { iso: e.iso, t: e.t, kg: x.kg }; } });
    if (best) { return best.kg; }
    if (exId === 'benchPress') { var b = latestTest(); if (b && b.test && b.test.bench != null) { return b.test.bench; } }
    return P.exercises[exId].kg || null;
  }
  function tests() { return entries().filter(function (e) { return e.sid === 'test' && e.test; }).sort(function (a, b) { return a.iso < b.iso ? -1 : 1; }); }
  function latestTest() { var t = tests(); return t[t.length - 1] || null; }

  /* ---------------- The plan for a day ---------------- */
  function dayPlan(iso) {
    if (iso < P.start) { return { kind: 'before' }; }
    if (iso > P.race) { return { kind: 'after' }; }
    var w = weekNo(iso), d = dow(iso), sid = (w === P.weeks ? P.taperWeek : P.week)[d];
    if (d === 0 && P.testWeeks.indexOf(w) >= 0) { sid = 'test'; }
    if (sid === 'rest') { return { kind: 'rest', w: w }; }
    return { kind: sid === 'light' ? 'light' : sid === 'race' ? 'race' : 'session', sid: sid, w: w };
  }
  function phaseOf(w) { for (var i = 0; i < P.phases.length; i++) { if (w >= P.phases[i].from && w <= P.phases[i].to) { return P.phases[i]; } } return null; }
  function trackOf(sid) { return sid === 'walkShort' || sid === 'walkLong' ? 'walk' : own(P.tracks, sid) ? sid : null; }
  function sessionName(sid) { var s = P.session(sid, levels(), 1); return s ? s.title : sid; }
  /* The main sessions planned in a week, and whether each is done somewhere in that week */
  function weekSessions(w) {
    var mon = addDays(P.start, (w - 1) * 7), out = [];
    for (var i = 0; i < 7; i++) {
      var iso = addDays(mon, i), p = dayPlan(iso);
      if (p.kind === 'session') { out.push({ iso: iso, sid: p.sid, extra: !!P.session(p.sid, {}, w).optional, done: doneInWeek(w, p.sid) }); }
    }
    return out;
  }
  /* Optional sessions never count against Mark: they show as extras when he does them */
  function weekCount(w) {
    var ws = weekSessions(w), must = ws.filter(function (x) { return !x.extra; });
    return { of: must.length, done: must.filter(function (x) { return x.done; }).length, extra: ws.filter(function (x) { return x.extra && x.done; }).length };
  }
  function doneInWeek(w, sid) {
    var hit = null;
    entries().forEach(function (e) { if (e.sid === sid && e.st === 'done' && weekNo(e.iso) === w && (!hit || e.iso < hit.iso)) { hit = e; } });
    return hit;
  }

  /* ---------------- Levels: Up the effort / Ease off ---------------- */
  function lastChange(track) {
    var last = null;
    Object.keys(D.hist).forEach(function (k) { var h = D.hist[k]; if (h.track === track && (!last || h.t > last.t)) { last = h; } });
    return last;
  }
  /* Heart and lung tracks go up at most once a calendar week (Monday to Sunday) */
  function upBlocked(track) {
    if (level(track) >= P.maxLevel) { return 'This is already the top level.'; }
    if (!P.tracks[track].cv) { return ''; }
    var mon = mondayOf(today()), up = Object.keys(D.hist).some(function (k) { var h = D.hist[k]; return h.track === track && h.to > h.from && h.iso >= mon; });
    return up ? 'Heart and lung work goes up one level a week at most. You can go up again from Monday.' : '';
  }
  function setLevel(track, to) {
    var from = level(track);
    to = Math.max(1, Math.min(P.maxLevel, to));
    if (to === from) { return false; }
    var id = newId(), t = stamp();
    D.hist[id] = { id: id, track: track, from: from, to: to, iso: today(), t: t };
    D.lv[track] = { n: to, t: t };
    changed();
    return true;
  }
  /* A suggestion only. The level never changes unless Mark taps the button. */
  function suggestion(track) {
    if (!track) { return null; }
    var lc = lastChange(track), since = lc ? lc.t : 0;
    var list = entries().filter(function (e) { return trackOf(e.sid) === track && e.st === 'done' && e.feel && e.t > since; })
      .sort(function (a, b) { return a.iso === b.iso ? a.t - b.t : a.iso < b.iso ? -1 : 1; });
    var n = list.length;
    if (!n) { return null; }
    if (list[n - 1].feel === 'hard' && level(track) > 1) { return 'down'; }
    if (n >= 2 && list[n - 1].feel === 'easy' && list[n - 2].feel === 'easy' && level(track) < P.maxLevel) { return 'up'; }
    return null;
  }
  function levelText(track, n) {
    if (track === 'bag') { var b = P.bagLevels[n]; return b.rounds + ' rounds of ' + b.mins + ' minutes'; }
    if (track === 'walk') { return 'Tuesday ' + P.walkMins('walkShort', n) + ' min, Sunday ' + P.walkMins('walkLong', n) + ' min'; }
    var s = P.strengthLevels[n];
    return s.rounds + ' rounds' + (s.step ? ', ' + plural(s.step * 2, 'more rep') + ' on each exercise' : ', starting reps');
  }

  /* ---------------- Firebase (only when js/config.js is there) ---------------- */
  var CFG = null;
  function readConfig(c) {
    var f = c && typeof c === 'object' ? c.firebase : null;
    if (!f || typeof f !== 'object') { return null; }
    var key = typeof f.apiKey === 'string' ? f.apiKey.trim() : '', pid = typeof f.projectId === 'string' ? f.projectId.trim() : '';
    if (!/^[A-Za-z0-9_-]{20,80}$/.test(key) || !/^[a-z][a-z0-9-]{3,40}$/.test(pid)) { return null; }
    var out = { key: key, pid: pid, emu: null }, em = c.emulator, local = /^http:\/\/(localhost|127\.0\.0\.1):\d{2,5}$/;
    if (em && /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && local.test(em.firestore) && local.test(em.auth)) { out.emu = em; }
    return out;
  }
  function http(url, o) {
    o = o || {};
    var init = { method: o.method || 'GET', headers: {}, cache: 'no-store', credentials: 'omit' };
    if (o.json !== undefined) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(o.json); }
    if (o.form !== undefined) { init.headers['Content-Type'] = 'application/x-www-form-urlencoded'; init.body = o.form; }
    if (o.token) { init.headers.Authorization = 'Bearer ' + o.token; }
    var ctl = new AbortController(), timer = setTimeout(function () { ctl.abort(); }, 20000);
    init.signal = ctl.signal;
    return fetch(url, init).then(function (res) {
      return res.text().then(function (txt) {
        clearTimeout(timer);
        var data = null;
        try { data = txt ? JSON.parse(txt) : null; } catch (e) { data = null; }
        if (res.ok) { return data; }
        var er = Array.isArray(data) ? (data[0] || {}).error : data && data.error, err = new Error('http ' + res.status);
        err.status = res.status;
        err.code = er ? String(er.status || er.message || '').split(/[ :]/)[0] : '';
        err.why = er ? String(er.message || '').split(/[ :]/)[0] : '';
        throw err;
      });
    }, function () { clearTimeout(timer); var err = new Error('network'); err.net = true; throw err; });
  }
  function fsRoot() { return 'projects/' + CFG.pid + '/databases/(default)/documents'; }
  function fsUrl(tail) { return (CFG.emu ? CFG.emu.firestore : 'https://firestore.googleapis.com') + '/v1/' + fsRoot() + tail; }
  function idUrl(m) { return (CFG.emu ? CFG.emu.auth + '/identitytoolkit.googleapis.com' : 'https://identitytoolkit.googleapis.com') + '/v1/accounts:' + m + '?key=' + encodeURIComponent(CFG.key); }
  function tokUrl() { return (CFG.emu ? CFG.emu.auth + '/securetoken.googleapis.com' : 'https://securetoken.googleapis.com') + '/v1/token?key=' + encodeURIComponent(CFG.key); }
  function fv(v) {
    if (typeof v === 'string') { return { stringValue: v }; }
    if (typeof v === 'number') { return { integerValue: String(Math.round(v)) }; }
    return { nullValue: null };
  }
  function docOut(d) {
    var o = { _id: String(d.name || '').split('/').pop(), _u: d.updateTime || '' }, f = d.fields || {};
    Object.keys(f).forEach(function (k) { var x = f[k]; o[k] = own(x, 'stringValue') ? x.stringValue : own(x, 'integerValue') ? +x.integerValue : null; });
    return o;
  }
  function fsGet(path, tok) { return http(fsUrl('/' + path), { token: tok }).then(docOut, function (e) { if (e.status === 404) { return null; } throw e; }); }
  /* cond: only write if the document is still as it was read, { exists: false } or { updateTime: '...' } */
  function fsSet(path, o, tok, cond) {
    var w = { update: { name: fsRoot() + '/' + path, fields: {} } };
    Object.keys(o).forEach(function (k) { w.update.fields[k] = fv(o[k]); });
    if (cond) { w.currentDocument = cond; }
    return http(fsUrl(':commit'), { method: 'POST', json: { writes: [w] }, token: tok });
  }
  function fsDel(path, tok) { return http(fsUrl('/' + path), { method: 'DELETE', token: tok }); }
  function fsList(coll, tok) {
    var q = { structuredQuery: { from: [{ collectionId: coll }], limit: 20 } };
    return http(fsUrl(':runQuery'), { method: 'POST', json: q, token: tok }).then(function (rows) {
      return (Array.isArray(rows) ? rows : []).filter(function (r) { return r && r.document; }).map(function (r) { return docOut(r.document); });
    });
  }

  /* ---------------- Sign-in: an emailed link, no password ----------------
     role: owner (Mark), coach (approved by Mark: sees everything and logs for him), pending (waiting for approval) */
  var auth = lsGet(AUTHKEY);
  if (!auth || typeof auth.refresh !== 'string' || typeof auth.uid !== 'string') { auth = null; }
  if (auth && !auth.role) { auth.role = auth.owner ? 'owner' : ''; }
  if (auth && auth.role === 'viewer') { auth.role = 'coach'; }
  var COACH = 'Coach Shelley';
  function keepAuth() {
    var a = auth ? { uid: auth.uid, email: auth.email, refresh: auth.refresh, owner: auth.role === 'owner', role: auth.role || '' } : null;
    lsSet(AUTHKEY, a); spare('readwrite', function (s) { return a ? s.put(a, 'auth') : s.delete('auth'); });
  }
  /* A second copy of the sign-in in the phone's other store, in case the first is lost when the app is closed */
  function spare(mode, job) {
    return new Promise(function (res) {
      try {
        var q = indexedDB.open('rounds262-signin', 1);
        q.onupgradeneeded = function () { q.result.createObjectStore('s'); };
        q.onerror = q.onblocked = function () { res(null); };
        q.onsuccess = function () {
          var db = q.result, r = null;
          try { var t = db.transaction('s', mode); r = job(t.objectStore('s')); t.oncomplete = t.onabort = function () { db.close(); res(r && r.result || null); }; } catch (e) { db.close(); res(null); }
        };
      } catch (e) { res(null); }
    });
  }
  function fromSpare() {
    return spare('readonly', function (s) { return s.get('auth'); }).then(function (a) {
      if (!auth && a && typeof a.refresh === 'string' && typeof a.uid === 'string') { auth = a; ui.signSent = false; keepAuth(); }
    });
  }
  function signedIn() { return !!(CFG && auth); }
  function role() { return signedIn() ? auth.role || '' : ''; }
  function isCoach() { return role() === 'coach'; }
  function inSync() { return role() === 'owner' || isCoach(); }
  /* Someone waiting for approval can look round the plan but not log */
  function readOnly() { return role() === 'pending'; }
  var tokenWait = null;
  function getToken() {
    if (!signedIn()) { return Promise.reject(new Error('signed out')); }
    if (auth.id && auth.exp - 60000 > Date.now()) { return Promise.resolve(auth.id); }
    if (tokenWait) { return tokenWait; }
    var who = auth;
    tokenWait = http(tokUrl(), { method: 'POST', form: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(who.refresh) }).then(function (d) {
      tokenWait = null;
      if (auth !== who) { throw new Error('signed out'); }
      who.id = d.id_token; who.exp = Date.now() + (+d.expires_in || 3600) * 1000;
      if (d.refresh_token) { who.refresh = d.refresh_token; }
      keepAuth();
      return who.id;
    }, function (e) {
      tokenWait = null;
      if (/^(TOKEN_EXPIRED|INVALID_REFRESH_TOKEN|USER_DISABLED|USER_NOT_FOUND)$/.test(e.why) && auth === who) {   /* a real refusal, not a passing fault */ signOut(); note = { t: 'You have been signed out. Everything is still on this device. Sign in again to carry on syncing.', k: 'warn' }; render(); }
      throw e;
    });
    return tokenWait;
  }
  function wipe() { if (run) { runStop(); } D = blank(); save(); HEALTH = { at: 0, got: 0, days: {} }; healthSave(); drafts = {}; lsSet(DRKEY, null); }
  function signOut() {
    if (isCoach()) { wipe(); }   /* Mark's training does not stay on someone else's phone */
    auth = null; keepAuth(); syncState = 'idle';
  }
  /* The app on an iPhone home screen and the browser keep separate sign-ins, and an emailed link always opens the browser.
     So a link asked for in the home screen app says so, and the browser then hands it over instead of using it up. */
  function onHome() { return navigator.standalone === true || !!(window.matchMedia && matchMedia('(display-mode: standalone)').matches); }
  function askedFor() { var p = lsGet(SIGNKEY); return p && p.email && Date.now() - p.at < 6 * 3600000 ? p : null; }
  function sendLink(email) {
    return http(idUrl('sendOobCode'), { method: 'POST', json: { requestType: 'EMAIL_SIGNIN', email: email, continueUrl: location.origin + location.pathname + (onHome() ? '?from=app' : ''), canHandleCodeInApp: true } })
      .then(function () { lsSet(SIGNKEY, { email: email, at: Date.now() }); });
  }
  function finishLink(email, code) {
    return http(idUrl('signInWithEmailLink'), { method: 'POST', json: { email: email, oobCode: code } }).then(function (d) {
      if (!d || !d.refreshToken || !d.localId) { throw new Error('sign-in'); }
      auth = { uid: String(d.localId), email: String(d.email || email), refresh: String(d.refreshToken), id: d.idToken, exp: Date.now() + (+d.expiresIn || 3600) * 1000, role: '' };
      keepAuth(); lsSet(SIGNKEY, null);
      return checkRole();
    });
  }
  /* Firebase decides who is who, from its rules: an approved coach has an access record; Mark can read the private data without one */
  function checkRole() {
    return getToken().then(function (tok) {
      return fsGet('access/' + auth.uid, tok).catch(function (e) { if (e.status === 403) { return null; } throw e; }).then(function (a) {
        if (a) { return 'coach'; }
        return fsGet('private/training', tok).then(function () { return 'owner'; }, function (e) { if (e.status === 403) { return 'pending'; } throw e; });
      }).then(function (r) {
        if (!auth) { return r; }
        /* A coach starts from Mark's log, not from anything tried out on this phone before */
        if (r === 'coach' && auth.role !== 'coach') { wipe(); }
        auth.role = r; keepAuth();
        if (r === 'pending') { return askAccess(tok).then(function () { return r; }); }
        return r;
      });
    });
  }
  var accessAsked = '';   /* '', sent, rules (Firebase rules need updating first) */
  function askAccess(tok) {
    return fsSet('requests/' + auth.uid, { email: auth.email, at: Date.now() }, tok, { exists: false }).then(function () { accessAsked = 'sent'; }, function (e) {
      accessAsked = e.status === 409 || e.status === 400 && e.code === 'FAILED_PRECONDITION' ? 'sent' : e.status === 403 ? 'rules' : '';
    });
  }
  function codeFrom(text) {
    var t = String(text || ''), m, i;
    for (i = 0; i < 3; i++) {
      m = /[?&]oobCode=([A-Za-z0-9_-]{10,400})/.exec(t);
      if (m) { return m[1]; }
      try { t = decodeURIComponent(t); } catch (e) { return ''; }
    }
    return '';
  }
  function signErr(e) {
    var c = e && (/^[A-Z_]+$/.test(e.why) ? e.why : e.code) || '';
    if (e && e.net) { return 'No connection just now. Try again when you are online.'; }
    if (c === 'INVALID_EMAIL' || c === 'MISSING_EMAIL') { return 'That email address does not look right, or it is not the one the link was sent to.'; }
    if (c === 'INVALID_OOB_CODE' || c === 'EXPIRED_OOB_CODE') { return 'That link has been used already or is too old. Send yourself a new one.'; }
    if (c === 'QUOTA_EXCEEDED' || c === 'TOO_MANY_ATTEMPTS_TRY_LATER' || e && e.status === 429) { return 'Firebase only sends a few sign-in emails a day. Try again tomorrow.'; }
    if (c === 'ADMIN_ONLY_OPERATION' || c === 'OPERATION_NOT_ALLOWED') { return 'New sign-ins are switched off at the moment. Ask Mark to turn on sign-up in Firebase, then try again.'; }
    return 'That did not work. Try again in a minute.' + (c ? ' (' + c + ')' : '');
  }

  /* ---------------- Sync: one private document, merged both ways ---------------- */
  var syncState = 'idle', syncErr = '', syncing = false, syncAgain = false, syncTimer = null, lastPull = 0;
  function syncSoon() { if (!inSync()) { return; } clearTimeout(syncTimer); syncTimer = setTimeout(syncNow, 1200); }
  /* Read, merge, write back only if nobody else has written in between. If they have, go round again. */
  function exchange(tok, tries) {
    return fsGet('private/training', tok).then(function (doc) {
      var remote = null;
      try { remote = doc && doc.data ? clean(JSON.parse(doc.data)) : null; } catch (e) { remote = null; }
      if (remote) { D = merge(D, remote); save(); }
      if (remote && canon(D) === canon(remote)) { return null; }
      return fsSet('private/training', { data: JSON.stringify(D), at: Date.now() }, tok, doc ? { updateTime: doc._u } : { exists: false }).catch(function (e) {
        if (tries < 4 && (e.status === 409 || e.code === 'FAILED_PRECONDITION' || e.code === 'ABORTED')) { return exchange(tok, tries + 1); }
        e.write = true; throw e;
      });
    });
  }
  function syncNow() {
    if (!signedIn() || !inSync()) { return Promise.resolve(); }
    if (syncing) { syncAgain = true; return Promise.resolve(); }
    syncing = true;
    if (syncState !== 'ok') { syncState = 'busy'; }
    var before = canon(D);
    return getToken().then(function (tok) { return exchange(tok, 0).then(function () { return healthPull(tok).catch(function () { return 0; }); }); }).then(function (added) {
      syncing = false; syncState = 'ok'; syncErr = ''; lastPull = Date.now();
      if (added || canon(D) !== before) { softRender(); } else { paintSync(); }
      if (syncAgain) { syncAgain = false; syncSoon(); }
    }, function (e) {
      syncing = false; syncAgain = false; syncState = 'err';
      /* Approval taken away: clear the copy on this phone and go back to waiting */
      if (e && e.status === 403 && !e.write && isCoach()) {
        wipe(); auth.role = 'pending'; keepAuth(); syncState = 'idle'; render(true);
        return;
      }
      syncErr = e && e.net ? 'Offline. Everything is saved on this device and will sync later.' :
        e && e.status === 403 && isCoach() ? 'Saved on this phone, but Mark needs to publish the latest Firebase rules before it can reach him.' :
        e && e.status === 403 ? 'Firebase would not allow that. Check the rules are up to date.' : 'Sync did not work. It will try again.';
      paintSync();
    });
  }
  /* A change that arrives from the other phone never redraws the screen while somebody is typing */
  var typing = false;
  function softRender() { if (typing) { paintSync(); } else { render(true); } }

  /* ---------------- Apple Health ----------------
     The health bridge writes one document a day under private/state/health. Only each day's summary is fetched, and only
     days that changed since the last fetch. Shown exactly as recorded. The app never changes a reading. */
  var HKEY = KEY + '.health', HEALTH = lsGet(HKEY), healthNow = false;
  if (!HEALTH || !HEALTH.days || typeof HEALTH.days !== 'object') { HEALTH = { at: 0, got: 0, days: {} }; }
  function healthSave() { lsSet(HKEY, HEALTH); }
  function healthPull(tok) {
    if (!healthNow && Date.now() - (HEALTH.got || 0) < 120000) { return Promise.resolve(0); }
    var added = 0;
    function page(after) {
      var q = { structuredQuery: { from: [{ collectionId: 'health' }], select: { fields: [{ fieldPath: 'at' }, { fieldPath: 'sum' }] },
        where: { fieldFilter: { field: { fieldPath: 'at' }, op: 'GREATER_THAN', value: { integerValue: String(after) } } },
        orderBy: [{ field: { fieldPath: 'at' }, direction: 'ASCENDING' }], limit: 50 } };
      return http(fsUrl('/private/state:runQuery'), { method: 'POST', json: q, token: tok }).then(function (rows) {
        var docs = (Array.isArray(rows) ? rows : []).filter(function (x) { return x && x.document; }).map(function (x) { return docOut(x.document); });
        docs.forEach(function (d) {
          var sum = null;
          try { sum = JSON.parse(d.sum); } catch (e) { sum = null; }
          if (sum && isIso(d._id)) { HEALTH.days[d._id] = sum; added++; }
          if (d.at > HEALTH.at) { HEALTH.at = d.at; }
        });
        return docs.length === 50 ? page(HEALTH.at) : null;
      });
    }
    return page(HEALTH.at || 0).then(function () { healthNow = false; HEALTH.got = Date.now(); healthSave(); return added; });
  }
  function paintSync() { var el = document.getElementById('sync-line'); if (el) { el.innerHTML = syncLine(); } }
  function syncLine() {
    if (!signedIn()) { return 'Saved on this device only.'; }
    if (syncState === 'busy') { return 'Syncing…'; }
    if (syncState === 'err') { return esc(syncErr); }
    if (syncState === 'ok') { return 'Synced.'; }
    return 'Signed in.';
  }

  /* ---------------- Screen state ---------------- */
  var ui = { pick: {}, adjust: {}, confirmDel: '', openWeek: 0, signEmail: (askedFor() || {}).email || '', signSent: !auth && !!askedFor(), signErr: '', codeWait: '', hand: '' };
  var note = null;   /* { t, k } a message shown once at the top of the next screen */
  function route() {
    var h = location.hash.replace(/^#\/?/, ''), m;
    if (!h || h === 'today') { return { name: 'today', iso: today() }; }
    if ((m = /^day\/(\d{4}-\d{2}-\d{2})$/.exec(h)) && isIso(m[1])) { return { name: 'today', iso: m[1] }; }
    if (h === 'plan' || h === 'progress' || h === 'settings') { return { name: h }; }
    return { name: 'today', iso: today() };
  }

  /* What has been typed in a form but not saved yet. Kept on this device, so switching to the watch app, locking the
     phone or a change arriving from the other phone never empties a form. */
  var DRKEY = KEY + '.draft', drafts = lsGet(DRKEY) || {}, noteTimer = null;
  function draftKey(f) { return f.dataset.form + '|' + f.dataset.iso + '|' + (f.dataset.sid || ''); }
  function dropDraft(f) { delete drafts[draftKey(f)]; lsSet(DRKEY, drafts); }
  function applyDrafts() {
    main.querySelectorAll('form[data-form="test"], form[data-form="adjust"], form[data-form="summary"]').forEach(function (f) {
      var d = drafts[draftKey(f)];
      if (!d) { return; }
      Object.keys(d).forEach(function (n) {
        f.querySelectorAll('[name="' + n + '"]').forEach(function (i) { if (i.type === 'radio') { i.checked = i.value === d[n]; } else { i.value = d[n]; } });
      });
      var m = f.querySelector('.unsaved'); if (m) { m.hidden = false; }
    });
  }
  function saveNote(ta) {
    clearTimeout(noteTimer);
    var k = ta.getAttribute('data-note').split('|'), e = entry(k[0], k[1]), v = ta.value.trim().slice(0, 500);
    if (e && (e.note || '') !== v) { e.note = v; putEntry(e); }
  }
  document.addEventListener('input', function (ev) {
    var i = ev.target, f = i.form;
    if (!main.contains(i)) { return; }
    if (i.id === 'sum-m') { emojiHint(i); }
    if (i.id === 'run-auto') { lsSet(AUTOKEY, i.checked ? 1 : null); return; }
    if (i.id === 'run-c') { if (run) { var pc = Math.round(+i.value); run.c[run.i] = i.value === '' || !(pc >= 0) ? null : Math.min(2000, pc); keepRun(); } return; }
    if (i.matches('textarea[data-note]')) { typing = true; clearTimeout(noteTimer); noteTimer = setTimeout(function () { saveNote(i); }, 700); return; }
    if (i.type !== 'radio' && i.tagName !== 'SELECT') { typing = true; }
    if (f && (f.dataset.form === 'test' || f.dataset.form === 'adjust' || f.dataset.form === 'summary')) {
      var k = draftKey(f); drafts[k] = drafts[k] || {}; drafts[k][i.name] = i.value; lsSet(DRKEY, drafts);
      var m = f.querySelector('.unsaved'); if (m) { m.hidden = false; }
    }
  });

  /* ---------------- Pieces of screens ---------------- */
  function icon(name) {
    var p = {
      left: '<path d="M15 5 8 12l7 7"/>', right: '<path d="m9 5 7 7-7 7"/>', tick: '<path d="m5 12 5 5 9-10"/>',
      up: '<path d="M12 19V5M6 11l6-6 6 6"/>', down: '<path d="M12 5v14M6 13l6 6 6-6"/>', stop: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5v.5"/>'
    }[name];
    return '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + p + '</svg>';
  }
  function msg(t, k) { return '<p class="msg ' + (k || '') + '" role="status">' + esc(t) + '</p>'; }
  function noteHtml() { if (!note) { return ''; } var h = msg(note.t, note.k); note = null; return h; }
  function itemList(items, cls) {
    return '<ol class="steps ' + (cls || '') + '">' + items.map(function (it) {
      return '<li><div class="step-top"><span class="step-name">' + esc(it.name) + '</span>' + (it.dose ? '<span class="dose">' + esc(it.dose) + '</span>' : '') + '</div>' +
        (it.how ? '<p class="how">' + esc(it.how) + '</p>' : '') + '</li>';
    }).join('') + '</ol>';
  }
  function stopBox(cv) {
    return '<details class="stop"' + (cv ? ' open' : '') + '><summary>' + icon('stop') + ' Stop signs</summary><ul>' +
      P.stopSigns.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ul><p><strong>' + esc(P.stopText) + '</strong></p><p>' + esc(P.notToday) + '</p></details>';
  }

  /* ---------------- Vitals: the Apple Health card ---------------- */
  var H_LABEL = {
    heart_rate: 'Heart rate', resting_heart_rate: 'Resting heart rate', heart_rate_variability: 'Heart rate variability', walking_heart_rate_average: 'Walking heart rate',
    respiratory_rate: 'Breathing rate', blood_oxygen_saturation: 'Blood oxygen', step_count: 'Steps', push_count: 'Wheelchair pushes', wheelchair_distance: 'Wheelchair distance',
    distance_wheelchair: 'Wheelchair distance', active_energy: 'Active energy', basal_energy_burned: 'Resting energy', apple_exercise_time: 'Exercise minutes',
    apple_stand_hour: 'Stand hours', apple_stand_time: 'Stand minutes', apple_move_time: 'Move minutes', flights_climbed: 'Flights climbed', walking_running_distance: 'Walking distance',
    vo2_max: 'VO2 max', apple_sleeping_wrist_temperature: 'Wrist temperature overnight', time_in_daylight: 'Time in daylight', cardio_recovery: 'Cardio recovery',
    physical_effort: 'Physical effort', weight_body_mass: 'Weight', body_fat_percentage: 'Body fat', environmental_audio_exposure: 'Noise around you', headphone_audio_exposure: 'Headphone volume',
    mindful_minutes: 'Mindful minutes', six_minute_walking_test_distance: 'Six-minute walk', walking_speed: 'Walking speed', walking_step_length: 'Step length'
  };
  var H_UNIT = { 'count/min': 'bpm', 'ms': 'ms', 'kcal': 'kcal', 'count': '', '%': '%', 'min': 'min', 'hr': 'h', 'km': 'km', 'mi': 'miles', 'degC': '°C', 'ml/(kg·min)': 'ml/kg/min' };
  function hLabel(k) { return H_LABEL[k] || (k.charAt(0).toUpperCase() + k.slice(1)).replace(/_/g, ' '); }
  function hNum(v) { return v == null ? '' : Math.abs(v) >= 100 ? String(Math.round(v)) : String(Math.round(v * 10) / 10); }
  function hUnit(u) { return H_UNIT[u] != null ? H_UNIT[u] : (u || ''); }
  function hVal(k, m) {
    var kj = m.u === 'kJ', u = k === 'respiratory_rate' ? 'a minute' : kj ? 'kcal' : /^dB/.test(m.u) ? 'dB' : hUnit(m.u), w = function (v) { return hNum(kj ? v / 4.184 : v) + (u ? ' ' + u : ''); };
    if (m.tot != null) { return w(m.tot); }
    if (k === 'heart_rate') { return hNum(m.min) + ' to ' + hNum(m.max) + ' bpm, average ' + hNum(m.avg); }
    return m.n > 1 && m.min !== m.max ? w(m.avg) + ' average (' + hNum(m.min) + ' to ' + hNum(m.max) + ')' : w(m.avg);
  }
  function hMins(n) { return Math.floor(n / 60) + ' h ' + (n % 60) + ' m'; }
  function spark(pts, label) {
    var v = pts.filter(function (x) { return typeof x === 'number'; });
    if (v.length < 2) { return ''; }
    var lo = Math.min.apply(null, v), hi = Math.max.apply(null, v), span = Math.max(hi - lo, 10), n = pts.length - 1, d = '', gap = true;
    pts.forEach(function (x, i) { if (typeof x !== 'number') { gap = true; return; } d += (gap ? 'M' : 'L') + (i / n * 300).toFixed(1) + ' ' + (56 - (x - lo) / span * 50).toFixed(1); gap = false; });
    return '<svg class="spark" viewBox="0 0 300 60" preserveAspectRatio="none" role="img" aria-label="' + esc(label) + '"><path d="' + d + '"/></svg>';
  }
  function lastIn() {
    if (!HEALTH.at) { return ''; }
    var d = new Date(HEALTH.at), iso = isoOf(d);
    return ' Last received ' + (iso === today() ? 'today' : shortDate(iso)) + ' at ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + '.';
  }
  function vitalsHtml(iso) {
    var day = HEALTH.days[iso], m = day && day.m || {}, tiles = [], h;
    var notLive = 'Readings arrive about once an hour. During a session, go by the watch on your wrist.'.replace('your', isCoach() ? 'Mark\'s' : 'your');
    if (!day) {
      if (iso !== today() || !signedIn() || !inSync()) { return ''; }
      return '<section class="card vitals"><h3>Vitals</h3><p class="meta">No readings for today yet.' + esc(lastIn()) + ' ' + esc(notLive) + '</p></section>';
    }
    var tile = function (l, v) { tiles.push('<div class="vt"><dt>' + esc(l) + '</dt><dd>' + esc(v) + '</dd></div>'); };
    if (m.resting_heart_rate) { tile('Resting heart rate', hNum(m.resting_heart_rate.last) + ' bpm'); }
    if (m.heart_rate) { tile('Heart rate, low to high', hNum(m.heart_rate.min) + ' to ' + hNum(m.heart_rate.max)); }
    if (m.blood_oxygen_saturation) { tile('Blood oxygen', hNum(m.blood_oxygen_saturation.avg) + '%'); }
    if (m.respiratory_rate) { tile('Breathing rate', hNum(m.respiratory_rate.avg) + ' a min'); }
    if (day.sleep && day.sleep.asleep) { tile('Sleep', hMins(Math.round(day.sleep.asleep))); }
    if (m.heart_rate_variability) { tile('HR variability', hNum(m.heart_rate_variability.avg) + ' ms'); }
    h = '<section class="card vitals"><h3>Vitals</h3>' + (tiles.length ? '<dl class="vts">' + tiles.join('') + '</dl>' : '');
    (Array.isArray(day.w) ? day.w : []).forEach(function (w) {
      var hr = w.hrAvg != null ? 'Heart rate average ' + w.hrAvg + (w.hrMax != null ? ', highest ' + w.hrMax : '') + ' bpm' : '';
      h += '<div class="wk"><p><strong>' + esc(w.name) + '</strong> <span class="meta">' + esc((w.start || '') + (w.min ? ', ' + w.min + ' min' : '')) + '</span></p>' + (hr ? '<p class="meta">' + esc(hr) + '</p>' : '') +
        (Array.isArray(w.curve) ? spark(w.curve, 'Heart rate through ' + w.name + '. ' + hr) : '') + '</div>';
    });
    if (Array.isArray(day.hrH) && day.hrH.filter(function (x) { return x != null; }).length > 3) {
      h += '<div class="wk"><p class="meta">Heart rate through the day, hour by hour</p>' + spark(day.hrH, 'Heart rate through the day, hour by hour. ' + day.hrH.map(function (v, i) { return v == null ? '' : i + ':00 ' + v; }).filter(String).join(', ')) + '</div>';
    }
    var keys = Object.keys(m).sort(function (a, b) { return hLabel(a).localeCompare(hLabel(b)); });
    var sl = day.sleep && day.sleep.asleep ? '<div><dt>Sleep</dt><dd>' + esc(hMins(Math.round(day.sleep.asleep)) + (day.sleep.start && day.sleep.end ? ', ' + day.sleep.start + ' to ' + day.sleep.end : '')) + '</dd></div>' +
      [['deep', 'Deep sleep'], ['core', 'Core sleep'], ['rem', 'REM sleep'], ['awake', 'Awake in the night']].filter(function (x) { return day.sleep[x[0]] > 0; }).map(function (x) { return '<div><dt>' + x[1] + '</dt><dd>' + hMins(Math.round(day.sleep[x[0]])) + '</dd></div>'; }).join('') : '';
    if (keys.length) { h += '<details class="nums" data-keep="vit"><summary>All readings</summary><dl class="kv">' + sl + keys.map(function (k) { return '<div><dt>' + esc(hLabel(k)) + '</dt><dd>' + esc(hVal(k, m[k])) + '</dd></div>'; }).join('') + '</dl></details>'; }
    return h + '<p class="meta small">As recorded.' + esc(lastIn()) + (iso === today() ? ' ' + esc(notLive) : '') + '</p></section>';
  }

  /* ---------------- Today (or any day) ---------------- */
  function viewDay(iso) {
    var p = dayPlan(iso), t = today(), h = '';
    var nav = '<div class="daynav"><a class="btn icon-only" href="#/day/' + addDays(iso, -1) + '" aria-label="Previous day, ' + esc(longDate(addDays(iso, -1))) + '">' + icon('left') + '</a>' +
      '<div class="daytitle"><h2 tabindex="-1" id="page-h">' + (iso === t ? 'Today' : esc(longDate(iso))) + '</h2><p class="sub">' + [iso === t ? esc(longDate(iso)) : '', weekLine(iso)].filter(Boolean).join(' · ') + '</p></div>' +
      '<a class="btn icon-only" href="#/day/' + addDays(iso, 1) + '" aria-label="Next day, ' + esc(longDate(addDays(iso, 1))) + '">' + icon('right') + '</a></div>';
    h += nav + (isCoach() ? '<p class="coach">' + COACH + '</p>' : '') + noteHtml();
    if (CFG && !auth && iso === t) { h += '<p class="msg warn">Signed out ' + (onHome() ? 'in this app' : 'in this browser') + '. What you log stays here until you <a href="#/settings">sign in</a>.</p>'; }
    h += runHtml(iso);
    if (iso !== t) { h += '<p class="back-today"><a href="#/today">Back to today</a></p>'; }
    if (iso === t && dow(t) === 6 && !readOnly() && summaryWeeks().indexOf(weekNo(t)) >= 0) { h += '<p class="back-today"><a href="#/progress">Share this week\'s summary</a></p>'; }
    if (p.kind === 'before') {
      h += '<section class="card"><h3>Training starts ' + esc(longDate(P.start)) + '</h3><p>Day one is your baseline fitness test. Have a look at it now so you know what\'s coming.</p><p><a class="btn" href="#/day/' + P.start + '">See the baseline test</a></p></section>' + vitalsHtml(iso);
      return h;
    }
    if (p.kind === 'after') { return h + '<section class="card"><h3>The marathon is done</h3><p>Every session is still here in the plan and progress.</p></section>'; }
    if (p.kind === 'rest') { return h + '<section class="card rest"><h3>Rest day</h3><p>No training today.</p></section>' + otherDone(iso, null) + vitalsHtml(iso); }
    if (p.kind === 'race') { return h + '<section class="card race"><h3>Race day: Manchester Marathon</h3><p>' + esc(P.session('race').lead) + '</p></section>' + vitalsHtml(iso); }
    var done = dayEntries(iso), sid = ui.pick[iso] || (done.length ? done[done.length - 1].sid : p.sid);
    h += sessionHtml(iso, sid, p);
    return h;
  }
  function weekLine(iso) {
    var w = weekNo(iso);
    if (iso < P.start || iso > P.race) { return ''; }
    var ph = phaseOf(w);
    return 'Week ' + w + ' of ' + P.weeks + (ph ? ', ' + esc(ph.name) : '');
  }
  function otherDone(iso, sid) {
    var list = dayEntries(iso).filter(function (e) { return e.sid !== sid; });
    if (!list.length) { return ''; }
    return '<section class="card"><h3>Also logged today</h3><ul class="plain">' + list.map(function (e) { return '<li><a href="#/day/' + iso + '" data-act="pick" data-iso="' + iso + '" data-sid="' + e.sid + '">' + esc(sessionName(e.sid)) + '</a>: ' + (e.st === 'done' ? 'done' : 'skipped') + '</li>'; }).join('') + '</ul></section>';
  }
  function sessionHtml(iso, sid, p) {
    var w = weekNo(iso), s = planned(iso, sid), e = entry(iso, sid), track = trackOf(sid), h = '';
    var elsewhere = !e && s.sid !== 'light' ? doneInWeek(w, sid) : null;
    h += '<section class="card session' + (e && e.st === 'done' ? ' is-done' : '') + '"><div class="sess-head"><h3>' + esc(s.title) + '</h3>' +
      (track ? '<span class="lvl">Level ' + (e && e.lv ? e.lv : s.level) + '</span>' : '') + '</div>' +
      '<p class="meta">About ' + s.minutes + ' minutes' + (track === 'walk' ? ', plus stretches' : '') + (s.optional ? ' · optional' : '') + '</p><p class="lead">' + esc(s.lead) + '</p>';
    if (sid !== p.sid) { h += '<p class="swapnote">Swapped in for ' + esc(sessionName(p.sid)) + '. <a href="#/day/' + iso + '" data-act="unpick" data-iso="' + iso + '">Go back to the planned session</a></p>'; }
    if (elsewhere) { h += msg('Already done this week, on ' + shortDate(elsewhere.iso) + '.', 'ok'); }
    h += statusHtml(iso, sid, s, e) + '</section>';
    h += stopBox(s.cv && !e) + vitalsHtml(iso);
    s.parts.forEach(function (part) {
      h += '<section class="card part"><h3>' + esc(part.h) + '</h3>' + (part.note ? '<p class="meta">' + esc(part.note) + '</p>' : '');
      if (s.test && part.main) { h += testForm(iso, e); } else { h += itemList(part.items, part.main ? 'main-steps' : ''); }
      h += '</section>';
    });
    h += swapHtml(iso, sid, p) + otherDone(iso, sid);
    return h;
  }
  /* ---------------- The round timer ----------------
     Rounds, rests and a tap counter for the punch bag. Times are worked out from the clock, so a locked phone or a
     reload never loses its place. A rest is never cut short, and unless Mark asks for it the next round waits for a tap.
     At the end the numbers go into the ordinary form to be checked and saved. Nothing is logged by the timer itself.
     run: { iso, sid, n rounds, len and rest in ms, i round now (from 0), done, ph ready | round | rest | wait, end, left when paused, c punches } */
  var RUNKEY = KEY + '.run', AUTOKEY = KEY + '.auto', run = null, runClock = null, beepAt = null, sound = null, awake = null, tapAt = 0;
  function runSpec(sid, s) { return sid === 'test' ? { n: 3, mins: 2 } : sid === 'bag' ? { n: s.rounds, mins: s.roundMins } : null; }
  function keepRun() { lsSet(RUNKEY, run); }
  function clock(ms) { var x = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(x / 60) + ':' + pad(x % 60); }
  function beep(times, hz, long) {
    if (!sound) { return; }
    try {
      if (sound.state !== 'running') { sound.resume(); }
      for (var i = 0; i < times; i++) {
        var o = sound.createOscillator(), g = sound.createGain(), at = sound.currentTime + i * .28, d = long ? .8 : .16;
        o.frequency.value = hz; g.gain.setValueAtTime(.5, at); g.gain.setTargetAtTime(0, at + d, .03);
        o.connect(g); g.connect(sound.destination); o.start(at); o.stop(at + d + .2);
      }
    } catch (e) { /* the timer works without sound */ }
  }
  function openSound() { var C = window.AudioContext || window.webkitAudioContext; try { if (!sound && C) { sound = new C(); } if (sound) { sound.resume(); } } catch (e) { sound = null; } }
  function stayAwake() {
    if (awake || !navigator.wakeLock) { return; }
    navigator.wakeLock.request('screen').then(function (l) { awake = l; l.addEventListener('release', function () { awake = null; }); if (!run) { l.release(); } }).catch(function () { /* the screen may dim */ });
  }
  function runGo() { clearInterval(runClock); runClock = setInterval(runTick, 200); stayAwake(); }
  function runPaint(words) { keepRun(); var r = route(); if (words) { say(words); } if (r.name === 'today' && r.iso === run.iso) { render(true); } }
  function runPhase(ph, end) { run.ph = ph; run.end = end; run.left = null; beepAt = null; }
  function runTick() {
    if (!run || run.left != null) { return; }
    var now = Date.now(), left = run.end - now, last = run.i === run.n - 1, sec = Math.ceil(left / 1000), el = document.getElementById('run-t');
    if (run.ph === 'wait') { if (el) { el.textContent = clock(run.rest + now - run.end); } return; }
    if (el) { el.textContent = clock(left); }
    if (left > 0) {
      if (sec !== beepAt) { beepAt = sec; if (run.ph === 'round' ? sec === 10 : sec <= 3 && !(run.ph === 'rest' && last)) { beep(run.ph === 'round' ? 2 : 1, 660); } }
      return;
    }
    if (run.ph === 'ready') { runPhase('round', run.end + run.len); beep(1, 880, true); runPaint('Round ' + (run.i + 1) + ' of ' + run.n + '. Go.'); return; }
    if (run.ph === 'round') {
      run.done = run.i + 1; beep(3, 520);
      if (last && run.sid !== 'test') { runEnd(); return; }
      runPhase('rest', run.end + run.rest); runPaint('Round ' + run.done + ' done. ' + (last ? 'Sit still for 1 minute.' : 'Rest.')); return;
    }
    if (last) { runEnd(); return; }
    /* Only carries on by itself if someone is there: not after the phone has been asleep */
    if (lsGet(AUTOKEY) === 1 && left > -3000) { run.i++; runPhase('round', run.end + run.len); beep(1, 880, true); runPaint('Round ' + (run.i + 1) + ' of ' + run.n + '. Go.'); return; }
    run.ph = 'wait'; beep(1, 880, true); runPaint('Rest done. Start round ' + (run.i + 2) + ' when you are ready.');
  }
  function runStop() { run = null; lsSet(RUNKEY, null); clearInterval(runClock); if (awake) { awake.release(); awake = null; } }
  /* Put the numbers in the form, ready to check */
  function runEnd() {
    var r = run, test = r.sid === 'test', k = test ? 'test|' + r.iso + '|' : 'adjust|' + r.iso + '|' + r.sid, d = drafts[k] = test ? drafts[k] || {} : {}, i, part = r.ph === 'round' && r.done <= r.i;
    runStop();
    if (!r.done) { delete drafts[k]; note = { t: 'Stopped before the end of round 1, so there is nothing to log.', k: 'ok' }; say(note.t); render(true); return; }
    for (i = 0; i < r.done; i++) { if (test) { if (r.c[i] != null) { d['bag' + (i + 1)] = String(r.c[i]); } } else { d['r-' + i] = r.c[i] == null ? '' : String(r.c[i]); } }
    if (!test) { d.rounds = String(r.done); d.min = String(Math.max(1, planned(r.iso, r.sid).minutes - Math.round((r.n - r.done) * (r.len + r.rest) / 60000))); ui.adjust[r.iso + '|' + r.sid] = true; }
    lsSet(DRKEY, drafts);
    note = { t: plural(r.done, 'round') + ' done.' + (part ? ' Round ' + (r.i + 1) + ' wasn\'t finished, so it isn\'t counted.' : '') + (test ? ' Check the punches below, add your heart rates, then save when you\'ve finished the test.' : ' Check the punches below, then tap Save. Don\'t skip the cool-down.'), k: 'ok' };
    say(note.t); render(true);
    var at = main.querySelector(test ? '#t-bag1' : 'form[data-form="adjust"]');
    if (at) { at.scrollIntoView({ block: 'center' }); }
  }
  function runStart(iso, sid) {
    return '<div class="run-start"><button class="btn primary" type="button" data-act="run-start" data-iso="' + iso + '" data-sid="' + sid + '">Start the round timer</button>' +
      '<label class="choice"><input type="checkbox" id="run-auto"' + (lsGet(AUTOKEY) === 1 ? ' checked' : '') + '> Start each round by itself after the rest, for when I\'m on my own with gloves on</label></div>';
  }
  function runHtml(iso) {
    if (!run || run.iso !== iso) { return ''; }
    var r = run, last = r.i === r.n - 1, on = r.ph === 'round', off = r.left != null, now = Date.now(), btn = function (act, t, c) { return '<button class="btn ' + (c || 'quiet') + '" data-act="' + act + '">' + t + '</button>'; };
    var t = r.ph === 'wait' ? r.rest + now - r.end : off ? r.left : r.end - now;
    var h = '<section class="card run ' + (on ? 'on' : 'off') + '" aria-label="Round timer"><h3>' + (r.ph === 'ready' ? 'Get ready for round ' + (r.i + 1) + ' of ' + r.n : on ? 'Round ' + (r.i + 1) + ' of ' + r.n : last ? 'Sit still for 1 minute' : r.ph === 'wait' ? 'Rest done' : 'Rest') + (off ? ', paused' : '') + '</h3>' +
      '<p class="run-t" id="run-t" role="timer">' + clock(t) + '</p>';
    if (on) {
      h += '<p>Easy pace. You should be able to talk in full sentences.</p>' + (off ? '' : '<button class="punch" type="button" data-act="punch" id="run-p"><span id="run-n">' + (r.c[r.i] || 0) + '</span><span>Tap for each punch</span></button>');
    } else if (r.ph !== 'ready') {
      h += '<p><strong>' + (last ? 'Note your heart rate now, and again when the minute is up.' : 'Can you talk in full sentences? If not, keep resting, or finish early.') + '</strong></p>' +
        '<div class="field"><label for="run-c">Punches in round ' + (r.i + 1) + ' (from the taps or the counter on the bag)</label><input id="run-c" type="number" inputmode="numeric" min="0" max="2000" value="' + (r.c[r.i] == null ? '' : r.c[r.i]) + '"></div>';
    }
    h += '<div class="row">' + (r.ph === 'wait' ? btn('run-next', 'Start round ' + (r.i + 2), 'primary') : '') +
      (on && !off ? btn('run-undo', 'Take one off') : '') +
      (r.ph === 'wait' ? '' : off ? btn('run-pause', 'Carry on', 'primary') : btn('run-pause', 'Pause')) +
      (r.ph === 'rest' && !last && !off ? btn('run-more', 'Rest 30 seconds longer') : '') +
      (!on || off ? btn('run-stop', last && r.done === r.n ? 'Skip to my results' : 'Finish early') : '') + '</div></section>';
    return h;
  }
  function punch() {
    if (!run || run.ph !== 'round' || run.left != null) { return; }
    run.c[run.i] = (run.c[run.i] || 0) + 1; keepRun();
    var n = document.getElementById('run-n'); if (n) { n.textContent = run.c[run.i]; }
  }
  /* Counts as the finger lands, so quick taps are never missed */
  document.addEventListener('pointerdown', function (ev) { if (ev.target.closest && ev.target.closest('.punch')) { tapAt = Date.now(); punch(); } });
  (function () {
    var r = lsGet(RUNKEY);
    if (r && r.iso === today() && Array.isArray(r.c) && typeof r.end === 'number' && Date.now() - r.end < 1800000) { run = r; runGo(); }
  })();

  /* What's been logged, and the buttons to log it */
  function statusHtml(iso, sid, s, e) {
    var ro = readOnly(), h = '';
    if (s.test) {
      if (!e && !ro && iso > today()) { h += '<p class="meta">Coming up. You can fill it in on the day.</p>'; }
      if (e) { h += msg('Test results saved ' + shortDate(e.iso) + '. You can change them below.', 'ok'); }
      return h;
    }
    if (e && e.st === 'skipped') {
      h += msg('Not done this time. That\'s fine.', 'muted');
      if (!ro) { h += '<div class="row"><button class="btn quiet" data-act="undo" data-iso="' + iso + '" data-sid="' + sid + '">Undo</button></div>'; }
      return h;
    }
    if (e && e.st === 'done') {
      h += '<p class="done-line">' + icon('tick') + ' Done' + (e.min ? ', ' + e.min + ' minutes' : '') + doneDetail(e) + '</p>' + (e.by === 'coach' ? '<p class="meta">Logged by ' + (isCoach() ? 'you' : COACH) + '.</p>' : '');
      if (ro) { return h + (e.feel ? '<p class="meta">Felt ' + feelWord(e.feel) + '.</p>' : '') + (e.note ? '<p class="meta">Note: ' + esc(e.note) + '</p>' : ''); }
      h += feelHtml(iso, sid, e) + suggestHtml(trackOf(sid));
      h += ui.confirmDel === iso + '|' + sid ?
        '<div class="row"><button class="btn danger" data-act="delete" data-iso="' + iso + '" data-sid="' + sid + '">Yes, remove this log</button><button class="btn quiet" data-act="keep">Keep it</button></div>' :
        '<div class="row"><button class="btn quiet slim" data-act="adjust" data-iso="' + iso + '" data-sid="' + sid + '">' + (sid === 'bag' ? 'Add or change punches' : 'Change what I did') + '</button><button class="btn quiet slim" data-act="ask-delete" data-iso="' + iso + '" data-sid="' + sid + '">Remove log</button></div>';
      if (ui.adjust[iso + '|' + sid]) { h += adjustForm(iso, sid, s, e); }
      return h;
    }
    if (ro) { return h + '<p class="meta">Not logged yet.</p>'; }
    if (iso > today()) { return h + '<p class="meta">Coming up. You can log it on the day.</p>'; }
    var bag = sid === 'bag', timing = run && run.iso === iso && run.sid === sid;
    if (timing) { return h + '<p class="meta">The round timer is running, at the top.</p>'; }
    if (bag && iso === today() && !ui.adjust[iso + '|' + sid]) { h += runStart(iso, sid); }
    h += '<div class="row big"><button class="btn ' + (bag && iso === today() ? 'quiet' : 'primary') + '" data-act="done" data-iso="' + iso + '" data-sid="' + sid + '">' + icon('tick') + ' Done as planned</button></div>' +
      '<div class="row"><button class="btn quiet slim" data-act="adjust" data-iso="' + iso + '" data-sid="' + sid + '">' + (bag ? 'Add punches' : 'I did something different') + '</button><button class="btn quiet slim" data-act="skip" data-iso="' + iso + '" data-sid="' + sid + '">Not today</button></div>';
    if (ui.adjust[iso + '|' + sid]) { h += adjustForm(iso, sid, s, null); }
    return h;
  }
  function doneDetail(e) {
    var bits = [];
    if (e.rounds && e.rounds.length) {
      var n = e.rounds.filter(function (r) { return r != null; });
      bits.push(plural(e.rounds.length, 'round') + (n.length ? ', ' + n.reduce(function (a, b) { return a + b; }, 0) + ' punches' : ''));
    }
    return bits.length ? ' (' + esc(bits.join('; ')) + ')' : '';
  }
  function feelWord(f) { return { easy: 'too easy', right: 'about right', hard: 'too hard' }[f] || ''; }
  function feelHtml(iso, sid, e) {
    var b = function (k, t) { return '<button class="btn feel' + (e.feel === k ? ' on' : '') + '" aria-pressed="' + (e.feel === k) + '" data-act="feel" data-feel="' + k + '" data-iso="' + iso + '" data-sid="' + sid + '">' + t + '</button>'; };
    var opts = '<option value="">Not noted</option>';
    for (var i = 0; i <= 10; i++) { opts += '<option value="' + i + '"' + (e.br === i ? ' selected' : '') + '>' + i + (i === 0 ? ' (none)' : i === 10 ? ' (worst)' : '') + '</option>'; }
    return '<fieldset class="feel-set"><legend>' + (isCoach() ? 'How did it feel for Mark?' : 'How did that feel?') + '</legend><div class="row three">' + b('easy', 'Too easy') + b('right', 'About right') + b('hard', 'Too hard') + '</div></fieldset>' +
      '<div class="field"><label for="br-' + iso + '">Breathlessness, 0 to 10 (private)</label><select id="br-' + iso + '" data-act="breath" data-iso="' + iso + '" data-sid="' + sid + '">' + opts + '</select></div>' +
      '<div class="field"><label for="nt-' + iso + '">Note (private, saves by itself)</label><textarea id="nt-' + iso + '" rows="2" maxlength="500" data-note="' + iso + '|' + sid + '">' + esc(e.note || '') + '</textarea></div>';
  }
  function suggestHtml(track) {
    var sg = suggestion(track);
    if (!sg) { return ''; }
    var name = P.tracks[track].name;
    if (sg === 'down') {
      return '<div class="suggest"><p><strong>That felt hard.</strong> Ease off ' + esc(name) + ' to level ' + (level(track) - 1) + '?</p>' +
        (isCoach() ? '<p class="meta">Mark changes his own levels, on his Plan screen.</p>' : '<button class="btn" data-act="level" data-track="' + track + '" data-dir="-1">' + icon('down') + ' Ease off</button>') + '</div>';
    }
    var blocked = upBlocked(track);
    return '<div class="suggest"><p><strong>Two in a row felt too easy.</strong> Ready to up the effort on ' + esc(name) + ' to level ' + (level(track) + 1) + '?</p>' +
      (blocked ? '<p class="meta">' + esc(blocked) + '</p>' : isCoach() ? '<p class="meta">Mark changes his own levels, on his Plan screen.</p>' : '<button class="btn" data-act="level" data-track="' + track + '" data-dir="1">' + icon('up') + ' Up the effort</button>') + '</div>';
  }
  function adjustForm(iso, sid, s, e) {
    var h = '<form novalidate class="adjust" data-form="adjust" data-iso="' + iso + '" data-sid="' + sid + '"><h4>What I did</h4>';
    var main = s.parts.filter(function (p) { return p.main; })[0];
    if (s.rounds && trackOf(sid)) {
      h += '<div class="field"><label for="rd">Rounds done</label><input id="rd" name="rounds" type="number" inputmode="numeric" min="0" max="10" value="' + (e && e.rounds ? e.rounds.length : e && e.roundsDone != null ? e.roundsDone : s.rounds) + '"></div>';
    }
    if (s.rounds && trackOf(sid) && sid !== 'bag') {
      main.items.forEach(function (it) {
        var x = e && e.ex && e.ex[it.id] || {};
        h += '<fieldset class="exset"><legend>' + esc(it.name) + '</legend><div class="pair"><div class="field"><label for="v-' + it.id + '">' + (it.unit === 'secs' ? 'Seconds' : 'Reps') + (it.each ? ' each side' : '') + '</label>' +
          '<input id="v-' + it.id + '" name="v-' + it.id + '" type="number" inputmode="numeric" min="0" max="600" value="' + (x.v != null ? x.v : it.target) + '"></div>';
        if (it.kg) { var kg = x.kg != null ? x.kg : lastKg(it.id); h += '<div class="field"><label for="kg-' + it.id + '">Weight, kg</label><input id="kg-' + it.id + '" name="kg-' + it.id + '" type="number" inputmode="decimal" step="0.5" min="0" max="200" value="' + (kg == null ? '' : kg) + '"></div>'; }
        h += '</div></fieldset>';
      });
    }
    if (sid === 'bag') {
      for (var i = 0; i < Math.max(s.rounds, e && e.rounds ? e.rounds.length : 0); i++) {
        var r = e && e.rounds ? e.rounds[i] : '';
        h += '<div class="field"><label for="r-' + i + '">Round ' + (i + 1) + ': punches, if you noted them</label><input id="r-' + i + '" name="r-' + i + '" type="number" inputmode="numeric" min="0" max="2000" value="' + (r == null ? '' : r) + '"></div>';
      }
    }
    h += '<div class="field"><label for="mn">Minutes in total</label><input id="mn" name="min" type="number" inputmode="numeric" min="1" max="300" value="' + (e && e.min ? e.min : s.minutes) + '"></div>';
    h += '<div class="row"><button class="btn primary" type="submit">Save</button><button class="btn quiet" type="button" data-act="adjust-close" data-iso="' + iso + '" data-sid="' + sid + '">Cancel</button></div></form>';
    return h;
  }
  function testForm(iso, e) {
    var ro = readOnly() || iso > today(), x = e && e.test || {}, h = '<form novalidate class="testform" data-form="test" data-iso="' + iso + '">', group = '';
    P.test.fields.forEach(function (f) {
      if (f.group && f.group !== group) { group = f.group; h += '<h4>' + esc(f.group) + '</h4>' + (!ro && iso === today() && !run ? runStart(iso, 'test') : ''); }
      var id = 't-' + f.id, val = x[f.id] == null ? '' : x[f.id];
      if (f.choices) {
        h += '<fieldset class="field"><legend>' + esc(f.label) + '</legend><div class="row">' + f.choices.map(function (c) {
          return '<label class="choice"><input type="radio" id="t-' + f.id + '-' + esc(c) + '" name="' + f.id + '" value="' + esc(c) + '"' + (val === c ? ' checked' : '') + (ro ? ' disabled' : '') + '> ' + esc(c) + '</label>';
        }).join('') + '</div></fieldset>';
      } else {
        h += '<div class="field"><label for="' + id + '">' + esc(f.label) + ' <span class="unit">(' + esc(f.unit) + ')</span></label>' + (f.how ? '<p class="how" id="' + id + '-h">' + esc(f.how) + '</p>' : '') +
          '<input id="' + id + '" name="' + f.id + '" type="number" inputmode="decimal" step="any" value="' + esc(val) + '"' + (f.how ? ' aria-describedby="' + id + '-h"' : '') + (ro ? ' readonly' : '') + '></div>';
      }
    });
    if (!ro) { h += '<p class="msg warn unsaved" hidden>Not saved yet. What you have typed is kept on this phone until you save.</p><div class="row"><button class="btn primary" type="submit">' + (e ? 'Save changes' : 'Save test results') + '</button></div>'; }
    return h + '</form>';
  }
  function swapHtml(iso, sid, p) {
    if (readOnly() || iso > today() || p.kind !== 'session') { return ''; }
    var w = weekNo(iso), opts = weekSessions(w).filter(function (x) { return !x.done && x.sid !== sid && x.sid !== 'test'; });
    var seen = {};
    opts = opts.filter(function (x) { if (seen[x.sid]) { return false; } seen[x.sid] = 1; return true; });
    if (!opts.length || entry(iso, sid)) { return ''; }
    return '<section class="card"><h3>Swap sessions</h3><p class="meta">Do a different session from this week today instead.</p><div class="row wrap">' +
      opts.map(function (x) { return '<button class="btn quiet slim" data-act="pick" data-iso="' + iso + '" data-sid="' + x.sid + '">' + esc(sessionName(x.sid)) + '</button>'; }).join('') + '</div></section>';
  }

  /* ---------------- Plan ---------------- */
  function viewPlan() {
    var t = today(), cw = Math.max(1, Math.min(P.weeks, weekNo(t) || 1)), ro = readOnly() || isCoach(), h = '<h2 tabindex="-1" id="page-h">Plan</h2>' + noteHtml();
    h += '<section class="card"><h3>Your levels</h3><p class="meta">Each tap moves one step. Heart and lung work (punch bag and walks) goes up one level a week at most.</p><ul class="levels">';
    Object.keys(P.tracks).forEach(function (k) {
      var tr = P.tracks[k], n = level(k), blocked = upBlocked(k);
      h += '<li class="lv-row"><div class="lv-text"><span class="lv-name">' + esc(tr.name) + '</span><span class="lvl">Level ' + n + '</span><span class="meta">' + esc(levelText(k, n)) + '</span>' +
        (!ro && blocked && n < P.maxLevel ? '<span class="meta small">' + esc(blocked) + '</span>' : '') + '</div>';
      if (!ro) {
        h += '<div class="lv-btns"><button class="btn slim" data-act="level" data-track="' + k + '" data-dir="1"' + (blocked ? ' disabled' : '') + ' aria-label="Up the effort on ' + esc(tr.name) + '">' + icon('up') + ' Up the effort</button>' +
          '<button class="btn quiet slim" data-act="level" data-track="' + k + '" data-dir="-1"' + (n <= 1 ? ' disabled' : '') + ' aria-label="Ease off ' + esc(tr.name) + '">' + icon('down') + ' Ease off</button></div>';
      }
      h += '</li>';
    });
    h += '</ul>' + (ro ? '' : '<button class="btn quiet" data-act="ease-all">Ease off everything one level</button>') + '</section>';
    for (var w = 1; w <= P.weeks; w++) {
      var mon = addDays(P.start, (w - 1) * 7), ph = phaseOf(w), open = w === cw || ui.openWeek === w;
      if (ph && ph.from === w) { h += '<h3 class="phase">' + esc(ph.name) + ' <span class="meta">weeks ' + ph.from + (ph.to !== ph.from ? ' to ' + ph.to : '') + '</span></h3><p class="meta phase-aim">' + esc(ph.aim) + '</p>'; }
      var wc = weekCount(w);
      h += '<details class="week"' + (open ? ' open' : '') + '><summary><span>Week ' + w + (w === cw && t >= P.start ? ' (this week)' : '') + '</span><span class="meta">' + shortDate(mon) + ' · ' + wc.done + ' of ' + wc.of + ' done' + (wc.extra ? ', plus ' + wc.extra + ' extra' : '') + '</span></summary><ul class="days">';
      for (var d = 0; d < 7; d++) {
        var iso = addDays(mon, d), p = dayPlan(iso), label, status = '';
        if (p.kind === 'rest') { label = 'Rest day'; } else if (p.kind === 'race') { label = 'Race day'; } else { label = sessionName(p.sid); }
        if (p.kind === 'session' || p.kind === 'light') {
          var e = entry(iso, p.sid), wd = p.kind === 'session' ? doneInWeek(w, p.sid) : null;
          if (e && e.st === 'done') { status = '<span class="tag done">' + icon('tick') + ' Done</span>'; }
          else if (wd) { status = '<span class="tag done">Done ' + esc(shortDate(wd.iso).slice(0, 3)) + '</span>'; }
          else if (e && e.st === 'skipped') { status = '<span class="tag">Not done</span>'; }
        }
        h += '<li' + (iso === t ? ' class="is-today"' : '') + '><a href="#/day/' + iso + '"><span class="dname">' + esc(shortDate(iso)) + '</span><span class="dsess">' + esc(label) + '</span>' + status + '</a></li>';
      }
      h += '</ul></details>';
    }
    return h;
  }

  /* ---------------- The weekly summary PDF ----------------
     weekReport picks out the only things that ever go in it: sessions done, minutes, levels gone up, bests, and Mark's own
     message. Vitals, breathlessness, notes, how it felt, missed sessions and rest days are never handed over.
     Mark and his coach can both make it. A message goes in under the name of whoever wrote it. */
  var GIVING = 'https://www.justgiving.com/page/manchestermarathon2027-markbrown', logo = null;
  function punchRate(e) {
    var r = e.sid === 'bag' ? e.rounds || [] : e.sid === 'test' && e.test ? [e.test.bag1, e.test.bag2, e.test.bag3] : [], m = e.sid === 'bag' && e.lv ? P.bagLevels[Math.min(P.maxLevel, e.lv)].mins : 2;
    r = r.filter(function (x) { return x > 0; });
    return r.length ? { n: r.length, avg: Math.round(r.reduce(function (a, b) { return a + b; }, 0) / r.length / m), best: Math.round(Math.max.apply(null, r) / m) } : null;
  }
  function doneList() { return entries().filter(function (e) { return e.st === 'done'; }).sort(function (a, b) { return a.iso === b.iso ? a.t - b.t : a.iso < b.iso ? -1 : 1; }); }
  function weekDates(w) {
    var a = parse(addDays(P.start, (w - 1) * 7)), b = parse(addDays(P.start, w * 7 - 1));
    return a.getDate() + (a.getMonth() === b.getMonth() ? '' : ' ' + MONTHS[a.getMonth()]) + ' to ' + b.getDate() + ' ' + MONTHS[b.getMonth()] + ' ' + b.getFullYear();
  }
  function weekReport(w, message) {
    var mon = addDays(P.start, (w - 1) * 7), sun = addDays(mon, 6), upTo = doneList().filter(function (e) { return e.iso <= sun && e.iso >= P.start; });
    var now = upTo.filter(function (e) { return e.iso >= mon; }), before = upTo.filter(function (e) { return e.iso < mon; });
    var sum = function (l) { return l.reduce(function (a, e) { return a + e.min; }, 0); }, high = [], wc = weekCount(w), on = today() < sun ? today() : sun, ph = phaseOf(w);
    if (wc.of && wc.done === wc.of) { high.push('Every planned session done'); }
    Object.keys(P.tracks).forEach(function (k) {
      var h = Object.keys(D.hist).map(function (i) { return D.hist[i]; }).filter(function (x) { return x.track === k && x.iso >= mon && x.iso <= sun; }).sort(function (a, b) { return a.t - b.t; });
      if (h.length && +h[h.length - 1].to > +h[0].from) { high.push(P.tracks[k].name + ': up to level ' + (+h[h.length - 1].to)); }
    });
    var top = function (l, f) { return l.reduce(function (a, e) { return Math.max(a, f(e) || 0); }, 0); };
    var rate = function (e) { var r = punchRate(e); return r && r.best; }, walk = function (e) { return trackOf(e.sid) === 'walk' ? e.min : 0; };
    if (top(now, rate) > top(before, rate)) { high.push('Fastest punch bag round' + (top(before, rate) ? ' yet' : '') + ': ' + top(now, rate) + ' punches a minute'); }
    if (top(now, walk) > top(before, walk)) { high.push('Longest walk' + (top(before, walk) ? ' yet' : '') + ': ' + top(now, walk) + ' minutes'); }
    var re = now.filter(function (e) { return e.sid === 'test' && e.test; })[0], base = before.filter(function (e) { return e.sid === 'test' && e.test; })[0];
    if (re && base) {
      [['pressUps', 'Press-ups'], ['shoulder', 'Shoulder press'], ['bandRow', 'Band rows']].forEach(function (f) {
        var a = base.test[f[0]], z = re.test[f[0]];
        if (typeof a === 'number' && z > a && (f[0] !== 'pressUps' || base.test.pressUpKind === re.test.pressUpKind)) { high.push(f[1] + ': ' + z + ', up ' + (z - a) + ' since my first test'); }
      });
    }
    if (before.length) { high.push(sum(upTo) + ' minutes trained since I started'); }
    var bars = [], xt = [], i, v, charts = [], T = window.ROUNDS_CHART.ticks;
    for (i = 1; i <= P.weeks; i++) {
      v = sum(upTo.filter(function (e) { return weekNo(e.iso) === i; }));
      if (i <= w) { bars.push({ x: (i - .5) / P.weeks, v: v, w: i }); }
      if (i % 2) { xt.push({ x: (i - .5) / P.weeks, t: String(i) }); }
    }
    charts.push({ title: 'Minutes trained each week', last: 'Week ' + w + ': ' + plural(sum(now), 'minute'), alt: bars.map(function (b) { return 'Week ' + b.w + ', ' + b.v; }).join('. ') + '.', bars: bars, xt: xt, ticks: T(0, Math.max.apply(null, bars.map(function (b) { return b.v; })) || 1, true) });
    var pr = upTo.map(function (e) { var r = punchRate(e); return r ? { iso: e.iso, v: r.avg } : null; }).filter(Boolean);
    if (pr.length > 2 && diff(pr[0].iso, pr[pr.length - 1].iso) > 0) {
      var span = diff(pr[0].iso, pr[pr.length - 1].iso), vs = pr.map(function (p) { return p.v; });
      charts.push({ title: 'Punches a minute', last: 'Latest: ' + vs[vs.length - 1] + ' a minute', alt: pr.map(function (p) { return shortDate(p.iso) + ', ' + p.v; }).join('. ') + '.',
        line: pr.map(function (p) { return { x: diff(pr[0].iso, p.iso) / span, v: p.v }; }), xt: dateTicks(pr[0].iso, pr[pr.length - 1].iso), ticks: T(Math.min.apply(null, vs) - 2, Math.max.apply(null, vs) + 2, true) });
    }
    return {
      file: '26.2 Rounds, week ' + w + ' of ' + P.weeks, title: 'My training: week ' + w + ' of ' + P.weeks, dates: weekDates(w) + (ph ? ' \u00B7 ' + ph.name : ''),
      race: 'Training for the adidas Manchester Marathon, 18 April 2027', message: String(message || '').trim().slice(0, 280), from: isCoach() ? COACH : 'Mark',
      stats: [[String(now.length), now.length === 1 ? 'session' : 'sessions'], [String(sum(now)), 'minutes'], [String(Math.max(0, diff(on, P.race))), 'days to race day']],
      done: now.map(function (e) { var s = P.session(e.sid, {}, w), n = (e.rounds || []).length; return { day: P.dayNames[dow(e.iso)].slice(0, 3), name: s ? s.title : 'Session', detail: (e.sid === 'bag' && n ? plural(n, 'round') + ', ' : '') + e.min + ' min' }; }),
      high: high.slice(0, 6), charts: charts, link: GIVING, linkText: GIVING.replace('https://www.', '')
    };
  }
  function summaryWeeks() { var out = []; doneList().forEach(function (e) { var w = weekNo(e.iso); if (w >= 1 && w <= P.weeks && out.indexOf(w) < 0) { out.push(w); } }); return out; }
  /* From Monday to Thursday the week people want is usually the one just finished */
  function summaryWeek() {
    var ws = summaryWeeks(), w = weekNo(today());
    if (ws.indexOf(ui.sumWeek) >= 0) { return ui.sumWeek; }
    if (dow(today()) < 4 && ws.indexOf(w - 1) >= 0) { return w - 1; }
    return ws.indexOf(w) >= 0 ? w : ws[ws.length - 1];
  }
  function summaryCard() {
    if (readOnly()) { return ''; }
    var w = summaryWeek(), h = '<section class="card" id="summary"><h3>Weekly summary to share</h3>';
    if (!w) { return h + '<p class="meta">A one-page PDF of ' + (isCoach() ? 'Mark\'s' : 'your') + ' week for WhatsApp. Ready once ' + (isCoach() ? 'his first session is logged' : 'you\'ve logged your first session') + '.</p></section>'; }
    getLogo();
    var r = weekReport(w, ''), ws = summaryWeeks();
    h += '<form novalidate data-form="summary" data-iso="' + w + '">';
    if (ws.length > 1) { h += '<div class="field"><label for="sum-w">Week</label><select id="sum-w" data-act="sumweek">' + ws.slice().reverse().map(function (x) { return '<option value="' + x + '"' + (x === w ? ' selected' : '') + '>Week ' + x + ', ' + weekDates(x) + '</option>'; }).join('') + '</select></div>'; }
    h += '<p><strong>' + (ws.length > 1 ? '' : 'Week ' + w + ', ' + weekDates(w) + '. ') + 'It will say:</strong></p><ul class="plain">' + ['<li>' + plural(r.done.length, 'session') + ', ' + r.stats[1][0] + ' minutes, ' + r.stats[2][0] + ' days to race day</li>'].concat(r.high.map(function (x) { return '<li>' + esc(x) + '</li>'; })).join('') + '</ul>' +
      '<p class="meta">Plus ' + (isCoach() ? 'the sessions Mark did, his charts and his' : 'the sessions you did, your charts and your') + ' JustGiving link. It never includes vitals, breathlessness, notes, missed sessions or rest days.</p>' +
      '<div class="field"><label for="sum-m">Your message (optional, everyone you send it to will see it' + (isCoach() ? '. It goes in as from ' + COACH : '') + ')</label><textarea id="sum-m" name="msg" rows="3" maxlength="280"></textarea><p class="meta" id="sum-e" role="status"></p></div>' +
      '<div class="row"><button class="btn primary" type="submit">Share the PDF</button><button class="btn quiet" type="button" data-act="sum-save">Save a copy</button></div></form></section>';
    return h;
  }
  /* Fetched ahead, so the share sheet can open straight from the tap */
  function getLogo() {
    if (logo) { return Promise.resolve(); }
    return fetch('images/pcuk-logo.jpg').then(function (r) { if (!r.ok) { throw new Error('logo'); } return r.arrayBuffer(); }).then(function (b) { logo = new Uint8Array(b); }).catch(function () { /* the PDF then says it in words */ });
  }
  function emojiHint(ta) { var p = document.getElementById('sum-e'), t = ta && window.ROUNDS_REPORT.drops(ta.value) ? 'Emoji can\'t go in the PDF, so they\'ll be left out. Add them to your WhatsApp message instead.' : ''; if (p && p.textContent !== t) { p.textContent = t; } }
  function saveFile(blob, name) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function makeSummary(f, share) {
    var w = +f.dataset.iso, msgText = f.elements.msg.value, name = '26-2-rounds-week-' + w + '.pdf';
    var go = function () {
      var file = new File([window.ROUNDS_REPORT.build(weekReport(w, msgText), logo)], name, { type: 'application/pdf' });
      var keep = function () { saveFile(file, name); note = { t: 'Saved as ' + name + '. In WhatsApp, attach it as a document.', k: 'ok' }; say(note.t); render(true); };
      if (!share || !navigator.canShare || !navigator.canShare({ files: [file] })) { keep(); return; }
      navigator.share({ files: [file] }).then(function () { say('Shared.'); }, function (e) { if (!e || e.name !== 'AbortError') { keep(); } });
    };
    if (logo) { go(); } else { getLogo().then(go); }
  }

  /* ---------------- Progress ---------------- */
  function chartW() { return Math.min(728, main.clientWidth - 24) - 34; }
  function dateTicks(a, b) {
    var n = diff(a, b), t = function (d) { var x = parse(addDays(a, d)); return x.getDate() + ' ' + MONTHS[x.getMonth()].slice(0, 3); };
    return n < 2 ? [{ x: 0, t: t(0) }] : [{ x: 0, t: t(0) }, { x: Math.round(n / 2) / n, t: t(Math.round(n / 2)) }, { x: 1, t: t(n) }];
  }
  /* A chart over dates. list: [{ iso, v, text }] in date order */
  function overTime(o, list, from, to) {
    if (!list.length) { return ''; }
    from = from || list[0].iso; to = to || list[list.length - 1].iso;
    var n = Math.max(1, diff(from, to));
    o.pts = list.map(function (p) { return { x: diff(from, p.iso) / n, v: p.v, name: shortDate(p.iso), text: p.text }; });
    o.xt = dateTicks(from, to); o.w = chartW(); o.cols = ['Day', o.unit];
    if (o.type === 'bar') { o.slot = 1 / (n + 1); o.pts.forEach(function (p) { p.x = (p.x * n + .5) / (n + 1); }); o.xt.forEach(function (p) { p.x = (p.x * n + .5) / (n + 1); }); }
    return window.ROUNDS_CHART(o);
  }
  function viewProgress() {
    var t = today(), w = Math.max(1, Math.min(P.weeks, weekNo(t) || 1)), wc = weekCount(w), n1 = function (v) { return Math.round(v * 10) / 10; };
    var all = entries().filter(function (e) { return e.st === 'done'; }).sort(function (a, b) { return a.iso === b.iso ? a.t - b.t : a.iso < b.iso ? -1 : 1; });
    var mins = 0, rounds = 0, walked = 0, byWeek = {};
    all.forEach(function (e) {
      mins += e.min; rounds += (e.rounds || []).length; if (e.sid === 'test') { rounds += ['bag1', 'bag2', 'bag3'].filter(function (k) { return e.test && e.test[k] != null; }).length; }
      if (trackOf(e.sid) === 'walk') { walked += e.min; }
      byWeek[weekNo(e.iso)] = (byWeek[weekNo(e.iso)] || 0) + e.min;
    });
    var h = '<h2 tabindex="-1" id="page-h">Progress</h2>' + noteHtml(), stat = function (v, l, x) { return '<div class="stat"><span class="big">' + v + '</span><span>' + l + '</span>' + (x || '') + '</div>'; };
    h += '<div class="stats">' + stat(Math.max(0, diff(t, P.race)), 'days to race day') + stat(wc.done + ' of ' + wc.of, 'sessions this week', wc.extra ? '<span class="extra">plus ' + wc.extra + ' extra</span>' : '') +
      stat(all.length, 'sessions done') + stat(mins, 'minutes trained') + stat(walked, 'minutes walked') + stat(rounds, 'punch bag rounds') + '</div>' + summaryCard();
    var card = function (c, title, wait) { return '<section class="card">' + (c || '<h4>' + title + '</h4><p class="meta">' + wait + '</p>') + '</section>'; };

    /* Training */
    h += '<h3 class="group">Training</h3>';
    var wk = [], ticksW = [];
    for (var i = 1; i <= P.weeks; i++) { wk.push({ x: (i - .5) / P.weeks, v: byWeek[i] || 0, name: 'Week ' + i, text: plural(byWeek[i] || 0, 'minute') }); if (i % 2) { ticksW.push({ x: (i - .5) / P.weeks, t: String(i) }); } }
    h += card(mins ? window.ROUNDS_CHART({ id: 'weeks', title: 'Minutes trained each week', type: 'bar', zero: true, whole: true, pts: wk, xt: ticksW, slot: 1 / P.weeks, w: chartW(), cols: ['Week', 'Minutes'] }) : '', 'Minutes trained each week', 'Starts with your first session.');
    var bag = [];
    all.forEach(function (e) {
      var r = punchRate(e);
      if (r) { bag.push({ iso: e.iso, v: r.avg, text: r.avg + ' punches a minute, ' + plural(r.n, 'round') }); }
    });
    h += card(overTime({ id: 'bag', title: 'Punches a minute', type: 'line', whole: true, unit: 'Punches a minute' }, bag), 'Punches a minute', 'Shows once you log the punch counter. More punches at the same easy pace means you\'re getting fitter.');
    var opts = [], pick = ui.exPick;
    Object.keys(P.exercises).forEach(function (k) { if (all.some(function (e) { return e.ex && e.ex[k]; })) { opts.push(k); } });
    if (opts.indexOf(pick) < 0) { pick = opts[0]; }
    var str = '';
    if (pick) {
      var X = P.exercises[pick], secs = X.unit === 'secs', list = [];
      all.forEach(function (e) { var x = e.ex && e.ex[pick]; if (x) { var v = x.v * (e.roundsDone == null ? 1 : e.roundsDone); list.push({ iso: e.iso, v: v, text: v + (secs ? ' seconds' : ' reps' + (X.each ? ' each side' : '')) + (x.kg != null ? ' at ' + x.kg + ' kg' : '') }); } });
      str = '<div class="field"><label for="ex-pick">Strength exercise</label><select id="ex-pick" data-act="expick">' + opts.map(function (k) { return '<option value="' + k + '"' + (k === pick ? ' selected' : '') + '>' + esc(P.exercises[k].name) + '</option>'; }).join('') + '</select></div>' +
        overTime({ id: 'strength', title: secs ? 'Seconds held in a session' : 'Reps in a session', type: 'line', zero: true, whole: true, unit: secs ? 'Seconds' : 'Reps' }, list);
    }
    h += card(str, 'Strength', 'Starts with your first strength session.');
    /* Levels: one small chart each, all on the same scale */
    var hist = Object.keys(D.hist).map(function (k) { return D.hist[k]; }).filter(function (x) { return isIso(x.iso); }).sort(function (a, b) { return a.t - b.t; }), end = t > P.start ? t : addDays(P.start, 1), half = (chartW() - 12) / 2;
    h += '<section class="card"><h4>Your levels</h4><div class="minis">' + Object.keys(P.tracks).map(function (k) {
      var pts = [{ iso: P.start, v: 1 }];
      hist.forEach(function (x) { if (x.track === k) { pts.push({ iso: x.iso < P.start ? P.start : x.iso, v: +x.to || 1 }); } });
      pts.push({ iso: end, v: level(k) });
      var n = Math.max(1, diff(P.start, end));
      return window.ROUNDS_CHART({ id: 'lv-' + k, title: P.tracks[k].name, type: 'line', step: true, plain: true, fixed: [1, 5, 10], h: 100, w: half, pts: pts.map(function (p) { return { x: Math.min(1, diff(P.start, p.iso) / n), v: p.v, name: p.iso > t ? 'Start' : shortDate(p.iso), text: 'level ' + p.v }; }) });
    }).join('') + '</div>' + (hist.length ? '<details class="nums"><summary>Every level change</summary><ul class="plain">' + hist.slice().reverse().map(function (x) { return '<li>' + esc(shortDate(x.iso) + ': ' + P.tracks[x.track].name + ' from ' + (+x.from) + ' to ' + (+x.to)) + '</li>'; }).join('') + '</ul></details>' : '') + '</section>';

    /* Fitness tests, with the change since the baseline */
    var ts = tests();
    h += '<section class="card"><h4>Fitness tests</h4>';
    if (!ts.length) { h += '<p class="meta">Your baseline test is on ' + esc(longDate(P.start)) + '. Every retest will show next to it.</p>'; }
    else {
      h += '<div class="tablewrap" tabindex="0" role="region" aria-label="Fitness test results"><table><thead><tr><th scope="col">Test</th>' + ts.map(function (x) { return '<th scope="col">' + esc(shortDate(x.iso).replace(/^\S+ /, '')) + '</th>'; }).join('') + (ts.length > 1 ? '<th scope="col">Change</th>' : '') + '</tr></thead><tbody>';
      P.test.fields.forEach(function (f) {
        var a = ts[0].test[f.id], z = ts[ts.length - 1].test[f.id], ch = typeof a === 'number' && typeof z === 'number' ? n1(z - a) : null;
        h += '<tr><th scope="row">' + esc(f.label) + (f.unit ? ' <span class="unit">(' + esc(f.unit) + ')</span>' : '') + '</th>' + ts.map(function (x) { var v = x.test[f.id]; return '<td>' + (v == null || v === '' ? '–' : esc(v)) + '</td>'; }).join('') + (ts.length > 1 ? '<td>' + (ch == null ? '–' : (ch > 0 ? '+' : '') + ch) + '</td>' : '') + '</tr>';
      });
      h += '</tbody></table></div>';
    }
    h += '</section>';

    /* Vitals */
    var from = addDays(t, -29), days = Object.keys(HEALTH.days).filter(function (d) { return isIso(d) && d >= from && d <= t; }).sort(), first = days[0];
    var metric = function (k, f) { return days.map(function (d) { var m = HEALTH.days[d].m && HEALTH.days[d].m[k], v = m ? f(m) : null; return typeof v === 'number' ? { iso: d, v: v } : null; }).filter(Boolean); };
    var say2 = function (l, u) { l.forEach(function (p) { p.v = n1(p.v); p.text = p.v + u; }); return l; };
    h += '<h3 class="group">Vitals</h3><p class="meta">The last 30 days from Apple Health, as recorded. Only you and ' + (isCoach() ? 'Mark' : COACH) + ' can see these.' + esc(lastIn()) + '</p>';
    var vit = [
      overTime({ id: 'rhr', title: 'Resting heart rate', type: 'line', whole: true, unit: 'Beats a minute' }, say2(metric('resting_heart_rate', function (m) { return m.last; }), ' beats a minute'), first, t),
      overTime({ id: 'ox', title: 'Blood oxygen', type: 'line', whole: true, unit: 'Percent' }, say2(metric('blood_oxygen_saturation', function (m) { return m.avg; }), '%, average'), first, t),
      overTime({ id: 'resp', title: 'Breathing rate', type: 'line', whole: true, unit: 'Breaths a minute' }, say2(metric('respiratory_rate', function (m) { return m.avg; }), ' breaths a minute, average'), first, t),
      overTime({ id: 'sleep', title: 'Sleep', type: 'bar', zero: true, unit: 'Time asleep' }, days.filter(function (d) { var s = HEALTH.days[d].sleep; return s && s.asleep > 0; }).map(function (d) { var a = Math.round(HEALTH.days[d].sleep.asleep); return { iso: d, v: n1(a / 60), text: hMins(a) }; }), first, t),
      overTime({ id: 'hrv', title: 'Heart rate variability', type: 'line', whole: true, unit: 'Milliseconds' }, say2(metric('heart_rate_variability', function (m) { return m.avg; }), ' ms, average'), first, t),
      overTime({ id: 'steps', title: 'Steps', type: 'bar', zero: true, whole: true, unit: 'Steps a day' }, metric('step_count', function (m) { return m.tot; }).map(function (p) { p.v = Math.round(p.v); p.text = p.v.toLocaleString('en-GB') + ' steps' + (p.iso === t ? ' so far' : ''); return p; }), first, t)
    ].filter(Boolean);
    h += vit.length ? vit.map(function (c) { return card(c); }).join('') : card('', 'Apple Health', signedIn() ? 'No readings yet. They show here once Health Auto Export has sent some.' : CFG ? 'Sign in, in Settings, to see your readings here.' : 'Not connected yet. Your readings show here once the app has a signal and you are signed in.');
    var br = all.filter(function (e) { return typeof e.br === 'number'; }).map(function (e) { return { iso: e.iso, v: e.br, text: e.br + ' out of 10, ' + sessionName(e.sid).split(':')[0] }; });
    if (br.length) { h += card(overTime({ id: 'br', title: 'Breathlessness after sessions', type: 'line', fixed: [0, 5, 10], unit: 'Out of 10' }, br)); }
    return h;
  }

  /* ---------------- Settings ---------------- */
  function viewSettings() {
    var h = '<h2 tabindex="-1" id="page-h">Settings</h2>' + noteHtml();
    h += handHtml() + '<section class="card"><h3>Sign-in and sync</h3>';
    if (!CFG) {
      h += '<p><strong>Not connected yet.</strong> The app needs a signal for a moment before you can sign in. It keeps trying by itself.</p><p class="meta">Anything you log is safe on this device and will sync later.</p><button class="btn quiet" data-act="connect">Try again</button>';
    } else if (!signedIn()) {
      h += '<p>Everything is saved on this device. Sign in to keep Mark\'s phone, his Mac and his coach in step.</p>' + signInForm();
    } else {
      h += '<p>Signed in as <strong>' + esc(auth.email) + '</strong>' + (role() === 'owner' ? ' (Mark)' : isCoach() ? ' (' + COACH + ')' : '') + '.</p>';
      if (role() === 'pending') {
        h += msg(accessAsked === 'rules' ? 'Mark needs to update the Firebase rules before he can approve you. Ask him to look at Settings.' : 'Waiting for Mark to approve you. Once he has, tap Check again.', 'warn') +
          '<button class="btn" data-act="recheck">Check again</button>';
      }
      if (inSync()) { h += '<p class="meta" id="sync-line">' + syncLine() + '</p><button class="btn quiet" data-act="sync">Sync now</button>'; }
      if (!role()) { h += '<button class="btn" data-act="recheck">Finish signing in</button>'; }
      h += ' <button class="btn quiet" data-act="signout">Sign out</button>';
    }
    h += '</section>';
    if (role() === 'owner') { h += accessCard(); }
    if (!readOnly()) {
      h += '<section class="card"><h3>Your data</h3><p class="meta">A copy of everything you have logged, as a file. Keep it somewhere safe.</p><button class="btn quiet" data-act="export">Download a copy</button></section>';
    }
    h += '<section class="card"><h3>About</h3><p>26.2 Rounds is Mark Brown\'s training app for the Manchester Marathon on ' + esc(longDate(P.race)) + ' 2027, raising money for Pancreatic Cancer UK. It records what happened. It is not medical advice.</p><p class="meta">Version ' + VERSION + '</p></section>';
    return h;
  }
  var people = { at: 0, req: [], ok: [], err: '' };
  function accessCard() {
    var h = '<section class="card" id="access"><h3>' + COACH + '</h3><p class="meta">Shelley opens the app on her own phone, goes to Settings and signs in with her email. Her request then shows here for you to approve. She can see everything, log sessions for you and share your weekly summary. Only you can change your levels.</p>';
    if (people.err) { h += msg(people.err, 'warn'); }
    if (people.req.length) {
      h += '<h4>Waiting for you</h4><ul class="plain">' + people.req.map(function (r) { return '<li class="person"><span>' + esc(r.email || 'Unknown') + '</span><button class="btn slim" data-act="approve" data-uid="' + esc(r._id) + '">Approve as ' + COACH + '</button><button class="btn quiet slim" data-act="decline" data-uid="' + esc(r._id) + '">Decline</button></li>'; }).join('') + '</ul>';
    }
    h += '<h4>Your coach</h4>' + (people.ok.length ? '<ul class="plain">' + people.ok.map(function (r) { return '<li class="person"><span>' + esc(r.email || 'Unknown') + '</span><button class="btn quiet slim" data-act="revoke" data-uid="' + esc(r._id) + '">Remove</button></li>'; }).join('') + '</ul>' : '<p class="meta">Nobody yet.</p>');
    h += '<button class="btn quiet slim" data-act="people">Refresh</button>';
    h += '<details class="uid"><summary>Your user ID, for the Firebase rules</summary><p class="meta">Not a password. It goes in the Firebase rules, in the line marked YOUR USER ID GOES HERE.</p><p><code>' + esc(auth.uid) + '</code></p></details></section>';
    return h;
  }
  function loadPeople() {
    if (role() !== 'owner') { return; }
    getToken().then(function (tok) {
      return Promise.all([fsList('requests', tok), fsList('access', tok)]).then(function (r) { people = { at: Date.now(), req: r[0], ok: r[1], err: '' }; });
    }).catch(function (e) { people.err = e && e.status === 403 ? 'The Firebase rules need updating before Shelley can be approved.' : 'Could not check just now.'; })
      .then(function () { if (route().name === 'settings') { render(true); } });
  }
  function signInForm() {
    if (ui.codeWait) {
      return '<form novalidate data-form="finish"><div class="field"><label for="em2">Your email address, to finish signing in</label><input id="em2" name="email" type="email" autocomplete="email" required></div>' +
        (ui.signErr ? msg(ui.signErr, 'warn') : '') + '<button class="btn primary" type="submit">Finish signing in</button></form>';
    }
    if (ui.signSent && onHome()) { return msg('We\'ve emailed a link to ' + ui.signEmail + '.', 'ok') +
      '<ol class="steps"><li>Open the email and tap the link. It opens in your browser.</li><li>There, tap <strong>Copy sign-in link</strong>.</li><li>Come back here and tap the button below. If your phone asks, tap <strong>Paste</strong>.</li></ol>' +
      '<form novalidate data-form="paste"><button class="btn primary" type="button" data-act="paste-in">Paste and sign in</button>' + (ui.signErr ? msg(ui.signErr, 'warn') : '') +
      '<div class="field"><label for="lnk">Or paste the link here yourself</label><input id="lnk" name="link" type="text" autocomplete="off" autocapitalize="off" spellcheck="false"></div>' +
      '<div class="row"><button class="btn quiet" type="submit">Sign in with this link</button><button class="btn quiet" type="button" data-act="sign-again">Send a new link</button></div></form>'; }
    if (ui.signSent) { return msg('Check your email for the sign-in link.', 'ok') +
      '<p><strong>In a browser:</strong> open the link on this device.</p><p><strong>In the app on your home screen:</strong> don\'t open the link. Press and hold it in the email, choose Copy Link, then paste it here.</p>' +
      '<form novalidate data-form="paste"><div class="field"><label for="lnk">Sign-in link</label><input id="lnk" name="link" type="text" autocomplete="off" autocapitalize="off" spellcheck="false"></div>' +
      (ui.signErr ? msg(ui.signErr, 'warn') : '') + '<div class="row"><button class="btn primary" type="submit">Sign in with this link</button><button class="btn quiet" type="button" data-act="sign-again">Use a different email</button></div></form>'; }
    return '<form novalidate data-form="signin"><div class="field"><label for="em">Email address</label><input id="em" name="email" type="email" autocomplete="email" required value="' + esc(ui.signEmail) + '"></div>' +
      (ui.signErr ? msg(ui.signErr, 'warn') : '') + '<button class="btn primary" type="submit">Email me a sign-in link</button></form>';
  }

  /* ---------------- Drawing the screen ---------------- */
  var lastRoute = '';
  function render(keepFocus) {
    var r = route(), key = r.name + (r.iso || ''), h;
    if (r.name === 'plan') { h = viewPlan(); } else if (r.name === 'progress') { h = viewProgress(); } else if (r.name === 'settings') { h = viewSettings(); } else { h = viewDay(r.iso); }
    var focusKey = keepFocus || key === lastRoute ? focusId() : null, sy = window.scrollY;
    var keepOpen = [].map.call(main.querySelectorAll('details[data-keep][open]'), function (x) { return x.dataset.keep; });
    typing = false; main.innerHTML = h; applyDrafts();
    if (key === lastRoute) { keepOpen.forEach(function (k) { var x = main.querySelector('details[data-keep="' + k + '"]'); if (x) { x.open = true; } }); }
    document.querySelectorAll('.tabs a').forEach(function (a) {
      var on = a.getAttribute('data-tab') === (r.name === 'today' ? 'today' : r.name);
      if (on) { a.setAttribute('aria-current', 'page'); } else { a.removeAttribute('aria-current'); }
    });
    document.getElementById('count').textContent = countText();
    if (key !== lastRoute) {
      lastRoute = key;
      window.scrollTo(0, 0);
      var hd = document.getElementById('page-h');
      if (hd && document.body.getAttribute('data-ready') === '1') { hd.focus({ preventScroll: true }); }
    } else {
      window.scrollTo(0, sy);
      if (focusKey) { var el = main.querySelector(focusKey); if (el) { el.focus({ preventScroll: true }); } }
    }
    document.body.setAttribute('data-ready', '1');
  }
  /* Keep the keyboard where it was after the screen is redrawn */
  function focusId() {
    var a = document.activeElement;
    if (!a || !main.contains(a)) { return null; }
    if (a.id) { return '#' + a.id; }
    var act = a.getAttribute('data-act');
    if (act) {
      var sel = '[data-act="' + act + '"]';
      ['data-iso', 'data-sid', 'data-track', 'data-dir', 'data-feel', 'data-uid'].forEach(function (k) { var v = a.getAttribute(k); if (v != null) { sel += '[' + k + '="' + v + '"]'; } });
      return sel;
    }
    return null;
  }
  function countText() {
    var n = diff(today(), P.race);
    return n > 1 ? n + ' days to go' : n === 1 ? 'Race day tomorrow' : n === 0 ? 'Race day' : '';
  }

  /* ---------------- Actions ---------------- */
  /* The session as planned now, or at the level it was done at once it is logged */
  function planned(iso, sid) {
    var lv = levels(), e = entry(iso, sid), tr = trackOf(sid);
    if (e && e.lv && tr) { lv[tr] = e.lv; }
    return P.session(sid, lv, weekNo(iso));
  }
  var A = {
    done: function (b) {
      var iso = b.dataset.iso, sid = b.dataset.sid, s = planned(iso, sid), e = { iso: iso, sid: sid, st: 'done', min: s.minutes, lv: trackOf(sid) ? s.level : null };
      if (sid === 'bag') { e.rounds = []; for (var i = 0; i < s.rounds; i++) { e.rounds.push(null); } }
      if (s.rounds && sid !== 'bag' && trackOf(sid)) {
        e.roundsDone = s.rounds; e.ex = {};
        s.parts.filter(function (p) { return p.main; })[0].items.forEach(function (it) { var x = { v: it.target }, kg = it.kg ? lastKg(it.id) : null; if (kg != null) { x.kg = kg; } e.ex[it.id] = x; });
      }
      putEntry(e); delete ui.pick[iso];
      say('Logged. Well done.');
      render(true);
      var f = main.querySelector('[data-act="feel"][data-feel="right"]'); if (f) { f.focus(); }
    },
    skip: function (b) { putEntry({ iso: b.dataset.iso, sid: b.dataset.sid, st: 'skipped' }); say('Marked as not done today.'); render(true); },
    undo: function (b) { removeEntry(b.dataset.iso, b.dataset.sid); say('Undone.'); render(true); },
    'ask-delete': function (b) { ui.confirmDel = b.dataset.iso + '|' + b.dataset.sid; render(true); var x = main.querySelector('[data-act="delete"]'); if (x) { x.focus(); } },
    keep: function () { ui.confirmDel = ''; render(true); },
    delete: function (b) { ui.confirmDel = ''; removeEntry(b.dataset.iso, b.dataset.sid); say('Log removed.'); render(true); },
    adjust: function (b) { var k = b.dataset.iso + '|' + b.dataset.sid; ui.adjust[k] = true; render(true); var f = main.querySelector('form[data-form="adjust"] input'); if (f) { f.focus(); } },
    'adjust-close': function (b) { dropDraft(b.form); delete ui.adjust[b.dataset.iso + '|' + b.dataset.sid]; render(true); },
    feel: function (b) { var e = entry(b.dataset.iso, b.dataset.sid); if (!e) { return; } e.feel = b.dataset.feel; putEntry(e); say('Saved: ' + feelWord(e.feel) + '.'); render(true); },
    level: function (b) {
      var track = b.dataset.track, dir = +b.dataset.dir;
      if (dir > 0 && upBlocked(track)) { say(upBlocked(track)); return; }
      if (setLevel(track, level(track) + dir)) { note = { t: P.tracks[track].name + ' is now level ' + level(track) + ': ' + levelText(track, level(track)) + '.', k: 'ok' }; say(note.t); }
      render(true);
    },
    'ease-all': function () {
      var any = false;
      Object.keys(P.tracks).forEach(function (k) { if (level(k) > 1) { setLevel(k, level(k) - 1); any = true; } });
      note = { t: any ? 'Everything is one level easier. Take it steady.' : 'Everything is already at level 1.', k: 'ok' }; say(note.t); render(true);
    },
    pick: function (b, ev) { ev.preventDefault(); ui.pick[b.dataset.iso] = b.dataset.sid; render(true); var hd = main.querySelector('.session h3'); if (hd) { hd.setAttribute('tabindex', '-1'); hd.focus(); } },
    unpick: function (b, ev) { ev.preventDefault(); delete ui.pick[b.dataset.iso]; render(true); },
    sync: function () { healthNow = true; syncState = 'busy'; paintSync(); syncNow(); },
    signout: function () { signOut(); note = { t: 'Signed out. Everything stays on this device.', k: 'ok' }; render(true); },
    recheck: function () { checkRole().then(function () { if (inSync()) { syncNow(); loadPeople(); } render(true); }, function () { note = { t: 'Could not check just now. Try again in a minute.', k: 'warn' }; render(true); }); },
    'paste-in': function (b) {
      var f = b.form, box = f.elements.link;
      if (!navigator.clipboard || !navigator.clipboard.readText) { box.focus(); return; }
      navigator.clipboard.readText().then(function (t) { box.value = t; FORMS.paste(f); }, function () { ui.signErr = 'The phone did not allow that. Press and hold in the box below, choose Paste, then tap Sign in with this link.'; render(true); });
    },
    'hand-copy': function () {
      var box = document.getElementById('hand-t'), good = function () { note = { t: 'Copied. Now open 26.2 Rounds from your home screen, tap the gear, then Paste and sign in.', k: 'ok' }; say(note.t); render(true); };
      var hard = function () { box.focus(); box.select(); var done = false; try { done = document.execCommand('copy'); } catch (e) { done = false; } if (done) { good(); } else { say('Press and hold the link to copy it.'); } };
      if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(box.value).then(good, hard); } else { hard(); }
    },
    'hand-here': function () { ui.codeWait = ui.hand; ui.hand = ''; render(true); },
    'sign-again': function () { lsSet(SIGNKEY, null); ui.signSent = false; ui.signErr = ''; render(true); },
    people: function () { loadPeople(); },
    approve: function (b) { accessChange(b.dataset.uid, 'approve'); },
    decline: function (b) { accessChange(b.dataset.uid, 'decline'); },
    revoke: function (b) { accessChange(b.dataset.uid, 'revoke'); },
    'run-start': function (b) {
      var sid = b.dataset.sid, x = runSpec(sid, planned(b.dataset.iso, sid));
      if (!x) { return; }
      openSound();
      run = { iso: b.dataset.iso, sid: sid, n: x.n, len: x.mins * 60000, rest: 60000, i: 0, done: 0, ph: 'ready', end: Date.now() + 10000, left: null, c: [] };
      beepAt = null; runGo(); runPaint('Get ready. Round 1 starts in 10 seconds.');
      var c = main.querySelector('.run'); if (c) { c.scrollIntoView({ block: 'start' }); window.scrollBy(0, -80); }
    },
    'run-next': function () { if (!run || run.ph !== 'wait') { return; } openSound(); run.i++; runPhase('ready', Date.now() + 5000); runPaint('Get ready for round ' + (run.i + 1) + '.'); },
    'run-pause': function () {
      if (!run) { return; }
      openSound();
      if (run.left != null) { run.end = Date.now() + run.left; run.left = null; runPaint('Carrying on.'); } else { run.left = Math.max(0, run.end - Date.now()); runPaint('Paused.'); }
    },
    'run-more': function () { if (run && run.ph === 'rest') { run.end += 30000; beepAt = null; runPaint('30 seconds added.'); } },
    'run-undo': function () { if (run && run.c[run.i]) { run.c[run.i]--; keepRun(); var n = document.getElementById('run-n'); if (n) { n.textContent = run.c[run.i]; } } },
    'run-stop': function () { if (run) { runEnd(); } },
    /* A tap has already been counted on the way down. This is for keyboards and switches. */
    punch: function () { if (Date.now() - tapAt > 700) { punch(); } },
    connect: function () { say('Trying again.'); loadConfig(); },
    'sum-save': function (b) { makeSummary(b.form, false); },
    export: function () {
      var blob = new Blob([JSON.stringify({ app: '26.2 Rounds', version: VERSION, saved: new Date().toISOString(), data: D }, null, 1)], { type: 'application/json' });
      saveFile(blob, '26-2-rounds-' + today() + '.json');
      say('Your copy is downloading.');
    }
  };
  function removeEntry(iso, sid) { var e = D.log[iso + '|' + sid]; if (e) { D.log[iso + '|' + sid] = { iso: iso, sid: sid, del: true, t: stamp() }; changed(); } }
  function accessChange(uid, what) {
    var r = people.req.concat(people.ok).filter(function (x) { return x._id === uid; })[0];
    getToken().then(function (tok) {
      if (what === 'approve') { return fsSet('access/' + uid, { email: r ? r.email || '' : '', at: Date.now() }, tok).then(function () { return fsDel('requests/' + uid, tok); }); }
      if (what === 'decline') { return fsDel('requests/' + uid, tok); }
      return fsDel('access/' + uid, tok);
    }).then(function () {
      note = { t: what === 'approve' ? COACH + ' is approved. She can now see and log your training.' : what === 'revoke' ? 'Removed. That person can no longer see your training.' : 'Declined.', k: 'ok' };
      loadPeople();
    }, function () { note = { t: 'That did not work. Try again in a minute.', k: 'warn' }; render(true); });
  }
  var FORMS = {
    summary: function (f) { makeSummary(f, true); },
    adjust: function (f) {
      var iso = f.dataset.iso, sid = f.dataset.sid, s = planned(iso, sid), old = entry(iso, sid), e = old ? JSON.parse(JSON.stringify(old)) : { iso: iso, sid: sid, lv: trackOf(sid) ? s.level : null };
      e.st = 'done';
      var fd = new FormData(f), m = num(fd.get('min'), 1, 300);
      if (m == null) { return bad(f.querySelector('[name="min"]'), 'Enter the minutes, between 1 and 300.'); }
      e.min = m;
      var rd = null;
      if (s.rounds && trackOf(sid)) {
        rd = num(fd.get('rounds'), 0, 10);
        if (rd == null || rd !== Math.floor(rd)) { return bad(f.querySelector('[name="rounds"]'), 'Enter the rounds done, 0 to 10.'); }
      }
      if (sid === 'bag') {
        e.rounds = [];
        for (var i = 0; i < rd; i++) {
          var v = fd.has('r-' + i) ? String(fd.get('r-' + i)).trim() : '', n = v === '' ? null : num(v, 0, 2000);
          if (v !== '' && n == null) { return bad(f.querySelector('[name="r-' + i + '"]'), 'Enter the punches as a number, or leave it empty.'); }
          e.rounds.push(n);
        }
      } else if (rd != null) {
        e.roundsDone = rd; e.ex = {};
        var main0 = s.parts.filter(function (p) { return p.main; })[0], err = null;
        main0.items.forEach(function (it) {
          if (err) { return; }
          var v = num(fd.get('v-' + it.id), 0, 600);
          if (v == null) { err = ['v-' + it.id, 'Enter a number for ' + it.name + '.']; return; }
          var x = { v: v };
          if (it.kg) { var kgv = String(fd.get('kg-' + it.id) || '').trim(); if (kgv !== '') { var kg = num(kgv, 0, 200); if (kg == null) { err = ['kg-' + it.id, 'Enter the weight in kg, or leave it empty.']; return; } x.kg = kg; } }
          e.ex[it.id] = x;
        });
        if (err) { return bad(f.querySelector('[name="' + err[0] + '"]'), err[1]); }
      }
      dropDraft(f); putEntry(e); delete ui.adjust[iso + '|' + sid]; delete ui.pick[iso];
      say('Saved.'); render(true);
      var fb = main.querySelector('[data-act="feel"]'); if (fb && !old) { fb.focus(); }
    },
    test: function (f) {
      /* Only the boxes touched on this phone are changed, so two phones can fill in the test between them */
      var iso = f.dataset.iso, fd = new FormData(f), had = entry(iso, 'test'), x = Object.assign({}, had && had.test), err = null, mine = drafts[draftKey(f)] || {};
      P.test.fields.forEach(function (fl) {
        if (err || !own(mine, fl.id)) { return; }
        var v = fd.get(fl.id);
        if (fl.choices) { if (v) { x[fl.id] = String(v); } return; }
        v = String(v == null ? '' : v).trim();
        if (v === '') { delete x[fl.id]; return; }
        var n = num(v, fl.id === 'reach' ? -100 : 0, fl.unit === 'out of 10' ? 10 : 5000);
        if (n == null) { err = [fl.id, fl.unit === 'out of 10' ? 'Enter a number from 0 to 10, or leave it empty.' : 'Enter a number, or leave it empty.']; return; }
        x[fl.id] = n;
      });
      if (err) { return bad(f.querySelector('[name="' + err[0] + '"]'), err[1]); }
      var e = entry(iso, 'test') || { iso: iso, sid: 'test', min: P.test.minutes };
      e.st = 'done'; e.test = x; dropDraft(f);
      putEntry(e); note = { t: 'Test results saved. They\'re on the Progress screen too.', k: 'ok' }; say(note.t); render(true);
      window.scrollTo(0, 0);
    },
    signin: function (f) {
      var email = String(new FormData(f).get('email') || '').trim();
      ui.signEmail = email; ui.signErr = '';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { ui.signErr = 'That email address does not look right.'; render(true); return; }
      sendLink(email).then(function () { ui.signSent = true; render(true); }, function (e) { ui.signErr = signErr(e); render(true); });
    },
    paste: function (f) {
      var code = codeFrom(new FormData(f).get('link')), pend = lsGet(SIGNKEY);
      if (!code) { ui.signErr = 'That does not look like the sign-in link. Copy the whole link from the email.'; render(true); return; }
      finishLink(pend && pend.email || ui.signEmail, code).then(afterSignIn, function (e) { ui.signErr = signErr(e); render(true); });
    },
    finish: function (f) {
      var email = String(new FormData(f).get('email') || '').trim();
      finishLink(email, ui.codeWait).then(afterSignIn, function (e) { ui.signErr = signErr(e); render(true); });
    }
  };
  function bad(input, text) {
    var old = main.querySelector('.field-err'); if (old) { old.remove(); }
    if (!input) { say(text); return; }
    var p = document.createElement('p'); p.className = 'field-err'; p.id = 'err-' + input.name; p.textContent = text;
    input.setAttribute('aria-invalid', 'true'); input.setAttribute('aria-describedby', p.id);
    input.insertAdjacentElement('afterend', p); input.focus(); say(text);
  }
  /* In the browser, holding a link that was asked for in the home screen app */
  function handHtml() {
    if (!ui.hand) { return ''; }
    return '<section class="card" id="hand"><h3>Nearly there</h3><p>To sign in to the 26.2 Rounds app on your home screen:</p><ol class="steps"><li><button class="btn primary" data-act="hand-copy">Copy sign-in link</button></li><li>Open <strong>26.2 Rounds</strong> from your home screen.</li><li>Tap the gear, then <strong>Paste and sign in</strong>.</li></ol>' +
      '<div class="field"><label for="hand-t">The link, if the button does not work</label><input id="hand-t" type="text" readonly value="' + esc(location.origin + location.pathname + '?oobCode=' + ui.hand) + '"></div>' +
      '<p class="meta">Each link works once, so don\'t use it here if you want it in the app.</p>' + (signedIn() ? '' : '<button class="btn quiet" data-act="hand-here">Sign in to this browser instead</button>') + '</section>';
  }
  function afterSignIn(r) {
    if (navigator.storage && navigator.storage.persist) { navigator.storage.persist().catch(function () { /* the phone decides */ }); }
    ui.hand = ''; ui.codeWait = ''; ui.signSent = false; ui.signErr = '';
    note = { t: r === 'owner' ? 'Signed in. Your training will now sync.' : r === 'coach' ? 'Signed in as ' + COACH + '. You can now see and log Mark\'s training.' : 'Signed in. Mark needs to approve you before you can see his training.', k: 'ok' };
    if (r === 'owner' || r === 'coach') { syncNow(); loadPeople(); }
    location.hash = '#/settings'; render(true);
  }

  document.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-act]');
    if (!b || !main.contains(b) && !b.closest('header')) { return; }
    var f = A[b.dataset.act];
    if (f && b.tagName !== 'SELECT') { f(b, ev); }
  });
  document.addEventListener('change', function (ev) {
    var s = ev.target;
    if (s.matches('textarea[data-note]')) { saveNote(s); typing = false; return; }
    if (s.matches('#sum-m')) { typing = false; return; }
    if (s.matches('select[data-act="expick"]')) { ui.exPick = s.value; render(true); return; }
    if (s.matches('select[data-act="sumweek"]')) { ui.sumWeek = +s.value; render(true); return; }
    if (s.matches('select[data-act="breath"]')) {
      var e = entry(s.dataset.iso, s.dataset.sid); if (!e) { return; }
      e.br = s.value === '' ? null : +s.value; putEntry(e); say('Breathlessness saved.');
    }
  });
  document.addEventListener('submit', function (ev) {
    var f = ev.target, k = f.getAttribute('data-form');
    if (k && FORMS[k]) { ev.preventDefault(); FORMS[k](f); }
  });
  window.addEventListener('hashchange', function () { render(); if (route().name === 'settings') { loadPeople(); } });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') { syncNow(); if (route().name === 'today') { softRender(); } }
    else { var ta = main.querySelector('textarea[data-note]'); if (ta && typing) { saveNote(ta); } }
  });
  window.addEventListener('online', function () { syncNow(); });
  /* Two phones side by side in a session: each picks up what the other logged within half a minute */
  setInterval(function () { if (document.visibilityState === 'visible') { syncNow(); } }, 30000);
  var rw = window.innerWidth;
  window.addEventListener('resize', function () { if (Math.abs(window.innerWidth - rw) > 20 && route().name === 'progress') { rw = window.innerWidth; render(true); } });

  /* ---------------- Start ---------------- */
  function startFirebase() {
    var code = codeFrom(location.search) || codeFrom(location.hash);
    if (code) {
      var forApp = /[?&]from=app\b/.test(location.search) && !onHome();
      history.replaceState(null, '', location.pathname + '#/settings');
      var pend = askedFor();
      if (onHome() && !pend) { ui.codeWait = code; render(true); return; }
      if (forApp || !pend) { ui.hand = code; render(true); startSync(); return; }
      finishLink(pend.email, code).then(afterSignIn, function (e) { ui.signErr = signErr(e); ui.codeWait = code; render(true); });
      return;
    }
    if (ui.signSent && onHome() && !location.hash) { location.hash = '#/settings'; }
    if (auth) { startSync(); } else { fromSpare().then(startSync); }
  }
  function startSync() {
    if (signedIn()) {
      var go = inSync() ? Promise.resolve(role()) : checkRole();
      go.then(function (r) { if (r === 'owner' || r === 'coach') { syncNow(); } softRender(); }, softRender);
    }
    softRender();
  }
  /* The Firebase settings come from js/config.js. On a weak signal that small file can fail to arrive, so the app keeps
     asking until it does, and remembers the last good copy so it is needed only once on each device. */
  var CFGKEY = KEY + '.cfg', cfgTries = 0, cfgWait = null, cfgDone = false, cfgBusy = false;
  function useConfig(c) {
    var n = readConfig(c), first = !CFG;
    if (!n) { return false; }
    CFG = n;
    if (first) { startFirebase(); }
    return true;
  }
  function loadConfig() {
    if (cfgDone || cfgBusy) { return; }
    clearTimeout(cfgWait); cfgBusy = true; cfgTries++;
    var s = document.createElement('script'), over = false, slow;
    var fail = function () {
      if (over) { return; }
      over = true; clearTimeout(slow); cfgBusy = false;
      cfgWait = setTimeout(loadConfig, cfgTries < 4 ? 4000 : 30000);
      if (!CFG && route().name !== 'today') { softRender(); }
    };
    s.src = 'js/config.js?v=' + VERSION + (cfgTries > 1 ? '&try=' + cfgTries : '');
    s.onerror = fail;
    s.onload = function () {
      if (cfgDone) { return; }
      if (useConfig(window.ROUNDS_CONFIG)) { over = true; clearTimeout(slow); clearTimeout(cfgWait); cfgBusy = false; cfgDone = true; lsSet(CFGKEY, window.ROUNDS_CONFIG); } else { fail(); }
    };
    slow = setTimeout(fail, 15000);
    document.head.appendChild(s);
  }
  render();
  useConfig(lsGet(CFGKEY));
  loadConfig();
  window.addEventListener('online', loadConfig);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') { loadConfig(); if (run) { stayAwake(); runTick(); } } });
  if ('serviceWorker' in navigator && location.protocol === 'https:') { navigator.serviceWorker.register('sw.js').catch(function () { /* the app works without it */ }); }
  setInterval(function () { document.getElementById('count').textContent = countText(); }, 600000);
  window.ROUNDS_APP = { version: VERSION, merge: merge, clean: clean, dayPlan: dayPlan };
})();
