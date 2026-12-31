import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { askCoach, runTool, TOOLS, MAX_STEPS, cleanUrl, makeSend, loadConnection, saveConnection } from "./coach.js";
import { seed, migrate, todayKey } from "./logic.js";
import worker from "../worker/index.js";

const NOW = new Date(2026, 5, 17, 12);
const ago = (n) => todayKey(new Date(2026, 5, 17 - n, 12));
const set = (exerciseId, weight, reps, more = {}) => ({ id: Math.random().toString(36), exerciseId, weight, reps, unit: "lb", ...more });
const DATA = () => migrate({
  ...seed(),
  goals: [{ id: "g1", label: "Hyrox", capabilities: ["squat", "run"], targetKind: "event" }],
  workouts: [
    { id: "w1", date: ago(20), sets: [set("e2", 175, 5)] },
    { id: "w2", date: ago(9), planName: "Push Day", sets: [set("e2", 95, 5, { warmup: true }), set("e2", 185, 5)] },
    { id: "w3", date: ago(2), planName: "Leg Day", sets: [set("e1", 225, 5, { pain: true, note: "left knee" })] },
  ],
});
const run = (name, input) => JSON.parse(runTool(name, input, DATA(), "lb", NOW).content);
const say = (text) => ({ stop_reason: "end_turn", content: [{ type: "text", text }] });
const call = (name, input = {}, id = "t1") => ({ stop_reason: "tool_use", content: [{ type: "thinking", thinking: "x", signature: "s" }, { type: "tool_use", id, name, input }] });

describe("coach tools: questions with known answers", () => {
  it("every declared tool runs on real and empty data without failing or changing it", () => {
    for (const d of [DATA(), seed()]) {
      const before = JSON.stringify(d);
      TOOLS.forEach((t) => expect(runTool(t.name, { exercise: "bench press" }, d, "lb", NOW).is_error).toBeUndefined());
      expect(JSON.stringify(d)).toBe(before);
    }
  });
  it("reports bench sessions newest first and leaves warmups out", () => {
    const r = run("get_lift", { exercise: "bench" });
    expect(r.exercise).toBe("Bench Press");
    expect(r.sessions.map((s) => s.best_set)).toEqual(["185 × 5", "175 × 5"]);
    expect(r.sessions[0].sets).toBe(1);
  });
  it("only returns workouts inside the window, with pain and notes", () => {
    const r = run("get_recent_workouts", { days: 7 });
    expect(r.total_sessions).toBe(1);
    expect(r.workouts[0].sets[0]).toMatchObject({ exercise: "Back Squat", set: "225 × 5", pain: true, note: "left knee" });
  });
  it("says running is missing from the plans for a Hyrox goal", () => {
    expect(run("get_goals").goals[0]).toMatchObject({ status: "amber", missing_from_plans: ["Running"] });
  });
  it("names the choices when an exercise isn't found", () => {
    expect(run("get_lift", { exercise: "zercher" }).exercises).toContain("Back Squat");
  });
  it("hands bad tool names back as errors", () => {
    expect(runTool("constructor", {}, DATA(), "lb", NOW).is_error).toBe(true);
  });
});

