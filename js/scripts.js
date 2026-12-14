/* 26.2 Rounds. All logic, one IIFE, vanilla JS.
   Stage 1: plan engine, Today screen (bifocal diary, History, four regions),
   session logging with tools, Start Line test, Settings. localStorage only.
   Stage 2: chemo, cancelled and away dates, repeat-a-week, retests,
   progression nudges, the round timer and the safety card. */
(function () {
  'use strict';

  var VERSION = '0.3.2';
  var P = window.PLAN;
  var KEY = 'rounds262';
  var SCHEMA = 3;

  /* ================= Helpers ================= */
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ESC[c]; }); }
  function reduced() { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function num(n) { return String(+(+n).toFixed(2)); }
  function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }

  var DAY = 86400000;
  var WD = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  var WD3 = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  var MO = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var MO3 = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function isIso(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) { return false; }
    var d = toDate(s);
    /* Round trip, so 30 February is refused rather than rolled into March */
    return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }
  function toDate(iso) { return new Date(iso + 'T00:00:00Z'); }
  function toIso(d) { return d.toISOString().slice(0, 10); }
  function addDays(iso, n) { return toIso(new Date(toDate(iso).getTime() + n * DAY)); }
  function diffDays(a, b) { return Math.round((toDate(a) - toDate(b)) / DAY); }
  function dow(iso) { return (toDate(iso).getUTCDay() + 6) % 7; }
  function realToday() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function today() { return state.ui.pretend || realToday(); }
  function fmtDay(iso) { var d = toDate(iso); return WD3[dow(iso)] + ' ' + d.getUTCDate() + ' ' + MO3[d.getUTCMonth()]; }
  function fmtLong(iso) { var d = toDate(iso); return WD[dow(iso)] + ' ' + d.getUTCDate() + ' ' + MO[d.getUTCMonth()]; }
  function fmtFull(iso) { return fmtLong(iso) + ' ' + toDate(iso).getUTCFullYear(); }
  function clock(secs) { secs = Math.max(0, Math.round(secs)); var m = Math.floor(secs / 60); return m + ':' + pad(secs % 60); }
  function dur(secs) { return secs >= 60 && secs % 60 === 0 ? (secs / 60) + ' min' : secs + ' s'; }
  function timeNow() { var d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }

  /* ================= Store ================= */
  /* A phone number as typed: digits, spaces, plus, brackets and dashes only */
  function cleanTel(s) { s = typeof s === 'string' ? s.trim() : ''; return /^\+?[0-9() -]{3,24}$/.test(s) && s.replace(/\D/g, '').length >= 3 ? s : ''; }
  /* "+44 (0)161 ..." is a common way to write a UK number. The (0) is not dialled after a country code. */
  function telHref(s) { return 'tel:' + s.replace(/^\+(\d{1,3})\s*\(0\)/, '+$1').replace(/[^0-9+]/g, '').replace(/^\+440/, '+44'); }
  function own(o, k) { return typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k); }
  function stopWord(id) { var r = P.stopReasons.filter(function (x) { return x.id === id; })[0]; return r ? r.label : ''; }
  function cancelWord(id) { var r = P.cancelReasons.filter(function (x) { return x.id === id; })[0]; return r ? r.label : ''; }
  /* Calendar weeks that move when a week is repeated: every week not pinned to its dates */
  function movable(c) { return c === Math.floor(c) && c >= 0 && c < P.weeks.length && !P.weeks[c].pin; }
  function fresh() {
    return {
      v: SCHEMA,
      /* helpline: the chemo helpline number. It stays on this device and is never sent anywhere. */
      settings: { dumbbells: [], hasChair: false, easyAfterChemo: false, helpline: '', sound: true },
      plan: {
        chemo: P.chemo.slice(),
        away: P.away.map(function (a) { return { from: a.from, to: a.to }; }),
        /* repeats: plan weeks that each run one extra time (a week listed twice runs three times).
           repeatNo: offers turned down, by calendar week. */
        cancelled: {}, repeats: [], repeatNo: {}, ack: {}
      },
      sessions: {}, tests: {}, diary: [],
      safety: [],  /* sessions stopped from the safety card. Always private. */
      ui: { region: 'session', view: 'diary', histN: 14, focus: null, focusOn: null, pretend: null, draft: { feeling: null, energy: null, text: '' } }
    };
  }
  function migrate(s) {
    var f = fresh();
    if (!s || typeof s !== 'object' || Array.isArray(s)) { return f; }
    /* Version steps go here as the schema grows: if (s.v < 2) { ... } */
    function obj(x) { return x && typeof x === 'object' && !Array.isArray(x); }
    function numOr(x, d) { x = typeof x === 'number' ? x : parseFloat(x); return isFinite(x) ? x : d; }
    ['settings', 'plan', 'ui'].forEach(function (k) {
      s[k] = obj(s[k]) ? s[k] : {};
      Object.keys(f[k]).forEach(function (j) {
        var want = f[k][j], got = s[k][j];
        if (got === undefined || Array.isArray(want) !== Array.isArray(got) || (want !== null && (got === null || typeof want !== typeof got))) { s[k][j] = want; }
      });
    });
    /* Saved data is checked on the way in, so a damaged or hand-edited copy cannot break a screen */
    s.settings.dumbbells = s.settings.dumbbells.map(function (w) { return numOr(w, 0); }).filter(function (w, i, a) { return w > 0 && w <= 60 && a.indexOf(w) === i; }).sort(function (x, y) { return x - y; });
    s.settings.helpline = cleanTel(s.settings.helpline);
    s.plan.chemo = s.plan.chemo.filter(function (d, i, a) { return isIso(d) && d !== P.race && a.indexOf(d) === i; }).sort();
    s.plan.away = s.plan.away.filter(function (r) { return obj(r) && isIso(r.from) && isIso(r.to) && r.from <= r.to; }).map(function (r) { return { from: r.from, to: r.to }; });
    /* Before version 3 a repeat was stored as a calendar week. Those cannot be carried over safely. */
    if (!(s.v >= 3)) { s.plan.repeats = []; }
    s.plan.repeats = s.plan.repeats.filter(function (n) { return typeof n === 'number' && movable(n); }).slice(0, 12).sort(function (x, y) { return x - y; });
    var canc = s.plan.cancelled, why;
    s.plan.cancelled = {};
    Object.keys(canc).forEach(function (k) {
      if (!isIso(k) || !canc[k]) { return; }
      why = obj(canc[k]) ? canc[k].reason : '';
      s.plan.cancelled[k] = { reason: P.cancelReasons.some(function (r) { return r.id === why; }) ? why : '' };
    });
    var ack = s.plan.ack;
    s.plan.ack = {};
    Object.keys(ack).forEach(function (k) { if (isIso(k) && ack[k] === true) { s.plan.ack[k] = true; } });
    var no = s.plan.repeatNo;
    s.plan.repeatNo = {};
    Object.keys(no).forEach(function (k) { if (/^\d{1,2}$/.test(k) && no[k] === true) { s.plan.repeatNo[k] = true; } });
    s.safety = (Array.isArray(s.safety) ? s.safety : []).filter(function (e) { return obj(e) && isIso(e.date); }).slice(-60).map(function (e, i) {
      return { id: /^s\d+$/.test(e.id) ? e.id : 's' + i + '0' + Date.now(), date: e.date, time: /^\d\d:\d\d$/.test(e.time) ? e.time : '00:00', iso: isIso(e.iso) ? e.iso : null, what: typeof e.what === 'string' ? e.what.slice(0, 80) : '', why: stopWord(e.why) ? e.why : '', note: typeof e.note === 'string' ? e.note.slice(0, 600) : '' };
    });
    s.ui.pretend = isIso(s.ui.pretend) ? s.ui.pretend : null;
    s.ui.focus = isIso(s.ui.focus) ? s.ui.focus : null;
    s.ui.region = ['session', 'feel', 'progress', 'supporters'].indexOf(s.ui.region) >= 0 ? s.ui.region : 'session';
    s.ui.view = s.ui.view === 'history' ? 'history' : 'diary';
    s.ui.histN = [7, 14, 21].indexOf(s.ui.histN) >= 0 ? s.ui.histN : 14;
    var dr = obj(s.ui.draft) ? s.ui.draft : {};
    s.ui.draft = { feeling: dr.feeling >= 1 && dr.feeling <= 5 ? Math.round(dr.feeling) : null, energy: dr.energy >= 1 && dr.energy <= 5 ? Math.round(dr.energy) : null, text: typeof dr.text === 'string' ? dr.text : '' };
    s.diary = (Array.isArray(s.diary) ? s.diary : []).filter(function (e) { return obj(e) && isIso(e.date) && e.feeling >= 1 && e.feeling <= 5; }).map(function (e, i) {
      return { id: /^d\d+$/.test(e.id) ? e.id : 'd' + i + '0' + Date.now(), date: e.date, time: /^\d\d:\d\d$/.test(e.time) ? e.time : '00:00', feeling: Math.round(e.feeling), energy: e.energy >= 1 && e.energy <= 5 ? Math.round(e.energy) : null, text: typeof e.text === 'string' ? e.text : '', shared: e.shared === true };
    });
    var sess = obj(s.sessions) ? s.sessions : {};
    s.sessions = {};
    Object.keys(sess).forEach(function (k) {
      var L = sess[k];
      if (!isIso(k) || !obj(L) || !own(P.sessions, L.kind)) { return; }
      var ex = obj(L.ex) ? L.ex : {};
      L.ex = {};
      Object.keys(ex).forEach(function (id) {
        if (!own(P.exercises, id) || !obj(ex[id]) || !Array.isArray(ex[id].sets)) { return; }
        L.ex[id] = {
          effort: ex[id].effort == null ? null : clamp(Math.round(numOr(ex[id].effort, 1)), 1, 10),
          sets: ex[id].sets.filter(obj).map(function (t) {
            var o = { done: t.done === true };
            if (t.s != null) { o.s = Math.max(0, Math.round(numOr(t.s, 0))); }
            if (t.r != null) { o.r = Math.max(0, Math.round(numOr(t.r, 0))); }
            if (t.kg !== undefined) { o.kg = t.kg == null ? null : numOr(t.kg, null); }
            return o;
          })
        };
      });
      L.phase = own(P.phases, L.phase) ? L.phase : null;
      L.week = typeof L.week === 'number' ? L.week : null;
      L.mins = L.mins == null ? null : numOr(L.mins, null);
      L.longNote = typeof L.longNote === 'string' ? L.longNote : '';
      L.status = ['progress', 'done', 'stopped'].indexOf(L.status) >= 0 ? L.status : 'progress';
      L.easy = L.easy === true;
      if (L.stop !== undefined) { L.stop = obj(L.stop) ? { why: stopWord(L.stop.why) ? L.stop.why : '', note: typeof L.stop.note === 'string' ? L.stop.note.slice(0, 600) : '' } : { why: '', note: '' }; }
      L.warm = Array.isArray(L.warm) ? L.warm.map(function (w) { return w === true; }) : [];
      L.timers = obj(L.timers) ? L.timers : {};
      L.effort = L.effort == null ? null : clamp(Math.round(numOr(L.effort, 1)), 1, 10);
      L.breath = L.breath == null ? null : clamp(Math.round(numOr(L.breath, 0)), 0, 10);
      L.note = typeof L.note === 'string' ? L.note : '';
      if (L.push !== undefined || L.kind === 'long' || L.kind === 'easy' || L.kind === 'race') {
        var pu = obj(L.push) ? L.push : {};
        L.push = { secs: pu.secs == null ? null : numOr(pu.secs, null), miles: pu.miles == null ? null : numOr(pu.miles, null), route: typeof pu.route === 'string' ? pu.route : '', steve: pu.steve === true };
      }
      if (L.yoga !== undefined || L.kind === 'yoga') { L.yoga = { secs: obj(L.yoga) && L.yoga.secs != null ? numOr(L.yoga.secs, null) : null }; }
      s.sessions[k] = L;
    });
    var tests = obj(s.tests) ? s.tests : {};
    s.tests = {};
    P.tests.forEach(function (d) {
      var r = tests[d.id];
      if (!obj(r)) { return; }
      var out = { date: isIso(r.date) ? r.date : d.dates[0], style: r.style === 'bench' ? 'bench' : 'full', breath: {}, notes: typeof r.notes === 'string' ? r.notes : '', timers: obj(r.timers) ? r.timers : {}, saved: r.saved === true };
      if (r.savedAt) { out.savedAt = numOr(r.savedAt, Date.now()); }
      if (obj(r.stop)) { out.stop = { why: stopWord(r.stop.why) ? r.stop.why : '', note: typeof r.stop.note === 'string' ? r.stop.note.slice(0, 600) : '', date: isIso(r.stop.date) ? r.stop.date : out.date }; }
      P.testBody.concat(P.testItems).forEach(function (fd) {
        if (r[fd.id] != null && isFinite(numOr(r[fd.id], NaN))) { out[fd.id] = numOr(r[fd.id], 0); }
        if (obj(r.breath) && r.breath[fd.id] != null) { out.breath[fd.id] = clamp(Math.round(numOr(r.breath[fd.id], 0)), 0, 10); }
      });
      s.tests[d.id] = out;
    });
    s.v = SCHEMA;
    return s;
  }
  var storageOk = true;
  function load() {
    var raw = null;
    try { raw = localStorage.getItem(KEY); } catch (e) { storageOk = false; }
    if (!raw) { return fresh(); }
    try { return migrate(JSON.parse(raw)); }
    catch (e) { try { localStorage.setItem(KEY + '.damaged', raw); } catch (e2) { /* nothing more to do */ } return fresh(); }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); storageOk = true; }
    catch (e) { storageOk = false; }
  }
  var state = load();

  /* Things that only matter while the app is open */
  var T = { msg: null, confirm: null, openEx: null, drafts: {}, testDrafts: {}, dayOpen: false, reason: '', offerOpen: false, pastOpen: false, afterPop: null };
  var seen = new Set();     /* list items already shown, so only new ones animate */
  var counted = new Set();  /* numbers already counted up on this screen */

  /* ================= Icons (original SVG, no emoji) ================= */
  var ICONS = {
    dumbbell: '<path d="M8.500 12h7M2.500 10v4M21.500 10v4"/><rect x="5" y="6.500" width="3.500" height="11" rx="1.200"/><rect x="15.500" y="6.500" width="3.500" height="11" rx="1.200"/>',
    glove: '<path d="M8 20v-3a6 6 0 0 1-2-4.5v-4a4.5 4.5 0 0 1 9 0V9a2.5 2.5 0 0 1 3 2.5V13a5 5 0 0 1-2 4v3zM8 16.5h8"/>',
    leaf: '<path d="M5 19c0-8 5-13 14-14 0 9-5 14-14 14zM5 19l8-8"/>',
    wheel: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2"/><path d="M12 3v7M12 14v7M3 12h7M14 12h7"/>',
    route: '<path d="M4 19c4.5 0 3.5-6 8-6s3.5-6 8-6M17 4l3 3-3 3"/>',
    band: '<path d="M4 8c4-3 12-3 16 0v8c-4 3-12 3-16 0zM4 8c4 3 12 3 16 0"/>',
    moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
    drop: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
    travel: '<rect x="3" y="8" width="18" height="12" rx="2"/><path d="M9 8V5h6v3"/>',
    flag: '<path d="M5 21V4M5 4h12l-2.5 4 2.5 4H5"/>',
    clip: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 10h6M9 14h6"/>',
    tick: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    sliders: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.5"/><circle cx="8" cy="17" r="2.5"/>',
    chevL: '<path d="M15 5l-7 7 7 7"/>',
    chevR: '<path d="M9 5l7 7-7 7"/>',
    chevD: '<path d="M5 9l7 7 7-7"/>',
    heart: '<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.500-7 10-7 10z"/>',
    chart: '<path d="M5 20V11M11 20V5M17 20v-7M21 20H3"/>',
    smile: '<circle cx="12" cy="12" r="9"/><path d="M9 9.500v.5M15 9.500v.5M8.500 14.500c2 2 5 2 7 0"/>',
    timer: '<circle cx="12" cy="13" r="8"/><path d="M12 13V9M9.500 2h5"/>',
    del: '<path d="M9 5h11v14H9l-6-7zM12.500 9.500l5 5M17.500 9.500l-5 5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    grid: '<rect x="4" y="4" width="6.500" height="6.500" rx="1.500"/><rect x="13.500" y="4" width="6.500" height="6.500" rx="1.500"/><rect x="4" y="13.500" width="6.500" height="6.500" rx="1.500"/><rect x="13.500" y="13.500" width="6.500" height="6.500" rx="1.500"/>',
    pen: '<path d="M4 20h4L18.500 9.500l-4-4L4 16zM13 7l4 4"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.500v.5"/>',
    dots: '<path d="M6 12h.01M12 12h.01M18 12h.01"/>',
    bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.500 2.500h-15zM10 21a2 2 0 0 0 4 0"/>',
    alert: '<path d="M12 4 2.500 20h19zM12 10v4.500M12 17.300v.200"/>',
    pause: '<path d="M8 5v14M16 5v14"/>',
    play: '<path d="M7 5l12 7-12 7z"/>',
    next: '<path d="M5 5l10 7-10 7zM19 5v14"/>',
    phone: '<path d="M6.500 3h3l1.500 4.500-2 1.500a11 11 0 0 0 6 6l1.500-2 4.500 1.500v3a2 2 0 0 1-2 2A16 16 0 0 1 4.500 5a2 2 0 0 1 2-2z"/>',
    repeat: '<path d="M17 3l3 3-3 3M4 11V9a3 3 0 0 1 3-3h13M7 21l-3-3 3-3M20 13v2a3 3 0 0 1-3 3H4"/>',
    cal: '<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>',
    up: '<path d="M12 19V5M6 11l6-6 6 6"/>'
  };
  function ic(name, size) {
    size = size || 22;
    return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + ICONS[name] + '</svg>';
  }
  var FEEL = ['Rough', 'Low', 'OK', 'Good', 'Great'];
  var MOUTHS = [
    '<path d="M8 17c1.500-3 6.500-3 8 0M7.500 8.500l3 1M16.500 8.500l-3 1"/>',
    '<path d="M8.500 16.500c2-1.500 5-1.500 7 0"/>',
    '<path d="M8.500 15.500h7"/>',
    '<path d="M8.500 14.500c2 2 5 2 7 0"/>',
    '<path d="M7.500 13.500c2 4.500 7 4.500 9 0z"/>'
  ];
  function face(n, size) {
    size = size || 34;
    return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9.500"/><path d="M9 10v.600M15 10v.600"/>' + MOUTHS[n - 1] + '</svg>';
  }
  var KIND_ICON = { strengthA: 'dumbbell', strengthB: 'dumbbell', bag: 'glove', yoga: 'leaf', chair: 'wheel', band: 'band', long: 'route', easy: 'route', travel: 'travel', rest: 'moon', off: 'moon', chemo: 'drop', test: 'clip', race: 'flag', before: 'dots', after: 'dots' };
  var STATUS_WORD = { planned: 'Planned', progress: 'In progress', done: 'Done', cancelled: 'Cancelled', chemo: 'Chemo', rest: 'Rest', optional: 'Optional', missed: 'Not logged', stopped: 'Stopped early' };

  /* ================= Plan engine ================= */
  var TRAIN = { strengthA: 1, strengthB: 1, bag: 1, chair: 1, band: 1, long: 1, easy: 1, travel: 1 };
  var COUNTS = { strengthA: 1, strengthB: 1, bag: 1, chair: 1, band: 1, long: 1, easy: 1, travel: 1, test: 1, race: 1 };
  var LOGGABLE = { strengthA: 1, strengthB: 1, bag: 1, chair: 1, band: 1, long: 1, easy: 1, travel: 1, race: 1, yoga: 1, chemo: 1 };

  /* ----- Repeat a week (6.1) -----
     Each calendar week shows one plan week. A repeated plan week runs twice
     in a row and the weeks after it move back. Pinned weeks (test week, the
     away week, race week) stay on their dates, so the last movable week
     drops out: the taper goes first. Race day never moves.
     Returns the plan week for each calendar week; .again marks the calendar
     weeks that are a repeat of the one before. */
  var seqCache = { key: null, seq: null };
  function buildSeq(repeats) {
    var slots = [], seq = [], out = [], i;
    out.again = {};
    for (i = 0; i < P.weeks.length; i++) {
      out.push(i);
      if (movable(i)) {
        slots.push(i); seq.push(i);
        repeats.forEach(function (w) { if (w === i) { seq.push(i); } });
      }
    }
    slots.forEach(function (c, k) { out[c] = seq[k]; if (k > 0 && seq[k] === seq[k - 1]) { out.again[c] = true; } });
    return out;
  }
  function planSeq() {
    var key = state.plan.repeats.join(',');
    if (seqCache.key !== key) { seqCache = { key: key, seq: buildSeq(state.plan.repeats) }; }
    return seqCache.seq;
  }
  function planWeekFor(calWeek) { return planSeq()[clamp(calWeek, 0, P.weeks.length - 1)]; }
  function calWeekOf(iso) { return Math.floor(diffDays(iso, P.start) / 7); }
  function weekStart(c) { return addDays(P.start, c * 7); }
  function nextSlot(c) { var k; for (k = c + 1; k < P.weeks.length; k++) { if (movable(k)) { return k; } } return null; }
  function weekDesc(idx) {
    var W = P.weeks[idx];
    return 'week ' + W.n + ' (' + P.phases[W.phase].name + (W.long ? ', long push ' + W.long + ' min' : '') + ')';
  }
  /* Training sessions in a calendar week that were cancelled, or planned and never logged */
  function lostCount(c) {
    var n = 0, i, p;
    for (i = 0; i < 7; i++) {
      p = dayPlan(addDays(weekStart(c), i));
      if (TRAIN[p.kind] && (p.cancelled || dayStatus(p) === 'missed')) { n++; }
    }
    return n;
  }
  /* Offer to repeat this week or last week once three or more of its sessions are lost */
  /* The older week is offered first: accepting it changes what this week holds. */
  function repeatOffer() {
    var cw = calWeekOf(today()), seq = planSeq(), out = null;
    [cw - 1, cw].some(function (c) {
      var slot = movable(c) ? nextSlot(c) : null, n;
      /* Not if there is nowhere to put it, it was turned down, or that week already runs again next */
      if (slot == null || slot < cw || state.plan.repeatNo[c] || seq[slot] === seq[c]) { return false; }
      n = lostCount(c);
      if (n < 3) { return false; }
      out = { c: c, slot: slot, lost: n, w: seq[c], week: P.weeks[seq[c]].n };
      return true;
    });
    return out;
  }
  /* What running a plan week again would change, in plain words */
  function repeatPreview(w) {
    var a = planSeq(), b = buildSeq(state.plan.repeats.concat([w])), rows = [], drop = [], lostCopy = null, c;
    for (c = 0; c < a.length; c++) {
      if (a[c] !== b[c]) { rows.push({ c: c, was: a[c], now: b[c], again: !!b.again[c] }); }
    }
    a.forEach(function (x) { if (b.indexOf(x) < 0 && drop.indexOf(x) < 0) { drop.push(x); } });
    /* Nothing left the plan altogether: the week at the end was itself a repeat, and that repeat goes */
    if (!drop.length && rows.length) { lostCopy = rows[rows.length - 1].was; }
    return { rows: rows, drop: drop, lostCopy: lostCopy };
  }

  function isChemo(iso) { return state.plan.chemo.indexOf(iso) >= 0; }
  function isAway(iso) { return state.plan.away.some(function (a) { return iso >= a.from && iso <= a.to; }); }
  function testDef(id) { return P.tests.filter(function (t) { return t.id === id; })[0] || null; }
  function testSaved(id) { return !!(state.tests[id] && state.tests[id].saved); }

  function dayPlan(iso) {
    var d = dow(iso), off = diffDays(iso, P.start);
    var p = { iso: iso, dow: d, kind: 'rest', when: '', note: '', week: null, phase: null, title: '', short: '' };
    if (off < 0) { p.kind = 'before'; p.title = 'Before the plan'; p.short = 'Not started'; return p; }
    if (iso > P.race) { p.kind = 'after'; p.title = 'After race day'; p.short = 'Finished'; return p; }
    var cal = Math.floor(off / 7), W = P.weeks[planWeekFor(cal)];
    var tpl = P.template[d], ov = W.days && W.days[d];
    p.week = W.n; p.phase = W.phase; p.weekNote = W.note || '';
    if (planSeq().again[cal]) { p.repeat = true; }
    p.kind = ov ? ov.kind : tpl.kind;
    p.when = TRAIN[p.kind] || p.kind === 'yoga' ? tpl.when : '';
    p.optional = !!tpl.optional && p.kind === 'yoga';
    if (ov && ov.mins) { p.mins = ov.mins; }
    if (ov && ov.test) { p.test = ov.test; }
    if (p.kind === 'long') {
      if (W.long) { p.mins = W.long; p.longNote = W.longNote || ''; } else { p.kind = 'rest'; p.when = ''; }
    }
    /* Start Line test: Monday, or Tuesday if that is when it was done */
    if (p.kind === 'test' && p.test === 'start' && testSaved('start')) {
      var sd = testDef('start').dates, used = state.tests.start.date === sd[1] ? sd[1] : sd[0];
      if (iso !== used) { p.kind = 'rest'; p.test = null; }
    }
    var rt = P.tests.filter(function (t) { return t.id !== 'start' && t.dates.indexOf(iso) >= 0; })[0];
    if (rt) { p.kind = 'test'; p.test = rt.id; p.when = ''; }
    if (isAway(iso)) { p.away = true; if (TRAIN[p.kind]) { p.kind = 'travel'; delete p.mins; } }
    if (p.kind === 'travel' || (p.kind === 'bag' && (P.phases[p.phase].bag || {}).shadow)) { p.when = ''; }
    /* No chair yet: chair days show the band circuit. A day that is already logged keeps what was logged. */
    if (p.kind === 'chair' || p.kind === 'long' || p.kind === 'easy') {
      var lg = state.sessions[iso];
      var noChair = lg && (lg.kind === 'band' || lg.kind === p.kind) ? lg.kind === 'band' : !state.settings.hasChair;
      if (noChair) { p.was = p.kind; p.kind = 'band'; p.note = state.settings.hasChair ? '' : P.text.noChair; delete p.mins; }
    }
    if (P.fixed[iso]) { p.kind = 'off'; p.when = ''; p.note = P.fixed[iso].note; p.fixedTitle = P.fixed[iso].title; }
    if (isChemo(iso)) { p.planned = p.kind; p.kind = 'chemo'; p.when = ''; }
    if (iso === P.race) { p.kind = 'race'; p.when = 'Morning'; }
    /* The day after chemo is a normal session unless the setting makes it an easy one.
       A day that is already logged keeps what was logged. */
    if (TRAIN[p.kind]) {
      var lg2 = state.sessions[iso];
      if (lg2 ? lg2.easy : (state.settings.easyAfterChemo && isChemo(addDays(iso, -1)))) {
        p.easy = true;
        if (p.mins) { p.mins = lg2 && lg2.mins ? lg2.mins : Math.max(10, Math.round(p.mins / 10) * 5); }
      }
    }
    if (state.plan.cancelled[iso] && p.kind !== 'chemo' && p.kind !== 'race') { p.cancelled = state.plan.cancelled[iso]; }
    var S = P.sessions[p.kind];
    if (S) { p.title = S.title; p.short = S.short; }
    else if (p.kind === 'test') { p.title = testDef(p.test).name; p.short = p.title; }
    else if (p.kind === 'chemo') { p.title = 'Chemo day'; p.short = 'Chemo'; }
    else if (p.kind === 'off') { p.title = p.fixedTitle; p.short = 'Day off'; }
    else { p.title = 'Rest day'; p.short = 'Rest'; }
    return p;
  }

  function isDoneDay(p) {
    if (p.kind === 'test') { return testSaved(p.test); }
    var log = state.sessions[p.iso];
    return !!(log && log.status === 'done');
  }
  function dayStatus(p) {
    var log = state.sessions[p.iso];
    if (p.cancelled) { return 'cancelled'; }
    if (p.kind === 'chemo') { return 'chemo'; }
    if (p.kind === 'test') { return testSaved(p.test) ? 'done' : (state.tests[p.test] ? 'progress' : (p.iso < today() ? 'missed' : 'planned')); }
    if (log && log.status === 'done') { return 'done'; }
    if (log && log.status === 'stopped') { return 'stopped'; }
    if (log && log.status === 'progress' && (p.iso >= today() || logHasContent(log))) { return 'progress'; }
    if (p.kind === 'rest' || p.kind === 'off' || p.kind === 'before' || p.kind === 'after') { return 'rest'; }
    if (p.kind === 'yoga') { return 'optional'; }
    return p.iso < today() ? 'missed' : 'planned';
  }
  function statusIcon(p, st) { return st === 'done' ? 'tick' : st === 'cancelled' ? 'x' : KIND_ICON[p.kind]; }
  function statusPill(p, st) { return '<span class="status st-' + st + '">' + ic(statusIcon(p, st), 16) + STATUS_WORD[st] + '</span>'; }

  function weekDates(iso) { var mon = addDays(iso, -dow(iso)), a = [], i; for (i = 0; i < 7; i++) { a.push(addDays(mon, i)); } return a; }
  function weekCounts(iso) {
    var planned = 0, done = 0, tests = {};
    weekDates(iso).forEach(function (d) {
      var p = dayPlan(d), dn = isDoneDay(p);
      if (p.kind === 'test') { if (tests[p.test]) { return; } tests[p.test] = 1; }
      if (dn) { done++; }
      if (dn || (COUNTS[p.kind] && !p.cancelled)) { planned++; }
    });
    return { planned: planned, done: done };
  }
  function totalDone() {
    var n = 0;
    Object.keys(state.sessions).forEach(function (k) { if (state.sessions[k].status === 'done') { n++; } });
    P.tests.forEach(function (t) { if (testSaved(t.id)) { n++; } });
    return n;
  }
  function range() {
    var t = today();
    return { lo: t < P.start ? t : P.start, hi: t > P.race ? t : P.race };
  }

  /* ----- What a session contains ----- */
  function specOf(L) { return specFor(L.kind, L.phase, L.mins, L.easy); }
  function specFor(kind, phaseId, mins, easy) {
    var PH = P.phases[phaseId] || {}, S = P.sessions[kind] || {}, blocks = [];
    var strength = kind === 'strengthA' || kind === 'strengthB';
    function mk(it) {
      var E = P.exercises[it.ex], sets = it.sets, r;
      if (easy || (strength && PH.halfSets)) { sets = Math.ceil(sets / 2); }
      r = it.secs ? it.secs : (it.phaseReps && PH.repRange ? PH.repRange : it.reps);
      return { t: 'ex', id: it.ex, name: E.name, cue: E.cue, mode: E.mode, sets: sets, lo: r[0], hi: r[1], each: it.each || '', unit: E.unit || (E.mode === 'timed' ? 'sec' : 'reps') };
    }
    var spec = { kind: kind, title: S.title || '', warm: !!S.warm, note: S.note || '', guide: '', blocks: blocks, easy: !!easy };
    if (strength) {
      spec.guide = easy ? P.text.easy + ': half the sets.' : PH.halfSets ? PH.name + ': half the sets. Effort ' + PH.effort + '.' : (PH.sets ? PH.name + ': ' + PH.sets + ' sets of ' + PH.reps + '. Effort ' + PH.effort + '.' : '');
      S.items.forEach(function (it) { blocks.push(mk(it)); });
    } else if (kind === 'band' || kind === 'travel') {
      if (easy) { spec.guide = P.text.easy + ': half the sets.'; }
      S.items.forEach(function (it) { blocks.push(mk(it)); });
    } else if (kind === 'bag') {
      var B = PH.bag || P.phases.foundation.bag, nR = easy ? Math.ceil(B.rounds / 2) : B.rounds, list = P.rounds.slice(0, nR);
      if (nR > P.rounds.length) {
        P.extraRounds.slice(0, nR - P.rounds.length).forEach(function (x) {
          var src = P.rounds[x.repeat - 1]; list.push({ n: x.n, theme: src.theme, what: src.what });
        });
      }
      spec.guide = easy ? P.text.easy + ': ' + (B.shadow ? 'shadow boxing, ' : '') + nR + ' rounds of ' + dur(B.work) + (B.rest ? ', ' + dur(B.rest) + ' rest.' : '.')
        : B.label + '.' + (PH.effort ? ' Effort ' + PH.effort + '.' : '');
      spec.line = B.shadow ? '' : P.text.bag;
      blocks.push({ t: 'ex', id: 'bag-rounds', name: B.shadow ? 'Shadow boxing rounds' : 'Rounds on the bag', cue: '', mode: 'reps', sets: 1, lo: nR, hi: nR, each: '', unit: 'rounds', rounds: B.shadow ? null : list, cfg: { rounds: nR, work: B.work, rest: B.rest || 0, shadow: !!B.shadow } });
      S.core.forEach(function (it) { blocks.push(mk(it)); });
    } else if (kind === 'chair') {
      var C = S.byPhase[phaseId] || S.byPhase.foundation, nC = easy ? Math.ceil(C.sets / 2) : C.sets;
      var cLabel = easy ? P.text.easy + ': ' + nC + ' x ' + dur(C.work) + ' steady, easy between' : C.label;
      spec.guide = cLabel + '.';
      spec.line = P.text.chair;
      blocks.push({ t: 'ex', id: 'chair-int', name: 'Intervals', cue: cLabel, mode: 'timed', sets: nC, lo: C.work, hi: C.work, each: '', unit: 'sec' });
    } else if (kind === 'long' || kind === 'easy' || kind === 'race') {
      if (easy) { spec.guide = P.text.easy + ': half the time.'; }
      blocks.push({ t: 'push', mins: mins || null });
    } else if (kind === 'yoga') {
      blocks.push({ t: 'yoga', mins: S.mins });
    }
    return spec;
  }
  function targetText(b) {
    var rng = b.mode === 'timed'
      ? (b.lo === b.hi ? dur(b.lo) : b.lo + ' to ' + b.hi + ' s')
      : (b.lo === b.hi ? b.lo : b.lo + ' to ' + b.hi);
    if (b.id === 'bag-rounds') { return b.lo + ' rounds'; }
    return b.sets + ' x ' + rng + (b.each ? ' each ' + b.each : '');
  }

  /* ----- Starting weights (7.3) ----- */
  function floorOwned(x) {
    var best = null;
    state.settings.dumbbells.forEach(function (w) { if (w <= x + 1e-9 && (best === null || w > best)) { best = w; } });
    return best;
  }
  /* The starting weight for a lift comes from the newest saved test that has
     that lift, so saving a retest recalculates it. Given a date, only tests
     on or before that date count. */
  function startInfo(exId, iso) {
    var E = P.exercises[exId];
    if (!E || !E.start) { return null; }
    var all = [];
    P.tests.forEach(function (t) {
      var r = state.tests[t.id];
      if (r && r.saved && r[E.start] != null) { all.push({ def: t, r: r }); }
    });
    if (!all.length) { return null; }
    all.sort(function (a, b) { return a.r.date < b.r.date ? -1 : a.r.date > b.r.date ? 1 : 0; });
    var upto = iso ? all.filter(function (x) { return x.r.date <= iso; }) : all;
    if (!upto.length) { upto = [all[0]]; }
    var cur = upto[upto.length - 1], prev = upto.length > 1 ? upto[upto.length - 2] : null, v = cur.r[E.start];
    return {
      v: v, target: v * P.startPercent / 100, kg: floorOwned(v * P.startPercent / 100), date: cur.r.date, test: cur.def.name, first: cur.def.id === 'start',
      prevKg: prev ? floorOwned(prev.r[E.start] * P.startPercent / 100) : null, prevTest: prev ? prev.def.name : ''
    };
  }
  function startKg(exId, iso) { var s = startInfo(exId, iso); return s ? s.kg : null; }
  function startRows() {
    var out = [];
    Object.keys(P.exercises).forEach(function (id) {
      var E = P.exercises[id], s = startInfo(id);
      if (!s) { return; }
      var item = P.testItems.filter(function (i) { return i.id === E.start; })[0];
      out.push({ id: id, name: E.name, v: s.v, target: s.target, kg: s.kg, direct: E.direct, from: item.label, test: s.test, first: s.first, prevKg: s.prevKg, prevTest: s.prevTest });
    });
    return out;
  }

  /* ----- Logs ----- */
  function lastEx(exId, beforeIso) {
    var keys = Object.keys(state.sessions).filter(function (k) { return k < beforeIso; }).sort().reverse(), i, e, done;
    for (i = 0; i < keys.length; i++) {
      e = state.sessions[keys[i]].ex && state.sessions[keys[i]].ex[exId];
      if (e) { done = e.sets.filter(function (s) { return s.done; }); if (done.length) { done.iso = keys[i]; return done; } }
    }
    return null;
  }
  /* The weight to offer next: what was lifted last time, or the starting weight.
     A retest saved since the last session lifts it to the new starting weight
     when that is heavier. It never takes the weight down. */
  function nextKg(exId, iso, last, i) {
    var si = startInfo(exId, iso), sk = si ? si.kg : null, ls = last ? (last[i || 0] || last[last.length - 1]) : null;
    var lk = ls && ls.kg != null ? ls.kg : null;
    if (lk == null) { return sk; }
    return sk != null && si.date >= last.iso && sk > lk ? sk : lk;
  }
  /* 6.2 Ready to go up: the top of the rep range on every set, at the same
     weight, at effort 7 or under, in the last two sessions that had this lift. */
  function nudge(b, iso) {
    if (b.mode !== 'db') { return null; }
    var keys = Object.keys(state.sessions).filter(function (k) { return k < iso; }).sort().reverse(), found = [], i, S, e, bl;
    for (i = 0; i < keys.length && found.length < 2; i++) {
      S = state.sessions[keys[i]]; e = S.ex && S.ex[b.id];
      if (!e || !e.sets.some(function (s) { return s.done; })) { continue; }
      bl = specOf(S).blocks.filter(function (x) { return x.id === b.id; })[0];
      found.push({ e: e, hi: bl ? bl.hi : b.hi, n: bl ? bl.sets : b.sets, effort: e.effort != null ? e.effort : S.effort });
    }
    if (found.length < 2) { return null; }
    var kg = found[0].e.sets[0].kg;
    if (kg == null) { return null; }
    var ok = found.every(function (f) {
      return f.effort != null && f.effort <= 7 && f.e.sets.length >= f.n && f.e.sets.every(function (s) { return s.done && s.kg === kg && s.r >= f.hi; });
    });
    if (!ok) { return null; }
    var cap = P.exercises[b.id].maxKg || null;
    var next = state.settings.dumbbells.filter(function (w) { return w > kg && (!cap || w <= cap); })[0];
    return { kg: kg, next: next == null ? null : next, top: cap != null && kg >= cap, hi: found[0].hi };
  }
  function prefill(b, iso) {
    var last = lastEx(b.id, iso), sets = [], i, ls;
    for (i = 0; i < b.sets; i++) {
      ls = last ? (last[i] || last[last.length - 1]) : null;
      if (b.mode === 'timed') { sets.push({ s: ls && ls.s && b.lo !== b.hi ? ls.s : b.lo, done: false }); }
      else if (b.id === 'bag-rounds') { sets.push({ r: b.lo, done: false }); }
      else if (b.mode === 'db') { sets.push({ r: ls && ls.r ? clamp(ls.r, b.lo, Math.max(b.hi, b.lo)) : b.lo, kg: nextKg(b.id, iso, last, i), done: false }); }
      else { sets.push({ r: ls && ls.r ? ls.r : b.lo, done: false }); }
    }
    return { sets: sets, effort: null };
  }
  function makeLog(iso) {
    var p = dayPlan(iso);
    var kind = (p.kind === 'chemo' || p.kind === 'yoga') ? 'yoga' : p.kind;
    var log = { kind: kind, phase: p.phase, week: p.week, mins: p.mins || null, longNote: p.longNote || '', status: 'progress', startedAt: Date.now(), ex: {}, warm: [], timers: {}, effort: null, breath: null, note: '', easy: !!p.easy && kind !== 'yoga' };
    specOf(log).blocks.forEach(function (b) {
      if (b.t === 'ex') { log.ex[b.id] = prefill(b, iso); }
      if (b.t === 'push') { log.push = { secs: null, miles: null, route: '', steve: false }; }
      if (b.t === 'yoga') { log.yoga = { secs: null }; }
    });
    return log;
  }
  function logFor(iso) { return state.sessions[iso] || T.drafts[iso] || (T.drafts[iso] = makeLog(iso)); }
  /* Fill anything a log is missing as it is opened: an exercise added to the plan later,
     a weight that was not known when the session was started, or a damaged entry. */
  function mendLog(L, iso) {
    var p;
    if (!L.phase || L.week == null) { p = dayPlan(iso); L.phase = L.phase || p.phase; if (L.week == null) { L.week = p.week; } }
    L.ex = L.ex || {}; L.warm = L.warm || []; L.timers = L.timers || {};
    specOf(L).blocks.forEach(function (b) {
      var e = L.ex[b.id];
      if (b.t === 'ex') {
        if (!e || !Array.isArray(e.sets) || !e.sets.length) { L.ex[b.id] = prefill(b, iso); return; }
        if (b.mode === 'db') { e.sets.forEach(function (st) { if (!st.done && st.kg == null) { st.kg = startKg(b.id, iso); } }); }
      }
      if (b.t === 'push' && !L.push) { L.push = { secs: null, miles: null, route: '', steve: false }; }
      if (b.t === 'yoga' && !L.yoga) { L.yoga = { secs: null }; }
    });
    return L;
  }
  function commit(iso) { state.sessions[iso] = logFor(iso); delete T.drafts[iso]; save(); }
  function canLog(iso) {
    if (!isIso(iso)) { return false; }
    if (state.sessions[iso]) { return true; }
    if (iso > today()) { return false; }
    var p = dayPlan(iso);
    return !!LOGGABLE[p.kind] && !p.cancelled;
  }
  function logHasContent(L) {
    var any = false;
    Object.keys(L.ex).forEach(function (k) { L.ex[k].sets.forEach(function (s) { if (s.done) { any = true; } }); });
    if (L.push && L.push.secs) { any = true; }
    if (L.yoga && L.yoga.secs) { any = true; }
    return any;
  }

  /* ----- Daybook file: one phase of the plan as plain text, worded for
     My Medical Daybook's "Add from a photo or PDF of the plan" reader
     (one line per exercise: name, count, day, note). ----- */
  var EXPORT_PHASES = ['foundation', 'build', 'race', 'taper'];
  function exportPhaseDefault() {
    var p = dayPlan(clampIso(today()));
    if (EXPORT_PHASES.indexOf(p.phase) >= 0) { return p.phase; }
    return p.phase === 'away' ? 'build' : 'foundation';
  }
  function clampIso(iso) { return iso < P.start ? P.start : iso > P.race ? P.race : iso; }
  function daybookText(phaseId) {
    var PH = P.phases[phaseId], seq = planSeq(), cals = [], wks = [];
    seq.forEach(function (w, c) { if (P.weeks[w].phase === phaseId) { cals.push(c); if (wks.indexOf(P.weeks[w]) < 0) { wks.push(P.weeks[w]); } } });
    if (!wks.length) { wks = P.weeks.filter(function (w) { return w.phase === phaseId; }); cals = wks.map(function (w) { return w.n; }); }
    var first = wks[0].n, last = wks[wks.length - 1].n, chair = state.settings.hasChair;
    var out = [], items = [];
    /* The same exercise with the same target on two days becomes one line with both days */
    function item(name, count, d, noteText) {
      noteText = String(noteText || '').replace(/\s+/g, ' ').trim();
      if (noteText.length > 195) { noteText = noteText.slice(0, 192) + '...'; }
      var same = items.filter(function (x) { return x.name === name && x.count === count && x.note === noteText; })[0];
      if (same) { same.days.push(d); return; }
      if (items.some(function (x) { return x.name === name; })) { name = name + ' (' + WD3[d] + ')'; }
      items.push({ name: name, count: count, note: noteText, days: [d] });
    }
    out.push("26.2 Rounds: Mark Brown's training programme");
    out.push('Personal exercise programme. Not a physiotherapy plan.');
    out.push('Phase: ' + PH.name + ', ' + (first === last ? 'week ' + first : 'weeks ' + first + ' to ' + last) + ' (' + fmtFull(weekStart(cals[0])) + ' to ' + fmtFull(addDays(weekStart(cals[cals.length - 1]), 6)) + ').');
    out.push('Instructions: Target effort ' + PH.effort + ' out of 10. Chemo days are rest days, or 20 minutes of yoga.');
    P.template.forEach(function (tpl, d) {
      var kind = tpl.kind;
      if ((kind === 'chair' || kind === 'long') && !chair) { kind = 'band'; }
      if (kind === 'rest') { return; }
      var spec = specFor(kind, phaseId);
      if (spec.warm) { item('Warm-up', 'tick when done', d, P.warmup.join('; ') + '.'); }
      spec.blocks.forEach(function (b) {
        var bits = [], l, kg;
        if (b.t === 'push') {
          if (!wks.some(function (w) { return w.long; })) { return; }
          item('Long push', 'tick when done', d, wks.filter(function (w) { return w.long; }).map(function (w) { return 'Week ' + w.n + ': ' + w.long + ' min'; }).join('. ') + '. ' + P.text.long);
          return;
        }
        if (b.t === 'yoga') { item('Yoga or mobility', b.mins + ' minutes', d, 'Optional.'); return; }
        if (b.id === 'bag-rounds') { item('Bag of Cancer rounds', 'tick when done', d, spec.guide + ' ' + P.text.bag); return; }
        if (b.id === 'chair-int') { item('Chair intervals', 'tick when done', d, b.cue + '. ' + P.text.chair); return; }
        if (b.lo !== b.hi) { bits.push(b.lo + ' to ' + b.hi + (b.mode === 'timed' ? ' seconds' : ' reps') + '.'); }
        if (b.each) { bits.push('Each ' + b.each + '.'); }
        if (b.mode === 'db') { l = lastEx(b.id, '9999-12-31'); kg = nextKg(b.id, null, l); if (kg != null) { bits.push(num(kg) + ' kg.'); } }
        if (b.cue) { bits.push(b.cue + '.'); }
        if (b.mode === 'timed') {
          if (b.sets > 1) { bits.unshift(b.sets + ' times.'); }
          item((kind === 'band' ? 'Band circuit: ' : '') + b.name, b.lo % 60 === 0 ? (b.lo / 60) + ' minutes' : b.lo + ' seconds', d, bits.join(' '));
        } else {
          item((kind === 'band' ? 'Band circuit: ' : '') + b.name, b.sets + ' sets of ' + b.lo + ' reps', d, bits.join(' '));
        }
      });
    });
    out.push('');
    out.push('Exercises:');
    items.forEach(function (x) {
      out.push('- Name: ' + x.name + '. Count: ' + x.count + '. ' + (x.days.length > 1 ? 'Days: ' : 'Day: ') + x.days.map(function (d) { return WD[d]; }).join(', ') + '.' + (x.note ? ' Note: ' + x.note : ''));
    });
    return out.join('\n') + '\n';
  }
  function deliverFile(name, text, done) {
    var file = null;
    try { file = new File([text], name, { type: 'text/plain' }); } catch (e) { file = null; }
    if (file && navigator.canShare && navigator.canShare({ files: [file] }) && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
      navigator.share({ files: [file], title: name }).then(function () { done(true); }).catch(function (err) { done(err && err.name === 'AbortError' ? null : false); });
      return;
    }
    try {
      var url = URL.createObjectURL(new Blob([text], { type: 'text/plain' })), a = document.createElement('a');
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      done(true);
    } catch (e2) { done(false); }
  }

  /* ================= Small UI services ================= */
  var sayTimer = null;
  function say(text) {
    var el = (tool && $('#tool-live')) || $('#live');
    el.textContent = '';
    clearTimeout(sayTimer);
    sayTimer = setTimeout(function () {
      /* The tool this was aimed at may have closed in the meantime */
      if (!el.isConnected) { el = (tool && $('#tool-live')) || $('#live'); }
      el.textContent = text;
    }, 60);
  }
  /* A message has to be seen as well as heard. Bring it on screen where it sits, and if
     the focus has ended up off screen, put the focus on the message itself. */
  function inView(el) {
    var r = el.getBoundingClientRect(), foot = $('#main .sticky-foot');
    return r.top >= 0 && r.bottom <= window.innerHeight - (foot ? foot.offsetHeight : 0) + 1;
  }
  function settle() {
    var n = $('#main [data-msg]'), a = document.activeElement;
    if (!n || tool) { return; }
    if (!inView(n)) { n.scrollIntoView({ block: 'nearest' }); }
    if (a && a !== document.body && $('#main').contains(a)) {
      if (inView(a)) { return; }
      /* Keep the focus where it is if the message and the control both fit on screen */
      a.scrollIntoView({ block: 'nearest' });
      if (inView(n)) { return; }
      n.scrollIntoView({ block: 'nearest' });
    }
    n.focus({ preventScroll: true });
    /* It is read out when it takes the focus, so it does not need saying twice */
    clearTimeout(sayTimer);
  }
  /* The Save bar sticks to the bottom of the screen. Keep whatever has the focus clear of it. */
  function footPad() {
    var f = $('#main .sticky-foot');
    document.documentElement.style.scrollPaddingBottom = f ? (f.offsetHeight + 12) + 'px' : '24px';
  }
  function flash(r, text, kind, icon) { T.msg = { r: r, text: text, kind: kind || '', icon: icon || '' }; say(text); }
  /* Writing the same text again still costs a redraw, so only write a change */
  function setText(el, text) { if (el && el.textContent !== text) { el.textContent = text; } }
  function buzz(pattern) { if (navigator.vibrate) { try { navigator.vibrate(pattern); } catch (e) { /* not allowed, fine */ } } }

  /* Keeps the screen awake while a timer runs, where the phone allows it.
     The browser drops the lock when the app is hidden, so it is asked for again on return. */
  function waker() {
    var lock = null, wanted = false, asking = false;
    function set(on) {
      wanted = !!on;
      if (wanted && navigator.wakeLock && !lock && !asking && !document.hidden) {
        asking = true;
        navigator.wakeLock.request('screen').then(function (l) {
          asking = false;
          if (!wanted) { try { l.release(); } catch (e) { /* fine */ } return; }
          lock = l;
          l.addEventListener('release', function () { if (lock === l) { lock = null; } });
        }).catch(function () { asking = false; });
      }
      if (!wanted && lock) { try { lock.release(); } catch (e) { /* fine */ } lock = null; }
    }
    function seenAgain() { if (!document.hidden && wanted) { set(true); } }
    document.addEventListener('visibilitychange', seenAgain);
    return { set: set, stop: function () { document.removeEventListener('visibilitychange', seenAgain); set(false); } };
  }

  /* Sounds are made with the Web Audio API. No audio files. */
  var AC = null, acHeld = false, acNap = null;
  /* The sound engine uses power for as long as it runs. It is held awake while the round
     clock runs and put to rest a few seconds after, once the last bell has rung out. */
  function audioHold(on) {
    acHeld = !!on; clearTimeout(acNap); acNap = null;
    if (!acHeld && AC) {
      acNap = setTimeout(function () {
        if (AC && !acHeld) { try { AC.suspend().catch(function () { /* fine */ }); } catch (e) { /* fine */ } }
      }, 4000);
    }
  }
  function audio() {
    if (!state.settings.sound) { return null; }
    var C = window.AudioContext || window.webkitAudioContext;
    if (!C) { return null; }
    if (!AC) { try { AC = new C(); } catch (e) { return null; } }
    try { AC.resume().catch(function () { /* fine */ }); } catch (e2) { /* fine */ }
    if (!acHeld) { audioHold(false); }
    return AC;
  }
  function tone(ac, at, freq, vol, len, type) {
    var o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'sine'; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(g); g.connect(ac.destination);
    o.start(at); o.stop(at + len + 0.05);
  }
  /* A ring bell: one strike is a fundamental with bell-like overtones that die away */
  function bell(strikes) {
    var ac = audio(), k, at;
    if (!ac) { return; }
    for (k = 0; k < strikes; k++) {
      at = ac.currentTime + 0.03 + k * 0.38;
      tone(ac, at, 830, 0.30, 1.5); tone(ac, at, 1660, 0.14, 1.1); tone(ac, at, 2290, 0.09, 0.8); tone(ac, at, 4480, 0.04, 0.4);
    }
  }
  /* The warning: two short knocks, like the wooden clapper at ringside */
  function clack() {
    var ac = audio(), k, at;
    if (!ac) { return; }
    for (k = 0; k < 2; k++) { at = ac.currentTime + 0.03 + k * 0.2; tone(ac, at, 1150, 0.22, 0.09, 'triangle'); tone(ac, at, 620, 0.16, 0.07, 'square'); }
  }
  function shudder(el) {
    if (!el) { return; }
    el.classList.remove('shudder');
    void el.offsetWidth;
    el.classList.add('shudder');
    setTimeout(function () { el.classList.remove('shudder'); }, reduced() ? 600 : 260);
    if (navigator.vibrate) { try { navigator.vibrate(30); } catch (e) { /* not allowed, fine */ } }
  }
  function keyOf(el) {
    if (!el || !el.dataset || !el.dataset.act) { return null; }
    return Object.keys(el.dataset).sort().map(function (k) { return k + '=' + el.dataset[k]; }).join('|');
  }
  function focusKey(key, root) {
    if (!key) { return false; }
    var hit = $$('[data-act]', root).filter(function (el) { return keyOf(el) === key; })[0];
    if (hit) { hit.focus({ preventScroll: true }); return true; }
    return false;
  }
  function stagger(root) {
    var i = 0;
    $$('[data-sid]', root).forEach(function (el) {
      if (seen.has(el.dataset.sid) || el.closest('.region:not(.open)')) { return; }
      seen.add(el.dataset.sid);
      el.classList.add('in');
      el.style.setProperty('--i', i++);
    });
  }
  function countUp(root) {
    $$('[data-count]', root).forEach(function (el) {
      var to = +el.dataset.count, key = el.dataset.ck || '';
      if (!to || reduced() || counted.has(key) || el.closest('.region:not(.open)')) { el.textContent = to; return; }
      counted.add(key);
      var t0 = null, span = 800;
      el.textContent = '0';
      function step(now) {
        if (t0 === null) { t0 = now; }
        var k = Math.min(1, (now - t0) / span);
        el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3)));
        if (k < 1 && el.isConnected) { requestAnimationFrame(step); } else { el.textContent = to; }
      }
      requestAnimationFrame(step);
    });
  }
  /* The laser border is a rotating square behind the card. Keep it just big enough to cover the card's diagonal. */
  var laserRO = window.ResizeObserver ? new ResizeObserver(function (list) {
    list.forEach(function (en) {
      var el = en.target, w = el.offsetWidth, h = el.offsetHeight;
      if (w && h) { el.style.setProperty('--d', (Math.ceil(Math.sqrt(w * w + h * h)) + 8) + 'px'); }
    });
  }) : null;
  function watchLasers() {
    if (!laserRO) { return; }
    laserRO.disconnect();
    $$('.laser').forEach(function (el) { laserRO.observe(el); });
  }
  function fillRings(root) {
    requestAnimationFrame(function () {
      $$('.ring .fg', root).forEach(function (c) { c.style.strokeDashoffset = c.dataset.to; });
    });
  }
  function ring(done, of, label) {
    var r = 40, c = 2 * Math.PI * r, frac = of ? clamp(done / of, 0, 1) : 0;
    return '<div class="ring" role="img" aria-label="' + esc(label) + '"><svg width="96" height="96" viewBox="0 0 96 96">' +
      '<circle class="tr" cx="48" cy="48" r="' + r + '" fill="none" stroke-width="10"/>' +
      '<circle class="fg" cx="48" cy="48" r="' + r + '" fill="none" stroke-width="10" stroke-linecap="round" stroke-dasharray="' + c.toFixed(1) + '" stroke-dashoffset="' + c.toFixed(1) + '" data-to="' + (c * (1 - frac)).toFixed(1) + '"/>' +
      '</svg><span class="ring-n" aria-hidden="true">' + done + '/' + of + '</span></div>';
  }
  /* A message about what just happened */
  function mnote(kind, html, icon) { return note(kind, html, icon).replace('<div class="note ', '<div data-msg tabindex="-1" class="note '); }
  function note(kind, html, icon) {
    return '<div class="note ' + kind + '">' + ic(icon || (kind === 'ok' ? 'tick' : 'info'), 20) + '<div class="grow">' + html + '</div></div>';
  }

  /* ================= Tools: full screen, OK and X ================= */
  var tool = null;
  function openTool(o) {
    var host = $('#tool'), swap = !!tool;
    if (swap) { o.openerKey = tool.openerKey; if (tool.onClose) { tool.onClose(); } }
    else { o.openerKey = keyOf(document.activeElement); }
    tool = o;
    host.classList.remove('full');
    host.innerHTML = '<div class="tool-in' + (o.cls ? ' ' + o.cls : '') + '" role="dialog" aria-modal="true" aria-labelledby="tool-t">' +
      '<div class="tool-top"><h2 id="tool-t" tabindex="-1">' + esc(o.title) + '</h2>' +
      '<button class="tool-x" data-act="tool-x" aria-label="' + esc(o.xLabel || 'Close without saving') + '">' + ic('x', 26) + '</button></div>' +
      '<div class="tool-body">' + o.body + '</div>' +
      '<p class="tool-hint" id="tool-hint" role="status"></p><div class="vh" id="tool-live" aria-live="polite"></div>' +
      '<button class="btn ok" data-act="tool-ok">' + esc(o.okLabel || 'OK') + '</button></div>';
    host.hidden = false;
    document.body.classList.add('tooling');
    $('#app').inert = true;
    if (!swap) { history.pushState({ tool: 1 }, ''); }
    if (o.onMount) { o.onMount(host); }
    var first = $('[data-first]', host) || $('#tool-t');
    first.focus({ preventScroll: true });
    host.scrollTop = 0;
  }
  function closeTool(viaPop) {
    if (!tool) { return; }
    var t = tool, host = $('#tool');
    tool = null;
    if (t.onClose) { t.onClose(); }
    host.hidden = true; host.innerHTML = ''; host.classList.remove('full');
    document.body.classList.remove('tooling');
    $('#app').inert = false;
    if (!viaPop) { history.back(); }
    refresh();
    if (!focusKey(t.openerKey)) {
      var exId = /(?:^|\|)ex=([^|]+)/.exec(t.openerKey || ''), hd = $('#main h2');
      if (!(exId && focusKey('act=ex|ex=' + exId[1])) && hd) { hd.focus({ preventScroll: true }); }
    }
    if (T.msg) { settle(); }
  }
  function toolHint(text) { var h = $('#tool-hint'); if (h) { h.textContent = text; } }
  /* X normally closes the tool. A tool opened from the safety card steps back to the card. */
  function toolX() { if (tool && tool.onX) { tool.onX(); } else { closeTool(); } }
  function toolOk() { if (tool && (!tool.onOk || tool.onOk() !== false)) { closeTool(); } }

  /* Big keypad. Cue word shows until the first digit and comes back if all are deleted. */
  function openKeypad(o) {
    var s = o.value != null ? String(o.value) : '', isFresh = s !== '';
    function paint() {
      var d = $('#kp-d');
      if (!s) { d.className = 'kp-d cue'; d.textContent = o.cue; }
      else { d.className = 'kp-d' + (isFresh ? ' fresh' : ''); d.innerHTML = '<span class="v">' + esc(s) + '</span><small>' + esc(o.unit || '') + '</small>'; }
    }
    function bad(why) { shudder($('#kp-d')); toolHint(why || ''); }
    function press(k) {
      toolHint('');
      if (k === 'del') {
        if (!s) { return bad('Nothing to delete.'); }
        if (isFresh) { s = ''; isFresh = false; } else { s = s.slice(0, -1); }
        return paint();
      }
      var base = isFresh ? '' : s, n;
      if (k === '.') {
        if (!o.dec) { return bad('Whole numbers only.'); }
        if (base.indexOf('.') >= 0) { return bad('Only one decimal point.'); }
        n = (base || '0') + '.';
      } else {
        n = base + k;
        if (n.length > 1 && n[0] === '0' && n[1] !== '.') { n = n.slice(1); }
        if (/\.\d\d/.test(n)) { return bad('One decimal place is enough.'); }
      }
      if (o.max != null && parseFloat(n) > o.max) { return bad('The most is ' + o.max + '.'); }
      if (n.replace('.', '').length > 5) { return bad('That is too many digits.'); }
      s = n; isFresh = false; paint();
    }
    var keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', o.dec ? '.' : '', '0', 'del'];
    openTool({
      title: o.title,
      body: '<div class="kp-d" id="kp-d" aria-live="polite" aria-atomic="true"></div><div class="kp">' + keys.map(function (k) {
        if (k === '') { return '<span class="key off" aria-hidden="true"></span>'; }
        if (k === 'del') { return '<button class="key del" data-act="kp" data-k="del" aria-label="Delete">' + ic('del', 30) + '</button>'; }
        return '<button class="key" data-act="kp" data-k="' + k + '"' + (k === '.' ? ' aria-label="Decimal point"' : '') + '>' + k + '</button>';
      }).join('') + '</div>',
      onMount: paint,
      press: press,
      onKey: function (e) {
        if (/^[0-9]$/.test(e.key)) { press(e.key); return true; }
        if (e.key === '.' || e.key === ',') { press('.'); return true; }
        if (e.key === 'Backspace' || e.key === 'Delete') { press('del'); return true; }
        if (e.key === 'Enter') {
          if (e.target.closest && (e.target.closest('[data-act="tool-x"]') || (tool.tabbed && e.target.closest('button')))) { return false; }
          toolOk(); return true;
        }
        return false;
      },
      onOk: function () {
        var v = parseFloat(s);
        if (!s || isNaN(v)) { bad('Type a number, or press X to leave it.'); return false; }
        o.onOk(v);
      }
    });
  }

  /* A scale of big buttons, for effort and breathlessness */
  function openScale(o) {
    var val = o.value, i, keys = '';
    for (i = o.min; i <= o.max; i++) {
      keys += '<button class="key" data-act="scale" data-v="' + i + '" aria-pressed="' + (val === i) + '"' + (i === (val != null ? val : o.min) ? ' data-first' : '') + '>' + i + '</button>';
    }
    openTool({
      title: o.title,
      body: '<div class="scale' + (o.max - o.min >= 10 ? ' s11' : '') + '" role="group" aria-label="' + esc(o.title) + '">' + keys + '</div>' +
        '<div class="scale-ends"><span>' + o.min + ': ' + esc(o.low) + '</span><span>' + o.max + ': ' + esc(o.high) + '</span></div>',
      pick: function (v) {
        val = v;
        $$('#tool [data-act="scale"]').forEach(function (b) { b.setAttribute('aria-pressed', String(+b.dataset.v === v)); });
        toolHint('');
      },
      onOk: function () {
        if (val == null) { shudder($('#tool .scale')); toolHint('Pick a number, or press X to leave it.'); return false; }
        o.onOk(val);
      }
    });
  }
  var EFFORT = { min: 1, max: 10, low: 'very easy', high: 'flat out' };
  var BREATH = { min: 0, max: 10, low: 'none', high: 'the worst it gets' };

  function openText(o) {
    openTool({
      title: o.title,
      body: '<label for="tx">' + esc(o.label) + '</label><textarea id="tx" data-first maxlength="' + (o.max || 600) + '">' + esc(o.value || '') + '</textarea>',
      onOk: function () { o.onOk($('#tx').value.trim()); }
    });
  }
  function badField(el, why) {
    $$('#tool [aria-invalid]').forEach(function (x) { x.removeAttribute('aria-invalid'); });
    el.setAttribute('aria-invalid', 'true');
    shudder(el); toolHint(why);
    return false;
  }
  function openDate(o) {
    openTool({
      title: o.title,
      body: '<label for="dt">' + esc(o.label || 'Date') + '</label><input id="dt" data-first type="date" aria-describedby="tool-hint" value="' + esc(o.value || '') + '"' + (o.min ? ' min="' + o.min + '"' : '') + (o.max ? ' max="' + o.max + '"' : '') + '>',
      onOk: function () {
        var v = $('#dt').value;
        if (!isIso(v) || (o.min && v < o.min) || (o.max && v > o.max)) { return badField($('#dt'), 'Pick a date' + (o.min && o.max ? ' between ' + fmtDay(o.min) + ' and ' + fmtDay(o.max) : '') + '.'); }
        /* The caller can refuse a date by returning a reason */
        var why = o.onOk(v);
        if (typeof why === 'string') { return badField($('#dt'), why); }
      }
    });
  }
  /* Two dates, for a stretch of days away */
  function openRange(o) {
    function field(id, label, value, first) {
      return '<label for="' + id + '">' + label + '</label><input id="' + id + '"' + (first ? ' data-first' : '') + ' type="date" aria-describedby="tool-hint" value="' + esc(value || '') + '" min="' + o.min + '" max="' + o.max + '">';
    }
    openTool({
      title: o.title,
      body: field('dt', 'First day away', o.from, true) + field('dt2', 'Last day away', o.to, false),
      onOk: function () {
        var a = $('#dt').value, b = $('#dt2').value;
        var bad = badField;
        if (!isIso(a) || a < o.min || a > o.max) { return bad($('#dt'), 'Pick the first day, between ' + fmtDay(o.min) + ' and ' + fmtDay(o.max) + '.'); }
        if (!isIso(b) || b < o.min || b > o.max) { return bad($('#dt2'), 'Pick the last day, between ' + fmtDay(o.min) + ' and ' + fmtDay(o.max) + '.'); }
        if (b < a) { return bad($('#dt2'), 'The last day is before the first day.'); }
        var why = o.onOk(a, b);
        if (typeof why === 'string') { return bad($('#dt'), why); }
      }
    });
  }
  /* The chemo helpline number. Kept on this device only. */
  function openTel(o) {
    openTool({
      title: 'Chemo helpline',
      xLabel: o && o.onX ? 'Back to the safety card without saving' : '',
      onX: o && o.onX,
      body: '<label for="tl">Helpline number</label><input id="tl" data-first type="tel" inputmode="tel" autocomplete="off" aria-describedby="tool-hint" maxlength="24" value="' + esc(state.settings.helpline) + '">' +
        '<p class="tag">' + ic('lock', 16) + 'Stored on this device only. Leave it empty to remove the number.</p>',
      onKey: function (e) { if (e.key === 'Enter' && e.target.id === 'tl') { toolOk(); return true; } return false; },
      onOk: function () {
        var raw = $('#tl').value.trim(), v = cleanTel(raw);
        if (raw && !v) { return badField($('#tl'), 'Use digits and spaces only, like 0161 496 0000.'); }
        state.settings.helpline = v; save();
        return o && o.onOk ? o.onOk(v) : undefined;
      }
    });
  }

  /* Big start and stop timer. Keeps time from the clock, so it survives the
     screen locking. X leaves a running timer running; OK saves the time. */
  function openTimer(o) {
    var st = (o.slot && o.slot.get()) || { t0: null, acc: 0 };
    st = { t0: typeof st.t0 === 'number' ? st.t0 : null, acc: typeof st.acc === 'number' && st.acc > 0 ? st.acc : 0 };
    var iv = null, hit = false, wk = waker(), lim = o.down || o.cap || 0;
    function el() { return st.acc + (st.t0 ? (Date.now() - st.t0) / 1000 : 0); }
    function put() { if (o.slot) { o.slot.set(st.t0 || st.acc ? { t0: st.t0, acc: st.acc } : null); } }
    function tick(on) { clearInterval(iv); iv = on ? setInterval(paint, 250) : null; wk.set(on); }
    function paint() {
      var e = el(), d = $('#tm-d'), go = $('#tm-go'), sub = $('#tm-sub');
      if (!d) { return; }
      if (lim && e >= lim) {
        e = lim;
        if (st.t0) { st.acc = lim; st.t0 = null; put(); tick(false); say(o.down ? 'Time is up.' : 'Time. ' + clock(lim) + '.'); }
      }
      setText(d, clock(o.down ? Math.ceil(o.down - e) : Math.floor(e)));
      setText(go, st.t0 ? 'Stop' : (lim && e >= lim ? 'Finished' : (e > 0 ? 'Carry on' : 'Start')));
      go.classList.toggle('running', !!st.t0);
      if (o.down) { setText(sub, e >= lim ? 'Time is up.' : dur(o.down) + ' timer'); }
      else if (o.target) {
        var reached = e >= o.target;
        setText(sub, reached ? 'Target reached: ' + clock(o.target) : 'Target ' + clock(o.target));
        if (reached && !hit && st.t0) { hit = true; say('Target reached.'); }
      } else if (o.cap) { setText(sub, 'Stops at ' + clock(o.cap)); }
    }
    openTool({
      title: o.title,
      xLabel: 'Close',
      body: '<div class="tm-d" id="tm-d" role="timer" aria-live="off">0:00</div><p class="tm-sub" id="tm-sub"></p>' +
        '<button class="btn tm-go" id="tm-go" data-act="tm-go" data-first>Start</button>' +
        '<div class="btn-row"><button class="btn quiet slim" data-act="tm-reset">Reset</button>' +
        (o.type ? '<button class="btn quiet slim" data-act="tm-type">Type it instead</button>' : '') + '</div>' + safetyBtn(),
      onMount: function () { paint(); if (st.t0) { tick(true); } },
      onClose: function () { clearInterval(iv); wk.stop(); },
      /* The safety card stops the clock and keeps the time so far */
      pause: function () { if (!st.t0) { return false; } st.acc = el(); st.t0 = null; tick(false); put(); return true; },
      go: function () {
        toolHint('');
        if (st.t0) { st.acc = el(); st.t0 = null; tick(false); }
        else {
          if (lim && el() >= lim) { shudder($('#tm-go')); toolHint('Press OK to save, or Reset to go again.'); return; }
          st.t0 = Date.now(); tick(true);
        }
        put(); paint();
      },
      reset: function () { st = { t0: null, acc: 0 }; hit = false; tick(false); put(); paint(); toolHint(''); },
      type: function () { if (o.type) { o.type(); } },
      onOk: function () {
        var secs = Math.round(el());
        if (o.noValue) { st = { t0: null, acc: 0 }; put(); return; }
        if (!secs) { shudder($('#tm-go')); toolHint('Press Start first, or X to leave it.'); return false; }
        st = { t0: null, acc: 0 }; put();
        o.onOk(secs);
      }
    });
  }

  /* ----- The safety card (6.4): fixed text, tap-to-call, and "stop and log it" ----- */
  function safetyBtn() {
    return '<button class="btn alert" data-act="not-right">' + ic('alert') + esc(P.safety.title) + '</button>';
  }
  function pauseSlots(tm) {
    var any = false;
    Object.keys(tm || {}).forEach(function (k) {
      var s = tm[k];
      if (!s || typeof s !== 'object' || typeof s.t0 !== 'number') { return; }
      /* The round timer stops its own clock. A start time still in its slot is left over from a crash, not time worked. */
      if (k === 'bag') { s.t0 = null; return; }
      s.acc = (typeof s.acc === 'number' ? s.acc : 0) + Math.max(0, (Date.now() - s.t0) / 1000); s.t0 = null; any = true;
    });
    return any;
  }
  /* Stops every clock on the screen that is open, keeping the time so far */
  function pauseAll() {
    var any = false, L;
    if (route.name === 'session') { L = logFor(route.iso); if (pauseSlots(L.timers)) { any = true; commit(route.iso); } }
    if (route.name === 'test' && pauseSlots(testRec(route.id).timers)) { any = true; setTest(route.id, function () {}); }
    return any;
  }
  var safetyPaused = false;
  function openSafety(paused) {
    var tel = state.settings.helpline, S = P.safety;
    safetyPaused = !!paused;
    openTool({
      title: S.title,
      xLabel: 'Close',
      okLabel: 'Stop and log it',
      body: '<div class="safety">' + (paused ? '<p class="status st-chemo">' + ic('pause', 16) + 'Timer paused</p>' : '') +
        S.items.map(function (it) { return '<p><strong>' + esc(it.lead) + '</strong> ' + esc(it.text) + '</p>'; }).join('') +
        '<p>' + esc(S.foot) + '</p>' +
        '<div class="calls"><a class="btn danger" href="tel:999">' + ic('phone') + 'Call 999</a>' +
        '<a class="btn ghost" href="tel:111">' + ic('phone') + 'Call 111</a>' +
        (tel ? '<a class="btn ghost" href="' + esc(telHref(tel)) + '">' + ic('phone') + '<span>Call chemo helpline<small>' + esc(tel) + '</small></span></a>'
          : '<div class="note"><div class="grow">No chemo helpline number is saved yet.</div><button class="btn slim ghost" data-act="help-add">Add the number</button></div>') +
        '</div></div>',
      onOk: function () { openStop(); return false; }
    });
    if (paused) { say('Timer paused.'); }
  }
  /* Stopping early keeps what the clocks had counted: rounds finished, and time pushed, held or stretched */
  function bankTimers(L) {
    var tm = L.timers || {}, bg = bagState(L), e = L.ex && L.ex['bag-rounds'], n;
    if (bg && Array.isArray(bg.done)) {
      n = bg.done.filter(function (x, i, a) { return x === Math.round(x) && x >= 1 && x <= 20 && a.indexOf(x) === i; }).length;
      if (n && e && e.sets[0] && !e.sets[0].done) { e.sets[0].r = n; e.sets[0].done = true; }
    }
    delete tm.bag;
    ['push', 'yoga'].forEach(function (k) {
      var sl = tm[k];
      if (sl && sl.acc >= 1 && L[k] && !L[k].secs) { L[k].secs = Math.round(sl.acc); }
      delete tm[k];
    });
    Object.keys(tm).forEach(function (k) {
      var m = /^(.+):(\d+)$/.exec(k), sl = tm[k], st = m && L.ex && L.ex[m[1]] && L.ex[m[1]].sets[+m[2]];
      if (st && sl && sl.acc >= 1 && !st.done && st.s != null) { st.s = Math.round(sl.acc); st.done = true; }
      if (m) { delete tm[k]; }
    });
  }
  function openStop() {
    var why = '';
    openTool({
      title: 'Stopped early',
      xLabel: 'Back to the safety card without logging',
      onX: function () { openSafety(safetyPaused); },
      okLabel: 'Log it',
      body: '<p class="field-l" id="st-l">What stopped you? <small>Optional</small></p><div class="chips" role="group" aria-labelledby="st-l">' +
        P.stopReasons.map(function (r) { return '<button class="chip" data-act="stop-why" data-v="' + r.id + '" aria-pressed="false">' + esc(r.label) + '</button>'; }).join('') + '</div>' +
        '<label for="tx">Anything to add? <small>Optional</small></label><textarea id="tx" class="short" maxlength="300"></textarea>' +
        '<p class="tag">' + ic('lock', 16) + 'Private. Only you can see this.</p>',
      pick: function (v) {
        why = why === v ? '' : v;
        $$('#tool [data-act="stop-why"]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.v === why)); });
      },
      onOk: function () { logStop(why, $('#tx').value.trim()); }
    });
  }
  function logStop(why, text) {
    var entry = { id: 's' + Date.now(), date: today(), time: timeNow(), iso: null, what: '', why: why, note: text }, L;
    if (route.name === 'session') {
      L = logFor(route.iso);
      bankTimers(L);
      /* A session that was already saved stays saved */
      if (L.status !== 'done') { L.status = 'stopped'; L.stoppedAt = Date.now(); }
      L.stop = { why: why, note: text };
      commit(route.iso);
      entry.iso = route.iso; entry.what = specOf(L).title;
      state.ui.focus = route.iso <= today() ? route.iso : today(); state.ui.focusOn = today();
    } else if (route.name === 'test') {
      setTest(route.id, function (t) { t.stop = { why: why, note: text, date: today() }; });
      entry.what = testDef(route.id).name;
    }
    state.safety.push(entry);
    if (state.safety.length > 60) { state.safety = state.safety.slice(-60); }
    state.ui.region = 'feel';
    save();
    flash('feel', 'Stopped and logged. Rest now. Log how you feel when you are ready.', 'ok', 'tick');
    /* Go to today once the tool has closed */
    T.afterPop = function () { go('#/'); };
  }

  /* ----- The Bag of Cancer round timer (6.3) -----
     Full screen. Rounds and rests follow the phase. A bell and a vibration
     mark each change, always with a change on screen as well. The place is
     kept if the timer is closed, and the clock stops while the app is hidden. */
  function bagState(L) { var b = L.timers && L.timers.bag; return b && typeof b === 'object' ? b : null; }
  function openRounds(iso) {
    var L = logFor(iso), b = specOf(L).blocks.filter(function (x) { return x.id === 'bag-rounds'; })[0];
    if (!b || !b.cfg) { return; }
    var cfg = b.cfg, RT = P.roundTimer, segs = [{ k: 'ready', secs: RT.ready }], n;
    for (n = 1; n <= cfg.rounds; n++) {
      segs.push({ k: 'work', n: n, secs: cfg.work });
      if (cfg.rest && n < cfg.rounds) { segs.push({ k: 'rest', n: n, secs: cfg.rest }); }
    }
    var st = { i: 0, acc: 0, t0: null, done: [], end: false }, raw = bagState(L);
    if (raw) {
      /* Saved place, checked on the way in. It always comes back paused. */
      st.i = clamp(Math.round(+raw.i) || 0, 0, segs.length);
      st.acc = typeof raw.acc === 'number' && raw.acc > 0 && segs[st.i] ? Math.min(raw.acc, segs[st.i].secs - 1) : 0;
      st.done = (Array.isArray(raw.done) ? raw.done : []).filter(function (x, i2, a) { return x === Math.round(x) && x >= 1 && x <= cfg.rounds && a.indexOf(x) === i2; });
      st.end = raw.end === true || st.i >= segs.length;
    }
    var iv = null, wk = waker(), warned = -1;
    function seg() { return segs[st.i]; }
    function el() { return st.acc + (st.t0 ? (Date.now() - st.t0) / 1000 : 0); }
    function pristine() { return !st.i && !st.acc && !st.t0 && !st.done.length && !st.end; }
    function put() {
      if (pristine()) { if (L.timers.bag) { delete L.timers.bag; commit(iso); } return; }
      L.timers.bag = { i: st.i, acc: st.acc, t0: st.t0, done: st.done.slice(), end: st.end };
      commit(iso);
    }
    function info(nn) { var r = b.rounds && b.rounds[nn - 1]; return r || { theme: 'Shadow boxing', what: 'Keep moving. Breathe out on every punch.' }; }
    function tick(on) { clearInterval(iv); iv = on ? setInterval(step, 200) : null; wk.set(on); audioHold(on); }
    function pulse() {
      var box = $('#rnd');
      if (!box) { return; }
      box.classList.remove('flash'); void box.offsetWidth; box.classList.add('flash');
    }
    /* Everything that changes when a round or a rest begins */
    function paintSeg() {
      var box = $('#rnd'), s = seg(), run = !!st.t0, r, nx;
      if (!box) { return; }
      if (st.end || !s) { paintEnd(); return; }
      box.hidden = false; $('#rnd-end').hidden = true; $('#rnd-ctl').hidden = false; $('#rnd-more').hidden = false;
      box.dataset.seg = s.k;
      box.classList.toggle('paused', !run && !pristine());
      if (s.k === 'work') {
        r = info(s.n);
        $('#rnd-phase').innerHTML = ic('glove', 22) + 'Round ' + s.n + ' of ' + cfg.rounds;
        $('#rnd-theme').textContent = r.theme; $('#rnd-what').textContent = r.what;
      } else if (s.k === 'rest') {
        nx = info(s.n + 1);
        $('#rnd-phase').innerHTML = ic('moon', 22) + 'Rest';
        $('#rnd-theme').textContent = 'Breathe'; $('#rnd-what').textContent = 'Next: round ' + (s.n + 1) + ', ' + nx.theme + '. ' + nx.what;
      } else {
        nx = info(1);
        $('#rnd-phase').innerHTML = ic('timer', 22) + 'Get ready';
        $('#rnd-theme').textContent = cfg.shadow ? 'Hands up' : 'Gloves up'; $('#rnd-what').textContent = 'First: round 1, ' + nx.theme + '. ' + nx.what;
      }
      $('#rnd-go').innerHTML = run ? ic('pause', 26) + 'Pause' : ic('play', 26) + (pristine() ? 'Start' : 'Carry on');
      $('#rnd-go').classList.toggle('running', run);
      $('#rnd-skip').innerHTML = ic('next', 20) + (s.k === 'work' ? 'Skip this round' : s.k === 'rest' ? 'Skip the rest' : 'Skip the countdown');
      $('#tool [data-act="tool-ok"]').textContent = pristine() ? 'Close' : 'End early';
      paintTime();
    }
    function paintTime() {
      var s = seg(), left, cue = $('#rnd-cue'), text, warn = false;
      if (!s || st.end || !cue) { return; }
      left = Math.max(0, s.secs - el());
      setText($('#rnd-time'), clock(Math.ceil(left)));
      if (!st.t0 && !pristine()) { text = ic('pause', 20) + 'Paused'; }
      else if (s.k !== 'ready' && s.secs > RT.warn + 5 && left <= RT.warn) { warn = true; text = ic('bell', 20) + (s.k === 'work' ? RT.warn + ' seconds left' : 'Round ' + (s.n + 1) + ' in ' + RT.warn + ' seconds'); }
      /* The bell is over in a moment, so the change stays written up for the first few seconds */
      else if (st.t0 && s.k !== 'ready' && s.secs - left < 5) { text = ic('bell', 20) + (s.k === 'work' ? 'Round ' + s.n + ': go' : 'Rest'); }
      else { text = ''; }
      if (cue.dataset.t !== text) { cue.dataset.t = text; cue.innerHTML = text; $('#rnd').classList.toggle('warn', warn && !!st.t0); }
    }
    function paintEnd() {
      var nDone = st.done.length, all = nDone >= cfg.rounds;
      $('#rnd').hidden = true; $('#rnd-ctl').hidden = true; $('#rnd-more').hidden = true;
      var e = $('#rnd-end');
      e.hidden = false;
      e.innerHTML = '<p class="rnd-phase">' + ic('bell', 22) + (all ? 'Final bell' : 'Ended early') + '</p>' +
        '<p class="rnd-time" aria-hidden="true">' + nDone + '</p>' +
        '<p class="rnd-theme" id="rnd-sum">Rounds done: ' + nDone + '.' + (nDone ? ' ' + esc(P.text.endRounds) : '') + '</p>' +
        '<p class="rnd-what">' + (nDone ? 'Press the button below to log ' + (nDone === 1 ? 'it' : 'them') + '.' : 'Nothing to log yet.') + '</p>' +
        '<div class="btn-row">' + (all ? '' : '<button class="btn quiet slim" data-act="rt-back">Back to the rounds</button>') +
        '<button class="btn quiet slim" data-act="rt-again">Start again</button></div>';
      $('#tool [data-act="tool-ok"]').textContent = nDone ? 'Log ' + nDone + (nDone === 1 ? ' round' : ' rounds') : 'OK';
    }
    /* Move into the next round or rest. Sounds only when the clock is running. */
    function enter(sound) {
      var s = seg(), r;
      warned = -1;
      if (!s) { finish(sound); return; }
      if (sound) {
        if (s.k === 'work') { bell(1); buzz([400]); } else { bell(2); buzz([200, 120, 200]); }
        pulse();
      }
      paintSeg();
      if (s.k === 'work') { r = info(s.n); say('Round ' + s.n + ' of ' + cfg.rounds + '. ' + r.theme + '. ' + r.what); }
      else if (s.k === 'rest') { say('Rest. ' + dur(s.secs) + '. Next: round ' + (s.n + 1) + ', ' + info(s.n + 1).theme + '.'); }
    }
    function finish(sound) {
      st.end = true; st.t0 = null; st.acc = 0;
      tick(false);
      if (sound) { bell(3); buzz([300, 150, 300, 150, 600]); }
      put(); paintEnd();
      /* The summary takes the focus, so it is read from there */
      var sum = $('#rnd-sum'); if (sum) { sum.tabIndex = -1; sum.focus({ preventScroll: true }); }
    }
    function step() {
      var s = seg(), left;
      if (!s || !st.t0) { return; }
      left = s.secs - el();
      if (left <= 0) {
        if (s.k === 'work' && st.done.indexOf(s.n) < 0) { st.done.push(s.n); }
        st.i++; st.acc = 0; st.t0 = Date.now();
        enter(true);
        if (!st.end) { put(); }
        return;
      }
      if (s.k !== 'ready' && s.secs > RT.warn + 5 && left <= RT.warn && warned !== st.i) {
        warned = st.i;
        clack(); buzz([90, 80, 90]);
        say(s.k === 'work' ? RT.warn + ' seconds left.' : 'Round ' + (s.n + 1) + ' in ' + RT.warn + ' seconds.');
      }
      paintTime();
    }
    function pause(why) {
      if (!st.t0) { return false; }
      st.acc = el(); st.t0 = null;
      tick(false); put(); paintSeg();
      say(why || 'Paused.');
      return true;
    }
    function hidden() { if (document.hidden) { pause('Paused while the app was hidden.'); } }
    /* Full screen on a big screen: the panel fills the window, and the browser's own full screen is asked for where it exists */
    function setFull(on) {
      var host = $('#tool'), b = $('#rnd-full'), de = document.documentElement;
      host.classList.toggle('full', on);
      if (b) { b.lastChild.textContent = on ? 'Leave full screen' : 'Full screen'; }
      /* Older Safari has its own names for these, and does not hand back a promise */
      try {
        var rq = de.requestFullscreen || de.webkitRequestFullscreen, ex = document.exitFullscreen || document.webkitExitFullscreen, pr = null;
        if (on && rq && !fsEl()) { pr = rq.call(de); }
        if (!on && fsEl() && ex) { pr = ex.call(document); }
        if (pr && pr.catch) { pr.catch(function () { /* the panel still fills the window */ }); }
      } catch (e) { /* fine */ }
      say(on ? 'Full screen.' : 'Back to the panel.');
    }
    function fsEl() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
    function fsChange() { if (!fsEl() && $('#tool').classList.contains('full')) { setFull(false); } }
    openTool({
      title: cfg.shadow ? 'Shadow boxing rounds' : 'Bag of Cancer rounds',
      cls: 'tool-rounds',
      xLabel: 'Close',
      okLabel: 'End early',
      body: '<div class="rnd" id="rnd" data-seg="ready"><p class="rnd-phase" id="rnd-phase"></p><p class="rnd-theme" id="rnd-theme"></p><p class="rnd-what" id="rnd-what"></p>' +
        '<div class="rnd-time" id="rnd-time" role="timer" aria-live="off">0:00</div><p class="rnd-cue" id="rnd-cue" data-t=""></p></div>' +
        '<div class="rnd rnd-end" id="rnd-end" data-seg="end" hidden></div>' +
        '<div class="rnd-ctl" id="rnd-ctl"><button class="btn tm-go" id="rnd-go" data-act="rt-go" data-first>Start</button></div>' +
        safetyBtn() +
        '<div class="rnd-ctl" id="rnd-more"><button class="btn quiet" id="rnd-skip" data-act="rt-skip">Skip</button>' +
        '<button class="switch" role="switch" data-act="rt-sound" id="rnd-sound" aria-checked="' + !!state.settings.sound + '"><span class="sl">Bell sound<small>The screen shows every change as well.</small></span><span class="so">' + (state.settings.sound ? 'On' : 'Off') + '</span><span class="sw"></span></button>' +
        (navigator.wakeLock ? '' : '<p class="muted small">This phone may dim its screen. Tap the screen now and then to keep it awake.</p>') +
        '<p class="muted small big-only">Space pauses and carries on. Esc closes and keeps your place.</p>' +
        '</div>' +
        '<button class="btn quiet slim big-only" id="rnd-full" data-act="rt-full">' + ic('grid', 20) + 'Full screen</button>',
      onMount: function () { document.addEventListener('visibilitychange', hidden); document.addEventListener('fullscreenchange', fsChange); document.addEventListener('webkitfullscreenchange', fsChange); paintSeg(); },
      /* Space pauses and carries on, as on a video. A button that has the focus still gets its own Space. */
      onKey: function (e) {
        if (e.key !== ' ' && e.code !== 'Space') { return false; }
        if (st.end || (e.target.closest && e.target.closest('button, a, input, textarea'))) { return false; }
        if (e.repeat) { return true; }
        tool.go();
        return true;
      },
      full: function () { setFull(!$('#tool').classList.contains('full')); },
      onClose: function () {
        document.removeEventListener('visibilitychange', hidden);
        document.removeEventListener('fullscreenchange', fsChange);
        document.removeEventListener('webkitfullscreenchange', fsChange);
        if ($('#tool').classList.contains('full')) { $('#tool').classList.remove('full'); }
        try {
          var ex2 = document.exitFullscreen || document.webkitExitFullscreen, pr2 = fsEl() && ex2 ? ex2.call(document) : null;
          if (pr2 && pr2.catch) { pr2.catch(function () { /* fine */ }); }
        } catch (e) { /* fine */ }
        if (st.t0) { st.acc = el(); st.t0 = null; put(); }
        clearInterval(iv); wk.stop(); audioHold(false);
      },
      pause: function () { return pause('Paused.'); },
      go: function () {
        toolHint('');
        if (st.end) { return; }
        if (st.t0) { pause('Paused.'); return; }
        audio();
        st.t0 = Date.now();
        tick(true); put(); paintSeg();
        say(seg().k === 'ready' ? 'Get ready. Round 1 in ' + Math.ceil(seg().secs - st.acc) + ' seconds.' : 'Carrying on.');
      },
      skip: function () {
        var s = seg(), run = !!st.t0;
        if (!s || st.end) { return; }
        st.i++; st.acc = 0; st.t0 = run ? Date.now() : null;
        enter(run);
        if (!st.end) { put(); if (!run) { say(seg().k === 'work' ? 'Skipped. Round ' + seg().n + ' is next. Paused.' : 'Skipped. Rest is next. Paused.'); } }
        var f = st.end ? $('#rnd-sum') : $('#rnd-skip'); if (f) { f.focus({ preventScroll: true }); }
      },
      sound: function () {
        state.settings.sound = !state.settings.sound; save();
        var sw = $('#rnd-sound');
        sw.setAttribute('aria-checked', String(state.settings.sound));
        $('.so', sw).textContent = state.settings.sound ? 'On' : 'Off';
        if (state.settings.sound) { bell(1); }
      },
      back: function () {
        st.end = false;
        if (!seg()) { st.i = segs.length - 1; }
        put(); paintSeg();
        say('Back to the rounds. Paused.');
        $('#rnd-go').focus({ preventScroll: true });
      },
      again: function () {
        st = { i: 0, acc: 0, t0: null, done: [], end: false }; warned = -1;
        put(); paintSeg();
        say('Ready to start again.');
        $('#rnd-go').focus({ preventScroll: true });
      },
      onOk: function () {
        var e = L.ex['bag-rounds'], nDone = st.done.length;
        if (pristine()) { return; }
        if (!st.end) {
          /* End early: stop the clock and show what was done before anything is logged */
          if (st.t0) { st.acc = el(); st.t0 = null; }
          st.end = true;
          tick(false); put(); paintEnd();
          say('Ended early.');
          var sum = $('#rnd-sum'); if (sum) { sum.tabIndex = -1; sum.focus({ preventScroll: true }); }
          return false;
        }
        if (nDone && e && e.sets[0]) { e.sets[0].r = nDone; e.sets[0].done = true; T.openEx = 'bag-rounds'; }
        st = { i: 0, acc: 0, t0: null, done: [], end: false };
        delete L.timers.bag;
        if (nDone || state.sessions[iso]) { commit(iso); }
        if (nDone) { flash('rounds', nDone + (nDone === 1 ? ' round' : ' rounds') + ' logged.'); }
      }
    });
  }

  /* ================= Today screen ================= */
  function ensureFocus() {
    var t = today(), r = range();
    if (!state.ui.focus || state.ui.focusOn !== t || !isIso(state.ui.focus)) { state.ui.focus = t; state.ui.focusOn = t; }
    state.ui.focus = state.ui.focus < r.lo ? r.lo : state.ui.focus > r.hi ? r.hi : state.ui.focus;
  }
  /* MacBook and wider: the diary and History sit on the left, the four regions side by side on the right.
     Measured in em so that larger text falls back to the single column. Matches the CSS. */
  var WIDE = window.matchMedia ? window.matchMedia('(min-width: 68.75em)') : null;
  function wide() { return !!(WIDE && WIDE.matches); }
  var REGIONS = [
    { id: 'session', name: 'Session', icon: 'dumbbell' },
    { id: 'feel', name: 'How I feel', icon: 'smile' },
    { id: 'progress', name: 'Progress', icon: 'chart' },
    { id: 'supporters', name: 'Supporters', icon: 'heart' }
  ];

  function viewToday() {
    ensureFocus();
    var h = '<h2 class="vh" tabindex="-1">Today</h2>';
    if (state.ui.pretend) {
      h += '<div class="note warn banner">' + ic('info', 20) + '<div class="grow">Testing: the app is pretending today is ' + esc(fmtLong(state.ui.pretend)) + '.</div><button class="btn slim ghost" data-act="pretend-off">Back to real today</button></div>';
    }
    if (!storageOk) {
      h += '<div class="note warn banner">' + ic('info', 20) + '<div class="grow">This browser is not letting the app save. Anything you log will be lost when you close it. Check you are not in private browsing.</div></div>';
    }
    var W = wide();
    var nav = '<div class="diary-nav"><button class="btn quiet" data-act="step" data-n="-1" id="nav-prev">' + ic('chevL', 20) + '<span>Earlier</span></button>' +
      '<button class="btn quiet" data-act="goto-today">Today</button>' +
      '<button class="btn quiet" data-act="step" data-n="1" id="nav-next"><span>Later</span>' + ic('chevR', 20) + '</button></div>';
    h += '<div class="today"><section class="pane-l" aria-label="Training diary"><div class="diary-bar"><p class="wk" id="wk"></p>' +
      /* On a wide screen the days and History are both on show, so there is nothing to switch */
      (W ? '' : '<div class="seg" role="group" aria-label="Diary view">' +
        '<button data-act="view" data-v="diary" aria-pressed="' + (state.ui.view === 'diary') + '">Days</button>' +
        '<button data-act="view" data-v="history" aria-pressed="' + (state.ui.view === 'history') + '">' + ic('grid', 18) + 'History</button></div>') + '</div>' +
      (W ? '<div id="diary" tabindex="-1"></div>' + nav + '<div id="histbar"></div><div id="hist2" tabindex="-1" role="group" aria-label="History"></div>'
        : '<div id="histbar"></div><div id="diary" tabindex="-1"></div>' + nav) + '</section>';
    var regs = REGIONS.map(function (r) {
      var open = W || state.ui.region === r.id;
      var inner = '<span class="ri">' + ic(r.icon, 22) + '</span><span class="rg"><span class="rt" id="rt-' + r.id + '">' + r.name + '</span>' +
        '<span class="slice" id="sl-' + r.id + '"></span></span>';
      return '<section class="region' + (open ? ' open' : '') + '" id="rg-' + r.id + '" aria-labelledby="rt-' + r.id + '">' +
        (W ? '<h3 class="region-h" tabindex="-1"><span class="region-hd">' + inner + '</span></h3>'
          : '<h3 class="region-h"><button data-act="region" data-r="' + r.id + '" aria-expanded="' + open + '" aria-controls="rb-' + r.id + '">' + inner + '<span class="chev">' + ic('chevD', 20) + '</span></button></h3>') +
        '<div class="region-body" id="rb-' + r.id + '"><div class="region-in"><div class="region-pad" id="rp-' + r.id + '"></div></div></div></section>';
    });
    /* Wide: two columns, read down each one. Session and How I feel, then Progress and Supporters. */
    h += '<div class="stack" id="stack">' + (W ? '<div class="col">' + regs[0] + regs[1] + '</div><div class="col">' + regs[2] + regs[3] + '</div>' : regs.join('')) + '</div></div>';
    return h;
  }
  function afterToday() {
    paintDiary();
    REGIONS.forEach(function (r) { paintRegion(r.id); });
    paintSlices();
    bindDiary();
  }

  /* ----- Bifocal diary: today full size in the middle, narrow strips either side ----- */
  function sideCount() {
    var w = ($('#diary') || document.body).clientWidth || 328;
    var rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    return clamp(Math.floor((w - 8.25 * rem) / (3 * rem + 6) / 2), 0, 5);
  }
  function stripHtml(iso) {
    var r = range();
    if (iso < r.lo || iso > r.hi) { return '<span class="strip" aria-hidden="true"></span>'; }
    var p = dayPlan(iso), st = dayStatus(p), d = toDate(iso);
    return '<button class="day strip st-' + st + (iso === today() ? ' is-today' : '') + '" data-act="focus" data-iso="' + iso + '">' +
      '<span class="dw">' + WD3[p.dow] + '</span> <span class="dn">' + d.getUTCDate() + '</span> ' +
      '<span class="vh">' + MO[d.getUTCMonth()] + '. ' + esc(p.title) + '. ' + STATUS_WORD[st] + '.' + (iso === today() ? ' Today.' : '') + '</span>' +
      '<span class="di">' + ic(statusIcon(p, st), 20) + '</span><span class="bar"></span></button>';
  }
  function focusHtml(iso) {
    var p = dayPlan(iso), st = dayStatus(p), d = toDate(iso), isT = iso === today();
    return '<button class="day focus-day st-' + st + (isT ? ' is-today' : '') + '" data-act="region" data-r="session" data-fd="1">' +
      '<span class="dw">' + (isT ? 'Today<span class="vh">, ' + WD[p.dow] + '</span>' : WD[p.dow]) + '</span> <span class="dn">' + d.getUTCDate() + '</span> <span class="dm">' + MO3[d.getUTCMonth()] + '</span> ' +
      '<span class="dt"><span class="di">' + ic(statusIcon(p, st), 18) + '</span>' + esc(p.short) + '</span> ' +
      '<span class="ds">' + statusPill(p, st) + '</span><span class="vh">. Show the session.</span><span class="bar"></span></button>';
  }
  function historyHtml() {
    var f = state.ui.focus, n = state.ui.histN, t = today(), r = range();
    var end = addDays(f, 6 - dow(f)), start = addDays(end, -(n - 1)), i, iso, p, st, cells = '';
    for (i = 0; i < n; i++) {
      iso = addDays(start, i);
      if (iso < r.lo || iso > r.hi) { cells += '<span class="cell out" aria-hidden="true"><span class="dn">' + toDate(iso).getUTCDate() + '</span></span>'; continue; }
      p = dayPlan(iso); st = dayStatus(p);
      cells += '<button class="cell st-' + st + (iso === t ? ' is-today' : '') + (iso === f ? ' is-focus' : '') + '" data-act="focus" data-iso="' + iso + '" aria-pressed="' + (iso === f) + '"' + (iso === f ? '' : ' tabindex="-1"') + '>' +
        '<span class="vh">' + WD[p.dow] + '</span> <span class="dn">' + toDate(iso).getUTCDate() + '</span> <span class="vh">' + MO[toDate(iso).getUTCMonth()] + '. ' + esc(p.title) + '. ' + STATUS_WORD[st] + '.' + (iso === t ? ' Today.' : '') + '</span>' +
        '<span class="di">' + ic(statusIcon(p, st), 18) + '</span><span class="bar"></span></button>';
    }
    return '<div class="hist"><div class="hist-head" aria-hidden="true">' + WD3.map(function (w) { return '<span>' + w + '</span>'; }).join('') + '</div><div class="hist-grid">' + cells + '</div></div>';
  }
  function paintDiary(dir) {
    var host = $('#diary');
    if (!host) { return; }
    var W = wide(), h2 = $('#hist2'), had2 = !!h2 && h2.contains(document.activeElement);
    var f = state.ui.focus, hadFocus = host.contains(document.activeElement), hist = !W && state.ui.view === 'history', i, n, h = '';
    if (hist) { h = historyHtml(); }
    else {
      n = sideCount();
      for (i = -n; i < 0; i++) { h += stripHtml(addDays(f, i)); }
      h += focusHtml(f);
      for (i = 1; i <= n; i++) { h += stripHtml(addDays(f, i)); }
      h = '<div class="bifocal">' + h + '</div>';
    }
    host.innerHTML = h;
    host.style.touchAction = hist ? 'pan-y' : 'none';
    /* Browsers that know pan-down scroll the page themselves; the rest ignore this line and keep 'none' */
    if (!hist) { host.style.touchAction = 'pan-down'; }
    if (dir && host.firstChild) { host.firstChild.classList.add(dir > 0 ? 'slide-l' : 'slide-r'); }
    var p = dayPlan(f);
    $('#wk').textContent = p.week != null ? 'Week ' + p.week + (p.repeat ? ', again' : '') + ' · ' + P.phases[p.phase].name : (p.kind === 'before' ? 'Starts ' + fmtDay(P.start) : 'Plan finished');
    if (h2) {
      h2.innerHTML = historyHtml();
      if (had2) { ($('.cell.is-focus', h2) || h2).focus({ preventScroll: true }); }
    }
    $('#histbar').innerHTML = hist || W ? '<div class="diary-bar"><p class="wk">' + esc(histRangeText()) + '</p><div class="seg" role="group" aria-label="Days shown">' + [7, 14, 21].map(function (k) {
      return '<button data-act="histn" data-n="' + k + '" aria-pressed="' + (state.ui.histN === k) + '" aria-label="' + k + ' days">' + k + '</button>';
    }).join('') + '</div></div>' : '';
    $$('[data-act="view"]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.v === state.ui.view)); });
    $('#nav-prev').setAttribute('aria-label', hist ? 'Earlier week' : 'Earlier day');
    $('#nav-next').setAttribute('aria-label', hist ? 'Later week' : 'Later day');
    if (hadFocus) {
      var target = hist ? $('.cell.is-focus', host) : $('.focus-day', host);
      (target || host).focus({ preventScroll: true });
    }
  }
  function histRangeText() {
    var f = state.ui.focus, end = addDays(f, 6 - dow(f)), start = addDays(end, -(state.ui.histN - 1));
    return fmtDay(start).slice(4) + ' to ' + fmtDay(end).slice(4);
  }
  function setFocusDay(iso, dir) {
    var r = range();
    if (iso < r.lo || iso > r.hi || iso === state.ui.focus) { shudder($('#diary').firstChild); say(iso === state.ui.focus ? 'That is as far as the plan goes.' : 'That day is outside the plan.'); return false; }
    dir = dir || (iso > state.ui.focus ? 1 : -1);
    state.ui.focus = iso; state.ui.focusOn = today();
    T.msg = null; T.dayOpen = false; T.reason = '';
    if (T.confirm === 'cancel') { T.confirm = null; }
    save();
    paintDiary(dir); paintRegion('session'); paintSlices();
    var p = dayPlan(iso);
    say(fmtLong(iso) + '. ' + p.title + '. ' + STATUS_WORD[dayStatus(p)] + '.');
    return true;
  }
  function stepDay(n) {
    var r = range(), step = !wide() && state.ui.view === 'history' ? n * 7 : n, to = addDays(state.ui.focus, step);
    to = to < r.lo ? r.lo : to > r.hi ? r.hi : to;
    return setFocusDay(to, n);
  }
  function stepDayKey(n, from) {
    /* Inside the Change this day box the arrows do nothing, so a half made choice is never thrown away */
    if (from && from.closest && from.closest('#daybox')) { return; }
    var a = document.activeElement, had = !!a && a !== document.body, key = keyOf(a), r = range(), to = addDays(state.ui.focus, n);
    setFocusDay(to < r.lo ? r.lo : to > r.hi ? r.hi : to, n);
    /* If the thing that had the focus was redrawn, find it again, or fall back to the day */
    if (had && document.activeElement === document.body && !focusKey(key)) { ($('#diary .focus-day') || $('#diary .cell.is-focus') || $('#diary')).focus({ preventScroll: true }); }
  }
  function setView(v) {
    if (state.ui.view === v || wide()) { return; }
    state.ui.view = v; save();
    paintDiary();
    say(v === 'history' ? 'History view.' : 'Days view.');
  }
  function bindDiary() {
    var host = $('#diary'), d = null, dragged = false, wheelAcc = 0, wheelAt = 0;
    if (!host) { return; }
    host.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) { return; }
      d = { x: e.clientX, y: e.clientY, ly: e.clientY, ax: null, id: e.pointerId, touch: e.pointerType !== 'mouse' };
      dragged = false;
    });
    host.addEventListener('pointermove', function (e) {
      if (!d || e.pointerId !== d.id) { return; }
      var dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (!d.ax) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) { return; }
        d.ax = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
        dragged = true;
        try { host.setPointerCapture(d.id); } catch (err) { /* fine */ }
      }
      if (d.ax === 'x') {
        if (host.firstChild && !reduced()) { host.firstChild.style.transform = 'translateX(' + (dx * 0.5) + 'px)'; }
      } else {
        /* Pull down on the days, from the top of the page, to open History. History itself scrolls as normal. */
        var days = wide() || state.ui.view === 'diary';
        if (!wide() && state.ui.view === 'diary' && dy > 64 && window.scrollY <= 0) { d = null; setView('history'); return; }
        if (d.touch && days && !(host.style.touchAction === 'pan-down' && e.clientY < d.ly)) { window.scrollBy(0, d.ly - e.clientY); }
        d.ly = e.clientY;
      }
    });
    function end(e) {
      if (!d || e.pointerId !== d.id) { return; }
      var dx = e.clientX - d.x, was = d;
      d = null;
      if (was.ax === 'x' && e.type === 'pointerup' && Math.abs(dx) > 24) {
        var steps = !wide() && state.ui.view === 'history' ? 1 : Math.max(1, Math.round(Math.abs(dx) / 54));
        if (!stepDay(dx < 0 ? steps : -steps) && host.firstChild) { host.firstChild.style.transform = ''; }
      } else if (host.firstChild) { host.firstChild.style.transform = ''; }
    }
    host.addEventListener('pointerup', end);
    host.addEventListener('pointercancel', end);
    host.addEventListener('click', function (e) { if (dragged) { e.stopPropagation(); e.preventDefault(); dragged = false; } }, true);
    host.addEventListener('wheel', function (e) {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) { return; }
      e.preventDefault();
      var now = Date.now();
      if (now - wheelAt > 400) { wheelAcc = 0; }
      wheelAt = now; wheelAcc += e.deltaX;
      if (Math.abs(wheelAcc) > 60) { stepDay(wheelAcc > 0 ? 1 : -1); wheelAcc = 0; }
    }, { passive: false });
    function keys(e, hist) {
      var n = 0;
      if (e.ctrlKey || e.metaKey || e.altKey) { return; }
      if (e.key === 'ArrowLeft') { n = -1; } else if (e.key === 'ArrowRight') { n = 1; }
      else if (hist && e.key === 'ArrowUp') { n = -7; } else if (hist && e.key === 'ArrowDown') { n = 7; }
      else if (e.key === 'Home') { e.preventDefault(); e.stopPropagation(); setFocusDay(today()); return; }
      if (!n) { return; }
      e.preventDefault(); e.stopPropagation();
      var r = range(), to = addDays(state.ui.focus, n);
      setFocusDay(to < r.lo ? r.lo : to > r.hi ? r.hi : to, n);
    }
    host.addEventListener('keydown', function (e) { keys(e, !wide() && state.ui.view === 'history'); });
    /* On a wide screen the History grid sits under the days, with its own up and down */
    var h2 = $('#hist2');
    if (h2) { h2.addEventListener('keydown', function (e) { keys(e, true); }); }
  }

  /* ----- The four regions ----- */
  function paintRegion(id) {
    var host = $('#rp-' + id);
    if (!host) { return; }
    var key = host.contains(document.activeElement) ? keyOf(document.activeElement) : null;
    host.innerHTML = id === 'session' ? regionSession() : id === 'feel' ? regionFeel() : id === 'progress' ? regionProgress() : regionSupporters();
    stagger(host); countUp(host); fillRings(host); watchLasers();
    if (key) { focusKey(key, host); }
  }
  function paintSlices() {
    var t = today(), p = dayPlan(t), st = dayStatus(p), wc = weekCounts(t);
    var todays = state.diary.filter(function (e) { return e.date === t; });
    var last = todays[todays.length - 1];
    var set = function (id, html) { var el = $('#sl-' + id); if (el) { el.innerHTML = html; } };
    set('session', esc(p.short) + ' · ' + STATUS_WORD[st]);
    set('feel', last ? face(last.feeling, 20) + FEEL[last.feeling - 1] : 'Not logged today');
    set('progress', wc.done + ' of ' + wc.planned + ' this week');
    set('supporters', 'No comments yet');
  }
  function openRegion(id) {
    if (wide()) {
      /* All four are on show already: just go to it */
      state.ui.region = id; save();
      var hd = $('#rg-' + id + ' .region-h');
      if (hd) { hd.focus(); }
      return;
    }
    state.ui.region = id; save();
    REGIONS.forEach(function (r) {
      var sec = $('#rg-' + r.id), on = r.id === id;
      if (!sec) { return; }
      sec.classList.toggle('open', on);
      $('.region-h button', sec).setAttribute('aria-expanded', String(on));
    });
    paintRegion(id);
    var sec = $('#rg-' + id);
    setTimeout(function () {
      var top = sec.getBoundingClientRect().top;
      if (top < 0 || top > window.innerHeight * 0.6) { sec.scrollIntoView({ block: 'start', behavior: reduced() ? 'auto' : 'smooth' }); }
    }, reduced() ? 0 : 260);
  }

  function miniList(spec, iso) {
    var rows = '';
    spec.blocks.forEach(function (b) {
      if (b.t !== 'ex') { return; }
      var kg = b.mode === 'db' ? (function () { var v = nextKg(b.id, iso, lastEx(b.id, iso)); return v != null ? ' · ' + num(v) + ' kg' : ''; })() : '';
      rows += '<li data-sid="mini:' + iso + ':' + b.id + '"><span>' + esc(b.name) + '</span><span>' + esc(targetText(b)) + kg + '</span></li>';
    });
    return rows ? '<ul class="mini">' + rows + '</ul>' : '';
  }
  function repaintToday() { paintDiary(); paintRegion('session'); paintSlices(); }
  function regionSession() {
    var iso = state.ui.focus, t = today(), p = dayPlan(iso), st = dayStatus(p), log = state.sessions[iso];
    var isT = iso === t, future = iso > t, h = '', body = '', btn = '';
    if (T.msg && T.msg.r === 'session') { h += mnote(T.msg.kind || 'ok', esc(T.msg.text)); }
    var offer = repeatOffer();
    if (offer) { h += offerHtml(offer); }
    var near = state.plan.chemo.filter(function (c) { var g = diffDays(P.race, c); return g >= 0 && g <= 7 && !state.plan.ack[c] && c >= t; });
    var nearNote = '';
    if (near.length) {
      nearNote = '<div class="note warn">' + ic('info', 20) + '<div class="grow">' + esc(P.text.chemoNearRace) + ' <span class="small">(' + near.map(fmtDay).join(', ') + ')</span></div><button class="btn slim ghost" data-act="ack-chemo">Got it</button></div>';
    }
    var spec = LOGGABLE[p.kind] && p.kind !== 'chemo' ? (log ? specOf(log) : specFor(p.kind, p.phase, p.mins, p.easy)) : null;
    /* A logged day shows the week and the minutes it was logged with, even if the plan has moved since */
    var wkN = log && log.week != null ? log.week : p.week, mins = log && log.mins ? log.mins : p.mins;
    var eyebrow = (isT ? 'Today' : fmtDay(iso)) + (wkN != null ? ' · Week ' + wkN + (p.repeat && wkN === p.week ? ', again' : '') : '');
    var meta = p.when;

    if (p.kind === 'before') {
      var togo = diffDays(P.start, iso);
      body = '<p>The plan starts on ' + esc(fmtLong(P.start)) + ' with the Start Line test.' + (isT ? ' ' + (togo === 1 ? 'That is tomorrow.' : 'That is in ' + togo + ' days.') : '') + '</p>';
      btn = '<a class="btn ghost" href="#/test/start">' + ic('clip') + (state.tests.start ? 'Open the Start Line test' : 'Look at the Start Line test') + '</a>';
    } else if (p.kind === 'after') {
      body = '<p>Race day has been and gone. Nothing more is planned.</p>';
    } else if (p.kind === 'test') {
      body = '<p>Weight, arms, press-ups, five 10-rep weights, plank, band push stroke and one bag round. Your starting weights come from this.</p>';
      btn = future ? '' : '<a class="btn" href="#/test/' + p.test + '">' + ic('clip') + (testSaved(p.test) ? 'Open the results' : state.tests[p.test] ? 'Carry on with the test' : 'Start the test') + '</a>';
    } else if (p.kind === 'chemo') {
      var yg = !log || log.kind === 'yoga';
      body = '<p>' + esc(P.text.chemo) + '</p>' + (log && log.status === 'done' ? '<p class="status st-done">' + ic('tick', 16) + (yg ? 'Yoga logged' : 'Session logged') + '</p>' : '');
      btn = future && !log ? '' : '<a class="btn ghost" href="#/session/' + iso + '">' + ic(yg ? 'leaf' : KIND_ICON[log.kind]) + (log ? (yg ? 'Open the yoga log' : 'Open the log') : 'Start 20 min yoga') + '</a>';
    } else if (p.kind === 'rest' || p.kind === 'off') {
      body = '<p>' + esc(p.kind === 'off' ? p.note : 'Rest day. Nothing planned.') + '</p>' + (p.weekNote ? '<p class="muted">' + esc(p.weekNote) + '</p>' : '');
    } else {
      if (p.kind === 'yoga') { body += '<p>Optional. 20 minutes of yoga or mobility, with a timer and a note.</p>'; }
      if (p.kind === 'race') { body += '<p>Race day. 26.2 miles, sharing the push with Steve.</p>'; }
      if (spec && spec.guide) { body += '<p><strong>' + esc(spec.guide) + '</strong></p>'; }
      if (p.kind === 'long' || p.kind === 'easy') {
        body += '<p><strong>' + esc(mins) + ' min.</strong> ' + esc(P.text.long) + '</p>';
        if (log ? log.longNote : p.longNote) { body += '<p>' + esc(log ? log.longNote : p.longNote) + '</p>'; }
        if (p.kind === 'long' && wkN >= P.text.fuelFromWeek) { body += '<p>' + esc(P.text.fuel) + '</p>'; }
      }
      if (spec && spec.line) { body += '<p>' + esc(spec.line) + '</p>'; }
      if (spec && spec.note) { body += '<p>' + esc(spec.note) + '</p>'; }
      if (p.note) { body += '<p class="muted">' + esc(p.note) + '</p>'; }
      if (p.away) { body += '<p class="muted">Away day.</p>'; }
      if (p.cancelled) { body += '<p class="muted">Cancelled' + (p.cancelled.reason ? ': ' + esc(cancelWord(p.cancelled.reason).toLowerCase()) : '') + '. ' + esc(P.text.cancelled) + '</p>'; }
      if (log && log.status === 'stopped') { body += '<p class="muted">Stopped early' + (log.stop && log.stop.why ? ': ' + esc(stopWord(log.stop.why).toLowerCase()) : '') + '. What you did is saved.</p>'; }
      if (spec && !p.cancelled) { body += miniList(spec, iso); }
      if (p.cancelled && !log) { btn = ''; }
      else if (future && !log) { body += '<p class="muted">Planned for ' + esc(fmtLong(iso)) + '. You can log it on the day.</p>'; }
      else {
        btn = '<a class="btn" href="#/session/' + iso + '">' + ic(KIND_ICON[p.kind]) +
          (st === 'done' || st === 'stopped' || st === 'cancelled' ? 'Open the log' : st === 'progress' ? 'Carry on' : isT ? (p.kind === 'yoga' ? 'Start yoga' : 'Start session') : 'Log this session') + '</a>';
      }
    }
    var easyTag = p.easy && !p.cancelled && TRAIN[p.kind] ? ' <span class="status st-chemo">' + ic('leaf', 16) + 'Easy day</span>' : '';
    var inner = '<div class="hero"><p class="eyebrow">' + esc(eyebrow) + '</p>' +
      '<h4 class="hero-t">' + ic(KIND_ICON[p.kind], 28) + '<span>' + esc(p.title) + '</span></h4>' +
      '<p>' + statusPill(p, st) + easyTag + (meta && !p.cancelled ? ' <span class="hero-meta">' + esc(meta) + '</span>' : '') + '</p>' + body + btn + '</div>';
    h += isT ? '<div class="laser"><div class="laser-in">' + inner + '</div></div>' : '<div class="plain-card">' + inner + '</div>';
    h += nearNote;
    h += dayTools(iso, p, log);
    if (!testSaved('start') && p.kind !== 'test' && p.kind !== 'before' && iso >= P.start) {
      h += '<a class="link-btn" href="#/test/start">' + ic('clip', 20) + 'The Start Line test is not saved yet</a>';
    }
    /* A retest whose day has come stays within reach for two weeks, even if its day became a chemo day */
    P.tests.forEach(function (x) {
      if (x.id === 'start' || testSaved(x.id) || t < x.dates[0] || t > addDays(x.dates[0], 14) || (p.kind === 'test' && p.test === x.id)) { return; }
      h += '<a class="link-btn" href="#/test/' + x.id + '">' + ic('clip', 20) + esc(x.name) + ' is not saved yet</a>';
    });
    return h;
  }

  function regionFeel() {
    var d = state.ui.draft, t = today(), h = '';
    if (T.msg && T.msg.r === 'feel') { h += mnote(T.msg.kind || 'ok', esc(T.msg.text), T.msg.icon || (T.msg.kind === 'warn' ? 'info' : 'lock')); }
    h += '<div><p class="field-l" id="fl-feel">How do you feel right now?</p><div class="faces" role="group" aria-labelledby="fl-feel">' + FEEL.map(function (w, i) {
      return '<button class="face" data-act="feel" data-v="' + (i + 1) + '" aria-pressed="' + (d.feeling === i + 1) + '">' + face(i + 1) + '<span>' + w + '</span></button>';
    }).join('') + '</div></div>';
    h += '<div><p class="field-l" id="fl-en">Energy <small>1 is empty, 5 is full</small></p><div class="picks" role="group" aria-labelledby="fl-en">' + [1, 2, 3, 4, 5].map(function (n) {
      return '<button class="pick" data-act="energy" data-v="' + n + '" aria-pressed="' + (d.energy === n) + '"><span class="vh">Energy </span>' + n + '</button>';
    }).join('') + '</div></div>';
    h += '<button class="row" data-act="feel-note">' + ic('pen', 20) + '<span class="rl">Note<small>Optional</small></span><span class="rv ' + (d.text ? 'text' : 'empty') + '">' + (d.text ? esc(d.text.length > 60 ? d.text.slice(0, 60) + '...' : d.text) : 'Add') + '</span></button>';
    h += '<button class="btn" data-act="feel-save">Save entry</button>';
    h += '<p class="tag">' + ic('lock', 16) + 'Entries are private. Only you can see them.</p>';
    var list = state.diary.slice().reverse().slice(0, 12);
    if (!list.length) { h += '<p class="muted">Your diary entries will appear here.</p>'; }
    else {
      h += '<ul class="entries">' + list.map(function (e) {
        var conf = T.confirm === 'entry:' + e.id;
        return '<li class="entry" data-sid="entry:' + esc(e.id) + '"><div class="entry-h">' + face(e.feeling, 22) + '<span>' + FEEL[e.feeling - 1] + '</span>' +
          (e.energy ? '<span class="tag">Energy ' + esc(e.energy) + '</span>' : '') + '<span class="tag">' + ic('lock', 15) + 'Private</span>' +
          '<span class="when">' + (e.date === t ? 'Today' : esc(fmtDay(e.date))) + ', ' + esc(e.time) + '</span></div>' +
          (e.text ? '<p>' + esc(e.text) + '</p>' : '') +
          (conf ? '<div class="btn-row"><button class="btn slim danger" data-act="entry-del" data-id="' + esc(e.id) + '">Delete it</button><button class="btn slim quiet" data-act="entry-keep" data-id="' + esc(e.id) + '">Keep it</button></div>'
            : '<button class="link-btn small" data-act="entry-ask" data-id="' + esc(e.id) + '">Delete</button>') + '</li>';
      }).join('') + '</ul>';
    }
    return h;
  }

  function regionProgress() {
    var t = today(), wc = weekCounts(t), total = totalDone(), togo = diffDays(P.race, t), h = '';
    h += '<div class="laser"><div class="laser-in count-card">' +
      (togo > 0 ? '<span class="big" data-count="' + togo + '" data-ck="togo">' + togo + '</span><span><strong>' + (togo === 1 ? 'day' : 'days') + ' to race day</strong></span>'
        : togo === 0 ? '<span class="big">Today</span><span><strong>Race day</strong></span>'
          : '<span class="big">Done</span><span><strong>Race day has been</strong></span>') +
      '<span class="muted small">' + esc(fmtFull(P.race)) + ' · ' + esc(P.raceName) + '</span></div></div>';
    h += '<div class="stats"><div class="stat">' + ring(wc.done, wc.planned, wc.done + ' of ' + wc.planned + ' sessions done this week') + '<span class="lab">Sessions this week</span></div>' +
      '<div class="stat"><span class="big" data-count="' + total + '" data-ck="total">' + total + '</span><span class="lab">Sessions in total</span></div></div>';
    var saved = P.tests.filter(function (x) { return testSaved(x.id); });
    h += '<div><h4 class="sub-h">Tests</h4>';
    if (!saved.length) { h += '<p class="muted">Your Start Line test and retest results will appear here.</p>'; }
    else {
      h += '<div class="rows">' + saved.map(function (x) {
        return '<a class="row" href="#/test/' + x.id + '" style="text-decoration:none">' + ic('clip', 20) + '<span class="rl">' + esc(x.name) + '<small>' + esc(fmtDay(state.tests[x.id].date)) + '</small></span><span class="rv empty">Open</span></a>';
      }).join('') + '</div>';
    }
    h += '</div>';
    var sr = startRows();
    if (sr.length) {
      h += '<div><h4 class="sub-h">Starting weights</h4>' + startTable(sr) + '</div>';
    }
    h += '<p class="muted">Charts for arms, tests and long pushes will appear here as you log.</p>';
    return h;
  }
  function startTable(sr) {
    return '<dl class="kv">' + sr.map(function (r) {
      return '<div><dt>' + esc(r.name) + '</dt><dd>' + (r.kg != null ? num(r.kg) + ' kg' : 'No dumbbell that light') +
        '<small>70% of ' + num(r.v) + ' kg is ' + num(r.target) + ' kg' + (r.direct ? '' : '. From the ' + esc(r.from.toLowerCase()) + ' test') +
        (r.first ? '' : '. ' + esc(r.test)) + (r.prevKg != null && r.prevKg !== r.kg ? '. Was ' + num(r.prevKg) + ' kg' : '') + '</small></dd></div>';
    }).join('') + '</dl>';
  }

  function regionSupporters() {
    return '<p>Comments and cheers from supporters will appear here once the supporter page is live.</p>' +
      '<p class="muted">Nothing you log is shared with anyone yet.</p>';
  }

  /* ----- Repeat a week: the offer, and what it would change, shown in place ----- */
  function offerHtml(o) {
    var h = '<div class="note offer" id="offer">' + ic('repeat', 20) + '<div class="grow"><p><strong>' + o.lost + ' sessions in week ' + o.week + ' were cancelled or not logged.</strong> You can repeat that week.</p>';
    if (!T.offerOpen) {
      return h + '<div class="btn-row"><button class="btn slim" data-act="repeat-see">See what would change</button>' +
        '<button class="btn slim ghost" data-act="repeat-no" data-c="' + o.c + '">Carry on as planned</button></div></div></div>';
    }
    var pv = repeatPreview(o.w), t = today();
    h += '<h4 class="sub-h" tabindex="-1" id="offer-h">What would change</h4><ul class="plain">' +
      '<li>Week ' + o.week + ' runs again in the week of ' + esc(fmtLong(weekStart(o.slot))) + (weekStart(o.slot) <= t ? ', which is this week' : '') + '.</li>' +
      '<li>The weeks after it each move back one week.</li>' +
      pv.drop.map(function (w) { return '<li><strong>' + esc(weekDesc(w).replace(/^w/, 'W')) + ' drops out</strong> to make room.</li>'; }).join('') +
      (pv.lostCopy != null ? '<li><strong>The repeat of week ' + P.weeks[pv.lostCopy].n + ' drops out</strong> to make room.</li>' : '') +
      '<li>Race day stays ' + esc(fmtLong(P.race)) + '.</li>' +
      '<li>Retests, chemo days and away days stay on their dates.</li></ul>' +
      '<table class="moves"><caption>Week by week</caption><thead><tr><th scope="col">Week of</th><th scope="col">Now</th><th scope="col">Would be</th></tr></thead><tbody>' +
      pv.rows.map(function (r) {
        return '<tr><th scope="row">' + esc(fmtDay(weekStart(r.c)).slice(4)) + '</th><td>Week ' + P.weeks[r.was].n + '</td><td>Week ' + P.weeks[r.now].n + (r.again ? ' again' : '') + '</td></tr>';
      }).join('') + '</tbody></table>' +
      '<div class="btn-row"><button class="btn slim" data-act="repeat-yes" data-w="' + o.w + '" data-c="' + o.slot + '">Repeat week ' + o.week + '</button>' +
      '<button class="btn slim ghost" data-act="repeat-no" data-c="' + o.c + '">Carry on as planned</button></div>';
    return h + '</div></div>';
  }

  /* ----- Change this day: cancel it, or mark, move or clear a chemo day ----- */
  function dayTools(iso, p, log) {
    if (p.kind === 'before' || p.kind === 'after') { return ''; }
    /* What a change to this day did is said here, next to the buttons that did it */
    var h = '<div class="daytools">' + (T.msg && T.msg.r === 'session:day' ? mnote(T.msg.kind || 'ok', esc(T.msg.text)) : '') + '<button class="link-btn" data-act="day-more" aria-expanded="' + !!T.dayOpen + '"' + (T.dayOpen ? ' aria-controls="daybox"' : '') + '>' + ic('cal', 20) + 'Change this day<span class="chev">' + ic('chevD', 18) + '</span></button>';
    if (!T.dayOpen) { return h + '</div>'; }
    h += '<div class="plain-card daybox" id="daybox">';
    var race = iso === P.race, chemo = isChemo(iso);
    if (p.cancelled) {
      h += '<p>This day is cancelled' + (p.cancelled.reason ? ': ' + esc(cancelWord(p.cancelled.reason).toLowerCase()) : '') + '.</p>' +
        '<button class="btn ghost" data-act="uncancel" data-iso="' + iso + '">Bring this day back</button>';
    } else if (TRAIN[p.kind] && !log) {
      if (T.confirm === 'cancel') {
        h += '<div class="note warn"><div class="grow"><p class="field-l" id="cw-l">Cancel ' + esc(p.short) + ' on ' + esc(fmtDay(iso)) + '? Pick a reason if you want to.</p>' +
          '<div class="chips" role="group" aria-labelledby="cw-l">' + P.cancelReasons.map(function (r) {
            return '<button class="chip" data-act="cancel-why" data-v="' + r.id + '" aria-pressed="' + (T.reason === r.id) + '">' + esc(r.label) + '</button>';
          }).join('') + '</div><p class="small">' + esc(P.text.cancelled) + '</p>' +
          '<div class="btn-row"><button class="btn slim danger" data-act="cancel-yes">Cancel the session</button><button class="btn slim quiet" data-act="cancel-no">Keep it</button></div></div></div>';
      } else {
        h += '<button class="btn ghost" data-act="cancel-ask">' + ic('x', 20) + 'Cancel this day</button>';
      }
    } else if (TRAIN[p.kind] && log) {
      h += '<p class="muted">This day has a log, so it cannot be cancelled. Clear the log first if you need to.</p>';
    }
    if (!race) {
      h += chemo ? '<div class="btn-row"><button class="btn ghost" data-act="chemo-move" data-iso="' + iso + '">' + ic('cal', 20) + 'Move this chemo day</button>' +
        '<button class="btn ghost" data-act="chemo-off" data-iso="' + iso + '">Not a chemo day</button></div>'
        : '<button class="btn ghost" data-act="chemo-on">' + ic('drop', 20) + 'Make this a chemo day</button>';
    }
    h += '<a class="link-btn" href="#/plan">' + ic('sliders', 20) + 'All chemo, away and cancelled days</a></div></div>';
    return h;
  }

  /* ================= Change the plan screen (6.1) ================= */
  function prow(label, small, btns) {
    return '<li class="prow"><span class="pl">' + label + (small ? '<small>' + small + '</small>' : '') + '</span>' + (btns ? '<span class="pb">' + btns + '</span>' : '') + '</li>';
  }
  function confirmRow(text, yesAct, noAct, attr, yesLabel) {
    return '<li class="prow"><div class="note warn"><div class="grow" role="group" aria-labelledby="cf-l"><span id="cf-l">' + text + '</span><div class="btn-row" style="margin-top:10px"><button class="btn slim danger" data-act="' + yesAct + '"' + attr + '>' + (yesLabel || 'Remove it') + '</button><button class="btn slim quiet" data-act="' + noAct + '"' + attr + '>Keep it</button></div></div></div></li>';
  }
  function chemoRow(d) {
    var p = dayPlan(d), was = P.sessions[p.planned] ? P.sessions[p.planned].short : '', gap = diffDays(P.race, d);
    var small = (was && TRAIN[p.planned] ? 'In place of ' + esc(was) : p.planned === 'yoga' ? 'An optional yoga day' : 'No session planned that day') + (gap >= 0 && gap <= 7 ? '. Close to race day' : '');
    if (T.confirm === 'chemo:' + d) { return confirmRow('Remove the chemo day on ' + esc(fmtLong(d)) + '?', 'chemo-del', 'chemo-keep', ' data-iso="' + d + '"'); }
    return prow(esc(fmtLong(d)), small,
      '<button class="btn slim quiet" data-act="chemo-move" data-iso="' + d + '" aria-label="Move ' + esc(fmtLong(d)) + '">Move</button>' +
      '<button class="btn slim quiet" data-act="chemo-ask" data-iso="' + d + '" aria-label="Remove ' + esc(fmtLong(d)) + '">Remove</button>');
  }
  function viewPlan() {
    var t = today(), s = state.settings, h = screenHead('Change the plan', 'Chemo, away and cancelled days');
    var ch = state.plan.chemo.slice().sort(), soon = ch.filter(function (d) { return d >= t; }), past = ch.filter(function (d) { return d < t; });
    h += '<div class="cards">';
    function pm(k) { return T.msg && T.msg.r === 'plan:' + k ? mnote(T.msg.kind || 'ok', esc(T.msg.text)) : ''; }

    h += '<div class="card"><div class="card-pad"><h3 class="sub-h">Chemo days</h3><p class="muted small">' + esc(P.text.chemo) + '</p>';
    h += soon.length ? '<ul class="plist">' + soon.map(chemoRow).join('') + '</ul>' : '<p class="muted">No chemo days coming up. Add one and it will appear here.</p>';
    h += pm('chemo') + '<button class="btn ghost" data-act="chemo-add">' + ic('plus', 20) + 'Add a chemo day</button>';
    if (past.length) {
      h += '<button class="link-btn" data-act="past-chemo" aria-expanded="' + !!T.pastOpen + '">Earlier chemo days (' + past.length + ')<span class="chev">' + ic('chevD', 18) + '</span></button>';
      if (T.pastOpen) { h += '<ul class="plist">' + past.reverse().map(chemoRow).join('') + '</ul>'; }
    }
    h += '<button class="switch" role="switch" data-act="set-easy" aria-checked="' + !!s.easyAfterChemo + '"><span class="sl">Easy day after chemo<small>Off: the day after chemo is a normal session. On: it is an easy one, with half the sets, rounds or time.</small></span><span class="so">' + (s.easyAfterChemo ? 'On' : 'Off') + '</span><span class="sw"></span></button>';
    h += '</div></div>';

    h += '<div class="card"><div class="card-pad"><h3 class="sub-h">Away days</h3><p class="muted small">Training days while you are away become the travel session: bands only, about 30 minutes.</p>';
    var aw = state.plan.away.map(function (a, i) { return { a: a, i: i }; }).sort(function (x, y) { return x.a.from < y.a.from ? -1 : 1; });
    h += aw.length ? '<ul class="plist">' + aw.map(function (x) {
      var a = x.a, n = diffDays(a.to, a.from) + 1, label = a.from === a.to ? esc(fmtLong(a.from)) : esc(fmtDay(a.from)) + ' to ' + esc(fmtDay(a.to));
      if (T.confirm === 'away:' + x.i) { return confirmRow('Remove these away days: ' + label + '?', 'away-del', 'away-keep', ' data-i="' + x.i + '"'); }
      return prow(label, n + (n === 1 ? ' day' : ' days'),
        '<button class="btn slim quiet" data-act="away-edit" data-i="' + x.i + '" aria-label="Change ' + label + '">Change</button>' +
        '<button class="btn slim quiet" data-act="away-ask" data-i="' + x.i + '" aria-label="Remove ' + label + '">Remove</button>');
    }).join('') + '</ul>' : '<p class="muted">No away days. Add some and they will appear here.</p>';
    h += pm('away') + '<button class="btn ghost" data-act="away-add">' + ic('plus', 20) + 'Add away days</button></div></div>';

    var cz = Object.keys(state.plan.cancelled).sort().reverse();
    h += '<div class="card"><div class="card-pad"><h3 class="sub-h">Cancelled days</h3><p class="muted small">' + esc(P.text.cancelled) + ' To cancel a day, pick it on the Today screen and press Change this day.</p>' + pm('cancel');
    h += cz.length ? '<ul class="plist">' + cz.map(function (d) {
      var p = dayPlan(d), why = cancelWord(state.plan.cancelled[d].reason);
      return prow(esc(fmtLong(d)), esc(p.short) + (why ? ' · ' + esc(why) : ''), '<button class="btn slim quiet" data-act="uncancel" data-iso="' + d + '" aria-label="Bring back ' + esc(fmtLong(d)) + '">Bring back</button>');
    }).join('') + '</ul>' : '<p class="muted">Days you cancel will appear here.</p>';
    h += '</div></div>';

    var seq = planSeq(), cwNow = calWeekOf(t), reps = seq.map(function (w, c) { return c; }).filter(function (c) { return seq.again[c]; });
    h += '<div class="card"><div class="card-pad"><h3 class="sub-h">Repeated weeks</h3><p class="muted small">If three or more sessions in a week are cancelled or not logged, the Today screen offers to repeat that week. Race day never moves.</p>' + pm('rep');
    h += reps.length ? '<ul class="plist">' + reps.map(function (c) {
      return prow('Week ' + P.weeks[seq[c]].n + ', again', 'Week of ' + esc(fmtLong(weekStart(c))) + (c < cwNow ? '. Already done, so it stays' : ''),
        c < cwNow ? '' : '<button class="btn slim quiet" data-act="repeat-undo" data-w="' + seq[c] + '" data-c="' + c + '" aria-label="Undo repeating week ' + P.weeks[seq[c]].n + ' in the week of ' + esc(fmtLong(weekStart(c))) + '">Undo</button>');
    }).join('') + '</ul>' : '<p class="muted">Weeks you repeat will appear here.</p>';
    h += '</div></div></div>';
    return h;
  }

  /* ================= Session screen ================= */
  function screenHead(title, sub) {
    return '<div class="screen-h"><a class="back" href="#/" aria-label="Back to today">' + ic('chevL', 26) + '</a><div><h2 tabindex="-1">' + esc(title) + '</h2>' + (sub ? '<p class="muted small">' + esc(sub) + '</p>' : '') + '</div></div>';
  }
  function exDone(e) { return e.sets.length > 0 && e.sets.every(function (s) { return s.done; }); }
  function viewSession(iso) {
    var L = mendLog(logFor(iso), iso), spec = specOf(L), h = '';
    var exBlocks = spec.blocks.filter(function (b) { return b.t === 'ex'; });
    var doneN = exBlocks.filter(function (b) { return exDone(L.ex[b.id]); }).length;
    h += screenHead(spec.title, fmtLong(iso) + (L.week != null && P.phases[L.phase] ? ' · Week ' + L.week + ' · ' + P.phases[L.phase].name : ''));
    if (exBlocks.length) {
      h += '<p class="small muted" id="ex-count">' + doneN + ' of ' + exBlocks.length + ' done</p><div class="prog-line" role="progressbar" aria-labelledby="ex-count" aria-valuemin="0" aria-valuemax="' + exBlocks.length + '" aria-valuenow="' + doneN + '"><i style="width:' + (100 * doneN / exBlocks.length) + '%"></i></div>';
    }
    h += '<div class="cards">';
    if (L.status === 'stopped') {
      h += '<div class="note warn">' + ic('alert', 20) + '<div class="grow"><strong>Stopped early' + (L.stop && L.stop.why ? ': ' + esc(stopWord(L.stop.why).toLowerCase()) : '') + '.</strong>' +
        (L.stop && L.stop.note ? ' ' + esc(L.stop.note) : '') + ' What you did is saved. Press Save session only if you went back and finished it.</div></div>';
    }
    var intro = '';
    if (spec.guide) { intro += '<p><strong>' + esc(spec.guide) + '</strong></p>'; }
    if (spec.line) { intro += '<p>' + esc(spec.line) + '</p>'; }
    if (spec.note) { intro += '<p>' + esc(spec.note) + '</p>'; }
    if (intro) { h += '<div class="card" data-sid="s:intro"><div class="card-pad">' + intro + '</div></div>'; }
    if (spec.warm) {
      h += '<div class="card" data-sid="s:warm"><div class="card-pad"><h3 class="sub-h">Warm-up, 8 min</h3><div class="checks">' + P.warmup.map(function (w, i) {
        return '<label class="check"><input type="checkbox" data-act="warm" data-i="' + i + '"' + (L.warm[i] ? ' checked' : '') + '><span>' + esc(w) + '</span></label>';
      }).join('') + '</div></div></div>';
    }
    var openId = T.openEx;
    if (openId === null || openId === undefined) {
      var firstOpen = exBlocks.filter(function (b) { return !exDone(L.ex[b.id]) || L.ex[b.id].effort == null; })[0];
      openId = firstOpen ? firstOpen.id : '';
    }
    spec.blocks.forEach(function (b) {
      if (b.t === 'ex') { h += exCard(b, L.ex[b.id], openId === b.id, L, iso); }
      if (b.t === 'push') { h += pushCard(L, iso); }
      if (b.t === 'yoga') { h += yogaCard(L); }
    });
    /* Wrap up */
    h += '<div class="card" data-sid="s:wrap"><div class="card-pad"><h3 class="sub-h">Wrap up</h3><div class="rows">' +
      rowBtn('w-effort', 'Overall effort', '1 to 10', L.effort, '') +
      rowBtn('w-breath', 'Breathlessness', '0 to 10', L.breath, '') +
      '<button class="row" data-act="w-note">' + ic('pen', 20) + '<span class="rl">Note<small>Optional</small></span><span class="rv ' + (L.note ? 'text' : 'empty') + '">' + (L.note ? esc(L.note) : 'Add') + '</span></button>' +
      '</div></div></div>';
    h += '</div>';
    if (T.msg && T.msg.r === 'finish') { h += '<div style="margin-top:12px">' + mnote('warn', esc(T.msg.text)) + '</div>'; }
    h += '<div class="sticky-foot"><div class="foot-row"><button class="btn" data-act="finish">' + ic('tick') + (L.status === 'done' ? 'Save changes' : 'Save session') + '</button>' + safetyBtn() + '</div></div>';
    if (state.sessions[iso]) {
      h += T.confirm === 'log' ? '<div class="note warn"><div class="grow">Clear everything logged for this day?<div class="btn-row" style="margin-top:10px"><button class="btn slim danger" data-act="log-del">Clear it</button><button class="btn slim quiet" data-act="log-keep">Keep it</button></div></div></div>'
        : '<button class="link-btn small" data-act="log-ask">Clear this log</button>';
    }
    return h;
  }
  function rowBtn(act, label, sub, value, unit, extra) {
    return '<button class="row" data-act="' + act + '"' + (extra || '') + '><span class="rl">' + esc(label) + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</span>' +
      (value == null || value === '' ? '<span class="rv empty">Set</span>' : '<span class="rv">' + esc(value) + (unit ? '<small>' + esc(unit) + '</small>' : '') + '</span>') + '</button>';
  }
  function exCard(b, e, open, L, iso) {
    var done = exDone(e), n = e.sets.filter(function (s) { return s.done; }).length, h;
    var si = startInfo(b.id, iso), sk = si ? si.kg : null, E = P.exercises[b.id];
    var nd = done ? null : nudge(b, iso);
    if (nd && !e.sets.every(function (s) { return s.kg == null || s.kg <= nd.kg; })) { nd = null; }
    h = '<div class="card ex' + (open ? ' open' : '') + (done ? ' done' : '') + '" data-sid="s:' + b.id + '">' +
      '<h3><button class="ex-h" data-act="ex" data-ex="' + b.id + '" aria-expanded="' + open + '">' +
      '<span class="grow"><span class="ex-n">' + esc(b.name) + '</span><span class="ex-t">' + esc(targetText(b)) + '</span></span>' +
      (nd ? '<span class="ex-up">' + ic('up', 16) + 'Ready to go up</span>' : '') +
      '<span class="ex-s">' + (done ? ic('tick', 18) + 'Done' : n + ' of ' + e.sets.length) + '</span><span class="chev">' + ic('chevD', 20) + '</span></button></h3>';
    if (!open) { return h + '</div>'; }
    h += '<div class="ex-b">';
    if (b.cue) { h += '<p class="cue">' + esc(b.cue) + '</p>'; }
    if (b.mode === 'db' && sk != null) { h += '<p class="cue">Starting weight ' + num(sk) + ' kg' + (si.first ? '' : ', from ' + esc(si.test)) + (E.direct ? '' : ', from the closest lift in your test') + '.</p>'; }
    if (nd) {
      h += '<div class="note ok">' + ic('up', 20) + '<div class="grow"><strong>Ready to go up.</strong> ' + nd.hi + ' reps on every set at ' + num(nd.kg) + ' kg, effort 7 or under, two sessions running.' +
        (nd.next != null ? '' : nd.top ? ' ' + num(nd.kg) + ' kg is the most for this one.' : ' No heavier dumbbell is ticked in Settings.') + '</div>' +
        (nd.next != null ? '<button class="btn slim" data-act="go-up" data-ex="' + b.id + '" data-kg="' + nd.next + '">Use ' + num(nd.next) + ' kg</button>' : '') + '</div>';
    }
    if (b.cfg) {
      if (T.msg && T.msg.r === 'rounds') { h += mnote('ok', esc(T.msg.text)); }
      h += '<button class="btn" data-act="rounds">' + ic('bell') + (bagState(L) ? 'Carry on with the round timer' : 'Start the round timer') + '</button>';
    }
    if (b.rounds) {
      h += '<ol class="rounds">' + b.rounds.map(function (r) { return '<li><span class="rn">' + r.n + '</span><span><b>' + esc(r.theme) + '</b>' + esc(r.what) + '</span></li>'; }).join('') + '</ol>';
    }
    h += '<ol class="sets">' + e.sets.map(function (s, i) {
      var lab = (e.sets.length > 1 ? 'Set ' + (i + 1) + ' ' : ''), row;
      if (b.mode === 'timed') {
        row = '<button class="val" data-act="secs" data-ex="' + b.id + '" data-i="' + i + '">' + ic('timer', 20) + '<span class="vh">' + lab + '</span>' + clock(s.s) + '<span class="vh">. Open the timer</span></button>';
      } else {
        row = '<button class="val" data-act="reps" data-ex="' + b.id + '" data-i="' + i + '"><span class="vh">' + lab + '</span>' + esc(s.r) + ' <small>' + esc(b.unit) + '</small><span class="vh">. Change</span></button>';
        if (b.mode === 'db') {
          row += '<button class="val' + (s.kg == null ? ' empty' : '') + '" data-act="kg" data-ex="' + b.id + '" data-i="' + i + '"><span class="vh">' + lab + '</span>' + (s.kg == null ? '<span class="vh">weight not set, </span>kg' : num(s.kg) + ' <small>kg</small>') + '<span class="vh">. Change</span></button>';
        }
      }
      return '<li class="set' + (b.mode === 'db' ? '' : ' one') + (s.done ? ' done' : '') + '"><span class="set-n" aria-hidden="true">' + (i + 1) + '</span>' + row +
        '<button class="tick" data-act="tick" data-ex="' + b.id + '" data-i="' + i + '" aria-pressed="' + !!s.done + '" aria-label="' + lab + 'done">' + ic('tick', 26) + '</button></li>';
    }).join('') + '</ol>';
    h += '<div class="btn-row"><button class="chip-btn" data-act="effort" data-ex="' + b.id + '">Effort ' + (e.effort != null ? '<b>' + esc(e.effort) + '</b>' : '<span class="muted">1 to 10</span>') + '</button>';
    if (b.id !== 'bag-rounds') {
      h += '<button class="chip-btn" data-act="addset" data-ex="' + b.id + '">' + ic('plus', 18) + 'Add a set</button>';
      if (e.sets.length > 1) { h += '<button class="chip-btn" data-act="rmset" data-ex="' + b.id + '">Remove a set</button>'; }
    }
    h += '</div></div></div>';
    return h;
  }
  function pushCard(L, iso) {
    var p = L.push, h = '<div class="card" data-sid="s:push"><div class="card-pad">';
    if (L.kind === 'race') { h += '<p><strong>26.2 miles.</strong> Sharing the push with Steve.</p>'; }
    else { h += '<p><strong>' + (L.mins ? esc(L.mins) + ' min. ' : '') + '</strong>' + esc(P.text.long) + '</p>'; }
    if (L.longNote) { h += '<p>' + esc(L.longNote) + '</p>'; }
    if (L.kind === 'long' && L.week >= P.text.fuelFromWeek) { h += '<p>' + esc(P.text.fuel) + '</p>'; }
    var running = L.timers && L.timers.push && L.timers.push.t0;
    h += '<div class="rows"><div class="row pair">' + rowBtn('p-mins', 'Time', running ? 'Timer running' : '', p.secs ? Math.round(p.secs / 60) : null, 'min') +
      '<button class="chip-btn" data-act="p-timer">' + ic('timer', 20) + 'Timer</button></div>' +
      rowBtn('p-miles', 'Distance', 'Optional', p.miles, 'miles') +
      '<button class="row" data-act="p-route">' + ic('pen', 20) + '<span class="rl">Route<small>Optional</small></span><span class="rv ' + (p.route ? 'text' : 'empty') + '">' + (p.route ? esc(p.route) : 'Add') + '</span></button>' +
      '</div><button class="switch" role="switch" data-act="p-steve" aria-checked="' + !!p.steve + '"><span class="sl">Steve pushed some of it</span><span class="so">' + (p.steve ? 'Yes' : 'No') + '</span><span class="sw"></span></button>' +
      '</div></div>';
    return h;
  }
  function yogaCard(L) {
    var y = L.yoga, running = L.timers && L.timers.yoga && L.timers.yoga.t0;
    return '<div class="card" data-sid="s:yoga"><div class="card-pad"><p>20 minutes of yoga or mobility. Stop whenever you need to.</p><div class="rows"><div class="row pair">' +
      rowBtn('y-mins', 'Time', running ? 'Timer running' : '', y.secs ? Math.max(1, Math.round(y.secs / 60)) : null, 'min') +
      '<button class="chip-btn" data-act="y-timer">' + ic('timer', 20) + '20 min timer</button></div></div></div></div>';
  }

  /* ================= Test screen ================= */
  function testRec(id) {
    return state.tests[id] || T.testDrafts[id] || (T.testDrafts[id] = { date: today(), style: 'full', breath: {}, notes: '', timers: {}, saved: false });
  }
  function setTest(id, fn) { var t = testRec(id); fn(t); state.tests[id] = t; delete T.testDrafts[id]; save(); }
  function dumbbellChips() {
    var own = state.settings.dumbbells, all = P.dumbbellChoices.slice();
    own.forEach(function (w) { if (all.indexOf(w) < 0) { all.push(w); } });
    all.sort(function (a, b) { return a - b; });
    return '<div class="chips" role="group" aria-label="Dumbbells you own, in kilos">' + all.map(function (w) {
      return '<button class="chip" data-act="db" data-w="' + esc(w) + '" aria-pressed="' + (own.indexOf(w) >= 0) + '">' + num(w) + ' kg</button>';
    }).join('') + '<button class="chip" data-act="db-add">' + ic('plus', 18) + 'Other</button></div>';
  }
  function viewTest(id) {
    var def = testDef(id), t = testRec(id), h = screenHead(def.name, 'Take your time. Everything saves as you go.');
    h += '<div class="cards">';
    if (T.msg && T.msg.r === 'test') { h += mnote(T.msg.kind || 'ok', esc(T.msg.text)); }
    if (t.stop) {
      h += '<div class="note warn">' + ic('alert', 20) + '<div class="grow"><strong>Stopped early on ' + esc(fmtDay(t.stop.date)) + (t.stop.why ? ': ' + esc(stopWord(t.stop.why).toLowerCase()) : '') + '.</strong>' + (t.stop.note ? ' ' + esc(t.stop.note) : '') + ' What you entered is saved.</div></div>';
    }
    h += '<div class="card"><div class="card-pad"><div class="rows">' + rowBtn('t-date', 'Date', '', fmtDay(t.date), '') + '</div>' +
      '<h3 class="sub-h">Body</h3><div class="rows">' + P.testBody.map(function (f) {
        return rowBtn('tf', f.label, f.id === 'weight' || f.id === 'rhr' ? 'Always private' : '', t[f.id] != null ? num(t[f.id]) : null, f.unit, ' data-f="' + f.id + '"');
      }).join('') + '</div></div></div>';
    h += '<div class="card"><div class="card-pad"><h3 class="sub-h">Tests</h3><p class="muted small">After each one, tap Breath and give your breathlessness, 0 to 10.</p><div class="rows">' + P.testItems.map(function (f) {
      var v = t[f.id], shown = v == null ? null : (f.timed ? clock(v) : num(v));
      var sub = f.sub || '';
      if (f.timed && t.timers && t.timers[f.id] && t.timers[f.id].t0) { sub = 'Timer running'; }
      var out = '<div class="row pair">' + rowBtn('tf', f.label, sub, shown, f.timed ? '' : (f.unit || ''), ' data-f="' + f.id + '"') +
        '<button class="chip-btn col" data-act="tb" data-f="' + f.id + '"><span>Breath<span class="vh"> after ' + esc(f.label.toLowerCase()) + '</span></span>' + (t.breath[f.id] != null ? '<b>' + esc(t.breath[f.id]) + '</b>' : '<span class="muted">0 to 10</span>') + '</button></div>';
      if (f.style) {
        out += '<div class="seg" role="group" aria-label="Press-up style" style="align-self:start;justify-self:start"><button data-act="t-style" data-v="full" aria-pressed="' + (t.style === 'full') + '">Full</button><button data-act="t-style" data-v="bench" aria-pressed="' + (t.style === 'bench') + '">Hands on bench</button></div>';
      }
      if (f.countdown) { out += '<button class="chip-btn" data-act="t-count" style="justify-self:start">' + ic('timer', 20) + '2 min timer</button>'; }
      return out;
    }).join('') + '</div></div></div>';
    h += '<div class="card"><div class="card-pad"><div class="rows"><button class="row" data-act="t-notes">' + ic('pen', 20) + '<span class="rl">Notes<small>Optional</small></span><span class="rv ' + (t.notes ? 'text' : 'empty') + '">' + (t.notes ? esc(t.notes) : 'Add') + '</span></button></div></div></div>';
    var lifts = P.testItems.filter(function (f) { return f.lift && t[f.id] != null; });
    if (t.saved || lifts.length) {
      h += '<div class="card"><div class="card-pad"><h3 class="sub-h">Starting weights</h3><p class="muted small">70% of each 10-rep weight, rounded down to a dumbbell you own.</p>';
      if (!state.settings.dumbbells.length) { h += note('warn', 'Tick the dumbbells you own and the app will work these out.'); }
      h += dumbbellChips();
      if (t.saved) {
        var sr = startRows();
        h += sr.length ? startTable(sr) : '<p class="muted">Add a 10-rep weight above to see a starting weight.</p>';
      } else { h += '<p class="muted">Save the test to see your starting weights.</p>'; }
      h += '</div></div>';
    }
    h += '</div><div class="sticky-foot"><div class="foot-row"><button class="btn" data-act="t-save" data-id="' + id + '">' + ic('tick') + (t.saved ? 'Save changes' : 'Save test') + '</button>' + safetyBtn() + '</div></div>';
    if (t.saved) { h += '<a class="btn ghost" href="#/">Back to today</a>'; }
    return h;
  }

  /* ================= Settings ================= */
  function viewSettings() {
    var s = state.settings, h = screenHead('Settings', '');
    h += '<div class="cards">';
    function sm(k) { return T.msg && T.msg.r === 'settings:' + k ? mnote(T.msg.kind || 'ok', esc(T.msg.text)) : ''; }
    h += '<div class="card"><div class="card-pad"><h3 class="sub-h">Your dumbbells</h3><p class="muted small">Tick each weight you own. Starting weights and suggestions only use these.</p>' + dumbbellChips() + '</div></div>';
    h += '<div class="card"><div class="card-pad"><h3 class="sub-h">Wheelchair</h3><button class="switch" role="switch" data-act="set-chair" aria-checked="' + !!s.hasChair + '"><span class="sl">I have a chair<small>Until this is on, chair intervals and long pushes show the band circuit.</small></span><span class="so">' + (s.hasChair ? 'On' : 'Off') + '</span><span class="sw"></span></button></div></div>';
    h += '<div class="card"><div class="card-pad"><h3 class="sub-h">Chemo and the plan</h3>' +
      '<div class="rows"><a class="row" href="#/plan" style="text-decoration:none">' + ic('cal', 20) + '<span class="rl">Change the plan<small>Chemo, away and cancelled days</small></span><span class="rv empty">Open</span></a>' +
      '<button class="row" data-act="helpline">' + ic('phone', 20) + '<span class="rl">Chemo helpline<small>For the safety card. Stored on this device only.</small></span><span class="rv ' + (s.helpline ? 'text' : 'empty') + '">' + (s.helpline ? esc(s.helpline) : 'Set') + '</span></button></div>' + sm('help') +
      '<button class="switch" role="switch" data-act="set-easy" aria-checked="' + !!s.easyAfterChemo + '"><span class="sl">Easy day after chemo<small>Off: the day after chemo is a normal session. On: it is an easy one, with half the sets, rounds or time.</small></span><span class="so">' + (s.easyAfterChemo ? 'On' : 'Off') + '</span><span class="sw"></span></button>' +
      '<button class="switch" role="switch" data-act="set-sound" aria-checked="' + !!s.sound + '"><span class="sl">Round timer bell<small>The bell and the 10-second warning. The screen shows every change as well.</small></span><span class="so">' + (s.sound ? 'On' : 'Off') + '</span><span class="sw"></span></button></div></div>';
    h += '<div class="card"><div class="card-pad"><h3 class="sub-h">Tests</h3><div class="rows">' + P.tests.map(function (x) {
      var r = state.tests[x.id];
      return '<a class="row" href="#/test/' + x.id + '" style="text-decoration:none">' + ic('clip', 20) + '<span class="rl">' + esc(x.name) + '<small>' + (r && r.saved ? 'Saved ' + esc(fmtDay(r.date)) : 'Planned for ' + esc(fmtDay(x.dates[0]))) + '</small></span><span class="rv empty">Open</span></a>';
    }).join('') + '</div></div></div>';
    var dp = T.daybookPhase || exportPhaseDefault();
    h += '<div class="card"><div class="card-pad"><h3 class="sub-h">Daybook file</h3><p class="muted small">Makes a text file of one phase of the plan for My Medical Daybook. In Daybook: Exercise, Add/Edit programme, then Add from a photo or PDF of the plan, and choose this file.</p>' +
      '<div class="chips" role="group" aria-label="Phase to put in the file">' + EXPORT_PHASES.map(function (id) {
        return '<button class="chip" data-act="dayb-phase" data-p="' + id + '" aria-pressed="' + (dp === id) + '">' + esc(P.phases[id].name) + '</button>';
      }).join('') + '</div>' + (T.msg && T.msg.r === 'daybook' ? mnote(T.msg.kind || 'ok', esc(T.msg.text)) : '') +
      '<button class="btn ghost" data-act="dayb-get">Get the Daybook file</button></div></div>';
    h += '<div class="card"><div class="card-pad"><h3 class="sub-h">Try another day</h3><p class="muted small">For testing. The app pretends it is a different day so you can see and log any session. Anything you log is saved as real, so clear it afterwards if you were only trying things out.</p><div class="rows">' +
      rowBtn('pretend', 'Pretend today is', '', state.ui.pretend ? fmtDay(state.ui.pretend) : null, '') + '</div>' + sm('pretend') +
      (state.ui.pretend ? '<button class="btn ghost" data-act="pretend-off">Back to real today</button>' : '') + '</div></div>';
    var sl = state.safety.slice().reverse();
    h += '<div class="card"><div class="card-pad"><h3 class="sub-h">Safety log</h3><p class="tag">' + ic('lock', 16) + 'Private. Only you can see this.</p>' + sm('safe') +
      (sl.length ? '<ul class="entries">' + sl.map(function (e) {
        return '<li class="entry"><div class="entry-h">' + ic('alert', 20) + '<span>' + esc(e.what || 'Session') + '</span><span class="when">' + esc(fmtDay(e.date)) + ', ' + esc(e.time) + '</span></div>' +
          '<p>Stopped early' + (e.why ? ': ' + esc(stopWord(e.why).toLowerCase()) : '') + '.' + (e.note ? ' ' + esc(e.note) : '') + '</p>' +
          (T.confirm === 'safe:' + e.id ? '<div class="btn-row" role="group" aria-label="Delete this entry from the safety log?"><button class="btn slim danger" data-act="safe-del" data-id="' + esc(e.id) + '">Delete it</button><button class="btn slim quiet" data-act="safe-keep" data-id="' + esc(e.id) + '">Keep it</button></div>'
            : '<button class="link-btn small" data-act="safe-ask" data-id="' + esc(e.id) + '" aria-label="Delete the entry for ' + esc(fmtDay(e.date)) + ', ' + esc(e.time) + '">Delete</button>') + '</li>';
      }).join('') + '</ul>' : '<p class="muted">Sessions you stop from the "Something\'s not right" card will appear here.</p>') + '</div></div>';
    h += '<div class="card"><div class="card-pad"><h3 class="sub-h">Your data</h3><p class="muted small">Everything is saved on this device only.</p>' + sm('data') +
      (T.confirm === 'clear' ? '<div class="note warn"><div class="grow" role="group" aria-labelledby="cf-l"><span id="cf-l">Clear every session, test and diary entry on this device? This cannot be undone.</span><div class="btn-row" style="margin-top:10px"><button class="btn slim danger" data-act="clear-yes">Clear it all</button><button class="btn slim quiet" data-act="clear-no">Keep it</button></div></div></div>'
        : '<button class="btn ghost" data-act="clear-ask">Clear all data</button>') + '</div></div>';
    h += '<div class="card"><div class="card-pad"><h3 class="sub-h">About</h3><p>26.2 Rounds, version ' + VERSION + '.</p><p class="muted small">This app records what happened. It is not medical advice. If you are worried, call 111 or your chemo helpline.</p></div></div>';
    h += '</div>';
    return h;
  }

  /* ================= Router and render ================= */
  var route = { name: 'today' };
  function parseHash() {
    var parts = location.hash.replace(/^#\/?/, '').split('/');
    if (parts[0] === 'session' && canLog(parts[1])) { return { name: 'session', iso: parts[1] }; }
    if (parts[0] === 'test' && testDef(parts[1])) { return { name: 'test', id: parts[1] }; }
    if (parts[0] === 'settings') { return { name: 'settings' }; }
    if (parts[0] === 'plan') { return { name: 'plan' }; }
    return { name: 'today' };
  }
  function render(animate) {
    var m = $('#main');
    try { renderInner(m, animate); }
    catch (err) {
      /* Something in the saved data stopped the screen. Always leave a way out. */
      document.title = '26.2 Rounds';
      m.innerHTML = '<div class="cards"><div class="card"><div class="card-pad"><h2 tabindex="-1">This screen would not open</h2><p>Something in the saved data is stopping it. Nothing has been deleted.</p>' +
        (route.name !== 'today' ? '<a class="btn" href="#/">Back to today</a>' : '') +
        (T.confirm === 'clear' ? '<div class="note warn"><div class="grow" role="group" aria-labelledby="cf-l"><span id="cf-l">Clear every session, test and diary entry on this device? This cannot be undone.</span><div class="btn-row" style="margin-top:10px"><button class="btn slim danger" data-act="clear-yes">Clear it all</button><button class="btn slim quiet" data-act="clear-no">Keep it</button></div></div></div>'
          : '<button class="btn ghost" data-act="clear-ask">Clear all data</button>') + '</div></div></div>';
    }
    footPad();
  }
  function renderInner(m, animate) {
    var h, title = '26.2 Rounds';
    if (route.name === 'session') { h = viewSession(route.iso); title = specFor(logFor(route.iso).kind).title + ' · 26.2 Rounds'; }
    else if (route.name === 'plan') { h = viewPlan(); title = 'Change the plan · 26.2 Rounds'; }
    else if (route.name === 'test') { h = viewTest(route.id); title = testDef(route.id).name + ' · 26.2 Rounds'; }
    else if (route.name === 'settings') { h = viewSettings(); title = 'Settings · 26.2 Rounds'; }
    else { h = viewToday(); }
    m.innerHTML = '<div class="' + (animate ? 'screen ' : '') + (route.name === 'today' ? 'home' : 'page') + '">' + h + '</div>';
    document.title = title;
    if (route.name === 'today') { afterToday(); } else { stagger(m); countUp(m); fillRings(m); }
  }
  function refresh() {
    var key = keyOf(document.activeElement), y = window.scrollY;
    render(false);
    window.scrollTo(0, y);
    if (key) { focusKey(key); }
  }
  var firstLoad = true;
  function navigate() {
    var wanted = location.hash;
    route = parseHash();
    if (route.name === 'today' && wanted && wanted !== '#/' && wanted !== '#') {
      history.replaceState(null, '', location.pathname + location.search + '#/');
    }
    seen.clear(); counted.clear();
    /* An untouched session is rebuilt each visit, so a change in Settings shows straight away */
    T.drafts = {};
    T.confirm = null; T.openEx = null; T.dayOpen = false; T.reason = ''; T.offerOpen = false; T.pastOpen = false;
    if (T.msg && !(route.name === 'today' && (T.msg.r === 'session' || T.msg.r === 'feel'))) { T.msg = null; }
    render(true);
    window.scrollTo(0, 0);
    if (!firstLoad) { var hd = $('#main h2'); if (hd) { hd.focus({ preventScroll: true }); } }
    firstLoad = false;
    if (T.msg) { settle(); }
  }
  function go(hash) { if (location.hash === hash) { navigate(); } else { location.hash = hash; } }

  /* ================= Actions ================= */
  function exRef(el) { var L = logFor(route.iso), id = el.dataset.ex; return { L: L, id: id, e: L.ex[id], i: +el.dataset.i, b: specOf(L).blocks.filter(function (b) { return b.id === id; })[0] }; }
  function afterSet(x) {
    T.openEx = x.id;
    commit(route.iso);
  }
  function testField(id) { return P.testBody.concat(P.testItems).filter(function (f) { return f.id === id; })[0]; }
  function focusHead() {
    if (route.name === 'today') {
      if (focusKey('act=region|r=session')) { return; }
      var rh = $('#rg-session .region-h[tabindex]');
      if (rh) { rh.focus({ preventScroll: true }); return; }
    }
    var hd = $('#main h2'); if (hd) { hd.focus({ preventScroll: true }); }
  }

  var A = {
    'skip': function () { var t = $('#main h2') || $('#main'); t.focus(); },
    /* tools */
    'tool-x': function () { toolX(); },
    'tool-ok': function () { toolOk(); },
    'kp': function (el) { tool.press(el.dataset.k); },
    'scale': function (el) { tool.pick(+el.dataset.v); },
    'tm-go': function () { tool.go(); },
    'tm-reset': function () { tool.reset(); },
    'tm-type': function () { tool.type(); },

    /* today */
    'view': function (el) { setView(el.dataset.v); },
    'histn': function (el) { var n = +el.dataset.n; state.ui.histN = n; save(); paintDiary(); focusKey('act=histn|n=' + n); say(n + ' days shown.'); },
    'step': function (el) { stepDay(+el.dataset.n); },
    'goto-today': function (el) { if (state.ui.focus === today()) { shudder(el); say('Already on today.'); } else { setFocusDay(today()); } },
    'focus': function (el) { setFocusDay(el.dataset.iso); },
    'region': function (el) { openRegion(el.dataset.r); },
    'ack-chemo': function () { state.plan.chemo.forEach(function (c) { var g = diffDays(P.race, c); if (g >= 0 && g <= 7) { state.plan.ack[c] = true; } }); save(); paintRegion('session'); },
    'pretend-off': function () {
      state.ui.pretend = null; state.ui.focus = null; T.drafts = {}; save();
      flash('settings:pretend', 'Back to real today.');
      refresh();
      if (!focusKey('act=pretend')) { var hd = $('#main h2'); if (hd) { hd.focus({ preventScroll: true }); } }
    },

    /* change this day, and the plan screen (6.1) */
    'day-more': function () { T.dayOpen = !T.dayOpen; T.confirm = null; T.reason = ''; paintRegion('session'); focusKey('act=day-more'); },
    'cancel-ask': function () { T.confirm = 'cancel'; T.reason = ''; paintRegion('session'); focusKey('act=cancel-why|v=' + P.cancelReasons[0].id); },
    'cancel-why': function (el) { T.reason = T.reason === el.dataset.v ? '' : el.dataset.v; paintRegion('session'); focusKey('act=cancel-why|v=' + el.dataset.v); },
    'cancel-no': function () { T.confirm = null; T.reason = ''; paintRegion('session'); focusKey('act=cancel-ask'); },
    'cancel-yes': function () {
      var iso = state.ui.focus;
      state.plan.cancelled[iso] = { reason: T.reason };
      T.confirm = null; T.reason = ''; save();
      flash('session:day', 'Cancelled. ' + P.text.cancelled);
      repaintToday(); focusKey('act=uncancel|iso=' + iso);
    },
    'uncancel': function (el) {
      var iso = el.dataset.iso;
      delete state.plan.cancelled[iso]; save();
      if (route.name === 'plan') { flash('plan:cancel', fmtLong(iso) + ' is back in the plan.'); refresh(); focusHead(); return; }
      flash('session:day', 'This day is back in the plan.');
      repaintToday(); focusKey('act=cancel-ask') || focusKey('act=day-more');
    },
    'chemo-on': function () {
      var iso = state.ui.focus;
      if (iso === P.race || isChemo(iso)) { return; }
      state.plan.chemo.push(iso); state.plan.chemo.sort();
      delete state.plan.cancelled[iso]; save();
      flash('session:day', fmtLong(iso) + ' is now a chemo day.');
      repaintToday(); focusKey('act=chemo-off|iso=' + iso);
    },
    'chemo-off': function (el) {
      var iso = el.dataset.iso;
      state.plan.chemo = state.plan.chemo.filter(function (d) { return d !== iso; }); save();
      flash('session:day', fmtLong(iso) + ' is no longer a chemo day.');
      repaintToday(); focusKey('act=chemo-on');
    },
    'chemo-move': function (el) {
      var from = el.dataset.iso, onPlan = route.name === 'plan';
      openDate({ title: 'Move chemo day', label: 'New date for the chemo on ' + fmtDay(from), value: from, min: P.start, max: addDays(P.race, -1), onOk: function (v) {
        if (v === from) { return; }
        if (isChemo(v)) { return fmtDay(v) + ' is already a chemo day.'; }
        state.plan.chemo = state.plan.chemo.filter(function (d) { return d !== from; }).concat([v]).sort();
        delete state.plan.cancelled[v]; save();
        flash(onPlan ? 'plan:chemo' : 'session:day', 'Chemo moved from ' + fmtDay(from) + ' to ' + fmtDay(v) + '.');
      } });
    },
    'chemo-add': function () {
      var t = today();
      openDate({ title: 'Add a chemo day', label: 'Chemo date', value: t < P.start ? P.start : t >= P.race ? addDays(P.race, -1) : t, min: P.start, max: addDays(P.race, -1), onOk: function (v) {
        if (isChemo(v)) { return fmtDay(v) + ' is already a chemo day.'; }
        state.plan.chemo.push(v); state.plan.chemo.sort();
        delete state.plan.cancelled[v]; save();
        flash('plan:chemo', fmtLong(v) + ' added as a chemo day.');
      } });
    },
    'chemo-ask': function (el) { T.confirm = 'chemo:' + el.dataset.iso; refresh(); focusKey('act=chemo-keep|iso=' + el.dataset.iso); },
    'chemo-keep': function (el) { T.confirm = null; refresh(); focusKey('act=chemo-ask|iso=' + el.dataset.iso); },
    'chemo-del': function (el) {
      var iso = el.dataset.iso;
      state.plan.chemo = state.plan.chemo.filter(function (d) { return d !== iso; });
      T.confirm = null; save();
      flash('plan:chemo', 'Chemo day on ' + fmtLong(iso) + ' removed.');
      refresh(); focusKey('act=chemo-add');
    },
    'past-chemo': function () { T.pastOpen = !T.pastOpen; refresh(); focusKey('act=past-chemo'); },
    'set-easy': function () {
      state.settings.easyAfterChemo = !state.settings.easyAfterChemo; save();
      say('Easy day after chemo is ' + (state.settings.easyAfterChemo ? 'on.' : 'off.'));
      refresh();
    },
    'away-add': function () {
      var t = today(), d = t < P.start ? P.start : t > P.race ? P.race : t;
      openRange({ title: 'Add away days', from: d, to: d, min: P.start, max: P.race, onOk: function (a, b) {
        state.plan.away.push({ from: a, to: b }); save();
        flash('plan:away', 'Away days added: ' + fmtDay(a) + (a === b ? '' : ' to ' + fmtDay(b)) + '.');
      } });
    },
    'away-edit': function (el) {
      var r = state.plan.away[+el.dataset.i];
      if (!r) { return; }
      openRange({ title: 'Change away days', from: r.from, to: r.to, min: P.start, max: P.race, onOk: function (a, b) {
        r.from = a; r.to = b; save();
        flash('plan:away', 'Away days changed: ' + fmtDay(a) + (a === b ? '' : ' to ' + fmtDay(b)) + '.');
      } });
    },
    'away-ask': function (el) { T.confirm = 'away:' + el.dataset.i; refresh(); focusKey('act=away-keep|i=' + el.dataset.i); },
    'away-keep': function (el) { T.confirm = null; refresh(); focusKey('act=away-ask|i=' + el.dataset.i); },
    'away-del': function (el) {
      state.plan.away.splice(+el.dataset.i, 1);
      T.confirm = null; save();
      flash('plan:away', 'Away days removed.');
      refresh(); focusKey('act=away-add');
    },
    'repeat-see': function () { T.offerOpen = true; paintRegion('session'); var hd = $('#offer-h'); if (hd) { hd.focus({ preventScroll: true }); } },
    'repeat-no': function (el) {
      state.plan.repeatNo[el.dataset.c] = true; T.offerOpen = false; save();
      flash('session', 'Carrying on as planned.');
      paintRegion('session'); focusHead();
    },
    'repeat-yes': function (el) {
      var w = +el.dataset.w, c = +el.dataset.c;
      if (!movable(w) || planSeq()[c] === w || buildSeq(state.plan.repeats.concat([w]))[c] !== w) { return; }
      state.plan.repeats.push(w); state.plan.repeats.sort(function (a, b) { return a - b; });
      T.offerOpen = false; T.drafts = {}; save();
      flash('session', 'Week ' + P.weeks[w].n + ' runs again from ' + fmtLong(weekStart(c)) + '. You can undo this in Settings, under Change the plan.');
      repaintToday(); focusHead();
    },
    'repeat-undo': function (el) {
      var w = +el.dataset.w, k = state.plan.repeats.indexOf(w);
      if (k < 0) { return; }
      state.plan.repeats.splice(k, 1);
      T.drafts = {}; save();
      flash('plan:rep', 'Repeat undone. The weeks are back where they were.');
      refresh(); focusHead();
    },
    'helpline': function () { openTel({ onOk: function (v) { flash('settings:help', v ? 'Chemo helpline number saved on this device.' : 'Chemo helpline number removed.'); } }); },
    'help-add': function () { var was = safetyPaused; openTel({ onOk: function () { openSafety(was); return false; }, onX: function () { openSafety(was); } }); },
    'set-sound': function () { state.settings.sound = !state.settings.sound; save(); say('Round timer bell ' + (state.settings.sound ? 'on.' : 'off.')); refresh(); if (state.settings.sound) { bell(1); } },

    /* safety card (6.4) and round timer (6.3) */
    'not-right': function () {
      var paused = !!(tool && tool.pause && tool.pause());
      paused = pauseAll() || paused;
      openSafety(paused);
    },
    'stop-why': function (el) { tool.pick(el.dataset.v); },
    'rounds': function () { T.openEx = 'bag-rounds'; if (T.msg && T.msg.r === 'rounds') { T.msg = null; } openRounds(route.iso); },
    'rt-go': function () { tool.go(); },
    'rt-skip': function () { tool.skip(); },
    'rt-sound': function () { tool.sound(); },
    'rt-back': function () { tool.back(); },
    'rt-again': function () { tool.again(); },
    'rt-full': function () { tool.full(); },
    'go-up': function (el) {
      var x = exRef(el), kg = +el.dataset.kg;
      if (!x.e || !(kg > 0)) { return; }
      x.e.sets.forEach(function (st) { if (!st.done) { st.kg = kg; st.r = x.b.lo; } });
      afterSet(x);
      say('Weight set to ' + num(kg) + ' kg. Reps back to ' + x.b.lo + '.');
      refresh();
      focusKey('act=kg|ex=' + x.id + '|i=0');
    },

    /* how I feel */
    'feel': function (el) { state.ui.draft.feeling = +el.dataset.v; T.msg = null; save(); paintRegion('feel'); },
    'energy': function (el) { state.ui.draft.energy = +el.dataset.v; save(); paintRegion('feel'); },
    'feel-note': function () { openText({ title: 'Diary note', label: 'How is it going?', value: state.ui.draft.text, max: 1000, onOk: function (v) { state.ui.draft.text = v; save(); } }); },
    'feel-save': function (el) {
      var d = state.ui.draft;
      if (!d.feeling) { shudder(el); flash('feel', 'Pick a face first.', 'warn'); paintRegion('feel'); return; }
      state.diary.push({ id: 'd' + Date.now(), date: today(), time: timeNow(), feeling: d.feeling, energy: d.energy, text: d.text, shared: false });
      state.ui.draft = { feeling: null, energy: null, text: '' };
      flash('feel', 'Entry saved. Private.');
      save(); paintRegion('feel'); paintSlices();
    },
    'entry-ask': function (el) { T.confirm = 'entry:' + el.dataset.id; paintRegion('feel'); focusKey('act=entry-keep|id=' + el.dataset.id); },
    'entry-keep': function (el) { var id = el.dataset.id; T.confirm = null; paintRegion('feel'); focusKey('act=entry-ask|id=' + id); },
    'entry-del': function (el) {
      state.diary = state.diary.filter(function (e) { return e.id !== el.dataset.id; });
      T.confirm = null; flash('feel', 'Entry deleted.');
      save(); paintRegion('feel'); paintSlices();
      focusKey('act=feel-save');
    },

    /* session logging */
    'ex': function (el) { T.openEx = T.openEx === el.dataset.ex || (T.openEx == null && el.getAttribute('aria-expanded') === 'true') ? '' : el.dataset.ex; refresh(); },
    'warm': function (el) { var L = logFor(route.iso); L.warm[+el.dataset.i] = el.checked; commit(route.iso); },
    'tick': function (el) {
      var x = exRef(el), s = x.e.sets[x.i];
      if (!s.done && x.b.mode === 'db' && s.kg == null) { A.kg(el, true); return; }
      s.done = !s.done; afterSet(x); refresh();
    },
    'reps': function (el) {
      var x = exRef(el), s = x.e.sets[x.i], rounds = x.id === 'bag-rounds';
      openKeypad({ title: x.b.name + (x.e.sets.length > 1 ? ': set ' + (x.i + 1) : ''), cue: rounds ? 'ROUNDS' : 'REPS', unit: x.b.unit, value: s.r, max: rounds ? 20 : 200, onOk: function (v) { s.r = v; afterSet(x); } });
    },
    'kg': function (el, thenDone) {
      var x = exRef(el), s = x.e.sets[x.i];
      openKeypad({ title: x.b.name + ': weight', cue: 'KG', unit: 'kg', value: s.kg, dec: true, max: 60, onOk: function (v) {
        var old = s.kg; s.kg = v;
        x.e.sets.forEach(function (o, j) { if (j > x.i && !o.done && (o.kg == null || o.kg === old)) { o.kg = v; } });
        if (thenDone === true) { s.done = true; }
        afterSet(x);
      } });
    },
    'secs': function (el) {
      var x = exRef(el), s = x.e.sets[x.i], key = x.id + ':' + x.i, title = x.b.name + (x.e.sets.length > 1 ? ': ' + (x.i + 1) + ' of ' + x.e.sets.length : '');
      function saveSecs(v) { s.s = v; s.done = true; afterSet(x); }
      openTimer({
        title: title, target: x.b.lo,
        slot: { get: function () { return x.L.timers[key]; }, set: function (v) { if (v) { x.L.timers[key] = v; } else { delete x.L.timers[key]; } commit(route.iso); } },
        type: function () { openKeypad({ title: title, cue: 'SECS', unit: 'sec', value: s.s, max: 3600, onOk: function (v) { delete x.L.timers[key]; saveSecs(v); } }); },
        onOk: saveSecs
      });
    },
    'effort': function (el) {
      var x = exRef(el);
      openScale({ title: x.b.name + ': effort', value: x.e.effort, min: EFFORT.min, max: EFFORT.max, low: EFFORT.low, high: EFFORT.high, onOk: function (v) {
        x.e.effort = v; commit(route.iso);
        if (exDone(x.e)) { T.openEx = null; } else { T.openEx = x.id; }
      } });
    },
    'addset': function (el) { var x = exRef(el), last = x.e.sets[x.e.sets.length - 1], c = JSON.parse(JSON.stringify(last)); c.done = false; x.e.sets.push(c); afterSet(x); refresh(); },
    'rmset': function (el) { var x = exRef(el); if (x.e.sets.length < 2) { shudder(el); return; } x.e.sets.pop(); delete x.L.timers[x.id + ':' + x.e.sets.length]; afterSet(x); refresh(); },
    'p-mins': function () {
      var L = logFor(route.iso);
      openKeypad({ title: 'Time pushed', cue: 'MINS', unit: 'min', value: L.push.secs ? Math.round(L.push.secs / 60) : null, max: 600, onOk: function (v) { L.push.secs = v * 60; delete L.timers.push; commit(route.iso); } });
    },
    'p-timer': function () {
      var L = logFor(route.iso);
      openTimer({ title: 'Push timer', target: L.mins ? L.mins * 60 : 0,
        slot: { get: function () { return L.timers.push; }, set: function (v) { if (v) { L.timers.push = v; } else { delete L.timers.push; } commit(route.iso); } },
        type: function () { A['p-mins'](); },
        onOk: function (secs) { L.push.secs = secs; commit(route.iso); } });
    },
    'p-miles': function () { var L = logFor(route.iso); openKeypad({ title: 'Distance', cue: 'MILES', unit: 'miles', value: L.push.miles, dec: true, max: 60, onOk: function (v) { L.push.miles = v; commit(route.iso); } }); },
    'p-route': function () { var L = logFor(route.iso); openText({ title: 'Route', label: 'Where did you go?', value: L.push.route, max: 300, onOk: function (v) { L.push.route = v; commit(route.iso); } }); },
    'p-steve': function () { var L = logFor(route.iso); L.push.steve = !L.push.steve; commit(route.iso); refresh(); },
    'y-mins': function () { var L = logFor(route.iso); openKeypad({ title: 'Yoga time', cue: 'MINS', unit: 'min', value: L.yoga.secs ? Math.round(L.yoga.secs / 60) : null, max: 180, onOk: function (v) { L.yoga.secs = v * 60; delete L.timers.yoga; commit(route.iso); } }); },
    'y-timer': function () {
      var L = logFor(route.iso);
      openTimer({ title: 'Yoga timer', down: P.sessions.yoga.mins * 60,
        slot: { get: function () { return L.timers.yoga; }, set: function (v) { if (v) { L.timers.yoga = v; } else { delete L.timers.yoga; } commit(route.iso); } },
        type: function () { A['y-mins'](); },
        onOk: function (secs) { L.yoga.secs = secs; commit(route.iso); } });
    },
    'w-effort': function () { var L = logFor(route.iso); openScale({ title: 'Overall effort', value: L.effort, min: EFFORT.min, max: EFFORT.max, low: EFFORT.low, high: EFFORT.high, onOk: function (v) { L.effort = v; commit(route.iso); } }); },
    'w-breath': function () { var L = logFor(route.iso); openScale({ title: 'Breathlessness', value: L.breath, min: BREATH.min, max: BREATH.max, low: BREATH.low, high: BREATH.high, onOk: function (v) { L.breath = v; commit(route.iso); } }); },
    'w-note': function () { var L = logFor(route.iso); openText({ title: 'Session note', label: 'Anything worth remembering?', value: L.note, max: 600, onOk: function (v) { L.note = v; commit(route.iso); } }); },
    'finish': function (el) {
      var L = logFor(route.iso), firstEver = totalDone() === 0;
      if (!logHasContent(L)) { shudder(el); flash('finish', L.push ? 'Add the time you pushed, then save.' : L.yoga ? 'Add the time you did, then save.' : 'Nothing is ticked yet. Tick what you did, then save.'); refresh(); return; }
      var was = L.status;
      L.status = 'done'; L.doneAt = L.doneAt || Date.now();
      commit(route.iso);
      state.ui.focus = route.iso <= today() ? route.iso : today(); state.ui.focusOn = today(); state.ui.region = 'session'; save();
      flash('session', was === 'done' ? 'Changes saved.' : (firstEver ? 'First session saved. Nice work.' : 'Session saved. Nice work.'));
      go('#/');
    },
    'log-ask': function () { T.confirm = 'log'; refresh(); focusKey('act=log-keep'); },
    'log-keep': function () { T.confirm = null; refresh(); focusKey('act=log-ask'); },
    'safe-ask': function (el) { T.confirm = 'safe:' + el.dataset.id; refresh(); focusKey('act=safe-keep|id=' + el.dataset.id); },
    'safe-keep': function (el) { T.confirm = null; refresh(); focusKey('act=safe-ask|id=' + el.dataset.id); },
    'safe-del': function (el) {
      state.safety = state.safety.filter(function (e) { return e.id !== el.dataset.id; });
      T.confirm = null; save();
      flash('settings:safe', 'Safety log entry deleted.');
      refresh(); focusHead();
    },
    'log-del': function () {
      /* Clearing a day's log also clears what the safety card logged for it */
      state.safety = state.safety.filter(function (e) { return e.iso !== route.iso; });
      delete state.sessions[route.iso]; delete T.drafts[route.iso]; save();
      flash('session', 'Log cleared.');
      go('#/');
    },

    /* test */
    't-date': function () { var id = route.id; openDate({ title: 'Test date', value: testRec(id).date, min: addDays(P.start, -14), max: P.race, onOk: function (v) { setTest(id, function (t) { t.date = v; }); } }); },
    'tf': function (el) {
      var id = route.id, f = testField(el.dataset.f), t = testRec(id);
      function put(v) { setTest(id, function (r) { r[f.id] = v; if (r.timers) { delete r.timers[f.id]; } }); }
      function typeIt() { openKeypad({ title: f.label, cue: f.cue, unit: f.unit, value: t[f.id], dec: f.dec, max: f.max, onOk: put }); }
      if (f.scale) { openScale({ title: f.label, value: t[f.id], min: f.scale[0], max: f.scale[1], low: EFFORT.low, high: EFFORT.high, onOk: put }); }
      else if (f.timed) {
        openTimer({ title: f.label, cap: f.max,
          slot: { get: function () { return testRec(id).timers ? testRec(id).timers[f.id] : null; }, set: function (v) { setTest(id, function (r) { r.timers = r.timers || {}; if (v) { r.timers[f.id] = v; } else { delete r.timers[f.id]; } }); } },
          type: typeIt, onOk: put });
      } else { typeIt(); }
    },
    'tb': function (el) {
      var id = route.id, f = testField(el.dataset.f);
      openScale({ title: 'Breathlessness after ' + f.label.toLowerCase(), value: testRec(id).breath[f.id], min: BREATH.min, max: BREATH.max, low: BREATH.low, high: BREATH.high, onOk: function (v) { setTest(id, function (r) { r.breath[f.id] = v; }); } });
    },
    't-style': function (el) { setTest(route.id, function (r) { r.style = el.dataset.v; }); refresh(); },
    't-count': function () { openTimer({ title: 'Band push stroke: 2 minutes', down: 120, noValue: true, onOk: function () {} }); },
    't-notes': function () { var id = route.id; openText({ title: 'Test notes', label: 'Anything to remember about this test?', value: testRec(id).notes, max: 800, onOk: function (v) { setTest(id, function (r) { r.notes = v; }); } }); },
    't-save': function (el) {
      var id = route.id, t = testRec(id), any = P.testBody.concat(P.testItems).some(function (f) { return t[f.id] != null; });
      if (!any) { shudder(el); flash('test', 'Nothing entered yet. Tap a row to add a result.', 'warn'); refresh(); return; }
      var first = !t.saved;
      setTest(id, function (r) { r.saved = true; r.savedAt = r.savedAt || Date.now(); delete r.stop; });
      flash('test', first ? testDef(id).name + ' saved. ' + (id === 'start' ? 'Nice work.' : 'Starting weights recalculated.') : 'Changes saved.' + (id === 'start' ? '' : ' Starting weights recalculated.'));
      refresh();
      var card = $('#main .note.ok'); if (card) { card.scrollIntoView({ block: 'center', behavior: reduced() ? 'auto' : 'smooth' }); }
    },

    /* dumbbells and settings */
    'db': function (el) {
      var w = +el.dataset.w, own = state.settings.dumbbells, i = own.indexOf(w);
      if (i >= 0) { own.splice(i, 1); } else { own.push(w); own.sort(function (a, b) { return a - b; }); }
      save(); refresh();
    },
    'db-add': function () {
      openKeypad({ title: 'Another dumbbell', cue: 'KG', unit: 'kg', dec: true, max: 60, onOk: function (v) {
        if (v > 0 && state.settings.dumbbells.indexOf(v) < 0) { state.settings.dumbbells.push(v); state.settings.dumbbells.sort(function (a, b) { return a - b; }); save(); }
      } });
    },
    'dayb-phase': function (el) { T.daybookPhase = el.dataset.p; T.msg = null; refresh(); },
    'dayb-get': function () {
      var id = T.daybookPhase || exportPhaseDefault(), name = '26-2-rounds-' + id + '-daybook.txt';
      deliverFile(name, daybookText(id), function (ok) {
        if (ok === null) { return; }
        if (ok) { flash('daybook', 'File ready: ' + name + '. Add it in Daybook, then check what it read before you tick Add.'); }
        else { flash('daybook', 'This browser would not make the file. Try again in Safari or Chrome.', 'warn'); }
        refresh();
      });
    },
    'set-chair': function () { state.settings.hasChair = !state.settings.hasChair; save(); refresh(); },
    'pretend': function () {
      openDate({ title: 'Pretend today is', value: state.ui.pretend || realToday(), min: addDays(P.start, -7), max: addDays(P.race, 7), onOk: function (v) {
        state.ui.pretend = v === realToday() ? null : v; state.ui.focus = null; save();
        flash('settings:pretend', state.ui.pretend ? 'The app now thinks it is ' + fmtLong(v) + '.' : 'Back to real today.');
      } });
    },
    'clear-ask': function () { T.confirm = 'clear'; refresh(); focusKey('act=clear-no'); },
    'clear-no': function () { T.confirm = null; refresh(); focusKey('act=clear-ask'); },
    'clear-yes': function () {
      state = fresh(); T.drafts = {}; T.testDrafts = {}; T.confirm = null; save();
      try { localStorage.removeItem(KEY + '.damaged'); } catch (e) { /* nothing more to do */ }
      flash('settings:data', 'All data cleared.');
      refresh();
      focusKey('act=clear-ask');
    }
  };

  /* ================= Events ================= */
  document.addEventListener('click', function (e) {
    var el = e.target.closest ? e.target.closest('[data-act]') : null;
    if (!el || el.tagName === 'INPUT') { return; }
    var fn = A[el.dataset.act];
    var m0 = T.msg;
    if (fn) { e.preventDefault(); fn(el); if (T.msg && T.msg !== m0) { settle(); } }
  });
  document.addEventListener('change', function (e) {
    var el = e.target;
    if (el && el.dataset && el.dataset.act === 'warm') { A.warm(el); }
  });
  document.addEventListener('keydown', function (e) {
    if (!tool) {
      /* Left and right move the diary from anywhere on Today, unless something is being typed or picked */
      if (route.name === 'today' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey &&
          !(e.target.closest && e.target.closest('input, textarea, select, [contenteditable]'))) {
        e.preventDefault();
        stepDayKey(e.key === 'ArrowLeft' ? -1 : 1, e.target);
      }
      return;
    }
    if (e.key === 'Escape') { e.preventDefault(); toolX(); return; }
    if (e.key === 'Tab') {
      tool.tabbed = true;
      var f = $$('#tool button, #tool textarea, #tool input').filter(function (x) { return !x.disabled && x.offsetParent !== null; });
      if (!f.length) { return; }
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && (document.activeElement === first || !$('#tool').contains(document.activeElement))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      return;
    }
    if (tool.onKey && !e.ctrlKey && !e.metaKey && !e.altKey && tool.onKey(e)) { e.preventDefault(); }
  });
  window.addEventListener('popstate', function () {
    if (tool) { closeTool(true); }
    /* Something that has to wait until a tool has fully closed, such as going to another screen */
    var f = T.afterPop;
    T.afterPop = null;
    if (f) { f(); }
  });
  window.addEventListener('hashchange', function () { if (tool) { closeTool(true); } navigate(); });
  var resizeT = null, lastW = window.innerWidth, wasWide = wide();
  window.addEventListener('resize', function () {
    footPad();
    if (wide() !== wasWide) {
      wasWide = wide();
      /* Only Today is laid out differently on a wide screen, so only Today is drawn again */
      if (!tool && route.name === 'today') {
        /* Keep the card in use open, and the focus on something, when the layout changes */
        var fa = document.activeElement, had = !!fa && fa !== document.body && $('#main').contains(fa);
        var sec = had && fa.closest ? fa.closest('.region') : null, rid = sec ? sec.id.slice(3) : null;
        if (rid && !wasWide) { state.ui.region = rid; save(); }
        refresh();
        fa = document.activeElement;
        if (had && (!fa || fa === document.body)) {
          var to = (rid ? ($('#rg-' + rid + ' .region-h[tabindex]') || $('#rg-' + rid + ' .region-h button')) : ($('#diary .focus-day') || $('#diary .cell.is-focus'))) || $('#main h2');
          if (to) { to.focus({ preventScroll: true }); }
          fa = document.activeElement;
        }
        if (fa && fa !== document.body) { fa.scrollIntoView({ block: 'nearest' }); }
      }
    } else if (window.innerWidth === lastW) { return; }
    /* The diary is measured again once the new width has settled */
    lastW = window.innerWidth;
    clearTimeout(resizeT);
    resizeT = setTimeout(function () { if (route.name === 'today' && !tool) { paintDiary(); } }, 150);
  });
  /* If the app is left open overnight, move on to the new day when it is next looked at */
  var openedOn = realToday();
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && realToday() !== openedOn) { openedOn = realToday(); if (!tool) { refresh(); } }
  });

  /* ================= Start ================= */
  function logoFallback(img) {
    var s = document.createElement('span');
    s.className = 'pc-name';
    s.textContent = 'Pancreatic Cancer UK';
    if (img.parentNode) { img.parentNode.replaceChild(s, img); }
  }
  $$('img[data-logo]').forEach(function (img) {
    if (img.complete && !img.naturalWidth) { logoFallback(img); }
    else { img.addEventListener('error', function () { logoFallback(img); }); }
  });
  $('#gear').innerHTML = ic('sliders', 26);
  $('#ver').textContent = 'Version ' + VERSION;
  navigate();
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch(function () { /* offline support is a bonus */ });
  }
})();
