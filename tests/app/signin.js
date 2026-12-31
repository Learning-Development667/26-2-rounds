/* Signing in to the app on the home screen. An iPhone keeps it apart from the browser, and the emailed link always opens
   the browser, so the link is copied from one to the other. Each phone() here is a separate store, as they are on the phone. */
const fs = require('fs');
const L = require('../kit/lib.js'), K = require('../kit/paths.js');
const { chromium, EMU, ok, end, phone } = require('./h.js');
const WHO = 'homescreen@example.com';
const link = async () => (await (await fetch(L.AU + '/emulator/v1/projects/demo-rounds/oobCodes')).json()).oobCodes.filter((x) => x.email === WHO).pop();
const AUTH = () => JSON.parse(localStorage.getItem('rounds262.auth') || 'null');
(async () => {
  const b = await chromium.launch(), axe = fs.readFileSync(K.AXE, 'utf8'), viol = [], small = [];
  const look = async (p, name) => {
    await p.evaluate(axe);
    (await p.evaluate(() => axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }))).violations.forEach((v) => viol.push([name, v.id, v.nodes[0].html.slice(0, 120)]));
    small.push(...await p.evaluate(() => [...document.querySelectorAll('main button, main input:not([type=checkbox]):not([type=radio])')].filter((e) => e.offsetParent && e.getBoundingClientRect().height < 47.5).map((e) => e.outerHTML.slice(0, 80))));
    if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) { small.push(name + ' scrolls sideways'); }
    await p.screenshot({ path: K.work('shots/') + 'signin-' + name + '.png' });
  };
  const home = async () => { const p = await phone(b, { day: '2027-01-08', w: 390, h: 844 }); await p.context().addInitScript(() => { Object.defineProperty(navigator, 'standalone', { value: true }); }); await p.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://localhost:8263' }); return p; };
  const app = await home(), web = await phone(b, { day: '2027-01-08', w: 390, h: 844 });
  await web.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://localhost:8263' });

  await app.goto(EMU); await app.waitForSelector('text=Signed out in this app');
  ok('S1 Today says when the app is not signed in', true);
  await app.click('main a[href="#/settings"]'); await app.fill('#em', WHO); await app.click('[data-form="signin"] button'); await app.waitForSelector('[data-act="paste-in"]');
  await look(app, 'app');
  ok('S2 it gives the three steps', /Copy sign-in link/.test(await app.text()) && /Paste and sign in/.test(await app.text()));
  /* Off to the email. The phone may drop the app meanwhile. */
  await app.goto('about:blank'); await app.goto(EMU); await app.waitForTimeout(500);
  ok('S3 coming back to the app it is still waiting for the link', await app.locator('[data-act="paste-in"]').count() === 1, await app.text());

  /* The real link, through Firebase's own page and back to the app's address */
  const l = await link(); await web.goto(l.oobLink); await web.waitForSelector('#hand', { timeout: 8000 });
  ok('S4 the browser offers to copy the link and does not use it up', !(await web.evaluate(AUTH)) && await web.locator('[data-act="hand-copy"]').count() === 1, web.url());
  ok('S5 and the code is not left in the address', !/oobCode/.test(web.url()), web.url());
  await look(web, 'browser');
  await web.click('[data-act="hand-copy"]'); await web.waitForSelector('text=Copied.'); const copied = await web.evaluate(() => navigator.clipboard.readText());
  ok('S6 one tap copies it', copied.includes('oobCode=' + l.oobCode), copied.length);
  await app.bringToFront(); await app.evaluate((t) => navigator.clipboard.writeText(t), copied);
  await app.click('[data-act="paste-in"]'); await app.waitForFunction(() => !!localStorage.getItem('rounds262.auth'), null, { timeout: 8000 }); await app.waitForTimeout(1200);
  ok('S7 one tap pastes it and signs in', (await app.evaluate(AUTH)).email === WHO && await app.locator('[data-act="signout"]').count() === 1, await app.text());

  /* Closing and opening */
  await app.goto('about:blank'); await app.goto(EMU + '#/settings'); await app.waitForTimeout(1200);
  ok('S8 still signed in after closing', await app.locator('[data-act="signout"]').count() === 1);
  await app.evaluate(() => localStorage.removeItem('rounds262.auth')); await app.reload(); await app.waitForTimeout(1500);
  ok('S9 and even if the phone loses the first copy', await app.locator('[data-act="signout"]').count() === 1 && !!(await app.evaluate(AUTH)), await app.text());
  const refuse = (code, status, message) => app.route(/\/v1\/token/, (r) => r.fulfill({ status: code, contentType: 'application/json', body: JSON.stringify({ error: { code, status, message } }) }));
  await refuse(400, 'FAILED_PRECONDITION', 'Something passing'); await app.reload(); await app.waitForTimeout(1200);
  ok('S10 a passing fault does not sign anyone out', !!(await app.evaluate(AUTH)));
  await app.unroute(/\/v1\/token/); await refuse(400, 'INVALID_ARGUMENT', 'INVALID_REFRESH_TOKEN'); await app.reload(); await app.waitForTimeout(1500);
  ok('S11 a real refusal does', !(await app.evaluate(AUTH)));
  await app.unroute(/\/v1\/token/); await app.reload(); await app.waitForTimeout(1200);
  ok('S12 and it stays signed out', !(await app.evaluate(AUTH)) && await app.locator('#em').count() === 1);

  /* The clipboard refused: pasting by hand */
  const two = await home(); await two.goto(EMU + '#/settings'); await two.fill('#em', WHO); await two.click('[data-form="signin"] button'); await two.waitForSelector('[data-act="paste-in"]');
  await two.evaluate(() => { navigator.clipboard.readText = () => Promise.reject(new Error('no')); }); await two.click('[data-act="paste-in"]'); await two.waitForTimeout(200);
  ok('S13 if the phone refuses, it says how to paste by hand', /Press and hold in the box below/.test(await two.text()));
  await two.fill('#lnk', (await link()).oobLink); await two.click('[data-form="paste"] button[type=submit]'); await two.waitForTimeout(2000);
  ok('S14 which works too, with the link straight from the email', !!(await two.evaluate(AUTH)), await two.text());

  /* A browser that did not ask for the link can still use it */
  const ask = await phone(b, { day: '2027-01-08' }); await ask.goto(EMU + '#/settings'); await ask.fill('#em', WHO); await ask.click('[data-form="signin"] button'); await ask.waitForSelector('text=Check your email');
  await web.goto((await link()).oobLink); await web.waitForSelector('#hand'); await web.click('[data-act="hand-here"]'); await web.fill('#em2', WHO); await web.click('[data-form="finish"] button'); await web.waitForTimeout(2000);
  ok('S15 or the browser itself can be signed in', !!(await web.evaluate(AUTH)), await web.text());
  /* Asked for and opened in the same browser: straight in */
  await ask.click('[data-act="sign-again"]'); await ask.fill('#em', WHO); await ask.click('[data-form="signin"] button'); await ask.waitForSelector('text=Check your email');
  await ask.goto((await link()).oobLink); await ask.waitForFunction(() => !!localStorage.getItem('rounds262.auth'), null, { timeout: 8000 }).catch(() => 0);
  ok('S16 in a browser the link still signs straight in', !!(await ask.evaluate(AUTH)), await ask.text());
  ok('S17 no accessibility failures (axe, WCAG 2.2 AA)', !viol.length, viol);
  ok('S18 everything you tap is at least 48 px high and nothing scrolls sideways', !small.length, small);
  ok('S19 no page errors', ![app, web, two, ask].some((p) => p.errs.length), [app, web, two, ask].map((p) => p.errs));
  await b.close(); end();
})().catch((e) => { console.log('CRASH', e); process.exit(1); });
