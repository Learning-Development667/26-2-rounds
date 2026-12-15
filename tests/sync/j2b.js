const K = require('../kit/paths.js');
/* Job 2: layout, accessibility and security policy checks on the new screens, with data in them */
const { chromium } = require('playwright');
const fs = require('fs');
const axeSrc = fs.readFileSync(K.AXE, 'utf8');
const PID = 'demo-rounds', SITE = 'http://localhost:8263/index.html', AU = 'http://127.0.0.1:9099';
const OUT = K.work('shots/');
fs.mkdirSync(OUT, { recursive: true });
let fails = 0, n = 0, viol = 0;
const errs = [];
const ok = (name, cond, extra) => { n++; if (!cond) { fails++; console.log('FAIL', name, extra === undefined ? '' : JSON.stringify(extra).slice(0, 400)); } else { console.log('ok  ', name); } };
const today = (() => { const d = new Date(); const p = (x) => (x < 10 ? '0' + x : '' + x); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); })();
const day = (k) => new Date(Date.parse(today + 'T00:00:00Z') + k * 86400000).toISOString().slice(0, 10);
const SEED = { v: 3, settings: { dumbbells: [4, 6, 8, 10], hasChair: true, sound: false, helpline: '' },
  sessions: { [today]: { kind: 'band', status: 'done', ex: {}, warm: [], timers: {} }, [day(-1)]: { kind: 'band', status: 'done', ex: {}, warm: [], timers: {} }, [day(-3)]: { kind: 'band', status: 'done', ex: {}, warm: [], timers: {} } },
  tests: { start: { date: day(-5), saved: true, style: 'full', weight: 87.6, armL: 33.5, armR: 34, breath: {}, notes: '' } },
  diary: [{ id: 'd1700000000001', date: day(-1), time: '08:00', feeling: 3, energy: 3, text: 'A private one that is quite long so that the entry has to wrap across more than one line on a narrow phone.', shared: false }],
  ui: { region: 'supporters', view: 'diary', histN: 14 } };