describe("the loop", () => {
  it("runs the tool the model asks for, returns the result, then answers", async () => {
    const send = vi.fn().mockResolvedValueOnce(call("get_lift", { exercise: "Bench Press" })).mockResolvedValueOnce(say("Bench is up."));
    const seen = [];
    const r = await askCoach({ question: "bench?", data: DATA(), unit: "lb", send, onTool: (l) => seen.push(l), now: NOW });
    expect(r).toEqual({ text: "Bench is up.", used: ["get_lift"] });
    expect(seen).toEqual(["Looking at that lift"]);
    const m = send.mock.calls[1][0].messages;
    expect(m[1].content[0].type).toBe("thinking");          // the reply goes back whole
    expect(m[2].content[0]).toMatchObject({ type: "tool_result", tool_use_id: "t1" });
    expect(m[2].content[0].content).toContain("185 × 5");
  });
  it("stops a model that never stops asking", async () => {
    const send = vi.fn(async (b) => (b.tool_choice ? say("Here's what I have.") : call("get_week")));
    const r = await askCoach({ question: "?", data: DATA(), unit: "lb", send, now: NOW });
    expect(r.text).toBe("Here's what I have.");
    expect(send).toHaveBeenCalledTimes(MAX_STEPS + 1);
  });
  it("trims history and always starts it with the person", async () => {
    const send = vi.fn().mockResolvedValue(say("ok"));
    const history = Array.from({ length: 21 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", text: `m${i}` }));
    await askCoach({ question: "next", history, data: DATA(), unit: "lb", send, now: NOW });
    const m = send.mock.calls[0][0].messages;
    expect(m[0].role).toBe("user");
    expect(m.length).toBeLessThanOrEqual(13);
  });
  it("doesn't pass off an empty reply as an answer", async () => {
    await expect(askCoach({ question: "?", data: DATA(), unit: "lb", send: async () => ({ stop_reason: "refusal", content: [] }), now: NOW })).rejects.toThrow(/didn't finish/);
  });
});

describe("connection", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.unstubAllGlobals());
  it("cleans addresses and refuses unsafe ones", () => {
    expect(cleanUrl("swolley-coach.me.workers.dev/")).toBe("https://swolley-coach.me.workers.dev");
    expect(cleanUrl("http://example.com")).toBeNull();
    expect(cleanUrl("")).toBeNull();
  });
  it("saves and forgets", () => {
    saveConnection({ url: "https://a.dev", passcode: "p" }); expect(loadConnection().url).toBe("https://a.dev");
    saveConnection(null); expect(loadConnection()).toBeNull();
  });
  it("explains a wrong passcode in plain words", async () => {
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 401 }));
    await expect(makeSend({ url: "https://a.dev", passcode: "x" })({})).rejects.toThrow(/passcode didn't work/);
  });
});

describe("relay", () => {
  const env = { ANTHROPIC_API_KEY: "sk-secret", COACH_PASSCODE: "right", ALLOWED_ORIGINS: "https://ok.dev" };
  const req = (o = {}) => new Request("https://relay.dev/", { method: "POST", headers: { origin: "https://ok.dev", "x-coach-passcode": "right", ...o.headers }, body: o.body ?? JSON.stringify({ model: "pricey", max_tokens: 99999, messages: [{ role: "user", content: "hi" }] }) });
  afterEach(() => vi.unstubAllGlobals());
  it("turns away the wrong passcode, the wrong site and oversized requests before calling out", async () => {
    const f = vi.fn(); vi.stubGlobal("fetch", f);
    expect((await worker.fetch(req({ headers: { "x-coach-passcode": "wrong" } }), env)).status).toBe(401);
    expect((await worker.fetch(req({ headers: { origin: "https://evil.dev" } }), env)).status).toBe(403);
    expect((await worker.fetch(req({ body: "x".repeat(400001) }), env)).status).toBe(413);
    expect((await worker.fetch(req({ body: "null" }), env)).status).toBe(400);
    expect((await worker.fetch(req(), { ...env, LIMIT: { limit: async () => ({ success: false }) } })).status).toBe(429);
    expect(f).not.toHaveBeenCalled();
  });
  it("adds the key, locks the model and length, and never returns the key", async () => {
    const f = vi.fn(async () => Response.json({ content: [{ type: "text", text: "yo" }], stop_reason: "end_turn", usage: {} }));
    vi.stubGlobal("fetch", f);
    const res = await worker.fetch(req(), env);
    const sent = JSON.parse(f.mock.calls[0][1].body);
    expect(sent).toMatchObject({ model: "claude-sonnet-5-6", max_tokens: 3000 });
    expect(f.mock.calls[0][1].headers["x-api-key"]).toBe("sk-secret");
    const text = await res.text();
    expect(res.status).toBe(200);
    expect(text).toContain("yo");
    expect(text).not.toContain("sk-secret");
  });
});
