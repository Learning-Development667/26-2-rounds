/* The weekly summary PDF: what goes in it, what can never go in it, and that the file is sound and safe to print. */
const fs = require('fs'), crypto = require('crypto');
const K = require('../kit/paths.js');
const { chromium, BARE, ok, end, phone, madeUpHealth } = require('./h.js');
const log = {}, put = (e) => { e.t = Date.parse(e.iso); log[e.iso + '|' + e.sid] = e; };
put({ iso: '2027-01-04', sid: 'test', st: 'done', min: 41, test: { restHr: 173, bicepL: 34.7, bicepR: 35.9, bag1: 70, bag2: 72, bag3: 68, bagHr: 187, breath: 9, recHr: 166, pressUps: 6, pressUpKind: 'Knees', nextDay: 2 }, note: 'secretone' });
put({ iso: '2027-01-08', sid: 'strengthB', st: 'done', min: 26, lv: 1, by: 'coach', feel: 'hard', br: 8, note: 'secrettwo', roundsDone: 2, ex: { oneArmRow: { v: 8, kg: 5 }, deadBug: { v: 6 } } });
put({ iso: '2027-01-09', sid: 'bag', st: 'skipped', note: 'secretthree' });
put({ iso: '2027-01-11', sid: 'strengthA', st: 'done', min: 27, lv: 1, br: 7, note: 'secretfour' });
put({ iso: '2027-01-15', sid: 'strengthB', st: 'done', min: 25, lv: 1, ex: { oneArmRow: { v: 9, kg: 5 } } });
put({ iso: '2027-01-16', sid: 'bag', st: 'done', min: 22, lv: 1, rounds: [80, 90, null] });
put({ iso: '2027-01-17', sid: 'walkLong', st: 'done', min: 44, lv: 1 });
const hist = { a: { track: 'walk', from: 1, to: 2, iso: '2027-01-16', t: 1 }, b: { track: 'strengthA', from: 1, to: 2, iso: '2027-01-12', t: 2 }, c: { track: 'strengthA', from: 2, to: 1, iso: '2027-01-13', t: 3 } };
const store = JSON.stringify({ v: 2, log, lv: { walk: { n: 2, t: 1 } }, hist });
/* All the words in the file, including the descriptions for screen readers */
const words = (pdf) => [...pdf.matchAll(/\((.*?)\) Tj/g)].map((m) => m[1].replace(/\\(.)/g, '$1').trim()).join('\n') + '\n' +
  [...pdf.matchAll(/<FEFF([0-9A-F]*)>/g)].map((m) => m[1].replace(/..../g, (h) => String.fromCharCode(parseInt(h, 16)))).join('\n');
