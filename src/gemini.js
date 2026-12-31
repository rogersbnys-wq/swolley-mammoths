/* Answers inside the app on the person's own free Gemini key. The key is
   typed in by them, kept on this phone, and only ever sent to Google.
   Google may use and review free-plan questions, so this sends the
   private version of the log: no bodyweight, notes or pain flags. */
import { PLAYBOOK, describeLog } from "./askAi.js";
import { MAX_HISTORY } from "./coach.js";

const KEY = "swolleymammoths:gemini";   // kept apart from the log so it's never in an export
const API = "https://generativelanguage.googleapis.com/v1beta";
const MAX_TRIES = 4;
const TIMEOUT = 60000;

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

async function call(path, key, { body, signal } = {}) {
  const timeout = AbortSignal.timeout(TIMEOUT);
  let res;
  try {
    res = await fetch(`${API}/${path}`, {
      method: body ? "POST" : "GET",
      headers: { "x-goog-api-key": key, ...(body ? { "content-type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: signal && AbortSignal.any ? AbortSignal.any([signal, timeout]) : signal || timeout,
    });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw fail(e?.name === "TimeoutError" ? "The coach took too long. Try again." : "Couldn't reach Gemini. Check your signal and try again.");
  }
  const json = await res.json().catch(() => null);
  if (res.ok) return json;
  const why = `${json?.error?.status || ""} ${json?.error?.message || ""} ${JSON.stringify(json?.error?.details || "")}`;
  if (/API_KEY_INVALID|API key not valid|API key expired/i.test(why) || res.status === 401) throw fail("Google didn't accept that key. Copy it again from Google AI Studio.");
  if (/location is not supported/i.test(why)) throw fail("Google doesn't offer free Gemini keys where you are.");
  if (res.status === 403) throw fail("Google blocked that key. Make a new one in Google AI Studio.");
  if (res.status === 429) throw fail("You've hit Gemini's free limit for now. Try again later, or copy your question into another AI.", true);
  if (res.status === 404 || res.status >= 500) throw fail("Gemini is having trouble right now. Try again in a minute.", true);
  throw fail("Gemini couldn't handle that question. Try asking it another way.");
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

export async function askGemini({ question, history = [], data, unit, conn, signal, now = new Date() }) {
  const past = history.slice(-MAX_HISTORY);
  while (past.length && past[0].role !== "user") past.shift();
  const body = {
    systemInstruction: { parts: [{ text: `${PLAYBOOK}\n\n${WITHHELD}\n\n=== THEIR TRAINING LOG (Swolley Mammoths) ===\n${describeLog(data, unit, now, { hidePrivate: true })}\n=== END OF LOG ===` }] },
    contents: [...past, { role: "user", text: question }].map((m) => ({ role: m.role === "user" ? "user" : "model", parts: [{ text: m.text }] })),
    generationConfig: { maxOutputTokens: 8192 },
  };
  let last;
  for (const model of conn.models.slice(0, MAX_TRIES)) {
    let r;
    try {
      r = await call(`models/${model}:generateContent`, conn.key, { body, signal });
    } catch (e) {
      if (signal?.aborted || !e.retry) throw e;
      /* a used-up allowance explains more than a later "try again" */
      if (!last || !/free limit/.test(last.message)) last = e;
      continue;
    }
    const c = r?.candidates?.[0];
    const text = (c?.content?.parts || []).filter((p) => p.text && !p.thought).map((p) => p.text).join("").trim();
    if (!text) throw fail(r?.promptFeedback?.blockReason || /SAFETY|PROHIBITED|BLOCKLIST|SPII/.test(c?.finishReason || "")
      ? "Gemini wouldn't answer that one. Try asking it another way." : "The coach didn't finish its answer. Try asking again.");
    /* start with this model next time */
    const models = [model, ...conn.models.filter((m) => m !== model)];
    return { text: c.finishReason === "MAX_TOKENS" ? `${text}\n\n(That answer got cut off. Ask me to keep going.)` : text, conn: { ...conn, models } };
  }
  throw last;
}
