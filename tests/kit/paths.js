/* Where things are, so the suites run from any copy of the repo. */
const path = require('path');
const fs = require('fs');
const TESTS = path.join(__dirname, '..');
const ROOT = path.join(TESTS, '..');
const WORK = path.join(TESTS, '.work');
fs.mkdirSync(WORK, { recursive: true });
/* A path inside tests/.work (made on first use). A name ending in / is a folder. */
function work(name) {
  const p = path.join(WORK, name);
  fs.mkdirSync(name.endsWith('/') ? p : path.dirname(p), { recursive: true });
  return name.endsWith('/') ? p + path.sep : p;
}
module.exports = {
  ROOT, TESTS, WORK, work,
  REPO_RULES: path.join(ROOT, 'firestore.rules'),
  RULES_OUT: path.join(WORK, 'firestore.rules'),
  /* Chart.js from npm is byte for byte the file the app loads from jsDelivr, so its integrity hash matches */
  CHART: path.join(TESTS, 'node_modules', 'chart.js', 'dist', 'chart.umd.min.js'),
  AXE: path.join(TESTS, 'node_modules', 'axe-core', 'axe.min.js')
};
