/* Signed in: two of Mark's devices kept in step, and a viewer asking, being approved, looking and being removed. */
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

  /* The viewer, signing in with the real emailed-link screens */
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
  ok('Y10 with nothing she can change', await v.locator('main button').count() === 0);
  await v.go('#/plan'); ok('Y11 nor on the plan', await v.locator('main button').count() === 0);
  await v.go('#/day/2027-01-04'); ok('Y12 nor on the test', await v.locator('[data-form="test"] button').count() === 0);
  /* Signing in inside the home-screen app: paste the link instead of opening it */
  const q = await phone(b, { day: '2027-01-08' });
  await q.goto(EMU + '#/settings'); await q.fill('#em', 'viewer@example.com'); await q.click('[data-form="signin"] button'); await q.waitForSelector('#lnk');
  await q.fill('#lnk', 'hello'); await q.click('[data-form="paste"] button[type=submit]');
  ok('Y12b a wrong paste is explained', /does not look like the sign-in link/.test(await q.text()));
  const c2 = await (await fetch(L.AU + '/emulator/v1/projects/demo-rounds/oobCodes')).json();
  await q.fill('#lnk', c2.oobCodes.filter((x) => x.email === 'viewer@example.com').pop().oobLink); await q.click('[data-form="paste"] button[type=submit]'); await q.waitForTimeout(2000); await q.go('#/today');
  ok('Y12c pasting the link signs her in', /Done, 25 minutes/.test(await q.text()), (await q.text()).slice(0, 200));
  await a.click('[data-act="revoke"]'); await a.waitForTimeout(1200);
  await v.go('#/settings'); await v.click('[data-act="sync"]'); await v.waitForTimeout(1500); await v.go('#/today');
  ok('Y13 once removed she sees nothing, even what was on her phone', !/Done, 25 minutes/.test(await v.text()), (await v.text()).slice(0, 300));
  ok('Y14 no page errors', ![a, m, v].some((x) => x.errs.length), [a.errs, m.errs, v.errs]);
  await b.close(); end();
})().catch((e) => { console.log('CRASH', e); process.exit(1); });
