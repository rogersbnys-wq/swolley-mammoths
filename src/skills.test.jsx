import React, { useState } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { SKILLS, URGENT, findExercise, readOffer, skillText, splitReply, turnNotes } from "./skills.js";
import { compareChecks, estimateFromPhotos, readEstimate } from "./photo.js";
import { askGemini, loadGemini, saveGemini } from "./gemini.js";
import { describeLog } from "./askAi.js";
import CoachChat from "./CoachChat.jsx";
import PhotoCheck from "./PhotoCheck.jsx";
import { seed, migrate, todayKey, goalVerdict, planAllItems } from "./logic.js";

const now = new Date();
const ago = (n) => todayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - n, 12));
const DATA = (more) => migrate({ ...seed(), workouts: [9, 5, 2].map((n) => ({ id: `w${n}`, date: ago(n), sets: [{ id: `s${n}`, exerciseId: "e2", unit: "lb", weight: 155, reps: 8 }] })), ...more });
const block = (o) => `Here you go.\n\n\`\`\`save\n${JSON.stringify(o)}\n\`\`\``;
const PLAN = { type: "plan", name: "Hyrox base", days: [
  { name: "Legs", items: [{ exercise: "Back Squat", sets: 4, reps: 5, rest: 180, note: "Leave 2 reps" }, { exercise: "Quantum Flux Lift", sets: 3, reps: 8 }] },
  { name: "Push", items: [{ exercise: "Bench Press", sets: "3", reps: 8 }] },
] };
const GOALS = { type: "goals", daysPerWeek: 4, equipment: "Full gym", avoid: "Overhead work", goals: [
  { template: "hyrox", label: "First Hyrox", date: ago(-100) }, { template: "stronger", label: "Bench 225", lift: "Bench Press", target: 225, date: ago(-90) },
] };
const stream = (text) => {
  const bytes = new TextEncoder().encode(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text }] }, finishReason: "STOP" }] })}\n\n`);
  let sent = false;
  return { ok: true, status: 200, body: { getReader: () => ({ read: async () => (sent ? { done: true } : ((sent = true), { done: false, value: bytes })) }) } };
};
const CONN = { key: "test-key-0123456789abcdef", models: ["gemini-3.8-flash"] };

describe("reading what the coach offers", () => {
  it("never shows the data block, even while it's arriving", () => {
    const full = block(GOALS);
    for (let i = 1; i <= full.length; i += 1) expect(splitReply(full.slice(0, i)).text).not.toMatch(/```|"type"|save/);
    expect(splitReply(full)).toMatchObject({ text: "Here you go.", save: { type: "goals" } });
    expect(splitReply("Just words.")).toEqual({ text: "Just words.", save: null, started: false });
    expect(splitReply('Hi\n```save\n{"type":"goals",').save).toBe(null);
    expect(splitReply(block({ type: "wipe" })).save).toBe(null);
  });
  it("turns goals into the app's own kind, tracked by the app", () => {
    const d = DATA(), o = readOffer(GOALS, d, "lb"), next = o.apply(d);
    expect(next.goals.map((g) => g.label)).toEqual(["First Hyrox", "Bench 225"]);
    expect(next.goals[0]).toMatchObject({ templateId: "hyrox", eventDate: ago(-100), target: null });
    expect(next.goals[1].target).toMatchObject({ kind: "lift", exerciseId: "e2", value: 225, deadline: ago(-90) });
    expect(next.goals[1].target.baseline.value).toBeGreaterThan(155);
    expect(next.profile).toMatchObject({ daysPerWeek: 4, equipment: "Full gym", avoid: "Overhead work" });
    next.goals.forEach((g) => expect(goalVerdict(g, next, "lb").headline).toBeTruthy());
    expect(d.goals).toEqual([]);
    /* a second save updates instead of adding a copy */
    const again = readOffer({ ...GOALS, goals: [{ template: "hyrox", label: "Hyrox Doubles" }] }, next, "lb").apply(next);
    expect(again.goals.map((g) => g.label)).toEqual(["Hyrox Doubles", "Bench 225"]);
    expect(again.goals[0]).toMatchObject({ id: next.goals[0].id, eventDate: ago(-100) });
  });
  it("keeps a goal's date when only the number changes, and tells the coach the date", () => {
    const d = readOffer(GOALS, DATA(), "lb").apply(DATA());
    expect(describeLog(d, "lb", now, { hidePrivate: true })).toContain(`Date: ${ago(-90)}`);
    const o = readOffer({ type: "goals", goals: [{ template: "stronger", lift: "Bench Press", target: 205 }] }, d, "lb");
    expect(o.lines[0]).toContain(`by ${ago(-90)}`);
    expect(o.apply(d).goals[1].target).toMatchObject({ value: 205, deadline: ago(-90) });
  });
  it("keeps bodyweight out of a goal's name, and has a home for other races", () => {
    const g = readOffer({ type: "goals", goals: [{ template: "leanout", label: "Lose fat from 210 lb" }, { template: "race", label: "Half marathon", date: ago(-80) }] }, DATA(), "lb").apply(DATA()).goals;
    expect(g.map((x) => x.label)).toEqual(["Lose fat", "Half marathon"]);
  });
  it("wraps up an interview that runs long", () => {
    const past = (n) => Array.from({ length: n }, () => [{ role: "user", text: "a" }, { role: "assistant", text: "b?" }]).flat();
    expect(turnNotes("goal-interview", "x", past(4))).toBe("");
    expect(turnNotes("goal-interview", "x", past(5))).toContain("message number 6");
    expect(turnNotes("goal-interview", "x", [...past(5), { role: "assistant", text: block(GOALS) }])).toBe("");
    expect(turnNotes("goal-review", "x", past(9))).toBe("");
  });
  it("keeps medical details out of what it saves", () => {
    const p = readOffer({ type: "goals", avoid: "Deadlifts (herniated disc), overhead pressing due to shoulder surgery", goals: [{ template: "stronger", label: "Stronger after my torn ACL" }] }, DATA(), "lb").apply(DATA());
    expect(p.profile.avoid).toBe("Deadlifts, overhead pressing");
    expect(p.goals[0].label).toBe("Get stronger");
    expect(turnNotes("goal-interview", "I take blood pressure medicine", [])).toContain("doctor");
  });
  it("spots an emergency without waiting for the coach", () => {
    for (const s of ["I got chest pain", "nearly fainted on the rower", "my chest feels tight", "I can't breathe", "I blacked out"]) expect(URGENT.test(s)).toBe(true);
    for (const s of ["chest press", "sore chest day", "my knee hurts", "what's my best bench"]) expect(URGENT.test(s)).toBe(false);
  });
  it("drops bad dates, unknown goals and targets it can't track", () => {
    const o = readOffer({ type: "goals", goals: [{ template: "hyrox", date: ago(5) }, { template: "nope" }, { template: "stronger", lift: "Back Squat", target: 315, date: ago(-50) }] }, DATA(), "lb");
    const g = o.apply(DATA()).goals;
    expect(g).toHaveLength(2);
    expect(g[0].eventDate).toBeUndefined();
    expect(g[1].target).toBe(null);
    expect(o.warn.join()).toMatch(/Log Back Squat once/);
    expect(readOffer({ type: "goals", goals: [null, 4], daysPerWeek: "x" }, DATA(), "lb")).toBe(null);
  });
  it("saves a plan, says what it left out, and only replaces its own plans", () => {
    const d = DATA(), o = readOffer(PLAN, d, "lb"), next = o.apply(d);
    expect(o.warn[0]).toContain("Quantum Flux Lift");
    expect(next.plans).toHaveLength(d.plans.length + 1);
    expect(planAllItems(next.plans.at(-1)).map((i) => [i.exerciseId, i.sets, i.reps, i.rest])).toEqual([["e1", 4, 5, 180], ["e2", 3, 8, 90]]);
    const redo = readOffer(PLAN, next, "lb");
    expect(redo.button).toBe("Update this plan");
    expect(redo.apply(next).plans).toHaveLength(next.plans.length);
    const cut = readOffer({ ...PLAN, days: PLAN.days.slice(0, 1) }, next, "lb");
    expect(cut.warn.at(-1)).toBe("No longer in this plan: Bench Press.");
    const mine = DATA({ plans: [{ id: "x", name: "Hyrox base", items: [] }] });
    expect(readOffer(PLAN, mine, "lb").apply(mine).plans.map((p) => p.name)).toEqual(["Hyrox base", "Hyrox base (2)"]);
    expect(readOffer({ type: "plan", days: [{ items: [{ exercise: "zzz" }] }] }, d, "lb")).toBe(null);
  });
  it("finds exercises by loose names", () => {
    expect(findExercise("bench press", DATA()).id).toBe("e2");
    expect(findExercise("", DATA())).toBe(null);
  });
});

