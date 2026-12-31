/* 26.2 Rounds: the weekly summary, written straight to a PDF. No library.
   Only solid shapes, plain text and the supplied logo: no shadows, blurs, filters, fades or transparency of any kind.
   It is handed a ready-made list of things that are fine to share (see weekReport in app.js) and never sees the log itself. */
(function () {
  'use strict';
  /* Letter widths of the two built-in PDF fonts, characters 32 to 255 */
  var WIDTH = { r: [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,350,556,350,222,556,333,1000,556,556,333,1000,667,333,1000,350,611,350,350,222,222,333,333,350,556,1000,333,1000,500,333,944,350,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500],
    b: [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,350,556,350,278,556,500,1000,556,556,333,1000,667,333,1000,350,611,350,350,278,278,500,500,350,556,1000,333,1000,556,333,944,350,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556] };
  var EXTRA = { 0x20AC: 128, 0x201A: 130, 0x201E: 132, 0x2026: 133, 0x2030: 137, 0x2039: 139, 0x2018: 145, 0x2019: 146, 0x201C: 147, 0x201D: 148, 0x2022: 149, 0x2013: 150, 0x2014: 151, 0x2122: 153, 0x203A: 155 };
  var BG = '#F4EFFA', FILL = '#EFE7F8', PCUK = '#7100FE', PURPLE = '#5B2A86', DEEP = '#2E1A47', INK = '#1F1A2B', MUTED = '#5A5068', LINE = '#D9CCEA', WHITE = '#FFFFFF', LILAC = '#E3D5F5';
  var PW = 390, M = 20, IN = PW - 2 * M;

  /* Text as the PDF fonts can show it. Anything they cannot (such as emoji) is left out. */
  function codes(s) {
    var out = [];
    Array.from(String(s).normalize('NFC')).forEach(function (ch) {
      var c = ch.codePointAt(0);
      if (c === 9 || c === 10 || c === 13 || c === 0x202F || c === 0x2009) { c = 32; }
      if (c >= 32 && c < 127 || c >= 160 && c < 256) { out.push(c); } else if (EXTRA[c]) { out.push(EXTRA[c]); }
    });
    return out;
  }
  function drops(s) { return Array.from(String(s).normalize('NFC')).some(function (ch) { return ch !== '\uFE0F' && ch !== '\u200D' && !codes(ch).length; }); }
  function wide(s, f, size) { return codes(s).reduce(function (a, c) { return a + WIDTH[f][c - 32]; }, 0) * size / 1000; }
  function wrap(s, f, size, max) {
    var lines = [], line = '';
    String(s).split(/\s+/).filter(function (w) { return codes(w).length; }).forEach(function (w) {
      while (wide(w, f, size) > max) {   /* one very long word */
        var n = w.length; while (n > 1 && wide(w.slice(0, n), f, size) > max) { n--; }
        if (line) { lines.push(line); line = ''; }
        lines.push(w.slice(0, n)); w = w.slice(n);
      }
      var t = line ? line + ' ' + w : w;
      if (wide(t, f, size) > max) { lines.push(line); line = w; } else { line = t; }
    });
    if (line) { lines.push(line); }
    return lines;
  }
  function n2(x) { return String(Math.round(x * 100) / 100); }
  function rgb(h) { return [1, 3, 5].map(function (i) { return n2(parseInt(h.slice(i, i + 2), 16) / 255); }).join(' '); }
  function lit(s) { return '(' + codes(s).map(function (c) { return c === 40 || c === 41 || c === 92 ? '\\' + String.fromCharCode(c) : String.fromCharCode(c); }).join('') + ')'; }
  function hexText(s) { var o = 'FEFF'; for (var i = 0; i < s.length; i++) { o += ('000' + s.charCodeAt(i).toString(16)).slice(-4); } return '<' + o.toUpperCase() + '>'; }

  /* r: { title, week, dates, phase, race, stats [[big, small]], message, from, done [{ day, name, detail }], high [text],
     charts [{ title, last, bars or line [{ x, v }], xt [{ x, t }] }], link, linkText }.  logo: the bytes of the supplied JPEG. */
  function build(r, logo) {
    var ops = [], tags = [], H = 0, y = 0, linkBox = null;
    /* Drawn top down; turned the right way up at the end, once the height is known */
    function put(f) { ops.push(f); }
    function Y(v) { return n2(H - v); }
    function bar(x, top, w, h) {   /* round at the top, square at the foot */
      put(function () {
        var k = Math.min(3, h), c = k * .4477, p = function (px, py) { return n2(px) + ' ' + Y(py) + ' '; };
        return rgb(PURPLE) + ' rg ' + p(x, top + h) + 'm ' + p(x, top + k) + 'l ' + p(x, top + c) + p(x + c, top) + p(x + k, top) + 'c ' + p(x + w - k, top) + 'l ' + p(x + w - c, top) + p(x + w, top + c) + p(x + w, top + k) + 'c ' + p(x + w, top + h) + 'l f';
      });
    }
    function box(x, top, w, h, col, rad) {
      put(function () {
        var k = Math.min(rad || 0, w / 2, h / 2), c = k * .4477, a = rgb(col) + ' rg ';
        if (!k) { return a + n2(x) + ' ' + Y(top + h) + ' ' + n2(w) + ' ' + n2(h) + ' re f'; }
        var p = function (px, py) { return n2(px) + ' ' + Y(py) + ' '; };
        return a + p(x + k, top) + 'm ' + p(x + w - k, top) + 'l ' + p(x + w - c, top) + p(x + w, top + c) + p(x + w, top + k) + 'c ' + p(x + w, top + h - k) + 'l ' +
          p(x + w, top + h - c) + p(x + w - c, top + h) + p(x + w - k, top + h) + 'c ' + p(x + k, top + h) + 'l ' + p(x + c, top + h) + p(x, top + h - c) + p(x, top + h - k) + 'c ' +
          p(x, top + k) + 'l ' + p(x, top + c) + p(x + c, top) + p(x + k, top) + 'c f';
      });
    }
    function rule(x1, y1, x2, y2, col, w) { put(function () { return rgb(col) + ' RG ' + n2(w) + ' w ' + n2(x1) + ' ' + Y(y1) + ' m ' + n2(x2) + ' ' + Y(y2) + ' l S'; }); }
    function open(type, alt) { var id = tags.length; tags.push({ type: type, alt: alt }); put(function () { return '/' + type + ' <</MCID ' + id + '>> BDC'; }); }
    function shut() { put(function () { return 'EMC'; }); }
    function deco(f) { put(function () { return '/Artifact BMC'; }); f(); shut(); }
    function word(s, x, base, f, size, col, side) {
      if (side) { x -= wide(s, f, size) * (side === 'end' ? 1 : .5); }
      put(function () { return 'BT /' + (f === 'b' ? 'F2' : 'F1') + ' ' + size + ' Tf ' + rgb(col) + ' rg ' + n2(x) + ' ' + Y(base) + ' Td ' + lit(s + ' ') + ' Tj ET'; });
    }
    /* A paragraph at the current height */
    function text(s, o) {
      var size = o.size || 13, f = o.b ? 'b' : 'r', lead = size * 1.4, x = o.x || M;
      open(o.tag || 'P');
      wrap(s, f, size, o.w || IN).forEach(function (l) { y += lead; word(l, x, y - lead * .28, f, size, o.col || INK); });
      shut();
    }
    function head(s) { y += 22; text(s, { tag: 'H2', b: 1, size: 16, col: DEEP }); y += 4; }

    /* Top band: its height depends on how the words wrap, so its box goes in first and is filled in after */
    var band = 0, at = ops.length;
    ops.push(null);
    y = 18;
    text('26.2 Rounds', { b: 1, size: 13, col: LILAC });
    y += 4; text(r.title, { tag: 'H1', b: 1, size: 25, col: WHITE });
    y += 2; text(r.dates, { size: 14, col: WHITE });
    y += 8; text(r.race, { size: 12, col: LILAC });
    y += 18; band = y;
    ops[at] = function () { return '/Artifact BMC ' + rgb(BG) + ' rg 0 0 ' + PW + ' ' + n2(H) + ' re f ' + rgb(DEEP) + ' rg 0 ' + Y(band) + ' ' + PW + ' ' + n2(band) + ' re f EMC'; };

    /* Three numbers */
    y += 18;
    var gap = 10, tw = (IN - 2 * gap) / 3, top = y;
    r.stats.forEach(function (s, i) {
      var x = M + i * (tw + gap);
      deco(function () { box(x, top, tw, 74, WHITE, 12); });
      open('P');
      word(s[0], x + tw / 2, top + 35, 'b', 25, PURPLE, 'middle');
      word(s[1], x + tw / 2, top + 57, 'r', 11.5, INK, 'middle');
      shut();
    });
    y = top + 74;

    if (codes(r.message || '').filter(function (c) { return c !== 32; }).length) {
      y += 16;
      var ls = wrap(r.message, 'r', 14, IN - 36), mh = ls.length * 20 + 44, my = y;
      deco(function () { box(M, my, IN, mh, FILL, 12); box(M, my + 12, 4, mh - 24, PCUK, 2); });
      y += 10; text('From ' + r.from, { b: 1, size: 12, col: PURPLE, x: M + 18, w: IN - 36 });
      open('P'); ls.forEach(function (l) { y += 20; word(l, M + 18, y - 5, 'r', 14, INK); }); shut();
      y = my + mh;
    }

    head('What I did');
    r.done.forEach(function (d, i) {
      if (i) { deco(function () { rule(M, y + 3, PW - M, y + 3, LINE, .8); }); y += 6; }
      var dw = wide(d.detail, 'b', 12.5), start = y;
      open('P');
      word(d.day, M, y + 17, 'r', 12.5, MUTED);
      wrap(d.name, 'b', 13, IN - 44 - dw - 10).forEach(function (l) { y += 18; word(l, M + 44, y - 1, 'b', 13, INK); });
      word(d.detail, PW - M, start + 17, 'b', 12.5, PURPLE, 'end');
      shut(); y += 4;
    });

    if (r.high.length) {
      head('Highlights');
      r.high.forEach(function (h) { var b = y; deco(function () { box(M + 2, b + 7.5, 6, 6, PCUK, 3); }); text(h, { x: M + 18, w: IN - 18, size: 13 }); y += 3; });
    }

    r.charts.forEach(function (c) {
      y += 18;
      var ty = y, ch = 178, l = M + 44, rt = PW - M - 16, bt = ty + ch - 30, tp = ty + 58, tk = c.ticks, a = tk[0], z = tk[tk.length - 1];
      var X = function (v) { return l + v * (rt - l); }, V = function (v) { return bt - (v - a) / (z - a) * (bt - tp); };
      deco(function () { box(M, ty, IN, ch, WHITE, 12); });
      y += 9; text(c.title, { tag: 'H2', b: 1, size: 13.5, col: DEEP, x: M + 14 });
      y -= 1; text(c.last, { size: 12, x: M + 14, w: IN - 28 });
      open('Figure', c.title + '. ' + c.alt);
      tk.forEach(function (t) { rule(l, V(t), rt, V(t), LINE, .7); word(String(t), l - 6, V(t) + 4, 'r', 10.5, MUTED, 'end'); });
      c.xt.forEach(function (t) { word(t.t, X(t.x), bt + 16, 'r', 10.5, MUTED, t.x > .97 ? 'end' : t.x < .03 ? '' : 'middle'); });
      if (c.bars) { c.bars.forEach(function (p) { if (p.v > 0) { bar(X(p.x) - 6.5, V(p.v), 13, bt - V(p.v)); } }); }
      if (c.line) {
        put(function () { return rgb(PURPLE) + ' RG 2 w 1 J 1 j ' + c.line.map(function (p, i) { return n2(X(p.x)) + ' ' + Y(V(p.v)) + (i ? ' l' : ' m'); }).join(' ') + ' S 0 J 0 j'; });
        c.line.forEach(function (p) { box(X(p.x) - 3.5, V(p.v) - 3.5, 7, 7, PURPLE, 3.5); });
      }
      shut();
      y = ty + ch;
    });

    /* Fundraising */
    y += 20;
    var by = y;
    deco(function () { box(M, by, IN, 50, PURPLE, 12); });
    open('Link', 'Sponsor Mark on JustGiving');
    word('Sponsor me on JustGiving', PW / 2, by + 22, 'b', 15, WHITE, 'middle');
    word(r.linkText, PW / 2, by + 39, 'r', 10, WHITE, 'middle');
    shut();
    linkBox = [M, by, PW - M, by + 50];
    y = by + 50 + 14;
    var lw = 96, lh = lw * 75 / 169, ly = y;
    deco(function () { box(M, ly, IN, lh + 20, WHITE, 12); });
    open('P'); word('In aid of', M + 16, ly + 10 + lh / 2 + 5, 'r', 13, INK); if (!logo) { word('Pancreatic Cancer UK', M + 74, ly + 10 + lh / 2 + 5, 'b', 13, INK); } shut();
    if (logo) { open('Figure', 'Pancreatic Cancer UK'); put(function () { return 'q ' + n2(lw) + ' 0 0 ' + n2(lh) + ' ' + n2(M + 70) + ' ' + Y(ly + 10 + lh) + ' cm /Im1 Do Q'; }); shut(); }
    y = ly + lh + 20 + 8;
    text('26.2 Rounds is Mark Brown\'s personal fundraiser in aid of Pancreatic Cancer UK.', { size: 10.5, col: MUTED });
    H = Math.ceil(y + 18);

    /* ---- The file itself ---- */
    var body = ops.map(function (f) { return f(); }).join('\n');
    var objs = [], add = function (s) { objs.push(s); return objs.length; }, S0 = 13;   /* tags start at object 13 */
    var link = tags.map(function (t) { return t.type; }).indexOf('Link');
    add('<</Type/Catalog/Pages 2 0 R/Lang(en-GB)/MarkInfo<</Marked true>>/StructTreeRoot 9 0 R/ViewerPreferences<</DisplayDocTitle true>>>>');
    add('<</Type/Pages/Kids[3 0 R]/Count 1>>');
    add('<</Type/Page/Parent 2 0 R/MediaBox[0 0 ' + PW + ' ' + H + ']/Resources<</Font<</F1 5 0 R/F2 6 0 R>>' + (logo ? '/XObject<</Im1 7 0 R>>' : '') + '>>/Contents 4 0 R/Annots[8 0 R]/StructParents 0/Tabs/S>>');
    add('<</Length ' + body.length + '>>\nstream\n' + body + '\nendstream');
    add('<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>');
    add('<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold/Encoding/WinAnsiEncoding>>');
    var jpg = ''; if (logo) { for (var i = 0; i < logo.length; i++) { jpg += String.fromCharCode(logo[i]); } }
    add(logo ? '<</Type/XObject/Subtype/Image/Width 169/Height 75/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ' + jpg.length + '>>\nstream\n' + jpg + '\nendstream' : 'null');
    add('<</Type/Annot/Subtype/Link/Rect[' + linkBox[0] + ' ' + (H - linkBox[3]) + ' ' + linkBox[2] + ' ' + (H - linkBox[1]) + ']/Border[0 0 0]/F 4/StructParent 1/Contents(Sponsor Mark on JustGiving)/A<</S/URI/URI' + lit(r.link) + '>>>>');
    add('<</Type/StructTreeRoot/K 10 0 R/ParentTree 11 0 R/ParentTreeNextKey 2>>');
    var refs = tags.map(function (t, i) { return (S0 + i) + ' 0 R'; }).join(' ');
    add('<</Type/StructElem/S/Document/P 9 0 R/K[' + refs + ']>>');
    add('<</Nums[0[' + refs + '] 1 ' + (S0 + link) + ' 0 R]>>');
    add('<</Title' + hexText(r.file) + '/Author' + hexText('Mark Brown') + '/Creator' + hexText('26.2 Rounds') + '>>');
    tags.forEach(function (t, i) { add('<</Type/StructElem/S/' + t.type + '/P 10 0 R/Pg 3 0 R' + (t.alt ? '/Alt' + hexText(t.alt) : '') + '/K ' + (t.type === 'Link' ? '[' + i + '<</Type/OBJR/Obj 8 0 R/Pg 3 0 R>>]' : i) + '>>'); });
    var pdf = '%PDF-1.7\n%\xE2\xE3\xCF\xD3\n', off = [];
    objs.forEach(function (o, i) { off.push(pdf.length); pdf += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
    var xref = pdf.length;
    pdf += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + off.map(function (n) { return ('0000000000' + n).slice(-10) + ' 00000 n \n'; }).join('') +
      'trailer\n<</Size ' + (objs.length + 1) + '/Root 1 0 R/Info 12 0 R>>\nstartxref\n' + xref + '\n%%EOF\n';
    var out = new Uint8Array(pdf.length);
    for (var j = 0; j < pdf.length; j++) { out[j] = pdf.charCodeAt(j); }
    return out;
  }
  window.ROUNDS_REPORT = { build: build, drops: drops };
})();
