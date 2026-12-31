/* ============================================================
   The exercise library.
   Each exercise has one main muscle and one kind of equipment, the
   two things the picker filters on. Ids are permanent: logged sets
   point at them, so never rename or reuse one.

   `capabilities` feeds the Coach (push/pull balance, goal coverage).
   Arm, calf and side-delt work carries none on purpose: counting a
   curl as a pull would make someone's pulling look better than it is.
   ============================================================ */

export const MUSCLES = [
  "Chest", "Back", "Shoulders", "Biceps", "Triceps", "Quads", "Hamstrings",
  "Glutes & hips", "Calves", "Core", "Forearms", "Full body", "Cardio",
];

/* the broader split the Coach uses for "you haven't trained X lately" */
export const MUSCLE_GROUP = {
  Chest: "Push", Shoulders: "Push", Triceps: "Push",
  Back: "Pull", Biceps: "Pull", Forearms: "Pull",
  Quads: "Legs", Hamstrings: "Legs", "Glutes & hips": "Legs", Calves: "Legs",
  Core: "Core", "Full body": "Conditioning", Cardio: "Conditioning",
};

const HP = ["horizontal_press"], VP = ["vertical_press"], HL = ["horizontal_pull"], VL = ["vertical_pull"];
const SQ = ["squat"], HI = ["hinge"], CO = ["core"], CA = ["carry"], JU = ["jump"], NO = [];