describe("what a skill sends", () => {
  it("adds the skill, and the exercise list only for a plan", async () => {
    expect(skillText("plan", DATA())).toMatch(/\nBarbell: .*Back Squat/);
    expect(skillText("goal-review", DATA())).not.toContain("EXERCISE LIST");
    const f = vi.fn().mockResolvedValue(stream("ok")); vi.stubGlobal("fetch", f);
    await askGemini({ question: "x", data: DATA(), unit: "lb", conn: CONN, skill: "plan" });
    const body = JSON.parse(f.mock.calls[0][1].body);
    expect(JSON.stringify(body)).toContain("SKILL: WORKOUT PLAN");
    expect(body.generationConfig.thinkingConfig).toEqual({ thinkingLevel: "MEDIUM" });
    expect(JSON.stringify(body)).not.toContain("emergency sign");
    f.mockResolvedValue(stream("ok"));
    await askGemini({ question: "I nearly fainted", history: [{ role: "user", text: "plan" }, { role: "assistant", text: block(PLAN) }], data: DATA(), unit: "lb", conn: CONN, skill: "plan" });
    const sys = JSON.parse(f.mock.calls[1][1].body).systemInstruction.parts[0].text;
    expect(sys).toContain("emergency sign"); expect(sys).toContain('named "Hyrox base"');
    vi.unstubAllGlobals();
  });
  it("keeps notes the person typed private, but not the coach's own", () => {
    const d = readOffer(PLAN, DATA(), "lb").apply(DATA());
    expect(describeLog(d, "lb", now, { hidePrivate: true })).toContain("Leave 2 reps");
    planAllItems(d.plans.at(-1))[0].note = "my bad knee";
    expect(describeLog(d, "lb", now, { hidePrivate: true })).not.toContain("my bad knee");
    d.photoChecks = [{ date: ago(1), low: 14, high: 21, waist: 33.7, waistUnit: "in" }];
    expect(describeLog(d, "lb", now)).not.toContain("33.7");
  });
});

