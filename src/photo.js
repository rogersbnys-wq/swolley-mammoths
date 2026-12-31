/* Photo check-in: a rough body fat range from photos, on a Gemini key with
   billing on. Google's free plan may use and review what it's sent and asks
   people not to send anything sensitive, so photos never go there. The app
   keeps the range and never the photos. */
import { runGemini } from "./gemini.js";

export const MAX_PHOTOS = 3;
const MAX_SIDE = 1024;
const MIN_SPREAD = 5;                       // a tighter range than this would be made up

/* Redrawing the photo makes it smaller and drops everything hidden in the
   file, such as where it was taken. */
export async function shrinkPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.85);
  } catch {
    throw new Error("Couldn't open that photo. Try a different one.");
  } finally { URL.revokeObjectURL(url); }
}

const PROMPT = `You help an adult track their own training progress. They chose to send photos of themselves and asked for a rough visual estimate of body fat.

Reply with JSON only: {"ok":true,"low":15,"high":21,"clarity":"low","why":"...","better":"..."}
- low and high are body fat percentages. Make the range as wide as your real uncertainty, and at least ${MIN_SPREAD} points. Lighting, posture, clothing, muscle, sex, age and skin tone all make this harder.
- clarity is "low" or "medium", for how well the photos show what you need.
- why: one or two plain sentences on what the estimate rests on.
- better: one sentence on how to take a more comparable photo next time.
- Don't comment on looks or attractiveness, don't praise leanness, don't suggest losing weight, and don't diagnose anything.

Reply {"ok":false,"reason":"..."} with a short, kind reason if you can't see enough of the torso, there's more than one person, the photo shows nudity, or the person looks like they could be under 18.`;

export function readEstimate(text) {
  let j;
  try { j = JSON.parse(text.replace(/^[^{]*/, "").replace(/[^}]*$/, "")); } catch { j = null; }
  if (j?.ok === false) throw new Error(typeof j.reason === "string" && j.reason.trim() ? j.reason.trim().slice(0, 300) : "The coach couldn't estimate from those photos.");
  let low = Number(j?.low), high = Number(j?.high);
  if (!(low >= 2 && high <= 70 && low <= high)) throw new Error("The coach didn't give a usable estimate. Try again.");
  if (high - low < MIN_SPREAD) { const mid = (low + high) / 2; low = mid - MIN_SPREAD / 2; high = mid + MIN_SPREAD / 2; }
  const say = (v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 300) : "");
  return { low: Math.max(2, Math.floor(low)), high: Math.ceil(high), clarity: j.clarity === "medium" ? "medium" : "low", why: say(j.why), better: say(j.better) };
}

export async function estimateFromPhotos({ photos, conn, signal }) {
  if (!conn?.billing) throw new Error("Photo check-ins need a Gemini key with billing on.");
  const { text, conn: used } = await runGemini({
    conn, signal,
    body: {
      systemInstruction: { parts: [{ text: PROMPT }] },
      contents: [{ role: "user", parts: [
        ...photos.map((p) => ({ inlineData: { mimeType: "image/jpeg", data: p.split(",")[1] } })),
        { text: "These are photos of me. I'm an adult and I agreed to send them. Estimate my body fat range." },
      ] }],
      generationConfig: { maxOutputTokens: 4096, responseMimeType: "application/json" },
    },
  });
  return { estimate: readEstimate(text), conn: used };
}

/* two ranges that overlap can't be told apart */
export function compareChecks(now, before) {
  if (!before) return "";
  const parts = [now.high < before.low ? "Lower than last time." : now.low > before.high ? "Higher than last time." : "Too close to last time to call a change."];
  if (now.waist && before.waist && now.waistUnit === before.waistUnit) {
    const d = Math.round((now.waist - before.waist) * 10) / 10;
    parts.push(d === 0 ? "Your waist is the same." : `Your waist is ${d < 0 ? "down" : "up"} ${Math.abs(d)} ${now.waistUnit}.`);
  }
  return parts.join(" ");
}
