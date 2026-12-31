# 26.2 Rounds: tests

These drive the real app in a headless browser, against local copies of the site and the local Firebase emulators. They never touch the live Firebase project. **Never put real private dates or health details in any file in this repository.**

| Suite | What it covers |
| --- | --- |
| `app/plan` | The 15 weeks, every session at every level, and that no level is a big jump |
| `app/screens` | Every screen on one device, logging, levels, the fitness test, charts, layout at four widths, accessibility (axe, WCAG 2.2 AA) and touch sizes |
| `app/pdf` | The weekly summary PDF: what is in it, that nothing private can be, the logo untouched, and no shadows or see-through parts |
| `app/timer` | The punch bag round timer: rounds, rests, the tap counter, pausing, a locked phone, and what ends up in the form |
| `app/signin` | Signing in to the home screen app: the emailed link opens the browser, is copied across, and the sign-in lasts after closing |
| `app/sync` | Two devices kept in step, offline, removed logs, health readings, and the coach asking, being approved, logging and being removed |
| `rules/rules` | The Firebase rules |
| `bridge/bridge-test` | The Apple Health bridge, with made-up readings |

## How to run them

You need Node.js 20 or later and Java 11 or later.

1. In the `tests` folder, once: `npm install`
2. Outside a Claude Code cloud session, also: `npm install --no-save playwright` then `npx playwright install chromium`
3. Start the local copies: `sh kit/serve.sh` (again after any change to the app)
4. Run everything: `node run-all.js`, or one suite: `node run-all.js sync`
5. When finished: `sh kit/stop.sh`

`sh kit/bump.sh 2.0.0 2.0.1` moves the version everywhere and runs `node --check`.
