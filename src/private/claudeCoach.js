/* The coach's brain in the private copy: Claude, on the account of whoever
   has the page open. Claude runs the loop here. It gets the same rules and
   the same read-only lookups as the relay version, and nothing else. */
import { RULES, TOOLS, TOOL_LABEL, MAX_HISTORY, runTool, checkNumbers } from "../coach.js";
import { todayKey } from "../logic.js";

const WHY = {
  not_granted: "The coach needs your okay to use Claude. Reload the page and choose Allow.",
  sampling_disabled: "Claude isn't available on this account right now.",
  rate_limited: "Claude is at its limit for now. Wait a bit and try again.",
  session_expired: "You've been signed out of Claude. Sign in and try again.",
  prompt_too_large: "This conversation got too long. Clear it and ask again.",
  refused: "The coach can't answer that one. Try asking it another way.",
  tools_unavailable: "The coach can't read your log in this view. Update the Claude app or open this page in a browser.",
};

export function makeClaudeAsk(getSample) {
  return async ({ question, history = [], data, unit, signal, onTool = () => {}, now = new Date() }) => {
    const sample = await getSample();
    if (!sample) throw new Error("The coach only works when this page is open inside Claude.");
    const past = history.slice(-MAX_HISTORY);
    while (past.length && past[0].role !== "user") past.shift();
    const today = `Today is ${todayKey(now)}. They use ${unit}.`;
    const evidence = [today, question, ...past.map((m) => m.text)];
    let sofar = "", narration = "";
    try {
      const r = await sample(
        [{ role: "user", content: `${RULES}\n\n${today}` }, ...past.map(({ role, text }) => ({ role, content: text })), { role: "user", content: question }],
        {
          signal,
          onText: ({ text }) => { sofar = text; },
          tools: TOOLS.map((t) => ({
            name: t.name, description: t.description, inputSchema: t.input_schema,
            execute(input) {
              narration = sofar;
              onTool(TOOL_LABEL[t.name]);
              const out = runTool(t.name, input, data, unit, now);
              if (out.is_error) throw new Error(out.content);
              evidence.push(out.content);
              return out.content;
            },
          })),
        },
      );
      /* drop anything it said while still looking things up */
      const tail = narration && r.text.startsWith(narration) ? r.text.slice(narration.length).trim() : r.text;
      const text = checkNumbers(tail || r.text, evidence);
      return { text: r.truncated ? `${text}\n\n(That answer got cut off. Ask me to keep going.)` : text };
    } catch (e) {
      if (signal?.aborted) throw e;
      console.error("coach failed", e?.code, e?.message);
      throw new Error(WHY[e?.code] || "The coach is having trouble right now. Try again in a minute.");
    }
  };
}