describe("skills on the Coach tab", () => {
  let latest;
  const Host = ({ data }) => { const [d, set] = useState(data); latest = d; return <CoachChat data={d} unit="lb" update={set} />; };
  beforeEach(() => { localStorage.clear(); saveGemini(CONN); });
  afterEach(() => { if (screen.queryByText("New chat")) fireEvent.click(screen.getByText("New chat")); cleanup(); vi.unstubAllGlobals(); });

  it("saves only after a tap, and once", async () => {
    const f = vi.fn().mockResolvedValueOnce(stream(block(GOALS))).mockResolvedValueOnce(stream("Next.")); vi.stubGlobal("fetch", f);
    render(<Host data={DATA()} />);
    fireEvent.click(screen.getByText("Set my goals"));
    await screen.findByText("Your goals");
    expect(latest.goals).toEqual([]);
    fireEvent.click(screen.getByText("Save"));
    expect(latest.goals).toHaveLength(2);
    expect(screen.queryByText("Save")).toBe(null);
    /* the skill stays on for the next message, which knows it was saved */
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "thanks" } });
    fireEvent.submit(screen.getByRole("textbox").closest("form"));
    await screen.findByText("Next.");
    expect(f.mock.calls[1][1].body).toContain("SKILL: GOAL INTERVIEW");
    expect(f.mock.calls[1][1].body).toContain("They tapped Save");
  });
  it("says so when a block can't be read", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(stream('Plan:\n```save\n{"type":"plan"')));
    render(<Host data={DATA()} />);
    fireEvent.click(screen.getByText("Build my plan"));
    await screen.findByText(/didn't finish that in a way the app can save/);
  });
  it("shows every skill only when Gemini is set up", () => {
    render(<Host data={DATA()} />);
    SKILLS.forEach((s) => expect(screen.getByText(s.name)).toBeTruthy());
    cleanup(); localStorage.clear();
    render(<Host data={DATA()} />);
    SKILLS.forEach((s) => expect(screen.queryByText(s.name)).toBe(null));
  });
});

