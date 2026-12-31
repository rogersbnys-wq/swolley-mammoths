import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { askGemini, connectGemini, rankModels, saveGemini, loadGemini } from "./gemini.js";
import { describeLog } from "./askAi.js";
import CoachChat from "./CoachChat.jsx";
import { seed, migrate, todayKey, coachInsights } from "./logic.js";

const KEY = "test-key-0123456789abcdef";
const now = new Date();
const ago = (n) => todayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - n, 12));
const set = (exerciseId, more) => ({ id: Math.random().toString(36), exerciseId, unit: "lb", weight: 0, reps: 8, ...more });
const DATA = () => migrate({
  ...seed(), bodyweight: 183.7, bodyweightLog: [{ date: ago(1), weight: 183.7, unit: "lb" }],
  goals: [
    { id: "g1", templateId: "leanout", label: "Lose fat", capabilities: [], target: { kind: "bodyweight", value: 171.3, deadline: ago(-60), baseline: { value: 190.9, date: ago(30) } } },
    { id: "g2", templateId: "hyrox", label: "Hyrox", capabilities: ["run"], targetKind: "event" },
  ],
  plans: [{ id: "p1", name: "Mine", items: [{ exerciseId: "e2", sets: 3, reps: 5, note: "SECRETCUE" }] }],
  workouts: [30, 20, 10, 5, 2].map((n) => ({ id: `w${n}`, date: ago(n), sets: [
    set("e9", { reps: 8, added: 0 }), set("e2", { weight: 155, reps: 8, pain: n === 2, note: n === 2 ? "SECRETNOTE" : "" }),
  ] })),
});
const reply = (status, json) => ({ ok: status < 400, status, json: async () => json });
const answer = (text, more = {}) => reply(200, { candidates: [{ content: { parts: [{ text: "hidden", thought: true }, { text }] }, finishReason: "STOP", ...more }] });
const model = (id, how = "generateContent") => ({ name: `models/${id}`, supportedGenerationMethods: [how] });

describe("what Gemini is sent", () => {
  it("leaves out bodyweight, notes and pain, and every number that gives bodyweight away", () => {
    const full = describeLog(DATA(), "lb", now), safe = describeLog(DATA(), "lb", now, { hidePrivate: true });
    expect(full).toMatch(/183\.7/); expect(full).toContain("SECRETNOTE"); expect(full).toContain("SECRETCUE"); expect(full).toContain("PAIN");
    for (const bad of [/183|171\.3|190\.9/, /SECRET/, /pain/i, /bodyweight/i]) expect(safe).not.toMatch(bad);
    /* a pull-up's estimated max is bodyweight in disguise */
    expect(full.match(/- Pull-Up \(.*/)[0]).toContain("estimated 1RM");
    expect(safe.match(/- Pull-Up \(.*/)[0]).not.toContain("1RM");
    expect(safe).toContain("No recent progress on Pull-Up.");
    expect(safe).toContain("Bench Press: 155 × 8");
  });
  it("sends the key in a header, never in the address or the body", async () => {
    const f = vi.fn().mockResolvedValue(answer("Do rows."));
    vi.stubGlobal("fetch", f);
    const r = await askGemini({ question: "What now?", history: [{ role: "user", text: "a" }, { role: "assistant", text: "b" }], data: DATA(), unit: "lb", conn: { key: KEY, models: ["m1"] } });
    const [url, req] = f.mock.calls[0];
    expect(r.text).toBe("Do rows.");
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/models/m1:generateContent");
    expect(req.headers["x-goog-api-key"]).toBe(KEY);
    expect(url + req.body).not.toContain(KEY);
    expect(req.body).not.toMatch(/183\.7|SECRET/);
    expect(JSON.parse(req.body).contents.map((c) => c.role)).toEqual(["user", "model", "user"]);
  });
});

describe("choosing and falling back between models", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("ranks what the key can use and skips image, voice and pro models", () => {
    expect(rankModels([model("gemini-2.5-flash"), model("gemini-10-flash"), model("gemini-9.5-flash-lite"), model("gemini-9-pro"), model("gemini-3.8-flash-tts"), model("gemini-3.8-flash"), model("gemini-x-embed", "embedContent")]))
      .toEqual(["gemini-3.8-flash", "gemini-10-flash", "gemini-2.5-flash", "gemini-9.5-flash-lite"]);
  });
  it("tries the next model when one is out of free allowance, and remembers it", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(reply(429, { error: { status: "RESOURCE_EXHAUSTED" } })).mockResolvedValueOnce(answer("ok")));
    const r = await askGemini({ question: "q", data: DATA(), unit: "lb", conn: { key: KEY, models: ["a", "b"] } });
    expect(r.conn.models).toEqual(["b", "a"]);
  });
  it("explains the free limit, and doesn't retry a bad key", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply(429, { error: {} })));
    await expect(askGemini({ question: "q", data: DATA(), unit: "lb", conn: { key: KEY, models: ["a", "b"] } })).rejects.toThrow(/free limit/);
    const f = vi.fn().mockResolvedValue(reply(400, { error: { status: "INVALID_ARGUMENT", details: [{ reason: "API_KEY_INVALID" }] } }));
    vi.stubGlobal("fetch", f);
    await expect(askGemini({ question: "q", data: DATA(), unit: "lb", conn: { key: KEY, models: ["a", "b"] } })).rejects.toThrow(/didn't accept that key/);
    expect(f).toHaveBeenCalledTimes(1);
  });
  it("rejects a half-pasted key without contacting Google", async () => {
    const f = vi.fn(); vi.stubGlobal("fetch", f);
    await expect(connectGemini("abc def")).rejects.toThrow(/whole key/);
    expect(f).not.toHaveBeenCalled();
  });
});