async function lastCode(email) { const r = await (await fetch(AU + '/emulator/v1/projects/' + PID + '/oobCodes')).json(); return r.oobCodes.filter((c) => c.email === email).pop(); }
(async () => {
  const b = await chromium.launch();
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/' + PID + '/databases/(default)/documents', { method: 'DELETE' });
  const mk = async (w, h, seed, opt) => {
    const c = await b.newContext(Object.assign({ viewport: { width: w, height: h }, serviceWorkers: 'block', reducedMotion: 'reduce' }, opt || {}));
    if (seed) { await c.addInitScript((s) => { if (!localStorage.getItem('rounds262')) { localStorage.setItem('rounds262', JSON.stringify(s)); } }, seed); }
    await c.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI)); });
    const p = await c.newPage(); p.setDefaultTimeout(8000);
    p.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
    p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) { errs.push('CONSOLE ' + m.text()); } });
    return p;
  };
  const synced = (p) => p.waitForFunction(() => { const m = JSON.parse(localStorage.getItem('rounds262.sync') || '{}'); return m.dirty === false && m.base != null; }, null, { timeout: 20000 });
  const axe = async (p, name) => {
    await p.evaluate(axeSrc);
    const r = await p.evaluate(() => axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }));
    viol += r.violations.length;
    console.log('   axe ' + name + ': ' + r.violations.length + ' violations, ' + r.passes.length + ' passes');
    r.violations.forEach((v) => console.log('     ' + v.id + ': ' + v.nodes.length + ' e.g. ' + v.nodes[0].target.join(' ') + ' | ' + (v.nodes[0].failureSummary || '').replace(/\s+/g, ' ').slice(0, 200)));
  };
  const layout = (p) => p.evaluate(() => {
    const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
    const small = [];
    document.querySelectorAll('#app button, #app a.btn, #app input:not([type=hidden]), #app textarea, #tool button, #tool input, #tool textarea, #tool label.filebtn').forEach((e) => {
      if (!vis(e) || e.closest('.hp')) { return; }
      const r = e.getBoundingClientRect();
      if (r.width < 47.5 || r.height < 47.5) { small.push((e.id || e.dataset.act || e.className || e.tagName) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height)); }
    });
    const out = [];
    document.querySelectorAll('#main *, #tool *').forEach((e) => { if (!vis(e) || e.closest('.hp')) { return; } const r = e.getBoundingClientRect(); if (r.right > innerWidth + 1 || r.left < -1) { out.push((e.id || e.className || e.tagName) + ' ' + Math.round(r.left) + '..' + Math.round(r.right)); } });
    return { over: document.documentElement.scrollWidth > innerWidth, small, out: out.slice(0, 5), csp: window.__csp };
  });
  const check = async (p, name, shot) => {
    const L = await layout(p);
    ok(name + ': no sideways scroll, nothing off the edge', !L.over && !L.out.length, L);
    ok(name + ': targets 48 px', L.small.length === 0, L.small);
    ok(name + ': no security policy violations', L.csp.length === 0, L.csp);
    if (shot) { await p.screenshot({ path: OUT + shot + '.png', fullPage: true }); }
  };

  /* ---- Mark sets things up on the MacBook ---- */
  const mac = await mk(1280, 900, SEED, { permissions: ['clipboard-read', 'clipboard-write'] });
  await mac.goto(SITE + '#/settings');
  await mac.waitForSelector('[data-act="si-open"]');
  await check(mac, '1280 Settings signed out', 'set-out-1280'); await axe(mac, 'Settings signed out');
  await mac.click('[data-act="si-open"]');
  await mac.waitForSelector('#fx');
  await check(mac, '1280 sign-in tool'); await axe(mac, 'sign-in tool');
  await mac.fill('#fx', 'not an email'); await mac.keyboard.press('Enter');
  ok('sign-in: a bad address is refused in the tool', await mac.evaluate(() => !!document.querySelector('#tool #fx[aria-invalid="true"]')));
  await mac.fill('#fx', 'owner@example.com'); await mac.keyboard.press('Enter');
  await mac.waitForSelector('[data-act="si-paste"]');
  await check(mac, '1280 Settings link sent', 'set-sent-1280'); await axe(mac, 'Settings link sent');
  const c = await lastCode('owner@example.com');
  /* rules need this owner */
  const who = await (await fetch(AU + '/identitytoolkit.googleapis.com/v1/accounts:signInWithEmailLink?key=k', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'owner@example.com', oobCode: c.oobCode }) })).json();
  fs.writeFileSync(K.RULES_OUT, fs.readFileSync(K.REPO_RULES, 'utf8').split('PASTE_YOUR_USER_ID_HERE').join(who.localId));
  await new Promise((r) => setTimeout(r, 2500));
  await mac.click('[data-act="si-again"]').catch(() => {});
  await mac.goto(SITE + '#/settings'); await mac.waitForSelector('[data-act="si-open"]');
  await mac.click('[data-act="si-open"]'); await mac.fill('#fx', 'owner@example.com'); await mac.keyboard.press('Enter');
  await mac.waitForSelector('[data-act="si-paste"]');
  const c2 = await lastCode('owner@example.com');
  await mac.goto('http://localhost:8263/?apiKey=x&oobCode=' + c2.oobCode + '&mode=signIn&lang=en');
  await mac.waitForFunction(() => !!localStorage.getItem('rounds262.auth'));
  await synced(mac);
  await mac.waitForTimeout(500);
  await check(mac, '1280 Settings signed in', 'set-in-1280'); await axe(mac, 'Settings signed in');
  /* JustGiving, intro */
  await mac.click('[data-act="jg-url"]'); await mac.fill('#fx', 'https://www.justgiving.com/page/mark-brown-262'); await mac.keyboard.press('Enter');
  await mac.click('[data-act="jg-total"]'); for (const k of '2480') { await mac.keyboard.press(k); } await mac.keyboard.press('Enter');
  await mac.click('[data-act="sup-intro"]'); await mac.waitForSelector('#tx');
  await check(mac, '1280 intro tool'); await axe(mac, 'intro tool');
  await mac.fill('#tx', 'I am doing the Manchester Marathon in my chair on 18 April 2027, with my friend Steve pushing alongside. Every round in the gym is for Pancreatic Cancer UK.');
  await mac.click('[data-act="tool-ok"]');
  /* shared diary entry with a photo, and two updates */
  await mac.goto(SITE + '#/'); await mac.waitForSelector('[data-act="feel-share"]');
  await mac.screenshot({ path: OUT + 'pic.png', clip: { x: 0, y: 0, width: 1000, height: 700 } });
  await mac.click('[data-act="feel"][data-v="4"]');
  await mac.click('[data-act="feel-note"]'); await mac.fill('#tx', 'Six rounds on the bag, then the long push along the canal. Arms are cooked but my head is clear.'); await mac.click('[data-act="tool-ok"]');
  await mac.click('[data-act="feel-photo"]');
  await mac.waitForSelector('#tool input[type="file"]', { state: 'attached' });
  await check(mac, '1280 photo tool (empty)'); await axe(mac, 'photo tool empty');
  await mac.setInputFiles('#tool input[type="file"]', OUT + 'pic.png');
  await mac.waitForSelector('#ph-alt');
  await check(mac, '1280 photo tool (photo chosen)', 'tool-photo-1280'); await axe(mac, 'photo tool chosen');
  await mac.fill('#ph-alt', 'Mark in his chair on the canal path'); await mac.click('[data-act="tool-ok"]');
  await mac.click('[data-act="feel-share"]'); await mac.click('[data-act="feel-save"]');
  await mac.click('[data-act="up-new"]'); await mac.waitForSelector('#tx');
  await check(mac, '1280 update tool', 'tool-update-1280'); await axe(mac, 'update tool');
  await mac.fill('#tx', 'Week 3 done. Start Line test is in the book and the first retest is four weeks away. Thank you for every message, they get read between rounds.');
  await mac.click('[data-act="tool-ok"]');
  await synced(mac); await mac.waitForTimeout(400);

  /* ---- supporters comment and cheer ---- */
  const sup = await mk(375, 812);
  await sup.goto(SITE + '#/supporters'); await sup.waitForSelector('#cm-go');
  await sup.waitForSelector('[data-act="cheer"]');
  await sup.click('[data-act="cheer"]');
  for (const [nm, msg] of [['Ann', 'Go on Mark. We are all behind you.'], ['Steve', 'See you on the start line mate. Bring the gloves.'], ['A very long name indeed, forty characters', 'W'.repeat(60) + ' ' + 'long words and a long message to see how it wraps on the smallest phone. '.repeat(4)]]) {
    await sup.fill('#cm-name', nm); await sup.fill('#cm-msg', msg.slice(0, 500)); await sup.click('#cm-go');
    await sup.waitForFunction(() => /Thank you/.test(document.querySelector('#cm-stat').textContent)); await sup.waitForTimeout(150);
  }
  ok('name is cut to 40 characters by the field', (await sup.evaluate(() => document.querySelector('#cm-name').maxLength)) === 40 && (await sup.evaluate(() => document.querySelector('#cm-msg').maxLength)) === 500);
  await sup.close();

  /* ---- the supporter page at each width ---- */
  for (const [w, h] of [[375, 812], [768, 1024], [1280, 800], [1512, 982]]) {
    const p = await mk(w, h);
    await p.goto('http://localhost:8263/'); await p.waitForSelector('#sp-cms .entries');
    await p.waitForTimeout(600);
    ok(w + ' supporter: landed on the supporter page', (await p.evaluate(() => location.hash)) === '#/supporters');
    await check(p, w + ' supporter page', 'sup-' + w);
    await axe(p, w + ' supporter page');
    if (w >= 1280) {
      const cols = await p.evaluate(() => { const a = document.querySelector('.sup-a').getBoundingClientRect(), bb = document.querySelector('.sup-b').getBoundingClientRect(), m = document.querySelector('#app').getBoundingClientRect(); return { side: bb.left >= a.right - 1, top: Math.abs(a.top - bb.top) < 2, max: m.width }; });
      ok(w + ' supporter: two columns, content no wider than 1280', cols.side && cols.top && cols.max <= 1280, cols);
    } else {
      ok(w + ' supporter: one column', await p.evaluate(() => document.querySelector('.sup-b').getBoundingClientRect().top >= document.querySelector('.sup-a').getBoundingClientRect().bottom - 1));
    }
    /* keyboard: Tab reaches the Donate link, a cheer, both fields and Send; Enter in the name does not lose the text */
    const seen = [];
    for (let i = 0; i < 40; i++) { await p.keyboard.press('Tab'); seen.push(await p.evaluate(() => { const a = document.activeElement; return a.id || a.dataset.act || a.className || a.tagName; })); }
    ok(w + ' supporter: Tab reaches donate, cheer, name, message and send', ['cheer', 'cm-name', 'cm-msg', 'cm-go'].every((k) => seen.indexOf(k) >= 0) && seen.some((k) => /donate/.test(k)), seen);
    ok(w + ' supporter: the hidden robot field is never reached', !seen.some((k) => /website|hp/.test(k)));
    const ring = await p.evaluate(() => { const e = document.querySelector('#cm-name'); e.focus(); const s = getComputedStyle(e); return s.outlineStyle + ' ' + s.outlineWidth + ' ' + s.boxShadow; });
    ok(w + ' supporter: the name field shows a focus ring', !/^none 0px none$/.test(ring), ring);
    /* 200% text */
    await p.evaluate(() => { document.documentElement.style.fontSize = '200%'; }); await p.waitForTimeout(300);
    const L = await layout(p);
    ok(w + ' supporter at 200% text: no sideways scroll', !L.over && !L.out.length, L);
    if (w === 375 || w === 1280) { await p.screenshot({ path: OUT + 'sup-' + w + '-200.png', fullPage: true }); }
    await p.close();
  }

  /* ---- Mark's Today and Settings at each width ---- */
  const auth = await mac.evaluate(() => localStorage.getItem('rounds262.auth'));
  const st = await mac.evaluate(() => localStorage.getItem('rounds262'));
  const sy = await mac.evaluate(() => localStorage.getItem('rounds262.sync'));
  for (const [w, h] of [[375, 812], [768, 1024], [1280, 800], [1512, 982]]) {
    const c2x = await b.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block', reducedMotion: 'reduce' });
    await c2x.addInitScript((a) => { if (!localStorage.getItem('rounds262.auth')) { localStorage.setItem('rounds262.auth', a[0]); localStorage.setItem('rounds262', a[1]); localStorage.setItem('rounds262.sync', a[2]); } window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI)); }, [auth, st, sy]);
    const p = await c2x.newPage(); p.setDefaultTimeout(8000);
    p.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
    await p.goto(SITE + '#/'); await p.waitForSelector('[data-act="up-new"]');
    if (w < 1100) { if (!(await p.$('#rg-supporters.open'))) { await p.evaluate(() => document.querySelector('#rg-supporters').scrollIntoView()); } }
    await p.waitForSelector('[data-act="cm-hide"]'); await p.waitForTimeout(500);
    await check(p, w + ' Today, Supporters region', 'own-sup-' + w); await axe(p, w + ' Today with Supporters');
    await p.click('[data-act="cm-ask"]'); await p.waitForTimeout(200);
    await check(p, w + ' delete a comment, asking');
    ok(w + ' delete asks in place, focus on a choice', await p.evaluate(() => !!document.activeElement && /cm-del|cm-keep/.test(document.activeElement.dataset.act || '')), await p.evaluate(() => document.activeElement.dataset.act));
    await p.keyboard.press('Escape'); await p.click('[data-act="cm-keep"]').catch(() => {});
    if (w < 1100) { await p.evaluate(() => document.querySelector('#rg-feel').scrollIntoView()); await p.waitForTimeout(400); }
    await p.waitForSelector('[data-act="entry-share"]');
    await check(p, w + ' Today, diary region', 'own-feel-' + w); await axe(p, w + ' Today with diary');
    await p.goto(SITE + '#/settings'); await p.waitForSelector('[data-act="sync-now"]'); await p.waitForTimeout(300);
    await check(p, w + ' Settings', 'own-set-' + w); await axe(p, w + ' Settings');
    await p.click('[data-act="clear-ask"]'); await p.waitForTimeout(200);
    await check(p, w + ' Settings, clear choices');
    await p.evaluate(() => { document.documentElement.style.fontSize = '200%'; }); await p.waitForTimeout(300);
    let L = await layout(p);
    ok(w + ' Settings at 200% text: no sideways scroll', !L.over && !L.out.length, L);
    await p.goto(SITE + '#/'); await p.waitForSelector('[data-act="up-new"]', { state: 'attached' });
    await p.evaluate(() => { document.documentElement.style.fontSize = '200%'; }); await p.waitForTimeout(400);
    L = await layout(p);
    ok(w + ' Today at 200% text: no sideways scroll', !L.over && !L.out.length, L);
    await c2x.close();
  }
  console.log(errs.length ? 'ERRORS ' + JSON.stringify(errs, null, 1) : 'ERRORS []');
  console.log('AXE VIOLATIONS ' + viol);
  console.log(fails ? fails + ' of ' + n + ' FAILED' : 'ALL ' + n + ' PASS');
  await b.close();
  process.exit(fails || errs.length || viol ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
