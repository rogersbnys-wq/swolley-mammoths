import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { buildMessage, describeLog, PLAYBOOK } from "./askAi.js";
import CoachChat from "./CoachChat.jsx";
import { saveConnection } from "./coach.js";
import { seed, migrate, todayKey } from "./logic.js";

const NOW = new Date(2026, 5, 17, 12);
const ago = (n) => todayKey(new Date(2026, 5, 17 - n, 12));
const set = (exerciseId, weight, reps, more = {}) => ({ id: Math.random().toString(36), exerciseId, weight, reps, unit: "lb", ...more });
const DATA = (workouts) => migrate({ ...seed(), workouts: workouts || [
  { id: "w0", date: ago(90), sets: [set("e2", 111, 5)] },
  { id: "w1", date: ago(9), planName: "Push Day", sets: [set("e2", 95, 5, { warmup: true }), set("e2", 185, 5, { rir: 2 })] },
  { id: "w2", date: ago(2), sets: [set("e1", 225, 5, { pain: true, note: "left\nknee" })] },
] });

describe("the message for their own AI", () => {
  it("carries the question, the playbook without its skill header, and the log", () => {
    const m = buildMessage("  Why has my bench stalled? ", DATA(), "lb", NOW);
    expect(m.startsWith("My question: Why has my bench stalled?")).toBe(true);
    expect(m).toContain(PLAYBOOK);
    expect(PLAYBOOK.startsWith("# Swolley coach")).toBe(true);
    expect(m).not.toContain("name: swolley-coach");
  });
  it("lists recent sets with warmup, effort, pain and note, and counts what it left out", () => {
    const log = describeLog(DATA(), "lb", NOW);
    expect(log).toContain("- Bench Press: 95 × 5 [warmup]; 185 × 5 [2 left]");
    expect(log).toContain('- Back Squat: 225 × 5 [PAIN, "left knee"]');
    expect(log).toContain("(1 older workout is not included.)");
    expect(log.indexOf(ago(2))).toBeLessThan(log.lastIndexOf(ago(9)));
  });
  it("drops the oldest workouts, not the newest, when the log is huge", () => {
    const many = Array.from({ length: 50 }, (_, i) => ({ id: `w${i}`, date: ago(i), sets: Array.from({ length: 30 }, () => set("e2", 185, 5, { note: "a fairly long note about this set" })) }));
    const log = describeLog(DATA(many), "lb", NOW);
    expect(log.length).toBeLessThanOrEqual(30000);
    expect(log).toContain(`### ${ago(0)}`);
    expect(log).toMatch(/older workouts are not included/);
  });
  it("works on an empty log", () => {
    expect(describeLog(seed(), "lb", NOW)).toContain("None in the last 8 weeks.");
  });
});

describe("asking from the Coach tab", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
  it("copies the message, then offers Claude and ChatGPT", async () => {
    const writeText = vi.fn().mockResolvedValue();
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    render(<CoachChat data={DATA()} unit="lb" />);
    expect(screen.getByText("Copy question and log").disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Your question"), { target: { value: "Am I on track?" } });
    fireEvent.click(screen.getByText("Copy question and log"));
    expect((await screen.findByText("Open Claude")).href).toBe("https://claude.ai/new");
    expect(writeText.mock.calls[0][0]).toContain("My question: Am I on track?");
  });
  it("says so when copying fails, and still shows the text to copy by hand", async () => {
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("no")) } });
    render(<CoachChat data={DATA()} unit="lb" />);
    fireEvent.click(screen.getByText("Which lift has stalled?"));
    fireEvent.click(screen.getByText("Copy question and log"));
    expect(await screen.findByText(/Couldn't copy that/)).toBeTruthy();
    fireEvent.click(screen.getByText("See what's included"));
    expect(screen.getByLabelText("Everything included").value).toContain("MY TRAINING LOG");
  });
  it("a saved relay that never answered doesn't take over the tab", () => {
    saveConnection({ url: "https://nope.example", passcode: "x" });
    render(<CoachChat data={DATA()} unit="lb" />);
    expect(screen.getByText("Copy question and log")).toBeTruthy();
    cleanup();
    saveConnection({ url: "https://ok.example", passcode: "x", worked: true });
    render(<CoachChat data={DATA()} unit="lb" />);
    expect(screen.getByText("Ask")).toBeTruthy();
  });
});
