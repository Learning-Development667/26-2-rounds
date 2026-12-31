/* 26.2 Rounds: small charts drawn as SVG, no library. Every chart shows one thing in one colour, says its latest value
   in words, answers a tap or hover with the nearest reading, and has the same numbers in a table. */
(function () {
  'use strict';
  var REG = {};
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }[c]; }); }
  function f1(n) { return n.toFixed(1); }
  /* Round numbers for the scale, about three gridlines */
  function ticks(lo, hi, whole) {
    var raw = (hi - lo) / 3 || 1, mag = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), k = raw / mag;
    var st = (k <= 1 ? 1 : k <= 2 ? 2 : k <= 5 ? 5 : 10) * mag;
    if (whole && st < 1) { st = 1; }
    var a = Math.floor(lo / st + 1e-9) * st, out = [];
    for (var v = a; out.length < 12; v += st) { out.push(Math.round(v * 1000) / 1000); if (v >= hi - 1e-9) { break; } }
    if (out.length < 2) { out.push(out[0] + st); }
    return out;
  }
  /* o: id, title, type (bar or line), pts [{ x: 0 to 1, v, name, text }], w, h, zero, whole, fixed (gridlines), step, xt [{ x, t }], slot (0 to 1), cols, plain */
  function chart(o) {
    var pts = o.pts, vals = pts.map(function (p) { return p.v; });
    var lo = o.zero ? 0 : Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
    if (!o.zero && hi - lo < 4) { lo -= 2; hi += 2; }
    if (hi === lo) { hi = lo + 1; }
    var tk = o.fixed || ticks(lo, hi, o.whole), a = tk[0], z = tk[tk.length - 1];
    /* Room on the left for the longest label */
    var tick = function (t) { return t.toLocaleString('en-GB'); }, L = o.fixed ? 26 : Math.max(40, 8 + 8 * Math.max.apply(null, tk.map(function (t) { return tick(t).length; })));
    var R = 10, T = 10, B = 24, w = Math.max(140, Math.round(o.w)), h = o.h || 170, pw = w - L - R, ph = h - T - B;
    var X = function (x) { return L + x * pw; }, Y = function (v) { return T + ph - (v - a) / (z - a) * ph; };
    var s = '';
    tk.forEach(function (t) { s += '<line class="grid" x1="' + L + '" x2="' + (w - R) + '" y1="' + f1(Y(t)) + '" y2="' + f1(Y(t)) + '"/><text class="ax" x="' + (L - 6) + '" y="' + f1(Y(t) + 4) + '" text-anchor="end">' + tick(t) + '</text>'; });
    (o.xt || []).forEach(function (t) { s += '<text class="ax" x="' + f1(X(t.x)) + '" y="' + (h - 6) + '" text-anchor="' + (t.t.length < 3 ? 'middle' : t.x < .06 ? 'start' : t.x > .94 ? 'end' : 'middle') + '">' + esc(t.t) + '</text>'; });
    if (o.type === 'bar') {
      var bw = Math.min(24, Math.max(3, (o.slot || 1 / pts.length) * pw - 2));
      pts.forEach(function (p) {
        if (!(p.v > 0)) { return; }
        var x = X(p.x) - bw / 2, y = Y(p.v), b = Y(a), r = Math.min(4, bw / 2, b - y);
        s += '<path class="bar" d="M' + f1(x) + ' ' + f1(b) + 'V' + f1(y + r) + 'Q' + f1(x) + ' ' + f1(y) + ' ' + f1(x + r) + ' ' + f1(y) + 'H' + f1(x + bw - r) + 'Q' + f1(x + bw) + ' ' + f1(y) + ' ' + f1(x + bw) + ' ' + f1(y + r) + 'V' + f1(b) + 'Z"/>';
      });
    } else {
      var d = '';
      pts.forEach(function (p, i) { d += i ? (o.step ? 'H' + f1(X(p.x)) + 'V' + f1(Y(p.v)) : 'L' + f1(X(p.x)) + ' ' + f1(Y(p.v))) : 'M' + f1(X(p.x)) + ' ' + f1(Y(p.v)); });
      if (pts.length > 1) { s += '<path class="line" d="' + d + '"/>'; }
      if (pts.length <= 15 && !o.step) { pts.forEach(function (p) { s += '<circle class="pt" cx="' + f1(X(p.x)) + '" cy="' + f1(Y(p.v)) + '" r="4"/>'; }); }
    }
    var last = pts.length - 1;
    while (last > 0 && o.type === 'bar' && !pts[last].v) { last--; }
    REG[o.id] = { pts: pts, xs: pts.map(function (p) { return X(p.x); }), ys: pts.map(function (p) { return Y(p.v); }) };
    s += '<circle class="hit" cx="' + f1(X(pts[last].x)) + '" cy="' + f1(Y(pts[last].v)) + '" r="5.5"/>';
    var one = function (p) { return p.name + ': ' + p.text; };
    var rows = pts.filter(function (p) { return o.type !== 'bar' || p.v > 0; });
    return '<figure class="chart' + (o.plain ? ' mini' : '') + '" data-chart="' + esc(o.id) + '"><figcaption><h4>' + esc(o.title) + '</h4><p class="readout">' + esc(one(pts[last])) + '</p></figcaption>' +
      '<svg viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" role="img" aria-label="' + esc(o.title + '. Latest, ' + one(pts[last]) + '. ' + (o.plain ? '' : 'All the numbers are in the table below.')) + '">' + s + '</svg>' +
      (o.plain ? '' : '<details class="nums"><summary>Show the numbers<span class="vh"> for ' + esc(o.title) + '</span></summary><table><thead><tr><th scope="col">' + esc(o.cols[0]) + '</th><th scope="col">' + esc(o.cols[1]) + '</th></tr></thead><tbody>' +
        rows.slice().reverse().map(function (p) { return '<tr><th scope="row">' + esc(p.name) + '</th><td>' + esc(p.text) + '</td></tr>'; }).join('') + '</tbody></table></details>') + '</figure>';
  }
  function point(ev) {
    var svg = ev.target.closest && ev.target.closest('.chart svg');
    if (!svg) { return; }
    var fig = svg.closest('.chart'), r = REG[fig.getAttribute('data-chart')], box = svg.getBoundingClientRect();
    if (!r || !box.width) { return; }
    var x = (ev.clientX - box.left) * svg.viewBox.baseVal.width / box.width, best = 0;
    r.xs.forEach(function (v, i) { if (Math.abs(v - x) < Math.abs(r.xs[best] - x)) { best = i; } });
    var c = svg.querySelector('.hit');
    c.setAttribute('cx', r.xs[best]); c.setAttribute('cy', r.ys[best]);
    fig.querySelector('.readout').textContent = r.pts[best].name + ': ' + r.pts[best].text;
  }
  document.addEventListener('pointermove', point);
  document.addEventListener('pointerdown', point);
  window.ROUNDS_CHART = chart;
  window.ROUNDS_CHART.ticks = ticks;
})();
