# Health bridge

A small Cloudflare Worker on the free plan. The Health Auto Export app on Mark's iPhone sends his Apple Health
readings here, and the bridge saves them in his private area of the app's Firebase project, one document a day:
`private/state/health/{YYYY-MM-DD}`. The app reads the day summaries. Nothing is public and nothing is interpreted.

## What it keeps

Everything Health Auto Export sends, as recorded:

- every metric (heart rate, resting heart rate, heart rate variability, blood oxygen, breathing rate, steps,
  wheelchair pushes and distance, active and resting energy, exercise minutes, VO2 max, wrist temperature and the rest)
- sleep, either the night in one row, in several pieces, or stage by stage. Pieces are added together, and it counts
  towards the day it ended (from 6 in the evening, the next day)
- workouts, with every figure they carry, the heart rate through the workout (a point a minute) and the
  heart rate recovery after it

Each day document holds `day`, `at` (when it was last written), `sum` (the figures the app shows: totals for
things that add up, lowest, highest, average and last reading for everything else, heart rate hour by hour,
sleep and workouts) and `json` (every reading, merged across sends). Sending the same readings twice changes
nothing. A very busy day is thinned to one reading a minute so it still fits one document.

## Routes

- `GET /ping` is it running
- `POST /health` Health Auto Export's JSON, with the header `X-Rounds-Key: <HEALTH_KEY>`
- `GET /last` what the last send held (counts, metric names, anything skipped), same header

## Secrets

Never in this repository. The deploy workflow (`.github/workflows/deploy-bridge.yml`) passes them to Cloudflare
from four GitHub repository secrets:

- `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`
- `HEALTH_KEY` a long random string that Health Auto Export sends in the `X-Rounds-Key` header (at least 16 characters)
- `FIREBASE_SERVICE_ACCOUNT` the service account JSON for the Firebase project

## Free plan limits

About 50 calls out per send and a little CPU time per send. The bridge reads every day in a send in one call and
writes them in one or two, so a catch-up of many days costs the same as one. Keep sends small by sending
"since last sync" every hour or so, rather than months at once.

## Tests

`tests/bridge/bridge-test.js` runs the bridge in Node against the local Firestore emulator with made-up readings,
then opens the app signed in as the test owner. Start the kit first: `sh tests/kit/serve.sh`, then
`node tests/run-all.js bridge`.
