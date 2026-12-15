/* Tests firestore.rules on the emulator through the same web API the app uses.
   Usage: node rules-test.js   (emulators must be running; rules loaded with OWNER uid swapped in) */
const PID = 'demo-rounds';
const FS = 'http://127.0.0.1:8080/v1/projects/' + PID + '/databases/(default)/documents';
const ROOT = 'projects/' + PID + '/databases/(default)/documents';
const AU = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:';
let fails = 0, n = 0;
function ok(name, cond, extra) { n++; if (!cond) { fails++; console.log('FAIL', name, extra || ''); } else { console.log('ok  ', name); } }
async function call(url, opt) {
  opt = opt || {};
  const h = { 'Content-Type': 'application/json' };
  if (opt.token) { h.Authorization = 'Bearer ' + opt.token; }
  const res = await fetch(url, { method: opt.method || 'GET', headers: h, body: opt.body ? JSON.stringify(opt.body) : undefined });
  let data = null; try { data = await res.json(); } catch (e) { data = null; }
  return { status: res.status, data };
}
async function signIn(email) {
  await call(AU + 'sendOobCode?key=k', { method: 'POST', body: { requestType: 'EMAIL_SIGNIN', email, continueUrl: 'http://localhost:8262/', canHandleCodeInApp: true } });
  const codes = await call('http://127.0.0.1:9099/emulator/v1/projects/' + PID + '/oobCodes');
  const mine = codes.data.oobCodes.filter((c) => c.email === email).pop();
  const r = await call(AU + 'signInWithEmailLink?key=k', { method: 'POST', body: { email, oobCode: mine.oobCode } });
  return { uid: r.data.localId, token: r.data.idToken, refresh: r.data.refreshToken };
}
const str = (s) => ({ stringValue: s });
function commit(writes, token) { return call(FS + ':commit', { method: 'POST', token, body: { writes } }); }
function query(coll, limit, token, order) {
  const q = { from: [{ collectionId: coll }] };
  if (limit) { q.limit = limit; }
  if (order) { q.orderBy = [{ field: { fieldPath: order }, direction: 'DESCENDING' }]; }
  return call(FS + ':runQuery', { method: 'POST', token, body: { structuredQuery: q } });
}
function comment(id, name, message, extra) {
  const w = { update: { name: ROOT + '/comments/' + id, fields: Object.assign({ name: str(name), message: str(message) }, extra || {}) }, currentDocument: { exists: false }, updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }] };
  return w;
}
function cheer(id) { return { update: { name: ROOT + '/cheers/' + id, fields: {} }, updateMask: { fieldPaths: [] }, updateTransforms: [{ fieldPath: 'n', increment: { integerValue: '1' } }] }; }

