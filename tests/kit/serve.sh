#!/bin/sh
# Builds the test copies of the site in tests/.work and starts what the suites need. Safe to run again after any
# change to the app: the copies are rebuilt and anything already running is kept.
#   8262  the app without config.js (device only)
#   8263  the app wired to the local Firebase emulators (project demo-rounds)
#   8352  the app wired to the emulators (project demo-cor2, correctness suite)
#   8354  the app without config.js, for the correctness suite
#   9099 / 8080  Firebase Auth and Firestore emulators (need Java)
# It never serves the repo itself: js/config.js there is Mark's real Firebase project.
set -e
T=$(cd "$(dirname "$0")/.." && pwd)
R=$(cd "$T/.." && pwd)
W="$T/.work"
OWNER=tNfOFI7l7ERnOxdK9Cs3KFWMOCOf
mkdir -p "$W"

# A copy of the app without config.js
copy() {
  case "$1" in "$W"/?*) ;; *) echo "refusing to rebuild $1"; exit 1 ;; esac
  rm -rf "$1"
  mkdir -p "$1"
  (cd "$R" && git ls-files -co --exclude-standard | grep -v '^js/config.js$' | grep -v '^tests/' | tar cf - -T - | (cd "$1" && tar xf -))
  test ! -e "$1/js/config.js" || { echo "config.js leaked into $1"; exit 1; }
}
# Wire a copy to the local emulators under a test project ID
wire() {
  cat > "$1/js/config.js" <<JS
window.ROUNDS_CONFIG = {
  firebase: { apiKey: "fake-api-key-for-local-tests-0001", projectId: "$2" },
  emulator: { firestore: "http://127.0.0.1:8080", auth: "http://127.0.0.1:9099" }
};
JS
  sed -i.bak "s#connect-src 'self'#connect-src 'self' http://127.0.0.1:8080 http://127.0.0.1:9099#" "$1/index.html"
  rm -f "$1/index.html.bak"
}
up() { curl -s -o /dev/null -m 2 "http://127.0.0.1:$1/"; }

copy "$W/bare"
copy "$W/emu";     wire "$W/emu" demo-rounds
copy "$W/cor";     wire "$W/cor" demo-cor2
copy "$W/corbare"

# Rules with a test owner swapped in. The suites that sign in rewrite this file and the emulator reloads it.
sed "s/PASTE_YOUR_USER_ID_HERE/$OWNER/" "$R/firestore.rules" > "$W/firestore.rules"
cat > "$W/firebase.json" <<JSON
{
  "firestore": { "rules": "firestore.rules" },
  "emulators": {
    "auth": { "port": 9099, "host": "127.0.0.1" },
    "firestore": { "port": 8080, "host": "127.0.0.1" },
    "ui": { "enabled": false },
    "singleProjectMode": true
  }
}
JSON

if ! up 8080 || ! up 9099; then
  test -x "$T/node_modules/.bin/firebase" || { echo "Run npm install in tests/ first"; exit 1; }
  (cd "$W" && nohup "$T/node_modules/.bin/firebase" emulators:start --project demo-rounds --only auth,firestore > emu.log 2>&1 & echo $! > emu.pid)
  i=0
  until up 8080 && up 9099; do i=$((i + 1)); test $i -lt 120 || { echo "emulators did not start: see tests/.work/emu.log"; exit 1; }; sleep 1; done
fi
# The test owner's account (already there after the first run)
curl -s -o /dev/null -X POST "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-rounds/accounts" \
  -H "Authorization: Bearer owner" -H "Content-Type: application/json" \
  -d "{\"localId\":\"$OWNER\",\"email\":\"owner@example.com\",\"emailVerified\":true}" || true

for pair in "8262 bare" "8263 emu" "8352 cor" "8354 corbare"; do
  set -- $pair
  if ! up "$1"; then
    (nohup python3 -m http.server "$1" --bind 127.0.0.1 --directory "$W/$2" > /dev/null 2>&1 & echo $! > "$W/srv-$1.pid")
  fi
done
i=0
until up 8262 && up 8263 && up 8352 && up 8354; do i=$((i + 1)); test $i -lt 20 || { echo "a site server did not start"; exit 1; }; sleep 1; done
echo "test kit up"
