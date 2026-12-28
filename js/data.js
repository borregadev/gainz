// Static workout data, storage keys, and AI prompt/library definitions.

(function (Gainz) {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
  const STORAGE_KEY = 'gainz_tracker_local_data';
  const ACTIVE_KEY = 'gainz_tracker_active_workout';

  const DEFAULT_DAYS = [
    {
      id: 'day1',
      title: 'Day 1: Push & Quads',
      exercises: [
        { id: 'd1_e1', name: 'Flat Barbell or DB Press', sets: 3, reps: '5-8', type: 'Strength', defaultTimerSec: 150, note: 'Go heavy. Leave 1-2 reps in the tank.' },
        { id: 'd1_e2', name: 'Leg Press or Hack Squat', sets: 3, reps: '6-8', type: 'Strength', defaultTimerSec: 150, note: 'Deep range of motion.' },
        { id: 'd1_e3', name: 'Cable Crossovers', sets: 3, reps: '12-15', type: 'Hypertrophy', defaultTimerSec: 75, note: 'Constant tension. Drop set on final set.' },
        { id: 'd1_e4', name: 'Overhead Triceps Extensions', sets: 3, reps: '12-15', type: 'Hypertrophy', defaultTimerSec: 75, note: 'Focus on the stretch at the bottom.' },
        { id: 'd1_e5', name: 'Triceps Rope Pushdowns', sets: 2, reps: '12-15', type: 'Hypertrophy', defaultTimerSec: 60, note: 'Rest-pause on the final set.' },
      ],
    },
    {
      id: 'day2',
      title: 'Day 2: Pull & Posterior',
      exercises: [
        { id: 'd2_e1', name: 'Romanian Deadlifts (RDLs)', sets: 3, reps: '5-8', type: 'Strength', defaultTimerSec: 150, note: 'Heavy load. Push hips back.' },
        { id: 'd2_e2', name: 'Weighted Pull-ups or Pulldowns', sets: 3, reps: '6-8', type: 'Strength', defaultTimerSec: 120, note: 'Control the eccentric phase.' },
        { id: 'd2_e3', name: 'Seated Cable Rows', sets: 3, reps: '12-15', type: 'Hypertrophy', defaultTimerSec: 75, note: 'Squeeze the shoulder blades.' },
        { id: 'd2_e4', name: 'Incline DB Bicep Curls', sets: 3, reps: '12-15', type: 'Hypertrophy', defaultTimerSec: 75, note: 'Keep elbows pinned back.' },
        { id: 'd2_e5', name: 'Cable Hammer Curls', sets: 2, reps: '12-15', type: 'Hypertrophy', defaultTimerSec: 60, note: 'Rest-pause on the final set.' },
      ],
    },
    {
      id: 'day3',
      title: 'Day 3: Full Body Blend',
      exercises: [
        { id: 'd3_e1', name: 'Heavy Goblet Squats', sets: 3, reps: '6-8', type: 'Strength', defaultTimerSec: 150, note: 'Hold dumbbell vertically. Sink deep.' },
        { id: 'd3_e2', name: 'Incline Dumbbell Press', sets: 3, reps: '6-8', type: 'Strength', defaultTimerSec: 120, note: 'Heavy pressing for upper chest.' },
        { id: 'd3_e3', name: 'Straight-Arm Pulldowns', sets: 3, reps: '12-15', type: 'Hypertrophy', defaultTimerSec: 75, note: 'Isolate the lats.' },
        { id: 'd3_e4', name: 'Cable Pull-Throughs', sets: 3, reps: '12-15', type: 'Hypertrophy', defaultTimerSec: 75, note: 'Hinge at hips.' },
        { id: 'd3_e5', name: 'Biceps/Triceps Superset', sets: 3, reps: '12-15', type: 'Hypertrophy', defaultTimerSec: 90, note: 'EZ-Bar Curls + Skull Crushers.' },
      ],
    },
  ];

  const BUILT_IN_PLAN = {
    id: 'routine_split_3day',
    name: '3-Day Hypertrophy & Strength Split',
    tagline: 'Push / Pull / Full Body',
    isBuiltIn: true,
    days: DEFAULT_DAYS,
  };

  const EMPTY_STORE = {
    customRoutines: [],
    setWeights: {},
    setReps: {},
    completedSets: {},
    completedWorkoutLogs: {},
    userNotes: {},
    customExerciseTimers: {},
    weeklyWorkoutGoal: null,
    updatedAt: 0,
    aiConfig: { provider: 'gemini', apiKey: '' },
    prefs: { weightUnit: 'kg', autoAdvance: true, wakeLock: false },
  };

  const AI_EXAMPLE_PROMPTS = [
    'Build a 4-day Upper / Lower hypertrophy split',
    '3-day strength plan with 45 min sessions',
    'Full-body dumbbell workout for home',
    '5-day Push Pull Legs gym split',
  ];

  const AI_SYSTEM_PROMPT = `You are a workout program designer for the Gainz workout tracker app.
  Return ONLY valid JSON (no markdown fences, no commentary) matching this exact schema:
  {
  "name": "Plan Name",
  "tagline": "Short summary (e.g. Push / Pull / Legs)",
  "days": [
  {
  "title": "Day 1: Focus Name",
  "exercises": [
    {
      "name": "Exercise Name",
      "sets": 3,
      "reps": "8-12",
      "type": "Hypertrophy",
      "defaultTimerSec": 90,
      "note": "Brief form cue"
    }
  ]
  }
  ]
  }
  Rules:
  - Keep days between 1 and 7, each with 3 to 8 exercises.
  - "sets" must be an integer between 1 and 12.
  - "type" must be "Strength", "Hypertrophy", or "Endurance".
  - "defaultTimerSec" must be an integer in seconds (e.g. 150 for heavy compounds, 75-90 for accessories, 60 for isolations).`;

  const AI_COPY_PROMPT = `Create a workout plan for me and output ONLY valid JSON matching this exact format (no extra text):
  {
  "name": "Plan Name",
  "tagline": "Short summary",
  "days": [
  {
  "title": "Day 1: Workout Name",
  "exercises": [
    { "name": "Exercise Name", "sets": 3, "reps": "8-12", "type": "Hypertrophy", "defaultTimerSec": 90, "note": "Short form cue" }
  ]
  }
  ]
  }
  My goal, days per week, and equipment: [FILL THIS IN]`;

  const EXERCISE_LIBRARY = {
    push: {
      gym: [
        { name: 'Flat Barbell Bench Press', note: 'Control the bar down, drive up explosively.' },
        { name: 'Incline Dumbbell Press', note: 'Set bench to 30°. Stretch at the bottom.' },
        { name: 'Cable Crossovers', note: 'Constant tension. Squeeze at the center.' },
        { name: 'Chest Press Machine', note: 'Full range of motion, pause at peak.' },
        { name: 'Weighted Dips', note: 'Slight forward lean to bias the chest.' },
      ],
      dumbbell: [
        { name: 'Flat Dumbbell Bench Press', note: 'Tuck elbows slightly, press smoothly.' },
        { name: 'Incline Dumbbell Press', note: 'Upper chest focus, slow eccentric.' },
        { name: 'Dumbbell Floor Press', note: 'Pause elbows softly on the floor.' },
        { name: 'Dumbbell Chest Flyes', note: 'Soft bend in elbows, deep stretch.' },
        { name: 'Push-Ups (Slow Tempo)', note: 'Full lockout, core tight.' },
      ],
      bodyweight: [
        { name: 'Push-Ups', note: 'Body in a straight line, chest to floor.' },
        { name: 'Incline / Decline Push-Ups', note: 'Adjust angle to hit upper or lower chest.' },
        { name: 'Diamond Push-Ups', note: 'Hands close for extra triceps work.' },
        { name: 'Chest Dips', note: 'Lean slightly forward, control the depth.' },
        { name: 'Tempo Wide Push-Ups', note: '3-second lowering phase.' },
      ],
    },
    pull: {
      gym: [
        { name: 'Weighted Pull-Ups or Lat Pulldowns', note: 'Drive elbows down toward hips.' },
        { name: 'Barbell Bent-Over Rows', note: 'Keep torso braced, pull to lower ribs.' },
        { name: 'Seated Cable Rows', note: 'Squeeze shoulder blades together.' },
        { name: 'Chest-Supported Row Machine', note: 'Eliminate momentum, focus on lats.' },
        { name: 'Straight-Arm Pulldowns', note: 'Keep slight bend in elbows, isolate lats.' },
      ],
      dumbbell: [
        { name: 'Single-Arm Dumbbell Rows', note: 'Pull elbow toward hip, avoid twisting.' },
        { name: 'Chest-Supported DB Rows', note: 'Pause briefly at the top.' },
        { name: 'Dumbbell Bent-Over Rows', note: 'Neutral spine, squeeze upper back.' },
        { name: 'Dumbbell Pullovers', note: 'Deep lat stretch overhead.' },
        { name: 'Rear Delt Dumbbell Flyes', note: 'Lead with elbows, keep reps crisp.' },
      ],
      bodyweight: [
        { name: 'Pull-Ups or Inverted Rows', note: 'Full hang to chin over bar.' },
        { name: 'Chin-Ups', note: 'Underhand grip, control the negative.' },
        { name: 'Towel / Table Inverted Rows', note: 'Keep hips lifted and core engaged.' },
        { name: 'Scapular Pull-Ups', note: 'Depress shoulders without bending elbows.' },
        { name: 'Prone Y-T-W Raises', note: 'Pause at top to hit upper back.' },
      ],
    },
    quads: {
      gym: [
        { name: 'Barbell Back Squat', note: 'Brace core, hit parallel or below.' },
        { name: 'Leg Press or Hack Squat', note: 'Controlled depth, do not lock knees.' },
        { name: 'Bulgarian Split Squats', note: 'Keep front knee tracking over toes.' },
        { name: 'Leg Extensions', note: 'Pause 1 second at full contraction.' },
        { name: 'Walking Barbell Lunges', note: 'Steady stride, upright torso.' },
      ],
      dumbbell: [
        { name: 'Heavy Goblet Squats', note: 'Hold dumbbell vertically, sink deep.' },
        { name: 'Dumbbell Bulgarian Split Squats', note: 'Control the drop, drive through front foot.' },
        { name: 'Dumbbell Walking Lunges', note: 'Keep core braced and step smoothly.' },
        { name: 'Heels-Elevated DB Squats', note: 'Stay upright to bias the quads.' },
        { name: 'Dumbbell Step-Ups', note: 'Drive through the working leg.' },
      ],
      bodyweight: [
        { name: 'Bulgarian Split Squats', note: 'Use a chair or bench for rear foot.' },
        { name: 'Bodyweight Tempo Squats', note: '3 seconds down, explosive stand.' },
        { name: 'Walking Lunges', note: 'Drop back knee gently toward floor.' },
        { name: 'Reverse Lunges', note: 'Stable knees, upright chest.' },
        { name: 'Wall Sit', note: 'Hold knees at 90° with steady breathing.' },
      ],
    },
    posterior: {
      gym: [
        { name: 'Romanian Deadlifts (RDLs)', note: 'Push hips back, feel hamstring stretch.' },
        { name: 'Barbell Hip Thrusts', note: 'Full hip extension, squeeze glutes at top.' },
        { name: 'Lying Leg Curls', note: 'Slow lowering phase, no hip lift.' },
        { name: 'Seated Leg Curls', note: 'Full stretch at the front of each rep.' },
        { name: 'Cable Pull-Throughs', note: 'Hinge at hips, keep arms straight.' },
      ],
      dumbbell: [
        { name: 'Dumbbell Romanian Deadlifts', note: 'Keep dumbbells close to legs.' },
        { name: 'Dumbbell Hip Thrusts', note: 'Pause at the top for 1 second.' },
        { name: 'Single-Leg DB RDLs', note: 'Square hips, controlled balance.' },
        { name: 'Sumo Dumbbell Squats', note: 'Wide stance, knees out.' },
        { name: 'Dumbbell Glute Bridges', note: 'Drive through heels, squeeze glutes.' },
      ],
      bodyweight: [
        { name: 'Single-Leg Glute Bridges', note: 'Squeeze glutes hard at the top.' },
        { name: 'Nordic Hamstring Negatives', note: 'Lower as slowly as possible.' },
        { name: 'Good Mornings (Hands Behind Head)', note: 'Hinge hips back with flat back.' },
        { name: 'Elevated Glute Bridges', note: 'Feet on bench or couch, full lockout.' },
        { name: 'Frog Pumps', note: 'High reps, constant glute tension.' },
      ],
    },
    shoulders: {
      gym: [
        { name: 'Overhead Barbell or DB Press', note: 'Ribs down, press straight overhead.' },
        { name: 'Cable Lateral Raises', note: 'Smooth arc to shoulder height.' },
        { name: 'Face Pulls', note: 'Pull rope toward forehead, externally rotate.' },
        { name: 'Dumbbell Lateral Raises', note: 'Lead with pinkies level, control down.' },
        { name: 'Reverse Pec Deck', note: 'Isolate rear delts, avoid shrugging.' },
      ],
      dumbbell: [
        { name: 'Seated Dumbbell Shoulder Press', note: 'Full range without arching back.' },
        { name: 'Dumbbell Lateral Raises', note: 'Lighter weight, strict form.' },
        { name: 'Arnold Press', note: 'Rotate smoothly from palms in to out.' },
        { name: 'Bent-Over Rear Delt Raises', note: 'Keep neck neutral, squeeze rear delts.' },
        { name: 'Dumbbell Upright Rows', note: 'Pull elbows to shoulder height only.' },
      ],
      bodyweight: [
        { name: 'Pike Push-Ups', note: 'Hips high, lower head toward hands.' },
        { name: 'Elevated Pike Push-Ups', note: 'Feet on bench for more shoulder load.' },
        { name: 'Pseudo Planche Push-Ups', note: 'Shift shoulders forward over wrists.' },
        { name: 'Wall Handstand Holds', note: 'Brace core and press tall through shoulders.' },
        { name: 'Arm Circles & Scap Slides', note: 'Controlled tempo for shoulder endurance.' },
      ],
    },
    biceps: {
      gym: [
        { name: 'Incline DB Bicep Curls', note: 'Keep elbows pinned back.' },
        { name: 'EZ-Bar Curls', note: 'Avoid swinging the torso.' },
        { name: 'Cable Hammer Curls', note: 'Neutral grip, squeeze at the top.' },
        { name: 'Preacher Curls', note: 'Full stretch, smooth tempo.' },
      ],
      dumbbell: [
        { name: 'Incline or Standing DB Curls', note: 'Supinate wrists as you curl up.' },
        { name: 'Dumbbell Hammer Curls', note: 'Keep elbows tight to sides.' },
        { name: 'Concentration Curls', note: 'Strict isolation, pause at peak.' },
        { name: 'Zottman Curls', note: 'Curl up palms up, lower palms down.' },
      ],
      bodyweight: [
        { name: 'Close-Grip Chin-Ups', note: 'Focus on squeezing biceps to top.' },
        { name: 'Underhand Inverted Rows', note: 'Pull lower chest toward bar.' },
        { name: 'Isometric Doorway/Towel Curls', note: 'Hold high tension 5-10 seconds per rep.' },
      ],
    },
    triceps: {
      gym: [
        { name: 'Overhead Triceps Extensions', note: 'Deep stretch behind the head.' },
        { name: 'Triceps Rope Pushdowns', note: 'Flare rope apart at the bottom.' },
        { name: 'EZ-Bar Skull Crushers', note: 'Keep upper arms angled slightly back.' },
        { name: 'Close-Grip Bench Press', note: 'Elbows tucked, explosive press.' },
      ],
      dumbbell: [
        { name: 'Overhead DB Triceps Extension', note: 'Keep elbows pointing forward.' },
        { name: 'Dumbbell Skull Crushers', note: 'Lower calmly beside temples.' },
        { name: 'Dumbbell Triceps Kickbacks', note: 'Full lockout, pause 1 second.' },
        { name: 'Close-Grip DB Floor Press', note: 'Keep dumbbells touching.' },
      ],
      bodyweight: [
        { name: 'Diamond Push-Ups', note: 'Keep elbows tight to ribs.' },
        { name: 'Bench Dips', note: 'Keep back close to the bench.' },
        { name: 'Bodyweight Triceps Extensions', note: 'Lower forehead toward hands.' },
      ],
    },
    core: {
      gym: [
        { name: 'Cable Crunches', note: 'Round the spine, do not pull with arms.' },
        { name: 'Hanging Leg Raises', note: 'Curl pelvis up at the top.' },
        { name: 'Ab Wheel Rollouts', note: 'Keep lower back from sagging.' },
        { name: 'Plank Holds', note: 'Squeeze glutes and brace abs hard.' },
      ],
      dumbbell: [
        { name: 'Weighted Russian Twists', note: 'Rotate shoulders, stay controlled.' },
        { name: 'Dumbbell Dead Bugs', note: 'Press lower back flat into floor.' },
        { name: 'Suitcase Carries', note: 'Stay tall, resist leaning sideways.' },
        { name: 'Weighted Crunches', note: 'Hold dumbbell at chest, exhale up.' },
      ],
      bodyweight: [
        { name: 'Hollow Body Holds', note: 'Lower back glued to the floor.' },
        { name: 'Dead Bugs', note: 'Slow opposite arm/leg extensions.' },
        { name: 'Side Plank Holds', note: 'Keep hips stacked and lifted.' },
        { name: 'Reverse Crunches', note: 'Lift hips smoothly with lower abs.' },
      ],
    },
  };

  Object.assign(Gainz, { SVG_NS, ROMAN, STORAGE_KEY, ACTIVE_KEY, DEFAULT_DAYS, BUILT_IN_PLAN, EMPTY_STORE, AI_EXAMPLE_PROMPTS, AI_SYSTEM_PROMPT, AI_COPY_PROMPT, EXERCISE_LIBRARY });
})(window.Gainz = window.Gainz || {});
