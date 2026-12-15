# 26.2 Rounds: tests

Every check the app has been through, kept so nothing is lost. They drive the real app in a headless Chromium browser, against local copies of the site and the local Firebase emulators. They never touch the live Firebase project.

## The dates in these tests are made up

The chemo and away dates in `kit/dates.js` are invented. Mark's real dates are private: they live only on his own devices and in his private synced copy. **Never put a real chemo or away date into any file in this folder or anywhere else in the repo.**

## What each folder checks

| Folder | What it covers |
| --- | --- |
| `device/` | Today, the diary, sessions, timers, chemo and away editing, cancel, repeat a week, retests, layout on phone, iPad and Mac, keyboard use |
| `stage4/` | Stage 3 decisions (dates moved into private settings, clean-up of old phones), Stage 4 features (progress charts, weights, exports, supporter page), the Friday test day, the supporter page when charts fail to load |
| `sync/` | Signing in and syncing between devices: merges, conflicts, offline, deletes, the public supporter summary |
| `rules/` | The Firestore security rules: only the owner can read or write private data, size limits |
| `correctness/` | Edge cases: old versions of saved data, two devices at once, bad input, timers across restarts |
| `a11y/` | axe accessibility checks on every screen, at phone, tablet and desktop widths, at 100% and 200% text size |
| `bridge/` | The Apple Health bridge with made-up Health Auto Export sends: keys, totals, sleep, workouts, re-sends, big catch-ups, the rules, and the app showing the readings |
| `plan/` | `compare.js` shows every day of the plan before and after a change to `content/plan.js` |

## How to run them

You need Node.js 20 or later and Java 11 or later (the Firebase emulators need Java).

1. Open a terminal in the `tests` folder of the repo.
2. Install the test tools (once): `npm install`
3. If you are not in a Claude Code cloud session, also install the browser: `npm install --no-save playwright` then `npx playwright install chromium`
4. Start the local copies and emulators: `sh kit/serve.sh`
5. Run everything (about 25 minutes): `node run-all.js`
6. Or the quicker set (about 15 minutes): `node run-all.js --quick`
7. Or one area only, for example: `node run-all.js sync`
8. Read the summary at the end. A suite's full output is in `.work/logs`.
9. When finished: `sh kit/stop.sh`

Run `sh kit/serve.sh` again after any change to the app, so the test copies are rebuilt.

## Before changing the plan

1. Make the change to `content/plan.js`.
2. Run `sh kit/serve.sh`
3. Run `node plan/compare.js` to list every day whose session changed compared with the last commit. Give a tag or commit to compare with something else, for example `node plan/compare.js v1.0.0`
4. Check that only the days you meant to change are listed.

## Bumping the version

`sh kit/bump.sh 1.0.1 1.0.2` changes the version in `js/scripts.js`, `sw.js` and `index.html` together, then runs `node --check`.

## Notes

- `.work/` and `node_modules/` are rebuilt on demand and are not committed.
- The test copies get a fake Firebase config pointing at the emulators. The real `js/config.js` is never copied or served.
- Chart.js comes from npm at the exact version the app loads, so its integrity hash matches.
- The chart suites serve Chart.js from `node_modules`. The other suites let the app fetch it as normal; where that is not possible (as in a Claude Code cloud session) the Progress screen shows its tables instead, which the suites accept.
