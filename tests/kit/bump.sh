#!/bin/sh
# kit/bump.sh OLD NEW : moves the version everywhere it lives (scripts.js and sw.js VERSION, both ?v= in
# index.html; Settings shows VERSION), then runs node --check on the app's files.
set -e
R=$(cd "$(dirname "$0")/../.." && pwd)
O=$(echo "$1" | sed 's/\./\\./g')
grep -q "var VERSION = '$1';" "$R/js/scripts.js" || { echo "scripts.js is not at $1"; exit 1; }
sed -i.bak "s/var VERSION = '$O';/var VERSION = '$2';/" "$R/js/scripts.js"
sed -i.bak "s/const VERSION = '$O';/const VERSION = '$2';/" "$R/sw.js"
sed -i.bak "s/plan\.js?v=$O\"/plan.js?v=$2\"/; s/scripts\.js?v=$O\"/scripts.js?v=$2\"/" "$R/index.html"
rm -f "$R/js/scripts.js.bak" "$R/sw.js.bak" "$R/index.html.bak"
grep -c "$2" "$R/js/scripts.js" "$R/sw.js" "$R/index.html"
for f in js/scripts.js content/plan.js sw.js; do node --check "$R/$f"; done
echo "bumped to $2, node --check ok"
