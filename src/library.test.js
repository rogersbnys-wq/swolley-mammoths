import { describe, it, expect } from "vitest";
import { LIBRARY, MUSCLES, muscleOf, isHyrox, raceDistance, matchesSearch } from "./library.js";
import { MODES, CAPABILITIES, setScore, setLabel, estimate1RM, migrate, substitutedPoints } from "./logic.js";

const find = (q) => LIBRARY.filter((e) => matchesSearch(e, q)).map((e) => e.name);
const byName = (n) => LIBRARY.find((e) => e.name === n);

describe("exercise library", () => {
  it("has no duplicate ids or names, and only known muscles, modes and movements", () => {
    expect(new Set(LIBRARY.map((e) => e.id)).size).toBe(LIBRARY.length);
    expect(new Set(LIBRARY.map((e) => e.name.toLowerCase())).size).toBe(LIBRARY.length);
    LIBRARY.forEach((e) => {
      expect(MUSCLES).toContain(e.muscle);
      expect(MODES[e.mode]).toBeTruthy();
      expect(e.equip).toBeTruthy();
      e.capabilities.forEach((c) => expect(CAPABILITIES[c]).toBeTruthy());
    });
  });

  it("keeps the original 21 exercises on their ids and logging modes, so old logs still read right", () => {
    const original = { e1: "Back Squat/barbell", e2: "Bench Press/barbell", e3: "Deadlift/barbell", e4: "Overhead Press/barbell",
      e5: "Barbell Row/barbell", e6: "Romanian Deadlift/barbell", e7: "Incline Dumbbell Press/dumbbell", e8: "Dumbbell Row/dumbbell",
      e9: "Pull-Up/bodyweight", e10: "Dip/bodyweight", e11: "Push-Up/bodyweight", e12: "Lat Pulldown/machine", e13: "Leg Press/machine",
      e14: "Leg Curl/machine", e15: "Cable Fly/machine", e16: "Farmer Carry/timed", e17: "Plank/timed", e18: "Row Erg/cardio",
      e19: "Ski Erg/cardio", e20: "Run/cardio", e21: "Box Jump/bodyweight" };
    Object.entries(original).forEach(([id, v]) => {
      const e = LIBRARY.find((x) => x.id === id);
      expect(`${e.name}/${e.mode}`).toBe(v);
    });
  });

  it("finds exercises by the words people use", () => {
    expect(find("calf raises").length).toBeGreaterThan(4);
    expect(find("hamstring curl")).toContain("Leg Curl");
    expect(find("rdl")).toContain("Romanian Deadlift");
    expect(find("pull up")).toContain("Pull-Up");
    expect(find("hyrox")).toHaveLength(9);
  });

  it("lists Hyrox in race order: the run, then the 8 stations", () => {
    const order = LIBRARY.filter(isHyrox).sort((a, b) => a.hyrox - b.hyrox);
    expect(order.map((e) => e.name)).toEqual(["Run", "Ski Erg", "Sled Push", "Sled Pull", "Burpee Broad Jump",
      "Row Erg", "Farmers Carry (distance)", "Sandbag Lunge", "Wall Ball"]);
    expect(order.map(raceDistance)).toEqual(["8 × 1 km", "1000 m", "50 m", "50 m", "80 m", "1000 m", "200 m", "100 m", "100 reps"]);
  });

  it("files someone's own exercises by name", () => {
    const own = (name) => muscleOf({ id: "abc", name });
    expect(own("calf raisers")).toBe("Calves");
    expect(own("Hamstring curls")).toBe("Hamstrings");
    expect(own("Spider curl")).toBe("Biceps");
    expect(own("Zottman thing")).toBe("Other");
    expect(isHyrox({ id: "abc", name: "Hyrox sim" })).toBe(true);
  });

  it("adds the new library to an existing log without touching their own exercises or sets", () => {
    const mine = { id: "mine1", name: "Calf raises", group: "Custom", mode: "machine", capabilities: [] };
    const saved = { unit: "lb", exercises: [{ id: "e2", name: "Bench Press", group: "Push", mode: "barbell", capabilities: ["horizontal_press"] }, mine],
      workouts: [{ id: "w", date: "2026-12-01", sets: [{ id: "s", exerciseId: "mine1", weight: 90, reps: 12, unit: "lb" }] }] };
    const out = migrate(saved);
    expect(out.exercises.find((e) => e.id === "mine1")).toEqual(mine);
    expect(out.exercises).toHaveLength(LIBRARY.length + 1);
    expect(out.workouts[0].sets[0]).toMatchObject({ exerciseId: "mine1", weight: 90, reps: 12 });
  });
});

describe("weight + distance sets", () => {
  const sled = byName("Sled Push");
  const set = (weight, meters, seconds) => ({ weight, meters, seconds, unit: "lb", exerciseId: sled.id });

  it("scores faster and heavier as better", () => {
    expect(setScore(set(200, 50, 60), sled, "lb", 0)).toBeGreaterThan(setScore(set(200, 50, 75), sled, "lb", 0));
    expect(setScore(set(250, 50, 60), sled, "lb", 0)).toBeGreaterThan(setScore(set(200, 50, 60), sled, "lb", 0));
    const jump = byName("Burpee Broad Jump");
    expect(setScore(set(0, 80, 200), jump, "lb", 0)).toBeGreaterThan(setScore(set(0, 80, 240), jump, "lb", 0));
  });
  it("reads as load, distance and time, and never as a 1RM", () => {
    expect(setLabel(set(200, 50, 75), sled, "lb")).toBe("200lb · 50m · 1:15");
    expect(estimate1RM([{ date: "2026-12-01", sets: [set(200, 50, 75)] }], sled, "lb", 0)).toBeNull();
  });
  it("shows erg work in metres with a 500m split", () => {
    expect(setLabel({ distance: 1000 / 1609.344, seconds: 240 }, byName("Row Erg"), "lb")).toBe("1000m · 4:00 (2:00/500m)");
  });
  it("leaves a gap in a lift's trend rather than inventing a conversion for a swap", () => {
    const data = { exercises: LIBRARY, workouts: [{ date: "2026-12-01",
      queue: [{ id: "q", exerciseId: "x-machine-chest-press", originalExerciseId: "e2" }],
      sets: [{ exerciseId: "x-machine-chest-press", weight: 150, reps: 8, unit: "lb" }] }] };
    expect(substitutedPoints(data, "e2", "lb")).toEqual([]);
  });
});
