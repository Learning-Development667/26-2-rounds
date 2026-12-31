/* Signed in: two of Mark's devices kept in step, his coach asking, being approved, logging for him and being removed,
   and the health readings (made up) that the bridge saves. */
const L = require('../kit/lib.js');
const { chromium, EMU, ok, end, phone } = require('./h.js');
const cloud = async () => { const r = await fetch(L.docs('demo-rounds') + '/private/training', { headers: { Authorization: 'Bearer owner' } }); return r.status === 200 ? JSON.parse((await r.json()).fields.data.stringValue) : null; };
(async () => {
  await L.clear('demo-rounds');
  const b = await chromium.launch(), old = await L.storedAuth();
  /* The sign-in saved by the old app: owner true and no role */
  const a = await phone(b, { day: '2027-01-08', auth: old.json });
  await a.goto(EMU); await a.waitForTimeout(800);
  await a.click('[data-act="done"]'); await a.waitForTimeout(2500);
  ok('Y1 Mark is still signed in from the old app, and it syncs', (await cloud()).log['2027-01-08|strengthB'].st === 'done');
  const m = await phone(b, { day: '2027-01-08', w: 1440, auth: (await L.storedAuth()).json });
  await m.goto(EMU); await m.waitForTimeout(1500);
  ok('Y2 the second device shows it', /Done, 25 minutes/.test(await m.text()));
  /* both change different things while apart */
  await a.click('[data-feel="right"]'); await a.waitForTimeout(2200);
  await m.go('#/plan'); await m.click('[data-track="walk"][data-dir="1"]'); await m.waitForTimeout(2500);
  let c = await cloud(); ok('Y3 changes on both devices are kept', c.log['2027-01-08|strengthB'].feel === 'right' && c.lv.walk.n === 2, c);
  await a.context().setOffline(true); await a.go('#/plan'); await a.click('[data-track="strengthB"][data-dir="1"]'); await a.waitForTimeout(1800);
  await a.go('#/settings'); ok('Y4 offline it says so and keeps the change', /Offline/.test(await a.text()) && (await a.data()).lv.strengthB.n === 2);
  await a.context().setOffline(false); await a.click('[data-act="sync"]'); await a.waitForTimeout(1500);
  ok('Y5 and it goes up once back online', (await cloud()).lv.strengthB.n === 2);
  await a.go('#/today'); await a.click('[data-act="ask-delete"]'); await a.click('[data-act="delete"]'); await a.waitForTimeout(2200);
  await m.go('#/settings'); await m.click('[data-act="sync"]'); await m.waitForTimeout(1200); await m.go('#/today');
  ok('Y6 a removed log does not come back from the other device', await m.locator('[data-act="done"]').count() === 1);

  /* The coach, signing in with the real emailed-link screens */
  const v = await phone(b, { day: '2027-01-08' });
  await v.goto(EMU + '#/settings'); await v.fill('#em', 'viewer@example.com'); await v.click('[data-form="signin"] button'); await v.waitForSelector('text=Check your email');
  const codes = await (await fetch(L.AU + '/emulator/v1/projects/demo-rounds/oobCodes')).json();
  const code = codes.oobCodes.filter((x) => x.email === 'viewer@example.com').pop().oobCode;
  await v.goto(EMU + '?mode=signIn&oobCode=' + code); await v.waitForTimeout(1500);
  ok('Y7 a new person waits for approval and sees nothing', /Waiting for Mark to approve you/.test(await v.text()) && !(await v.data() || { log: {} }).log['2027-01-08|strengthB'], await v.text());
  await a.go('#/today'); await a.click('[data-act="done"]'); await a.waitForTimeout(2200);
  await a.go('#/settings'); await a.waitForSelector('[data-act="approve"]');
  ok('Y8 Mark sees who is asking', /viewer@example.com/.test(await a.text()));
  await a.click('[data-act="approve"]'); await a.waitForSelector('[data-act="revoke"]');
  await v.click('[data-act="recheck"]'); await v.waitForTimeout(1500); await v.go('#/today');
  ok('Y9 once approved she sees his training', /Done, 25 minutes/.test(await v.text()));
  ok('Y10 as Coach Shelley', /Coach Shelley/.test(await v.text()));
  /* She logs a session for him */
  await v.go('#/day/2027-01-05'); await v.click('[data-act="done"]'); await v.waitForTimeout(2500);
  c = await cloud(); ok('Y11 what the coach logs reaches the cloud, marked as hers', c.log['2027-01-05|walkShort'].st === 'done' && c.log['2027-01-05|walkShort'].by === 'coach', c.log['2027-01-05|walkShort']);
  await a.go('#/settings'); await a.click('[data-act="sync"]'); await a.waitForTimeout(1500); await a.go('#/day/2027-01-05');
  ok('Y12 and Mark sees who logged it', /Logged by Coach Shelley/.test(await a.text()), await a.text());
  await a.go('#/plan'); await v.go('#/plan');
  /* Both change something at the same moment: neither write may wipe out the other */
  ok('Y12c2 levels are Mark\'s to change, not hers', await v.locator('main [data-act="level"], main [data-act="ease-all"]').count() === 0);
  await v.go('#/day/2027-01-05'); await Promise.all([a.click('[data-track="strengthA"][data-dir="1"]'), v.click('[data-feel="right"]')]); await a.waitForTimeout(4500);
  c = await cloud(); ok('Y12d logging at the same moment keeps both', c.lv.strengthA.n === 2 && c.log['2027-01-05|walkShort'].feel === 'right', c);
  /* Two phones filling in the test between them */
  await v.go('#/day/2027-01-04'); await a.go('#/day/2027-01-04');
  await a.fill('[name="restHr"]', '71'); await a.click('[data-form="test"] button[type=submit]'); await a.waitForTimeout(2500);
  await v.fill('[name="pressUps"]', '9'); await v.go('#/settings'); await v.click('[data-act="sync"]'); await v.waitForTimeout(1500); await v.go('#/day/2027-01-04');
  ok('Y12e something typed but not saved is still there', await v.inputValue('[name="pressUps"]') === '9' && /Not saved yet/.test(await v.text()));
  await v.click('[data-form="test"] button[type=submit]'); await v.waitForTimeout(2500);
  c = await cloud(); ok('Y12f the test holds what each of them typed', c.log['2027-01-04|test'].test.restHr === 71 && c.log['2027-01-04|test'].test.pressUps === 9, c.log['2027-01-04|test']);
  /* Health readings, as the bridge saves them */
  for (let i = 0; i < 6; i++) {
    const d = '2027-01-0' + (3 + i), sum = { d, m: { resting_heart_rate: { u: 'count/min', n: 1, min: 70 + i, max: 70 + i, avg: 70 + i, last: 70 + i }, heart_rate: { u: 'count/min', n: 9, min: 58, max: 121, avg: 80, last: 82 }, blood_oxygen_saturation: { u: '%', n: 4, min: 94, max: 99, avg: 97, last: 97 } }, sleep: { asleep: 400 + i * 10 }, hrH: Array.from({ length: 24 }, (x, h) => (h < 9 ? 60 + h : null)) };
    await fetch(L.docs('demo-rounds') + '/private/state/health/' + d, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { at: { integerValue: String(Date.parse(d + 'T08:30:00')) }, sum: { stringValue: JSON.stringify(sum) } } }) });
  }
  for (const x of [a, v]) { await x.go('#/settings'); await x.click('[data-act="sync"]'); await x.waitForTimeout(1500); await x.go('#/today'); }
  ok('Y12g the vitals card is on Today for Mark', /Vitals/.test(await a.text()) && /75 bpm/.test(await a.text()) && /Last received today at 08:30/.test(await a.text()), await a.text());
  ok('Y12h and for his coach', /75 bpm/.test(await v.text()) && /watch on Mark's wrist/.test(await v.text()), await v.text());
  await v.go('#/progress'); ok('Y12i with the vitals charts', await v.locator('[data-chart="rhr"] svg, [data-chart="ox"] svg, [data-chart="sleep"] svg').count() === 3);
  await v.fill('#sum-m', 'Proud of him'); await v.waitForTimeout(300);
  const [pdf] = await Promise.all([v.waitForEvent('download'), v.click('[data-act="sum-save"]')]), txt = require('fs').readFileSync(await pdf.path(), 'latin1');
  ok('Y12j she can share the weekly summary, with her message under her own name', /\(From Coach Shelley \)/.test(txt) && /\(Proud of him \)/.test(txt) && !/\(From Mark \)/.test(txt) && !/bpm/.test(txt));
  await a.go('#/settings'); await a.waitForSelector('[data-act="revoke"]');
  /* Signing in inside the home-screen app: paste the link instead of opening it */
  const q = await phone(b, { day: '2027-01-08' });
  await q.goto(EMU + '#/settings'); await q.fill('#em', 'viewer@example.com'); await q.click('[data-form="signin"] button'); await q.waitForSelector('#lnk');
  await q.fill('#lnk', 'hello'); await q.click('[data-form="paste"] button[type=submit]');
  ok('Y12b a wrong paste is explained', /does not look like the sign-in link/.test(await q.text()));
  const c2 = await (await fetch(L.AU + '/emulator/v1/projects/demo-rounds/oobCodes')).json();
  await q.fill('#lnk', c2.oobCodes.filter((x) => x.email === 'viewer@example.com').pop().oobLink); await q.click('[data-form="paste"] button[type=submit]'); await q.waitForTimeout(2000); await q.go('#/today');
  ok('Y12c pasting the link signs her in', /Done, 25 minutes/.test(await q.text()), (await q.text()).slice(0, 200));
  await a.click('[data-act="revoke"]'); await a.waitForTimeout(1200);
  await v.go('#/settings');
  /* Her phone checks every half minute, so it may already have noticed */
  await v.click('[data-act="sync"]', { timeout: 1500 }).catch(() => 0);
  await v.waitForTimeout(1500); await v.go('#/today');
  ok('Y13 once removed she sees nothing, even what was on her phone', !/Done, 25 minutes|75 bpm/.test(await v.text()) && !(await v.evaluate(() => localStorage.getItem('rounds262.health') || '')).includes('2027'), (await v.text()).slice(0, 300));
  /* A weak signal: the settings file does not arrive the first time */
  const g = await phone(b, { day: '2026-12-31' }); let block = true;
  await g.route(/js\/config\.js/, (r) => (block ? r.abort() : r.continue()));
  await g.goto(EMU + '#/settings'); await g.waitForSelector('text=Not connected yet');
  ok('Y13c with no signal it says so, rather than leaving out sign-in', await g.locator('[data-act="connect"]').count() === 1 && await g.locator('#em').count() === 0);
  await g.go('#/progress'); ok('Y13d and the level charts do not name a day still to come', /Start: level 1/.test(await g.text()) && !/5 Jan/.test(await g.text()));
  await g.go('#/settings'); block = false; await g.click('[data-act="connect"]').catch(() => 0); await g.waitForSelector('#em', { timeout: 7000 });
  ok('Y13e it connects as soon as there is one', true);
  block = true; await g.reload(); await g.waitForTimeout(500);
  ok('Y13f and after that a weak signal no longer matters', await g.locator('#em').count() === 1);
  const k = await phone(b, { day: '2027-01-08' }); let drop = 1; await k.route(/js\/config\.js/, (r) => (drop-- > 0 ? r.abort() : r.continue()));
  await k.goto(EMU + '#/settings'); await k.waitForSelector('#em', { timeout: 7500 }); ok('Y13g it tries again by itself', true);
  /* New accounts switched off in Firebase */
  const n = await phone(b, { day: '2027-01-08' });
  await n.route(/sendOobCode/, (r) => r.fulfill({ status: 400, contentType: 'application/json', body: '{"error":{"code":400,"message":"ADMIN_ONLY_OPERATION"}}' }));
  await n.goto(EMU + '#/settings'); await n.fill('#em', 'new@example.com'); await n.click('[data-form="signin"] button'); await n.waitForTimeout(500);
  ok('Y13b says when new sign-ins are switched off', /New sign-ins are switched off/.test(await n.text()), await n.text());
  ok('Y14 no page errors', ![a, m, v].some((x) => x.errs.length), [a.errs, m.errs, v.errs]);
  await b.close(); end();
})().catch((e) => { console.log('CRASH', e); process.exit(1); });