/* [id, name, equipment, how it's logged, capabilities, extras] */
const ROWS = {
  Chest: [
    ["e2", "Bench Press", "Barbell", "barbell", HP],
    ["x-incline-bench", "Incline Bench Press", "Barbell", "barbell", HP],
    ["x-decline-bench", "Decline Bench Press", "Barbell", "barbell", HP],
    ["x-db-bench", "Dumbbell Bench Press", "Dumbbell", "dumbbell", HP],
    ["e7", "Incline Dumbbell Press", "Dumbbell", "dumbbell", HP],
    ["x-db-fly", "Dumbbell Fly", "Dumbbell", "dumbbell", HP],
    ["x-machine-chest-press", "Machine Chest Press", "Machine", "machine", HP],
    ["x-incline-machine-press", "Incline Machine Press", "Machine", "machine", HP],
    ["x-smith-bench", "Smith Machine Bench Press", "Machine", "machine", HP],
    ["x-pec-deck", "Pec Deck", "Machine", "machine", HP, { also: "machine fly butterfly" }],
    ["e15", "Cable Fly", "Cable", "machine", HP, { also: "crossover" }],
    ["x-low-cable-fly", "Low-to-High Cable Fly", "Cable", "machine", HP],
    ["e11", "Push-Up", "Bodyweight", "bodyweight", HP, { also: "pushup press up" }],
    ["x-incline-push-up", "Incline Push-Up", "Bodyweight", "bodyweight", HP],
    ["x-decline-push-up", "Decline Push-Up", "Bodyweight", "bodyweight", HP],
    ["e10", "Dip", "Bodyweight", "bodyweight", HP],
  ],
  Back: [
    ["e3", "Deadlift", "Barbell", "barbell", HI],
    ["x-rack-pull", "Rack Pull", "Barbell", "barbell", HI],
    ["e5", "Barbell Row", "Barbell", "barbell", HL, { also: "bent over row" }],
    ["x-pendlay-row", "Pendlay Row", "Barbell", "barbell", HL],
    ["x-t-bar-row", "T-Bar Row", "Machine", "machine", HL],
    ["e8", "Dumbbell Row", "Dumbbell", "dumbbell", HL],
    ["x-chest-supported-row", "Chest-Supported Row", "Dumbbell", "dumbbell", HL],
    ["x-seated-cable-row", "Seated Cable Row", "Cable", "machine", HL, { also: "low row" }],
    ["x-one-arm-cable-row", "One-Arm Cable Row", "Cable", "machine", HL],
    ["x-machine-row", "Machine Row", "Machine", "machine", HL],
    ["x-inverted-row", "Inverted Row", "Bodyweight", "bodyweight", HL, { also: "ring row trx" }],
    ["e9", "Pull-Up", "Bodyweight", "bodyweight", VL, { also: "pullup" }],
    ["x-chin-up", "Chin-Up", "Bodyweight", "bodyweight", VL, { also: "chinup" }],
    ["x-neutral-pull-up", "Neutral-Grip Pull-Up", "Bodyweight", "bodyweight", VL, { also: "pullup" }],
    ["e12", "Lat Pulldown", "Cable", "machine", VL, { also: "pull down" }],
    ["x-close-pulldown", "Close-Grip Pulldown", "Cable", "machine", VL, { also: "lat pull down" }],
    ["x-straight-arm-pulldown", "Straight-Arm Pulldown", "Cable", "machine", VL, { also: "lat pull down pullover" }],
    ["x-db-pullover", "Dumbbell Pullover", "Dumbbell", "machine", VL],
    ["x-barbell-shrug", "Barbell Shrug", "Barbell", "barbell", NO, { also: "traps" }],
    ["x-db-shrug", "Dumbbell Shrug", "Dumbbell", "dumbbell", NO, { also: "traps" }],
    ["x-back-extension", "Back Extension", "Bodyweight", "bodyweight", HI, { also: "hyperextension lower back" }],
  ],
  Shoulders: [
    ["e4", "Overhead Press", "Barbell", "barbell", VP, { also: "ohp shoulder military" }],
    ["x-push-press", "Push Press", "Barbell", "barbell", VP],
    ["x-db-shoulder-press", "Dumbbell Shoulder Press", "Dumbbell", "dumbbell", VP, { also: "overhead" }],
    ["x-arnold-press", "Arnold Press", "Dumbbell", "dumbbell", VP],
    ["x-machine-shoulder-press", "Machine Shoulder Press", "Machine", "machine", VP, { also: "overhead" }],
    ["x-landmine-press", "Landmine Press", "Barbell", "machine", VP],
    ["x-kb-press", "Kettlebell Press", "Kettlebell", "machine", VP, { also: "overhead" }],
    ["x-pike-push-up", "Pike Push-Up", "Bodyweight", "bodyweight", VP],
    ["x-handstand-push-up", "Handstand Push-Up", "Bodyweight", "bodyweight", VP, { also: "hspu" }],
    ["x-db-lateral-raise", "Dumbbell Lateral Raise", "Dumbbell", "dumbbell", NO, { also: "side raise delt" }],
    ["x-cable-lateral-raise", "Cable Lateral Raise", "Cable", "machine", NO, { also: "side raise delt" }],
    ["x-machine-lateral-raise", "Machine Lateral Raise", "Machine", "machine", NO, { also: "side raise delt" }],
    ["x-front-raise", "Front Raise", "Dumbbell", "dumbbell", NO],
    ["x-upright-row", "Upright Row", "Barbell", "barbell", NO],
    ["x-rear-delt-fly", "Rear Delt Fly", "Dumbbell", "dumbbell", HL, { group: "Pull", also: "reverse fly" }],
    ["x-reverse-pec-deck", "Reverse Pec Deck", "Machine", "machine", HL, { group: "Pull", also: "rear delt fly" }],
    ["x-face-pull", "Face Pull", "Cable", "machine", HL, { group: "Pull", also: "rear delt" }],
    ["x-band-pull-apart", "Band Pull-Apart", "Band", "bodyweight", HL, { group: "Pull", also: "rear delt" }],
  ],
  Biceps: [
    ["x-barbell-curl", "Barbell Curl", "Barbell", "barbell", NO],
    ["x-ez-curl", "EZ-Bar Curl", "EZ bar", "machine", NO],
    ["x-db-curl", "Dumbbell Curl", "Dumbbell", "dumbbell", NO],
    ["x-hammer-curl", "Hammer Curl", "Dumbbell", "dumbbell", NO],
    ["x-incline-curl", "Incline Dumbbell Curl", "Dumbbell", "dumbbell", NO],
    ["x-concentration-curl", "Concentration Curl", "Dumbbell", "dumbbell", NO],
    ["x-preacher-curl", "Preacher Curl", "EZ bar", "machine", NO],
    ["x-cable-curl", "Cable Curl", "Cable", "machine", NO],
    ["x-machine-curl", "Machine Biceps Curl", "Machine", "machine", NO, { also: "bicep" }],
  ],
  Triceps: [
    ["x-pushdown", "Triceps Pushdown", "Cable", "machine", NO, { also: "tricep rope press down" }],
    ["x-overhead-cable-ext", "Overhead Cable Extension", "Cable", "machine", NO, { also: "tricep" }],
    ["x-overhead-db-ext", "Overhead Dumbbell Extension", "Dumbbell", "machine", NO, { also: "tricep" }],
    ["x-skull-crusher", "Skull Crusher", "EZ bar", "machine", NO, { also: "tricep lying extension skullcrusher" }],
    ["x-close-grip-bench", "Close-Grip Bench Press", "Barbell", "barbell", HP],
    ["x-triceps-kickback", "Triceps Kickback", "Dumbbell", "dumbbell", NO, { also: "tricep" }],
    ["x-machine-triceps", "Machine Triceps Extension", "Machine", "machine", NO, { also: "tricep" }],
    ["x-bench-dip", "Bench Dip", "Bodyweight", "bodyweight", HP],
    ["x-diamond-push-up", "Diamond Push-Up", "Bodyweight", "bodyweight", HP],
  ],
  Quads: [
    ["e1", "Back Squat", "Barbell", "barbell", SQ],
    ["x-front-squat", "Front Squat", "Barbell", "barbell", SQ],
    ["x-box-squat", "Box Squat", "Barbell", "barbell", SQ],
    ["x-goblet-squat", "Goblet Squat", "Dumbbell", "machine", SQ],
    ["x-air-squat", "Air Squat", "Bodyweight", "bodyweight", SQ, { also: "bodyweight" }],
    ["x-smith-squat", "Smith Machine Squat", "Machine", "machine", SQ],
    ["x-hack-squat", "Hack Squat", "Machine", "machine", SQ],
    ["e13", "Leg Press", "Machine", "machine", SQ],
    ["x-leg-extension", "Leg Extension", "Machine", "machine", SQ],
    ["x-bulgarian", "Bulgarian Split Squat", "Dumbbell", "dumbbell", SQ],
    ["x-split-squat", "Split Squat", "Dumbbell", "dumbbell", SQ],
    ["x-db-lunge", "Dumbbell Lunge", "Dumbbell", "dumbbell", SQ],
    ["x-walking-lunge", "Walking Lunge", "Dumbbell", "dumbbell", SQ],
    ["x-reverse-lunge", "Reverse Lunge", "Dumbbell", "dumbbell", SQ],
    ["x-barbell-lunge", "Barbell Lunge", "Barbell", "barbell", SQ],
    ["x-step-up", "Step-Up", "Dumbbell", "dumbbell", SQ],
    ["x-pistol-squat", "Pistol Squat", "Bodyweight", "bodyweight", SQ],
    ["x-wall-sit", "Wall Sit", "Bodyweight", "timed", SQ],
    ["e21", "Box Jump", "Bodyweight", "bodyweight", ["jump", "squat"], { also: "plyo" }],
    ["x-broad-jump", "Broad Jump", "Bodyweight", "bodyweight", JU, { also: "plyo" }],
    ["x-jump-squat", "Jump Squat", "Bodyweight", "bodyweight", ["jump", "squat"], { also: "plyo" }],
  ],
  Hamstrings: [
    ["e6", "Romanian Deadlift", "Barbell", "barbell", HI, { also: "rdl" }],
    ["x-db-rdl", "Dumbbell Romanian Deadlift", "Dumbbell", "dumbbell", HI, { also: "rdl" }],
    ["x-single-leg-rdl", "Single-Leg Romanian Deadlift", "Dumbbell", "dumbbell", HI, { also: "rdl" }],
    ["x-stiff-leg-deadlift", "Stiff-Leg Deadlift", "Barbell", "barbell", HI],
    ["x-good-morning", "Good Morning", "Barbell", "barbell", HI],
    ["e14", "Leg Curl", "Machine", "machine", HI, { also: "lying" }],
    ["x-seated-leg-curl", "Seated Leg Curl", "Machine", "machine", HI],
    ["x-standing-leg-curl", "Standing Leg Curl", "Machine", "machine", HI],
    ["x-nordic-curl", "Nordic Curl", "Bodyweight", "bodyweight", HI],
    ["x-ball-leg-curl", "Stability Ball Leg Curl", "Bodyweight", "bodyweight", HI, { also: "swiss" }],
    ["x-glute-ham-raise", "Glute-Ham Raise", "Bodyweight", "bodyweight", HI, { also: "ghr ghd" }],
  ],
  "Glutes & hips": [
    ["x-hip-thrust", "Hip Thrust", "Barbell", "barbell", HI],
    ["x-machine-hip-thrust", "Machine Hip Thrust", "Machine", "machine", HI],
    ["x-glute-bridge", "Glute Bridge", "Bodyweight", "bodyweight", HI],
    ["x-sl-glute-bridge", "Single-Leg Glute Bridge", "Bodyweight", "bodyweight", HI],
    ["x-sumo-deadlift", "Sumo Deadlift", "Barbell", "barbell", HI],
    ["x-trap-bar-deadlift", "Trap Bar Deadlift", "Trap bar", "machine", HI, { also: "hex" }],
    ["x-kb-swing", "Kettlebell Swing", "Kettlebell", "machine", HI],
    ["x-cable-pull-through", "Cable Pull-Through", "Cable", "machine", HI],
    ["x-cable-kickback", "Cable Glute Kickback", "Cable", "machine", NO],
    ["x-hip-abduction", "Hip Abduction", "Machine", "machine", NO, { also: "abductor outer thigh" }],
    ["x-hip-adduction", "Hip Adduction", "Machine", "machine", NO, { also: "adductor inner thigh" }],
    ["x-band-walk", "Banded Side Walk", "Band", "bodyweight", NO, { also: "monster" }],
  ],
  Calves: [
    ["x-standing-calf-raise", "Standing Calf Raise", "Machine", "machine", NO],
    ["x-seated-calf-raise", "Seated Calf Raise", "Machine", "machine", NO],
    ["x-leg-press-calf-raise", "Leg Press Calf Raise", "Machine", "machine", NO],
    ["x-smith-calf-raise", "Smith Machine Calf Raise", "Machine", "machine", NO],
    ["x-db-calf-raise", "Dumbbell Calf Raise", "Dumbbell", "dumbbell", NO],
    ["x-bw-calf-raise", "Bodyweight Calf Raise", "Bodyweight", "bodyweight", NO],
    ["x-sl-calf-raise", "Single-Leg Calf Raise", "Bodyweight", "bodyweight", NO],
    ["x-tibialis-raise", "Tibialis Raise", "Bodyweight", "bodyweight", NO, { also: "shin" }],
  ],
  Core: [
    ["e17", "Plank", "Bodyweight", "timed", CO],
    ["x-side-plank", "Side Plank", "Bodyweight", "timed", CO],
    ["x-hollow-hold", "Hollow Hold", "Bodyweight", "timed", CO],
    ["x-crunch", "Crunch", "Bodyweight", "bodyweight", CO, { also: "abs" }],
    ["x-sit-up", "Sit-Up", "Bodyweight", "bodyweight", CO, { also: "situp abs" }],
    ["x-cable-crunch", "Cable Crunch", "Cable", "machine", CO, { also: "abs" }],
    ["x-machine-crunch", "Machine Crunch", "Machine", "machine", CO, { also: "abs" }],
    ["x-hanging-leg-raise", "Hanging Leg Raise", "Bodyweight", "bodyweight", CO, { also: "abs" }],
    ["x-hanging-knee-raise", "Hanging Knee Raise", "Bodyweight", "bodyweight", CO, { also: "abs" }],
    ["x-lying-leg-raise", "Lying Leg Raise", "Bodyweight", "bodyweight", CO, { also: "abs" }],
    ["x-toes-to-bar", "Toes-to-Bar", "Bodyweight", "bodyweight", CO],
    ["x-russian-twist", "Russian Twist", "Bodyweight", "bodyweight", CO, { also: "oblique" }],
    ["x-bicycle-crunch", "Bicycle Crunch", "Bodyweight", "bodyweight", CO, { also: "oblique abs" }],
    ["x-dead-bug", "Dead Bug", "Bodyweight", "bodyweight", CO],
    ["x-ab-wheel", "Ab Wheel Rollout", "Other", "bodyweight", CO, { also: "roller" }],
    ["x-pallof-press", "Pallof Press", "Cable", "machine", CO],
    ["x-woodchop", "Cable Woodchop", "Cable", "machine", CO, { also: "oblique" }],
  ],
  Forearms: [
    ["x-wrist-curl", "Wrist Curl", "Dumbbell", "dumbbell", NO],
    ["x-reverse-wrist-curl", "Reverse Wrist Curl", "Dumbbell", "dumbbell", NO],
    ["x-reverse-curl", "Reverse Curl", "EZ bar", "machine", NO],
    ["x-dead-hang", "Dead Hang", "Bodyweight", "timed", NO, { also: "grip" }],
    ["x-plate-pinch", "Plate Pinch", "Other", "timed", NO, { also: "grip" }],
  ],
  "Full body": [
    ["e16", "Farmer Carry", "Dumbbell", "timed", CA, { group: "Legs", also: "farmers walk time" }],
    ["x-farmers-carry-distance", "Farmers Carry (distance)", "Kettlebell", "course", CA, { group: "Legs", hyrox: 6, meters: 200, also: "farmer walk" }],
    ["x-suitcase-carry", "Suitcase Carry", "Dumbbell", "timed", ["carry", "core"]],
    ["x-sled-push", "Sled Push", "Sled", "course", SQ, { group: "Legs", hyrox: 2, meters: 50 }],
    ["x-sled-pull", "Sled Pull", "Sled", "course", HL, { group: "Pull", hyrox: 3, meters: 50 }],
    ["x-burpee-broad-jump", "Burpee Broad Jump", "Bodyweight", "course", JU, { hyrox: 4, meters: 80 }],
    ["x-sandbag-lunge", "Sandbag Lunge", "Sandbag", "course", SQ, { group: "Legs", hyrox: 7, meters: 100 }],
    ["x-wall-ball", "Wall Ball", "Med ball", "machine", SQ, { hyrox: 8, race: "100 reps" }],
    ["x-burpee", "Burpee", "Bodyweight", "bodyweight", NO],
    ["x-thruster", "Thruster", "Barbell", "barbell", ["squat", "vertical_press"]],
    ["x-db-thruster", "Dumbbell Thruster", "Dumbbell", "dumbbell", ["squat", "vertical_press"]],
    ["x-power-clean", "Power Clean", "Barbell", "barbell", ["hinge", "jump"]],
    ["x-clean-and-jerk", "Clean and Jerk", "Barbell", "barbell", ["hinge", "vertical_press"]],
    ["x-snatch", "Snatch", "Barbell", "barbell", ["hinge", "jump"]],
    ["x-db-snatch", "Dumbbell Snatch", "Dumbbell", "machine", ["hinge", "jump"]],
    ["x-turkish-get-up", "Turkish Get-Up", "Kettlebell", "machine", CO],
    ["x-med-ball-slam", "Med Ball Slam", "Med ball", "machine", CO],
    ["x-battle-ropes", "Battle Ropes", "Other", "timed", NO],
    ["x-mountain-climber", "Mountain Climber", "Bodyweight", "timed", CO],
  ],
  Cardio: [
    ["e20", "Run", "Outdoor", "cardio", ["run"], { hyrox: 0, race: "8 × 1 km", also: "running" }],
    ["x-treadmill", "Treadmill Run", "Machine", "cardio", ["run"], { also: "running" }],
    ["e18", "Row Erg", "Machine", "cardio", ["row_erg"], { hyrox: 5, inMeters: true, race: "1000 m", also: "rower rowing machine" }],
    ["e19", "Ski Erg", "Machine", "cardio", ["ski_erg"], { hyrox: 1, inMeters: true, race: "1000 m", also: "skierg" }],
    ["x-bike", "Stationary Bike", "Machine", "cardio", NO, { also: "cycling spin" }],
    ["x-air-bike", "Air Bike", "Machine", "cardio", NO, { also: "assault echo" }],
    ["x-cycling", "Cycling", "Outdoor", "cardio", NO, { also: "bike" }],
    ["x-elliptical", "Elliptical", "Machine", "cardio", NO],
    ["x-stairs", "Stair Climber", "Machine", "timed", NO, { also: "stairmaster stepper" }],
    ["x-walk", "Walk", "Outdoor", "cardio", NO, { also: "walking hike" }],
    ["x-incline-walk", "Incline Treadmill Walk", "Machine", "cardio", NO],
    ["x-swim", "Swim", "Outdoor", "cardio", NO, { inMeters: true, also: "swimming" }],
    ["x-jump-rope", "Jump Rope", "Other", "timed", NO, { also: "skipping" }],
  ],
};

