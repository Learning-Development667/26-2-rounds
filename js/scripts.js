/* 26.2 Rounds. All logic, one IIFE, vanilla JS.
   Stage 1: plan engine, Today screen (bifocal diary, History, four regions),
   session logging with tools, Start Line test, Settings. localStorage only.
   Stage 2: chemo, cancelled and away dates, repeat-a-week, retests,
   progression nudges, the round timer and the safety card.
   Stage 3: sync, sign-in, the supporter page, comments, cheers, shared diary
   entries and updates, JustGiving. All of it waits for js/config.js. */
(function () {
  'use strict';

  var VERSION = '1.1.1';
  var P = window.PLAN;
  var KEY = 'rounds262';
  var SCHEMA = 6;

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
      settings: { dumbbells: [], hasChair: false, easyAfterChemo: false, helpline: '', sound: true, jgUrl: '', intro: '', raised: null },
      plan: {
        /* Chemo and away dates start empty. Mark's own are in his saved log and come with sync. */
        chemo: [],
        away: [],
        /* repeats: plan weeks that each run one extra time (a week listed twice runs three times).
           repeatNo: offers turned down, by calendar week. */
        cancelled: {}, repeats: [], repeatNo: {}, ack: {}
      },
      sessions: {}, tests: {}, diary: [],
      updates: [],  /* short training updates Mark posts to the supporter page */
      pub: {},      /* what is on the supporter page now, so only changes are sent */
      stamps: {},   /* when each part of the log last changed, for merging two devices */
      safety: [],  /* sessions stopped from the safety card. Always private. */
      weights: {}, /* weekly weight in kg, by date. Always private. */
      ui: { region: 'session', view: 'diary', histN: 14, focus: null, focusOn: null, pretend: null, cele: null, draft: { feeling: null, energy: null, text: '', shared: false, photo: null, alt: '' } }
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
    s.settings.jgUrl = jgClean(s.settings.jgUrl);
    s.settings.intro = s.settings.intro.slice(0, 400);
    var rs = s.settings.raised;
    s.settings.raised = obj(rs) && numOr(rs.amt, -1) >= 0 && isIso(rs.date) ? { amt: Math.min(numOr(rs.amt, 0), 1e8), date: rs.date } : null;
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
    /* Milestones already celebrated on this device, and the longest push so far */
    var ce = s.ui.cele;
    s.ui.cele = obj(ce) && obj(ce.seen) ? { seen: Object.keys(ce.seen).filter(function (k) { return /^[a-z0-9:]{1,24}$/.test(k); }).reduce(function (o, k) { o[k] = 1; return o; }, {}), best: Math.max(0, numOr(ce.best, 0)) } : null;
    var wt = obj(s.weights) ? s.weights : {};
    s.weights = {};
    Object.keys(wt).sort().forEach(function (k) { var v = numOr(wt[k], NaN); if (isIso(k) && v >= 30 && v <= 250) { s.weights[k] = Math.round(v * 10) / 10; } });
    s.ui.focus = isIso(s.ui.focus) ? s.ui.focus : null;
    s.ui.region = ['session', 'feel', 'progress', 'supporters'].indexOf(s.ui.region) >= 0 ? s.ui.region : 'session';
    s.ui.view = s.ui.view === 'history' ? 'history' : 'diary';
    s.ui.histN = [7, 14, 21].indexOf(s.ui.histN) >= 0 ? s.ui.histN : 14;
    var dr = obj(s.ui.draft) ? s.ui.draft : {};
    s.ui.draft = { feeling: dr.feeling >= 1 && dr.feeling <= 5 ? Math.round(dr.feeling) : null, energy: dr.energy >= 1 && dr.energy <= 5 ? Math.round(dr.energy) : null, text: typeof dr.text === 'string' ? dr.text : '', shared: dr.shared === true, photo: isPid(dr.photo) ? dr.photo : null, alt: typeof dr.alt === 'string' ? dr.alt.slice(0, 120) : '' };
    s.diary = (Array.isArray(s.diary) ? s.diary : []).filter(function (e) { return obj(e) && isIso(e.date) && e.feeling >= 1 && e.feeling <= 5; }).map(function (e, i) {
      return { id: /^d\d{6,20}$/.test(e.id) ? e.id : 'd' + i + '0' + Date.now(), date: e.date, time: /^\d\d:\d\d$/.test(e.time) ? e.time : '00:00', feeling: Math.round(e.feeling), energy: e.energy >= 1 && e.energy <= 5 ? Math.round(e.energy) : null, text: typeof e.text === 'string' ? e.text : '', shared: e.shared === true, photo: isPid(e.photo) ? e.photo : null, alt: typeof e.alt === 'string' ? e.alt.slice(0, 120) : '' };
    });
    s.updates = (Array.isArray(s.updates) ? s.updates : []).filter(function (u) { return obj(u) && isIso(u.date) && typeof u.text === 'string' && u.text; }).slice(-200).map(function (u, i) {
      return { id: /^u\d{6,20}$/.test(u.id) ? u.id : 'u' + i + '0' + Date.now(), date: u.date, time: /^\d\d:\d\d$/.test(u.time) ? u.time : '00:00', text: u.text.slice(0, 600), photo: isPid(u.photo) ? u.photo : null, alt: typeof u.alt === 'string' ? u.alt.slice(0, 120) : '' };
    });
    var pb = obj(s.pub) ? s.pub : {};
    s.pub = {};
    Object.keys(pb).forEach(function (k) { if ((k === '~sum' || isUpId(k)) && typeof pb[k] === 'string' && pb[k].length < 40) { s.pub[k] = pb[k]; } });
    var sp = obj(s.stamps) ? s.stamps : {};
    s.stamps = {};
    Object.keys(sp).forEach(function (k) { if (k.length < 40 && k.indexOf('__') < 0 && typeof sp[k] === 'number' && sp[k] > 0 && isFinite(sp[k])) { s.stamps[k] = sp[k]; } });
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
    try { return unseed(migrate(JSON.parse(raw)), JSON.parse(raw)); }
    catch (e) { try { localStorage.setItem(KEY + '.damaged', raw); } catch (e2) { /* nothing more to do */ } return fresh(); }
  }
  /* Up to version 4 every new copy of the app started with Mark's chemo and away dates filled in, so a
     supporter's phone that once opened it may still hold them. On a device that is not signed in and has
     nothing else of Mark's, those lists are the old starting values: take them off, and save straight away
     without noting a change, so the phone stays a supporter's. Mark's own devices keep theirs. */
  /* A fingerprint of the starting dates that versions before 0.5.0 came with, so the dates themselves are not in this file */
  var OLD_DATES = '6f5a89c5';
  function fnv(str) { var h = 0x811c9dc5, i; for (i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return ('0000000' + h.toString(16)).slice(-8); }
  function unseed(s, old) {
    var signed = false;
    try { signed = !!localStorage.getItem(KEY + '.auth'); } catch (e) { signed = false; }
    if (!old || +old.v >= 5 || signed || (!s.plan.chemo.length && !s.plan.away.length)) { return s; }
    var b = migrate(fresh()), same = function (a, d) { return JSON.stringify(a) === JSON.stringify(d); };
    /* Anything at all in the saved copy, even something this version could not read, means it is Mark's */
    var some = function (x) { return x && typeof x === 'object' && Object.keys(x).length > 0; };
    if (['sessions', 'tests', 'diary', 'updates', 'safety', 'stamps', 'weights'].some(function (k) { return some(old[k]); })) { return s; }
    var only = !Object.keys(s.sessions).length && !Object.keys(s.tests).length && !s.diary.length && !s.updates.length && !s.safety.length &&
      !Object.keys(s.stamps).length && same(s.settings, b.settings) &&
      Object.keys(b.plan).every(function (k) { return k === 'chemo' || k === 'away' || same(s.plan[k], b.plan[k]); });
    /* Only the exact list the old versions came with is taken off. Any date Mark added or moved stays. */
    if (!only || fnv(s.plan.chemo.slice().sort().join(',') + '|' + s.plan.away.map(function (r) { return r.from + '/' + r.to; }).sort().join(',')) !== OLD_DATES) { return s; }
    s.plan.chemo = []; s.plan.away = [];
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* it will be cleared next time */ }
    return s;
  }
  function save() {
    stamp();
    try { localStorage.setItem(KEY, JSON.stringify(state)); storageOk = true; }
    catch (e) { storageOk = false; }
  }
  var state = load();
  /* Each save notes which parts of the log changed and when. Sync uses that to merge two devices. */
  var lastParts = explode(state);
  function stamp() {
    var now = explode(state), t = Date.now(), changed = false;
    /* A change made here is always newer than the copy it was made to, even if this device's clock is behind */
    function mark(k) { state.stamps[k] = Math.max(t, (+state.stamps[k] || 0) + 1); changed = true; }
    Object.keys(now).forEach(function (k) { if (now[k] !== lastParts[k]) { mark(k); } });
    Object.keys(lastParts).forEach(function (k) { if (!own(now, k)) { mark(k); } });
    lastParts = now;
    if (changed) { markDirty(); }
  }
  /* The log as it starts out, for telling what has been changed */
  var blank = null;
  function blankLog() { return blank || (blank = migrate(fresh())); }
  /* Is anything of Mark's on this device? Any part of the log that is not as it starts out counts: plan changes, the helpline number and the safety log too. */
  function hasContent() {
    var b = blankLog();
    function differs(a, d) { return Object.keys(d).some(function (k) { return JSON.stringify(a[k]) !== JSON.stringify(d[k]); }); }
    return Object.keys(state.sessions).length > 0 || Object.keys(state.tests).length > 0 || state.diary.length > 0 || state.updates.length > 0 || state.safety.length > 0 || Object.keys(state.weights).length > 0 ||
      Object.keys(state.stamps).length > 0 || differs(state.settings, b.settings) || differs(state.plan, b.plan);
  }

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
    ext: '<path d="M14 5h5v5M19 5l-8 8M11 7H6a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-5"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>',
    camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.500"/>',
    people: '<circle cx="9" cy="8" r="3.200"/><path d="M3 19a6 6 0 0 1 12 0M16 5.200a3.200 3.200 0 0 1 0 5.600M17.500 14.300A6 6 0 0 1 21 19"/>',
    chevR: '<path d="M9 5l7 7-7 7"/>',
    chevD: '<path d="M5 9l7 7 7-7"/>',
    heart: '<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.500-7 10-7 10z"/>',
    chart: '<path d="M5 20V11M11 20V5M17 20v-7M21 20H3"/>',
    scale: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M8 10a4 4 0 0 1 8 0M12 10l2-2"/>',
    download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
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
  var KIND_ICON = { strengthA: 'dumbbell', strengthB: 'dumbbell', bag: 'glove', yoga: 'leaf', chair: 'wheel', band: 'band', bands: 'band', long: 'route', easy: 'route', travel: 'travel', rest: 'moon', off: 'moon', chemo: 'drop', test: 'clip', race: 'flag', before: 'dots', after: 'dots' };
  var STATUS_WORD = { planned: 'Planned', progress: 'In progress', done: 'Done', cancelled: 'Cancelled', chemo: 'Chemo', rest: 'Rest', optional: 'Optional', missed: 'Not logged', stopped: 'Stopped early' };

  /* ================= Plan engine ================= */
  var TRAIN = { strengthA: 1, strengthB: 1, bag: 1, chair: 1, band: 1, bands: 1, long: 1, easy: 1, travel: 1 };
  var COUNTS = { strengthA: 1, strengthB: 1, bag: 1, chair: 1, band: 1, bands: 1, long: 1, easy: 1, travel: 1, test: 1, race: 1 };
  var LOGGABLE = { strengthA: 1, strengthB: 1, bag: 1, chair: 1, band: 1, bands: 1, long: 1, easy: 1, travel: 1, race: 1, yoga: 1, chemo: 1 };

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
    /* Start Line test: on its planned day, or another planned day if that is when it was done */
    if (p.kind === 'test' && p.test === 'start' && testSaved('start')) {
      var sd = testDef('start').dates, used = sd.indexOf(state.tests.start.date) >= 0 ? state.tests.start.date : sd[0];
      if (iso !== used) { p.kind = 'rest'; p.test = null; }
    }
    var rt = P.tests.filter(function (t) { return t.id !== 'start' && t.dates.indexOf(iso) >= 0; })[0];
    if (rt) { p.kind = 'test'; p.test = rt.id; p.when = ''; }
    if (isAway(iso)) { p.away = true; if (TRAIN[p.kind]) { p.kind = 'travel'; delete p.mins; } }
    if (p.kind === 'travel' || p.kind === 'bands' || (p.kind === 'bag' && (P.phases[p.phase].bag || {}).shadow)) { p.when = ''; }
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
    } else if (kind === 'band' || kind === 'bands' || kind === 'travel') {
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
    return p.phase === 'light' ? 'build' : 'foundation';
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
  function deliverFile(name, text, done, type) {
    var file = null;
    type = type || 'text/plain';
    try { file = new File([text], name, { type: type }); } catch (e) { file = null; }
    if (file && navigator.canShare && navigator.canShare({ files: [file] }) && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
      navigator.share({ files: [file], title: name }).then(function () { done(true); }).catch(function (err) {
        if (err && err.name === 'AbortError') { done(null); return; }
        /* Sharing was refused, for example because getting the file ready took a moment: download it instead */
        plain();
      });
      return;
    }
    plain();
    function plain() {
    try {
      var url = URL.createObjectURL(new Blob([text], { type: type })), a = document.createElement('a');
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      done(true);
    } catch (e2) { done(false); }
    }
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
    if (!n || tool || getComputedStyle(n).visibility === 'hidden') { return; }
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
  function flash(r, text, kind, icon) { $$('#main [data-msg]').forEach(function (m) { m.remove(); }); T.msg = { r: r, text: text, kind: kind || '', icon: icon || '' }; say(text); }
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
  /* The laser turns for 5 seconds after the screen or its region opens, then rests (WCAG 2.2.2).
     A card drawn again later picks up where the turn has got to, so it does not start over. */
  var laserT = Date.now();
  function laser(inner, cls) {
    var gone = Math.min(5, (Date.now() - laserT) / 1000);
    return '<div class="laser" style="--ld:-' + gone.toFixed(2) + 's"><div class="laser-in' + (cls ? ' ' + cls : '') + '">' + inner + '</div></div>';
  }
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
        if (o.min != null && v < o.min) { bad(o.minWhy || 'That looks too low. Check the number.'); return false; }
        if (o.onOk(v) === false) { return false; }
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
    /* One layout at every width: a week of days in a row (or the History grid), then the four sections as cards that
       the browser balances into two columns when there is room, so no column leaves a hole under it */
    var nav = '<div class="diary-nav"><button class="btn quiet icon-only" data-act="step" data-n="-1" id="nav-prev">' + ic('chevL', 20) + '</button>' +
      '<button class="btn quiet icon-only" data-act="step" data-n="1" id="nav-next">' + ic('chevR', 20) + '</button></div>';
    h += '<div class="today"><section class="pane-l" aria-label="Training diary"><div class="diary-bar"><p class="wk" id="wk"></p>' + nav + '</div>' +
      '<div id="histbar"></div><div id="diary" tabindex="-1"></div>' +
      '<div class="diary-foot"><div class="seg seg-view" role="group" aria-label="Diary view">' +
        '<button data-act="view" data-v="diary" aria-pressed="' + (state.ui.view === 'diary') + '">Week</button>' +
        '<button data-act="view" data-v="history" aria-pressed="' + (state.ui.view === 'history') + '">' + ic('grid', 18) + 'History</button></div>' +
      '<button class="btn quiet slim" data-act="goto-today">Today</button></div></section>';
    var regs = REGIONS.map(function (r) {
      var inner = '<span class="ri">' + ic(r.icon, 20) + '</span><span class="rg"><span class="rt" id="rt-' + r.id + '">' + r.name + '</span>' +
        '<span class="slice" id="sl-' + r.id + '"></span></span>';
      return '<section class="region open" id="rg-' + r.id + '" aria-labelledby="rt-' + r.id + '">' +
        '<h3 class="region-h" tabindex="-1"><span class="region-hd">' + inner + '</span></h3>' +
        '<div class="region-body" id="rb-' + r.id + '"><div class="region-in"><div class="region-pad" id="rp-' + r.id + '"></div></div></div></section>';
    });
    h += '<div class="stack" id="stack">' + regs.join('') + '</div></div>';
    return h;
  }
  function afterToday() {
    /* Supporters is always on show, so new comments and cheers are fetched whenever Today is drawn (at most every 15 s) */
    if (isOwner()) { loadPublic(Date.now() - S.at > 15000); }
    paintDiary();
    REGIONS.forEach(function (r) { paintRegion(r.id); });
    paintSlices();
    bindDiary();
  }

  /* ----- The diary: a week of days in a row ----- */
  /* A short word under each day of the week row */
  var KIND_ABBR = { strengthA: 'Str A', strengthB: 'Str B', bag: 'Bag', yoga: 'Yoga', chair: 'Chair', band: 'Band', bands: 'Bands', long: 'Long', easy: 'Easy', travel: 'Travel', rest: 'Rest', off: 'Off', chemo: 'Chemo', test: 'Test', race: 'Race' };
  function dayWord(p, st) {
    if (st === 'done') { return 'Done'; }
    if (st === 'cancelled') { return 'Skipped'; }
    if (st === 'stopped') { return 'Stopped'; }
    return KIND_ABBR[p.kind] || p.short || '';
  }
  function stripHtml(iso) {
    var r = range();
    if (iso < r.lo || iso > r.hi) { return '<span class="day strip out" aria-hidden="true"><span class="dw">' + WD3[dow(iso)] + '</span><span class="dn">' + toDate(iso).getUTCDate() + '</span></span>'; }
    var p = dayPlan(iso), st = dayStatus(p), d = toDate(iso);
    return '<button class="day strip st-' + st + (iso === today() ? ' is-today' : '') + '" data-act="focus" data-iso="' + iso + '">' +
      '<span class="dw">' + WD3[p.dow] + '</span> <span class="dn">' + d.getUTCDate() + '</span> ' +
      '<span class="vh">' + MO[d.getUTCMonth()] + '. ' + esc(p.title) + '. ' + STATUS_WORD[st] + '.' + (iso === today() ? ' Today.' : '') + '</span>' +
      '<span class="dt" aria-hidden="true">' + esc(dayWord(p, st)) + '</span><span class="bar"></span></button>';
  }
  function focusHtml(iso) {
    var p = dayPlan(iso), st = dayStatus(p), d = toDate(iso), isT = iso === today();
    return '<button class="day focus-day st-' + st + (isT ? ' is-today' : '') + '" data-act="region" data-r="session" data-fd="1">' +
      '<span class="dw">' + (isT ? 'Today<span class="vh">, ' + WD[p.dow] + '</span>' : WD3[p.dow]) + '</span> <span class="dn">' + d.getUTCDate() + '</span> ' +
      '<span class="vh">' + MO[d.getUTCMonth()] + '. ' + esc(p.title) + '. ' + STATUS_WORD[st] + '.</span>' +
      '<span class="dt" aria-hidden="true">' + esc(dayWord(p, st)) + '</span><span class="vh">. Show the session.</span><span class="bar"></span></button>';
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
    return '<div class="hist" role="group" aria-label="History"><div class="hist-head" aria-hidden="true">' + WD3.map(function (w) { return '<span>' + w + '</span>'; }).join('') + '</div><div class="hist-grid">' + cells + '</div></div>';
  }
  function paintDiary(dir) {
    var host = $('#diary');
    if (!host) { return; }
    var f = state.ui.focus, hadFocus = host.contains(document.activeElement), hist = state.ui.view === 'history', i, iso, h = '';
    if (hist) { h = historyHtml(); }
    else {
      /* The week the day is in, Monday to Sunday, in one row */
      var mon = addDays(f, -dow(f));
      for (i = 0; i < 7; i++) { iso = addDays(mon, i); h += iso === f ? focusHtml(iso) : stripHtml(iso); }
      h = '<div class="bifocal">' + h + '</div>';
    }
    host.innerHTML = h;
    host.style.touchAction = hist ? 'pan-y' : 'none';
    /* Browsers that know pan-down scroll the page themselves; the rest ignore this line and keep 'none' */
    if (!hist) { host.style.touchAction = 'pan-down'; }
    var wkKey = hist ? 'h' + f : addDays(f, -dow(f));
    if (dir && host.firstChild && (hist || host.dataset.wk !== wkKey)) { host.firstChild.classList.add(dir > 0 ? 'slide-l' : 'slide-r'); }
    host.dataset.wk = wkKey;
    var p = dayPlan(f);
    $('#wk').textContent = p.week != null ? 'Week ' + p.week + (p.repeat ? ', again' : '') + ' · ' + P.phases[p.phase].name : (p.kind === 'before' ? 'Starts ' + fmtDay(P.start) : 'Plan finished');
    $('#histbar').innerHTML = hist ? '<div class="diary-bar"><p class="wk">' + esc(histRangeText()) + '</p><div class="seg" role="group" aria-label="Days shown">' + [7, 14, 21].map(function (k) {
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
    paintDiary(dir); paintRegion('session'); paintRegion('feel'); paintSlices();
    var p = dayPlan(iso);
    say(fmtLong(iso) + '. ' + p.title + '. ' + STATUS_WORD[dayStatus(p)] + '.');
    return true;
  }
  function stepDay(n) {
    var r = range(), step = state.ui.view === 'history' ? n * 7 : n, to = addDays(state.ui.focus, step);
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
    if (state.ui.view === v) { return; }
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
        var days = state.ui.view === 'diary';
        if (state.ui.view === 'diary' && dy > 64 && window.scrollY <= 0) { d = null; setView('history'); return; }
        if (d.touch && days && !(host.style.touchAction === 'pan-down' && e.clientY < d.ly)) { window.scrollBy(0, d.ly - e.clientY); }
        d.ly = e.clientY;
      }
    });
    function end(e) {
      if (!d || e.pointerId !== d.id) { return; }
      var dx = e.clientX - d.x, was = d;
      d = null;
      if (was.ax === 'x' && e.type === 'pointerup' && Math.abs(dx) > 24) {
        var steps = state.ui.view === 'history' ? 1 : Math.max(1, Math.round(Math.abs(dx) / 54));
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
    host.addEventListener('keydown', function (e) { keys(e, state.ui.view === 'history'); });
  }

  /* ----- The four regions ----- */
  function paintRegion(id) {
    var host = $('#rp-' + id);
    if (!host) { return; }
    var key = host.contains(document.activeElement) ? keyOf(document.activeElement) : null;
    host.innerHTML = id === 'session' ? regionSession() : id === 'feel' ? regionFeel() : id === 'progress' ? regionProgress() : regionSupporters();
    stagger(host); countUp(host); fillRings(host); watchLasers(); fillPhotos(host); drawCharts();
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
    set('supporters', esc(supSlice()));
  }
  function openRegion(id) {
    laserT = Date.now();
    if (id === 'supporters' && isOwner()) {
      if (Date.now() - S.at > 15000) { loadPublic(true); }
      if (Date.now() - meta.at > 60000) { syncSoon(1500); }
    }
    /* All four are on show: go to it */
    state.ui.region = id; save();
    var sec = $('#rg-' + id), hd = sec && $('.region-h', sec);
    if (!sec) { return; }
    if (hd) { hd.focus({ preventScroll: true }); }
    setTimeout(function () {
      var top = sec.getBoundingClientRect().top;
      if (top < 0 || top > window.innerHeight * 0.6) { sec.scrollIntoView({ block: 'start', behavior: reduced() ? 'auto' : 'smooth' }); }
    }, 0);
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
    h += isT ? laser(inner) : '<div class="plain-card">' + inner + '</div>';
    h += nearNote;
    h += dayTools(iso, p, log);
    h += comingUp(iso);
    if (!testSaved('start') && p.kind !== 'test' && p.kind !== 'before' && iso >= testDef('start').dates[0]) {
      h += '<a class="link-btn" href="#/test/start">' + ic('clip', 20) + 'The Start Line test is not saved yet</a>';
    }
    /* A retest whose day has come stays within reach for two weeks, even if its day became a chemo day */
    P.tests.forEach(function (x) {
      if (x.id === 'start' || testSaved(x.id) || t < x.dates[0] || t > addDays(x.dates[0], 14) || (p.kind === 'test' && p.test === x.id)) { return; }
      h += '<a class="link-btn" href="#/test/' + x.id + '">' + ic('clip', 20) + esc(x.name) + ' is not saved yet</a>';
    });
    return h;
  }

  function comingUp(iso) {
    var r = range(), rows = [], i, d, q;
    for (i = 1; i <= 3; i++) {
      d = addDays(iso, i);
      if (d > r.hi) { break; }
      q = dayPlan(d);
      rows.push('<li><button class="soon-row st-' + dayStatus(q) + '" data-act="focus" data-iso="' + d + '"><span class="soon-d">' + esc(i === 1 && iso === today() ? 'Tomorrow' : fmtDay(d)) + '</span>' +
        '<span class="soon-t">' + ic(KIND_ICON[q.kind] || 'cal', 18) + '<span>' + esc(q.title) + '</span></span>' + (q.when && TRAIN[q.kind] ? '<span class="soon-m">' + esc(q.when) + '</span>' : '') + '</button></li>');
    }
    return rows.length ? '<div class="soon"><h4 class="sub-h">Coming up</h4><ul>' + rows.join('') + '</ul></div>' : '';
  }

  function regionFeel() {
    var d = state.ui.draft, t = today(), h = '';
    if (T.msg && T.msg.r === 'feel') { h += mnote(T.msg.kind || 'ok', esc(T.msg.text), T.msg.icon || (T.msg.kind === 'warn' ? 'info' : 'lock')); }
    h += healthHtml(state.ui.focus);
    h += '<div><p class="field-l" id="fl-feel">How do you feel right now?</p><div class="faces" role="group" aria-labelledby="fl-feel">' + FEEL.map(function (w, i) {
      return '<button class="face" data-act="feel" data-v="' + (i + 1) + '" aria-pressed="' + (d.feeling === i + 1) + '">' + face(i + 1) + '<span>' + w + '</span></button>';
    }).join('') + '</div></div>';
    h += '<div><p class="field-l" id="fl-en">Energy <small>1 is empty, 5 is full</small></p><div class="picks" role="group" aria-labelledby="fl-en">' + [1, 2, 3, 4, 5].map(function (n) {
      return '<button class="pick" data-act="energy" data-v="' + n + '" aria-pressed="' + (d.energy === n) + '"><span class="vh">Energy </span>' + n + '</button>';
    }).join('') + '</div></div>';
    h += '<button class="row" data-act="feel-note">' + ic('pen', 20) + '<span class="rl">Note<small>Optional</small></span><span class="rv ' + (d.text ? 'text' : 'empty') + '">' + (d.text ? esc(d.text.length > 60 ? d.text.slice(0, 60) + '...' : d.text) : 'Add') + '</span></button>';
    h += '<button class="row" data-act="feel-photo">' + ic('camera', 20) + '<span class="rl">Photo<small>Optional</small></span><span class="rv ' + (d.photo ? 'text' : 'empty') + '">' + (d.photo ? 'Added' : 'Add') + '</span></button>';
    var mineToShare = isOwner();
    if (mineToShare) {
      h += '<button class="switch" role="switch" data-act="feel-share" aria-checked="' + !!d.shared + '"><span class="sl">Share with supporters<small>Off: only you can see this entry. On: the face, energy, note and photo go on the supporter page.</small></span><span class="so">' + (d.shared ? 'On' : 'Off') + '</span><span class="sw"></span></button>';
    }
    h += '<button class="btn" data-act="feel-save">Save entry</button>';
    h += '<p class="tag">' + ic('lock', 16) + (mineToShare ? 'Entries are private unless you switch on Share with supporters.' : 'Entries are private. Only you can see them.') + '</p>';
    var all = state.diary.slice().reverse(), list = all.slice(0, T.allEntries ? 12 : 3);
    if (!list.length) { h += '<p class="muted">Your diary entries will appear here.</p>'; }
    else {
      h += '<h4 class="sub-h">Diary</h4>';
      h += '<ul class="entries">' + list.map(function (e) {
        var conf = T.confirm === 'entry:' + e.id, when = (e.date === t ? 'today' : esc(fmtDay(e.date))) + ', ' + esc(e.time);
        return '<li class="entry" data-sid="entry:' + esc(e.id) + '"><div class="entry-h">' + face(e.feeling, 22) + '<span>' + FEEL[e.feeling - 1] + '</span>' +
          (e.energy ? '<span class="tag">Energy ' + esc(e.energy) + '</span>' : '') +
          (e.shared ? '<span class="tag shared">' + ic('people', 15) + 'Shared with supporters</span>' + (S.cheers[e.id] ? '<span class="tag">' + ic('heart', 15) + S.cheers[e.id] + (S.cheers[e.id] === 1 ? ' cheer' : ' cheers') + '</span>' : '') : '<span class="tag">' + ic('lock', 15) + 'Private</span>') +
          '<span class="when">' + (e.date === t ? 'Today' : esc(fmtDay(e.date))) + ', ' + esc(e.time) + '</span></div>' +
          (e.text ? '<p>' + esc(e.text) + '</p>' : '') +
          (e.photo ? '<div class="ph thumb" data-lp="' + esc(e.photo) + '" data-alt="' + esc(e.alt || 'Photo with this entry') + '"></div>' : '') +
          (conf ? '<div class="btn-row" role="group" aria-labelledby="cq"><p class="small" id="cq" style="flex-basis:100%">Delete this entry?' + (e.shared ? ' It comes off the supporter page too.' : '') + '</p><button class="btn slim danger" data-act="entry-del" data-id="' + esc(e.id) + '">Delete it</button><button class="btn slim quiet" data-act="entry-keep" data-id="' + esc(e.id) + '">Keep it</button></div>'
            : '<div class="entry-acts">' + (mineToShare ? '<button class="link-btn small" data-act="entry-share" data-id="' + esc(e.id) + '" aria-label="' + (e.shared ? 'Stop sharing' : 'Share with supporters') + ': entry from ' + when + '">' + (e.shared ? 'Stop sharing' : 'Share with supporters') + '</button>' : '') +
              '<button class="link-btn small" data-act="entry-ask" data-id="' + esc(e.id) + '" aria-label="Delete: entry from ' + when + '">Delete</button></div>') + '</li>';
      }).join('') + '</ul>';
      if (all.length > 3) { h += '<button class="link-btn small" data-act="entries-all" aria-expanded="' + !!T.allEntries + '">' + (T.allEntries ? 'Show the latest 3' : 'Show ' + Math.min(all.length, 12) + ' entries') + '</button>'; }
    }
    return h;
  }

  /* ----- Apple Health on the day: shown as recorded, never judged ----- */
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
    var u = hUnit(m.u), w = function (v) { return hNum(v) + (u ? ' ' + u : ''); };
    if (m.tot != null) { return w(m.tot); }
    if (k === 'heart_rate') { return hNum(m.min) + ' to ' + hNum(m.max) + ' bpm, average ' + hNum(m.avg); }
    return m.n > 1 && m.min !== m.max ? w(m.avg) + ' average (' + hNum(m.min) + ' to ' + hNum(m.max) + ')' : w(m.avg);
  }
  function hMins(n) { return Math.floor(n / 60) + ' h ' + (n % 60) + ' m'; }
  function hrLine(pts, label) {
    var v = pts.filter(function (x) { return x != null; });
    if (v.length < 2) { return ''; }
    var lo = Math.min.apply(null, v), hi = Math.max.apply(null, v), span = Math.max(hi - lo, 10), n = pts.length - 1, d = '', i;
    for (i = 0; i <= n; i++) { if (pts[i] != null) { d += (d ? ' L' : 'M') + (i / n * 300).toFixed(1) + ' ' + (56 - (pts[i] - lo) / span * 50).toFixed(1); } }
    return '<svg class="hr-line" viewBox="0 0 300 60" preserveAspectRatio="none" role="img" aria-label="' + esc(label) + '"><path d="' + d + '" fill="none" stroke="currentColor" stroke-width="2.5" vector-effect="non-scaling-stroke"/></svg>';
  }
  function healthHtml(iso) {
    var day = HEALTH.days[iso];
    if (!day) {
      return isOwner() && iso === today() && !Object.keys(HEALTH.days).length ? '<p class="tag hl-none">' + ic('heart', 16) + 'Apple Health readings show here once Health Auto Export is sending them.</p>' : '';
    }
    var m = day.m || {}, tiles = [], h = '';
    var tile = function (lab, val) { tiles.push('<div class="hl-tile"><span class="hl-lab">' + esc(lab) + '</span><span class="hl-val">' + esc(val) + '</span></div>'); };
    if (day.sleep && day.sleep.asleep) { tile('Sleep', hMins(day.sleep.asleep)); }
    if (m.resting_heart_rate) { tile('Resting heart rate', hNum(m.resting_heart_rate.last) + ' bpm'); }
    if (m.heart_rate_variability) { tile('Heart rate variability', hNum(m.heart_rate_variability.avg) + ' ms'); }
    if (m.push_count && m.push_count.tot) { tile('Pushes', hNum(m.push_count.tot)); }
    else if (m.step_count && m.step_count.tot) { tile('Steps', hNum(m.step_count.tot)); }
    if (m.active_energy && m.active_energy.tot) { tile('Active energy', hNum(m.active_energy.tot) + ' ' + hUnit(m.active_energy.u)); }
    if (m.blood_oxygen_saturation) { tile('Blood oxygen', hNum(m.blood_oxygen_saturation.avg) + ' %'); }
    h += '<div class="hl"><div class="hl-h"><h4 class="sub-h">Apple Health</h4><span class="tag">' + ic('lock', 15) + 'Private · ' + esc(iso === today() ? 'today' : fmtDay(iso)) + '</span></div>';
    if (tiles.length) { h += '<div class="hl-tiles">' + tiles.slice(0, 6).join('') + '</div>'; }
    (day.w || []).forEach(function (w) {
      var hr = w.hrAvg != null ? 'Heart rate average ' + w.hrAvg + (w.hrMax != null ? ', highest ' + w.hrMax : '') + ' bpm' : '';
      var kc = w.x && w.x.activeEnergyBurned ? Math.round(w.x.activeEnergyBurned.q) + ' ' + (w.x.activeEnergyBurned.u || 'kcal') : '';
      h += '<div class="hl-w"><p><strong>' + esc(w.name) + '</strong> <span class="muted">' + esc((w.start || '') + (w.min ? ' · ' + w.min + ' min' : '') + (kc ? ' · ' + kc : '')) + '</span></p>' +
        (hr ? '<p class="small">' + esc(hr) + '</p>' : '') + (w.curve ? hrLine(w.curve, 'Heart rate through ' + w.name + (hr ? '. ' + hr : '')) : '') + '</div>';
    });
    if (day.hrH && day.hrH.filter(function (x) { return x != null; }).length > 3) {
      h += '<p class="small muted">Heart rate through the day, hour by hour</p>' + hrLine(day.hrH, 'Heart rate through the day, hour by hour. ' + day.hrH.map(function (v, i) { return v == null ? '' : i + ':00 ' + v; }).filter(String).join(', '));
    }
    var keys = Object.keys(m).sort(function (a, b) { return hLabel(a).localeCompare(hLabel(b)); });
    if (keys.length || day.sleep) {
      var open = T.healthAll === iso;
      h += '<button class="link-btn small" data-act="health-all" aria-expanded="' + open + '">' + (open ? 'Hide all readings' : 'All ' + (keys.length + (day.sleep ? 1 : 0)) + ' readings') + '</button>';
      if (open) {
        h += '<dl class="kv hl-all">' + (day.sleep ? '<div><dt>Sleep</dt><dd>' + esc(hMins(day.sleep.asleep || 0)) + '<small>' + esc(['deep', 'core', 'rem', 'awake'].filter(function (k) { return day.sleep[k]; }).map(function (k) { return (k === 'rem' ? 'REM' : k.charAt(0).toUpperCase() + k.slice(1)) + ' ' + hMins(day.sleep[k]); }).join(', ') + (day.sleep.start ? '. ' + day.sleep.start + ' to ' + day.sleep.end : '')) + '</small></dd></div>' : '') +
          keys.map(function (k) { return '<div><dt>' + esc(hLabel(k)) + '</dt><dd>' + esc(hVal(k, m[k])) + '</dd></div>'; }).join('') + '</dl>';
      }
    }
    h += '<p class="tag">As recorded by your watch and phone.' + (HEALTH.at ? ' Last received ' + esc(new Date(HEALTH.at).toTimeString().slice(0, 5)) + (realToday() === new Date(HEALTH.at).toISOString().slice(0, 10) ? '' : ', ' + esc(fmtDay(new Date(HEALTH.at).toISOString().slice(0, 10)))) + '.' : '') + '</p>';
    return h + '</div>';
  }

  function regionProgress() {
    var t = today(), wc = weekCounts(t), total = totalDone(), togo = diffDays(P.race, t), h = '';
    if (T.msg && T.msg.r === 'progress') { h += mnote(T.msg.kind || 'ok', esc(T.msg.text), T.msg.icon || 'lock'); }
    h += laser(
      (togo > 0 ? '<span class="big" data-count="' + togo + '" data-ck="togo">' + togo + '</span><span><strong>' + (togo === 1 ? 'day' : 'days') + ' to race day</strong></span>'
        : togo === 0 ? '<span class="big">Today</span><span><strong>Race day</strong></span>'
          : '<span class="big">Done</span><span><strong>Race day has been</strong></span>') +
      '<span class="muted small">' + esc(fmtFull(P.race)) + ' · ' + esc(P.raceName) + '</span>', 'count-card');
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
      /* The full list is also in Settings; here it is one tap away so Today stays short */
      h += '<div><button class="link-btn" data-act="weights-all" aria-expanded="' + !!T.showWeights + '">' + ic('chevD', 20) + (T.showWeights ? 'Hide starting weights' : 'Starting weights (' + sr.length + ')') + '</button>' + (T.showWeights ? startTable(sr) : '') + '</div>';
    }
    var ws = weightSeries(), lw = ws[ws.length - 1];
    h += fuelNote();
    h += '<div class="rows"><button class="row" data-act="wt-log">' + ic('scale', 20) + '<span class="rl">Weight<small>' + (lw ? 'Last: ' + num(lw.kg) + ' kg, ' + esc(fmtDay(lw.d)) + '. Private.' : 'Weigh in once a week. Private, never shared.') + '</small></span><span class="rv empty">Log</span></button>' +
      '<a class="row" href="#/progress" style="text-decoration:none">' + ic('chart', 20) + '<span class="rl">Charts<small>Arms, tests, long pushes and weight, each with a table</small></span><span class="rv empty">Open</span></a></div>';
    return h;
  }
  function startTable(sr) {
    return '<dl class="kv">' + sr.map(function (r) {
      return '<div><dt>' + esc(r.name) + '</dt><dd>' + (r.kg != null ? num(r.kg) + ' kg' : 'No dumbbell that light') +
        '<small>70% of ' + num(r.v) + ' kg is ' + num(r.target) + ' kg' + (r.direct ? '' : '. From the ' + esc(r.from.toLowerCase()) + ' test') +
        (r.first ? '' : '. ' + esc(r.test)) + (r.prevKg != null && r.prevKg !== r.kg ? '. Was ' + num(r.prevKg) + ' kg' : '') + '</small></dd></div>';
    }).join('') + '</dl>';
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
          (T.confirm === 'safe:' + e.id ? '<div class="btn-row" role="group" aria-labelledby="cq"><p class="small" id="cq" style="flex-basis:100%">Delete this entry from the safety log?</p><button class="btn slim danger" data-act="safe-del" data-id="' + esc(e.id) + '">Delete it</button><button class="btn slim quiet" data-act="safe-keep" data-id="' + esc(e.id) + '">Keep it</button></div>'
            : '<button class="link-btn small" data-act="safe-ask" data-id="' + esc(e.id) + '" aria-label="Delete the entry for ' + esc(fmtDay(e.date)) + ', ' + esc(e.time) + '">Delete</button>') + '</li>';
      }).join('') + '</ul>' : '<p class="muted">Sessions you stop from the "Something\'s not right" card will appear here.</p>') + '</div></div>';
    h += syncCard();
    h += exportCard();
    var synced = isOwner();
    h += '<div class="card"><div class="card-pad"><h3 class="sub-h">Your data</h3><p class="muted small">' + (synced ? 'Saved on this device and copied to your own private space in Firebase. Supporters only see what you choose to share.' : 'Everything is saved on this device only.') + '</p>' + sm('data') +
      (T.confirm === 'clear' ? '<div class="note warn"><div class="grow" role="group" aria-labelledby="cf-l"><span id="cf-l">Clear every session, test and diary entry' + (synced ? '' : ' on this device') + '? This cannot be undone.</span>' +
        (synced ? '<p class="small" id="cf-d" style="margin-top:8px">This device only: signs you out here and leaves your synced copy alone. Everywhere: also empties your synced copy and the supporter page. Comments stay.</p>' : '') +
        '<div class="btn-row" style="margin-top:10px">' + (synced ? '<button class="btn slim danger" data-act="clear-dev" aria-describedby="cf-d">This device only</button><button class="btn slim danger" data-act="clear-all" aria-describedby="cf-d">Everywhere</button>' : '<button class="btn slim danger" data-act="clear-yes">Clear it all</button>') +
        '<button class="btn slim quiet" data-act="clear-no">Keep it</button></div></div></div>'
        : '<button class="btn ghost" data-act="clear-ask">Clear all data</button>') + '</div></div>';
    h += '<div class="card"><div class="card-pad"><h3 class="sub-h">About</h3><p>26.2 Rounds, version ' + VERSION + '.</p><p class="muted small">This app records what happened. It is not medical advice. If you are worried, call 111 or your chemo helpline.</p></div></div>';
    h += '</div>';
    return h;
  }

  /* ================= Supporters and sync (Stage 3) =================
     Nothing in this section does anything until js/config.js exists and holds a Firebase
     web config. Until then this is exactly the device-only app it was before.
     Firebase is reached with plain fetch calls to its web addresses. No Firebase script is
     downloaded, so there is nothing extra to load and nothing from elsewhere runs here. */
  var CFG = null;             /* { key, pid, jg, emu } once config.js has loaded and looks right */
  var cfgState = 'wait';      /* wait, none, bad, ok */
  var cfgSlow = false;        /* config.js has not come after five seconds, on a device with nothing of Mark's on it */
  var RETRY = '<button class="btn ghost" data-act="cfg-retry">Try again</button>';
  var AUTHKEY = KEY + '.auth', SYNCKEY = KEY + '.sync', SUPKEY = KEY + '.sup', SIGNKEY = KEY + '.signin';
  function lsGet(k) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } catch (e) { return null; } }
  function lsSet(k, v) { try { if (v == null) { localStorage.removeItem(k); } else { localStorage.setItem(k, JSON.stringify(v)); } return true; } catch (e) { return false; } }
  function nothing() { /* a failure here is dealt with elsewhere, or does not matter */ }

  /* ----- config.js: Mark's own file. It may not be there, and that is fine. ----- */
  function readConfig() {
    var c = null, f = null;
    try { c = window.ROUNDS_CONFIG; } catch (e) { c = null; }
    if (c && typeof c === 'object') { f = c.firebase; } else { c = null; }
    /* Also take the snippet exactly as the Firebase console gives it */
    if (!f) { try { f = typeof firebaseConfig === 'object' ? firebaseConfig : null; } catch (e2) { f = null; } }
    if (!f || typeof f !== 'object') { return null; }
    var key = typeof f.apiKey === 'string' ? f.apiKey.trim() : '', pid = typeof f.projectId === 'string' ? f.projectId.trim() : '';
    if (!/^[A-Za-z0-9_-]{20,80}$/.test(key) || !/^[a-z][a-z0-9-]{3,40}$/.test(pid)) { return null; }
    var out = { key: key, pid: pid, emu: null };
    /* For testing on this computer only: a local stand-in for Firebase */
    var em = c && c.emulator, local = /^http:\/\/(localhost|127\.0\.0\.1):\d{2,5}$/;
    if (em && typeof em === 'object' && /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && local.test(em.firestore) && local.test(em.auth)) { out.emu = { firestore: em.firestore, auth: em.auth }; }
    return out;
  }
  function loadConfig(done) {
    var s = document.createElement('script'), seenCfg = false, fin = false;
    try { seenCfg = localStorage.getItem(KEY + '.cfg') === '1'; } catch (e) { seenCfg = false; }
    function end(loaded, late) {
      if (fin && !late) { return; }
      fin = true;
      CFG = loaded ? readConfig() : null;
      cfgState = CFG ? 'ok' : loaded ? 'bad' : 'none';
      if (CFG && !seenCfg) { try { localStorage.setItem(KEY + '.cfg', '1'); } catch (e) { /* fine */ } }
      done();
    }
    /* Until the file has been seen once, ask afresh every couple of minutes so a new one is picked up quickly */
    s.src = 'js/config.js?v=' + VERSION + (seenCfg ? '' : '&t=' + Math.floor(Date.now() / 120000));
    s.onload = function () { end(true, fin); };
    s.onerror = function () { end(false, false); };
    document.head.appendChild(s);
    /* A slow connection must not hold the app up. A supporter's device is not shown Mark's Today instead: it waits, with a way to try again. */
    setTimeout(function () {
      if (fin) { return; }
      if (mine()) { end(false, false); } else { cfgSlow = true; if (!tool) { refresh(); } }
    }, 5000);
  }

  /* ----- Talking to Firebase ----- */
  function http(url, o) {
    o = o || {};
    var init = { method: o.method || 'GET', headers: {}, cache: 'no-store', credentials: 'omit' };
    if (o.json !== undefined) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(o.json); }
    if (o.form !== undefined) { init.headers['Content-Type'] = 'application/x-www-form-urlencoded'; init.body = o.form; }
    if (o.token) { init.headers.Authorization = 'Bearer ' + o.token; }
    if (o.accept) { init.headers.Accept = o.accept; }
    var ctl = window.AbortController ? new AbortController() : null, timer = null;
    if (ctl) { init.signal = ctl.signal; timer = setTimeout(function () { ctl.abort(); }, o.wait || 20000); }
    return fetch(url, init).then(function (res) {
      return res.text().then(function (txt) {
        clearTimeout(timer);
        var data = null;
        try { data = txt ? JSON.parse(txt) : null; } catch (e) { data = null; }
        if (res.ok) { return data; }
        var er = Array.isArray(data) ? (data[0] || {}).error : data && data.error, err = new Error('http ' + res.status);
        err.status = res.status;
        err.code = er ? String(er.status || er.message || '').split(/[ :]/)[0] : '';
        throw err;
      });
    }, function () { clearTimeout(timer); var err = new Error('network'); err.net = true; throw err; });
  }
  function fsRoot() { return 'projects/' + CFG.pid + '/databases/(default)/documents'; }
  function fsUrl(tail) { return (CFG.emu ? CFG.emu.firestore : 'https://firestore.googleapis.com') + '/v1/' + fsRoot() + tail; }
  function idUrl(method) { return (CFG.emu ? CFG.emu.auth + '/identitytoolkit.googleapis.com' : 'https://identitytoolkit.googleapis.com') + '/v1/accounts:' + method + '?key=' + encodeURIComponent(CFG.key); }
  function tokUrl() { return (CFG.emu ? CFG.emu.auth + '/securetoken.googleapis.com' : 'https://securetoken.googleapis.com') + '/v1/token?key=' + encodeURIComponent(CFG.key); }
  /* Firestore stores each value with its type. Only flat records are used here. */
  function fv(v) {
    if (v === null || v === undefined) { return { nullValue: null }; }
    if (typeof v === 'string') { return { stringValue: v }; }
    if (typeof v === 'boolean') { return { booleanValue: v }; }
    if (typeof v === 'number') { return v === Math.floor(v) && Math.abs(v) < 9e15 ? { integerValue: String(v) } : { doubleValue: v }; }
    if (typeof v === 'object' && typeof v.ts === 'number') { return { timestampValue: new Date(v.ts).toISOString() }; }
    return { stringValue: String(v) };
  }
  function fvOut(x) {
    if (!x || typeof x !== 'object') { return null; }
    if (own(x, 'stringValue')) { return String(x.stringValue); }
    if (own(x, 'integerValue')) { return +x.integerValue; }
    if (own(x, 'doubleValue')) { return +x.doubleValue; }
    if (own(x, 'booleanValue')) { return x.booleanValue === true; }
    if (own(x, 'timestampValue')) { return Date.parse(x.timestampValue) || 0; }
    return null;
  }
  function docOut(d) {
    var o = { _id: String(d.name || '').split('/').pop(), _t: d.updateTime || '' }, f = d.fields || {};
    Object.keys(f).forEach(function (k) { if (k.charAt(0) !== '_') { o[k] = fvOut(f[k]); } });
    return o;
  }
  function fsGet(path, tok) {
    return http(fsUrl('/' + path), { token: tok }).then(docOut, function (e) { if (e.status === 404) { return null; } throw e; });
  }
  /* after: the "at" value of the last one already fetched, exactly as Firebase gave it, to carry on from there */
  function fsQuery(coll, limit, tok, parent, after) {
    var q = { structuredQuery: { from: [{ collectionId: coll }], orderBy: [{ field: { fieldPath: 'at' }, direction: 'DESCENDING' }], limit: limit } };
    if (after) { q.structuredQuery.startAt = { values: [after], before: false }; }
    return http(fsUrl((parent ? '/' + parent : '') + ':runQuery'), { method: 'POST', json: q, token: tok }).then(function (rows) {
      return (Array.isArray(rows) ? rows : []).filter(function (r) { return r && r.document; }).map(function (r) { var o = docOut(r.document); o._at = (r.document.fields || {}).at || null; return o; });
    });
  }
  /* The rules give out 50 at a time at most, so a longer list is fetched in steps, each one starting after the last */
  function fsQueryAll(coll, n, tok, parent) {
    var got = [];
    function step() {
      var ask = Math.min(50, n - got.length);
      return fsQuery(coll, ask, tok, parent, got.length ? got[got.length - 1]._at : null).then(function (rows) {
        got = got.concat(rows);
        return rows.length < ask || got.length >= n || !got[got.length - 1]._at ? got : step();
      });
    }
    return step();
  }
  /* ----- Apple Health readings: the health bridge writes one document a day under private/state/health. Only the
     small summary of each day is fetched, and only days that changed since the last fetch. Kept apart from the log:
     the app never changes them, and they are never on the supporter page. ----- */
  var HKEY = KEY + '.health';
  function healthLoad() {
    try { var h = JSON.parse(localStorage.getItem(HKEY) || 'null'); if (h && h.days && typeof h.days === 'object') { return h; } } catch (e) { /* start again */ }
    return { at: 0, got: 0, days: {} };
  }
  var HEALTH = healthLoad();
  function healthSave() { try { localStorage.setItem(HKEY, JSON.stringify(HEALTH)); } catch (e) { /* the readings are fetched again next time */ } }
  function healthPull(tok) {
    var added = 0;
    function page(after) {
      var q = { structuredQuery: { from: [{ collectionId: 'health' }], select: { fields: [{ fieldPath: 'at' }, { fieldPath: 'sum' }] },
        where: { fieldFilter: { field: { fieldPath: 'at' }, op: 'GREATER_THAN', value: { integerValue: String(after) } } },
        orderBy: [{ field: { fieldPath: 'at' }, direction: 'ASCENDING' }], limit: 50 } };
      return http(fsUrl('/private/state:runQuery'), { method: 'POST', json: q, token: tok }).then(function (rows) {
        var docs = (Array.isArray(rows) ? rows : []).filter(function (r) { return r && r.document; }).map(function (r) { return docOut(r.document); });
        docs.forEach(function (d) {
          var sum = null;
          try { sum = JSON.parse(d.sum); } catch (e) { sum = null; }
          if (sum && isIso(d._id)) { HEALTH.days[d._id] = sum; added++; }
          if (d.at > HEALTH.at) { HEALTH.at = d.at; }
        });
        return docs.length === 50 ? page(HEALTH.at) : null;
      });
    }
    return page(HEALTH.at || 0).then(function () {
      HEALTH.got = Date.now(); healthSave();
      if (added && !tool && route.name === 'today') { paintRegion('feel'); }
      return added;
    });
  }
  function healthClearCloud(tok) {
    return fsQueryAllIds('health', tok).then(function (ids) {
      var w = ids.map(function (id) { return wDel('private/state/health/' + id); });
      var chunks = [];
      for (var i = 0; i < w.length; i += 400) { chunks.push(w.slice(i, i + 400)); }
      return chunks.reduce(function (pr, c) { return pr.then(function () { return fsCommit(c, tok); }); }, Promise.resolve());
    });
  }
  function fsQueryAllIds(coll, tok) {
    var q = { structuredQuery: { from: [{ collectionId: coll }], select: { fields: [{ fieldPath: '__name__' }] } } };
    return http(fsUrl('/private/state:runQuery'), { method: 'POST', json: q, token: tok }).then(function (rows) {
      return (Array.isArray(rows) ? rows : []).filter(function (r) { return r && r.document; }).map(function (r) { return String(r.document.name).split('/').pop(); });
    });
  }
  function fsBatch(paths) {
    return http(fsUrl(':batchGet'), { method: 'POST', json: { documents: paths.map(function (p) { return fsRoot() + '/' + p; }) } }).then(function (rows) {
      return (Array.isArray(rows) ? rows : []).filter(function (r) { return r && r.found; }).map(function (r) { return docOut(r.found); });
    });
  }
  function fsCommit(writes, tok) { return http(fsUrl(':commit'), { method: 'POST', json: { writes: writes }, token: tok }); }
  function wSet(path, o) {
    var f = {};
    Object.keys(o).forEach(function (k) { f[k] = fv(o[k]); });
    return { update: { name: fsRoot() + '/' + path, fields: f } };
  }
  function wDel(path) { return { delete: fsRoot() + '/' + path }; }
  function newId() {
    var abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789', out = '', i, r;
    if (window.crypto && crypto.getRandomValues) { r = new Uint8Array(20); crypto.getRandomValues(r); for (i = 0; i < 20; i++) { out += abc.charAt(r[i] % 62); } }
    else { for (i = 0; i < 20; i++) { out += abc.charAt(Math.floor(Math.random() * 62)); } }
    return out;
  }
  function errText(e) {
    if (e && e.net) { return 'No connection just now.'; }
    if (e && e.status === 429) { return 'Firebase has had too many requests today. Try again tomorrow.'; }
    if (e && e.status === 403) { return 'Firebase would not allow that.'; }
    return 'Something went wrong. Try again in a minute.';
  }

  /* ----- Sign-in: an emailed link, no password. Only Mark's user ID can reach the private data. ----- */
  var auth = lsGet(AUTHKEY);
  if (!auth || typeof auth !== 'object' || typeof auth.refresh !== 'string' || typeof auth.uid !== 'string') { auth = null; }
  var linkCode = '';          /* a sign-in code from the address bar that still needs the email typing in */
  function keepAuth() { lsSet(AUTHKEY, auth ? { uid: auth.uid, email: auth.email, refresh: auth.refresh, owner: auth.owner === true } : null); }
  function signedIn() { return !!(CFG && auth); }
  function isOwner() { return signedIn() && auth.owner === true; }
  function mine() { return !!auth || hasContent(); }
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
      /* Firebase no longer accepts this sign-in. Local data stays exactly as it is. */
      if (!e.net && e.status >= 400 && e.status < 500 && e.status !== 429 && auth === who) { signOut(); flash('settings:sync', 'You have been signed out. Your log is still on this device. Sign in again to carry on syncing.', 'warn'); T.msg.keep = true; if (!tool) { refresh(); } }
      throw e;
    });
    return tokenWait;
  }
  function signOut() {
    auth = null; keepAuth(); thumbs = {};
    syncGen++;
    meta.base = null; putMeta();
    clearTimeout(syncTimer);
    SY.st = 'idle'; SY.err = '';
    S.hidden = [];
    pubAt = 0;
  }
  function sendLink(email) {
    return http(idUrl('sendOobCode'), { method: 'POST', json: { requestType: 'EMAIL_SIGNIN', email: email, continueUrl: location.origin + location.pathname, canHandleCodeInApp: true } })
      .then(function () { lsSet(SIGNKEY, { email: email, at: Date.now() }); });
  }
  function finishLink(email, code) {
    return http(idUrl('signInWithEmailLink'), { method: 'POST', json: { email: email, oobCode: code } }).then(function (d) {
      if (!d || !d.refreshToken || !d.localId) { throw new Error('sign-in'); }
      auth = { uid: String(d.localId), email: String(d.email || email), refresh: String(d.refreshToken), id: d.idToken, exp: Date.now() + (+d.expiresIn || 3600) * 1000, owner: false };
      keepAuth(); lsSet(SIGNKEY, null); linkCode = '';
      return checkOwner();
    });
  }
  /* Is this signed-in person the owner? Firebase decides, from the user ID in its rules. */
  function checkOwner() {
    return getToken().then(function (tok) { return fsGet('private/state', tok); }).then(function () {
      if (auth) { auth.owner = true; keepAuth(); }
      return true;
    }, function (e) {
      if (e.status === 403 && auth) { auth.owner = false; keepAuth(); return false; }
      throw e;
    });
  }
  function signErr(e) {
    var c = e && e.code || '';
    if (e && e.net) { return 'No connection just now. Try again when you are online.'; }
    if (c === 'OPERATION_NOT_ALLOWED') { return 'Email link sign-in is not switched on in Firebase yet. That is step 2 of the setup guide.'; }
    if (c === 'INVALID_EMAIL' || c === 'MISSING_EMAIL') { return 'That email address does not look right, or it is not the one the link was sent to.'; }
    if (c === 'UNAUTHORIZED_DOMAIN' || c === 'UNAUTHORIZED_CONTINUE_URI' || c === 'INVALID_CONTINUE_URI') { return 'Firebase does not have this web address on its authorised list yet. That is step 2 of the setup guide.'; }
    if (c === 'QUOTA_EXCEEDED' || c === 'TOO_MANY_ATTEMPTS_TRY_LATER' || (e && e.status === 429)) { return 'Firebase only sends a few sign-in emails a day, and today\'s have been used. Try again tomorrow.'; }
    if (c === 'INVALID_OOB_CODE' || c === 'EXPIRED_OOB_CODE') { return 'That link has been used already or is too old. Send yourself a new one.'; }
    if (c === 'API_KEY_INVALID' || c === 'INVALID_ARGUMENT' && e.status === 400 || c === 'CONFIGURATION_NOT_FOUND' || c === 'PROJECT_NOT_FOUND') { return 'Firebase did not recognise the values in config.js. Check them against the setup guide.'; }
    return 'That did not work. Try again in a minute.';
  }
  /* The code from a sign-in link, whether it is the link in the email or the address it leads to */
  function codeFrom(text) {
    var t = String(text || ''), m, i;
    for (i = 0; i < 3; i++) {
      m = /[?&]oobCode=([A-Za-z0-9_-]{10,400})/.exec(t);
      if (m) { return m[1]; }
      try { t = decodeURIComponent(t); } catch (e) { return ''; }
    }
    return '';
  }
  function afterSignIn(isMine) {
    if (isMine) {
      flash('settings:sync', 'Signed in. Your log will now sync.');
      syncSoon(300);
    } else {
      flash('settings:sync', 'Signed in. One more step below: tell Firebase this is you.', 'warn');
    }
    if (!tool) { refresh(); settle(); }
  }
  function tryLink(email, code) {
    SY.busyLink = 'Signing in...';
    return finishLink(email, code).then(afterSignIn, function (e) {
      /* A link that is used up or too old is no use again, so the card goes back to offering a new one */
      if (/OOB_CODE/.test(e && e.code || '')) { linkCode = ''; }
      flash('settings:sync', signErr(e), 'warn');
    }).then(function () { SY.busyLink = ''; if (!tool) { refresh(); settle(); } });
  }

  /* ----- Photos. Kept in the browser's own database, not in the main save, because they are big. ----- */
  var idbP = null, memPh = {}, thumbs = {};
  function idb() {
    if (idbP) { return idbP; }
    idbP = new Promise(function (res, rej) {
      if (!window.indexedDB) { rej(new Error('no database')); return; }
      var rq = indexedDB.open('rounds262', 1);
      rq.onupgradeneeded = function () { rq.result.createObjectStore('photos'); };
      rq.onsuccess = function () { res(rq.result); };
      rq.onerror = function () { rej(rq.error || new Error('database')); };
      rq.onblocked = function () { rej(new Error('database')); };
    });
    idbP.catch(function () { idbP = null; });
    return idbP;
  }
  function photoOp(mode, fn) {
    return idb().then(function (db) {
      return new Promise(function (res, rej) {
        var tx = db.transaction('photos', mode), rq = fn(tx.objectStore('photos'));
        tx.oncomplete = function () { res(rq ? rq.result : undefined); };
        tx.onerror = tx.onabort = function () { rej(tx.error || new Error('database')); };
      });
    });
  }
  function okPhoto(p) { return !!(p && typeof p.data === 'string' && p.data.length < 400000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p.data)); }
  function photoGet(id) {
    if (memPh[id]) { return Promise.resolve(memPh[id]); }
    return photoOp('readonly', function (st) { return st.get(id); }).then(function (p) { return okPhoto(p) ? { data: p.data, w: +p.w || 0, h: +p.h || 0 } : null; }, function () { return null; });
  }
  function photoPut(id, p) { memPh[id] = p; return photoOp('readwrite', function (st) { return st.put({ data: p.data, w: p.w, h: p.h }, id); }).then(function () { delete memPh[id]; }); }
  function photoDel(id) { delete memPh[id]; delete thumbs[id]; return photoOp('readwrite', function (st) { return st.delete(id); }).catch(nothing); }
  /* From this device if it is here, or from Mark's private space if it was added on another device */
  var noPhoto = {};
  function photoData(id, tok) {
    return photoGet(id).then(function (p) {
      if (p || !tok || noPhoto[id]) { return p; }
      var w = wipes;
      return fsGet('private/state/photos/' + id, tok).then(function (d) {
        if (!okPhoto(d)) { noPhoto[id] = 1; return null; }
        var q = { data: d.data, w: +d.w || 0, h: +d.h || 0 };
        if (w === wipes) { photoPut(id, q).catch(nothing); }
        return q;
      }, function () { return null; });
    });
  }
  /* Make a photo small enough to store and quick to load. Redrawing it also drops anything
     stored inside the file, such as where it was taken. */
  function shrink(file) {
    return new Promise(function (res, rej) {
      if (!file || !/^image\//.test(file.type || '')) { rej(new Error('not a photo')); return; }
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        try {
          var side = 1000, q = 0.8, w, h, c, data, sc, go = 0;
          do {
            sc = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
            w = Math.max(1, Math.round(img.naturalWidth * sc)); h = Math.max(1, Math.round(img.naturalHeight * sc));
            c = document.createElement('canvas'); c.width = w; c.height = h;
            c.getContext('2d').drawImage(img, 0, 0, w, h);
            data = c.toDataURL('image/jpeg', q);
            if (q > 0.55) { q -= 0.12; } else { side = Math.round(side * 0.8); }
            go++;
          } while (data.length > 190000 && go < 9);
          URL.revokeObjectURL(url);
          if (data.length > 190000 || !okPhoto({ data: data })) { rej(new Error('too big')); return; }
          res({ data: data, w: w, h: h });
        } catch (e) { URL.revokeObjectURL(url); rej(e); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error('unreadable')); };
      img.src = url;
    });
  }
  function keepPhoto(id, p) {
    photoPut(id, { data: p.data, w: p.w, h: p.h }).catch(nothing);
    if (meta.up.indexOf(id) < 0) { meta.up.push(id); putMeta(); }
  }
  function dropPhoto(id) {
    if (!id) { return; }
    photoDel(id);
    meta.up = meta.up.filter(function (x) { return x !== id; });
    if (meta.gone.indexOf(id) < 0) { meta.gone.push(id); }
    putMeta();
  }
  /* Put saved photos into the places left for them on the screen. One that has been read is kept in
     memory (a couple of dozen at most), so drawing a region again does not leave a gap where it was. */
  function fillPhotos(root) {
    $$('[data-lp]', root || document).forEach(function (box) {
      var id = box.dataset.lp;
      if (box.dataset.got) { return; }
      box.dataset.got = '1';
      function put(p) {
        if (!box.isConnected) { return; }
        if (!p) { box.textContent = 'The photo is not on this device.'; return; }
        if (!thumbs[id] && Object.keys(thumbs).length >= 24) { thumbs = {}; }
        thumbs[id] = p;
        var im = document.createElement('img');
        im.alt = box.dataset.alt || 'Photo with this entry';
        im.src = p.data;
        if (p.w && p.h) { im.width = p.w; im.height = p.h; }
        box.textContent = ''; box.appendChild(im);
      }
      if (thumbs[id]) { put(thumbs[id]); return; }
      (isOwner() ? getToken().catch(function () { return null; }) : Promise.resolve(null)).then(function (tok) { return photoData(id, tok); }).then(put);
    });
  }

  /* ----- Sync: saved on this device first, then copied to Mark's private space when online ----- */
  var meta = lsGet(SYNCKEY);
  if (!meta || typeof meta !== 'object') { meta = {}; }
  meta = { base: typeof meta.base === 'number' ? meta.base : null, dirty: meta.dirty === true, at: +meta.at || 0, up: Array.isArray(meta.up) ? meta.up.filter(isPid) : [], gone: Array.isArray(meta.gone) ? meta.gone.filter(isPid) : [] };
  function isPid(x) { return typeof x === 'string' && /^p\d{6,20}$/.test(x); }
  /* A device that has never had config.js or a sign-in keeps no sync notes at all */
  function putMeta() {
    if (!CFG && !auth && meta.base == null) { try { localStorage.removeItem(SYNCKEY); } catch (e) { /* nothing more to do */ } return; }
    lsSet(SYNCKEY, meta);
  }
  var SY = { st: 'idle', err: '', busyLink: false };
  var syncing = false, syncAgain = false, syncTimer = null, seq = 0, syncP = null;
  /* syncGen goes up at sign-out and when this device is cleared, so a sync already under way stops there.
     wipes goes up when the log held here is swapped from outside a sync (this device is cleared, or another tab has
     saved its own copy): nothing still in the air may then write the older log back. */
  var syncGen = 0, wipes = 0;
  function stillOn(gen) { if (gen !== syncGen) { var x = new Error('stopped'); x.stopped = true; throw x; } }
  function markDirty() {
    seq++;
    if (!meta.dirty) { meta.dirty = true; putMeta(); }
    syncSoon();
  }
  function setSync(st, e) {
    SY.st = st;
    SY.err = st === 'err' ? (e && e.newer ? 'Another device has a newer version of the app. Close the app on this device and open it again to update it.' : e && e.big ? 'Your log has grown too big to sync. Tell whoever looks after the app.' : e && e.status === 403 ? 'Firebase would not allow it. Check the rules still have your user ID in them.' : errText(e)) : '';
    var el = $('#sync-line');
    if (el) { setText(el, syncLine()); }
  }
  function syncLine() {
    if (SY.st === 'busy') { return 'Syncing...'; }
    if (SY.st === 'offline') { return 'Offline. Everything is saved on this device and will sync when you are back online.'; }
    if (SY.st === 'err') { return 'Could not sync. ' + SY.err + ' Everything is still saved on this device.'; }
    if (meta.dirty) { return 'Saved on this device. Waiting to sync.'; }
    return meta.at ? 'Synced. Last checked ' + fmtStamp(meta.at) + '.' : 'Not synced yet.';
  }
  function fmtStamp(ms) {
    var d = new Date(ms), iso = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    return (iso === realToday() ? 'today' : d.getDate() + ' ' + MO3[d.getMonth()]) + ' at ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function syncSoon(ms) {
    if (!isOwner()) { return; }
    clearTimeout(syncTimer);
    syncTimer = setTimeout(function () { syncNow(); }, ms == null ? 4000 : ms);
  }
  function typing() { var a = document.activeElement; return !!(a && /^(INPUT|TEXTAREA)$/.test(a.tagName) && a.type !== 'checkbox' && a.type !== 'file'); }
  function syncNow() {
    clearTimeout(syncTimer);
    if (behind) { catchUp(); }
    if (!isOwner()) { return Promise.resolve(false); }
    if (syncing) { syncAgain = true; return Promise.resolve(false); }
    /* Never change what is on screen under a tool, a timer or a half-typed message */
    if (tool || typing()) { syncSoon(8000); return Promise.resolve(false); }
    if (navigator.onLine === false) { setSync('offline'); return Promise.resolve(false); }
    syncing = true; setSync('busy');
    var gen = syncGen;
    syncP = getToken().then(function (tok) {
      return pull(tok, 0, gen).then(function () {
        /* Apple Health readings at most every two minutes; a failure here never stops the sync */
        if (Date.now() - HEALTH.got > 120000) { return healthPull(tok).catch(function () { return 0; }); }
      });
    }).then(function () {
      meta.at = Date.now(); putMeta(); setSync('idle');
      return true;
    }, function (e) {
      /* The answer is true, or how long to wait before trying again, or false for not until something changes */
      if (e && e.stopped) { setSync('idle'); return 600; }
      if (e && e.later) { setSync('idle'); return 8000; }
      if (!auth) { return false; }
      if (e && e.status === 403) { auth.owner = false; keepAuth(); if (!tool) { refresh(); } }
      setSync(e && e.net ? 'offline' : 'err', e);
      return (e && e.status === 403) || (e && e.big) || (e && e.newer) ? false : 60000;
    }).then(function (res) {
      syncing = false; syncAgain = false;
      clearTimeout(syncTimer);
      if (res === true) { if (meta.dirty) { syncSoon(1500); } }
      else if (res) { syncSoon(res); }
      return res === true;
    });
    return syncP;
  }
  /* The parts of the log, each as text, so two copies can be compared and merged part by part */
  function explode(s) {
    var p = {};
    Object.keys(s.settings).forEach(function (k) { if (k !== 'helpline') { p['set/' + k] = JSON.stringify(s.settings[k]); } });
    Object.keys(s.plan).forEach(function (k) { p['plan/' + k] = JSON.stringify(s.plan[k]); });
    p.safety = JSON.stringify(s.safety);
    p.pub = JSON.stringify(s.pub);
    Object.keys(s.sessions).forEach(function (k) { p['s/' + k] = JSON.stringify(s.sessions[k]); });
    Object.keys(s.tests).forEach(function (k) { p['t/' + k] = JSON.stringify(s.tests[k]); });
    s.diary.forEach(function (e) { p['d/' + e.id] = JSON.stringify(e); });
    s.updates.forEach(function (u) { p['u/' + u.id] = JSON.stringify(u); });
    Object.keys(s.weights).forEach(function (k) { p['w/' + k] = JSON.stringify(s.weights[k]); });
    return p;
  }
  function implode(p) {
    var s = fresh();
    function byId(a, b) { return (+String(a.id).slice(1) || 0) - (+String(b.id).slice(1) || 0); }
    Object.keys(p).forEach(function (k) {
      var v, i = k.indexOf('/'), a = i < 0 ? k : k.slice(0, i), b = i < 0 ? '' : k.slice(i + 1);
      if (b === '__proto__' || b === 'constructor' || b === 'prototype') { return; }
      try { v = JSON.parse(p[k]); } catch (e) { return; }
      if (a === 'set' && own(s.settings, b) && b !== 'helpline') { s.settings[b] = v; }
      else if (a === 'plan' && own(s.plan, b)) { s.plan[b] = v; }
      else if (k === 'safety') { s.safety = v; }
      else if (k === 'pub') { s.pub = v; }
      else if (a === 's') { s.sessions[b] = v; }
      else if (a === 't') { s.tests[b] = v; }
      else if (a === 'd' && v && typeof v === 'object') { s.diary.push(v); }
      else if (a === 'u' && v && typeof v === 'object') { s.updates.push(v); }
      else if (a === 'w' && isIso(b) && typeof v === 'number') { s.weights[b] = v; }
    });
    s.diary.sort(byId); s.updates.sort(byId);
    return s;
  }
  /* how: 'adopt' takes the other copy as it is. 'join' is a device syncing for the first time:
     the copy already in Firebase wins where both have something, and anything only on this
     device is kept. Otherwise, for each part, whichever copy changed it last wins. */
  /* Two copies of a list that were both changed before change times were kept, on two devices.
     Start from the copy in Firebase, add what this device added and take out what this device took out. */
  function blend(l, r, d) {
    var A, B, D;
    function js(x) { return JSON.stringify(x); }
    function plain(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
    try { A = JSON.parse(l); B = JSON.parse(r); D = JSON.parse(d); } catch (e) { return r; }
    if (Array.isArray(A) && Array.isArray(B) && Array.isArray(D)) {
      var al = A.map(js), bl = B.map(js), dl = D.map(js);
      B = B.filter(function (x) { var t = js(x); return dl.indexOf(t) < 0 || al.indexOf(t) >= 0; });
      A.forEach(function (x) { var t = js(x); if (dl.indexOf(t) < 0 && bl.indexOf(t) < 0) { B.push(x); } });
      if (B.length && B[0] && B[0].date && B[0].time) { B.sort(function (x, y) { return (x.date + x.time) < (y.date + y.time) ? -1 : 1; }); }
      return js(B);
    }
    if (plain(A) && plain(B) && plain(D)) { Object.keys(A).forEach(function (j) { if (!own(B, j) && j !== '__proto__') { B[j] = A[j]; } }); return js(B); }
    return r;
  }
  function mergeStates(L, R, how) {
    var lp = explode(L), rp = explode(R), all = {}, out = {}, st = {}, dflt = explode(blankLog());
    /* A part filled in before change times were kept counts as changed long ago: it beats an untouched starting value and loses to any dated change */
    function when(parts, stamps, k) { return +stamps[k] || (own(parts, k) && parts[k] !== dflt[k] ? 1 : 0); }
    [lp, rp, L.stamps, R.stamps].forEach(function (m) { Object.keys(m).forEach(function (k) { all[k] = 1; }); });
    Object.keys(all).forEach(function (k) {
      var a = when(lp, L.stamps, k), b = when(rp, R.stamps, k), ta = +L.stamps[k] || 0, tb = +R.stamps[k] || 0, useR, mix;
      if (how === 'adopt') { useR = true; }
      else if (how === 'join') { useR = b > a || (b === a && own(rp, k)); }
      else { useR = b > a || (b === a && !own(lp, k)); }
      var src = useR ? rp : lp;
      if (own(src, k)) { out[k] = src[k]; }
      if (how === 'adopt') { if (tb) { st[k] = tb; } }
      else if (ta || tb) { st[k] = Math.max(ta, tb); }
      if (how === 'join' && a === 1 && b === 1 && lp[k] !== rp[k] && own(dflt, k) && k !== 'pub' && k !== 'plan/repeats') {
        mix = blend(lp[k], rp[k], dflt[k]);
        if (mix !== rp[k]) { out[k] = mix; st[k] = Date.now(); }
      }
    });
    /* What is on the supporter page: anything either copy lists is checked again, so nothing is left up by mistake */
    if (how !== 'adopt' && own(out, 'pub') && lp.pub !== rp.pub) {
      try {
        var pw = JSON.parse(out.pub), po = JSON.parse(out.pub === lp.pub ? rp.pub : lp.pub);
        Object.keys(po).forEach(function (j) { if (!own(pw, j) && j !== '__proto__') { pw[j] = ''; } });
        out.pub = JSON.stringify(pw);
      } catch (e) { /* keep the newer one as it is */ }
    }
    var s = implode(out);
    s.stamps = st;
    s.ui = L.ui;
    s.settings.helpline = L.settings.helpline;
    return migrate(s);
  }
  function sameParts(A, B) {
    var a = explode(A), b = explode(B), ka = Object.keys(a), kb = Object.keys(b);
    return ka.length === kb.length && ka.every(function (k) { return a[k] === b[k]; }) && JSON.stringify(stampList(A)) === JSON.stringify(stampList(B));
  }
  function stampList(s) { return Object.keys(s.stamps).sort().map(function (k) { return k + ':' + s.stamps[k]; }); }
  function syncable(s) {
    var set = {};
    Object.keys(s.settings).forEach(function (k) { if (k !== 'helpline') { set[k] = s.settings[k]; } });
    return { v: SCHEMA, settings: set, plan: s.plan, sessions: s.sessions, tests: s.tests, diary: s.diary, updates: s.updates, safety: s.safety, weights: s.weights, pub: s.pub, stamps: s.stamps };
  }
  /* Swap in a merged copy of the log without counting it as a change made here */
  function applyState(next) {
    state = next;
    celebrate(true);
    lastParts = explode(state);
    try { localStorage.setItem(KEY, JSON.stringify(state)); storageOk = true; } catch (e) { storageOk = false; }
    T.drafts = {}; T.testDrafts = {};
    if (!tool && !typing()) { refresh(); }
  }
  function pull(tok, tries, gen) {
    /* Ask for the revision number alone. The whole log comes down only when another device has changed it. */
    return fsGet('private/state?mask.fieldPaths=rev', tok).then(function (head) {
      stillOn(gen);
      return head && head.rev !== meta.base ? fsGet('private/state', tok) : head;
    }).then(function (remote) {
      stillOn(gen);
      if (tool || typing()) { var w = new Error('later'); w.later = true; throw w; }
      var R = null, needPush = false, how;
      if (remote && remote.rev !== meta.base) {
        if (typeof remote.json !== 'string') { throw new Error('remote copy unreadable'); }
        var rj = JSON.parse(remote.json);
        /* Saved by a newer version of the app than this one. Merging would throw away what this version does not know about. */
        if (+remote.v > SCHEMA || (rj && +rj.v > SCHEMA)) { var nv = new Error('newer'); nv.newer = true; throw nv; }
        R = migrate(rj);
      }
      if (R && remote.rev !== meta.base) {
        how = meta.base == null ? 'join' : meta.dirty ? 'merge' : 'adopt';
        var next = mergeStates(state, R, how);
        needPush = how !== 'adopt' && !sameParts(next, R);
        /* Another device has been busy, so check what is public afresh */
        pubAt = 0;
        if (!sameParts(next, state)) { applyState(next); }
        /* Whatever was waiting here has now been folded in, or lost to a newer change */
        meta.dirty = needPush;
      } else if (!remote) { needPush = true; }
      return uploadPhotos(tok, gen).then(function () { stillOn(gen); return publish(tok, gen); }).then(function () {
        stillOn(gen);
        if (!needPush && !meta.dirty) { meta.base = remote ? remote.rev : null; putMeta(); return null; }
        var snap = seq, rev = Math.max(Date.now(), (remote ? +remote.rev || 0 : 0) + 1), json = JSON.stringify(syncable(state));
        if (json.length > 950000) { var big = new Error('too big'); big.big = true; throw big; }
        var wr = wSet('private/state', { json: json, rev: rev, v: SCHEMA });
        wr.currentDocument = remote ? { updateTime: remote._t } : { exists: false };
        return fsCommit([wr], tok).then(function () {
          stillOn(gen);
          meta.base = rev; meta.dirty = seq !== snap; putMeta();
        }, function (e) {
          stillOn(gen);
          /* Another device saved in the meantime. Fetch its copy and go round again. */
          if ((e.code === 'FAILED_PRECONDITION' || e.code === 'ABORTED' || e.code === 'ALREADY_EXISTS' || e.status === 409) && tries < 3) { return pull(tok, tries + 1, gen); }
          throw e;
        });
      });
    });
  }
  function uploadPhotos(tok, gen) {
    var job = Promise.resolve();
    meta.up.slice().forEach(function (id) {
      job = job.then(function () { stillOn(gen); return photoGet(id); }).then(function (p) {
        stillOn(gen);
        if (!p) { meta.up = meta.up.filter(function (x) { return x !== id; }); putMeta(); return null; }
        return fsCommit([wSet('private/state/photos/' + id, { data: p.data, w: p.w, h: p.h })], tok).then(function () { stillOn(gen); meta.up = meta.up.filter(function (x) { return x !== id; }); putMeta(); });
      });
    });
    meta.gone.slice().forEach(function (id) {
      job = job.then(function () { stillOn(gen); return fsCommit([wDel('private/state/photos/' + id)], tok); }).then(function () { stillOn(gen); meta.gone = meta.gone.filter(function (x) { return x !== id; }); putMeta(); });
    });
    return job;
  }

  /* ----- What supporters can see. Built from the log, but only ever from the parts listed here. ----- */
  /* Session names that are fine to show. Anything else, chemo, away and cancelled days included, is a rest day. */
  var PUBLIC_KIND = { strengthA: 1, strengthB: 1, bag: 1, chair: 1, band: 1, bands: 1, long: 1, easy: 1, yoga: 1, test: 1, race: 1 };
  function publicDay(iso, now) {
    var p = dayPlan(iso), show = PUBLIC_KIND[p.kind] && !p.cancelled && !p.away;
    return { d: iso, t: show ? p.title : 'Rest day', done: !!(show && iso <= now && isDoneDay(p)) };
  }
  function buildSummary() {
    var now = realToday(), done = 0, wk = { done: 0, planned: 0 }, long = [], arms = [], c, cur = clamp(calWeekOf(now), -1, P.weeks.length - 1);
    Object.keys(state.sessions).forEach(function (k) { if (state.sessions[k].status === 'done' && k <= now) { done++; } });
    P.tests.forEach(function (t) { if (testSaved(t.id) && state.tests[t.id].date <= now) { done++; } });
    var days = now < P.start || now > P.race ? [] : weekDates(now).map(function (d) { return publicDay(d, now); });
    days.forEach(function (x) { if (x.t !== 'Rest day' && x.t !== P.sessions.yoga.title) { wk.planned++; if (x.done) { wk.done++; } } });
    for (c = 0; c <= cur; c++) {
      var W = P.weeks[planWeekFor(c)], mon = weekStart(c), secs = 0, i, L;
      if (!W.long) { continue; }
      for (i = 0; i < 7; i++) {
        L = state.sessions[addDays(mon, i)];
        if (L && L.kind === 'long' && L.status === 'done' && L.push && L.push.secs && addDays(mon, i) <= now) { secs += L.push.secs; }
      }
      long.push({ d: mon, plan: W.long, done: Math.round(secs / 60) });
    }
    P.tests.forEach(function (t) {
      var r = state.tests[t.id];
      if (r && r.saved && r.date <= now && (r.armL != null || r.armR != null)) { arms.push({ n: t.name, d: r.date, l: r.armL != null ? r.armL : null, r: r.armR != null ? r.armR : null }); }
    });
    var rs = state.settings.raised;
    return { v: 1, start: P.start, race: P.race, done: done, wk: wk, days: days, long: long, arms: arms, jg: jgPage(), raised: rs ? { amt: rs.amt, date: rs.date } : null, intro: state.settings.intro };
  }
  /* Mark's own page from Settings, or his main page if he has not set one */
  function jgPage() { return jgClean(state.settings.jgUrl) || jgClean(P.jgPage); }
  function jgClean(u) { u = typeof u === 'string' ? u.trim() : ''; return /^https:\/\/(www\.)?justgiving\.com\/[A-Za-z0-9\/_.~%-]{1,200}$/.test(u) ? u : ''; }
  function h32(s) { var h = 5381, i; for (i = 0; i < s.length; i++) { h = ((h << 5) + h + s.charCodeAt(i)) | 0; } return (h >>> 0).toString(36) + '.' + s.length; }
  /* A diary entry written while trying another day keeps that day in the log, but supporters never see a date later than the day it was written */
  function pubDay(e) {
    var ms = +String(e.id).slice(1), d = ms > 1e12 && ms < 1e14 ? new Date(ms) : null, real = d ? d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) : '';
    return real && e.date > real ? real : e.date;
  }
  function pubItems() {
    var m = {};
    state.diary.forEach(function (e) { if (e.shared) { m[e.id] = { kind: 'diary', text: e.text, date: pubDay(e), time: e.time, feeling: e.feeling, energy: e.energy || 0, pid: e.photo || '', alt: e.alt || '' }; } });
    state.updates.forEach(function (u) { m[u.id] = { kind: 'update', text: u.text, date: u.date, time: u.time, feeling: 0, energy: 0, pid: u.photo || '', alt: u.alt || '' }; });
    return m;
  }
  /* The IDs of everything on the supporter page right now. One read for each. */
  function pubIds(tok) {
    return http(fsUrl(':runQuery'), { method: 'POST', json: { structuredQuery: { from: [{ collectionId: 'public_updates' }], select: { fields: [{ fieldPath: '__name__' }] } } }, token: tok }).then(function (rows) {
      return (Array.isArray(rows) ? rows : []).filter(function (r) { return r && r.document; }).map(function (r) { return String(r.document.name).split('/').pop(); });
    });
  }
  /* Ask Firebase what is public rather than trust this device's notes, so anything public that
     should not be comes down, whichever device put it up and whatever went wrong at the time.
     That is one read for every public item, so it is asked at the first sync after the app opens,
     after another device has synced, after anything has gone wrong, and at least every six hours.
     In between, nothing but this device has touched the supporter page, and its notes are right. */
  var pubAt = 0;
  function publish(tok, gen) {
    var sure = Date.now() - pubAt < 21600000;
    return (sure ? Promise.resolve(Object.keys(state.pub).filter(isUpId)) : pubIds(tok)).then(function (ids) { stillOn(gen); return publishTo(tok, gen, ids); }).then(function () {
      if (!sure) { pubAt = Date.now(); }
    }, function (e) { pubAt = 0; throw e; });
  }
  function publishTo(tok, gen, ids) {
    var want = pubItems(), have = {}, next = {}, changed = false, job = Promise.resolve(), w = wipes, fresh1 = [];
    if (own(state.pub, '~sum')) { have['~sum'] = state.pub['~sum']; }
    ids.forEach(function (id) { have[id] = own(state.pub, id) ? state.pub[id] : ''; });
    Object.keys(have).forEach(function (k) { next[k] = have[k]; });
    changed = JSON.stringify(next) !== JSON.stringify(state.pub);
    /* What did go up or come down is still noted after a sign-out, but never into a log that has been cleared or swapped meanwhile */
    function fin() { if (changed && w === wipes) { state.pub = next; save(); } }
    Object.keys(have).forEach(function (id) {
      if (id === '~sum' || own(want, id)) { return; }
      job = job.then(function () { stillOn(gen); return fsCommit([wDel('public_updates/' + id + '/photo/main'), wDel('cheers/' + id), wDel('public_updates/' + id)], tok); }).then(function () { delete next[id]; changed = true; });
    });
    Object.keys(want).forEach(function (id) {
      var it = want[id], sig = h32(JSON.stringify(it));
      /* Already up just as it is now. Its photo is only read back when there is something to send. */
      if (have[id] === sig) { return; }
      job = job.then(function () { stillOn(gen); return it.pid ? photoData(it.pid, tok) : null; }).then(function (ph) {
        stillOn(gen);
        var doc = { kind: it.kind, text: it.text, date: it.date, time: it.time, feeling: it.feeling, energy: it.energy, photo: !!ph, alt: ph ? it.alt : '', pw: ph ? ph.w : 0, ph: ph ? ph.h : 0, at: +id.slice(1) || 0 };
        /* A photo that could not be found is looked for again at each sync, without sending the rest again */
        var hash = it.pid && !ph ? sig + '?' : sig;
        if (have[id] === hash) { return null; }
        /* Put up by version 0.4.2 or earlier, which noted it another way. Nothing to send: only the note changes. */
        if (have[id] === h32(JSON.stringify(doc) + '|' + (ph ? it.pid : ''))) { next[id] = hash; changed = true; return null; }
        return fsCommit([wSet('public_updates/' + id, doc), ph ? wSet('public_updates/' + id + '/photo/main', { data: ph.data }) : wDel('public_updates/' + id + '/photo/main')], tok).then(function () { next[id] = hash; changed = true; if (!own(have, id)) { fresh1.push(id); } });
      });
    });
    job = job.then(function () {
      stillOn(gen);
      var json = JSON.stringify(buildSummary()), hash = h32(json);
      if (have['~sum'] === hash) { return null; }
      return fsCommit([wSet('public_progress/summary', { json: json, at: Date.now() })], tok).then(function () { next['~sum'] = hash; changed = true; });
    });
    return job.then(fin, function (e) {
      fin();
      /* The log was cleared or swapped part way through. What had just gone up is not noted anywhere, so it comes down again. */
      if (w !== wipes && fresh1.length) { fsCommit([].concat.apply([], fresh1.map(function (id) { return [wDel('public_updates/' + id + '/photo/main'), wDel('cheers/' + id), wDel('public_updates/' + id)]; })), tok).catch(nothing); }
      throw e;
    });
  }

  /* ----- The supporter page: what anyone with the link can see ----- */
  var sup = lsGet(SUPKEY);
  if (!sup || typeof sup !== 'object') { sup = {}; }
  sup = { cheered: sup.cheered && typeof sup.cheered === 'object' && !Array.isArray(sup.cheered) ? sup.cheered : {}, sent: Array.isArray(sup.sent) ? sup.sent.filter(function (t) { return typeof t === 'number'; }).slice(-10) : [], name: typeof sup.name === 'string' ? sup.name.slice(0, 40) : '' };
  function putSup() { lsSet(SUPKEY, sup); }
  var S = { st: 'idle', err: '', busy: false, sum: null, ups: [], cheers: {}, cms: [], hidden: [], hidOpen: false, paused: false, at: 0, nUp: 5, nCm: 15, moreUp: false, moreCm: false, curUp: null, curCm: null, photos: {} };
  var INTRO = 'Mark Brown is training for the ' + P.raceName + ' on ' + fmtFull(P.race) + '. He will do it in a day wheelchair, sharing the push with his friend Steve, to raise money for Pancreatic Cancer UK.';
  function supLink() { return location.origin + location.pathname + '#/supporters'; }
  function money(n) { try { return '£' + Number(n).toLocaleString('en-GB', { maximumFractionDigits: 2 }); } catch (e) { return '£' + num(n); } }
  function dayMonth(iso) { var d = toDate(iso); return d.getUTCDate() + ' ' + MO[d.getUTCMonth()]; }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  /* Everything read from the public collections is checked before it is used */
  function cleanSum(j) {
    if (!j || typeof j !== 'object') { return null; }
    function n(x, max) { x = +x; return isFinite(x) && x >= 0 ? Math.min(x, max) : 0; }
    function str(x, max) { return typeof x === 'string' ? x.slice(0, max) : ''; }
    var wk = j.wk && typeof j.wk === 'object' ? j.wk : {};
    var o = { done: Math.round(n(j.done, 9999)), wk: { done: Math.round(n(wk.done, 14)), planned: Math.round(n(wk.planned, 14)) }, days: [], long: [], arms: [], jg: jgClean(j.jg), raised: null, intro: str(j.intro, 600) };
    (Array.isArray(j.days) ? j.days : []).slice(0, 7).forEach(function (d) { if (d && isIso(d.d)) { o.days.push({ d: d.d, t: str(d.t, 60) || 'Rest day', done: d.done === true }); } });
    (Array.isArray(j.long) ? j.long : []).slice(0, 30).forEach(function (d) { if (d && isIso(d.d)) { o.long.push({ d: d.d, plan: Math.round(n(d.plan, 600)), done: Math.round(n(d.done, 600)) }); } });
    (Array.isArray(j.arms) ? j.arms : []).slice(0, 6).forEach(function (d) { if (d && isIso(d.d)) { o.arms.push({ n: str(d.n, 40), d: d.d, l: d.l == null ? null : n(d.l, 99), r: d.r == null ? null : n(d.r, 99) }); } });
    if (j.raised && typeof j.raised === 'object' && isFinite(+j.raised.amt) && +j.raised.amt >= 0 && isIso(j.raised.date)) { o.raised = { amt: Math.min(+j.raised.amt, 1e8), date: j.raised.date }; }
    return o;
  }
  function isUpId(id) { return typeof id === 'string' && /^[du]\d{6,20}$/.test(id); }
  function cleanUp(d) {
    if (!d || !isUpId(d._id)) { return null; }
    return { id: d._id, at: +d.at || 0, kind: d.kind === 'diary' ? 'diary' : 'update', text: typeof d.text === 'string' ? d.text.slice(0, 2000) : '', date: isIso(d.date) ? d.date : '', time: /^\d\d:\d\d$/.test(d.time) ? d.time : '',
      feeling: d.feeling >= 1 && d.feeling <= 5 ? Math.round(d.feeling) : 0, energy: d.energy >= 1 && d.energy <= 5 ? Math.round(d.energy) : 0, photo: d.photo === true, alt: typeof d.alt === 'string' ? d.alt.slice(0, 160) : '',
      pw: d.pw > 0 && d.pw < 5000 ? Math.round(d.pw) : 0, ph: d.ph > 0 && d.ph < 5000 ? Math.round(d.ph) : 0 };
  }
  function cleanCm(d) {
    if (!d || !d._id || typeof d.name !== 'string' || typeof d.message !== 'string') { return null; }
    return { id: d._id, name: d.name.slice(0, 40), message: d.message.slice(0, 500), at: +d.at || 0 };
  }
  function loadPublic(force) {
    if (cfgState !== 'ok' || S.busy) { return; }
    /* Mark sees a new comment within a minute. A supporter's page looks again after five. */
    if (!force && S.st === 'ok' && Date.now() - S.at < (isOwner() ? 60000 : 300000)) { return; }
    var first = S.st !== 'ok', all = Date.now() - S.at > 1800000;
    if (first) { S.st = 'loading'; }
    S.busy = true;
    Promise.all([fsGet('public_progress/summary'), fsQuery('public_updates', S.nUp + 1), fsQuery('comments', S.nCm + 1), isOwner() ? fsGet('public_progress/paused') : null]).then(function (r) {
      var sum = null;
      S.paused = !!r[3];
      try { sum = r[0] && typeof r[0].json === 'string' ? cleanSum(JSON.parse(r[0].json)) : null; } catch (e) { sum = null; }
      S.sum = sum;
      newest('Up', r[1], S.nUp, cleanUp, all);
      newest('Cm', r[2], S.nCm, cleanCm, all);
      S.st = 'ok'; S.err = ''; S.at = Date.now();
      loadCheers(S.ups.slice(0, S.nUp));
    }, function (e) {
      if (first) { S.st = 'err'; }
      S.err = e && e.net ? 'net' : e && e.status === 403 ? 'closed' : e && e.status === 429 ? 'busy' : 'other';
    }).then(function () {
      S.busy = false;
      paintPublic();
      if (isOwner()) { loadHidden(); }
    });
  }
  /* Only the newest are read again. Earlier ones opened with Show more stay as they are, unless the
     page has not been looked at for half an hour (all), when it starts again from the newest. */
  function newest(k, rows, n, clean, all) {
    var list = k === 'Up' ? 'ups' : 'cms', head = rows.slice(0, n), got = head.map(clean).filter(Boolean), ids = {}, cut = got.length ? got[got.length - 1].at : 0;
    got.forEach(function (x) { ids[x.id] = 1; });
    var tail = all || rows.length <= n ? [] : S[list].filter(function (x) { return x.at <= cut && !ids[x.id]; });
    if (!tail.length) { S['more' + k] = rows.length > n; S['cur' + k] = head.length ? head[head.length - 1]._at : null; }
    S[list] = got.concat(tail);
  }
  /* Cheer counts are fetched after the page is drawn, so they never hold it up, and are put in where they go */
  function loadCheers(ups) {
    if (!ups.length) { return; }
    fsBatch(ups.map(function (u) { return 'cheers/' + u.id; })).then(function (ch) {
      var now = {}, diff = false;
      ch.forEach(function (c) { if (isUpId(c._id) && c.n > 0) { now[c._id] = Math.round(c.n); } });
      ups.forEach(function (u) {
        var n = now[u.id] || 0;
        if ((S.cheers[u.id] || 0) === n) { return; }
        diff = true;
        if (n) { S.cheers[u.id] = n; } else { delete S.cheers[u.id]; }
        paintCheer(u.id);
      });
      if (diff && route.name === 'today' && !tool) { paintRegion('supporters'); }
    }, nothing);
  }
  /* Show more: fetch only the next few, carrying on from the last one already here. k is Up or Cm. */
  function loadMore(k) {
    var up = k === 'Up', step = up ? 10 : 15, list = up ? 'ups' : 'cms';
    if (S.busy || cfgState !== 'ok' || !S['cur' + k]) { return; }
    S.busy = true;
    T.more = { k: up ? 'feed' : 'cms', n: S[list].length, err: false };
    say(up ? 'Loading earlier updates.' : 'Loading more comments.');
    fsQuery(up ? 'public_updates' : 'comments', step + 1, null, null, S['cur' + k]).then(function (rows) {
      var page = rows.slice(0, step), ids = {};
      S[list].forEach(function (x) { ids[x.id] = 1; });
      var add = page.map(up ? cleanUp : cleanCm).filter(function (x) { return x && !ids[x.id]; });
      S['more' + k] = rows.length > step;
      if (page.length) { S['cur' + k] = page[page.length - 1]._at; }
      S[list] = S[list].concat(add);
      if (up) { loadCheers(add); }
    }, function () { T.more.err = true; }).then(function () {
      S.busy = false;
      if (!T.more.err && !tool) { if (route.name === 'supporters') { paintSup(T.more.k); } else if (route.name === 'today') { paintRegion('supporters'); setText($('#sl-supporters'), supSlice()); } }
      moreDone();
    });
  }
  /* After Show more: put the focus on the first new item and say how many came */
  function moreDone() {
    var mo = T.more, feed = mo && mo.k === 'feed';
    T.more = null;
    if (!mo || tool || (route.name !== 'supporters' && route.name !== 'today')) { return; }
    if (mo.err) { say('Could not load ' + (feed ? 'earlier updates' : 'more comments') + '. Try again in a moment.'); return; }
    var its = $$(route.name === 'today' ? '#own-cms > .entry' : (feed ? '#sp-feed' : '#sp-cms') + ' .entry'), first = its[mo.n], got = first ? its.length - mo.n : 0, at = document.activeElement;
    /* Nothing more came, so the button has gone: the focus goes to the last one there is */
    if (!first) { first = its[its.length - 1]; }
    /* Not if the person has already moved on to something else, such as typing a comment */
    if (first && (!at || at === document.body || /^sup-more/.test(at.dataset.act || ''))) { first.tabIndex = -1; first.focus(); }
    say(got ? got + (feed ? (got === 1 ? ' earlier update' : ' earlier updates') : (got === 1 ? ' more comment' : ' more comments')) + ' loaded.' : feed ? 'No earlier updates.' : 'No more comments.');
  }
  function loadHidden() {
    getToken().then(function (tok) { return fsQueryAll('hidden', 500, tok, 'private/state'); }).then(function (rows) {
      S.hidden = rows.map(cleanCm).filter(Boolean);
      if (route.name === 'today' && !tool) { paintRegion('supporters'); }
    }, nothing);
  }
  function paintPublic() {
    if (route.name === 'supporters') { paintSup(); }
    else if (route.name === 'today') {
      var sl = $('#sl-supporters');
      if (sl) { setText(sl, supSlice()); }
      if (!tool) { paintRegion('supporters'); }
    }
  }
  /* The few words beside the Supporters heading on Today */
  function supSlice() {
    if (cfgState !== 'ok') { return 'No comments yet'; }
    if (!isOwner()) { return signedIn() ? 'One step to go' : 'Sign in to switch on'; }
    if (S.st !== 'ok') { return S.st === 'err' ? 'Could not check' : 'Checking...'; }
    var n = S.cms.length;
    return !n ? 'No comments yet' : S.moreCm ? 'Over ' + n + ' comments' : n + (n === 1 ? ' comment' : ' comments');
  }
  function supState() {
    if (cfgState === 'wait' || S.st === 'loading' || (cfgState === 'ok' && S.st === 'idle')) { return 'loading'; }
    if (cfgState !== 'ok') { return 'off'; }
    return S.st === 'err' ? 'err' : 'ok';
  }
  function viewSupporters() {
    return '<div class="sup"><div class="sup-a">' +
      '<div class="card sup-hero"><div class="card-pad"><h2 tabindex="-1">Mark\'s road to the ' + esc(P.raceName.replace(/^adidas /, '')) + '</h2><div id="sp-top" class="sup-part">' + supTop() + '</div></div></div>' +
      '<section class="card" aria-labelledby="sp-ph"><div class="card-pad"><h3 class="sub-h" id="sp-ph">Progress</h3><div id="sp-prog" class="sup-part">' + supProgress() + '</div></div></section></div>' +
      '<div class="sup-b"><section class="card" aria-labelledby="sp-uh"><div class="card-pad"><h3 class="sub-h" id="sp-uh">Updates from Mark</h3><div id="sp-feed" class="sup-part">' + supFeed() + '</div></div></section>' +
      '<section class="card" aria-labelledby="sp-ch"><div class="card-pad"><h3 class="sub-h" id="sp-ch">Leave a comment</h3>' + commentForm() +
      '<h3 class="sub-h" id="sp-lh">Comments</h3><div id="sp-cms" class="sup-part">' + supComments() + '</div></div></section></div>' +
      '<p class="sup-own">' + (mine() ? '<a class="link-btn" href="#/">Back to my training</a>' : '<a class="link-btn" href="#/settings">Mark\'s sign-in</a>') + '</p></div>';
  }
  function supTop() {
    var t = realToday(), togo = diffDays(P.race, t), sum = S.sum, h = '';
    h += '<p class="sup-intro">' + esc(sum && sum.intro ? sum.intro : INTRO) + '</p>';
    h += laser(
      (togo > 0 ? '<span class="big" data-count="' + togo + '" data-ck="sp-togo">' + togo + '</span><span><strong>' + (togo === 1 ? 'day' : 'days') + ' to race day</strong></span>'
        : togo === 0 ? '<span class="big">Today</span><span><strong>Race day</strong></span>'
          : '<span class="big">Done</span><span><strong>Race day has been</strong></span>') +
      '<span class="muted small">' + esc(fmtFull(P.race)) + ' · ' + esc(P.raceName) + '</span>', 'count-card');
    var give = (sum && sum.jg) || jgClean(P.jgPage);
    if (give) {
      h += '<a class="btn donate" href="' + esc(give) + '" target="_blank" rel="noopener noreferrer">' + ic('heart', 22) + '<span>Donate on JustGiving<span class="vh"> (opens in a new tab)</span></span>' + ic('ext', 18) + '</a>';
    }
    if (sum && sum.raised) { h += '<p class="raised">Raised so far: <strong>' + esc(money(sum.raised.amt)) + '</strong> <span class="muted">(updated ' + esc(dayMonth(sum.raised.date)) + ')</span></p>'; }
    return h;
  }
  function supErr() {
    var why = S.err === 'net' ? 'Could not load the latest. Check your connection and try again.' : S.err === 'closed' ? 'The supporter page is not open yet. Please come back soon.' : S.err === 'busy' ? 'The page is very busy today. Please try again tomorrow.' : 'Could not load the latest. Please try again in a minute.';
    return note('warn', esc(why), 'info') + '<button class="btn ghost" data-act="sup-retry">Try again</button>';
  }
  function supProgress() {
    var st = supState(), sum = S.sum, t = realToday(), h = '';
    if (st === 'loading') { return '<p class="muted" role="status">Loading the latest from Mark...</p>' + (cfgSlow && cfgState === 'wait' ? RETRY : ''); }
    if (st === 'off') { return '<p class="muted">The supporter page could not be loaded, or is not switched on yet.</p>' + RETRY; }
    if (st === 'err') { return supErr(); }
    if (!sum) { return '<p class="muted">Mark\'s progress will appear here once he starts logging his training.</p>'; }
    /* The week is worked out on Mark's device. After a new week starts it is out of date until his app next syncs. */
    var thisWeek = sum.days.some(function (d) { return d.d === t; });
    h += '<div class="stats"><div class="stat"><span class="big" data-count="' + sum.done + '" data-ck="sp-done">' + sum.done + '</span><span class="lab">Sessions completed</span></div>' +
      (thisWeek ? '<div class="stat">' + ring(sum.wk.done, sum.wk.planned, sum.wk.done + ' of ' + sum.wk.planned + ' sessions done this week') + '<span class="lab">Sessions this week</span></div>' : '') + '</div>';
    if (sum.days.length && !thisWeek) { h += '<div><h4 class="sub-h">This week</h4><p class="muted">This week\'s sessions will show here when Mark next opens his app.</p></div>'; }
    if (thisWeek) {
      h += '<div><h4 class="sub-h">This week</h4><ul class="wk-list">' + sum.days.map(function (d) {
        return '<li' + (d.d === t ? ' class="now"' : '') + '><span class="wk-d">' + WD3[dow(d.d)] + ' ' + toDate(d.d).getUTCDate() + '</span><span class="wk-t">' + esc(d.t) + '</span>' +
          (d.d === t ? '<span class="tag">Today</span>' : '') + (d.done ? '<span class="status st-done">' + ic('tick', 16) + 'Done</span>' : '') + '</li>';
      }).join('') + '</ul></div>';
    }
    h += '<div><h4 class="sub-h">Long pushes</h4>';
    if (!sum.long.length) { h += '<p class="muted">Mark\'s long pushes in the chair will show here, week by week.</p>'; }
    else {
      h += chartBox('sp-long', 'Bar chart of Mark\'s long push minutes by week, against the plan. ' + longSay(sum.long), longCfg(sum.long), '<ul class="bars">' + sum.long.map(function (x) {
        var pct = x.plan ? clamp(Math.round(x.done / x.plan * 100), 0, 100) : 0;
        return '<li><span class="b-l">Week of ' + esc(dayMonth(x.d)) + '</span><span class="b-t" aria-hidden="true"><span class="b-f" style="width:' + pct + '%"></span></span><span class="b-v">' +
          (x.done ? x.done + ' of ' + x.plan + ' minutes' : x.plan + ' minutes planned') + '</span></li>';
      }).join('') + '</ul>');
    }
    h += '</div><div><h4 class="sub-h">Building the buildings</h4>';
    if (!sum.arms.length) { h += '<p class="muted">Mark\'s upper arm measurements will show here after his first test.</p>'; }
    else {
      var a0 = sum.arms[0];
      var diff = function (now, then) { var d = +(now - then).toFixed(1); return d > 0 ? 'up ' + num(d) + ' cm' : d < 0 ? 'down ' + num(-d) + ' cm' : 'no change'; };
      h += '<p class="muted small">Upper arm size at each test.</p>' + chartBox('sp-arms', 'Line chart of Mark\'s upper arm size at each test. ' + armsSay(sum.arms), armsCfg(sum.arms), '<ul class="bars arms">' + sum.arms.map(function (a, i) {
        var bits = [];
        if (a.l != null) { bits.push('Left ' + num(a.l) + ' cm'); }
        if (a.r != null) { bits.push((bits.length ? 'right ' : 'Right ') + num(a.r) + ' cm'); }
        var since = [];
        if (i > 0 && a.l != null && a0.l != null) { since.push('left ' + diff(a.l, a0.l)); }
        if (i > 0 && a.r != null && a0.r != null) { since.push('right ' + diff(a.r, a0.r)); }
        return '<li><span class="b-l">' + esc(a.n) + '<small>' + esc(fmtDay(a.d)) + '</small></span><span class="b-v">' + esc(bits.join(', ')) + (since.length ? '<small>Since the start: ' + esc(since.join(', ')) + '</small>' : '') + '</span></li>';
      }).join('') + '</ul>');
    }
    return h + '</div>';
  }
  function feedItem(u) {
    var cheered = !!sup.cheered[u.id], n = S.cheers[u.id] || 0, alt = u.alt || 'Photo with this ' + (u.kind === 'diary' ? 'diary entry' : 'update'), got = S.photos[u.id];
    return '<li class="entry" data-sid="up:' + u.id + '"><div class="entry-h">' +
      (u.kind === 'diary' && u.feeling ? face(u.feeling, 22) + '<span>Feeling ' + FEEL[u.feeling - 1].toLowerCase() + '</span>' + (u.energy ? '<span class="tag">Energy ' + u.energy + ' of 5</span>' : '') : '<span>Update</span>') +
      '<span class="when">' + esc(u.date ? fmtDay(u.date) : '') + (u.time ? ', ' + esc(u.time) : '') + '</span></div>' +
      (u.text ? '<p>' + esc(u.text) + '</p>' : '') +
      (u.photo ? (got ? '<div class="ph" data-got="1"><img src="' + esc(got) + '" alt="' + esc(alt) + '"></div>'
        : '<div class="ph" data-pp="' + u.id + '" data-alt="' + esc(alt) + '"' + (u.pw && u.ph ? ' style="aspect-ratio:' + u.pw + '/' + u.ph + '"' : '') + '><span class="muted small">Photo loading...</span></div>') : '') +
      '<div class="cheer-row"><button class="cheer" data-act="cheer" data-id="' + u.id + '" aria-pressed="' + cheered + '">' + ic('heart', 20) + '<span class="cheer-w">' + (cheered ? 'Cheered' : 'Cheer') + '</span><span class="cheer-n">' + n + '<span class="vh"> so far</span></span></button><span class="cheer-e" role="status"></span></div></li>';
  }
  function supFeed() {
    var st = supState();
    if (st === 'loading') { return '<p class="muted">Loading...</p>'; }
    if (st !== 'ok') { return '<p class="muted">Mark\'s updates will appear here.</p>'; }
    if (!S.ups.length) { return '<p class="muted">Mark\'s updates, and the diary entries he chooses to share, will appear here.</p>'; }
    return '<ul class="entries">' + S.ups.map(feedItem).join('') + '</ul>' + (S.moreUp ? '<button class="btn ghost" data-act="sup-more-up">Show earlier updates</button>' : '');
  }
  function supComments() {
    var st = supState();
    if (st === 'loading') { return '<p class="muted">Loading...</p>'; }
    if (st !== 'ok') { return '<p class="muted">Comments will appear here.</p>'; }
    if (!S.cms.length) { return '<p class="muted">No comments yet. Yours could be the first.</p>'; }
    return '<ul class="entries">' + S.cms.map(function (c) {
      return '<li class="entry" data-sid="cm:' + esc(c.id) + '"><div class="entry-h"><span>' + esc(c.name) + '</span><span class="when">' + esc(c.at ? cap(fmtStamp(c.at)) : 'Just now') + '</span></div><p>' + esc(c.message) + '</p></li>';
    }).join('') + '</ul>' + (S.moreCm ? '<button class="btn ghost" data-act="sup-more-cm">Show more comments</button>' : '');
  }
  function commentForm() {
    var c = T.cm || (T.cm = { name: sup.name || '', message: '' });
    return '<form class="cform" data-form="comment" novalidate>' +
      '<div class="hp" aria-hidden="true"><label>Leave this box empty<input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>' +
      '<div><div class="field-l"><label for="cm-name">Your name</label><small id="cm-name-n">' + c.name.length + ' of 40</small></div>' +
      '<input id="cm-name" data-act="cm-name" name="name" type="text" maxlength="40" autocomplete="name" aria-required="true" value="' + esc(c.name) + '" aria-describedby="cm-name-n cm-name-e"><p class="ferr" id="cm-name-e"></p></div>' +
      '<div><div class="field-l"><label for="cm-msg">Your message</label><small id="cm-msg-n">' + c.message.length + ' of 500</small></div>' +
      '<textarea id="cm-msg" data-act="cm-msg" name="message" maxlength="500" rows="4" aria-required="true" aria-describedby="cm-msg-n cm-msg-e">' + esc(c.message) + '</textarea><p class="ferr" id="cm-msg-e"></p></div>' +
      '<p class="cstat" id="cm-stat" role="status"></p>' +
      '<button class="btn" type="submit" id="cm-go">Post comment</button>' +
      '<p class="muted small">Anyone who opens this page can see your name and message. Mark can remove comments.</p></form>';
  }
  function paintSup(part) {
    if (route.name !== 'supporters') { return; }
    var m = { top: ['#sp-top', supTop], prog: ['#sp-prog', supProgress], feed: ['#sp-feed', supFeed], cms: ['#sp-cms', supComments] };
    Object.keys(m).forEach(function (k) {
      var host = $(m[k][0]);
      if ((part && part !== k) || !host) { return; }
      var key = host.contains(document.activeElement) ? keyOf(document.activeElement) : null;
      host.innerHTML = m[k][1]();
      stagger(host); countUp(host); fillRings(host);
      if (key) { focusKey(key, host); }
    });
    watchLasers(); watchPhotos(); drawCharts();
  }
  var phIO = null;
  function watchPhotos() {
    var boxes = $$('[data-pp]:not([data-got])');
    if (!boxes.length) { return; }
    if (!window.IntersectionObserver) { boxes.forEach(pubPhoto); return; }
    if (!phIO) { phIO = new IntersectionObserver(function (list) { list.forEach(function (en) { if (en.isIntersecting) { phIO.unobserve(en.target); pubPhoto(en.target); } }); }, { rootMargin: '300px' }); }
    boxes.forEach(function (b) { phIO.observe(b); });
  }
  function pubPhoto(box) {
    var id = box.dataset.pp;
    if (box.dataset.got || !isUpId(id)) { return; }
    box.dataset.got = '1';
    (S.photos[id] ? Promise.resolve(S.photos[id]) : fsGet('public_updates/' + id + '/photo/main').then(function (d) {
      if (!okPhoto(d)) { throw new Error('no photo'); }
      S.photos[id] = d.data;
      return d.data;
    })).then(function (data) {
      if (!box.isConnected) { return; }
      var im = document.createElement('img');
      im.alt = box.dataset.alt || 'Photo';
      im.src = data;
      box.textContent = ''; box.appendChild(im);
    }, function () { if (box.isConnected) { box.textContent = 'The photo could not be loaded.'; } });
  }
  function paintCheer(id, problem) {
    $$('[data-act="cheer"]').forEach(function (b) {
      if (b.dataset.id !== id) { return; }
      var on = !!sup.cheered[id], w = $('.cheer-w', b), n = $('.cheer-n', b), e = b.parentNode ? $('.cheer-e', b.parentNode) : null;
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      if (w) { w.textContent = on ? 'Cheered' : 'Cheer'; }
      if (n) { n.innerHTML = (S.cheers[id] || 0) + '<span class="vh"> so far</span>'; }
      if (e) { e.textContent = problem || ''; }
    });
  }
  /* A basic word filter. The list is stored scrambled so the words are not sitting in the code. */
  var RUDE = null;
  function rot13(s) { return s.replace(/[a-z]/g, function (c) { return String.fromCharCode((c.charCodeAt(0) - 97 + 13) % 26 + 97); }); }
  function rude(text) {
    if (!RUDE) {
      RUDE = new RegExp('(^|[^a-z])((' + rot13('shpx zbgures phag jnax gjng avttre avttn snttbg ergneq fcnfgvp fyhg juber').split(' ').join('|') + ')|(' +
        rot13('xlf cnxv cnxvf').split(' ').join('|') + ')(?![a-z])|' + rot13('xvyy lbhefrys') + ')');
    }
    var swap = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '@': 'a', '$': 's', '!': 'i' };
    return RUDE.test(String(text).toLowerCase().replace(/[01345@$!]/g, function (c) { return swap[c]; }).replace(/\s+/g, ' '));
  }
  function cstat(text, kind) { var st = $('#cm-stat'); if (st) { st.className = 'cstat' + (kind ? ' ' + kind : ''); st.textContent = text; } }
  function sendComment(form) {
    var nm = $('#cm-name'), ms = $('#cm-msg'), go = $('#cm-go'), bad = null;
    if (!nm || !ms || T.cmBusy) { return; }
    var name = nm.value.replace(/\s+/g, ' ').trim(), msg = ms.value.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    function fail(el, id, why) { el.setAttribute('aria-invalid', 'true'); $('#' + id).textContent = why; if (!bad) { bad = el; } }
    nm.removeAttribute('aria-invalid'); ms.removeAttribute('aria-invalid');
    $('#cm-name-e').textContent = ''; $('#cm-msg-e').textContent = ''; cstat('');
    if (!name) { fail(nm, 'cm-name-e', 'Type your name.'); }
    else if (name.length > 40) { fail(nm, 'cm-name-e', 'Your name is too long. 40 characters at most.'); }
    else if (rude(name)) { fail(nm, 'cm-name-e', 'Please use a different name.'); }
    if (!msg) { fail(ms, 'cm-msg-e', 'Type a message.'); }
    else if (msg.length > 500) { fail(ms, 'cm-msg-e', 'Your message is too long. 500 characters at most.'); }
    else if (rude(msg)) { fail(ms, 'cm-msg-e', 'Please keep it kind. One of the words is not allowed here.'); }
    if (bad) { bad.focus(); return; }
    var now = Date.now();
    sup.sent = sup.sent.filter(function (t) { return now - t < 600000 && t <= now; });
    if (sup.sent.length >= 3) {
      var mins = Math.max(1, Math.ceil((600000 - (now - sup.sent[0])) / 60000));
      cstat('You have posted 3 comments in the last 10 minutes. You can post again in ' + mins + (mins === 1 ? ' minute.' : ' minutes.'), 'warn');
      return;
    }
    function after(real, id) {
      if (real) { sup.sent.push(Date.now()); S.cms.unshift({ id: id, name: name, message: msg, at: Date.now() }); }
      sup.name = name; putSup();
      T.cm = { name: name, message: '' };
      ms.value = ''; $('#cm-msg-n').textContent = '0 of 500';
      paintSup('cms');
      cstat('Thank you. Your comment is posted.', 'ok');
    }
    /* A box people cannot see was filled in, so this is a robot. Say thank you and send nothing. */
    if (form.elements.website && form.elements.website.value) { after(false); return; }
    var id = newId(), w = wSet('comments/' + id, { name: name, message: msg });
    w.currentDocument = { exists: false };
    w.updateTransforms = [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }];
    T.cmBusy = true; go.textContent = 'Posting...'; go.setAttribute('aria-disabled', 'true');
    fsCommit([w]).then(function () { after(true, id); }, function (e) {
      if (e && e.status === 403) { return fsGet('public_progress/paused').then(function (p) { cstat(p ? 'Comments are switched off for now. Your message is still here if you want to try later.' : 'That did not go through. Please try again.', 'warn'); }, function () { cstat('That did not go through. Please try again.', 'warn'); }); }
      cstat(e && e.net ? 'No connection just now. Your message is still here. Try again in a moment.' : e && e.status === 429 ? 'The page is very busy today. Please try again tomorrow.' : 'That did not go through. Please try again.', 'warn');
    }).then(function () { T.cmBusy = false; if (go.isConnected) { go.textContent = 'Post comment'; go.removeAttribute('aria-disabled'); } });
  }

  /* ----- Mark's side: posting updates, moderating comments, signing in ----- */
  function here() { return route.name === 'settings' ? 'settings:sync' : 'supporters'; }
  function copyText(text) {
    function old() {
      var ta = document.createElement('textarea'), ok = false;
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      ta.remove();
      return ok;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) { return navigator.clipboard.writeText(text).then(function () { return true; }, old); }
    return Promise.resolve(old());
  }
  /* A message about something that finished in the background */
  function report(r, text, kind) {
    flash(r, text, kind);
    if (tool) { return; }
    if (route.name === 'today') { paintRegion(r === 'feel' ? 'feel' : 'supporters'); } else { refresh(); }
    settle();
  }
  function ownCm(c, hid) {
    var conf = T.confirm === 'cm:' + c.id, who = esc(c.name);
    return '<li class="entry" data-sid="ocm:' + esc(c.id) + '"><div class="entry-h"><span>' + who + '</span>' + (hid ? '<span class="tag">' + ic('lock', 15) + 'Hidden</span>' : '') +
      '<span class="when">' + esc(c.at ? cap(fmtStamp(c.at)) : '') + '</span></div><p>' + esc(c.message) + '</p>' +
      (conf ? '<div class="btn-row" role="group" aria-labelledby="cq"><p class="small" id="cq" style="flex-basis:100%">Delete this comment for good?</p><button class="btn slim danger" data-act="cm-del" data-id="' + esc(c.id) + '"' + (hid ? ' data-h="1"' : '') + '>Delete it</button><button class="btn slim quiet" data-act="cm-keep" data-id="' + esc(c.id) + '"' + (hid ? ' data-h="1"' : '') + '>Keep it</button></div>'
        : '<div class="btn-row"><button class="btn slim ghost" data-act="' + (hid ? 'cm-show' : 'cm-hide') + '" data-id="' + esc(c.id) + '" aria-label="' + (hid ? 'Show again' : 'Hide') + ': comment from ' + who + '">' + (hid ? 'Show again' : 'Hide') + '</button>' +
          '<button class="btn slim quiet" data-act="cm-ask" data-id="' + esc(c.id) + '"' + (hid ? ' data-h="1"' : '') + ' aria-label="Delete: comment from ' + who + '">Delete</button></div>') + '</li>';
  }
  function regionSupporters() {
    var h = '';
    if (T.msg && T.msg.r === 'supporters') { h += mnote(T.msg.kind || 'ok', esc(T.msg.text)); }
    if (cfgState !== 'ok') {
      return h + '<p>Comments and cheers from supporters will appear here once the supporter page is live.</p>' +
        '<p class="muted">Nothing you log is shared with anyone yet.</p>';
    }
    if (!isOwner()) {
      return h + '<p>' + (signedIn() ? 'Nearly there. Finish the last step in Settings to switch the supporter page on.' : 'Sign in to post updates, share diary entries and see comments.') + '</p>' +
        '<a class="btn ghost" href="#/settings">' + (signedIn() ? 'Finish in Settings' : 'Sign in in Settings') + '</a>' +
        '<p class="muted">Nothing you log is shared unless you choose to share it.</p>';
    }
    h += '<button class="btn" data-act="up-new">' + ic('pen', 22) + 'Post an update</button>';
    h += '<div class="btn-row"><a class="btn ghost slim" href="#/supporters">See the supporter page</a><button class="btn ghost slim" data-act="sup-copy">' + ic('copy', 18) + 'Copy the link to share</button></div>';
    h += '<p class="muted small" id="sync-line">' + esc(syncLine()) + '</p>';
    var ups = state.updates.slice().reverse().slice(0, 8);
    h += '<div><h4 class="sub-h">Your updates</h4>';
    if (!ups.length) { h += '<p class="muted">Updates you post will appear here and on the supporter page.</p>'; }
    else {
      h += '<ul class="entries">' + ups.map(function (u) {
        var conf = T.confirm === 'up:' + u.id, n = S.cheers[u.id] || 0, live = !!state.pub[u.id], id = esc(u.id);
        return '<li class="entry" data-sid="myup:' + id + '"><div class="entry-h"><span>' + esc(fmtDay(u.date)) + ', ' + esc(u.time) + '</span>' +
          '<span class="tag">' + ic(live ? 'tick' : 'up', 15) + (live ? 'On the supporter page' : 'Waiting to go up') + '</span>' +
          (n ? '<span class="tag">' + ic('heart', 15) + n + (n === 1 ? ' cheer' : ' cheers') + '</span>' : '') + '</div>' +
          '<p>' + esc(u.text) + '</p>' + (u.photo ? '<div class="ph thumb" data-lp="' + esc(u.photo) + '" data-alt="' + esc(u.alt || 'Photo with this update') + '"></div>' : '') +
          (conf ? '<div class="btn-row" role="group" aria-labelledby="cq"><p class="small" id="cq" style="flex-basis:100%">Delete this update? It comes off the supporter page too.</p><button class="btn slim danger" data-act="up-del" data-id="' + id + '">Delete it</button><button class="btn slim quiet" data-act="up-keep" data-id="' + id + '">Keep it</button></div>'
            : '<div class="btn-row"><button class="btn slim ghost" data-act="up-copy" data-id="' + id + '" aria-label="Copy text for JustGiving: update from ' + esc(fmtDay(u.date)) + ', ' + esc(u.time) + '">' + ic('copy', 18) + 'Copy text for JustGiving</button><button class="btn slim quiet" data-act="up-ask" data-id="' + id + '" aria-label="Delete the update from ' + esc(fmtDay(u.date)) + ', ' + esc(u.time) + '">Delete</button></div>') + '</li>';
      }).join('') + '</ul>';
    }
    h += '</div><div><h4 class="sub-h">Comments</h4>';
    if (S.st !== 'ok') { h += '<p class="muted">' + (S.st === 'err' ? 'Comments could not be loaded just now. They will show when you are back online.' : 'Loading comments...') + '</p>'; }
    else if (!S.cms.length) { h += '<p class="muted">Comments from supporters will appear here.</p>'; }
    else {
      h += '<ul class="entries" id="own-cms">' + S.cms.map(function (c) { return ownCm(c, false); }).join('') + '</ul>' +
        (S.moreCm ? '<button class="btn ghost" data-act="sup-more-cm">Show more comments</button>' : '');
    }
    if (S.hidden.length) {
      h += '<button class="link-btn" data-act="hid-toggle" aria-expanded="' + !!S.hidOpen + '">Hidden comments (' + S.hidden.length + ')<span class="chev">' + ic('chevD', 18) + '</span></button>';
      if (S.hidOpen) { h += '<ul class="entries">' + S.hidden.map(function (c) { return ownCm(c, true); }).join('') + '</ul>'; }
    }
    if (S.st === 'ok') { h += '<button class="switch" role="switch" data-act="cm-pause" aria-checked="' + !!S.paused + '"><span class="sl">Pause comments<small>On: nobody can add a comment. The ones already there stay, and cheers still work.</small></span><span class="so">' + (S.paused ? 'On' : 'Off') + '</span><span class="sw"></span></button>'; }
    return h + '</div>';
  }
  function syncCard() {
    if (cfgState !== 'ok' && cfgState !== 'bad') { return ''; }
    var s = state.settings, h = '<div class="card"><div class="card-pad"><h3 class="sub-h">Supporters and sync</h3>', end = '</div></div>';
    var m = T.msg && T.msg.r === 'settings:sync' ? mnote(T.msg.kind || 'ok', esc(T.msg.text)) : '';
    if (cfgState === 'bad') { return h + note('warn', 'The file js/config.js is there, but the Firebase values in it do not look right. Check them against the setup guide. Until then everything stays on this device.') + end; }
    var sent = lsGet(SIGNKEY);
    if (!sent || typeof sent.email !== 'string' || !(Date.now() - sent.at < 6 * 3600000)) { sent = null; }
    if (!signedIn()) {
      h += '<p class="muted small">Sign in to back up your log, use it on your other devices and run the supporter page. Nothing is shared with supporters unless you choose to share it.</p>' + m;
      if (SY.busyLink) { h += '<p role="status">' + esc(SY.busyLink) + '</p>'; }
      else if (linkCode) { h += note('', '<span id="si-near">Nearly there. Type the email address the link was sent to.</span>') + '<button class="btn" data-act="si-finish" aria-describedby="si-near">Finish signing in</button>'; }
      else if (sent) {
        h += note('ok', 'A sign-in link is on its way to ' + esc(sent.email) + '. Open the email on this device and press the link.') +
          '<p class="muted small">On an iPhone, if you open the app from your home screen, the link opens in Safari instead. If that happens, press and hold the link in the email, choose Copy Link, then paste it here.</p>' +
          '<div class="btn-row"><button class="btn ghost slim" data-act="si-paste">Paste the link</button><button class="btn quiet slim" data-act="si-again">Start again</button></div>';
      } else { h += '<button class="btn" data-act="si-open">Sign in with an email link</button>'; }
      return h + end;
    }
    if (!isOwner()) {
      return h + m + note('warn', 'Signed in as ' + esc(auth.email) + '. One more step: Firebase needs to be told this is you.') +
        '<p>Your user ID is:</p><p class="uid">' + esc(auth.uid) + '</p>' +
        '<button class="btn ghost" data-act="uid-copy">' + ic('copy', 20) + 'Copy my user ID</button>' +
        '<p class="muted small" style="overflow-wrap:anywhere">In the Firebase console, paste it into the rules in place of PASTE_YOUR_USER_ID_HERE (step 4 of the setup guide). Press Publish, wait a minute, then press Check again.</p>' +
        (SY.busyLink ? '<p role="status">' + esc(SY.busyLink) + '</p>' : '<div class="btn-row"><button class="btn" data-act="own-check">Check again</button><button class="btn quiet" data-act="si-out">Sign out</button></div>') + end;
    }
    var rs = s.raised;
    h += '<p class="tag">' + ic('tick', 16) + 'Signed in as ' + esc(auth.email) + '</p>' + m +
      '<p class="muted small" id="sync-line">' + esc(syncLine()) + '</p>' +
      '<button class="btn ghost" data-act="sync-now">Sync now</button>' +
      '<div class="rows">' +
      '<button class="row" data-act="jg-url">' + ic('heart', 20) + '<span class="rl">JustGiving page<small>The Donate button on the supporter page opens it.' + (s.jgUrl ? '' : ' This is your main page.') + '</small></span><span class="rv text">' + esc(jgPage().replace(/^https:\/\/(www\.)?/, '')) + '</span></button>' +
      '<button class="row" data-act="jg-total">' + ic('chart', 20) + '<span class="rl">Raised so far<small>' + (rs ? 'Updated ' + esc(dayMonth(rs.date)) + '. ' : '') + 'Type the total from your JustGiving page.</small></span><span class="rv' + (rs ? '' : ' empty') + '">' + (rs ? esc(money(rs.amt)) : 'Set') + '</span></button>' +
      '<button class="row" data-act="sup-intro">' + ic('pen', 20) + '<span class="rl">Words at the top of the supporter page<small>Leave it empty to use the standard words.</small></span><span class="rv empty">' + (s.intro ? 'Your words' : 'Standard') + '</span></button></div>' +
      '<div class="btn-row"><a class="btn ghost slim" href="#/supporters">See the supporter page</a><button class="btn ghost slim" data-act="sup-copy">' + ic('copy', 18) + 'Copy the link to share</button></div>' +
      '<button class="link-btn" data-act="si-out">Sign out on this device</button>';
    return h + end;
  }
  /* One line of typing, in a tool like everything else */
  function openField(o) {
    openTool({
      title: o.title, okLabel: o.okLabel,
      body: '<label for="fx">' + esc(o.label) + '</label><input id="fx" data-first type="' + (o.type || 'text') + '"' + (o.mode ? ' inputmode="' + o.mode + '"' : '') + ' autocomplete="' + (o.auto || 'off') + '" autocapitalize="none" spellcheck="false" maxlength="' + (o.max || 200) + '" value="' + esc(o.value || '') + '" aria-describedby="tool-hint">' +
        (o.help ? '<p class="muted small">' + esc(o.help) + '</p>' : ''),
      onKey: function (e) { if (e.key === 'Enter' && e.target && e.target.id === 'fx') { toolOk(); return true; } return false; },
      onOk: function () { return o.onOk($('#fx').value.trim(), $('#fx')); }
    });
  }
  /* Choosing a photo, shared by the diary and by updates. T.pick holds the choice while the tool is open. */
  function photoBox() {
    var p = T.pick, h = '<div id="ph-box" class="ph-box">';
    if (p.data) {
      h += '<img class="ph-prev" src="' + esc(p.data) + '" alt="The photo you chose">' +
        '<div><label for="ph-alt">What the photo shows</label><input id="ph-alt" type="text" maxlength="120" autocomplete="off" value="' + esc(p.alt || '') + '"><p class="muted small">Optional. It is read out to people who cannot see the photo.</p></div>' +
        '<button class="btn ghost slim" data-act="ph-remove">Remove the photo</button>';
    } else {
      h += '<label class="btn ghost filebtn">' + ic('camera', 22) + '<span>Add a photo</span><input type="file" accept="image/*" data-file="photo"></label>' +
        '<p class="muted small">Optional. The photo is made smaller, and anything stored inside it, such as where it was taken, is removed.</p>';
    }
    return h + '</div>';
  }
  function paintPhotoBox(sel) {
    var b = $('#ph-box'), f;
    if (!b || !T.pick) { return; }
    b.outerHTML = photoBox();
    f = $(sel); if (f) { f.focus(); }
  }
  function pickPhoto(input) {
    var f = input.files && input.files[0];
    if (!f || !T.pick) { return; }
    T.pick.busy = true; toolHint('Getting the photo ready...');
    shrink(f).then(function (p) {
      if (!T.pick) { return; }
      T.pick.data = p.data; T.pick.w = p.w; T.pick.h = p.h; T.pick.busy = false; T.pick.changed = true;
      toolHint('Photo added.');
      paintPhotoBox('#ph-alt');
    }, function () {
      if (!T.pick) { return; }
      T.pick.busy = false;
      toolHint('That photo could not be used. Try a different one.');
      input.value = '';
    });
  }
  function openUpdate() {
    T.pick = { data: '', w: 0, h: 0, alt: '', busy: false, changed: false };
    openTool({
      title: 'Post an update', okLabel: 'Post update',
      body: '<label for="tx">What do you want to tell your supporters?</label><textarea id="tx" class="short" data-first maxlength="600" aria-describedby="tool-hint"></textarea>' + photoBox(),
      onOk: function () {
        var tx = $('#tx'), text = tx.value.trim(), al = $('#ph-alt'), p = T.pick, now = Date.now();
        if (!text) { return badField(tx, 'Write a few words first.'); }
        if (p.busy) { toolHint('The photo is still being made ready.'); return false; }
        var u = { id: 'u' + now, date: realToday(), time: timeNow(), text: text.slice(0, 600), photo: null, alt: '' };
        if (p.data) { u.photo = 'p' + now; u.alt = al ? al.value.trim().slice(0, 120) : ''; keepPhoto(u.photo, p); }
        state.updates.push(u);
        save();
        flash('supporters', navigator.onLine === false ? 'Update saved. It will go on the supporter page when you are next online.' : 'Update posted. It will be on the supporter page in a few seconds.');
      },
      onClose: function () { T.pick = null; }
    });
  }
  function openPhoto() {
    var d = state.ui.draft;
    function show(p) {
      T.pick = { data: p ? p.data : '', w: p ? p.w : 0, h: p ? p.h : 0, alt: d.alt || '', busy: false, changed: false };
      openTool({
        title: 'Photo for this entry',
        body: photoBox(),
        onOk: function () {
          var pk = T.pick, al = $('#ph-alt');
          if (pk.busy) { toolHint('The photo is still being made ready.'); return false; }
          if (pk.data) {
            if (pk.changed || !d.photo) { if (d.photo) { photoDel(d.photo); } d.photo = 'p' + Date.now(); photoPut(d.photo, { data: pk.data, w: pk.w, h: pk.h }).catch(nothing); }
            d.alt = al ? al.value.trim().slice(0, 120) : '';
          } else { if (d.photo) { photoDel(d.photo); } d.photo = null; d.alt = ''; }
          save();
        },
        onClose: function () { T.pick = null; }
      });
    }
    if (d.photo) { photoGet(d.photo).then(show); } else { show(null); }
  }
  function clearEverywhere() {
    var old = state;
    old.diary.concat(old.updates).forEach(function (e) { dropPhoto(e.photo); });
    if (old.ui.draft.photo) { photoDel(old.ui.draft.photo); }
    state = fresh();
    HEALTH = { at: 0, got: Date.now(), days: {} }; healthSave();
    if (isOwner()) { getToken().then(healthClearCloud).catch(function () { /* any left over are cleared by the next Clear everything */ }); }
    /* Keep the record of what is on the supporter page, so the next sync knows what to take down */
    state.pub = old.pub; state.stamps = old.stamps;
    T.drafts = {}; T.testDrafts = {}; T.confirm = null;
    save();
    flash('settings:data', 'Everything is cleared, here and in your synced copy. The supporter page will empty in a few seconds.');
    refresh(); focusKey('act=clear-ask');
    syncSoon(300);
  }
  function wipeLocal() {
    state.diary.concat(state.updates).forEach(function (e) { if (e.photo) { photoDel(e.photo); } });
    if (state.ui.draft.photo) { photoDel(state.ui.draft.photo); }
    syncGen++; wipes++;
    thumbs = {}; pubAt = 0;
    HEALTH = { at: 0, got: 0, days: {} };
    try { localStorage.removeItem(HKEY); } catch (e) { /* nothing more to do */ }
    state = fresh();
    lastParts = explode(state);
    T.drafts = {}; T.testDrafts = {}; T.confirm = null;
    meta = { base: null, dirty: false, at: 0, up: [], gone: [] };
    putMeta();
    save();
    try { localStorage.removeItem(KEY + '.damaged'); } catch (e) { /* nothing more to do */ }
  }

  /* ================= Router and render ================= */
  var route = { name: 'today' };
  function parseHash() {
    var parts = location.hash.replace(/^#\/?/, '').split('/');
    if (parts[0] === 'session' && canLog(parts[1])) { return { name: 'session', iso: parts[1] }; }
    if (parts[0] === 'test' && testDef(parts[1])) { return { name: 'test', id: parts[1] }; }
    if (parts[0] === 'settings') { return { name: 'settings' }; }
    if (parts[0] === 'plan') { return { name: 'plan' }; }
    if (parts[0] === 'progress') { return { name: 'progress' }; }
    if (parts[0] === 'supporters') { return { name: 'supporters' }; }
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
    dropCharts(true);
    if (route.name === 'session') { h = viewSession(route.iso); title = specFor(logFor(route.iso).kind).title + ' · 26.2 Rounds'; }
    else if (route.name === 'plan') { h = viewPlan(); title = 'Change the plan · 26.2 Rounds'; }
    else if (route.name === 'progress') { h = viewProgress(); title = 'Progress · 26.2 Rounds'; }
    else if (route.name === 'test') { h = viewTest(route.id); title = testDef(route.id).name + ' · 26.2 Rounds'; }
    else if (route.name === 'settings') { h = viewSettings(); title = 'Settings · 26.2 Rounds'; }
    else if (route.name === 'supporters') { h = viewSupporters(); title = 'Supporters · 26.2 Rounds'; }
    else if (route.name === 'wait') { h = '<p class="muted" role="status">' + (cfgSlow ? 'Still loading. Check your connection.' : 'Loading...') + '</p>' + (cfgSlow ? RETRY : ''); }
    else { h = viewToday(); }
    m.innerHTML = '<div class="' + (animate ? 'screen ' : '') + (route.name === 'today' ? 'home' : route.name === 'supporters' ? 'sup-page' : 'page') + '">' + h + '</div>';
    document.title = title;
    if (route.name === 'today') { afterToday(); if (isOwner()) { loadPublic(); } }
    else { stagger(m); countUp(m); fillRings(m); if (route.name === 'supporters') { watchLasers(); watchPhotos(); loadPublic(); } }
    drawCharts();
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
    if (!state.ui.cele && mine()) { celebrate(true); }
    else if (state.ui.cele && realToday() === P.race && !state.ui.cele.seen.race && mine()) { celebrate(); }
    route = parseHash();
    laserT = Date.now();
    /* A new screen tries the chart library again if it failed before, and animates its charts once */
    chartFail = false; chartSeen = {};
    if (route.name === 'today' && wanted && wanted !== '#/' && wanted !== '#') {
      history.replaceState(null, '', location.pathname + location.search + '#/');
    }
    /* Once the supporter page exists, a device that has never been used for training is a supporter's */
    if (route.name !== 'supporters' && route.name !== 'settings' && !mine() && (cfgState === 'ok' || cfgState === 'wait')) {
      if (cfgState === 'wait') { route = { name: 'wait' }; }
      else { history.replaceState(null, '', location.pathname + location.search + '#/supporters'); route = { name: 'supporters' }; }
    }
    var guest = (route.name === 'supporters' || route.name === 'wait') && !mine(), brand = $('.brand');
    document.body.classList.toggle('guest', guest);
    if (brand) { brand.setAttribute('href', guest ? '#/supporters' : '#/'); brand.setAttribute('aria-label', guest ? '26.2 Rounds, supporter page' : '26.2 Rounds, back to today'); }
    seen.clear(); counted.clear();
    /* An untouched session is rebuilt each visit, so a change in Settings shows straight away */
    T.drafts = {};
    T.confirm = null; T.openEx = null; T.dayOpen = false; T.reason = ''; T.offerOpen = false; T.pastOpen = false;
    if (T.msg && T.msg.keep && route.name === 'settings') { T.msg.keep = false; }
    else if (T.msg && !T.msg.keep && !(route.name === 'today' && (T.msg.r === 'session' || T.msg.r === 'feel' || T.msg.r === 'progress'))) { T.msg = null; }
    render(true);
    window.scrollTo(0, 0);
    if (!firstLoad) { var hd = $('#main h2'); if (hd) { hd.focus({ preventScroll: true }); } }
    firstLoad = false;
    if (T.msg) { settle(); }
  }
  function go(hash) { if (location.hash === hash) { navigate(); } else { location.hash = hash; } }


  /* ================= Stage 4: weight, charts, milestones, export ================= */

  /* ----- Weight: weekly weigh-ins, plus the weight from each test. Always private. ----- */
  function weightSeries() {
    var m = {};
    P.tests.forEach(function (t) { var r = state.tests[t.id]; if (r && r.saved && r.weight != null && isIso(r.date)) { m[r.date] = { d: r.date, kg: +r.weight, src: t.name }; } });
    Object.keys(state.weights).forEach(function (k) { m[k] = { d: k, kg: state.weights[k], src: '' }; });
    return Object.keys(m).sort().map(function (k) { return m[k]; });
  }
  /* Section 6.6: a drop of 1 kg or more within two weeks of the latest weigh-in. Facts only. */
  function fuelDrop() {
    var w = weightSeries(), L = w[w.length - 1], hi = null;
    if (!L || diffDays(today(), L.d) > 14 || L.d > today()) { return null; }
    w.forEach(function (x) { if (x.d < L.d && x.d >= addDays(L.d, -14) && (!hi || x.kg > hi.kg)) { hi = x; } });
    var drop = hi ? Math.round((hi.kg - L.kg) * 10) / 10 : 0;
    return drop >= 1 ? { drop: drop, from: hi, to: L } : null;
  }
  function fuelNote() {
    var f = fuelDrop();
    return f ? note('warn', '<strong>Down ' + num(f.drop) + ' kg since ' + esc(fmtDay(f.from.d)) + '.</strong> Add a 300 to 500 kcal snack a day. Tell your dietitian if it keeps dropping.', 'drop') : '';
  }

  /* ----- Charts: Chart.js from its CDN, loaded only when a chart is on screen. Every chart has a table. ----- */
  var CHART_SRC = 'https://cdn.jsdelivr.net/npm/chart.js@4.6.3/dist/chart.umd.min.js';
  var CHART_SRI = 'sha384-15+MaZPOQzB6LgzespevqKOM2SRE6r5627BhWsFOtm0OQQS0adbw35Gsmt3mxPVE';
  var CH = {}, charts = {}, chartP = null, chartFail = false, chartSeen = {};
  T.tables = {};
  function loadChartJs() {
    if (window.Chart) { return Promise.resolve(window.Chart); }
    if (chartP) { return chartP; }
    chartP = new Promise(function (res, rej) {
      var el = document.createElement('script'), wait = setTimeout(function () { if (!window.Chart) { el.remove(); } rej(new Error('slow')); }, 12000);
      el.src = CHART_SRC; el.integrity = CHART_SRI; el.crossOrigin = 'anonymous'; el.referrerPolicy = 'no-referrer';
      el.onload = function () { clearTimeout(wait); if (window.Chart) { res(window.Chart); } else { rej(new Error('no chart')); } };
      el.onerror = function () { clearTimeout(wait); el.remove(); rej(new Error('failed')); };
      document.head.appendChild(el);
    });
    /* Try again next time a chart is opened */
    chartP.catch(function () { chartP = null; });
    return chartP;
  }
  function dropCharts(all) {
    Object.keys(charts).forEach(function (k) { var c = charts[k]; if (all || !c.canvas || !c.canvas.isConnected) { c.destroy(); delete charts[k]; } });
  }
  function chartTheme(C) {
    if (C.__rounds) { return; }
    C.__rounds = true;
    C.defaults.font.family = "Inter, system-ui, -apple-system, 'Segoe UI', sans-serif";
    C.defaults.font.size = 14;
    C.defaults.color = '#1F1A2B';
    C.defaults.borderColor = '#E2D8EE';
    C.defaults.maintainAspectRatio = false;
    C.defaults.plugins.legend.position = 'bottom';
    /* A series cannot be hidden by tapping the legend: there is no keyboard way to do it, and the label would no longer match */
    C.defaults.plugins.legend.onClick = null;
    C.defaults.plugins.legend.labels.usePointStyle = true;
    C.defaults.plugins.legend.labels.padding = 16;
  }
  function drawCharts() {
    dropCharts(false);
    if (!$$('canvas[data-chart]').length) { return; }
    loadChartJs().then(function (C) {
      chartTheme(C);
      chartFail = false;
      $$('canvas[data-chart]').forEach(function (cv) {
        var id = cv.dataset.chart, cfg;
        if (charts[id] && charts[id].canvas === cv) { return; }
        if (charts[id]) { charts[id].destroy(); delete charts[id]; }
        try { cfg = CH[id] && CH[id](); } catch (e) { cfg = null; }
        if (!cfg) { return; }
        cfg.options = cfg.options || {};
        /* Animate only the first time a chart is drawn on a screen; redraws after a change are instant */
        cfg.options.animation = reduced() || chartSeen[id] ? false : { duration: 700 };
        chartSeen[id] = 1;
        charts[id] = new C(cv, cfg);
      });
    }, function () {
      chartFail = true;
      $$('canvas[data-chart]').forEach(function (cv) { noChart(cv.dataset.chart); });
    });
  }
  /* No chart today (offline, or the CDN did not answer): the table takes its place */
  function noChart(id) {
    var w = $('#cw-' + id), b = $('[data-act="ch-table"][data-c="' + id + '"]'), box = $('#tb-' + id);
    var had = !!b && b === document.activeElement;
    if (w) { w.outerHTML = '<p class="muted small" id="cw-' + id + '" tabindex="-1">The chart could not load just now, so here are the numbers.</p>'; }
    if (b) { b.remove(); }
    if (box) { box.hidden = false; }
    if (had) { var tw = (box && box.querySelector('.tbl-wrap, [tabindex]')) || $('#cw-' + id); if (tw) { tw.focus(); } say('The chart could not load just now, so here are the numbers.'); }
  }
  var TB_NAME = { arms: 'arm sizes', tests: 'test results', long: 'long pushes', wt: 'weight', 'sp-long': 'long pushes', 'sp-arms': 'arm sizes' };
  /* The supporter page shows its numbers as a list */
  function togText(id, open) { var l = /^sp-/.test(id); return (open ? (l ? 'Hide the list' : 'Hide the table') : (l ? 'Show as a list' : 'Show as table')) + (TB_NAME[id] ? '<span class="vh">: ' + TB_NAME[id] + '</span>' : ''); }
  function chartBox(id, label, make, table) {
    CH[id] = make;
    var open = !!T.tables[id];
    if (chartFail && !window.Chart) {
      return '<div class="chart"><p class="muted small" id="cw-' + id + '">The chart could not load just now, so here are the numbers.</p><div id="tb-' + id + '" class="ch-tb">' + table + '</div></div>';
    }
    return '<div class="chart"><div class="ch-wrap" id="cw-' + id + '"><canvas data-chart="' + id + '" role="img" aria-label="' + esc(label) + '"></canvas></div>' +
      '<button class="btn ghost slim" data-act="ch-table" data-c="' + id + '" aria-expanded="' + open + '" aria-controls="tb-' + id + '">' + togText(id, open) + '</button>' +
      '<div id="tb-' + id + '" class="ch-tb"' + (open ? '' : ' hidden') + '>' + table + '</div></div>';
  }
  /* A plain table. The wrapper scrolls sideways on a narrow screen, so it can take the keyboard focus. */
  function tbl(caption, heads, rows) {
    return '<div class="tbl-wrap" tabindex="0" role="region" aria-label="' + esc(caption) + '"><table class="tbl"><caption>' + esc(caption) + '</caption><thead><tr>' +
      heads.map(function (x) { return '<th scope="col">' + esc(x) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.map(function (r) { return '<tr>' + r.map(function (c, i) { var v = c && c.html != null ? c.html : esc(c == null ? '' : String(c)); return i === 0 ? '<th scope="row">' + v + '</th>' : '<td>' + v + '</td>'; }).join('') + '</tr>'; }).join('') +
      '</tbody></table></div>';
  }
  var INK = '#1F1A2B', PCUK = '#7100FE', PURP = '#5B2A86', AMBER = '#8A5A00', MUTED = '#5A5068', GREEN = '#1E6B3F';
  function axes(yTitle, extra) {
    var y = { beginAtZero: false, grace: '8%', title: { display: true, text: yTitle, color: MUTED }, ticks: { color: INK } };
    Object.keys(extra || {}).forEach(function (k) { y[k] = extra[k]; });
    return { x: { ticks: { color: INK, maxRotation: 0, autoSkip: true, autoSkipPadding: 12 }, grid: { display: false } }, y: y };
  }
  function cm(v) { return v == null ? 'not measured' : num(v) + ' cm'; }

  /* Building the buildings: list is [{ n: test name, d: date, l: left cm, r: right cm }] */
  function armsCfg(list) {
    return function () {
      return { type: 'line', data: { labels: list.map(function (a) { return a.n; }), datasets: [
        { label: 'Left arm', data: list.map(function (a) { return a.l; }), borderColor: PCUK, backgroundColor: PCUK, pointStyle: 'circle', pointRadius: 6, borderWidth: 3, spanGaps: true },
        { label: 'Right arm', data: list.map(function (a) { return a.r; }), borderColor: AMBER, backgroundColor: AMBER, pointStyle: 'triangle', pointRadius: 7, borderWidth: 3, borderDash: [7, 5], spanGaps: true }
      ] }, options: { scales: axes('cm') } };
    };
  }
  function armsSay(list) { var a = list[list.length - 1]; return a ? 'Latest, ' + a.n + ': left ' + cm(a.l) + ', right ' + cm(a.r) + '.' : ''; }
  function myArms() {
    return P.tests.filter(function (t) { var r = state.tests[t.id]; return r && r.saved && (r.armL != null || r.armR != null); }).map(function (t) {
      var r = state.tests[t.id]; return { n: t.name, d: r.date, l: r.armL != null ? r.armL : null, r: r.armR != null ? r.armR : null };
    });
  }
  /* Long pushes: list is [{ d: Monday, plan: minutes, done: minutes or null }] */
  function longCfg(list) {
    return function () {
      return { type: 'bar', data: { labels: list.map(function (x) { return dayMonth(x.d); }), datasets: [
        { type: 'bar', label: 'Pushed', data: list.map(function (x) { return x.done; }), backgroundColor: PCUK, borderRadius: 6, maxBarThickness: 34, order: 2 },
        { type: 'line', label: 'Planned', data: list.map(function (x) { return x.plan; }), borderColor: PURP, backgroundColor: PURP, borderDash: [6, 5], borderWidth: 2.5, pointStyle: 'rectRot', pointRadius: 5, stepped: 'middle', order: 1 }
      ] }, options: { scales: axes('minutes', { beginAtZero: true }) } };
    };
  }
  function longSay(list) {
    var plan = 0, done = 0;
    list.forEach(function (x) { if (x.done != null) { plan += x.plan; done += x.done || 0; } });
    return list.length ? 'So far ' + done + ' of ' + plan + ' planned minutes pushed.' : '';
  }
  function myLong() {
    var out = [], c, now = today(), last = calWeekOf(P.race);
    for (c = 0; c <= last; c++) {
      var W = P.weeks[planWeekFor(c)], mon = weekStart(c), secs = 0, i, L;
      if (!W || !W.long) { continue; }
      for (i = 0; i < 7; i++) {
        L = state.sessions[addDays(mon, i)];
        if (L && L.kind === 'long' && L.status === 'done' && L.push && L.push.secs && addDays(mon, i) <= now) { secs += L.push.secs; }
      }
      out.push({ d: mon, plan: W.long, done: mon <= now ? Math.round(secs / 60) : null });
    }
    return out;
  }
  /* Tests: each result as a share of the Start Line result, so different units sit on one chart */
  var TEST_COLS = [MUTED, PCUK, AMBER];
  /* Start Line is an outline, Retest 1 solid, Retest 2 striped, so the bars differ in more than colour */
  function testFill(i) {
    if (i % 3 === 1) { return TEST_COLS[1]; }
    if (i % 3 === 0) { return 'rgba(90, 80, 104, 0.12)'; }
    var c = document.createElement('canvas'), x = c.getContext && c.getContext('2d');
    if (!x) { return TEST_COLS[2]; }
    c.width = c.height = 8; x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, 8, 8);
    x.strokeStyle = TEST_COLS[2]; x.lineWidth = 2.5; x.beginPath();
    x.moveTo(0, 8); x.lineTo(8, 0); x.moveTo(-2, 2); x.lineTo(2, -2); x.moveTo(6, 10); x.lineTo(10, 6); x.stroke();
    return x.createPattern(c, 'repeat');
  }
  function testsCfg(saved, items) {
    return function () {
      var base = state.tests.start;
      return { type: 'bar', data: { labels: items.map(function (f) { return f.label; }), datasets: saved.map(function (t, i) {
        var r = state.tests[t.id];
        return { label: t.name, backgroundColor: testFill(i), borderColor: TEST_COLS[i % 3], borderWidth: i === 1 ? 0 : 2, borderRadius: 4, maxBarThickness: 22, data: items.map(function (f) { return r[f.id] != null && base[f.id] ? Math.round(r[f.id] / base[f.id] * 100) : null; }) };
      }) }, options: { indexAxis: 'y', scales: { x: { beginAtZero: true, title: { display: true, text: 'Start Line = 100', color: MUTED }, ticks: { color: INK } }, y: { ticks: { color: INK, autoSkip: false, callback: function (v) { var l = this.getLabelForValue(v); return this.chart.width < 520 && l.length > 13 ? l.slice(0, 12).trim() + '\u2026' : l; } } } } } };
    };
  }
  /* Weight, with the 88 to 90 kg band shaded behind the line */
  var BAND = { id: 'band', beforeDatasetsDraw: function (c) {
    var y = c.scales.y, a = c.chartArea, x = c.ctx, top = Math.max(a.top, y.getPixelForValue(90)), bot = Math.min(a.bottom, y.getPixelForValue(88));
    if (!(bot > top)) { return; }
    x.save();
    x.fillStyle = 'rgba(30, 107, 63, 0.13)'; x.fillRect(a.left, top, a.right - a.left, bot - top);
    x.strokeStyle = GREEN; x.lineWidth = 1.5; x.setLineDash([5, 4]);
    [top, bot].forEach(function (yy) { x.beginPath(); x.moveTo(a.left, yy); x.lineTo(a.right, yy); x.stroke(); });
    x.restore();
  } };
  function weightCfg(w) {
    return function () {
      return { type: 'line', plugins: [BAND], data: { labels: w.map(function (x) { return fmtDay(x.d); }), datasets: [
        { label: 'Weight (kg)', data: w.map(function (x) { return x.kg; }), borderColor: PURP, backgroundColor: PURP, pointRadius: 5, borderWidth: 3, tension: 0.2 }
      ] }, options: { plugins: { legend: { display: false } }, scales: axes('kg', { suggestedMin: 86, suggestedMax: 92 }) } };
    };
  }

  function viewProgress() {
    var h = screenHead('Progress', 'Charts of your training. Each one has a table too.') + '<div class="cards">';
    function card(title, body, tag) { return '<div class="card"><div class="card-pad"><h3 class="sub-h">' + esc(title) + '</h3>' + (tag || '') + body + '</div></div>'; }
    /* Building the buildings */
    var arms = myArms();
    h += card('Building the buildings', arms.length ? '<p class="muted small">Upper arm size at each test.</p>' + chartBox('arms', 'Line chart of upper arm size at each test. ' + armsSay(arms), armsCfg(arms),
      tbl('Upper arm size at each test', ['Test', 'Date', 'Left', 'Right'], arms.map(function (a) { return [a.n, fmtDay(a.d), cm(a.l), cm(a.r)]; })))
      : '<p class="muted">Your upper arm sizes will show here after your first test.</p>');
    /* Tests over time */
    var saved = P.tests.filter(function (t) { return testSaved(t.id); }), items = P.testItems.filter(function (f) { return !f.scale; });
    var rows = items.concat(P.testBody.filter(function (f) { return f.id === 'rhr'; })).concat(P.testItems.filter(function (f) { return f.scale; })).map(function (f) {
      return [f.label].concat(saved.map(function (t) { var v = state.tests[t.id][f.id]; return v == null ? 'Not done' : num(v) + (f.unit ? ' ' + f.unit : ' out of 10'); }));
    });
    var tTable = saved.length ? tbl('Test results', ['Measure'].concat(saved.map(function (t) { return t.name + ', ' + fmtDay(state.tests[t.id].date); })), rows) : '';
    var canChart = saved.length >= 2 && testSaved('start');
    h += card('Tests over time', !saved.length ? '<p class="muted">Your Start Line test and retest results will show here.</p>'
      : canChart ? '<p class="muted small">Each result as a share of your Start Line result. 100 is where you started.</p>' + chartBox('tests', 'Bar chart of each test result as a share of the Start Line result, where 100 is the Start Line.', testsCfg(saved, items), tTable)
        : '<p class="muted small">The chart starts after your first retest. Your results so far:</p>' + tTable);
    /* Long pushes by week against the plan */
    var lp = myLong();
    h += card('Long pushes by week', lp.length ? chartBox('long', 'Bar chart of long push minutes by week, against the plan. ' + longSay(lp), longCfg(lp),
      tbl('Long push minutes by week', ['Week of', 'Planned', 'Pushed'], lp.map(function (x) { return [fmtDay(x.d), x.plan + ' min', x.done == null ? 'Still to come' : x.done + ' min']; })))
      : '<p class="muted">Long pushes in the plan will show here.</p>');
    /* Weight, private */
    var ws = weightSeries(), wm = T.msg && T.msg.r === 'weight' ? mnote(T.msg.kind || 'ok', esc(T.msg.text), T.msg.icon || 'tick') : '';
    var wrows = ws.slice().reverse().map(function (x) {
      var del = x.src ? { html: esc('From the ' + x.src) } : T.confirm === 'wt:' + x.d
        ? { html: '<span class="wt-q" role="group" aria-labelledby="wq-' + x.d + '"><span id="wq-' + x.d + '">Delete this weigh-in?</span> <button class="btn slim danger" data-act="wt-del" data-d="' + x.d + '">Delete</button> <button class="btn slim quiet" data-act="wt-keep" data-d="' + x.d + '">Keep it</button></span>' }
        : { html: 'Weigh-in <button class="link-btn small" data-act="wt-ask" data-d="' + x.d + '" aria-label="Delete the weigh-in for ' + esc(fmtDay(x.d)) + '">Delete</button>' };
      return [fmtDay(x.d), num(x.kg) + ' kg', del];
    });
    h += card('Weight', wm + fuelNote() + (ws.length ? '<p class="muted small">The shaded band is 88 to 90 kg.</p>' + chartBox('wt', 'Line chart of weight. Latest ' + num(ws[ws.length - 1].kg) + ' kg on ' + fmtDay(ws[ws.length - 1].d) + '. The shaded band is 88 to 90 kg.', weightCfg(ws),
      tbl('Weight', ['Date', 'Weight', 'From'], wrows)) : '<p class="muted">Your weekly weight will show here after your first weigh-in.</p>') +
      '<button class="btn" data-act="wt-log">' + ic('scale', 22) + 'Log today\'s weight</button>', '<p class="tag">' + ic('lock', 16) + 'Private. Only you can see this.</p>');
    return h + '</div>';
  }

  /* ----- Milestones: first session, each full week, retests, longest push, race day. Once each, on this device. ----- */
  function bestPush() {
    var b = 0;
    Object.keys(state.sessions).forEach(function (k) { var L = state.sessions[k]; if (L.status === 'done' && L.push && L.push.secs > b) { b = L.push.secs; } });
    return b;
  }
  function earned() {
    var got = {}, t = today(), c, last = Math.min(calWeekOf(t), P.weeks.length - 1);
    if (totalDone() > 0) { got.first = 'That is your first session done.'; }
    for (c = 0; c <= last; c++) {
      var wc = weekCounts(weekStart(c));
      if (wc.planned > 0 && wc.done >= wc.planned) { got['wk:' + c] = 'That is every session this week done.'; }
    }
    if (testSaved('retest1')) { got.retest1 = ''; }
    if (testSaved('retest2')) { got.retest2 = ''; }
    /* Race day counts only on the real day, so looking ahead with Try another day does not use it up */
    if (realToday() === P.race) { got.race = ''; }
    return got;
  }
  /* quiet: note what has been reached without celebrating (first run, or a copy from another device) */
  function celebrate(quiet) {
    var ce = state.ui.cele, got = earned(), best = bestPush(), said = [], any = false, cur = calWeekOf(today());
    if (!ce && quiet) { state.ui.cele = { seen: {}, best: best }; Object.keys(got).forEach(function (k) { state.ui.cele.seen[k] = 1; }); lsSave(); return ''; }
    /* A brand-new device celebrates its very first session */
    if (!ce) { ce = state.ui.cele = { seen: {}, best: 0 }; }
    /* A full week is celebrated only while it is the current week; one completed later (by a cancelled day) is noted quietly */
    Object.keys(got).forEach(function (k) { if (!ce.seen[k]) { ce.seen[k] = 1; if (!quiet && !(/^wk:/.test(k) && +k.slice(3) !== cur)) { any = true; if (got[k]) { said.push(got[k]); } } } });
    if (best > ce.best) { if (ce.best > 0 && !quiet) { any = true; said.push('Your longest push yet: ' + Math.round(best / 60) + ' minutes.'); } ce.best = best; }
    lsSave();
    if (any) { confetti(); }
    return said.join(' ');
  }
  /* The milestone notes are device-only (ui), so they are saved without counting as a change to the log */
  function lsSave() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* not saved, they may show again */ } }
  function confetti() {
    if (reduced() || document.hidden) { return; }
    var cv = document.createElement('canvas'), x = cv.getContext && cv.getContext('2d');
    if (!x) { return; }
    var W = window.innerWidth, H = window.innerHeight, dpr = Math.min(2, window.devicePixelRatio || 1), cols = ['#7100FE', '#5B2A86', '#B98CFF', '#FFFFFF', '#FFFFFF', '#D9C2FF'];
    var n = W < 700 ? 90 : 150, ps = [], i, t0 = 0;
    cv.width = W * dpr; cv.height = H * dpr; cv.className = 'confetti'; cv.setAttribute('aria-hidden', 'true');
    document.body.appendChild(cv); x.scale(dpr, dpr);
    for (i = 0; i < n; i++) { ps.push({ x: W / 2 + (Math.random() - 0.5) * W * 0.4, y: H * 0.38, vx: (Math.random() - 0.5) * 13, vy: -Math.random() * 13 - 4, a: Math.random() * 6.3, va: (Math.random() - 0.5) * 0.3, w: 6 + Math.random() * 7, h: 4 + Math.random() * 4, c: cols[i % cols.length] }); }
    function step(now) {
      if (!t0) { t0 = now; }
      x.clearRect(0, 0, W, H);
      ps.forEach(function (p) {
        p.vy += 0.33; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.a += p.va;
        x.save(); x.translate(p.x, p.y); x.rotate(p.a); x.fillStyle = p.c; x.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        if (p.c === '#FFFFFF') { x.strokeStyle = '#B98CFF'; x.lineWidth = 1; x.strokeRect(-p.w / 2, -p.h / 2, p.w, p.h); }
        x.restore();
      });
      if (now - t0 < 2600 && cv.isConnected) { requestAnimationFrame(step); } else { cv.remove(); }
    }
    requestAnimationFrame(step);
  }

  /* ----- Export: everything as JSON, or one table at a time as CSV ----- */
  var CSV_KINDS = [['sessions', 'Sessions'], ['sets', 'Exercise sets'], ['tests', 'Tests'], ['diary', 'Diary'], ['weight', 'Weight'], ['safety', 'Safety log'], ['updates', 'Updates']];
  function exportCard() {
    var k = T.csvKind || 'sessions', m = T.msg && T.msg.r === 'export' ? mnote(T.msg.kind || 'ok', esc(T.msg.text)) : '';
    return '<div class="card"><div class="card-pad"><h3 class="sub-h">Download your data</h3><p class="muted small">A copy for you to keep. It includes private things such as chemo dates, weight and the safety log, so keep the file somewhere safe.</p>' + m +
      '<button class="btn ghost" data-act="exp-json">' + ic('download', 20) + 'Everything, as one JSON file</button>' +
      '<p class="field-l" id="csv-l">Or one table, as a CSV file for a spreadsheet</p><div class="chips" role="group" aria-labelledby="csv-l">' + CSV_KINDS.map(function (x) {
        return '<button class="chip" data-act="exp-kind" data-k="' + x[0] + '" aria-pressed="' + (k === x[0]) + '">' + esc(x[1]) + '</button>';
      }).join('') + '</div><button class="btn ghost" data-act="exp-csv">' + ic('download', 20) + 'Download the CSV file</button></div></div>';
  }
  function expDone(ok, name) {
    if (ok === null) { return; }
    flash('export', ok ? 'Done: ' + name + '. It holds private data, so keep it safe.' : 'This browser would not make the file. Try again in Safari or Chrome.', ok ? '' : 'warn');
    refresh(); settle();
  }
  function sessTitle(kind) { var x = P.sessions[kind]; return x && x.title ? x.title : kind; }
  function mins(secs) { return secs == null ? '' : Math.round(secs / 6) / 10; }
  function csvRows(k) {
    var keys = Object.keys(state.sessions).sort(), out;
    if (k === 'sessions') {
      out = [['Date', 'Session', 'Status', 'Effort (1 to 10)', 'Breathlessness (0 to 10)', 'Long push minutes', 'Miles', 'Steve pushed some', 'Route', 'Yoga minutes', 'Stopped because', 'Note']];
      keys.forEach(function (d) {
        var L = state.sessions[d], pu = L.push || {};
        out.push([d, sessTitle(L.kind), L.status === 'progress' ? 'Started' : L.status === 'done' ? 'Done' : 'Stopped early', L.effort, L.breath, mins(pu.secs), pu.miles, L.push ? (pu.steve ? 'Yes' : 'No') : '', pu.route || '', L.yoga ? mins(L.yoga.secs) : '', L.stop ? stopWord(L.stop.why) : '', L.note]);
      });
    } else if (k === 'sets') {
      out = [['Date', 'Session', 'Exercise', 'Set', 'Reps', 'Weight (kg)', 'Seconds', 'Done', 'Exercise effort (1 to 10)']];
      keys.forEach(function (d) {
        var L = state.sessions[d];
        Object.keys(L.ex).forEach(function (id) {
          var E = L.ex[id];
          E.sets.forEach(function (t, i) { out.push([d, sessTitle(L.kind), P.exercises[id].name, i + 1, t.r, t.kg, t.s, t.done ? 'Yes' : 'No', i === 0 ? E.effort : '']); });
        });
      });
    } else if (k === 'tests') {
      out = [['Test', 'Date', 'Measure', 'Value', 'Unit']];
      P.tests.forEach(function (t) {
        var r = state.tests[t.id];
        if (!r || !r.saved) { return; }
        P.testBody.concat(P.testItems).forEach(function (f) { if (r[f.id] != null) { out.push([t.name, r.date, f.label, r[f.id], f.unit || 'out of 10']); } });
      });
    } else if (k === 'diary') {
      out = [['Date', 'Time', 'Feeling', 'Energy (1 to 5)', 'Shared with supporters', 'Text', 'Photo description']];
      state.diary.forEach(function (e) { out.push([e.date, e.time, FEEL[e.feeling - 1], e.energy, e.shared ? 'Yes' : 'No', e.text, e.photo ? (e.alt || 'Photo') : '']); });
    } else if (k === 'weight') {
      out = [['Date', 'Weight (kg)', 'From']];
      weightSeries().forEach(function (x) { out.push([x.d, x.kg, x.src ? x.src : 'Weigh-in']); });
    } else if (k === 'safety') {
      out = [['Date', 'Time', 'Session', 'Reason', 'Note']];
      state.safety.forEach(function (e) { out.push([e.date, e.time, e.what, stopWord(e.why), e.note]); });
    } else {
      out = [['Date', 'Time', 'Text', 'Photo description']];
      state.updates.forEach(function (u) { out.push([u.date, u.time, u.text, u.photo ? (u.alt || 'Photo') : '']); });
    }
    return out;
  }
  /* A text cell that starts like a formula is written so a spreadsheet shows it as text and never runs it */
  function csvCell(v) {
    if (v == null) { return ''; }
    if (typeof v === 'number') { return isFinite(v) ? String(v) : ''; }
    v = String(v);
    if (/^[=+\-@\t\r]/.test(v)) { v = "'" + v; }
    return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }
  function toCsv(rows) { return '﻿' + rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n') + '\r\n'; }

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
    'weights-all': function () { T.showWeights = !T.showWeights; paintRegion('progress'); focusKey('act=weights-all'); },
    'entries-all': function () { T.allEntries = !T.allEntries; paintRegion('feel'); focusKey('act=entries-all'); },
    'health-all': function () { T.healthAll = T.healthAll === state.ui.focus ? null : state.ui.focus; paintRegion('feel'); focusKey('act=health-all'); },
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

    /* supporters and sync */
    'si-open': function () {
      openField({ title: 'Sign in', label: 'Your email address', type: 'email', mode: 'email', auto: 'email', okLabel: 'Email me a sign-in link', help: 'A link is emailed to you. There is no password to remember.', onOk: function (v, el) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { return badField(el, 'That does not look like an email address.'); }
        SY.busyLink = 'Sending the link...';
        sendLink(v).then(function () { flash('settings:sync', 'Link sent. Check your email.'); }, function (e) { flash('settings:sync', signErr(e), 'warn'); })
          .then(function () { SY.busyLink = ''; if (!tool) { refresh(); settle(); } });
      } });
    },
    'si-paste': function () {
      var sent = lsGet(SIGNKEY);
      openTool({
        title: 'Paste the link',
        okLabel: 'Sign in',
        body: '<label for="tx">Paste the sign-in link from the email</label><textarea id="tx" class="short" data-first autocapitalize="none" spellcheck="false" maxlength="3000" aria-describedby="tool-hint"></textarea>',
        onOk: function () {
          var tx = $('#tx'), code = codeFrom(tx.value);
          if (!code) { return badField(tx, 'That does not look like the sign-in link. Copy the whole link from the email.'); }
          if (!sent || typeof sent.email !== 'string') { linkCode = code; return; }
          tryLink(sent.email, code);
        }
      });
    },
    'si-finish': function () {
      openField({ title: 'Finish signing in', label: 'The email address the link was sent to', type: 'email', mode: 'email', auto: 'email', okLabel: 'Sign in', onOk: function (v, el) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { return badField(el, 'That does not look like an email address.'); }
        tryLink(v, linkCode);
      } });
    },
    'si-again': function () { lsSet(SIGNKEY, null); linkCode = ''; T.msg = null; refresh(); focusKey('act=si-open'); },
    'si-out': function () {
      signOut();
      flash('settings:sync', 'Signed out on this device. Your log is still here.');
      refresh(); focusKey('act=si-open');
    },
    'own-check': function () {
      SY.busyLink = 'Checking with Firebase...';
      refresh();
      checkOwner().then(function (ok) {
        SY.busyLink = '';
        if (ok) { afterSignIn(true); }
        else { flash('settings:sync', 'Firebase still does not have your user ID. Check it is in the rules and that you pressed Publish, then try again.', 'warn'); if (!tool) { refresh(); settle(); } }
      }, function (e) { SY.busyLink = ''; flash('settings:sync', errText(e), 'warn'); if (!tool) { refresh(); settle(); } });
    },
    'uid-copy': function () {
      copyText(auth ? auth.uid : '').then(function (ok) { report('settings:sync', ok ? 'User ID copied.' : 'Could not copy it. Press and hold the user ID to copy it.', ok ? '' : 'warn'); });
    },
    'sync-now': function () {
      if (navigator.onLine === false) { setSync('offline'); say(syncLine()); return; }
      /* Sync now also fetches the newest comments and cheers, and the newest Apple Health readings */
      HEALTH.got = 0;
      syncNow().then(function () { say(syncLine()); if (isOwner()) { loadPublic(true); } });
    },
    'jg-url': function () {
      openField({ title: 'JustGiving page', label: 'Paste the address of your JustGiving page', type: 'url', mode: 'url', value: state.settings.jgUrl, max: 260, help: 'It starts with https://www.justgiving.com/. Leave it empty to use your main page, ' + P.jgPage.replace(/^https:\/\/(www\.)?/, '') + '.', onOk: function (v, el) {
        var u = v.split(/[?#]/)[0].replace(/^http:\/\//i, 'https://').replace(/^(www\.)?justgiving\.com/i, 'https://www.justgiving.com').replace(/\/+$/, '');
        if (v && !jgClean(u)) { return badField(el, 'That is not a JustGiving address. It should start with https://www.justgiving.com/'); }
        state.settings.jgUrl = v ? jgClean(u) : '';
        save();
        flash('settings:sync', v ? 'JustGiving page saved. The Donate button opens it.' : 'The Donate button opens your main JustGiving page again.');
      } });
    },
    'jg-total': function () {
      var rs = state.settings.raised;
      openKeypad({ title: 'Raised so far, in pounds', cue: '£', unit: '', value: rs ? Math.round(rs.amt) : null, max: 99999, onOk: function (v) {
        state.settings.raised = { amt: v, date: realToday() };
        save();
        flash('settings:sync', 'Total saved. The supporter page will show: Raised so far: ' + money(v) + ' (updated ' + dayMonth(realToday()) + ').');
      } });
    },
    'sup-intro': function () {
      openText({ title: 'Top of the supporter page', label: 'A few words about what you are doing and why. Leave it empty to use the standard words.', value: state.settings.intro, max: 400, onOk: function (v) {
        state.settings.intro = v.slice(0, 400);
        save();
        flash('settings:sync', v ? 'Your words are saved.' : 'Back to the standard words.');
      } });
    },
    'sup-copy': function () {
      var r = here();
      copyText(supLink()).then(function (ok) { report(r, ok ? 'Link copied. Paste it wherever you want to share it.' : 'Could not copy it. The link is ' + supLink(), ok ? '' : 'warn'); });
    },
    'up-new': function () { if (isOwner()) { openUpdate(); } },
    'up-copy': function (el) {
      var u = state.updates.filter(function (x) { return x.id === el.dataset.id; })[0];
      if (!u) { return; }
      copyText(u.text).then(function (ok) { report('supporters', ok ? 'Copied. Paste it into an update on your JustGiving page.' : 'Could not copy it. Press and hold the text to copy it.', ok ? '' : 'warn'); });
    },
    'up-ask': function (el) { T.confirm = 'up:' + el.dataset.id; paintRegion('supporters'); focusKey('act=up-keep|id=' + el.dataset.id); },
    'up-keep': function (el) { var id = el.dataset.id; T.confirm = null; paintRegion('supporters'); focusKey('act=up-ask|id=' + id); },
    'up-del': function (el) {
      var u = state.updates.filter(function (x) { return x.id === el.dataset.id; })[0];
      if (u) { dropPhoto(u.photo); }
      state.updates = state.updates.filter(function (x) { return x.id !== el.dataset.id; });
      T.confirm = null; flash('supporters', 'Update deleted. It is coming off the supporter page.');
      save(); paintRegion('supporters');
      focusKey('act=up-new');
    },
    'hid-toggle': function () { S.hidOpen = !S.hidOpen; paintRegion('supporters'); focusKey('act=hid-toggle'); },
    'cm-hide': function (el) {
      var id = el.dataset.id, c = S.cms.filter(function (x) { return x.id === id; })[0];
      if (!c || T.modBusy) { return; }
      T.modBusy = true;
      getToken().then(function (tok) { return fsCommit([wSet('private/state/hidden/' + id, { name: c.name, message: c.message, at: c.at || Date.now() }), wDel('comments/' + id)], tok); }).then(function () {
        S.cms = S.cms.filter(function (x) { return x.id !== id; }); S.hidden.unshift(c);
        report('supporters', 'Comment hidden. Nobody else can see it now.');
      }, function (e) { report('supporters', 'Could not hide it. ' + errText(e), 'warn'); }).then(function () { T.modBusy = false; });
    },
    'cm-show': function (el) {
      var id = el.dataset.id, c = S.hidden.filter(function (x) { return x.id === id; })[0];
      if (!c || T.modBusy) { return; }
      T.modBusy = true;
      getToken().then(function (tok) { return fsCommit([wSet('comments/' + id, { name: c.name, message: c.message, at: { ts: c.at || Date.now() } }), wDel('private/state/hidden/' + id)], tok); }).then(function () {
        S.hidden = S.hidden.filter(function (x) { return x.id !== id; });
        S.cms.push(c); S.cms.sort(function (a, b) { return b.at - a.at; });
        report('supporters', 'Comment is back on the supporter page.');
      }, function (e) { report('supporters', 'Could not show it. ' + errText(e), 'warn'); }).then(function () { T.modBusy = false; });
    },
    'cm-pause': function () {
      var on = !S.paused;
      if (T.modBusy) { return; }
      T.modBusy = true;
      getToken().then(function (tok) { return fsCommit([on ? wSet('public_progress/paused', { at: Date.now() }) : wDel('public_progress/paused')], tok); }).then(function () {
        S.paused = on;
        report('supporters', on ? 'Comments are paused. Nobody can add one until you switch this off.' : 'Comments are open again.');
        focusKey('act=cm-pause');
      }, function (e) { report('supporters', 'Could not change it. ' + errText(e), 'warn'); }).then(function () { T.modBusy = false; });
    },
    'cm-ask': function (el) { T.confirm = 'cm:' + el.dataset.id; paintRegion('supporters'); focusKey('act=cm-keep|id=' + el.dataset.id + (el.dataset.h ? '|h=1' : '')); },
    'cm-keep': function (el) { var id = el.dataset.id, hk = el.dataset.h ? '|h=1' : ''; T.confirm = null; paintRegion('supporters'); focusKey('act=cm-ask|id=' + id + hk); },
    'cm-del': function (el) {
      var id = el.dataset.id, hid = !!el.dataset.h;
      if (T.modBusy) { return; }
      T.modBusy = true;
      getToken().then(function (tok) { return fsCommit([wDel((hid ? 'private/state/hidden/' : 'comments/') + id)], tok); }).then(function () {
        S.cms = S.cms.filter(function (x) { return x.id !== id; }); S.hidden = S.hidden.filter(function (x) { return x.id !== id; });
        T.confirm = null;
        report('supporters', 'Comment deleted.');
      }, function (e) { T.confirm = null; report('supporters', 'Could not delete it. ' + errText(e), 'warn'); }).then(function () { T.modBusy = false; });
    },
    'cheer': function (el) {
      var id = el.dataset.id;
      if (sup.cheered[id] && !T.cheering) { shudder(el); say('You have already cheered this one.'); return; }
      if (!isUpId(id) || sup.cheered[id] || T.cheering || cfgState !== 'ok') { return; }
      T.cheering = id;
      sup.cheered[id] = 1; S.cheers[id] = (S.cheers[id] || 0) + 1;
      paintCheer(id);
      fsCommit([{ update: { name: fsRoot() + '/cheers/' + id, fields: {} }, updateMask: { fieldPaths: [] }, updateTransforms: [{ fieldPath: 'n', increment: { integerValue: '1' } }] }]).then(function () {
        putSup(); say('Cheer sent.');
      }, function () {
        delete sup.cheered[id]; S.cheers[id] = Math.max(0, (S.cheers[id] || 1) - 1);
        paintCheer(id, 'That cheer did not go through. Try again.');
      }).then(function () { T.cheering = ''; });
    },
    'cfg-retry': function () { location.reload(); },
    'sup-retry': function () { S.st = 'idle'; paintSup(); loadPublic(true); var h = $('#main h2'); if (h) { h.focus(); } },
    'sup-more-up': function () { loadMore('Up'); },
    'sup-more-cm': function () { loadMore('Cm'); },
    'ph-remove': function () { if (T.pick) { T.pick.data = ''; T.pick.alt = ''; T.pick.changed = true; toolHint('Photo removed.'); paintPhotoBox('.filebtn input'); } },
    'clear-dev': function () {
      signOut(); wipeLocal();
      flash('settings:data', 'This device is cleared and signed out. Your synced copy has not been touched.');
      refresh(); focusKey('act=clear-ask');
    },
    'clear-all': function () {
      /* Fetch the synced copy first, so that what another device has added since is cleared too.
         If it cannot be reached, nothing is cleared: "everywhere" could not be kept as a promise. */
      if (T.clearing) { return; }
      T.clearing = true; T.confirm = null;
      flash('settings:data', 'Checking your synced copy first...');
      refresh(); focusKey('act=clear-ask');
      (syncing && syncP ? syncP.then(nothing, nothing).then(syncNow) : syncNow()).then(function (ok) {
        T.clearing = false;
        if (ok && isOwner() && !tool) { clearEverywhere(); return; }
        flash('settings:data', 'Your synced copy could not be reached, so nothing has been cleared. Try again when you are online, or clear this device only.', 'warn');
        if (!tool) { refresh(); settle(); }
      });
    },
    'feel-photo': function () { openPhoto(); },
    'feel-share': function () { state.ui.draft.shared = !state.ui.draft.shared; save(); paintRegion('feel'); },
    'entry-share': function (el) {
      var e = state.diary.filter(function (x) { return x.id === el.dataset.id; })[0];
      if (!e || !isOwner()) { return; }
      e.shared = !e.shared;
      flash('feel', e.shared ? (navigator.onLine === false ? 'Shared. It will go on the supporter page when you are next online.' : 'Shared. It will be on the supporter page in a few seconds.') : 'Private again. It is coming off the supporter page.');
      save(); paintRegion('feel'); paintSlices();
      focusKey('act=entry-share|id=' + e.id);
    },

    /* how I feel */
    'feel': function (el) { state.ui.draft.feeling = +el.dataset.v; T.msg = null; save(); paintRegion('feel'); },
    'energy': function (el) { state.ui.draft.energy = +el.dataset.v; save(); paintRegion('feel'); },
    'feel-note': function () { openText({ title: 'Diary note', label: 'How is it going?', value: state.ui.draft.text, max: 1000, onOk: function (v) { state.ui.draft.text = v; save(); } }); },
    'feel-save': function (el) {
      var d = state.ui.draft;
      if (!d.feeling) { shudder(el); flash('feel', 'Pick a face first.', 'warn'); paintRegion('feel'); return; }
      var share = isOwner() && d.shared === true;
      state.diary.push({ id: 'd' + Date.now(), date: today(), time: timeNow(), feeling: d.feeling, energy: d.energy, text: d.text, shared: share, photo: d.photo || null, alt: d.photo ? d.alt || '' : '' });
      if (d.photo && meta.up.indexOf(d.photo) < 0) { meta.up.push(d.photo); putMeta(); }
      state.ui.draft = { feeling: null, energy: null, text: '', shared: false, photo: null, alt: '' };
      flash('feel', share ? (navigator.onLine === false ? 'Entry saved. It will be shared with supporters when you are next online.' : 'Entry saved and shared with supporters.') : 'Entry saved. Private.');
      save(); paintRegion('feel'); paintSlices();
    },
    'entry-ask': function (el) { T.confirm = 'entry:' + el.dataset.id; paintRegion('feel'); focusKey('act=entry-keep|id=' + el.dataset.id); },
    'entry-keep': function (el) { var id = el.dataset.id; T.confirm = null; paintRegion('feel'); focusKey('act=entry-ask|id=' + id); },
    'entry-del': function (el) {
      var gone = state.diary.filter(function (e) { return e.id === el.dataset.id; })[0];
      if (gone) { dropPhoto(gone.photo); }
      state.diary = state.diary.filter(function (e) { return e.id !== el.dataset.id; });
      T.confirm = null; flash('feel', gone && gone.shared ? 'Entry deleted. It is coming off the supporter page.' : 'Entry deleted.');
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
      var won = celebrate(false);
      flash('session', (was === 'done' ? 'Changes saved.' : (firstEver ? 'First session saved. Nice work.' : 'Session saved. Nice work.')) + (won ? ' ' + won : ''));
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
      var won = celebrate(false);
      flash('test', (won ? won + ' ' : '') + (first ? testDef(id).name + ' saved. ' + (id === 'start' ? 'Nice work.' : 'Starting weights recalculated.') : 'Changes saved.' + (id === 'start' ? '' : ' Starting weights recalculated.')));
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
    'wt-log': function () {
      var t = today();
      openKeypad({ title: 'Weight today', cue: 'KG', unit: 'kg', value: state.weights[t] != null ? state.weights[t] : null, dec: true, max: 250, min: 30, minWhy: 'That looks too low. The least is 30.', onOk: function (v) {
        state.weights[t] = Math.round(v * 10) / 10;
        save();
        var f = fuelDrop();
        flash(route.name === 'progress' ? 'weight' : 'progress', 'Weight saved: ' + num(state.weights[t]) + ' kg. Private, only you can see it.' + (f ? ' It is down ' + num(f.drop) + ' kg in two weeks: see the note.' : ''), '', 'lock');
      } });
    },
    'wt-ask': function (el) { T.confirm = 'wt:' + el.dataset.d; refresh(); focusKey('act=wt-keep|d=' + el.dataset.d); },
    'wt-keep': function (el) { var d = el.dataset.d; T.confirm = null; refresh(); focusKey('act=wt-ask|d=' + d); },
    'wt-del': function (el) {
      var d = el.dataset.d;
      if (!own(state.weights, d)) { return; }
      delete state.weights[d]; T.confirm = null; save();
      flash('weight', 'Weight for ' + fmtDay(d) + ' deleted.');
      refresh(); settle();
    },
    'ch-table': function (el) {
      var id = el.dataset.c, box = $('#tb-' + id), open = !T.tables[id];
      if (!box) { return; }
      T.tables[id] = open; box.hidden = !open;
      el.setAttribute('aria-expanded', String(open)); el.innerHTML = togText(id, open);
    },
    'exp-kind': function (el) {
      T.csvKind = el.dataset.k;
      $$('[data-act="exp-kind"]').forEach(function (b) { b.setAttribute('aria-pressed', String(b === el)); });
    },
    'exp-json': function () {
      var stamp = realToday(), name = '26-2-rounds-all-' + stamp + '.json', ids = [];
      state.diary.concat(state.updates).forEach(function (e) { if (e.photo && ids.indexOf(e.photo) < 0) { ids.push(e.photo); } });
      say('Getting your data ready.');
      Promise.all(ids.map(function (id) { return photoGet(id).then(function (p) { return p ? [id, p] : null; }, function () { return null; }); })).then(function (got) {
        var photos = {};
        got.forEach(function (x) { if (x) { photos[x[0]] = x[1]; } });
        var all = syncable(state);
        delete all.pub; delete all.stamps;
        all.settings.helpline = state.settings.helpline;
        var text = JSON.stringify({ app: '26.2 Rounds', version: VERSION, exported: new Date().toISOString(), note: 'Everything Mark has logged. Private: keep this file safe.', data: all, health: HEALTH.days, photos: photos }, null, 2);
        deliverFile(name, text, function (ok) { expDone(ok, name); }, 'application/json');
      });
    },
    'exp-csv': function () {
      var k = T.csvKind || 'sessions', name = '26-2-rounds-' + k + '-' + realToday() + '.csv';
      deliverFile(name, toCsv(csvRows(k)), function (ok) { expDone(ok, name); }, 'text/csv');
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
    'clear-ask': function () { T.confirm = 'clear'; refresh(); focusKey('act=clear-no'); var k = $('[data-act="clear-no"]'); if (k) { k.scrollIntoView({ block: 'nearest' }); } },
    'clear-no': function () { T.confirm = null; refresh(); focusKey('act=clear-ask'); },
    'clear-yes': function () {
      if (auth) { signOut(); }
      wipeLocal();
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
    if (el && el.dataset && el.dataset.file === 'photo') { pickPhoto(el); }
  });
  document.addEventListener('submit', function (e) {
    var f = e.target;
    if (f && f.dataset && f.dataset.form === 'comment') { e.preventDefault(); sendComment(f); }
  });
  document.addEventListener('input', function (e) {
    var el = e.target;
    if (!el || !T.cm) { return; }
    if (el.id === 'cm-name') { T.cm.name = el.value; setText($('#cm-name-n'), el.value.length + ' of 40'); }
    else if (el.id === 'cm-msg') { T.cm.message = el.value; setText($('#cm-msg-n'), el.value.length + ' of 500'); }
    if ((el.id === 'cm-name' || el.id === 'cm-msg') && el.hasAttribute('aria-invalid')) { el.removeAttribute('aria-invalid'); setText($('#' + el.id + '-e'), ''); }
  });
  window.addEventListener('online', function () {
    if (isOwner()) { setSync('idle'); syncSoon(800); }
    if (route.name === 'supporters') { loadPublic(true); }
  });
  window.addEventListener('offline', function () { if (isOwner()) { setSync('offline'); } });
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
  /* Every screen change sets its own scroll position, so the browser must not restore an old one when a tool closes */
  if ('scrollRestoration' in history) { history.scrollRestoration = 'manual'; }
  window.addEventListener('popstate', function () {
    if (tool) { closeTool(true); }
    /* Something that has to wait until a tool has fully closed, such as going to another screen */
    var f = T.afterPop;
    T.afterPop = null;
    if (f) { f(); }
  });
  window.addEventListener('hashchange', function () { if (tool) { closeTool(true); } navigate(); });
  var resizeT = null, lastW = window.innerWidth, wasWide = wide();
  function relayout(textSize) {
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
    } else if (window.innerWidth === lastW && !textSize) { return; }
    /* The diary is measured again once the new width has settled */
    lastW = window.innerWidth;
    clearTimeout(resizeT);
    resizeT = setTimeout(function () { if (route.name === 'today' && !tool) { paintDiary(); } }, 150);
  }
  window.addEventListener('resize', function () { relayout(false); });
  /* A change of text size while the app is open (browser text zoom) also lays the diary out again */
  if (window.ResizeObserver) {
    var remProbe = document.createElement('span'), lastRem = 0;
    remProbe.setAttribute('aria-hidden', 'true');
    remProbe.style.cssText = 'position:absolute;top:0;left:0;width:1rem;height:1px;visibility:hidden;pointer-events:none';
    document.body.appendChild(remProbe);
    lastRem = remProbe.offsetWidth;
    new ResizeObserver(function () { var r = remProbe.offsetWidth; if (r && r !== lastRem) { lastRem = r; relayout(true); } }).observe(remProbe);
  }
  /* If the app is left open overnight, move on to the new day when it is next looked at */
  var openedOn = realToday();
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && realToday() !== openedOn) { openedOn = realToday(); if (!tool) { refresh(); } }
    if (!document.hidden) {
      if (isOwner() && Date.now() - meta.at > 60000) { syncSoon(1500); }
      if (route.name === 'supporters' || (route.name === 'today' && isOwner())) { loadPublic(); }
    }
  });

  /* The app open twice on this device: two tabs, or the installed app and a browser tab. When the other one saves,
     this one takes its copy, so that an older copy held here is never saved over it. */
  var behind = false, behindLog = false, behindT = null;
  function catchUp() {
    clearTimeout(behindT);
    if (!behind) { return; }
    if (tool || typing() || syncing) { behindT = setTimeout(catchUp, 1500); return; }
    var a = lsGet(AUTHKEY), m = lsGet(SYNCKEY), was = mine(), log = behindLog;
    behind = false; behindLog = false;
    a = a && typeof a === 'object' && typeof a.refresh === 'string' && typeof a.uid === 'string' ? a : null;
    if (!a || !auth || a.uid !== auth.uid || (a.owner === true) !== (auth.owner === true)) { syncGen++; clearTimeout(syncTimer); auth = a; SY.st = 'idle'; SY.err = ''; log = true; if (!a) { S.hidden = []; } }
    else { auth.refresh = a.refresh; }
    if (!m || typeof m !== 'object') { m = {}; }
    meta = { base: typeof m.base === 'number' ? m.base : null, dirty: m.dirty === true, at: +m.at || 0, up: Array.isArray(m.up) ? m.up.filter(isPid) : [], gone: Array.isArray(m.gone) ? m.gone.filter(isPid) : [] };
    if (!log) { return; }
    state = load(); lastParts = explode(state);
    T.drafts = {}; T.testDrafts = {}; T.confirm = null;
    if (mine() !== was) { navigate(); } else { refresh(); }
    if (isOwner() && meta.dirty) { syncSoon(); }
  }
  window.addEventListener('storage', function (e) {
    if (e.key !== null && e.key !== KEY && e.key !== AUTHKEY && e.key !== SYNCKEY) { return; }
    /* A sync under way here is working from the older copy, so it stops and starts again */
    if (e.key === KEY || e.key === null) { behindLog = true; syncGen++; wipes++; }
    behind = true; catchUp();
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
  /* The web fonts load without holding the page up */
  var fontLink = $('#fonts');
  if (fontLink) { if (fontLink.sheet) { fontLink.media = 'all'; } else { fontLink.addEventListener('load', function () { fontLink.media = 'all'; }); } }
  navigate();
  /* config.js is Mark's own file. If it is not there, nothing below ever runs and the app stays on this device. */
  loadConfig(function () {
    var was = route.name, moved = false;
    if (cfgState === 'ok') {
      var q = location.search, code = /[?&]mode=signIn(&|$)/.test(q) ? codeFrom(q) : '';
      if (code) {
        /* Arrived from the sign-in email. Take the code out of the address bar straight away. */
        history.replaceState(null, '', location.pathname + '#/settings');
        moved = true;
        var sent = lsGet(SIGNKEY);
        if (!auth && sent && typeof sent.email === 'string') { tryLink(sent.email, code); }
        else if (!auth) { linkCode = code; }
      }
    }
    if (isOwner()) { syncSoon(600); }
    if (tool) { return; }
    /* The screen is already drawn. Only a device with nothing on it, or one that has just come from the
       sign-in email, changes screen now. Anywhere else only the parts that depend on config.js are drawn
       again, so the place on the page, the focus and anything half typed stay exactly as they were. */
    if (moved || was === 'wait' || (cfgState === 'ok' && !mine() && was !== 'supporters' && was !== 'settings')) {
      firstLoad = true;
      navigate();
      /* Arrived from the email on another device: go straight to the one thing left to do */
      if (linkCode) { var fin = $('[data-act="si-finish"]'); if (fin) { fin.focus(); } }
    } else if (was === 'supporters') { if (cfgState === 'ok') { loadPublic(); } else { paintSup(); } }
    else if (was === 'settings' && cfgState !== 'none') { refresh(); }
    else if (was === 'today' && cfgState === 'ok') {
      paintRegion('supporters'); setText($('#sl-supporters'), supSlice());
      if (isOwner()) { paintRegion('feel'); loadPublic(); }
    }
  });
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch(function () { /* offline support is a bonus */ });
  }
})();
