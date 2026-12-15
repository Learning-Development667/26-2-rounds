/* 26.2 Rounds: the training plan. Data only, no logic.
   Dates are worked out in js/scripts.js from the start date, the weekly
   template. Days run 0 = Monday
   to 6 = Sunday. */
var PLAN = {
  start: '2026-12-14',
  race: '2027-04-18',
  raceName: 'adidas Manchester Marathon',

  /* 7.1 Weekly template */
  template: [
    { kind: 'strengthA', when: '08:00, 60 min' },
    { kind: 'bag', when: '08:00, 45 to 60 min' },
    { kind: 'yoga', when: 'Flexible', optional: true },
    { kind: 'strengthB', when: '08:00, 60 min' },
    { kind: 'chair', when: '08:00 or after 17:00' },
    { kind: 'rest', when: '' },
    { kind: 'long', when: 'Morning' }
  ],

  /* 7.2 Phases */
  phases: {
    test: {
      name: 'Test week',
      guide: 'Start Line test on Friday 18 December.'
    },
    foundation: {
      name: 'Foundation',
      sets: '2 to 3', reps: '10 to 12', repRange: [10, 12], effort: '6 to 7',
      bag: { rounds: 6, work: 120, rest: 60, label: '6 rounds of 2 min, 1 min rest' }
    },
    light: {
      name: 'Lighter week',
      sets: '2', reps: '15', effort: '6',
      bag: { rounds: 3, work: 120, rest: 0, shadow: true, label: 'Shadow boxing: 3 rounds of 2 min' }
    },
    build: {
      name: 'Build',
      sets: '3 to 4', reps: '8 to 12', repRange: [8, 12], effort: '7 to 8',
      bag: { rounds: 8, work: 120, rest: 60, label: '8 rounds of 2 min, 1 min rest' }
    },
    race: {
      name: 'Race-specific',
      sets: '2 to 3', reps: '10', repRange: [10, 10], effort: '7',
      bag: { rounds: 6, work: 180, rest: 60, label: '6 rounds of 3 min, 1 min rest' }
    },
    taper: {
      name: 'Taper',
      halfSets: true, effort: '6',
      bag: { rounds: 4, work: 120, rest: 60, label: '4 rounds of 2 min, 1 min rest' }
    }
  },

  /* 7.4 Weeks. "long" is the Sunday long push in minutes.
     "days" overrides the weekly template for that week only.
     "pin" weeks stay on their calendar dates when a week is repeated. */
  weeks: [
    { n: 0, phase: 'test', long: null, pin: true,
      days: { 0: { kind: 'rest' }, 1: { kind: 'rest' }, 2: { kind: 'rest' },
              3: { kind: 'rest' }, 4: { kind: 'test', test: 'start' }, 6: { kind: 'rest' } },
      note: 'Test week. Day one is the Start Line test on Friday 18 December. Training starts on Monday 21 December.' },
    { n: 1, phase: 'foundation', long: null, days: { 6: { kind: 'band' } } },
    { n: 2, phase: 'foundation', long: null, days: { 6: { kind: 'band' } } },
    { n: 3, phase: 'foundation', long: 20 },
    { n: 4, phase: 'foundation', long: 30 },
    { n: 5, phase: 'foundation', long: 40 },
    { n: 6, phase: 'light', long: null, pin: true,
      days: { 0: { kind: 'bands' }, 3: { kind: 'bands' }, 4: { kind: 'bands' }, 6: { kind: 'rest' } },
      note: 'Lighter week. No long push.' },
    { n: 7, phase: 'build', long: 45 },
    { n: 8, phase: 'build', long: 60 },
    { n: 9, phase: 'build', long: 75 },
    { n: 10, phase: 'build', long: 60 },
    { n: 11, phase: 'build', long: 90 },
    { n: 12, phase: 'build', long: 75 },
    { n: 13, phase: 'race', long: 105 },
    { n: 14, phase: 'race', long: 120 },
    { n: 15, phase: 'race', long: 180, longNote: 'With Steve. Mark pushes 120 min of the 180.' },
    { n: 16, phase: 'taper', long: 90 },
    { n: 17, phase: 'taper', long: null, pin: true,
      days: { 2: { kind: 'easy', mins: 20 }, 4: { kind: 'easy', mins: 20 }, 6: { kind: 'race' } } }
  ],

  /* Fixed calendar dates */
  fixed: {
    '2026-12-25': { kind: 'off', title: 'Christmas Day', note: 'Day off.' }
  },
  tests: [
    { id: 'start', name: 'Start Line test', dates: ['2026-12-18'] },
    { id: 'retest1', name: 'Retest 1', dates: ['2027-01-22'] },
    { id: 'retest2', name: 'Retest 2', dates: ['2027-03-12'] }
  ],

  /* Mark's chemo and away dates are private. They live only in his own saved log and his private
     synced copy, never in this file. */

  /* The Donate button opens this page unless Mark has put another one in Settings */
  jgPage: 'https://www.justgiving.com/page/manchestermarathon2027-markbrown',

  text: {
    chemo: 'Chemo day. Rest, or 20 minutes of yoga if you feel good.',
    chemoNearRace: 'Chemo is close to race day. Worth asking your oncologist about timing.',
    bag: 'Wraps and gloves on. Feet planted. Breathe out on every punch.',
    chair: 'Grab behind the top. Long smooth push. Let go. Hands drop below the rim on the way back.',
    long: 'Effort 5 to 6. You should be able to chat the whole way.',
    fuel: 'After the first hour: 30 to 60 g carbs an hour, plus water with electrolytes.',
    fuelFromWeek: 8,
    noChair: 'Band circuit until "I have a chair" is ticked in Settings.',
    easy: 'Easy day after chemo',
    cancelled: 'A cancelled session is not moved to another day.',
    endRounds: 'The bag is losing.'
  },

  /* 6.4 The safety card. Fixed text, shown word for word. Do not edit
     without Mark's say-so. */
  safety: {
    title: "Something's not right",
    items: [
      { lead: 'Stop now and call 999', text: 'if you have chest pain, sudden or severe breathlessness, cough up blood, faint, or have sudden weakness on one side.' },
      { lead: 'Call your acute oncology or chemo helpline', text: 'if you have a temperature at or above the level your team gave you, new pain or swelling in one calf, unusual bleeding or bruising, or black stools.' },
      { lead: 'Otherwise:', text: 'stop the session, rest, and log how you feel. We will test and adjust.' }
    ],
    foot: 'This is not medical advice.'
  },

  /* 6.1 Optional reasons for cancelling a day, and for stopping early */
  cancelReasons: [
    { id: 'unwell', label: 'Unwell' },
    { id: 'busy', label: 'Busy' },
    { id: 'away', label: 'Away' },
    { id: 'other', label: 'Other' }
  ],
  stopReasons: [
    { id: 'unwell', label: 'Felt unwell' },
    { id: 'pain', label: 'Pain' },
    { id: 'breath', label: 'Out of breath' },
    { id: 'tired', label: 'Too tired' },
    { id: 'other', label: 'Other' }
  ],

  /* 6.3 Round timer: seconds of "get ready" before round 1, and when the
     warning sounds before the end of a round or a rest */
  roundTimer: { ready: 10, warn: 10 },

  /* 7.5 Warm-up for all strength and chair sessions (8 min) */
  warmup: [
    'Arm circles, 30 s each way',
    'Band pull-aparts, 2 x 15',
    'Band external rotations, 2 x 12 each arm',
    'One light set of the first exercise'
  ],

  /* Exercise library. mode: db = dumbbell (weight and reps), reps = reps only,
     timed = seconds. "start" names the Start Line test lift used for the
     starting weight; direct = false means it is the closest tested lift. */
  exercises: {
    'db-bench': { name: 'Dumbbell bench press', cue: 'Elbows about 45 degrees from the body', mode: 'db', start: 'bench10', direct: true },
    'db-shoulder': { name: 'Seated dumbbell shoulder press', cue: 'Palms facing, back supported', mode: 'db', start: 'shoulder10', direct: true },
    'tri-lying': { name: 'Lying triceps extension', cue: 'Slow lowering', mode: 'db', start: 'tri10', direct: false },
    'band-pushdown': { name: 'Band triceps pushdown', cue: 'Anchor high', mode: 'reps' },
    'band-facepull': { name: 'Band face pull', cue: 'To forehead, thumbs back', mode: 'reps' },
    'band-extrot': { name: 'Band external rotation', cue: 'Elbow tucked', mode: 'reps' },
    'deadbug': { name: 'Dead bug', cue: 'Lower back to floor', mode: 'reps' },
    'row-chest': { name: 'Chest-supported dumbbell row', cue: 'Incline bench, face down', mode: 'db', start: 'row10', direct: true },
    'row-onearm': { name: 'One-arm dumbbell row', cue: 'Hand on bench, feet on floor', mode: 'db', start: 'row10', direct: false },
    'band-pulldown': { name: 'Band straight-arm pulldown', cue: 'Drives the push', mode: 'reps' },
    'curl': { name: 'Dumbbell biceps curl', cue: 'The buildings', mode: 'db', start: 'curl10', direct: true },
    'hammer': { name: 'Hammer curl', cue: 'Forearms and grip', mode: 'db', start: 'curl10', direct: false },
    'shrug': { name: 'Dumbbell shrugs', cue: 'Up to 20 kg', mode: 'db', maxKg: 20 },
    'band-pullapart': { name: 'Band pull-aparts', cue: '', mode: 'reps' },
    'farmer': { name: "Farmer's hold", cue: 'Stand tall', mode: 'timed' },
    'sideplank': { name: 'Side plank', cue: 'Forearm', mode: 'timed' },
    'pallof': { name: 'Band Pallof press', cue: '', mode: 'reps' },
    'trunk-rot': { name: 'Seated band trunk rotation', cue: '', mode: 'reps' },
    'band-stroke': { name: 'Band push stroke', cue: '', mode: 'timed' },
    'band-row': { name: 'Band row', cue: '', mode: 'reps' },
    'band-chest': { name: 'Band chest press', cue: '', mode: 'reps' },
    'band-curl': { name: 'Band curl', cue: '', mode: 'reps' },
    'shadow': { name: 'Shadow boxing', cue: '', mode: 'timed' },
    'bag-rounds': { name: 'Rounds on the bag', cue: '', mode: 'reps', unit: 'rounds' },
    'chair-int': { name: 'Intervals', cue: '', mode: 'timed' }
  },

  /* Sessions. reps and secs are [low, high]. phaseReps = the rep range
     follows the phase table (7.2). each = per arm or per side. */
  sessions: {
    strengthA: {
      title: 'Strength A: push', short: 'Strength A', warm: true,
      items: [
        { ex: 'db-bench', sets: 3, reps: [10, 12], phaseReps: true },
        { ex: 'db-shoulder', sets: 3, reps: [10, 12], phaseReps: true },
        { ex: 'tri-lying', sets: 3, reps: [12, 12] },
        { ex: 'band-pushdown', sets: 2, reps: [15, 20] },
        { ex: 'band-facepull', sets: 3, reps: [15, 15] },
        { ex: 'band-extrot', sets: 2, reps: [15, 15], each: 'arm' },
        { ex: 'deadbug', sets: 3, reps: [8, 8], each: 'side' }
      ]
    },
    strengthB: {
      title: 'Strength B: pull and grip', short: 'Strength B', warm: true,
      items: [
        { ex: 'row-chest', sets: 3, reps: [10, 12], phaseReps: true },
        { ex: 'row-onearm', sets: 3, reps: [10, 12], phaseReps: true, each: 'arm' },
        { ex: 'band-pulldown', sets: 3, reps: [15, 15] },
        { ex: 'curl', sets: 3, reps: [10, 12], phaseReps: true },
        { ex: 'hammer', sets: 2, reps: [12, 12] },
        { ex: 'shrug', sets: 3, reps: [12, 12] },
        { ex: 'band-pullapart', sets: 3, reps: [15, 15] },
        { ex: 'farmer', sets: 3, secs: [30, 45] },
        { ex: 'sideplank', sets: 3, secs: [20, 30], each: 'side' }
      ]
    },
    bag: {
      title: 'Bag of Cancer + core', short: 'Bag of Cancer',
      core: [
        { ex: 'pallof', sets: 3, reps: [10, 10], each: 'side' },
        { ex: 'trunk-rot', sets: 2, reps: [12, 12], each: 'side' }
      ]
    },
    chair: {
      title: 'Chair intervals', short: 'Chair intervals', warm: true,
      byPhase: {
        foundation: { sets: 5, work: 180, label: '5 x (3 min steady, 2 min easy)' },
        build: { sets: 6, work: 300, label: '6 x (5 min steady, 2 min easy), then 3 gentle slopes' },
        race: { sets: 3, work: 600, label: '3 x 10 min race pace, 3 min easy between' },
        taper: { sets: 3, work: 300, label: '3 x 5 min steady' }
      }
    },
    band: {
      title: 'Band circuit', short: 'Band circuit',
      note: '3 rounds. Work down the list, then rest 1 min.',
      items: [
        { ex: 'band-stroke', sets: 3, secs: [120, 120] },
        { ex: 'band-row', sets: 3, reps: [15, 15] },
        { ex: 'band-pullapart', sets: 3, reps: [15, 15] },
        { ex: 'band-pushdown', sets: 3, reps: [15, 15] }
      ]
    },
    long: { title: 'Long push', short: 'Long push' },
    easy: { title: 'Easy push', short: 'Easy push' },
    race: { title: 'Race day', short: 'Race day' },
    travel: {
      title: 'Travel session', short: 'Travel',
      note: 'Bands only. About 30 min.',
      items: [
        { ex: 'band-chest', sets: 2, reps: [15, 15] },
        { ex: 'band-row', sets: 2, reps: [15, 15] },
        { ex: 'band-pullapart', sets: 2, reps: [15, 15] },
        { ex: 'band-pushdown', sets: 2, reps: [15, 15] },
        { ex: 'band-curl', sets: 2, reps: [15, 15] },
        { ex: 'band-extrot', sets: 2, reps: [15, 15] },
        { ex: 'shadow', sets: 3, secs: [120, 120] }
      ]
    },
    bands: {
      title: 'Bands session', short: 'Bands',
      note: 'Bands only. About 30 min.',
      items: [
        { ex: 'band-chest', sets: 2, reps: [15, 15] },
        { ex: 'band-row', sets: 2, reps: [15, 15] },
        { ex: 'band-pullapart', sets: 2, reps: [15, 15] },
        { ex: 'band-pushdown', sets: 2, reps: [15, 15] },
        { ex: 'band-curl', sets: 2, reps: [15, 15] },
        { ex: 'band-extrot', sets: 2, reps: [15, 15] },
        { ex: 'shadow', sets: 3, secs: [120, 120] }
      ]
    },
    yoga: { title: 'Yoga or mobility', short: 'Yoga', mins: 20 }
  },

  /* Bag of Cancer rounds. Build phase adds rounds 7 and 8. */
  rounds: [
    { n: 1, theme: 'Sizing it up', what: 'Jabs only. Wrist straight, first two knuckles.' },
    { n: 2, theme: 'One-two', what: 'Jab, cross. Turn the back hip.' },
    { n: 3, theme: 'Find the gaps', what: 'Jab, cross, hook.' },
    { n: 4, theme: 'Body shots', what: 'Uppercuts and hooks to the middle: straight at the tumour.' },
    { n: 5, theme: 'Power round', what: '10 s hard, 20 s easy. Effort 7 at most.' },
    { n: 6, theme: 'Final bell', what: 'Own combinations. Last 10 s: everything left, one last punch to finish it.' }
  ],
  extraRounds: [
    { n: 7, repeat: 2 },
    { n: 8, repeat: 4 }
  ],

  /* 7.3 Start Line test and retests */
  testBody: [
    { id: 'weight', label: 'Weight', unit: 'kg', cue: 'KG', dec: true, max: 250 },
    { id: 'rhr', label: 'Resting heart rate', unit: 'bpm', cue: 'BPM', max: 220 },
    { id: 'armL', label: 'Left upper arm', unit: 'cm', cue: 'CM', dec: true, max: 80 },
    { id: 'armR', label: 'Right upper arm', unit: 'cm', cue: 'CM', dec: true, max: 80 }
  ],
  testItems: [
    { id: 'pressups', label: 'Press-ups', unit: 'reps', cue: 'REPS', max: 200, style: true },
    { id: 'bench10', label: 'Dumbbell bench press', sub: '10-rep weight', unit: 'kg', cue: 'KG', dec: true, max: 60, lift: true },
    { id: 'shoulder10', label: 'Seated shoulder press', sub: '10-rep weight', unit: 'kg', cue: 'KG', dec: true, max: 60, lift: true },
    { id: 'row10', label: 'Chest-supported row', sub: '10-rep weight', unit: 'kg', cue: 'KG', dec: true, max: 60, lift: true },
    { id: 'curl10', label: 'Biceps curl', sub: '10-rep weight', unit: 'kg', cue: 'KG', dec: true, max: 60, lift: true },
    { id: 'tri10', label: 'Overhead triceps extension', sub: '10-rep weight', unit: 'kg', cue: 'KG', dec: true, max: 60, lift: true },
    { id: 'plank', label: 'Plank', sub: 'Stops at 120 seconds', unit: 'sec', cue: 'SECS', max: 120, timed: true },
    { id: 'stroke', label: 'Band push stroke', sub: 'Reps in 2 minutes', unit: 'reps', cue: 'REPS', max: 400, countdown: 120 },
    { id: 'bagEffort', label: 'Bag round effort', sub: '1 to 10', scale: [1, 10] }
  ],
  startPercent: 70,
  dumbbellChoices: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 12.5, 14, 15, 16, 17.5, 18, 20]
};

if (typeof window !== 'undefined') { window.PLAN = PLAN; }
if (typeof module !== 'undefined') { module.exports = PLAN; }
