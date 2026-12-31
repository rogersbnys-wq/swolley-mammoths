/* What the in-app coach can be asked to do, beyond answering a question.
   A skill is extra instructions sent along with the playbook while it's in
   use. A skill can't change anything itself: it ends its message with a
   block of data, the app checks that block and shows it, and it's only
   saved when the person taps Save. */
import { matchesSearch } from "./library.js";
import { GOAL_TEMPLATES, estimate1RM, currentBodyweight, isRepMode, round1, todayKey, uid } from "./logic.js";

const SAVE_RULES = `To offer something to save, end your message with one block like the example, starting with \`\`\`save and ending with \`\`\`. It must be valid JSON with nothing after it. The app turns it into a card with a Save button, so don't mention the block or JSON, and don't repeat its contents in your text. Nothing is saved until they tap Save, so never say you saved it.`;

const GOAL_BLOCK = `\`\`\`save
{"type":"goals","daysPerWeek":4,"equipment":"Full gym, no sled","avoid":"Overhead pressing","goals":[{"template":"hyrox","label":"First Hyrox","date":"2027-05-15"},{"template":"stronger","label":"Bench 225","lift":"Bench Press","target":225,"date":"2027-06-01"}]}
\`\`\`
- template is one of: ${GOAL_TEMPLATES.map((t) => `${t.id} (${t.label})`).join(", ")}.
- lift and target are only for "stronger". target is a one-rep max in their unit. Leave out anything they didn't tell you. Never invent a date or number.
- To change a goal they already have, use the same template (and lift). The app updates it.`;

export const SKILLS = [
  {
    id: "goal-interview", name: "Set my goals", blurb: "A short interview, then you save them",
    start: "Interview me to set my goals.",
    prompt: `SKILL: GOAL INTERVIEW
Find out what they're training for by asking one short question per message, then wait. Ask 6 at most. Skip anything their log or earlier answers already tell you, and say what you saw instead ("You've trained about twice a week lately. Is that what you want?").
Cover, in the order that makes sense: what they want most and why it matters to them; a race or target date; a number to hit, if it's a strength goal; days a week they can really train, on a normal week and a bad one, and how long they have each time; what equipment they have; any exercises they want to avoid.
Give two to four example answers with a question when it helps. If an answer is vague, ask one follow-up. If a goal looks unrealistic from their log, say so kindly and offer a nearer step. Two or three goals is plenty.
Don't ask for bodyweight, injuries or medical details, and don't ask why they avoid an exercise. For fat loss, save the goal without a number and tell them they can set one on this tab.
When you know enough, sum it up in two or three lines and offer to save it.
${SAVE_RULES}
${GOAL_BLOCK}`,
  },
  {
    id: "goal-review", name: "Review my goals", blurb: "Are you on track, and what to change",
    start: "Review my goals. Am I on track?",
    prompt: `SKILL: GOAL REVIEW
Go through each goal they have. For each one give: on track, off track or too early to tell; the evidence from their log; the biggest thing in the way; and one change to make this week. Put the goal that needs the most attention first.
If goals compete, such as heavy strength and lots of running, say which should lead for now. If they have no goals, say so in a line and suggest "Set my goals".
Only offer to save a change to a goal after they agree to it.
${SAVE_RULES}
${GOAL_BLOCK}`,
  },
  {
    id: "plan", name: "Build my plan", blurb: "From your goals and log, saved to Plans", think: true, exercises: true,
    start: "Build me a workout plan from my goals and my log.",
    prompt: `SKILL: WORKOUT PLAN
Build a plan from their goals, the days they really train, their equipment and what they've been lifting. Aim for about an hour a session unless they say otherwise. If you can't tell how many days or what the goal is, ask that one question first. Otherwise write the plan now and state your assumptions.
In your text, give only: what the plan is for, why it's built this way (two or three short points tied to their log), how to move up in weight, and which day to drop in a bad week. The app shows the plan itself on the card.
When they ask for a change, send the whole updated plan with the same name.
${SAVE_RULES}
\`\`\`save
{"type":"plan","name":"Hyrox base","days":[{"name":"Day 1: Legs","items":[{"exercise":"Back Squat","sets":4,"reps":5,"rest":180,"note":"Start at 205, leave 2 reps"},{"exercise":"Run","sets":3,"reps":1,"rest":120,"note":"1 km each, easy pace"}]}]}
\`\`\`
- Up to 7 days, 4 to 8 exercises a day. rest is in seconds.
- Use exercise names exactly as written in the list below.
- For runs, ergs, sleds, carries and holds, reps is 1 and the note gives the distance or time and the effort.
- Keep notes under 80 characters. Base any weight in a note on a set in their log, or leave the weight out.`,
  },
];
export const skillById = (id) => SKILLS.find((s) => s.id === id) || null;

