const { chromium } = require('playwright');
const lib = require('../kit/lib.js');
const PID = 'demo-cor2';
const SITE = process.env.SITE || 'http://localhost:8352/index.html';
const FS = lib.docs(PID);
const p2 = (x) => (x < 10 ? '0' + x : '' + x);
const iso = (d) => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
const today = iso(new Date());
const addDays = (s, n) => new Date(Date.parse(s + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
async function device(b, opt) {
  opt = opt || {};
  const c = await b.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
  const init = {};
  if (opt.seed) { init.rounds262 = JSON.stringify(opt.seed); }
  if (opt.auth) { init['rounds262.auth'] = opt.auth; }
  if (opt.extra) { Object.assign(init, opt.extra); }
  await c.addInitScript((o) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); if (!localStorage.getItem('__seeded')) { localStorage.setItem('__seeded', '1'); Object.keys(o).forEach((k) => localStorage.setItem(k, o[k])); } } }, init);
  const p = await c.newPage();
  p.errs = [];
  p.on('pageerror', (e) => { p.errs.push(e.message); console.log('PAGEERROR', e.message); });
  if (opt.goto !== false) { await p.goto(SITE + (opt.hash || '')); }
  p.st = () => p.evaluate(() => JSON.parse(localStorage.getItem('rounds262') || 'null'));
  p.meta = () => p.evaluate(() => JSON.parse(localStorage.getItem('rounds262.sync') || 'null'));
  p.setState = (fn, arg) => p.evaluate(([f, a]) => { const s = JSON.parse(localStorage.getItem('rounds262')); (new Function('s', 'a', f))(s, a); localStorage.setItem('rounds262', JSON.stringify(s)); }, [fn, arg]);
  p.ctx = c;
  return p;
}
async function remote(token) {
  const r = await lib.j(FS + '/private/state', null, token);
  if (r.status !== 200) { return null; }
  return { rev: +r.data.fields.rev.integerValue, json: JSON.parse(r.data.fields.json.stringValue), t: r.data.updateTime };
}
async function list(coll, token, parent) {
  const r = await lib.j(FS + (parent ? '/' + parent : '') + ':runQuery', { structuredQuery: { from: [{ collectionId: coll }], limit: 100 } }, token);
  return (Array.isArray(r.data) ? r.data : []).filter((x) => x.document).map((x) => x.document);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitSync(p, ms) { await p.waitForFunction(() => { const m = JSON.parse(localStorage.getItem('rounds262.sync') || 'null'); return m && m.base != null && !m.dirty; }, null, { timeout: ms || 15000 }); }
module.exports = { chromium, lib, PID, SITE, FS, today, addDays, device, remote, list, sleep, waitSync };
