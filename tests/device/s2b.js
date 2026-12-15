/* Stage 2 checks, part B: round timer and safety card */
const { chromium } = require('playwright');
const URL = 'http://localhost:8262/index.html';
let fails = 0;
const ok = (name, cond, extra) => { if (!cond) { fails++; } console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra !== undefined && !cond ? '  -> ' + JSON.stringify(extra) : '')); };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.setDefaultTimeout(3000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') { errors.push(m.text()); } });
  await page.addInitScript(() => {
    window.__osc = 0; window.__vib = []; window.__wake = 0; window.__said = [];
    const C = window.AudioContext || window.webkitAudioContext;
    if (C) { const orig = C.prototype.createOscillator; C.prototype.createOscillator = function () { window.__osc++; return orig.call(this); }; }
    navigator.vibrate = p => { window.__vib.push(p); return true; };
    if (navigator.wakeLock) { const rq = navigator.wakeLock.request.bind(navigator.wakeLock); navigator.wakeLock.request = t => { window.__wake++; return rq(t).catch(() => ({ release() {}, addEventListener() {} })); }; }
    document.addEventListener('DOMContentLoaded', () => {
      new MutationObserver(() => { const el = document.querySelector('#tool-live'); const t = el && el.textContent; if (t && window.__said[window.__said.length - 1] !== t) { window.__said.push(t); } }).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
  });
  await page.clock.install({ time: new Date('2027-01-05T08:00:00') });
  const seed = async (st, hash) => {
    await page.goto(URL);
    await page.evaluate(s => { localStorage.clear(); if (s) { localStorage.setItem('rounds262', JSON.stringify(s)); } }, st);
    await page.goto('about:blank');
    await page.goto(URL + (hash || ''));
    await page.clock.runFor(300);
  };
  const st = () => page.evaluate(() => JSON.parse(localStorage.getItem('rounds262')));
  const txt = async sel => (await page.locator(sel).allInnerTexts()).map(s => s.replace(/\s+/g, ' ').trim()).join(' | ');
  const act = async (a, extra) => { await page.locator('[data-act="' + a + '"]' + (extra || '')).first().click(); await page.clock.runFor(120); };
  const run = async secs => { await page.clock.runFor(secs * 1000); };
  const seg = () => page.evaluate(() => document.querySelector('#rnd').dataset.seg);
  const base = more => Object.assign({ v: 2, settings: { dumbbells: [4, 5, 6, 7, 8], hasChair: true, easyAfterChemo: false, helpline: '', sound: true } }, more || {});

  /* ---- Round timer: Tuesday 5 January 2027 is a foundation bag day (6 x 2 min, 1 min rest) ---- */
  await seed(base(), '#/session/2027-01-05');
  ok('bag card has the timer button', (await txt('[data-act="rounds"]')) === 'Start the round timer');
  await act('rounds');
  ok('timer opens full screen with a title', (await txt('#tool-t')) === 'Bag of Cancer rounds');
  ok('starts on get ready, 0:10', (await seg()) === 'ready' && (await txt('#rnd-time')) === '0:10' && (await txt('#rnd-phase')).toLowerCase() === 'get ready', [await seg(), await txt('#rnd-time'), await txt('#rnd-phase')]);
  ok('OK says Close before anything starts', (await txt('[data-act="tool-ok"]')) === 'Close');
  await act('rt-go');
  ok('button says Pause while running', (await txt('#rnd-go')) === 'Pause');
  ok('wake lock asked for', await page.evaluate(() => window.__wake >= 1 || !navigator.wakeLock));
  await run(5);
  ok('counts down', (await txt('#rnd-time')) === '0:05', await txt('#rnd-time'));
  const osc0 = await page.evaluate(() => window.__osc);
  await run(5.3);
  ok('round 1 begins', (await seg()) === 'work' && (await txt('#rnd-phase')).toLowerCase() === 'round 1 of 6', [await seg(), await txt('#rnd-phase')]);
  ok('theme and what to throw', (await txt('#rnd-theme')) === 'Sizing it up' && (await txt('#rnd-what')) === 'Jabs only. Wrist straight, first two knuckles.', [await txt('#rnd-theme'), await txt('#rnd-what')]);
  ok('bell rang at the start of the round', await page.evaluate(o => window.__osc > o, osc0));
  ok('vibration at the start of the round', await page.evaluate(() => window.__vib.length === 1));
  ok('visible cue: card changes and flashes', await page.evaluate(() => { const b = document.querySelector('#rnd'); return b.classList.contains('flash') && getComputedStyle(b).backgroundColor === 'rgb(46, 26, 71)'; }));
  ok('round change announced once', await page.evaluate(() => window.__said.filter(t => t.indexOf('Round 1 of 6. Sizing it up.') === 0).length === 1), await page.evaluate(() => window.__said));
  const saidBefore = await page.evaluate(() => window.__said.length);
  await run(60);
  ok('no announcements every second', await page.evaluate(n => window.__said.length === n, saidBefore), await page.evaluate(() => window.__said));
  ok('time left shown large', (await txt('#rnd-time')) === '1:00' && await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('#rnd-time')).fontSize) >= 96), await txt('#rnd-time'));
  const osc1 = await page.evaluate(() => window.__osc);
  await run(50.5);
  ok('10-second warning shown', (await txt('#rnd-cue')) === '10 seconds left' && await page.evaluate(() => document.querySelector('#rnd').classList.contains('warn')), await txt('#rnd-cue'));
  ok('10-second warning sound and vibration', await page.evaluate(o => window.__osc > o && window.__vib.length === 2, osc1));
  ok('10-second warning announced', await page.evaluate(() => window.__said.indexOf('10 seconds left.') >= 0));
  await run(10);
  ok('rest begins after round 1', (await seg()) === 'rest' && (await txt('#rnd-time')).startsWith('1:0') && (await txt('#rnd-what')).startsWith('Next: round 2, One-two.'), [await seg(), await txt('#rnd-time'), await txt('#rnd-what')]);
  let s = await st();
  ok('round 1 counted and place saved', JSON.stringify(s.sessions['2027-01-05'].timers.bag.done) === '[1]' && s.sessions['2027-01-05'].timers.bag.i === 2, s.sessions['2027-01-05'].timers.bag);
  /* pause */
  await act('rt-go');
  const tPaused = await txt('#rnd-time');
  await run(20);
  ok('pause holds the time', (await txt('#rnd-time')) === tPaused && (await txt('#rnd-cue')) === 'Paused' && (await txt('#rnd-go')) === 'Carry on', [tPaused, await txt('#rnd-time'), await txt('#rnd-cue')]);
  /* X keeps the place */
  await act('tool-x');
  await run(1);
  ok('closing keeps the place', (await txt('[data-act="rounds"]')) === 'Carry on with the round timer');
  await act('rounds');
  ok('reopens paused at the same place', (await seg()) === 'rest' && (await txt('#rnd-time')) === tPaused && (await txt('#rnd-go')) === 'Carry on', [await seg(), await txt('#rnd-time')]);
  /* skip the rest, then skip round 2: skipped rounds do not count */
  await act('rt-skip');
  ok('skip the rest goes to round 2, still paused', (await seg()) === 'work' && (await txt('#rnd-phase')).toLowerCase() === 'round 2 of 6' && (await txt('#rnd-time')) === '2:00' && (await txt('#rnd-go')) === 'Carry on', [await seg(), await txt('#rnd-phase'), await txt('#rnd-time')]);
  await act('rt-skip');
  ok('skip round 2 goes to rest', (await seg()) === 'rest');
  await act('rt-go');
  await run(61);
  ok('round 3 follows', (await txt('#rnd-phase')).toLowerCase() === 'round 3 of 6' && (await txt('#rnd-theme')) === 'Find the gaps');
  await run(121);
  s = await st();
  ok('skipped round not counted', JSON.stringify(s.sessions['2027-01-05'].timers.bag.done) === '[1,3]', s.sessions['2027-01-05'].timers.bag);
  /* hidden pauses */
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
  await run(1);
  ok('hiding the app pauses the timer', (await txt('#rnd-go')) === 'Carry on' && (await txt('#rnd-cue')) === 'Paused');
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); });
  /* end early */
  ok('OK says End early mid-session', (await txt('[data-act="tool-ok"]')) === 'End early');
  await act('tool-ok');
  ok('end screen in Mark\'s voice', (await txt('#rnd-end')).includes('Rounds done: 2. The bag is losing.'), await txt('#rnd-end'));
  ok('end early stays open and offers to log', (await txt('[data-act="tool-ok"]')) === 'Log 2 rounds' && (await page.locator('[data-act="rt-back"]').count()) === 1);
  ok('focus on the summary', await page.evaluate(() => document.activeElement.id === 'rnd-sum'));
  await act('tool-ok');
  await run(1);
  s = await st();
  const bagSet = s.sessions['2027-01-05'].ex['bag-rounds'].sets[0];
  ok('ending early logs what was done', bagSet.r === 2 && bagSet.done === true && !s.sessions['2027-01-05'].timers.bag, [bagSet, s.sessions['2027-01-05'].timers]);
  ok('session screen confirms', (await txt('.ex.open')).includes('2 rounds logged.') && (await txt('[data-act="rounds"]')) === 'Start the round timer', await txt('.ex.open'));
  /* full run to the final bell */
  await act('rounds');
  await act('rt-go');
  await run(10 + 6 * 120 + 5 * 60 + 2);
  ok('final bell after six rounds', (await txt('#rnd-end')).toLowerCase().includes('final bell') && (await txt('#rnd-end')).includes('Rounds done: 6. The bag is losing.'), await txt('#rnd-end'));
  ok('no way back needed after a full set', (await page.locator('[data-act="rt-back"]').count()) === 0 && (await txt('[data-act="tool-ok"]')) === 'Log 6 rounds');
  await act('tool-ok');
  await run(1);
  s = await st();
  ok('six rounds logged', s.sessions['2027-01-05'].ex['bag-rounds'].sets[0].r === 6);
  /* bell off: no sound, still a visible cue and vibration */
  await act('rounds');
  await act('rt-sound');
  s = await st();
  ok('bell switch turns sound off', s.settings.sound === false && await page.evaluate(() => document.querySelector('#rnd-sound').getAttribute('aria-checked') === 'false'));
  const osc2 = await page.evaluate(() => window.__osc), vib2 = await page.evaluate(() => window.__vib.length);
  await act('rt-go');
  await run(11);
  ok('bell off: silent, still vibrates and shows', await page.evaluate(([o, v]) => window.__osc === o && window.__vib.length > v && document.querySelector('#rnd').dataset.seg === 'work', [osc2, vib2]));

  /* ---- Safety card from inside the running round timer ---- */
  await page.locator('#tool [data-act="not-right"]').click(); await run(0.2);
  ok('safety card opens over the timer', (await txt('#tool-t')) === "Something's not right");
  const card = await page.evaluate(() => Array.from(document.querySelectorAll('.safety > p')).map(p => p.innerText.replace(/\s+/g, ' ').trim()));
  const want = [
    'Timer paused',
    'Stop now and call 999 if you have chest pain, sudden or severe breathlessness, cough up blood, faint, or have sudden weakness on one side.',
    'Call your acute oncology or chemo helpline if you have a temperature at or above the level your team gave you, new pain or swelling in one calf, unusual bleeding or bruising, or black stools.',
    'Otherwise: stop the session, rest, and log how you feel. We will test and adjust.',
    'This is not medical advice.'
  ];
  ok('safety text word for word', JSON.stringify(card) === JSON.stringify(want), card);
  ok('lead-ins are bold', await page.evaluate(() => Array.from(document.querySelectorAll('.safety strong')).map(x => x.textContent).join('|') === 'Stop now and call 999|Call your acute oncology or chemo helpline|Otherwise:'));
  ok('tap-to-call 999 and 111', await page.evaluate(() => Array.from(document.querySelectorAll('.calls a')).map(a => a.getAttribute('href')).join(',') === 'tel:999,tel:111'));
  ok('says when no helpline number is saved', (await txt('.calls')).includes('No chemo helpline number is saved yet.'));
  s = await st();
  ok('round timer paused by the card', s.sessions['2027-01-05'].timers.bag.t0 === null && s.sessions['2027-01-05'].timers.bag.acc > 0, s.sessions['2027-01-05'].timers.bag);
  /* add the helpline number from the card */
  await act('help-add');
  await page.fill('#tl', 'call me maybe');
  await act('tool-ok');
  ok('helpline refuses letters', (await txt('#tool-hint')).includes('digits and spaces only'));
  await page.fill('#tl', '0161 496 0000');
  await act('tool-ok');
  ok('back on the safety card with a call button', (await txt('#tool-t')) === "Something's not right" && await page.evaluate(() => { const a = document.querySelectorAll('.calls a')[2]; return a && a.getAttribute('href') === 'tel:01614960000' && a.innerText.includes('0161 496 0000'); }));
  /* stop and log */
  await act('tool-ok');
  ok('stop tool asks why, optional', (await txt('#tool-t')) === 'Stopped early' && (await txt('#tool')).includes('What stopped you? Optional'));
  await act('stop-why', '[data-v="tired"]');
  await page.fill('#tx', 'Legs like lead');
  await act('tool-ok');
  await run(1);
  s = await st();
  const L = s.sessions['2027-01-05'];
  ok('session marked stopped early with a reason', L.status === 'stopped' && L.stop.why === 'tired' && L.stop.note === 'Legs like lead', [L.status, L.stop]);
  ok('safety log entry made', s.safety.length === 1 && s.safety[0].why === 'tired' && s.safety[0].what === 'Bag of Cancer + core' && s.safety[0].iso === '2027-01-05', s.safety);
  ok('lands on Today with How I feel open', await page.evaluate(() => location.hash === '#/' && document.querySelector('#rg-feel').classList.contains('open')), await page.evaluate(() => location.hash));
  ok('message in the How I feel region', (await txt('#rp-feel')).includes('Stopped and logged. Rest now. Log how you feel when you are ready.'), (await txt('#rp-feel')).slice(0, 120));
  ok('day shows Stopped early', (await txt('.focus-day')).includes('Stopped early'));
  ok('history is clean: back does not reopen a tool', await page.evaluate(() => document.querySelector('#tool').hidden));
  await page.evaluate(() => { location.hash = '#/session/2027-01-05'; }); await run(0.4);
  ok('stopped log opens with the reason', (await txt('main')).includes('Stopped early: too tired. Legs like lead'), (await txt('main .note')));
  await page.evaluate(() => { location.hash = '#/settings'; }); await run(0.4);
  ok('safety log listed in Settings, private', (await txt('main')).includes('Safety log') && (await txt('main')).includes('Stopped early: too tired. Legs like lead') && (await txt('main')).includes('Private. Only you can see this.'));
  ok('helpline shown in Settings', (await txt('[data-act="helpline"]')).includes('0161 496 0000'));

  /* ---- Safety card pauses a running exercise timer on the session screen ---- */
  await page.clock.setFixedTime(new Date('2027-01-07T08:00:00'));
  await page.clock.install({ time: new Date('2027-01-07T08:00:00') }).catch(() => {});
  await seed(base(), '#/session/2027-01-07');
  await page.locator('[data-act="ex"][data-ex="farmer"]').click(); await run(0.2);
  await page.locator('[data-act="secs"][data-ex="farmer"][data-i="0"]').click(); await run(0.2);
  ok('exercise timer has the safety button', (await page.locator('#tool [data-act="not-right"]').count()) === 1);
  await act('tm-go');
  await run(12);
  await act('tool-x');
  await run(3);
  ok('session screen has the safety button in the foot', (await txt('.sticky-foot')).includes("Something's not right") && (await txt('.sticky-foot')).includes('Save session'));
  await page.locator('.sticky-foot [data-act="not-right"]').click(); await run(0.2);
  s = await st();
  const slot = s.sessions['2027-01-07'].timers['farmer:0'];
  ok('running timer paused when the card opens', slot && slot.t0 === null && slot.acc >= 14 && slot.acc <= 17, slot);
  ok('card says the timer is paused', (await txt('.safety')).startsWith('Timer paused'));
  await act('tool-x');
  await run(1);
  s = await st();
  ok('closing the card does not stop the session', s.sessions['2027-01-07'].status === 'progress' && s.safety.length === 0);
  ok('focus returns to the safety button', await page.evaluate(() => document.activeElement && document.activeElement.dataset.act === 'not-right'));

  /* ---- Test screen has it too ---- */
  await page.evaluate(() => { location.hash = '#/test/start'; }); await run(0.4);
  ok('test screen has the safety button', (await page.locator('.sticky-foot [data-act="not-right"]').count()) === 1);
  await page.locator('.sticky-foot [data-act="not-right"]').click(); await run(0.2);
  await act('tool-ok');
  await act('tool-ok');
  await run(1);
  s = await st();
  ok('test stop is logged', s.safety.length === 1 && s.safety[0].what === 'Start Line test' && s.tests.start.stop, s.safety);

  /* ---- Shadow rounds in the away week: 3 rounds, no rest ---- */
  await page.clock.install({ time: new Date('2027-01-26T08:00:00') }).catch(() => {});
  await page.clock.setFixedTime(new Date('2027-01-26T08:00:00'));
  await seed(base({ ui: { pretend: '2027-01-26' } }), '#/session/2027-01-26');
  ok('away week bag day is shadow boxing', (await txt('main')).includes('Shadow boxing: 3 rounds of 2 min'));
  await act('rounds');
  ok('shadow timer title', (await txt('#tool-t')) === 'Shadow boxing rounds');

  console.log('ERRORS', JSON.stringify(errors));
  console.log(fails ? 'FAILED ' + fails : 'ALL PASS');
  await browser.close();
})().catch(e => { console.log('CRASH', e.message.split('\n').slice(0, 6).join(' / ')); process.exit(1); });