/* what gets added to the instructions while a skill is in use */
export function skillText(id, data) {
  const s = skillById(id);
  if (!s) return "";
  const names = s.exercises ? `\n\nEXERCISE LIST\n${data.exercises.map((e) => e.name).join("; ")}` : "";
  return `${s.prompt}\n\nIf they ask about something else, just answer it.${names}`;
}

/* splits a reply into what to show and what it offers to save */
export function splitReply(raw) {
  const at = raw.search(/```\s*(?:save|json)\b/i);
  if (at < 0) {
    /* a fence that has only started to arrive */
    const text = raw.replace(/\n?`{1,3}\s*(?:s|sa|sav|j|js|jso)?$/i, "");
    return { text: text.trim(), save: null, started: text !== raw && /`{3}/.test(raw.slice(text.length)) };
  }
  const body = raw.slice(at).replace(/^```\s*\w+\s*/, "").split("```")[0];
  let save = null;
  try { const j = JSON.parse(body); if (j && typeof j === "object" && ["goals", "plan"].includes(j.type)) save = j; } catch { /* still arriving, or broken */ }
  return { text: raw.slice(0, at).trim(), save, started: true };
}

const words = (v, max) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const whole = (v, lo, hi, or) => (Number.isFinite(+v) && v !== null && v !== "" ? Math.min(hi, Math.max(lo, Math.round(+v))) : or);
const list = (v) => (Array.isArray(v) ? v : []);
const futureDate = (v, now) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v || "")) return null;
  const [y, m, d] = v.split("-").map(Number);
  return todayKey(new Date(y, m - 1, d)) === v && v > todayKey(now) ? v : null;
};

/* the name as written, else the closest match, preferring what they've logged */
export function findExercise(name, data) {
  const q = words(name, 80).toLowerCase();
  if (!q) return null;
  const exact = data.exercises.find((e) => e.name.toLowerCase() === q);
  if (exact) return exact;
  const used = new Set(data.workouts.flatMap((w) => w.sets.map((s) => s.exerciseId)));
  return data.exercises.filter((e) => matchesSearch(e, q))
    .sort((a, b) => used.has(b.id) - used.has(a.id) || a.name.length - b.name.length)[0] || null;
}

/* Turns an offer into { title, lines, warn, apply } or null when there is
   nothing usable in it. `apply` takes the log and returns the new one. */
export function readOffer(save, data, unit, now = new Date()) {
  if (save?.type === "goals") return readGoals(save, data, unit, now);
  if (save?.type === "plan") return readPlan(save, data);
  return null;
}

