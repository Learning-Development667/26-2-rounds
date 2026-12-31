/* The app on one device with no sign-in: every screen, logging, levels, the test, layout and accessibility. */
const fs = require('fs'), K = require('../kit/paths.js');
const { chromium, BARE, ok, end, phone, madeUpHealth } = require('./h.js');
(async () => {
  const b = await chromium.launch();
  let p = await phone(b, { day: '2026-12-31' });
  await p.goto(BARE);
  ok('S1 before day one it says when training starts', /Training starts Monday 4 January/.test(await p.text()));
  await p.click('text=See the baseline test'); await p.waitForSelector('[data-form="test"]');
  ok('S2 the test can be read early but not saved', /Baseline fitness test/.test(await p.text()) && await p.locator('[data-form="test"] button').count() === 0);

  await p.day('2027-01-04'); await p.go('#/today');
  ok('S3 day one is the baseline test', /Week 1 of 15, Foundations/.test(await p.text()) && /Baseline fitness test/.test(await p.text()));
  await p.fill('#t-bag1', '80'); await p.fill('#t-bench', '10'); await p.fill('#t-reach', '-5'); await p.check('input[value="Knees"]');
  await p.click('[data-form="test"] button[type=submit]');
  let d = await p.data();
  ok('S4 the test is saved', d.log['2027-01-04|test'].test.bag1 === 80 && d.log['2027-01-04|test'].test.reach === -5 && d.log['2027-01-04|test'].test.pressUpKind === 'Knees', d);
  await p.go('#/progress'); ok('S5 the test shows on Progress', /80/.test(await p.text()) && /Knees/.test(await p.text()));

  await p.day('2027-01-05'); await p.go('#/today');
  ok('S6 Tuesday is the morning walk', /Morning walk/.test(await p.text()) && /optional/.test(await p.text()));
  await p.click('[data-act="skip"]'); ok('S7 Not today is kind', /That's fine/.test(await p.text()));
  await p.click('[data-act="undo"]'); ok('S8 and can be undone', await p.locator('[data-act="done"]').count() === 1);
  await p.day('2027-01-06'); await p.go('#/plan'); await p.go('#/today');
  ok('S9 a rest day says only that, with nothing to log', /Rest day\s+No training today\.\s*$/.test(await p.text()) && await p.locator('main button').count() === 0, await p.text());
  await p.day('2027-01-07'); await p.go('#/plan'); await p.go('#/today');
  ok('S10 Thursday is a light day', /Light day/.test(await p.text()));

  await p.day('2027-01-08'); await p.go('#/plan'); await p.go('#/today');
  ok('S11 Friday is Strength B', /Strength B/.test(await p.text()) && /Farmer's hold/.test(await p.text()));
  await p.click('[data-act="done"]'); d = await p.data();
  ok('S12 one tap logs it', d.log['2027-01-08|strengthB'].st === 'done' && d.log['2027-01-08|strengthB'].min === 25 && d.log['2027-01-08|strengthB'].lv === 1);
  await p.click('[data-act="feel"][data-feel="hard"]');
  ok('S13 too hard at level 1 has nowhere lower to go', await p.locator('.suggest').count() === 0);
  await p.selectOption('select[data-act="breath"]', '3'); await p.fill('textarea', '<img src=x onerror=window.x=1>'); await p.waitForTimeout(900);
  d = await p.data(); ok('S14 breathlessness and note saved, and typed code is only text', d.log['2027-01-08|strengthB'].br === 3 && !(await p.evaluate(() => window.x)));
  await p.click('[data-act="adjust"]'); await p.fill('#kg-oneArmRow', '5'); await p.fill('#rd', '1'); await p.click('form.adjust button[type=submit]');
  d = await p.data(); ok('S15 what was different is saved', d.log['2027-01-08|strengthB'].ex.oneArmRow.kg === 5 && d.log['2027-01-08|strengthB'].roundsDone === 1 && d.log['2027-01-08|strengthB'].br === 3);
  await p.click('[data-act="adjust"]'); await p.fill('#mn', '0'); await p.click('form.adjust button[type=submit]');
  ok('S16 a mistake is explained next to the box and nothing changes', /between 1 and 300/.test(await p.text()) && (await p.data()).log['2027-01-08|strengthB'].min === 25);

  await p.day('2027-01-09'); await p.go('#/plan'); await p.go('#/today');
  await p.click('[data-act="adjust"]'); await p.fill('#r-0', '70'); await p.fill('#r-1', '75'); await p.click('form.adjust button[type=submit]');
  d = await p.data(); ok('S17 punch bag rounds and punches', JSON.stringify(d.log['2027-01-09|bag'].rounds) === '[70,75,null]', d.log['2027-01-09|bag']);
  await p.click('[data-feel="easy"]'); ok('S18 one too easy is not enough to suggest more', await p.locator('.suggest').count() === 0);
  await p.day('2027-01-16'); await p.go('#/plan'); await p.go('#/today'); await p.click('[data-act="done"]'); await p.click('[data-feel="easy"]');
  ok('S19 two in a row suggests Up the effort', /Ready to up the effort on Punch bag to level 2/.test(await p.text()));
  await p.click('.suggest [data-act="level"]');
  ok('S20 the logged session still shows the level it was done at', /3 rounds of 2 minutes/.test(await p.text()) && (await p.data()).lv.bag.n === 2);
  await p.go('#/plan');
  ok('S21 the punch bag cannot go up twice in a week', await p.locator('[data-track="bag"][data-dir="1"]').isDisabled() && /again from Monday/.test(await p.text()));
  await p.click('[data-track="strengthA"][data-dir="1"]'); await p.click('[data-track="strengthA"][data-dir="1"]');
  ok('S22 strength can', (await p.data()).lv.strengthA.n === 3);
  await p.click('[data-act="ease-all"]'); d = await p.data();
  ok('S23 ease off everything', d.lv.strengthA.n === 2 && d.lv.bag.n === 1);
  await p.day('2027-01-18'); await p.go('#/today'); await p.go('#/plan');
  ok('S24 the punch bag can go up again on Monday', await p.locator('[data-track="bag"][data-dir="1"]').isEnabled());
  await p.go('#/day/2027-01-15'); await p.click('[data-act="pick"][data-sid="walkLong"]'); await p.click('[data-act="done"]'); await p.go('#/day/2027-01-17');
  ok('S25 a swapped session counts for the week', /Already done this week, on Fri 15 Jan/.test(await p.text()));
  await p.go('#/day/2027-01-12'); await p.click('[data-act="done"]'); await p.go('#/plan');
  ok('S25b the optional walk is an extra, not one of the four', /2 of 4 done, plus 1 extra/.test(await p.evaluate(() => document.querySelectorAll('.week')[1].innerText)), await p.evaluate(() => document.querySelectorAll('.week')[1].innerText));
  await p.go('#/day/2027-01-15'); await p.click('[data-act="ask-delete"]'); await p.click('[data-act="delete"]'); await p.go('#/day/2027-01-17');
  ok('S26 a removed log is gone', !/Already done/.test(await p.text()));
  await p.go('#/day/2027-02-01'); ok('S27 week 5 Monday is a retest', /Fitness retest/.test(await p.text()));
  await p.go('#/day/2027-04-18'); ok('S28 race day', /Race day: Manchester Marathon/.test(await p.text()));
  await p.go('#/settings'); const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-act="export"]')]);
  ok('S29 a copy of the data downloads', JSON.parse(fs.readFileSync(await dl.path(), 'utf8')).data.log['2027-01-09|bag'].rounds[0] === 70);
  await p.reload(); ok('S30 everything is still there after a restart', !!(await p.data()).log['2027-01-09|bag']);
  ok('S31 no page errors', !p.errs.length, p.errs);
  const store = await p.evaluate(() => localStorage.getItem('rounds262.v2'));

  /* Charts */
  await p.go('#/progress');
  ok('S32 charts for weeks, punches, strength and each level', await p.locator('[data-chart="weeks"] .bar').count() >= 2 && await p.locator('[data-chart="bag"] svg').count() === 1 && await p.locator('[data-chart="strength"] svg').count() === 1 && await p.locator('.mini svg').count() === 4);
  ok('S33 every chart has its numbers in a table', await p.locator('.chart:not(.mini)').count() === await p.locator('.chart:not(.mini) .nums table').count());
  await p.locator('[data-chart="weeks"] svg').scrollIntoViewIfNeeded(); const box = await p.locator('[data-chart="weeks"] svg').boundingBox(); await p.mouse.move(box.x + 50, box.y + 60);
  ok('S34 pointing at a chart reads out that week', /^Week 1: \d+ minutes$/.test(await p.locator('[data-chart="weeks"] .readout').innerText()), await p.locator('[data-chart="weeks"] .readout').innerText());
  ok('S35 no health readings are made up when there are none', /Your readings show here once/.test(await p.text()));

  /* Layout and accessibility at phone, Duo and Mac sizes */
  const axe = fs.readFileSync(K.AXE, 'utf8');
  const shots = K.work('shots/');
  let viol = [], small = [], wide = [];
  const early = await phone(b, { day: '2026-12-31' }); await early.goto(BARE); ok('S35b before week 1 the date has no stray dot', await early.locator('.daytitle .sub').innerText() === 'Thursday 31 December', await early.locator('.daytitle .sub').innerText()); await early.context().close();
  const cut = [];
  for (const [w, h] of [[320, 700], [420, 900], [740, 900], [1440, 900]]) {
    p = await phone(b, { w, h, day: '2027-01-16' });
    await p.goto(BARE); await p.evaluate(([s, h]) => { localStorage.setItem('rounds262.v2', s); localStorage.setItem('rounds262.health', h); }, [store, JSON.stringify(madeUpHealth('2027-01-16'))]); await p.reload();
    for (const [name, hash] of [['today', '#/today'], ['strength', '#/day/2027-01-15'], ['test', '#/day/2027-01-04'], ['walk', '#/day/2027-01-10'], ['plan', '#/plan'], ['progress', '#/progress'], ['settings', '#/settings']]) {
      await p.go(hash);
      if (name === 'strength') { await p.click('[data-act="adjust"]'); }
      await p.evaluate(axe);
      const r = await p.evaluate(() => axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }));
      r.violations.forEach((v) => viol.push([w, name, v.id, v.nodes[0].html.slice(0, 120)]));
      const m = await p.evaluate(() => ({ over: document.documentElement.scrollWidth > innerWidth, small: [...document.querySelectorAll('button, a.btn, .tabs a, .days a, summary, input:not([type=radio]), select, header a')].filter((e) => { const q = e.getBoundingClientRect(); return q.width && (q.height < 47.5 || q.width < 44); }).map((e) => e.outerHTML.slice(0, 80)) }));
      if (w === 420 && name === 'today') { ok('S36 vitals and the watch workout show on the day', /Vitals/.test(await p.text()) && /Boxing/.test(await p.text()) && /highest 121 bpm/.test(await p.text())); ok('S36c breathing is a minute, not bpm, and energy is in kcal', /15 a minute average \(12 to 17\)/.test(await p.evaluate(() => document.querySelector('.vitals').textContent)) && /239 kcal/.test(await p.evaluate(() => document.querySelector('.vitals').textContent)), await p.evaluate(() => document.querySelector('.vitals').textContent)); ok('S36a the readings list gives the sleep times', /Sleep\s*6 h 30 m, 23:10 to 06:40/.test(await p.evaluate(() => document.querySelector('.vitals').textContent)), await p.evaluate(() => document.querySelector('.vitals').textContent)); }
      if (w === 420 && name === 'progress') { ok('S36b six vitals charts', await p.locator('[data-chart="rhr"], [data-chart="ox"], [data-chart="resp"], [data-chart="sleep"], [data-chart="hrv"], [data-chart="steps"]').count() === 6 && /4,120 steps so far/.test(await p.locator('[data-chart="steps"]').first().evaluate((e) => e.closest('section').textContent)), await p.locator('[data-chart="steps"]').first().evaluate((e) => e.closest('section').textContent)); }
      if (name === 'progress') { cut.push(...await p.evaluate(() => { document.querySelectorAll('.chart').forEach((c) => c.scrollIntoView()); return [...document.querySelectorAll('.chart svg text')].filter((t) => { const a = t.getBBox(), v = t.ownerSVGElement.viewBox.baseVal; return a.x < 0 || a.x + a.width > v.width; }).map((t) => t.textContent); })); }
      if (m.over) { wide.push([w, name]); }
      small.push(...m.small.map((s) => [w, name, s]));
      await p.screenshot({ path: shots + w + '-' + name + '.png', fullPage: name !== 'plan' });
    }
    await p.context().close();
  }
  ok('S36d no chart label is cut off', !cut.length, cut);
  ok('S37 no accessibility failures (axe, WCAG 2.2 AA) on 7 screens at 4 sizes', !viol.length, viol);
  ok('S38 nothing scrolls sideways', !wide.length, wide);
  ok('S39 everything you tap is at least 48 px high', !small.length, small.slice(0, 6));
  await b.close(); end();
})().catch((e) => { console.log('CRASH', e); process.exit(1); });
