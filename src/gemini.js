/* Answers inside the app on the person's own free Gemini key. The key is
   typed in by them, kept on this phone, and only ever sent to Google.
   Google may use and review free-plan questions, so this sends the
   private version of the log: no bodyweight, notes or pain flags. */
import { PLAYBOOK, describeLog } from "./askAi.js";
import { skillById, skillText, turnNotes } from "./skills.js";

const KEY = "swolleymammoths:gemini";   // kept apart from the log so it's never in an export
const API = "https://generativelanguage.googleapis.com/v1beta";
const MAX_TRIES = 4;
const MAX_HISTORY = 30;                  // enough for a whole interview
const QUIET = 30000;                    // give up on a model after this long with no reply
const QUIET_THINKING = 75000;           // longer when it was asked to think

export function loadGemini() {
  try {
    const g = JSON.parse(localStorage.getItem(KEY));
    return g?.key && g.models?.length ? g : null;
  } catch { return null; }
}
export function saveGemini(g) {
  try {
    if (g) localStorage.setItem(KEY, JSON.stringify(g)); else localStorage.removeItem(KEY);
  } catch (e) { console.warn("could not save the Gemini key", e); }
}

/* Google renames and retires models often, so the choice comes from the
   list this key can see. A model with no free allowance answers 429 and
   the next one is tried. */
