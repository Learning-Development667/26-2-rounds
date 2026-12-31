/* 26.2 Rounds: the training programme, 4 January to 18 April 2027.
   Everything the app shows about what to do lives here. The app works out each day from this file, the
   levels Mark has chosen, and what he has logged. No private dates belong in this file. */
var PROGRAMME = (function () {
  'use strict';

  var start = '2027-01-04';   /* Monday of week 1: the baseline test */
  var race = '2027-04-18';    /* Manchester Marathon, Sunday of week 15 */

  var phases = [
    { from: 1, to: 4, name: 'Foundations', aim: 'Learn the moves, gentle heart and lung work, build the habit.' },
    { from: 5, to: 8, name: 'Build', aim: 'A little more each week: more rounds, more reps, longer walks.' },
    { from: 9, to: 12, name: 'Endurance', aim: 'Longer sessions and repeated efforts, ready to help push for hours.' },
    { from: 13, to: 14, name: 'Peak', aim: 'Your longest sessions. Rehearse race day with Steve if the chair has arrived.' },
    { from: 15, to: 15, name: 'Taper and race', aim: 'Ease right back so you arrive fresh. Race day is Sunday.' }
  ];

  /* Mondays of these weeks are a fitness test in place of Strength A. Week 1 is the baseline. */
  var testWeeks = [1, 5, 9, 13];

  /* A normal week, Monday first. Wednesday has no training; Thursday is always light. */
  var week = ['strengthA', 'walkShort', 'rest', 'light', 'strengthB', 'bag', 'walkLong'];
  /* Race week */
  var taperWeek = ['taperStrength', 'taperWalk', 'rest', 'light', 'rest', 'loosen', 'race'];

  /* Tracks hold the levels. Heart and lung (cv) tracks may only go up one level a week. */
  var tracks = {
    strengthA: { name: 'Strength A', short: 'Push and pull', cv: false },
    strengthB: { name: 'Strength B', short: 'Core, grip and shoulders', cv: false },
    bag: { name: 'Punch bag', short: 'Easy heart and lung rounds', cv: true },
    walk: { name: 'Walks', short: 'Tuesday and Sunday walks', cv: true }
  };
  var maxLevel = 10;

  /* How a strength level is made: rounds, and steps added to each exercise's starting number */
  var strengthLevels = [
    null,
    { rounds: 2, step: 0 }, { rounds: 2, step: 1 }, { rounds: 3, step: 0 }, { rounds: 3, step: 1 }, { rounds: 3, step: 2 },
    { rounds: 4, step: 1 }, { rounds: 4, step: 2 }, { rounds: 4, step: 3 }, { rounds: 4, step: 4 }, { rounds: 4, step: 5 }
  ];
  /* Punch bag: rounds of so many minutes, always 1 minute's rest between */
  var bagLevels = [
    null,
    { rounds: 3, mins: 2 }, { rounds: 4, mins: 2 }, { rounds: 5, mins: 2 }, { rounds: 4, mins: 3 }, { rounds: 5, mins: 3 },
    { rounds: 6, mins: 3 }, { rounds: 5, mins: 4 }, { rounds: 6, mins: 4 }, { rounds: 7, mins: 4 }, { rounds: 8, mins: 4 }
  ];
  function walkMins(sid, level) {
    if (sid === 'walkShort') { return Math.min(60, 30 + 5 * (level - 1)); }
    return Math.min(90, 40 + 5 * (level - 1));
  }

  /* ---------- Exercises ---------- */
  /* unit: reps or secs. per: added for each step. each: done on each side. kg: uses a weight (start = suggested first weight) */
  var ex = {
    pressUp: { name: 'Press-ups on the bars', unit: 'reps', base: 6, per: 2,
      how: 'Hands on the bars under your shoulders. On your knees or full, as in your test. Lower your chest slowly, push back up, body in a straight line.' },
    bandRow: { name: 'Band row (medium band)', unit: 'reps', base: 10, per: 2,
      how: 'Sit tall, band round your feet. Pull your elbows back past your ribs, squeeze your shoulder blades, return slowly.' },
    benchPress: { name: 'Bench press (plates)', unit: 'reps', base: 8, per: 2, kg: 5,
      how: 'Lie on the bench, feet flat. Lower the bar slowly to your chest, press up and breathe out. Use your test weight to start. Only the plates count. Keep it light enough to put down easily on your own.' },
    shoulderPress: { name: 'Seated shoulder press (dumbbells)', unit: 'reps', base: 8, per: 2, kg: 2.5,
      how: 'Sit tall on the bench. Press the dumbbells up from your shoulders, lower them slowly. Don\'t lean back.' },
    oneArmRow: { name: 'One-arm dumbbell row', unit: 'reps', base: 8, per: 2, kg: 2.5, each: true,
      how: 'One hand and knee on the bench, back flat. Pull the dumbbell up to your hip, lower slowly.' },
    deadBug: { name: 'Dead bug', unit: 'reps', base: 6, per: 2, each: true,
      how: 'Lie on your back, arms up, knees bent over your hips. Slowly lower one arm and the opposite leg, keeping your lower back on the floor. Come back and swap.' },
    externalRot: { name: 'Band shoulder turn-out (light band)', unit: 'reps', base: 10, per: 2, each: true,
      how: 'Elbow tucked at your side, bent to a right angle. Turn your forearm out against the band, then back slowly. Keeps your shoulders healthy for pushing.' },
    farmerHold: { name: 'Farmer\'s hold (dumbbells)', unit: 'secs', base: 20, per: 5, kg: 5,
      how: 'Stand tall with a dumbbell in each hand at your sides. Shoulders back and down, grip firmly. Builds the grip you\'ll need to help push.' }
  };

  var warmUp = [
    { name: 'March on the spot', dose: '1 minute', how: 'Lift your knees gently and swing your arms.' },
    { name: 'Arm circles', dose: '10 forwards, 10 backwards', how: 'Start small and let the circles grow. Shoulders relaxed.' },
    { name: 'Shoulder rolls', dose: '10', how: 'Roll your shoulders up, back and down.' },
    { name: 'Band pull-aparts (light band)', dose: '10', how: 'Arms straight out in front, pull the band apart towards your chest, squeeze your shoulder blades.' },
    { name: 'Sit to stand from the bench', dose: '6', how: 'Arms crossed on your chest. Stand up tall, sit back down slowly.' },
    { name: 'Shadow boxing', dose: '1 minute, light', how: 'Loose, easy punches into the air. Breathe out on each punch.' }
  ];
  var walkWarmUp = [
    { name: 'Easy start', dose: 'First 5 minutes', how: 'Walk slowly and let your breathing settle into it before picking up the pace.' }
  ];
  var coolDown = [
    { name: 'Slow march or easy walk', dose: '2 minutes', how: 'Keep moving gently while your heart rate comes down.' },
    { name: 'Slow breathing', dose: '1 minute', how: 'In through your nose for a count of 4, out through your mouth for 6.' }
  ];
  var walkCoolDown = [
    { name: 'Slow down', dose: 'Last 5 minutes', how: 'Ease off to a gentle stroll for the last few minutes.' }
  ];

  var st = {
    chest: { name: 'Chest', dose: '20 to 30 seconds', how: 'Forearm on a door frame at shoulder height. Step through gently until you feel a stretch across your chest.' },
    across: { name: 'Shoulder across', dose: '20 to 30 seconds each side', how: 'Bring one arm across your chest and hold it near the elbow with the other hand.' },
    triceps: { name: 'Back of the arm', dose: '20 to 30 seconds each side', how: 'Reach one hand down between your shoulder blades. Gently press the elbow with your other hand.' },
    upperBack: { name: 'Upper back', dose: '20 to 30 seconds', how: 'Clasp your hands in front, round your back and push your hands away.' },
    neck: { name: 'Neck', dose: '20 seconds each side', how: 'Tilt your ear towards your shoulder. Keep both shoulders down.' },
    forearm: { name: 'Forearms', dose: '20 seconds each way, each arm', how: 'Arm straight, palm up, gently pull your fingers back. Then palm down and repeat.' },
    hamstring: { name: 'Back of the legs', dose: '20 to 30 seconds each side', how: 'Sit on the edge of the bench, one leg straight with the heel down. Lean forward from your hips.' },
    hip: { name: 'Front of the hips', dose: '20 to 30 seconds each side', how: 'Stand with one foot forward. Tuck your hips under and shift your weight forward gently.' },
    calf: { name: 'Calves', dose: '20 to 30 seconds each side', how: 'Hands on a wall, one leg back with the heel down. Lean in gently.' }
  };
  var stretchSets = {
    strength: ['chest', 'across', 'triceps', 'upperBack', 'neck', 'hamstring', 'hip'],
    bag: ['chest', 'across', 'triceps', 'forearm', 'upperBack', 'neck'],
    walk: ['calf', 'hamstring', 'hip', 'chest', 'upperBack'],
    light: ['chest', 'across', 'upperBack', 'neck', 'hamstring', 'hip', 'calf']
  };
  function stretches(set) { return stretchSets[set].map(function (k) { return st[k]; }); }

  var stopSigns = [
    'New or worse chest pain',
    'Sudden breathlessness, or breathlessness that doesn\'t settle with rest',
    'Coughing up blood',
    'Feeling faint or dizzy',
    'A swollen, hot or painful calf',
    'Bruising or swelling in your hands or wrists'
  ];
  var stopText = 'Stop straight away. Call 999 for chest pain, sudden breathlessness, coughing up blood, or if you pass out. For anything else here, call your hospital team\'s advice line the same day.';
  var notToday = 'Don\'t train if you have a temperature or feel unwell. Ring your hospital team\'s advice line.';
  var talkTest = 'Talk test: you should be able to talk in full sentences the whole time.';

  /* ---------- The fitness test (week 1 baseline, then weeks 5, 9 and 13) ---------- */
  var test = {
    title: 'Fitness test',
    minutes: 40,
    intro: 'A gentle starting point, not a maximum. Stop any part early if you need to. Nothing is to the limit.',
    fields: [
      { id: 'restHr', label: 'Resting heart rate this morning', unit: 'bpm', how: 'From your watch, before getting up if you can.' },
      { id: 'bicepL', label: 'Left biceps', unit: 'cm', how: 'Before you start, as muscles swell when they work. Arm bent and tensed, tape round the widest part, snug but not tight. Shelley can hold the tape. Do it the same way every time.' },
      { id: 'bicepR', label: 'Right biceps', unit: 'cm' },
      { id: 'bag1', label: 'Punch bag round 1', unit: 'punches', group: 'Punch bag: 3 rounds of 2 minutes at talking pace, 1 minute rest between', how: 'Gloves and wraps on. Steady, controlled punches at the centre of the bag.' },
      { id: 'bag2', label: 'Punch bag round 2', unit: 'punches' },
      { id: 'bag3', label: 'Punch bag round 3', unit: 'punches' },
      { id: 'bagHr', label: 'Heart rate at the end of round 3', unit: 'bpm' },
      { id: 'breath', label: 'Breathlessness at the end', unit: 'out of 10', how: '0 is none, 10 is the worst you can imagine.' },
      { id: 'recHr', label: 'Heart rate after 1 minute sitting still', unit: 'bpm' },
      { id: 'pressUps', label: 'Press-ups on the bars', unit: 'reps', how: 'One set in good form. Stop with 2 reps left in the tank.' },
      { id: 'pressUpKind', label: 'Press-ups were on', choices: ['Knees', 'Full'] },
      { id: 'shoulder', label: 'Seated shoulder press, 2.5 kg dumbbells', unit: 'reps', how: 'Stop with 2 reps left in the tank.' },
      { id: 'bandRow', label: 'Band row, medium band, 60 seconds', unit: 'reps', how: 'Steady pace for the full minute.' },
      { id: 'bench', label: 'Bench press: plates you can lift 10 times comfortably', unit: 'kg', how: 'Only the plates count. Start light and add a pair at a time.' },
      { id: 'reach', label: 'Sit and reach', unit: 'cm', how: 'Sit on the floor, legs straight, reach towards your toes. Short of your toes is a minus number, past them is plus.' },
      { id: 'nextDay', label: 'How you feel the next day', unit: 'out of 10', how: 'Fill this in tomorrow. 10 is great.' }
    ]
  };

  /* ---------- Building a session ---------- */
  function strengthSession(sid, level, list, title) {
    var L = strengthLevels[level];
    var items = list.map(function (id) {
      var e = ex[id], n = e.base + e.per * L.step;
      return { id: id, name: e.name, how: e.how, unit: e.unit, target: n, each: !!e.each, kg: e.kg || 0,
        dose: n + (e.unit === 'secs' ? ' seconds' : ' reps') + (e.each ? ' each side' : '') };
    });
    return {
      sid: sid, track: sid, title: title, level: level, cv: false, rounds: L.rounds,
      minutes: 25 + (L.rounds - 2) * 5,
      lead: L.rounds + ' rounds. Rest about 45 seconds between exercises and 90 seconds between rounds.',
      parts: [
        { h: 'Warm-up', note: 'About 6 minutes', items: warmUp },
        { h: 'Main part', note: L.rounds + ' rounds of these', items: items, main: true },
        { h: 'Cool-down', note: '3 minutes', items: coolDown },
        { h: 'Stretches', note: 'About 5 minutes. Gentle, no bouncing.', items: stretches('strength') }
      ]
    };
  }
  function bagSession(level) {
    var L = bagLevels[level];
    return {
      sid: 'bag', track: 'bag', title: 'Punch bag', level: level, cv: true, rounds: L.rounds, roundMins: L.mins,
      minutes: 6 + L.rounds * (L.mins + 1) - 1 + 8,
      lead: L.rounds + ' rounds of ' + L.mins + ' minutes, 1 minute rest between. ' + talkTest,
      parts: [
        { h: 'Warm-up', note: 'About 6 minutes', items: warmUp },
        { h: 'Main part', note: 'Gloves and wraps on', main: true, items: [
          { id: 'bagRounds', name: 'Punch bag rounds', unit: 'rounds', target: L.rounds, dose: L.rounds + ' x ' + L.mins + ' minutes',
            how: 'Steady, controlled punches at the centre of the bag, at talking pace. Use the round timer, and tap for each punch or note the counter on the bag.' }
        ] },
        { h: 'Cool-down', note: '3 minutes', items: coolDown },
        { h: 'Stretches', note: 'About 5 minutes. Gentle, no bouncing.', items: stretches('bag') }
      ]
    };
  }
  function walkSession(sid, level) {
    var m = walkMins(sid, level), short = sid === 'walkShort';
    return {
      sid: sid, track: 'walk', title: short ? 'Morning walk' : 'Longer walk', level: level, cv: true, minutes: m,
      optional: short,
      lead: m + ' minutes' + (short ? ', brisk but able to talk. Only if there\'s time this morning.' : ', at an easy pace.') + ' ' + talkTest,
      parts: [
        { h: 'Warm-up', note: 'Built into the walk', items: walkWarmUp },
        { h: 'Main part', main: true, items: [
          { id: 'walk', name: 'Walk', unit: 'mins', target: m, dose: m + ' minutes', how: short ? 'Brisk, but you can still talk in full sentences.' : 'Easy, steady pace. Enjoy it.' }
        ] },
        { h: 'Cool-down', note: 'Built into the walk', items: walkCoolDown },
        { h: 'Stretches', note: 'About 5 minutes', items: stretches('walk') }
      ]
    };
  }
  function lightSession() {
    return {
      sid: 'light', title: 'Light day', cv: false, minutes: 12, optional: true,
      lead: 'Only if you feel up to it. Either gentle mobility or a short easy walk.',
      parts: [
        { h: 'Option 1: gentle mobility', note: 'About 10 minutes. Do the warm-up moves slowly, then the stretches.', items: warmUp.slice(0, 4) },
        { h: 'Option 2: short easy walk', items: [{ name: 'Easy walk', dose: '10 to 15 minutes', how: 'Gentle pace. Turn back whenever you like.' }] },
        { h: 'Stretches', note: 'Either way, finish with these', items: stretches('light') }
      ]
    };
  }
  function testSession(week) {
    return {
      sid: 'test', title: week === 1 ? 'Baseline fitness test' : 'Fitness retest', cv: true, minutes: test.minutes, test: true,
      lead: test.intro + ' ' + talkTest,
      parts: [
        { h: 'Warm-up', note: 'About 6 minutes', items: warmUp },
        { h: 'The test', main: true, note: 'Fill in each result below as you go', items: [] },
        { h: 'Cool-down', note: '3 minutes', items: coolDown },
        { h: 'Stretches', note: 'About 5 minutes', items: stretches('strength') }
      ]
    };
  }
  function simple(sid, title, minutes, lead, parts) { return { sid: sid, title: title, minutes: minutes, lead: lead, parts: parts, cv: false }; }

  /* What a session is at a given set of levels. levels: { strengthA: n, ... } */
  function session(sid, levels, weekNo) {
    var lv = function (t) { return Math.max(1, Math.min(maxLevel, (levels && levels[t]) || 1)); };
    switch (sid) {
      case 'strengthA': return strengthSession('strengthA', lv('strengthA'), ['pressUp', 'bandRow', 'benchPress', 'shoulderPress'], 'Strength A: push and pull');
      case 'strengthB': return strengthSession('strengthB', lv('strengthB'), ['oneArmRow', 'deadBug', 'externalRot', 'farmerHold'], 'Strength B: core, grip and shoulders');
      case 'bag': return bagSession(lv('bag'));
      case 'walkShort': case 'walkLong': return walkSession(sid, lv('walk'));
      case 'light': return lightSession();
      case 'test': return testSession(weekNo);
      case 'taperStrength': {
        var s = strengthSession('strengthA', Math.max(1, lv('strengthA') - 2), ['pressUp', 'bandRow', 'shoulderPress'], 'Easy strength');
        s.sid = 'taperStrength'; s.track = null; s.rounds = 2; s.main = 'taper'; s.minutes = 20;
        s.lead = '2 easy rounds only. Race week: you\'re keeping things moving, not building.';
        s.parts[1].note = '2 easy rounds';
        return s;
      }
      case 'taperWalk': return simple('taperWalk', 'Short easy walk', 20, 'An easy 20 minutes if there\'s time. Race week, so nothing hard.', [
        { h: 'Walk', main: true, items: [{ id: 'walk', name: 'Easy walk', unit: 'mins', target: 20, dose: '20 minutes', how: 'Easy pace.' }] },
        { h: 'Stretches', items: stretches('walk') }]);
      case 'loosen': return simple('loosen', 'Loosen up', 15, 'A few minutes to loosen up for tomorrow. Get your kit ready.', [
        { h: 'Loosen up', main: true, items: warmUp.slice(0, 4) },
        { h: 'Stretches', items: stretches('light') }]);
      case 'race': return simple('race', 'Race day: Manchester Marathon', 0, 'This is it. Steve pushes, you help when you can. Eat, drink, and enjoy every mile.', []);
      default: return null;
    }
  }

  return {
    start: start, race: race, phases: phases, testWeeks: testWeeks, week: week, taperWeek: taperWeek, weeks: 15,
    tracks: tracks, maxLevel: maxLevel, strengthLevels: strengthLevels, bagLevels: bagLevels, walkMins: walkMins,
    exercises: ex, test: test, stopSigns: stopSigns, stopText: stopText, notToday: notToday, talkTest: talkTest, session: session,
    dayNames: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
  };
})();
if (typeof module !== 'undefined') { module.exports = PROGRAMME; }
