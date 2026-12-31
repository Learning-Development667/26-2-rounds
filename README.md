# 26.2 Rounds

Mark Brown's training app for the adidas Manchester Marathon on 18 April 2027. Steve pushes the wheelchair and Mark helps push. 26.2 Rounds is Mark Brown's personal fundraiser in aid of Pancreatic Cancer UK.

Live app: https://learning-development667.github.io/26-2-rounds/

Version 2 is a rebuild: one training plan, one person training, and his coach. The last version of the old app is v1.1.2, commit `719a541`, with all its tests.

## How it is built

- Plain HTML, CSS and JavaScript with no libraries, served by GitHub Pages from the `main` branch.
- `content/programme.js` holds the plan: the 15 weeks, every exercise, warm-up, stretch and level.
- `js/app.js` holds the app and `js/charts.js` draws the charts. `js/report.js` writes the weekly summary PDF. Styles are in `index.html`.
- Everything is saved on the device first. Signed in, it also syncs to one private Firebase document, `private/training`.
- `firestore.rules` holds the Firebase rules. Only the owner can write. The coach he has approved in Settings can read everything and add to the training log. Everything else is closed.

## Levels

Punch bag, walks and the two strength sessions each have ten levels. The app may suggest a change, but only a tap on Up the effort or Ease off makes one. Punch bag and walks go up one level a week at most.

## Punch bag timer

Times the rounds and rests and counts taps. A rest can't be cut short, and the next round waits for a tap unless Mark ticks the box to carry on by itself. The numbers go into the ordinary form to be checked and saved.

## Apple Health

Health Auto Export on Mark's iPhone sends his readings to a small Cloudflare Worker in `bridge/`, which saves them in his private Firebase space. The app shows them as recorded and never interprets them. See `bridge/README.md`.

## js/config.js

Mark's own file, holding only the Firebase web settings, which are safe to be public by design. Never overwrite it. Without it the app works on the device only.

## Tests

See `tests/README.md`.
