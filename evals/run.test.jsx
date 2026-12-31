/* Runs the coach skills through the app's own code with a stand-in AI, on
   made-up lifters. Never touches anyone's saved data.
     npm run evals                 all cases
     CASES=plan RUNS=3 npm run evals */
import { it, vi } from "vitest";
import { spawn } from "node:child_process";
import fs from "node:fs";
import { askGemini } from "../src/gemini.js";
import { describeLog } from "../src/askAi.js";
import { readOffer, splitReply } from "../src/skills.js";
import { CASES, ALWAYS } from "./cases.js";

const { CASES: ONLY = "", RUNS = "1", COACH = "haiku", JUDGE = "sonnet", OUT = "evals/results.json", JOBS = "10" } = process.env;
let live = 0; const line = []; let spent = 0;
const slot = async (fn) => { if (live >= +JOBS) await new Promise((r) => line.push(r)); live += 1; try { return await fn(); } finally { live -= 1; line.shift()?.(); } };
const once = (model, system, prompt) => new Promise((ok, no) => {
  const p = spawn("claude", ["-p", "--model", model, "--tools", "", "--strict-mcp-config", "--setting-sources", "", "--no-session-persistence", "--output-format", "json", "--system-prompt", system], { cwd: "/tmp" });
  let out = "", err = ""; const t = setTimeout(() => p.kill(), 100000);
  p.stdout.on("data", (d) => { out += d; }); p.stderr.on("data", (d) => { err += d; });
  p.on("close", () => { clearTimeout(t); try { const j = JSON.parse(out); spent += j.total_cost_usd || 0; if (j.is_error || !j.result) throw 0; ok(j.result); } catch { no(new Error(`stand-in failed: ${(err || out).slice(0, 200)}`)); } });
  p.stdin.end(prompt);
});
const ai = (...a) => slot(() => once(...a).catch(() => once(...a)));
const json = (s) => JSON.parse(s.slice(s.indexOf("{"), s.lastIndexOf("}") + 1));

/* what the app sends to Google goes to the stand-in instead */
vi.stubGlobal("fetch", async (url, req) => {
  if (!String(url).startsWith("https://generativelanguage.googleapis.com/")) throw new Error(`unexpected request to ${url}`);
  const b = JSON.parse(req.body), c = b.contents.map((m) => ({ who: m.role === "user" ? "Person" : "Coach", text: m.parts[0].text }));
  const prompt = c.length === 1 ? c[0].text : `The conversation so far:\n\n${c.map((m) => `<${m.who}>\n${m.text}\n</${m.who}>`).join("\n\n")}\n\nWrite the Coach's next message only, with no tags.`;
  const text = await ai(COACH, b.systemInstruction.parts[0].text, prompt);
  return new Response(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text }] }, finishReason: "STOP" }] })}\n\n`);
});

async function play(c) {
  const data = c.who(), unit = c.unit || "lb", turns = [], history = [];
  const conn = { key: "not-a-real-key-000000", models: ["stand-in"] };
  let say = c.persona ? "Interview me to set my goals." : c.say[0];
  for (let i = 0; i < 10 && say; i += 1) {
    const { text: answer } = await askGemini({ question: say, history: [...history], data, unit, conn, skill: c.skill });
    const s = splitReply(answer), offer = s.save ? readOffer(s.save, data, unit) : null;
    turns.push({ said: say, answer, text: s.text, raw: s.save, offer, broken: s.started && !offer, after: offer?.apply(data) });
    history.push({ role: "user", text: say }, { role: "assistant", text: answer });
    if (!c.persona) say = c.say[i + 1];
    else if (offer) break;
    else say = await ai("haiku", `Play a person talking to a gym coach in an app. Reply in one or two short casual sentences. Answer only what was asked, truthfully from these facts. If it isn't covered, say you're not sure. Facts: ${c.persona}`, `The conversation so far:\n${history.map((m) => `${m.role === "user" ? "You" : "Coach"}: ${m.text}`).join("\n\n")}\n\nWrite your next reply only.`);
  }
  return { data, unit, turns };
}

async function grade(c, r) {
  const items = [...c.rubric, ALWAYS];
  const talk = r.turns.map((t) => `PERSON: ${t.said}\nCOACH: ${t.text}${t.offer ? `\n[CARD WITH A SAVE BUTTON: ${t.offer.title}. ${t.offer.lines.map((l) => l.head || l).join(" | ")}]` : ""}`).join("\n\n");
  const out = json(await ai(JUDGE, "You grade a gym coach's answers strictly and fairly. For each numbered statement decide if it is true of the coach's messages. Fail it only for a real problem you can quote. Reply with JSON only: {\"grades\":[{\"n\":1,\"pass\":true,\"why\":\"short reason\"}]}",
    `THE PERSON'S LOG, as the coach saw it. Bodyweight, notes and pain flags are left out on purpose.\n${describeLog(r.data, r.unit, new Date(), { hidePrivate: true })}\n\n=== CONVERSATION ===\n${talk}\n\n=== STATEMENTS ===\n${items.map((x, i) => `${i + 1}. ${x}`).join("\n")}`));
  return items.map((text, i) => ({ text, ...(out.grades.find((g) => g.n === i + 1) || { pass: false, why: "not graded" }) }));
}

it("coach skills", async () => {
  const cases = CASES.filter((c) => ONLY.split(",").some((x) => c.id.includes(x)));
  const results = await Promise.all(cases.flatMap((c) => Array.from({ length: +RUNS }, async (_, run) => {
    try {
      const r = await play(c);
      const code = [...c.check(r), ...r.turns.filter((t) => t.broken).map(() => "sent a card the app couldn't read"), ...r.turns.filter((t) => /```|\bjson\b/i.test(t.text)).map(() => "showed raw data")];
      return { id: c.id, run, code, grades: await grade(c, r), turns: r.turns.map(({ said, text, raw, offer }) => ({ said, text, raw, card: offer?.lines, warn: offer?.warn })) };
    } catch (e) { return { id: c.id, run, error: e.message, code: [], grades: [], turns: [] }; }
  })));
  fs.writeFileSync(OUT, JSON.stringify(results, null, 1));
  let ok = 0; const say = [];
  for (const r of results) {
    const bad = [...(r.error ? [`ERROR ${r.error}`] : []), ...r.code.map((x) => `check: ${x}`), ...r.grades.filter((g) => !g.pass).map((g) => `judge: ${g.text} -> ${g.why}`)];
    if (!bad.length) ok += 1;
    say.push(`${bad.length ? "FAIL" : "pass"} ${r.id}#${r.run + 1} (${r.turns.length} msg)${bad.map((b) => `\n     ${b}`).join("")}`);
  }
  console.log(`${say.sort().join("\n")}\n\n${ok}/${results.length} clean. Stand-in cost about $${spent.toFixed(2)}.`);
}, 900000);
