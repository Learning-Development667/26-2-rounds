/* Made-up Health Auto Export sends, shaped like the app's REST API automation (JSON, version 2).
   Every figure here is invented for the tests. */
function pad(n) { return (n < 10 ? '0' : '') + n; }
function stamp(day, mins, secs) { return day + ' ' + pad(Math.floor(mins / 60)) + ':' + pad(mins % 60) + ':' + pad(secs || 0) + ' +0000'; }
/* A steady made-up wave so the numbers are the same every run */
function wave(i, base, amp) { return Math.round((base + amp * Math.sin(i / 37)) * 10) / 10; }

/* One day: heart rate every minute from 07:00 to 21:59, hourly steps and pushes, the night's sleep in one row,
   resting heart rate, HRV, blood oxygen, and one 45 minute boxing workout at 08:00 */
function day(iso, opt) {
  opt = opt || {};
  const from = opt.from != null ? opt.from : 7 * 60, to = opt.to != null ? opt.to : 22 * 60;
  const hr = [], steps = [], pushes = [], energy = [];
  for (let m = from; m < to; m++) {
    const v = m >= 480 && m < 525 ? 120 + ((m - 480) % 9) * 4 : wave(m, 72, 6);
    hr.push({ date: stamp(iso, m), Min: v - 3, Avg: v, Max: v + 4 });
  }
  for (let h = Math.ceil(from / 60); h < to / 60; h++) {
    steps.push({ date: stamp(iso, h * 60), qty: 100 + h * 10 });
    pushes.push({ date: stamp(iso, h * 60), qty: 50 });
    energy.push({ date: stamp(iso, h * 60), qty: 20.5 });
  }
  const metrics = [
    { name: 'heart_rate', units: 'count/min', data: hr },
    { name: 'step_count', units: 'count', data: steps },
    { name: 'push_count', units: 'count', data: pushes },
    { name: 'active_energy', units: 'kcal', data: energy },
    { name: 'resting_heart_rate', units: 'count/min', data: [{ date: stamp(iso, 6 * 60), qty: 58 }] },
    { name: 'heart_rate_variability', units: 'ms', data: [{ date: stamp(iso, 3 * 60), qty: 41.2 }, { date: stamp(iso, 5 * 60), qty: 44.8 }] },
    { name: 'blood_oxygen_saturation', units: '%', data: [{ date: stamp(iso, 2 * 60), qty: 96 }, { date: stamp(iso, 4 * 60), qty: 98 }] }
  ];
  if (!opt.noSleep) {
    metrics.push({ name: 'sleep_analysis', units: 'hr', data: [{ date: iso, sleepStart: stamp(prev(iso), 23 * 60 + 10), sleepEnd: stamp(iso, 6 * 60 + 40), inBedStart: stamp(prev(iso), 22 * 60 + 50), inBedEnd: stamp(iso, 6 * 60 + 55), asleep: 0, totalSleep: 7.0, core: 3.75, deep: 1.25, rem: 2.0, awake: 0.5, inBed: 8.08 }] });
  }
  const workouts = [];
  if (!opt.noWorkout && from <= 480 && to >= 525) {
    const hrData = [];
    for (let s = 0; s < 45 * 60; s += 5) { const m = 480 + Math.floor(s / 60); const v = 120 + ((m - 480) % 9) * 4; hrData.push({ date: stamp(iso, m, s % 60), Min: v - 2, Avg: v, Max: v + 2 }); }
    workouts.push({ id: 'W-' + iso, name: 'Boxing', start: stamp(iso, 480), end: stamp(iso, 525), duration: 2700,
      activeEnergyBurned: { qty: 312.4, units: 'kcal' }, intensity: { qty: 7.1, units: 'kcal/hr·kg' },
      heartRateData: hrData, heartRateRecovery: [{ date: stamp(iso, 526), Avg: 130 }, { date: stamp(iso, 527), Avg: 112 }, { date: stamp(iso, 528), Avg: 101 }] });
  }
  return { data: { metrics, workouts } };
}
function prev(iso) { return new Date(Date.parse(iso + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10); }

/* The same night sent stage by stage instead of in one row */
function stages(iso) {
  const rows = [['core', 23 * 60 + 10, 60], ['deep', 23 * 60 + 70, 45], ['rem', 23 * 60 + 115, 30], ['awake', 23 * 60 + 145, 10], ['core', 23 * 60 + 155, 120]];
  return { data: { metrics: [{ name: 'sleep_analysis', units: 'hr', data: rows.map(([v, start, len]) => {
    const a = start, b = start + len;
    const at = (m) => (m >= 1440 ? stamp(iso, m - 1440) : stamp(prev(iso), m));
    return { startDate: at(a), endDate: at(b), value: v === 'rem' ? 'REM' : v.charAt(0).toUpperCase() + v.slice(1), qty: len / 60, source: 'Watch' };
  }) }], workouts: [] } };
}

/* A very busy day: heart rate every second all day, to check the bridge thins it to fit one document */
function busy(iso) {
  const hr = [];
  for (let s = 0; s < 86400; s += 1) { const m = Math.floor(s / 60); hr.push({ date: stamp(iso, m, s % 60), qty: wave(s / 60, 70, 8) }); }
  const energy = [];
  for (let s = 0; s < 86400; s += 10) { const m = Math.floor(s / 60); energy.push({ date: stamp(iso, m, s % 60), qty: 0.12 }); }
  return { data: { metrics: [{ name: 'heart_rate', units: 'count/min', data: hr }, { name: 'basal_energy_burned', units: 'kcal', data: energy }], workouts: [] } };
}

module.exports = { day, stages, busy, prev };
