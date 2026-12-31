/* The punch bag round timer. The page's clock is run forward, so minutes pass in moments. */
const fs = require('fs');
const K = require('../kit/paths.js');
const { chromium, BARE, ok, end, phone } = require('./h.js');
(async () => {
  const b = await chromium.launch(), axe = fs.readFileSync(K.AXE, 'utf8'), shots = K.work('shots/'), viol = [], small = [];
  const look = async (p, name) => {
    await p.evaluate(axe);
    (await p.evaluate(() => axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }))).violations.forEach((v) => viol.push([name, v.id, v.nodes[0].html.slice(0, 120)]));
    small.push(...await p.evaluate(() => [...document.querySelectorAll('.run button, .run input, .run-start button, .run-start label')].filter((e) => e.getBoundingClientRect().height < 47.5).map((e) => e.outerHTML.slice(0, 80))));
    if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) { small.push(name + ' scrolls sideways'); }
    await p.screenshot({ path: shots + 'timer-' + name + '.png' });
  };
  const head = (p) => p.locator('.run h3').innerText(), t = (p) => p.locator('#run-t').innerText(), secs = (x) => +x.split(':')[0] * 60 + +x.split(':')[1];
  const tap = async (p, n) => { for (let i = 0; i < n; i++) { await p.locator('.punch').dispatchEvent('pointerdown'); } };

  /* Saturday, level 1: 3 rounds of 2 minutes */
  let p = await phone(b, { day: '2027-01-09', tick: true, w: 390, h: 844 });
  await p.goto(BARE);
  ok('T1 punch bag day has the timer and Add punches', await p.locator('[data-act="run-start"]').count() === 1 && await p.locator('button:has-text("Add punches")').count() === 1 && /Done as planned/.test(await p.text()));
  await look(p, 'start');
  await p.click('[data-act="run-start"]');
  ok('T2 ten seconds to get ready', /Get ready for round 1 of 3/.test(await head(p)) && secs(await t(p)) <= 10 && secs(await t(p)) >= 8, await t(p));
  await p.clock.runFor(10200); ok('T3 round 1 is 2 minutes', await head(p) === 'Round 1 of 3' && secs(await t(p)) <= 120 && secs(await t(p)) > 112, [await head(p), await t(p)]);
  await tap(p, 5); await p.locator('.punch').click();
  ok('T4 each tap counts once', await p.locator('#run-n').innerText() === '6', await p.locator('#run-n').innerText());
  await p.waitForTimeout(800); await p.locator('.punch').focus(); await p.clock.runFor(800); await p.keyboard.press('Enter');
  ok('T5 and so does a keyboard or switch', await p.locator('#run-n').innerText() === '7', await p.locator('#run-n').innerText());
  await p.click('[data-act="run-undo"]'); ok('T6 one can be taken off', await p.locator('#run-n').innerText() === '6');
  await look(p, 'round');
  await p.click('[data-act="run-pause"]'); const held = await t(p); await p.clock.runFor(60000);
  ok('T7 pausing holds the time', /paused/.test(await head(p)) && await t(p) === held && await p.locator('.punch').count() === 0, [held, await t(p)]);
  await look(p, 'paused');
  await p.click('[data-act="run-pause"]'); await p.clock.runFor(secs(held) * 1000 + 300);
  ok('T8 then a minute of rest, with the talk check', await head(p) === 'Rest' && /Can you talk in full sentences/.test(await p.text()) && secs(await t(p)) > 50, [await head(p), await t(p)]);
  ok('T9 the taps are in the box, and there is no way to cut the rest short', await p.inputValue('#run-c') === '6' && await p.locator('[data-act="run-next"]').count() === 0);
  await p.fill('#run-c', '82'); await look(p, 'rest');
  await p.click('[data-act="run-more"]'); ok('T10 rest can be made longer', secs(await t(p)) > 75, await t(p));
  await p.clock.runFor(200000); ok('T11 the next round waits for a tap', await head(p) === 'Rest done' && await p.locator('[data-act="run-next"]').innerText() === 'Start round 2' && secs(await t(p)) > 60, [await head(p), await t(p)]);
  await p.reload(); await p.waitForTimeout(200); ok('T12 closing and opening the app keeps its place and the count', await head(p) === 'Rest done' && await p.inputValue('#run-c') === '82');
  await p.click('[data-act="run-next"]'); await p.clock.runFor(5200); ok('T13 round 2', await head(p) === 'Round 2 of 3');
  await p.clock.fastForward(119000); await p.clock.runFor(61500); ok('T14 a locked phone does not run on without him', await head(p) === 'Rest done', await head(p));
  await p.click('[data-act="run-next"]'); await p.clock.runFor(5200); await tap(p, 90); await p.clock.runFor(121000);
  ok('T15 after the last round the form opens with everything in it', await p.locator('.run').count() === 0 && await p.inputValue('#r-0') === '82' && await p.inputValue('#r-1') === '' && await p.inputValue('#r-2') === '90' && await p.inputValue('#rd') === '3' && await p.inputValue('#mn') === '22' && /3 rounds done\. Check the punches below/.test(await p.text()));
  ok('T16 nothing is logged until Save', !Object.keys((await p.data() || { log: {} }).log).length);
  await look(p, 'form');
  await p.click('form.adjust button[type=submit]'); let d = (await p.data()).log['2027-01-09|bag'];
  ok('T17 saved', JSON.stringify(d.rounds) === '[82,null,90]' && d.min === 22 && d.st === 'done', d);
  ok('T18 no page errors', !p.errs.length, p.errs); await p.context().close();

  /* On his own with gloves on: rounds start by themselves. Then stopping early. */
  p = await phone(b, { day: '2027-01-09', tick: true, w: 820 }); await p.goto(BARE);
  await p.check('#run-auto'); await p.click('[data-act="run-start"]'); await p.clock.runFor(10200 + 120000 + 60500);
  ok('T19 with the box ticked round 2 starts by itself after the full rest', await head(p) === 'Round 2 of 3' && secs(await t(p)) > 110, [await head(p), await t(p)]);
  await look(p, 'wide');
  await p.click('[data-act="run-pause"]'); await p.click('[data-act="run-stop"]');
  ok('T20 finishing early keeps the full rounds and says so', /1 round done\. Round 2 wasn't finished, so it isn't counted/.test(await p.text()) && await p.inputValue('#rd') === '1' && await p.inputValue('#mn') === '16', [await p.inputValue('#rd'), await p.inputValue('#mn')]);
  await p.click('[data-act="adjust-close"]'); await p.click('[data-act="run-start"]'); await p.click('[data-act="run-pause"]'); await p.click('[data-act="run-stop"]');
  ok('T21 stopping before the first round ends logs nothing', /nothing to log/.test(await p.text()) && await p.locator('form.adjust').count() === 0);
  await p.context().close();

  /* The fitness test */
  p = await phone(b, { day: '2027-01-04', tick: true, w: 390, h: 844 }); await p.goto(BARE);
  await p.fill('#t-restHr', '66'); await p.fill('#t-bicepL', '34.5'); await p.fill('#t-bicepR', '35');
  await p.check('#run-auto'); await p.click('[data-act="run-start"]'); await p.clock.runFor(10200); await tap(p, 40);
  await p.clock.runFor(120000); await p.clock.runFor(60200); await tap(p, 41); await p.clock.runFor(120000); await p.clock.runFor(60200); await tap(p, 42); await p.clock.runFor(120000);
  ok('T22 the test ends with a minute sitting still, for the two heart rates', await head(p) === 'Sit still for 1 minute' && /Note your heart rate now/.test(await p.text()), await head(p));
  await look(p, 'still'); await p.clock.runFor(61000);
  ok('T23 the punches go into the test, and what was typed before is still there', await p.inputValue('#t-bag1') === '40' && await p.inputValue('#t-bag2') === '41' && await p.inputValue('#t-bag3') === '42' && await p.inputValue('#t-restHr') === '66');
  await p.click('.testform button[type=submit]'); d = (await p.data()).log['2027-01-04|test'].test;
  ok('T24 saved, biceps too', d.bag1 === 40 && d.bag3 === 42 && d.bicepL === 34.5 && d.bicepR === 35 && d.restHr === 66, d);
  await p.go('#/progress'); ok('T25 biceps show on Progress', /Left biceps \(cm\)\s+34\.5/.test(await p.text()));
  ok('T26 no page errors', !p.errs.length, p.errs); await p.context().close();
  p = await phone(b, { day: '2027-01-08' }); await p.goto(BARE);
  ok('T27 no timer on other days', await p.locator('[data-act="run-start"]').count() === 0 && await p.locator('button:has-text("I did something different")').count() === 1);
  ok('T28 no accessibility failures (axe, WCAG 2.2 AA) at any stage', !viol.length, viol);
  ok('T29 everything you tap is at least 48 px high and nothing scrolls sideways', !small.length, small);
  await b.close(); end();
})().catch((e) => { console.log('CRASH', e); process.exit(1); });
