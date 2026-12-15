/* Comment size limits in the Firestore rules, against the emulator (project demo-rounds).
   A name may be 1 to 40 characters and a message 1 to 500. The rules count an emoji as two, so 20 emoji is the most
   a name can hold. */
const PID = 'demo-rounds', FS = 'http://127.0.0.1:8080/v1/projects/' + PID + '/databases/(default)/documents', ROOT = 'projects/' + PID + '/databases/(default)/documents';
let fails = 0;
async function c(id, name, msg) {
  const r = await fetch(FS + ':commit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ writes: [{ update: { name: ROOT + '/comments/' + (id + 'AAAAAAAAAAAAAAAAAAAA').slice(0, 20), fields: { name: { stringValue: name }, message: { stringValue: msg } } }, currentDocument: { exists: false }, updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }] }] }) });
  return r.status;
}
async function want(label, id, name, msg, status) {
  const got = await c(id, name, msg);
  if (got !== status) { fails++; }
  console.log((got === status ? 'PASS ' : 'FAIL ') + label + ': ' + got + (got === status ? '' : ' (wanted ' + status + ')'));
}
(async () => {
  const t = String(Date.now());
  await want('40 e-acute name accepted', 's1' + t, 'é'.repeat(40), 'x', 200);
  await want('41 e-acute name refused', 's2' + t, 'é'.repeat(41), 'x', 403);
  await want('20 emoji name accepted', 's3' + t, '😀'.repeat(20), 'x', 200);
  await want('21 emoji name refused', 's4' + t, '😀'.repeat(21), 'x', 403);
  await want('500 e-acute message accepted', 's6' + t, 'a', 'é'.repeat(500), 200);
  await want('250 emoji message accepted', 's7' + t, 'a', '😀'.repeat(250), 200);
  await want('251 emoji message refused', 's8' + t, 'a', '😀'.repeat(251), 403);
  console.log(fails ? 'FAILED ' + fails : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH', e.message); process.exit(1); });