const FAVORITES = ["gemini-4-hydrogen", "gemini-3.8-flash", "gemini-flash-latest"];
export function rankModels(list) {
  const ids = (list || []).filter((m) => m.supportedGenerationMethods?.includes("generateContent")).map((m) => m.name.replace(/^models\//, ""));
  const byVersion = (re) => ids.filter((id) => re.test(id)).sort((a, b) => parseFloat(b.match(re)[1]) - parseFloat(a.match(re)[1]));
  return [...new Set([
    ...FAVORITES.filter((id) => ids.includes(id)),
    ...byVersion(/^gemini-(\d+(?:\.\d+)?)-flash$/),
    ...byVersion(/^gemini-(\d+(?:\.\d+)?)-flash-lite$/),
  ])];
}

const fail = (message, retry = false) => Object.assign(new Error(message), { retry });

/* What went wrong, in words. `retry` means another model may still work. */
async function problem(res) {
  const json = await res.json().catch(() => null);
  const why = `${json?.error?.status || ""} ${json?.error?.message || ""} ${JSON.stringify(json?.error?.details || "")}`;
  if (/API_KEY_INVALID|API key not valid|API key expired/i.test(why) || res.status === 401) return fail("Google didn't accept that key. Copy it again from Google AI Studio.");
  if (/location is not supported/i.test(why)) return fail("Google doesn't offer free Gemini keys where you are.");
  if (res.status === 403) return fail("Google blocked that key. Make a new one in Google AI Studio.");
  if (res.status === 429) return fail("You've hit Gemini's free limit for now. Try again later, or copy your question into another AI.", true);
  if (res.status === 404 || res.status >= 500) return fail("Gemini is having trouble right now. Try again in a minute.", true);
  return Object.assign(fail("Gemini couldn't handle that question. Try asking it another way."), { badRequest: res.status === 400 });
}

/* One request. With `onData` it reads the reply piece by piece as it's
   written. The timer restarts with every piece, so a long answer is fine
   but a silent connection isn't. */
async function call(path, key, { body, signal, onData, quiet = QUIET } = {}) {
  const ctrl = new AbortController();
  let timer, slow = false;
  const alive = () => { clearTimeout(timer); timer = setTimeout(() => { slow = true; ctrl.abort(); }, quiet); };
  const stop = () => ctrl.abort();
  signal?.addEventListener("abort", stop);
  if (signal?.aborted) stop();
  alive();
  try {
    const res = await fetch(`${API}/${path}`, {
      method: body ? "POST" : "GET",
      headers: { "x-goog-api-key": key, ...(body ? { "content-type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: ctrl.signal,
    });
    if (!res.ok) throw await problem(res);
    if (!onData) return await res.json();
    const reader = res.body.getReader(), decoder = new TextDecoder();
    let buf = "";
    const take = (line) => { if (line.startsWith("data:")) onData(JSON.parse(line.slice(5))); };
    for (;;) {
      const { done, value } = await reader.read();
      alive();
      buf += done ? decoder.decode() : decoder.decode(value, { stream: true });
      const lines = buf.split(/\r?\n/);
      buf = done ? "" : lines.pop();
      lines.forEach(take);
      if (done) return null;
    }
  } catch (e) {
    if (signal?.aborted || "retry" in e) throw e;
    throw slow ? fail("Gemini went quiet. Try again.", true) : fail("Couldn't reach Gemini. Check your signal and try again.");
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
  }
}

/* checks the key by asking which models it can use */
export async function connectGemini(raw) {
  const key = raw.trim();
  if (!/^[\x21-\x7e]{20,}$/.test(key)) throw fail("That doesn't look like a whole key. Copy it again from Google AI Studio.");
  const models = rankModels((await call("models?pageSize=1000", key))?.models);
  if (!models.length) throw fail("That key works, but it can't use any Gemini model the coach needs.");
  return { key, models };
}

const WITHHELD = `The app left out their bodyweight, their notes and any pain flags, for privacy. Don't assume they are pain-free: when you suggest a lift, tell them to skip or ease anything that hurts. This is a chat inside the app, so write short paragraphs and "-" bullets, with **bold** for headings and no tables.`;

/* Left alone, Gemini can think for a long time before the first word. The
   playbook already does much of the reasoning, so ask for a little. Models
   before 3 take a budget instead of a level. A training plan gets more. */
const thinking = (model, more) => (/^gemini-[12](\.|-)/.test(model) ? { thinkingBudget: more ? 4096 : 512 } : { thinkingLevel: more ? "MEDIUM" : "LOW" });

export async function askGemini({ question, history = [], data, unit, conn, skill, signal, onText = () => {}, now = new Date() }) {
  const past = history.slice(-MAX_HISTORY);
  while (past.length && past[0].role !== "user") past.shift();
  const notes = turnNotes(skill, question, past);
  const body = {
    systemInstruction: { parts: [{ text: `${PLAYBOOK}\n\n${WITHHELD}${skill ? `\n\n${skillText(skill, data)}` : ""}\n\n=== THEIR TRAINING LOG (Swolley Mammoths) ===\n${describeLog(data, unit, now, { hidePrivate: true })}\n=== END OF LOG ===${notes ? `\n\nFOR THIS MESSAGE\n${notes}` : ""}` }] },
    contents: [...past, { role: "user", text: question }].map((m) => ({ role: m.role === "user" ? "user" : "model", parts: [{ text: m.text }] })),
    generationConfig: { maxOutputTokens: 8192 },
  };
  return runGemini({ body, conn, signal, onText, think: !!skillById(skill)?.think });
}

/* sends one prepared request, moving to the next model when one can't take it */
export async function runGemini({ body, conn, signal, onText = () => {}, think = false }) {
  const attempt = async (model, quick) => {
    let text = "", finish = "", blocked = false;
    const generationConfig = { ...body.generationConfig, ...(quick ? { thinkingConfig: thinking(model, think) } : {}) };
    try {
      await call(`models/${model}:streamGenerateContent?alt=sse`, conn.key, {
        body: { ...body, generationConfig }, signal, quiet: think ? QUIET_THINKING : QUIET,
        onData: (r) => {
          if (r.error) throw fail("Gemini is having trouble right now. Try again in a minute.", true);
          const c = r.candidates?.[0];
          if (r.promptFeedback?.blockReason) blocked = true;
          if (c?.finishReason) finish = c.finishReason;
          const more = (c?.content?.parts || []).filter((p) => p.text && !p.thought).map((p) => p.text).join("");
          if (more) { text += more; onText(text); }
        },
      });
    } catch (e) {
      if (text && !signal?.aborted) onText("");   // don't leave half an answer on screen
      throw e;
    }
    if (!text.trim()) throw fail(blocked || /SAFETY|PROHIBITED|BLOCKLIST|SPII/.test(finish)
      ? "Gemini wouldn't answer that one. Try asking it another way." : "The coach didn't finish its answer. Try asking again.");
    return finish === "MAX_TOKENS" ? `${text.trim()}\n\n(That answer got cut off. Ask me to keep going.)` : text.trim();
  };

  let last;
  let plain = conn.plain || [];             // models that refuse the thinking setting
  for (const model of conn.models.slice(0, MAX_TRIES)) {
    try {
      let text;
      try {
        text = await attempt(model, !plain.includes(model));
      } catch (e) {
        if (!e.badRequest || plain.includes(model)) throw e;
        text = await attempt(model, false);
        plain = [...plain, model];
      }
      /* start with this model next time */
      return { text, conn: { ...conn, plain, models: [model, ...conn.models.filter((m) => m !== model)] } };
    } catch (e) {
      if (signal?.aborted || !e.retry) throw e;
      /* a used-up allowance explains more than a later "try again" */
      if (!last || !/free limit/.test(last.message)) last = e;
    }
  }
  throw last;
}
