import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeStore, split, join } from "./store.js";
import { makeClaudeAsk } from "./claudeCoach.js";
import { checkNumbers, runTool, TOOLS } from "../coach.js";
import { seed, migrate, daysAgo } from "../logic.js";

const set = (id, exerciseId, weight, reps) => ({ id, exerciseId, weight, reps, unit: "lb" });
const LOG = () => migrate({ ...seed(), workouts: [
  { id: "a", date: "2026-11-02", sets: [set("1", "e2", 175, 5)] },
  { id: "b", date: "2026-12-20", sets: [set("2", "e2", 185, 5)] },
] });

/* a stand-in for Claude's storage */
function fakeCol(docs = {}, opts = {}) {
  const writes = [];
  return { docs, writes, opts,
    limit: () => ({ get: async () => { if (opts.down) throw { code: "unavailable" }; return { metadata: { fromCache: !!opts.cached }, docs: Object.entries(docs).map(([id, v]) => ({ id, data: () => v })) }; } }),
    doc: (id) => ({
      set: async (v) => { if (opts.noWrite) throw { code: "revoked" }; writes.push(id); docs[id] = v; },
      delete: async () => { writes.push(`-${id}`); delete docs[id]; },
    }) };
}
const open = (col) => makeStore({ getCollection: async () => col, delay: 0 });
beforeEach(() => { localStorage.clear(); vi.spyOn(console, "error").mockImplementation(() => {}); });

describe("private storage", () => {
  it("round trips the whole log", () => { expect(join(split(LOG()))).toEqual(LOG()); });
  it("writes nothing on open, and only the changed part after an edit", async () => {
    const col = fakeCol(Object.fromEntries(Object.entries(split(LOG())).map(([k, v]) => [k, JSON.parse(v)])));
    const s = open(col); const d = await s.load(); s.save(d); await s.flush();
    expect(col.writes).toEqual([]);
    const w = d.workouts[1];
    s.save({ ...d, workouts: [d.workouts[0], { ...w, sets: [...w.sets, set("3", "e2", 190, 3)] }] }); await s.flush();
    expect(col.writes).toEqual(["w_2026-12-2"]);
    expect((await open(col).load()).workouts[1].sets).toHaveLength(2);
  });
  it("doesn't save starter data over an empty store", async () => {
    const col = fakeCol(); const s = open(col);
    expect(await s.load()).toBeNull(); s.save(seed()); await s.flush();
    expect(col.writes).toEqual([]);
  });
  it("refuses to open when the log can't be read or isn't confirmed", async () => {
    await expect(open(fakeCol({}, { down: true })).load()).rejects.toBeTruthy();
    await expect(open(fakeCol({}, { cached: true })).load()).rejects.toThrow(/not confirmed/);
  });
  it("keeps an unsent change on the device and sends it next time", async () => {
    const col = fakeCol({}, { noWrite: true }); const s = open(col);
    await s.load(); s.save(seed()); s.save(LOG()); expect(await s.flush()).toBe(false);
    col.opts.noWrite = false;
    const s2 = open(col); const d = await s2.load();
    expect(d.workouts).toHaveLength(2); s2.save(d); await s2.flush();
    expect(Object.keys(col.docs)).toContain("w_2026-12-2");
  });
  it("removes a deleted session", async () => {
    const col = fakeCol(); const s = open(col); await s.load(); s.save(seed()); s.save(LOG()); await s.flush();
    s.save({ ...LOG(), workouts: [LOG().workouts[0]] }); await s.flush();
    expect(col.writes).toContain("-w_2026-12-2");
  });
});

describe("the number check", () => {
  const ev = ['{"estimate":230.6,"best_set":"185 × 5","date":"2026-12-20","rate":0.69}'];
  it("keeps numbers the app supplied, rounded or as a percent", () => {
    const t = "Bench is about 231, best set 185 × 5 on December 20. You hit 69% of sessions. Your 1RM is an estimate.";
    expect(checkNumbers(t, ev)).toBe(t);
  });
  it("cuts only the sentence with an invented number", () => {
    const r = checkNumbers("Your best set was 185 × 5. Try 240 next week. Keep going.", ev);
    expect(r).toContain("185 × 5"); expect(r).toContain("Keep going."); expect(r).not.toContain("240"); expect(r).toMatch(/left something out/);
  });
  it("won't guess when nothing holds up", () => { expect(checkNumbers("You benched 999.", ev)).toMatch(/won't guess/); });
  it("keeps decimals whole and takes out em dashes", () => {
    expect(checkNumbers("Your estimate is 230.6 lb \u2014 solid.", ev)).toBe("Your estimate is 230.6 lb, solid.");
    expect(checkNumbers("It was 230.7.", ev)).not.toContain("230.7");
  });
});

describe("the coach on Claude", () => {
  const ask = (sample, over = {}) => makeClaudeAsk(async () => sample)({ question: "How is my bench?", data: LOG(), unit: "lb", now: new Date(2026, 11, 30, 12), ...over });
  it("offers only the read-only lookups and answers from their results", async () => {
    const data = LOG(), before = JSON.stringify(data), seen = [];
    const sample = vi.fn(async (_, o) => {
      o.onText({ text: "Let me look." });
      await o.tools.find((t) => t.name === "get_lift").execute({ exercise: "bench" });
      return { text: "Let me look.\n\nYour best set is 185 × 5. You could hit 300.", truncated: false };
    });
    const r = await ask(sample, { data, onTool: (l) => seen.push(l) });
    expect(r.text).toMatch(/^Your best set is 185 × 5\./); expect(r.text).not.toContain("300");
    expect(sample.mock.calls[0][1].tools.map((t) => t.name)).toEqual(TOOLS.map((t) => t.name));
    expect(seen).toEqual(["Looking at that lift"]); expect(JSON.stringify(data)).toBe(before);
  });
  it("explains a declined permission in plain words", async () => {
    await expect(ask(async () => { throw { code: "not_granted" }; })).rejects.toThrow(/choose Allow/);
  });
  it("says so when Claude isn't there", async () => { await expect(ask(null)).rejects.toThrow(/inside Claude/); });
  it("keeps every lookup small on a big log", () => {
    const d = LOG();
    d.workouts = Array.from({ length: 60 }, (_, i) => ({ id: `w${i}`, date: `2026-${i < 30 ? 11 : 12}-${String((i % 30) + 1).padStart(2, "0")}`, sets: Array.from({ length: 25 }, (_, j) => ({ ...set(`${i}-${j}`, "e2", 185, 5), note: "a fairly long note about how it felt today" })) }));
    TOOLS.forEach((t) => expect(runTool(t.name, { days: 90, exercise: "bench" }, d, "lb", new Date(2026, 11, 30)).content.length).toBeLessThan(30000));
  });
  it("gives the change between sessions so the coach never subtracts", () => {
    const r = JSON.parse(runTool("get_lift", { exercise: "bench" }, LOG(), "lb", new Date(2026, 11, 30)).content);
    expect(r.change_in_best_set_1rm.first_to_latest).toBeCloseTo(11.7, 1);
  });
});

it("counts days by the calendar, morning or night", () => {
  for (const h of [0, 9, 13, 23]) {
    expect(daysAgo("2026-12-29", new Date(2026, 11, 30, h, 30))).toBe("yesterday");
    expect(daysAgo("2026-12-24", new Date(2026, 11, 30, h, 30))).toBe("6d ago");
  }
});
