/* Swolley coach relay — a Cloudflare Worker.

   Its whole job is to keep the Anthropic key off the phone and out of
   this public repo. The app sends a question here with a passcode; this
   adds the key and passes it on. It stores nothing and logs nothing.

   Two secrets, set in Cloudflare and never written in this repo:
     ANTHROPIC_API_KEY   your key
     COACH_PASSCODE      a long random passcode you make up
*/
const MODEL = "claude-sonnet-5-6";
const MAX_TOKENS = 3000;
const MAX_BODY = 400_000;

const same = async (a, b) => {
  const h = async (s) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([h(a), h(b)]);
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
};

export default {
  async fetch(req, env) {
    const origins = (env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
    const origin = req.headers.get("origin");
    const cors = {
      "access-control-allow-origin": origins.includes(origin) ? origin : origins[0] || "null",
      "access-control-allow-headers": "content-type, x-coach-passcode",
      "access-control-allow-methods": "POST, OPTIONS",
      "access-control-max-age": "86400",
      vary: "Origin",
    };
    const say = (status, body) => new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });

    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (req.method !== "POST") return say(405, { error: "POST only" });
    if (!origins.includes(origin)) return say(403, { error: "origin not allowed" });
    if (!env.ANTHROPIC_API_KEY || !env.COACH_PASSCODE) return say(500, { error: "secrets not set" });
    if (!(await same(req.headers.get("x-coach-passcode") || "", env.COACH_PASSCODE))) return say(401, { error: "wrong passcode" });
    if (env.LIMIT && !(await env.LIMIT.limit({ key: "coach" })).success) return say(429, { error: "slow down" });

    const raw = await req.text();
    if (raw.length > MAX_BODY) return say(413, { error: "too long" });
    let body;
    try { body = JSON.parse(raw); } catch { return say(400, { error: "bad json" }); }
    if (!body || !Array.isArray(body.messages)) return say(400, { error: "bad request" });

    /* only these fields pass through, so the app can't pick a pricier
       model or a longer answer than set above */
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: MODEL, max_tokens: MAX_TOKENS, system: body.system, messages: body.messages, tools: body.tools, ...(body.tool_choice ? { tool_choice: body.tool_choice } : {}) }),
    });
    if (!res.ok) {
      const e = await res.json().catch(() => null);
      const msg = e?.error?.message || "";
      console.error("anthropic", res.status, e?.error?.type);
      return say(res.status === 429 ? 429 : /credit balance/i.test(msg) ? 402 : 502, { error: e?.error?.type || "upstream" });
    }
    const { content, stop_reason, usage } = await res.json();
    return say(200, { content, stop_reason, usage });
  },
};