describe("photo check-in", () => {
  const PIC = "data:image/jpeg;base64,QUJD";
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
  it("won't send a photo without billing on", async () => {
    const f = vi.fn(); vi.stubGlobal("fetch", f);
    await expect(estimateFromPhotos({ photos: [PIC], conn: CONN })).rejects.toThrow(/billing/);
    expect(f).not.toHaveBeenCalled();
    f.mockResolvedValue(stream('{"ok":true,"low":15,"high":21,"clarity":"medium","why":"a","better":"b"}'));
    const r = await estimateFromPhotos({ photos: [PIC], conn: { ...CONN, billing: true } });
    expect(r.estimate).toMatchObject({ low: 15, high: 21 });
    expect(JSON.parse(f.mock.calls[0][1].body).contents[0].parts[0]).toEqual({ inlineData: { mimeType: "image/jpeg", data: "QUJD" } });
    expect(r.conn.billing).toBe(true);
  });
  it("widens a range that's too sure of itself, and passes on a refusal", () => {
    expect(readEstimate('```json\n{"ok":true,"low":17,"high":18}\n```')).toMatchObject({ low: 15, high: 20, clarity: "low" });
    expect(() => readEstimate('{"ok":false,"reason":"I can\'t see enough."}')).toThrow("I can't see enough.");
    for (const bad of ["", "no", '{"ok":true}', '{"ok":true,"low":30,"high":10}']) expect(() => readEstimate(bad)).toThrow(/usable/);
  });
  it("only calls a change when the ranges don't overlap", () => {
    expect(compareChecks({ low: 14, high: 19 }, { low: 17, high: 23 })).toMatch(/Too close/);
    expect(compareChecks({ low: 10, high: 15, waist: 32, waistUnit: "in" }, { low: 17, high: 23, waist: 33.5, waistUnit: "in" })).toBe("Lower than last time. Your waist is down 1.5 in.");
  });
  it("stays locked until billing is confirmed", async () => {
    const onConn = vi.fn();
    render(<PhotoCheck data={DATA()} unit="lb" conn={CONN} onConn={onConn} update={() => {}} onClose={() => {}} />);
    expect(screen.queryByLabelText("Choose photos")).toBe(null);
    expect(screen.getByText("Unlock photo check-ins").disabled).toBe(true);
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByText("Unlock photo check-ins"));
    expect(onConn).toHaveBeenCalledWith({ ...CONN, billing: true });
  });
});

it("puts the question back if you leave the tab before the answer", async () => {
  localStorage.clear(); saveGemini(CONN);
  vi.stubGlobal("fetch", vi.fn((_, o) => new Promise((ok, no) => o.signal.addEventListener("abort", () => no(new Error("aborted"))))));
  render(<CoachChat data={DATA()} unit="lb" update={() => {}} />);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Is my bench ok?" } });
  fireEvent.submit(screen.getByRole("textbox").closest("form"));
  await screen.findByText(/Thinking/);
  cleanup();
  await waitFor(() => { cleanup(); render(<CoachChat data={DATA()} unit="lb" update={() => {}} />); expect(screen.getByRole("textbox").value).toBe("Is my bench ok?"); });
  screen.getByText(/You left before the coach finished/);
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(stream("Yes.")));
  fireEvent.submit(screen.getByRole("textbox").closest("form"));
  await screen.findByText("Yes.");
  fireEvent.click(screen.getByText("New chat")); cleanup(); vi.unstubAllGlobals();
});