(async () => {
  const b = await chromium.launch(), p = await phone(b, { day: '2027-01-17' });
  await p.goto(BARE + '#/progress'); ok('W1 nothing to share before the first session', /Ready once you've logged your first session/.test(await p.text()) && await p.locator('[data-form="summary"]').count() === 0);
  await p.evaluate(([s, h]) => { localStorage.setItem('rounds262.v2', s); localStorage.setItem('rounds262.health', h); }, [store, JSON.stringify(madeUpHealth('2027-01-17'))]);
  await p.goto(BARE + '#/today'); await p.reload(); ok('W2 Sunday points to the summary', await p.locator('a[href="#/progress"]:has-text("Share this week")').count() === 1);
  await p.go('#/progress'); await p.waitForTimeout(300);
  const make = async () => { const [d] = await Promise.all([p.waitForEvent('download'), p.click('[data-act="sum-save"]')]); return { name: d.suggestedFilename(), pdf: fs.readFileSync(await d.path()).toString('latin1') }; };
  await p.fill('#sum-m', 'Good week \u{1F49C} it’s going (well) \\ caf\u00e9');
  ok('W3 says emoji will be left out', /Emoji can't go in the PDF/.test(await p.text()));
  const two = await make(), t2 = words(two.pdf);
  ok('W4 week 2 holds what was done', two.name === '26-2-rounds-week-2.pdf' && /week 2 of 15/.test(t2) && /11 to 17 January 2027/.test(t2) && /3 rounds, 22 min/.test(t2) && /\n118\nminutes/.test(t2) && /\n91\ndays to race day/.test(t2), t2);
  ok('W5 and the bests, with a level only if it ended higher', /Every planned session done/.test(t2) && /Fastest punch bag round yet: 45/.test(t2) && /Longest walk: 44/.test(t2) && /Walks: up to level 2/.test(t2) && !/Strength A: up/.test(t2) && /185 minutes trained since I started/.test(t2), t2);
  ok('W6 the message is in, without the emoji', /Good week it\x92s going \(well\) \\ caf\xe9/.test(t2), t2);
  await p.selectOption('#sum-w', '1');
  ok('W7 each week has its own message', await p.inputValue('#sum-m') === '');
  const one = await make(), t1 = words(one.pdf);
  ok('W8 week 1 stops at week 1', /week 1 of 15/.test(t1) && /\n67\nminutes/.test(t1) && !/Week 2/.test(t1) && !/Longest walk/.test(t1), t1);
  const all = t1 + '\n' + t2;
  ok('W9 nothing private: vitals, breathlessness, notes, how it felt or who logged it', !/secret|34\.7|35\.9|biceps|173|187|166|bpm|heart|oxygen|breath|sleep|hard|easy|coach|shelley|light day/i.test(all), all.match(/secret|173|187|166|bpm|heart|oxygen|breath|sleep|hard|easy|coach|shelley|light day/ig));
  ok('W10 nor a missed session, a rest day or how many were planned', !/rest day|skipped|missed|not today|Punch bag\n/i.test(t1) && !/\d of 4/.test(all), t1);
  for (const [n, f] of [['1', one.pdf], ['2', two.pdf]]) {
    ok('W11 file ' + n + ' has no shadows, fades or see-through parts', !/SMask|ExtGState|\/ca |\/CA |Shading|\/Pattern|\/Group|\/Mask/.test(f));
    const xr = +/startxref\n(\d+)/.exec(f)[1], offs = [...f.slice(xr).matchAll(/(\d{10}) 00000 n/g)].map((m) => +m[1]), len = /\/Length (\d+)>>\nstream\n([\s\S]*?)\nendstream/.exec(f);
    ok('W12 file ' + n + ' is sound', f.slice(xr, xr + 4) === 'xref' && offs.length > 12 && offs.every((o, i) => f.slice(o, o + 12).startsWith((i + 1) + ' 0 obj')) && +len[1] === len[2].length && !/\/(K|P|Pg|Length|Width|Height|Count|F|MCID|StructParents?|Size)\d/.test(f.replace(/<<\/F1 5 0 R\/F2 6 0 R>>/, '').replace(/\/F[12] [\d.]+ Tf/g, '')) && (f.match(/\/Type\/Page\//g) || []).length === 1 && (len[2].match(/BDC|BMC/g) || []).length === (len[2].match(/EMC/g) || []).length);
    const jpg = Buffer.from(/DCTDecode\/Length \d+>>\nstream\n([\s\S]*?)\nendstream/.exec(f)[1], 'latin1'), src = fs.readFileSync(K.ROOT + '/images/pcuk-logo.jpg'), h = (x) => crypto.createHash('sha256').update(x).digest('hex');
    const cm = /q ([\d.]+) 0 0 ([\d.]+) [\d.]+ [\d.]+ cm \/Im1/.exec(f);
    ok('W13 file ' + n + ' has the logo exactly as supplied, in proportion, with In aid of', h(jpg) === h(src) && Math.abs(cm[1] / cm[2] - 169 / 75) < .01 && /In aid of/.test(words(f)));
    ok('W14 file ' + n + ' links to JustGiving', f.includes('/URI(https://www.justgiving.com/page/manchestermarathon2027-markbrown)') && /\/Lang\(en-GB\)/.test(f));
  }
  /* The share sheet */
  await p.evaluate(() => { navigator.canShare = () => true; navigator.share = (o) => { window.sent = { name: o.files[0].name, type: o.files[0].type, size: o.files[0].size, keys: Object.keys(o) }; return Promise.reject(Object.assign(new Error('x'), { name: 'AbortError' })); }; });
  let extra = 0; p.on('download', () => { extra++; });
  await p.click('[data-form="summary"] button[type=submit]'); await p.waitForTimeout(400);
  const sent = await p.evaluate(() => window.sent);
  ok('W15 Share opens the share sheet with the PDF, and closing it does nothing else', sent && sent.name === '26-2-rounds-week-1.pdf' && sent.type === 'application/pdf' && sent.size > 15000 && extra === 0, [sent, extra]);
  await p.evaluate(() => { navigator.share = () => Promise.reject(Object.assign(new Error('x'), { name: 'NotAllowedError' })); });
  const [d] = await Promise.all([p.waitForEvent('download'), p.click('[data-form="summary"] button[type=submit]')]);
  ok('W16 if the phone will not share, it saves a copy instead', d.suggestedFilename() === '26-2-rounds-week-1.pdf' && /attach it as a document/.test(await p.text()));
  /* On a Monday the week just finished is offered first; the longest message still fits on the page */
  await p.day('2027-01-18'); await p.reload(); await p.go('#/progress'); ok('W17 on Monday it offers last week', await p.inputValue('#sum-w') === '2');
  await p.fill('#sum-m', 'W'.repeat(280)); const big = await make(), box = /MediaBox\[0 0 390 (\d+)\]/.exec(big.pdf);
  const low = Math.min(...[...big.pdf.matchAll(/ rg ([\d.-]+) ([\d.-]+) Td/g)].map((m) => +m[2])), right = Math.max(...[...big.pdf.matchAll(/ rg ([\d.-]+) ([\d.-]+) Td/g)].map((m) => +m[1]));
  ok('W18 a very long message still fits', box && low > 0 && right < 390 && [...big.pdf.matchAll(/\((W+) \) Tj/g)].map((m) => m[1]).join('').length === 280);
  /* The strength picker on the same screen */
  await p.selectOption('#ex-pick', 'deadBug'); ok('W19 the strength picker changes the chart', await p.inputValue('#ex-pick') === 'deadBug' && /12 reps/.test(await p.locator('[data-chart="strength"] .readout').innerText()), await p.locator('[data-chart="strength"] .readout').innerText());
  ok('W20 no page errors', !p.errs.length, p.errs);
  await b.close(); end();
})().catch((e) => { console.log('CRASH', e); process.exit(1); });
