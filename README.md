# 26.2 Rounds

Mark Brown's training app for the adidas Manchester Marathon on 18 April 2027, which he is doing in a day wheelchair with his friend Steve. 26.2 Rounds is Mark Brown's personal fundraiser in aid of Pancreatic Cancer UK.

Live app: https://learning-development667.github.io/26-2-rounds/

Supporter page: https://learning-development667.github.io/26-2-rounds/#/supporters

## How it is built

- Plain HTML, CSS and JavaScript, served by GitHub Pages from the `main` branch.
- `js/scripts.js` holds all the app code. `content/plan.js` holds the training plan. Styles are in `index.html`.
- Charts use Chart.js 4.6.3 from jsDelivr, pinned to one file with an integrity hash and loaded only when a chart is on screen. Every chart has a table, and the tables show on their own if the library cannot load.
- Mark can download all his data from Settings, as one JSON file or as CSV tables.
- Everything is saved on the device first. When `js/config.js` is present and Mark is signed in, his log also syncs to his own Firebase project.
- Private data (chemo and away dates, weight, breathlessness, the safety log, Apple Health readings, unshared diary entries) is only ever stored on Mark's devices and in his private Firebase space. Firestore security rules in `firestore.rules` stop anyone else reading it.

## Apple Health

Health Auto Export on Mark's iPhone sends his Apple Health readings (heart rate, sleep, workouts, pushes and the rest) to a small Cloudflare Worker on the free plan in `bridge/`, which saves them in his private Firebase space, one document a day. The app shows them under How I feel, as recorded and never interpreted. They are never on the supporter page. See `bridge/README.md`.

## js/config.js

Mark creates this file himself. It holds only the Firebase web settings, which are safe to be public by design:

```js
window.ROUNDS_CONFIG = {
  firebase: {
    apiKey: "...",
    authDomain: "...",
    projectId: "...",
    storageBucket: "...",
    messagingSenderId: "...",
    appId: "..."
  }
};
```

Without this file the app works on the device only, and nothing is sent anywhere.

## Tests

Every check the app has passed is kept in `tests/`. See `tests/README.md` for what they cover and how to run them. The chemo and away dates in the tests are made up.
