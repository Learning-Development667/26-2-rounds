#!/bin/sh
# kit/bump.sh OLD NEW : moves the version everywhere it lives (app.js and sw.js VERSION, every ?v= in
# index.html; Settings shows VERSION), then runs node --check on the app's files.
set -e
R=$(cd "$(dirname "$0")/../.." && pwd)
O=$(echo "$1" | sed 's/\./\\./g')
grep -q "var VERSION = '$1';" "$R/js/app.js" || { echo "app.js is not at $1"; exit 1; }
sed -i.bak "s/var VERSION = '$O';/var VERSION = '$2';/" "$R/js/app.js"
sed -i.bak "s/const VERSION = '$O';/const VERSION = '$2';/" "$R/sw.js"
sed -i.bak "s/programme\.js?v=$O\"/programme.js?v=$2\"/; s/app\.js?v=$O\"/app.js?v=$2\"/; s/charts\.js?v=$O\"/charts.js?v=$2\"/; s/report\.js?v=$O\"/report.js?v=$2\"/" "$R/index.html"
rm -f "$R/js/app.js.bak" "$R/sw.js.bak" "$R/index.html.bak"
grep -c "$2" "$R/js/app.js" "$R/sw.js" "$R/index.html"
for f in js/app.js js/charts.js js/report.js content/programme.js sw.js; do node --check "$R/$f"; done
echo "bumped to $2, node --check ok"