describe("the Coach tab with Gemini", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
  it("sets up a key, answers in place, and reminds about pain itself", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(reply(200, { models: [model("gemini-3.8-flash")] })).mockResolvedValueOnce(answer("## Next\nBench **160**.")));
    render(<CoachChat data={DATA()} unit="lb" />);
    fireEvent.click(screen.getByText("Get answers in the app, free"));
    fireEvent.change(screen.getByLabelText("Gemini key"), { target: { value: ` ${KEY} ` } });
    fireEvent.click(screen.getByText("Save key"));
    await screen.findByText("Copy instead");
    fireEvent.click(screen.getByText("What should I focus on this week?"));
    expect(await screen.findByText("160")).toBeTruthy();
    expect(screen.getByText("Next").tagName).toBe("STRONG");
    expect(screen.getByText(/You flagged pain on Bench Press/)).toBeTruthy();
    expect(loadGemini().key).toBe(KEY);
  });
  it("shows a refused key's reason and saves nothing", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply(400, { error: { message: "API key not valid." } })));
    render(<CoachChat data={DATA()} unit="lb" />);
    fireEvent.click(screen.getByText("Get answers in the app, free"));
    fireEvent.change(screen.getByLabelText("Gemini key"), { target: { value: KEY } });
    fireEvent.click(screen.getByText("Save key"));
    expect(await screen.findByText(/didn't accept that key/)).toBeTruthy();
    expect(loadGemini()).toBeNull();
  });
  it("can switch to copying and back, and remove the key", async () => {
    saveGemini({ key: KEY, models: ["a"] });
    render(<CoachChat data={DATA()} unit="lb" />);
    fireEvent.click(screen.getByText("Copy instead"));
    fireEvent.click(screen.getByText("Back to answers in the app"));
    fireEvent.click(screen.getByText("Settings"));
    fireEvent.click(screen.getByText("Remove key"));
    await waitFor(() => expect(screen.getByText("Get answers in the app, free")).toBeTruthy());
    expect(loadGemini()).toBeNull();
  });
});

it("pull-ups with no bodyweight entered aren't called stalled", () => {
  const d = { ...DATA(), bodyweight: 0, bodyweightLog: [] };
  expect(coachInsights(d, "lb", now).some((i) => i.type === "stall" && i.exerciseId === "e9")).toBe(false);
});