(async () => {
  const owner = await signIn('owner@example.com');
  const other = await signIn('someone@example.com');
  if (process.argv[2] === 'uid') { console.log(owner.uid); return; }
  console.log('owner uid', owner.uid);
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/' + PID + '/databases/(default)/documents', { method: 'DELETE' });

  /* ---- private ---- */
  let r = await commit([{ update: { name: ROOT + '/private/state', fields: { json: str('{"secret":1}'), rev: { integerValue: '1' } } } }], owner.token);
  ok('owner can write private/state', r.status === 200, JSON.stringify(r.data));
  r = await call(FS + '/private/state', { token: owner.token });
  ok('owner can read private/state', r.status === 200 && r.data.fields.json.stringValue === '{"secret":1}');
  r = await call(FS + '/private/state');
  ok('public cannot read private/state', r.status === 403, r.status);
  r = await call(FS + '/private/state', { token: other.token });
  ok('another signed-in user cannot read private/state', r.status === 403, r.status);
  r = await commit([{ update: { name: ROOT + '/private/state', fields: { json: str('x') } } }]);
  ok('public cannot write private/state', r.status === 403, r.status);
  r = await commit([{ update: { name: ROOT + '/private/state', fields: { json: str('x') } } }], other.token);
  ok('another signed-in user cannot write private/state', r.status === 403, r.status);
  r = await commit([{ update: { name: ROOT + '/private/state/photos/p1', fields: { data: str('data:image/jpeg;base64,AAAA') } } }], owner.token);
  ok('owner can write a private photo', r.status === 200, JSON.stringify(r.data));
  r = await call(FS + '/private/state/photos/p1');
  ok('public cannot read a private photo', r.status === 403, r.status);
  r = await call(FS + '/private/state/photos/p1', { token: other.token });
  ok('another user cannot read a private photo', r.status === 403, r.status);
  r = await call(FS + '/private', {});
  ok('public cannot list private', r.status === 403, r.status);
  r = await query('private', 10);
  ok('public cannot query private', r.status === 403, r.status);
  r = await call(FS + ':runQuery', { method: 'POST', body: { structuredQuery: { from: [{ collectionId: 'photos', allDescendants: true }], limit: 5 } } });
  ok('public cannot run a collection group query on photos', r.status === 403, r.status);
  r = await call(FS + ':runQuery', { method: 'POST', body: { structuredQuery: { from: [{ collectionId: 'photo', allDescendants: true }], limit: 5 } } });
  ok('public cannot run a collection group query on photo', r.status === 403, r.status);
  r = await commit([{ delete: ROOT + '/private/state' }]);
  ok('public cannot delete private/state', r.status === 403, r.status);
  r = await call(FS + '/other/thing');
  ok('unknown collection closed to read', r.status === 403, r.status);
  r = await commit([{ update: { name: ROOT + '/other/thing', fields: { a: str('b') } } }], other.token);
  ok('unknown collection closed to write', r.status === 403, r.status);

  /* ---- public progress and updates ---- */
  r = await commit([{ update: { name: ROOT + '/public_progress/summary', fields: { json: str('{}') } } }], owner.token);
  ok('owner can write public_progress', r.status === 200, JSON.stringify(r.data));
  r = await call(FS + '/public_progress/summary');
  ok('public can read public_progress', r.status === 200);
  r = await commit([{ update: { name: ROOT + '/public_progress/summary', fields: { json: str('hacked') } } }]);
  ok('public cannot write public_progress', r.status === 403, r.status);
  r = await commit([{ update: { name: ROOT + '/public_progress/summary', fields: { json: str('hacked') } } }], other.token);
  ok('another user cannot write public_progress', r.status === 403, r.status);
  r = await commit([
    { update: { name: ROOT + '/public_updates/u1', fields: { kind: str('update'), text: str('Hello'), at: { integerValue: '5' } } } },
    { update: { name: ROOT + '/public_updates/u1/photo/main', fields: { data: str('data:image/jpeg;base64,AAAA') } } }
  ], owner.token);
  ok('owner can post an update with a photo', r.status === 200, JSON.stringify(r.data));
  r = await call(FS + '/public_updates/u1');
  ok('public can read an update', r.status === 200);
  r = await call(FS + '/public_updates/u1/photo/main');
  ok('public can read an update photo', r.status === 200);
  r = await query('public_updates', 10, null, 'at');
  ok('public can list updates, 10 at a time', r.status === 200 && r.data.filter((x) => x.document).length === 1, JSON.stringify(r.data));
  r = await query('public_updates', 500);
  ok('public cannot list 500 updates at once', r.status === 403, r.status);
  r = await query('public_updates');
  ok('public cannot list updates with no limit', r.status === 403, r.status);
  r = await commit([{ update: { name: ROOT + '/public_updates/u2', fields: { text: str('fake') } } }]);
  ok('public cannot post an update', r.status === 403, r.status);
  r = await commit([{ delete: ROOT + '/public_updates/u1' }], other.token);
  ok('another user cannot delete an update', r.status === 403, r.status);
  r = await commit([{ update: { name: ROOT + '/public_updates/u1/photo/main', fields: { data: str('x') } } }]);
  ok('public cannot change an update photo', r.status === 403, r.status);

  /* ---- comments ---- */
  r = await commit([comment('c1AAAAAAAAAAAAAAAAAA', 'Ann', 'Go on Mark')]);
  ok('public can add a comment', r.status === 200, JSON.stringify(r.data));
  r = await call(FS + '/comments/c1AAAAAAAAAAAAAAAAAA');
  ok('comment has a server time', r.status === 200 && !!r.data.fields.at.timestampValue, JSON.stringify(r.data));
  r = await commit([comment('c2AAAAAAAAAAAAAAAAAA', 'A'.repeat(40), 'B'.repeat(500))]);
  ok('40 and 500 characters are allowed', r.status === 200, JSON.stringify(r.data));
  r = await commit([comment('c3AAAAAAAAAAAAAAAAAA', 'A'.repeat(41), 'Hi')]);
  ok('name of 41 is refused', r.status === 403, r.status);
  r = await commit([comment('c4AAAAAAAAAAAAAAAAAA', 'Ann', 'B'.repeat(501))]);
  ok('message of 501 is refused', r.status === 403, r.status);
  r = await commit([comment('c5AAAAAAAAAAAAAAAAAA', '', 'Hi')]);
  ok('empty name is refused', r.status === 403, r.status);
  r = await commit([comment('c6AAAAAAAAAAAAAAAAAA', 'Ann', '')]);
  ok('empty message is refused', r.status === 403, r.status);
  r = await commit([comment('c7AAAAAAAAAAAAAAAAAA', 'Ann', 'Hi', { hidden: { booleanValue: false } })]);
  ok('extra field is refused', r.status === 403, r.status);
  r = await commit([comment('c7bAAAAAAAAAAAAAAAAA', 'Ann', 'Hi', { url: str('http://spam.example') })]);
  ok('extra url field is refused', r.status === 403, r.status);
  r = await commit([comment('ghost 1.x', 'Ann', 'Hi')]);
  ok('a comment with an odd document ID is refused', r.status === 403, r.status);
  r = await commit([comment('short', 'Ann', 'Hi')]);
  ok('a comment with a short document ID is refused', r.status === 403, r.status);
  r = await commit([{ update: { name: ROOT + '/public_progress/paused', fields: { at: { integerValue: '1' } } } }]);
  ok('public cannot pause comments', r.status === 403, r.status);
  r = await commit([{ update: { name: ROOT + '/public_progress/paused', fields: { at: { integerValue: '1' } } } }], owner.token);
  ok('owner can pause comments', r.status === 200, JSON.stringify(r.data));
  r = await commit([comment('pausedAAAAAAAAAAAAAA', 'Ann', 'Hi')]);
  ok('while paused, nobody can add a comment', r.status === 403, r.status);
  r = await call(FS + '/comments/c1AAAAAAAAAAAAAAAAAA');
  ok('while paused, comments can still be read', r.status === 200, r.status);
  r = await commit([{ delete: ROOT + '/public_progress/paused' }], owner.token);
  r = await commit([comment('resumedAAAAAAAAAAAAA', 'Ann', 'Back again')]);
  ok('after the pause is lifted, comments work again', r.status === 200, JSON.stringify(r.data));
  r = await commit([{ delete: ROOT + '/comments/resumedAAAAAAAAAAAAA' }], owner.token);
  r = await commit([{ update: { name: ROOT + '/comments/c8AAAAAAAAAAAAAAAAAA', fields: { name: str('Ann'), message: str('Hi'), at: { timestampValue: '2020-01-01T00:00:00Z' } } }, currentDocument: { exists: false } }]);
  ok('a made-up time is refused', r.status === 403, r.status);
  r = await commit([{ update: { name: ROOT + '/comments/c9AAAAAAAAAAAAAAAAAA', fields: { name: str('Ann'), message: str('Hi') } }, currentDocument: { exists: false } }]);
  ok('a comment with no time is refused', r.status === 403, r.status);
  r = await commit([{ update: { name: ROOT + '/comments/c10AAAAAAAAAAAAAAAAA', fields: { name: { integerValue: '5' }, message: str('Hi') } }, currentDocument: { exists: false }, updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }] }]);
  ok('a name that is not text is refused', r.status === 403, r.status);
  r = await commit([comment('c11AAAAAAAAAAAAAAAAA', '😀'.repeat(20), 'é'.repeat(500))]);
  ok('20 emoji (40 units) and 500 accented letters are allowed', r.status === 200, r.status + ' ' + JSON.stringify(r.data));
  r = await commit([comment('c12AAAAAAAAAAAAAAAAA', '😀'.repeat(21), 'ok')]);
  ok('21 emoji (42 units) refused', r.status === 403, r.status);
  r = await commit([{ update: { name: ROOT + '/comments/c1AAAAAAAAAAAAAAAAAA', fields: { name: str('Ann'), message: str('edited') } }, updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }] }]);
  ok('public cannot edit a comment', r.status === 403, r.status);
  r = await commit([{ update: { name: ROOT + '/comments/c1AAAAAAAAAAAAAAAAAA', fields: { message: str('edited') } }, updateMask: { fieldPaths: ['message'] } }], other.token);
  ok('another user cannot edit a comment', r.status === 403, r.status);
  r = await commit([{ delete: ROOT + '/comments/c1AAAAAAAAAAAAAAAAAA' }]);
  ok('public cannot delete a comment', r.status === 403, r.status);
  r = await commit([{ delete: ROOT + '/comments/c1AAAAAAAAAAAAAAAAAA' }], other.token);
  ok('another user cannot delete a comment', r.status === 403, r.status);
  r = await query('comments', 30, null, 'at');
  ok('public can list comments newest first', r.status === 200 && r.data.filter((x) => x.document).length === 3, JSON.stringify(r.data).slice(0, 300));
  r = await query('comments', 51);
  ok('public cannot list 51 comments at once', r.status === 403, r.status);
  /* hide: move to private, delete from public, in one go */
  r = await commit([
    { update: { name: ROOT + '/private/state/hidden/c1', fields: { name: str('Ann'), message: str('Go on Mark'), at: { integerValue: '1' } } } },
    { delete: ROOT + '/comments/c1AAAAAAAAAAAAAAAAAA' }
  ], owner.token);
  ok('owner can hide a comment (move to private)', r.status === 200, JSON.stringify(r.data));
  r = await call(FS + '/comments/c1AAAAAAAAAAAAAAAAAA');
  ok('hidden comment is gone for the public', r.status === 404, r.status);
  r = await call(FS + '/private/state/hidden/c1');
  ok('hidden comment cannot be read by the public', r.status === 403, r.status);
  r = await commit([{ update: { name: ROOT + '/comments/c1AAAAAAAAAAAAAAAAAA', fields: { name: str('Ann'), message: str('Go on Mark'), at: { timestampValue: '2026-12-14T10:00:00Z' } } } }, { delete: ROOT + '/private/state/hidden/c1' }], owner.token);
  ok('owner can show a hidden comment again', r.status === 200, JSON.stringify(r.data));
  r = await commit([{ delete: ROOT + '/comments/c2AAAAAAAAAAAAAAAAAA' }], owner.token);
  ok('owner can delete a comment', r.status === 200, JSON.stringify(r.data));

  /* ---- cheers ---- */
  r = await commit([cheer('u1')]);
  ok('public can start a cheer on a real update', r.status === 200, JSON.stringify(r.data));
  r = await commit([cheer('u1')]);
  ok('public can add another cheer', r.status === 200, JSON.stringify(r.data));
  r = await call(FS + '/cheers/u1');
  ok('cheer count is 2', r.status === 200 && r.data.fields.n.integerValue === '2', JSON.stringify(r.data));
  r = await commit([cheer('nope')]);
  ok('no cheer for an update that does not exist', r.status === 403, r.status);
  r = await commit([{ update: { name: ROOT + '/public_updates/u2', fields: { text: str('second') } } }], owner.token);
  r = await commit([{ update: { name: ROOT + '/cheers/u2', fields: { n: { doubleValue: 1.0 } } }, currentDocument: { exists: false } }]);
  ok('a cheer counter cannot be started as a decimal number', r.status === 403, r.status);
  r = await commit([cheer('u2')]);
  ok('so a normal cheer on that update still works', r.status === 200, JSON.stringify(r.data));
  r = await commit([{ delete: ROOT + '/cheers/u2' }, { delete: ROOT + '/public_updates/u2' }], owner.token);
  r = await commit([{ update: { name: ROOT + '/cheers/u1', fields: { n: { integerValue: '999' } } } }]);
  ok('public cannot set the count', r.status === 403, r.status);
  r = await commit([{ update: { name: ROOT + '/cheers/u1', fields: {} }, updateMask: { fieldPaths: [] }, updateTransforms: [{ fieldPath: 'n', increment: { integerValue: '5' } }] }]);
  ok('public cannot add 5 at once', r.status === 403, r.status);
  r = await commit([{ update: { name: ROOT + '/cheers/u1', fields: {} }, updateMask: { fieldPaths: [] }, updateTransforms: [{ fieldPath: 'n', increment: { integerValue: '-1' } }] }]);
  ok('public cannot take a cheer away', r.status === 403, r.status);
  r = await commit([{ update: { name: ROOT + '/cheers/u1', fields: { n: { integerValue: '3' }, x: str('junk') } } }]);
  ok('public cannot add other fields to a cheer', r.status === 403, r.status);
  r = await commit([{ delete: ROOT + '/cheers/u1' }]);
  ok('public cannot delete a cheer counter', r.status === 403, r.status);
  r = await call(FS + '/cheers:batchGet'.replace('/cheers', ''), { method: 'POST', body: { documents: [ROOT + '/cheers/u1', ROOT + '/cheers/zz'] } });
  ok('public can batch get cheers', r.status === 200 && r.data.length === 2, JSON.stringify(r.data).slice(0, 200));
  r = await commit([{ delete: ROOT + '/cheers/u1' }, { delete: ROOT + '/public_updates/u1' }, { delete: ROOT + '/public_updates/u1/photo/main' }], owner.token);
  ok('owner can remove an update, its photo and its cheers', r.status === 200, JSON.stringify(r.data));

  /* ---- precondition used by sync ---- */
  r = await call(FS + '/private/state', { token: owner.token });
  const t = r.data.updateTime;
  r = await commit([{ update: { name: ROOT + '/private/state', fields: { json: str('v2'), rev: { integerValue: '2' } } }, currentDocument: { updateTime: t } }], owner.token);
  ok('write with the right update time goes through', r.status === 200, JSON.stringify(r.data));
  r = await commit([{ update: { name: ROOT + '/private/state', fields: { json: str('v3'), rev: { integerValue: '3' } } }, currentDocument: { updateTime: t } }], owner.token);
  ok('write with a stale update time is refused', r.status !== 200, r.status + ' ' + JSON.stringify(r.data));
  console.log('stale write answer:', r.status, r.data && r.data.error && r.data.error.status);

  /* ---- token refresh ---- */
  const tk = await fetch('http://127.0.0.1:9099/securetoken.googleapis.com/v1/token?key=k', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(owner.refresh) });
  const tj = await tk.json();
  ok('refresh token gives a new id token', tk.status === 200 && !!tj.id_token && tj.user_id === owner.uid, JSON.stringify(tj).slice(0, 200));

  console.log(fails ? fails + ' of ' + n + ' FAILED' : 'ALL ' + n + ' RULE CHECKS PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