export const LIBRARY = Object.entries(ROWS).flatMap(([muscle, rows]) =>
  rows.map(([id, name, equip, mode, capabilities, { group, ...extra } = {}]) => ({
    id, name, group: group || MUSCLE_GROUP[muscle], mode, capabilities, muscle, equip, ...extra,
  })));

const LIBRARY_IDS = new Set(LIBRARY.map((e) => e.id));
export const isCustom = (ex) => !LIBRARY_IDS.has(ex.id);

/* someone's own exercise, saved before muscles existed, is filed by its
   name. Order matters: a "hamstring curl" is not a biceps curl. */
const NAME_HINTS = [
  [/calf|calves|tibialis/, "Calves"],
  [/hamstring|ham curl|leg curl|\brdl\b|romanian|nordic/, "Hamstrings"],
  [/glute|hip|abduct|adduct/, "Glutes & hips"],
  [/squat|lunge|leg press|leg ext|quad|step.?up/, "Quads"],
  [/sled|burpee|wall ?ball|carry|carries|clean|snatch|thruster|hyrox/, "Full body"],
  [/\brun|sprint|bike|cycl|\brow(er|ing)?\b.*(erg|machine)|\berg\b|swim|walk|elliptical|stair/, "Cardio"],
  [/wrist|forearm|grip|hang$/, "Forearms"],
  [/tricep|push.?down|skull/, "Triceps"],
  [/shoulder|overhead|lateral|delt|military/, "Shoulders"],
  [/bench|chest|\bpec|\bfly|push.?up|\bdips?\b/, "Chest"],
  [/\brows?\b|pull.?up|chin.?up|pull.?down|\blats?\b|deadlift|shrug|back/, "Back"],
  [/plank|crunch|sit.?up|\babs?\b|core|twist/, "Core"],
  [/curl|bicep/, "Biceps"],
];
export function muscleOf(ex) {
  if (ex.muscle) return ex.muscle;
  const name = (ex.name || "").toLowerCase();
  return NAME_HINTS.find(([re]) => re.test(name))?.[1] || "Other";
}

const HYROX_NAMES = /hyrox|\bsled|wall ?ball|burpee broad|sandbag lunge|ski ?erg/i;
export const isHyrox = (ex) => ex.hyrox != null || (isCustom(ex) && HYROX_NAMES.test(ex.name || ""));

/* what the race asks for at this station */
export const raceDistance = (ex) => ex.race || (ex.hyrox != null && ex.meters ? `${ex.meters} m` : "");

/* every word typed has to match something: name, muscle, equipment or a
   common other name. "calf raises" finds "Calf Raise". */
export function matchesSearch(ex, query) {
  const hay = `${ex.name} ${muscleOf(ex)} ${ex.equip || ""} ${ex.also || ""} ${isHyrox(ex) ? "hyrox" : ""}`
    .toLowerCase().replace(/-/g, " ");
  return query.toLowerCase().replace(/-/g, " ").split(/\s+/).filter(Boolean)
    .every((w) => hay.includes(w) || (w.length > 3 && w.endsWith("s") && hay.includes(w.slice(0, -1))));
}