function readGoals(save, data, unit, now) {
  const lines = [], warn = [], made = [];
  for (const g of list(save.goals).slice(0, 5)) {
    const t = GOAL_TEMPLATES.find((x) => x.id === g?.template);
    if (!t) continue;
    const lift = t.targetKind === "lift" ? findExercise(g.lift, data) : null;
    const ex = lift && isRepMode(lift.mode) ? lift : null;
    const date = futureDate(g.date, now);
    const old = (data.goals || []).find((x) => x.templateId === t.id && (t.targetKind !== "lift" || (x.liftExerciseId || null) === (ex?.id || null)));
    if (made.some((m) => old ? m.id === old.id : m.templateId === t.id && m.liftExerciseId === (ex?.id || null))) continue;
    const goal = {
      ...(old || { id: uid(), templateId: t.id, capabilities: [...t.capabilities], target: null, createdAt: todayKey(now), liftExerciseId: ex?.id || null }),
      label: words(g.label, 60) || old?.label || t.label,
    };
    let detail = "";
    const value = Number(g.target);
    if (ex && value > 0 && value < 3000) {
      const now1 = estimate1RM(data.workouts, ex, unit, currentBodyweight(data, unit))?.est;
      if (now1 && date) {
        const same = old?.target?.value === value && old.target.deadline === date;
        goal.target = same ? old.target : { kind: "lift", exerciseId: ex.id, value, deadline: date, baseline: { value: round1(now1), date: todayKey(now) } };
        detail = `${ex.name} ${value}${unit} max`;
      } else {
        warn.push(now1 ? `${goal.label} needs a date before the app can track the ${value}${unit} target.` : `Log ${ex.name} once, then you can set the ${value}${unit} target on this tab.`);
      }
    }
    if (date && !detail) goal.eventDate = date;
    made.push(goal);
    lines.push(`${goal.label}${detail ? `: ${detail}` : ""}${date ? `, by ${date}` : ""}${old ? " (updates the one you have)" : ""}`);
  }
  const profile = {};
  const days = whole(save.daysPerWeek, 1, 7, null);
  if (days) { profile.daysPerWeek = days; lines.push(`Train ${days} day${days === 1 ? "" : "s"} a week`); }
  const equipment = words(save.equipment, 160), avoid = words(save.avoid, 160);
  if (equipment) { profile.equipment = equipment; lines.push(`Equipment: ${equipment}`); }
  if (avoid) { profile.avoid = avoid; lines.push(`Avoid: ${avoid}`); }
  if (!lines.length) return null;
  return {
    title: made.length ? "Your goals" : "About your training", button: "Save", saved: "Saved. Your goals are lower on this tab.", lines, warn,
    apply: (d) => ({
      ...d, profile: { ...d.profile, ...profile },
      goals: [...(d.goals || []).map((g) => made.find((m) => m.id === g.id) || g), ...made.filter((m) => !(d.goals || []).some((g) => g.id === m.id))],
    }),
  };
}

function readPlan(save, data) {
  const missing = [], lines = [];
  const days = list(save.days).slice(0, 7).map((day, i) => {
    const items = list(day?.items).slice(0, 15).map((it) => {
      const ex = findExercise(it?.exercise, data);
      if (!ex) { if (words(it?.exercise, 60)) missing.push(words(it.exercise, 60)); return null; }
      const note = words(it.note, 120);
      /* byCoach marks a note as the coach's own words, not something private */
      return { exerciseId: ex.id, sets: whole(it.sets, 1, 20, 3), reps: whole(it.reps, 1, 200, isRepMode(ex.mode) ? 8 : 1), rest: whole(it.rest, 0, 900, 90), note, ...(note ? { byCoach: note } : {}) };
    }).filter(Boolean);
    return { id: uid(), name: words(day?.name, 60) || `Day ${i + 1}`, items };
  }).filter((d) => d.items.length);
  if (!days.length) return null;
  const nameOf = (id) => data.exercises.find((e) => e.id === id);
  days.forEach((d) => {
    lines.push({ head: d.name });
    d.items.forEach((it) => {
      const ex = nameOf(it.exerciseId);
      lines.push(`${ex.name}: ${isRepMode(ex.mode) ? `${it.sets} × ${it.reps}` : `${it.sets} ${it.sets === 1 ? "round" : "rounds"}`}${it.note ? `, ${it.note}` : ""}`);
    });
  });
  const name = words(save.name, 60) || "Coach plan";
  const mine = (p) => p.byCoach && p.name === name;       // only ever replaces a plan the coach made
  const replaces = data.plans.some(mine);
  return {
    title: name, button: replaces ? "Update this plan" : "Save to Plans", saved: "Saved. It's in your Plans tab.", lines,
    warn: missing.length ? [`Left out, because the app has no match: ${[...new Set(missing)].join(", ")}.`] : [],
    apply: (d) => {
      const old = d.plans.find(mine);
      const taken = new Set(d.plans.filter((p) => p !== old).map((p) => p.name));
      let free = name;
      for (let n = 2; taken.has(free); n += 1) free = `${name} (${n})`;
      const plan = { id: old?.id || uid(), name: free, byCoach: true, ...(days.length === 1 ? { items: days[0].items } : { days }) };
      return { ...d, plans: old ? d.plans.map((p) => (p === old ? plan : p)) : [...d.plans, plan] };
    },
  };
}
