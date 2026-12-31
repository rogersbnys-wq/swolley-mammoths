/* Packs a question, the coach's playbook and the person's own log into one
   message they can paste into Claude, ChatGPT or any other AI. Nothing is
   sent anywhere from here. The playbook is the same file that can be
   installed as a Claude skill, so the two can't drift apart. */
import playbookFile from "../skills/swolley-coach/SKILL.md?raw";
import { runTool } from "./coach.js";
import { GOAL_TEMPLATES, todayKey, daysAgo, setLabel, currentBodyweight } from "./logic.js";

export const PLAYBOOK = playbookFile.replace(/^---[\s\S]*?\n---\s*/, "").trim();

const WEEKS = 8;
const MAX_LOG = 30000; // characters, so it still pastes comfortably

/* hidePrivate leaves out bodyweight, notes and pain flags, along with any
   number bodyweight could be worked out from: weight-goal targets, and
   estimated maxes for lifts done with bodyweight. */
export function describeLog(data, unit, now = new Date(), { hidePrivate = false } = {}) {
  const get = (name, input) => {
    const out = runTool(name, input || {}, data, unit, now);
    return out.is_error ? null : JSON.parse(out.content);
  };
  const from = todayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - WEEKS * 7));
  const nameOf = (id) => data.exercises.find((e) => e.id === id)?.name || "Unknown exercise";
  const section = (title, lines) => (lines.length ? `## ${title}\n${lines.join("\n")}` : "");
  const quote = (s) => `"${s.replace(/\s+/g, " ").trim()}"`;

  const usesBodyweight = (id) => data.exercises.find((e) => e.id === id)?.mode === "bodyweight";
  const goalIsPrivate = (g) => g.templateId === "leanout" || g.target?.kind === "bodyweight" || usesBodyweight(g.target?.exerciseId);

  const goals = (get("get_goals")?.goals || []).map((g, i) => (hidePrivate && goalIsPrivate(data.goals[i])
    ? `- ${GOAL_TEMPLATES.find((t) => t.id === data.goals[i].templateId)?.label || "A personal goal"} (numbers kept private)`
    : `- ${g.goal}: ${g.verdict}${g.pace ? ` Now ${g.pace.current}, target ${g.pace.target}, ${g.pace.weeks_left} weeks left.` : ""}${g.needs.length ? ` Needs: ${g.needs.join(", ")}.` : ""}`)
    + (data.goals[i].eventDate || data.goals[i].target?.deadline ? ` Date: ${data.goals[i].eventDate || data.goals[i].target.deadline}.` : ""));

  const bw = currentBodyweight(data, unit);
  const about = [
    ...(bw && !hidePrivate ? [`- Bodyweight: ${bw}${unit}`] : []),
    ...(data.profile?.daysPerWeek ? [`- Wants to train ${data.profile.daysPerWeek} days a week`] : []),
    ...(data.profile?.equipment ? [`- Equipment: ${data.profile.equipment}`] : []),
    ...(data.profile?.avoid ? [`- Exercises to avoid: ${data.profile.avoid}`] : []),
  ];

  const item = (it) => `${it.exercise} ${it.sets} × ${it.reps}${it.cue && (!hidePrivate || it.from_coach) ? ` (${it.cue})` : ""}`;
  const plans = (get("get_plans")?.plans || []).flatMap((p) => (p.days
    ? [`- ${p.name}`, ...p.days.map((d) => `  - ${d.name}: ${d.exercises.map(item).join("; ") || "empty"}`)]
    : [`- ${p.name}: ${p.exercises.map(item).join("; ") || "empty"}`]));

  const all = data.workouts.filter((w) => w.sets.length && w.date <= todayKey(now)).sort((a, b) => (a.date < b.date ? 1 : -1));
  const recent = all.filter((w) => w.date >= from);

  /* counted here, because the coach is unreliable at counting weeks */
  const span = (id, total) => {
    const dates = all.filter((w) => w.sets.some((s) => s.exerciseId === id && !s.warmup)).map((w) => w.date);
    const days = dates.length > 1 ? Math.round((new Date(`${dates[0]}T12:00`) - new Date(`${dates.at(-1)}T12:00`)) / 86400000) : 0;
    return `${total} session${total === 1 ? "" : "s"}${days ? ` over ${days} days` : ""}, last ${daysAgo(dates[0] || todayKey(now), now)}`;
  };
  const lifts = [...new Set(recent.flatMap((w) => w.sets.map((s) => s.exerciseId)))].map((id) => {
    const l = get("get_lift", { exercise: nameOf(id) });
    if (!l?.sessions?.length) return null;
    const m = hidePrivate && usesBodyweight(id) ? null : l.estimated_1rm;
    const best = l.sessions.slice(0, 6).map((s) => `${s.date} ${s.best_set}`).join("; ");
    return `- ${l.exercise} (${span(id, l.total_sessions)})${m ? `, estimated 1RM ${m.estimate}${unit} (${m.low} to ${m.high})` : ""}. Best set each time: ${best}`;
  }).filter(Boolean);

  const noticed = (get("get_balance")?.notices || [])
    .filter((n) => !(hidePrivate && n.type === "pain"))
    .map((n) => (hidePrivate && usesBodyweight(n.exerciseId)
      ? `- ${n.type === "progress" ? "New best on" : "No recent progress on"} ${nameOf(n.exerciseId)}.`
      : `- ${n.text}`));

  const setText = (s) => {
    const ex = data.exercises.find((e) => e.id === s.exerciseId);
    const tags = [s.warmup && "warmup", s.rir != null && `${s.rir === 4 ? "4+" : s.rir} left`, !hidePrivate && s.pain && "PAIN", !hidePrivate && s.note && quote(s.note)].filter(Boolean);
    return `${setLabel(s, ex, unit)}${tags.length ? ` [${tags.join(", ")}]` : ""}`;
  };
  const workouts = recent.map((w) => {
    const by = new Map();
    w.sets.forEach((s) => by.set(s.exerciseId, [...(by.get(s.exerciseId) || []), setText(s)]));
    return `### ${w.date} (${daysAgo(w.date, now)}), ${w.planName || "Freestyle"}\n${[...by].map(([id, sets]) => `- ${nameOf(id)}: ${sets.join("; ")}`).join("\n")}`;
  });

  const build = (n) => {
    const older = all.length - n;
    return [
      `Today is ${todayKey(now)}. Weights are in ${unit}.`,
      section("About me", about), section("Goals", goals.length ? goals : ["- None set in the app"]),
      section("Plans", plans), section("Lifts", lifts), section("What the app noticed", noticed),
      n ? `## Workouts, newest first\n${workouts.slice(0, n).join("\n")}` : "## Workouts\nNone in the last 8 weeks.",
      older > 0 ? `(${older} older workout${older === 1 ? " is" : "s are"} not included.)` : "",
    ].filter(Boolean).join("\n\n");
  };
  let n = workouts.length;
  while (n > 1 && build(n).length > MAX_LOG) n -= 1;
  return build(n);
}

export function buildMessage(question, data, unit, now = new Date()) {
  return [
    `My question: ${question.trim()}`,
    "Be my coach. Follow the playbook below, use my training log under it, and answer my question.",
    `=== COACH PLAYBOOK ===\n${PLAYBOOK}`,
    `=== MY TRAINING LOG (Swolley Mammoths) ===\n${describeLog(data, unit, now)}`,
    `=== END OF LOG ===\nNow answer my question: ${question.trim()}`,
  ].join("\n\n");
}
