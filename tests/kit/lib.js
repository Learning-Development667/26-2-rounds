/* Emulator helpers. One Auth emulator (9099) and one Firestore emulator (8080) are shared by every suite.
   Firestore data is kept apart by project ID (demo-rounds, demo-cor2).
   The rules loaded in the emulator are tests/.work/firestore.rules: the repo's firestore.rules with the owner
   user ID below swapped in (kit/serve.sh writes it). */
const AU = 'http://127.0.0.1:9099';
const FSHOST = 'http://127.0.0.1:8080';
const OWNER_EMAIL = 'owner@example.com';
const OWNER_UID = 'tNfOFI7l7ERnOxdK9Cs3KFWMOCOf';
const j = (url, body, token) => fetch(url, { method: body ? 'POST' : 'GET', headers: Object.assign({ 'Content-Type': 'application/json' }, token ? { Authorization: 'Bearer ' + token } : {}), body: body ? JSON.stringify(body) : undefined }).then(async (r) => ({ status: r.status, data: await r.json().catch(() => null) }));
/* Signs an email in through the Auth emulator's email-link flow. Returns { uid, email, idToken, refreshToken }.
   Other reviewers share the code list, so it retries if somebody else used the code first. */
async function signIn(email) {
  for (let i = 0; i < 6; i++) {
    await j(AU + '/identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=k', { requestType: 'EMAIL_SIGNIN', email, continueUrl: 'http://localhost/', canHandleCodeInApp: true });
    const list = await j(AU + '/emulator/v1/projects/demo-rounds/oobCodes');
    const c = list.data.oobCodes.filter((x) => x.email === email).pop();
    const r = await j(AU + '/identitytoolkit.googleapis.com/v1/accounts:signInWithEmailLink?key=k', { email, oobCode: c.oobCode });
    if (r.status === 200) { return { uid: r.data.localId, email, idToken: r.data.idToken, refreshToken: r.data.refreshToken }; }
    await new Promise((res) => setTimeout(res, 300 + Math.random() * 500));
  }
  throw new Error('could not sign in ' + email);
}
/* The value to put in localStorage under "rounds262.auth" so the app starts signed in. owner: true is only honoured
   by the app's screens; Firestore itself decides from the rules. */
async function storedAuth(email) { const s = await signIn(email || OWNER_EMAIL); return { json: JSON.stringify({ uid: s.uid, email: s.email, refresh: s.refreshToken, owner: s.uid === OWNER_UID }), s }; }
const docs = (pid) => FSHOST + '/v1/projects/' + pid + '/databases/(default)/documents';
const clear = (pid) => fetch(FSHOST + '/emulator/v1/projects/' + pid + '/databases/(default)/documents', { method: 'DELETE' });
module.exports = { AU, FSHOST, OWNER_EMAIL, OWNER_UID, j, signIn, storedAuth, docs, clear };
