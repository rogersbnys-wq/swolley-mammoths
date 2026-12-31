import React, { useEffect, useRef, useState } from "react";
import { askCoach, makeSend, loadConnection, saveConnection, cleanUrl } from "./coach.js";
import { buildMessage } from "./askAi.js";
import { askGemini, connectGemini, loadGemini, saveGemini } from "./gemini.js";
import { daysAgo, todayKey } from "./logic.js";
import { SKILLS, URGENT, readOffer, splitReply } from "./skills.js";
import PhotoCheck from "./PhotoCheck.jsx";

const STARTERS = ["What should I focus on this week?", "Am I on track for my goal?", "Which lift has stalled?"];

/* light formatting only: paragraphs, dash bullets, **bold** */
function Answer({ text }) {
  const bold = (s) => s.split(/\*\*(.+?)\*\*/g).map((p, i) => (i % 2 ? <strong key={i}>{p}</strong> : p));
  return text.split("\n").filter((l) => l.trim()).map((l, i) => {
    const m = l.match(/^\s*[-*]\s+(.*)/);
    const h = l.match(/^\s*#{1,4}\s+(.*)/);
    if (h) return <p key={i}><strong>{h[1].replace(/\*\*/g, "")}</strong></p>;
    return m ? <div key={i} className="chat__li">{bold(m[1])}</div> : <p key={i}>{bold(l)}</p>;
  });
}

function ConnectSheet({ conn, onSave, onClose }) {
  const [url, setUrl] = useState(conn?.url || "");
  const [passcode, setPasscode] = useState(conn?.passcode || "");
  const [bad, setBad] = useState("");
  const save = () => {
    const u = cleanUrl(url);
    if (!u) return setBad("That address doesn't look right. It should start with https://");
    if (!passcode.trim()) return setBad("Add your passcode.");
    onSave({ url: u, passcode: passcode.trim() });
  };
  return (
    <div className="sheet" onClick={onClose}>
      <div className="sheet__in" role="dialog" aria-label="Connect your coach" onClick={(e) => e.stopPropagation()}>
        <div className="sheet__hd">Connect your coach</div>
        <div className="chat__form">
          <label>Coach address
            <input className="sheet__input" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://swolley-coach.you.workers.dev" inputMode="url" autoCapitalize="none" autoCorrect="off" />
          </label>
          <label>Passcode
            <input className="sheet__input" type="password" value={passcode} onChange={(e) => setPasscode(e.target.value)} autoComplete="off" />
          </label>
          {bad && <div className="chat__err" role="alert">{bad}</div>}
          <div className="chat__fine">Both stay on this phone. Never put your Anthropic key here.</div>
          <button className="sheet__addb" onClick={save}>Save</button>
          {conn && <button className="sheet__del" onClick={() => onSave(null)}>Disconnect</button>}
        </div>
      </div>
    </div>
  );
}

function GeminiSheet({ conn, onSave, onClose }) {
  const [key, setKey] = useState("");
  const [state, setState] = useState("");         // "" | "checking" | an error to show
  const checking = state === "checking";
  const save = async (e) => {
    e.preventDefault();
    if (checking) return;
    setState("checking");
    try { onSave(await connectGemini(key)); } catch (err) { setState(err.message); }
  };
  return (
    <div className="sheet" onClick={onClose}>
      <div className="sheet__in" role="dialog" aria-label="Answers in the app" onClick={(e) => e.stopPropagation()}>
        <div className="sheet__hd">Answers in the app</div>
        <form className="chat__form" onSubmit={save}>
          {conn && <p className="gem__p">Your Gemini key is saved on this phone. Paste a new one to replace it.</p>}
          <ol className="gem__steps">
            <li><a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer">Open Google AI Studio</a> and sign in with Google.</li>
            <li>Tap <strong>Create API key</strong>, then copy it. Don't turn on billing, so it stays free.</li>
            <li>Come back and paste it here.</li>
          </ol>
          <label>Gemini key
            <input className="sheet__input" type="password" value={key} onChange={(e) => { setKey(e.target.value); setState(""); }} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
          </label>
          {state && !checking && <div className="chat__err" role="alert">{state}</div>}
          <button className="sheet__addb" disabled={!key.trim() || checking}>{checking ? "Checking your key..." : "Save key"}</button>
          <div className="chat__fine">On the free plan, Google may use what you ask to improve its products, and people may review it. The app sends your goals, plans and last 8 weeks of workouts. It leaves out your bodyweight, notes and pain flags. The key stays on this phone and only goes to Google.</div>
          {conn && <button type="button" className="sheet__del" onClick={() => onSave(null)}>Remove key</button>}
        </form>
      </div>
    </div>
  );
}

/* something the coach offers to save. Nothing changes until it's tapped. */
function Offer({ offer, saved, onSave }) {
  const { title, lines, warn, button } = offer;
  return (
    <div className="offer">
      <div className="offer__t">{title}</div>
      {lines.map((l, i) => (l.head ? <div key={i} className="offer__h">{l.head}</div> : <div key={i} className="offer__l">{l}</div>))}
      {warn.map((w, i) => <div key={i} className="offer__w">{w}</div>)}
      {saved ? <div className="offer__ok" role="status">{offer.saved}</div> : <button className="offer__b" onClick={onSave}>{button}</button>}
    </div>
  );
}

function Reply({ m, data, unit, onSave }) {
  const { text, save, started } = splitReply(m.text);
  const offer = m.offer || (save && onSave ? readOffer(save, data, unit) : null);
  return (
    <>
      <Answer text={text} />
      {offer ? <Offer offer={offer} saved={!!m.offer} onSave={() => onSave(offer)} />
        : started && onSave && <div className="chat__err">The coach didn't finish that in a way the app can save. Ask it to try again.</div>}
    </>
  );
}

const Urgent = () => <div className="gem__pain" role="alert"><strong>Stop training and get medical help now.</strong> Call your local emergency number if you have chest pain, trouble breathing or feel faint. If it has passed, still get checked today.</div>;

/* pain flags aren't sent to Gemini, so the app does the reminding */
function recentPain(data, now = new Date()) {
  const from = todayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 14));
  const hit = data.workouts.filter((w) => w.date >= from).sort((a, b) => (a.date < b.date ? 1 : -1))
    .flatMap((w) => w.sets.filter((s) => s.pain).map((s) => ({ date: w.date, id: s.exerciseId })))[0];
  const name = hit && data.exercises.find((e) => e.id === hit.id)?.name;
  return name ? `You flagged pain on ${name} (${daysAgo(hit.date, now)}). The coach isn't told, so go easy on anything it suggests for that.` : "";
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    /* older browsers: copy through a hidden field */
    const t = document.createElement("textarea");
    t.value = text; t.style.cssText = "position:fixed;opacity:0";
    document.body.appendChild(t); t.select();
    try { return !!document.execCommand?.("copy"); } catch { return false; } finally { t.remove(); }
  }
}

/* the default on the phone: use whichever AI account they already have */
function AskMyAi({ data, unit, onConnect, onGemini, hasGemini }) {
  const [q, setQ] = useState("");
  const [state, setState] = useState("");         // "" | copied | failed
  const [peek, setPeek] = useState(false);
  const hyrox = (data.goals || []).some((g) => g.templateId === "hyrox" || /hyrox/i.test(g.label || ""));
  const starters = [STARTERS[0], hyrox ? "Am I ready for Hyrox?" : STARTERS[1], STARTERS[2], "Build me a plan for next week."];
  const ready = !!q.trim();
  const edit = (v) => { setQ(v); setState(""); };
  const copy = async () => setState((await copyText(buildMessage(q, data, unit))) ? "copied" : "failed");
  const share = async () => {
    try { await navigator.share({ text: buildMessage(q, data, unit) }); }
    catch (e) { if (e?.name !== "AbortError") setState("failed"); }
  };

  return (
    <section className="chat" aria-label="Ask the coach">
      <div className="chat__hd"><span className="prompt">Ask the coach</span></div>
      <p className="chat__intro">Ask about your training. The app adds your log and a coach's playbook, ready for your own Claude or ChatGPT.</p>
      <button className="gem__cta" onClick={onGemini}>{hasGemini ? "Back to answers in the app" : "Get answers in the app, free"}</button>
      <div className="myai__starters">
        {starters.map((s) => <button key={s} className={q === s ? "on" : ""} onClick={() => edit(s)}>{s}</button>)}
      </div>
      <textarea className="myai__q" rows={3} value={q} onChange={(e) => edit(e.target.value)} maxLength={1000}
        placeholder="Or type your own question" aria-label="Your question" />
      <button className="myai__go" disabled={!ready} onClick={copy}>{state === "copied" ? "Copied" : "Copy question and log"}</button>
      <div aria-live="polite">
        {state === "copied" && (
          <div className="myai__next">
            <p>Now open your AI, start a new chat, and paste.</p>
            <div className="myai__open">
              <a href="https://claude.ai/new" target="_blank" rel="noopener noreferrer">Open Claude</a>
              <a href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">Open ChatGPT</a>
            </div>
          </div>
        )}
        {state === "failed" && <div className="chat__err">Couldn't copy that. Open "See what's included" below, then select and copy the text.</div>}
      </div>
      <div className="myai__links">
        {ready && navigator.share && <button onClick={share}>Share instead</button>}
        {ready && <button aria-expanded={peek} onClick={() => setPeek((v) => !v)}>{peek ? "Hide what's included" : "See what's included"}</button>}
        <button onClick={onConnect}>Advanced setup</button>
      </div>
      {peek && ready && <textarea className="myai__peek" readOnly rows={12} value={buildMessage(q, data, unit)} aria-label="Everything included" />}
      <div className="chat__fine">Includes your goals, plans, bodyweight, notes and last 8 weeks of workouts. Nothing leaves this app until you paste or share it.</div>
    </section>
  );
}

const FINE = {
  host: "Runs on your Claude account and uses your plan's limits. It can only read your log.",
  relay: "Asking sends the parts of your log it needs to Anthropic.",
  gemini: "Asking sends your goals, plans, setup and last 8 weeks of workouts to Google's Gemini, without your bodyweight, notes or pain flags. Google may use it and people may review it, so don't type anything private.",
};

/* kept while the app is open, so changing tabs doesn't lose the chat */
let kept = [], keptSkill = "", unanswered = "";

/* `askWith` is set in the private copy, where Claude answers directly and
   there's nothing to connect */
export default function CoachChat({ data, unit, askWith, update }) {
  const [conn, setConn] = useState(() => (askWith ? null : loadConnection()));
  const [gem, setGem] = useState(() => (askWith ? null : loadGemini()));
  const [setup, setSetup] = useState("");         // "" | gemini | relay
  /* a saved relay only takes over once it has answered, so a wrong
     address can't leave someone stuck on a coach that never replies */
  const [inApp, setInApp] = useState(() => !!askWith || !!gem || !!conn?.worked);
  const engine = askWith ? "host" : gem ? "gemini" : conn ? "relay" : null;
  const [chat, setChat] = useState(kept);         // { role, text }
  const [draft, setDraft] = useState(unanswered);
  const [busy, setBusy] = useState(null);         // what it's doing right now
  const [skill, setSkill] = useState(keptSkill);  // the skill in use, by id
  const [photo, setPhoto] = useState(false);
  const [partial, setPartial] = useState("");     // the answer so far, while it's being written
  const [err, setErr] = useState(unanswered ? "You left before the coach finished. Tap Ask to try again." : "");
  const ctrl = useRef(null);
  const end = useRef(null);

  useEffect(() => () => ctrl.current?.abort(), []);
  useEffect(() => { if (!busy) { kept = chat; keptSkill = skill; } }, [chat, busy, skill]);
  /* only when a question goes out: following the text down the page would
     pull it away while it's being read */
  useEffect(() => { if (busy) end.current?.scrollIntoView?.({ block: "nearest" }); }, [!!busy]);

  const ask = async (q, use = skill) => {
    const question = q.trim();
    if (!question || busy) return;
    const c = (ctrl.current = new AbortController());
    unanswered = question;                   // put back if they leave before the answer
    setErr(""); setDraft(""); setSkill(use); setBusy(use === "plan" ? "Building your plan" : "Thinking");
    setChat((h) => [...h, { role: "user", text: question }]);
    try {
      const history = chat.map(({ role, text, offer }) => ({ role, text: offer ? `${text}\n\n(They tapped Save on this.)` : text }));
      const args = { question, history, data, unit, onTool: setBusy };
      const { text, conn: used } = await (
        engine === "host" ? askWith({ ...args, signal: c.signal })
          : engine === "gemini" ? askGemini({ ...args, conn: gem, skill: use, signal: c.signal, onText: (t) => { if (!c.signal.aborted) setPartial(t); } })
            : askCoach({ ...args, send: makeSend(conn, c.signal) }));
      if (!c.signal.aborted) setChat((h) => [...h, { role: "assistant", text }]);
      if (used) { saveGemini(used); setGem(used); }
      if (engine === "relay" && !conn.worked) { const ok = { ...conn, worked: true }; saveConnection(ok); setConn(ok); }
    } catch (e) {
      /* put the question back so nothing has to be retyped */
      setChat((h) => h.slice(0, -1)); setDraft(question);
      if (!c.signal.aborted) setErr(e.message);
    } finally {
      if (!c.signal.aborted) unanswered = "";
      setBusy(null); setPartial("");
    }
  };

  const newChat = () => { setChat([]); setSkill(""); setErr(""); };
  const saveOffer = (i) => (offer) => {
    update(offer.apply);
    setChat((h) => h.map((m, j) => (j === i ? { ...m, offer } : m)));
  };
  const skills = engine === "gemini" && !!update;
  const now = partial ? splitReply(partial) : null;
  const done = (on) => { setSetup(""); setErr(""); setInApp(on); if (!on) { setChat([]); setSkill(""); } };
  const sheet = setup === "relay" ? (
    <ConnectSheet conn={conn} onClose={() => setSetup("")} onSave={(c) => { saveConnection(c); setConn(c); done(!!c); }} />
  ) : setup === "gemini" ? (
    <GeminiSheet conn={gem} onClose={() => setSetup("")} onSave={(g) => { saveGemini(g); setGem(g); done(!!g); }} />
  ) : null;
  if (!inApp || !engine) return (
    <>
      <AskMyAi data={data} unit={unit} hasGemini={!!gem} onConnect={() => setSetup("relay")} onGemini={() => (gem ? setInApp(true) : setSetup("gemini"))} />
      {sheet}
    </>
  );
  const pain = engine === "gemini" ? recentPain(data) : "";

  return (
    <section className="chat" aria-label="Ask the coach">
      <div className="chat__hd">
        <span className="prompt">Ask the coach</span>
        <span className="chat__links">
          {chat.length > 0 && !busy && <button onClick={newChat}>New chat</button>}
          {!askWith && <button onClick={() => setSetup(engine)}>Settings</button>}
          {!askWith && <button onClick={() => { setErr(""); setInApp(false); }}>Copy instead</button>}
        </span>
      </div>

          {chat.length === 0 && !busy && (
            <div className="chat__starters">
              {skills && SKILLS.map((s) => <button key={s.id} className="skill" onClick={() => ask(s.start, s.id)}><strong>{s.name}</strong><span>{s.blurb}</span></button>)}
              {skills && <button className="skill" onClick={() => setPhoto(true)}><strong>Photo check-in <em>Premium</em></strong><span>A rough body fat range from your photos</span></button>}
              {skills && <div className="skill__or">Or ask a question</div>}
              {STARTERS.filter((s) => !skills || s !== STARTERS[1]).map((s) => <button key={s} onClick={() => ask(s)}>{s}</button>)}
            </div>
          )}
          {pain && <div className="gem__pain">{pain}</div>}
          <div aria-live="polite" aria-busy={!!busy}>
            {chat.map((m, i) => <React.Fragment key={i}><div className={`chat__m chat__m--${m.role}`}>{m.role === "user" ? m.text : <Reply m={m} data={data} unit={unit} onSave={skills ? saveOffer(i) : null} />}</div>{m.role === "user" && URGENT.test(m.text) && <Urgent />}</React.Fragment>)}
            {now?.text && <div className="chat__m chat__m--assistant"><Answer text={now.text} /></div>}
            {busy && <div className="chat__busy">{now?.started ? "Getting it ready to save" : partial ? "Writing" : busy}...</div>}
          </div>
          {err && <div className="chat__err" role="alert">{err}</div>}
          <div ref={end} />
          <form className="chat__row" onSubmit={(e) => { e.preventDefault(); ask(draft); }}>
            <input className="sheet__input" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Ask about your training" aria-label="Your question" maxLength={1000} />
            {busy
              ? <button type="button" className="sheet__addb" onClick={() => { unanswered = ""; ctrl.current?.abort(); }}>Stop</button>
              : <button className="sheet__addb" disabled={!draft.trim()}>Ask</button>}
          </form>
          <div className="chat__fine">{FINE[engine]} It can be wrong, so you make the call.</div>
      {sheet}
      {photo && gem && <PhotoCheck data={data} unit={unit} conn={gem} update={update} onClose={() => setPhoto(false)} onConn={(g) => { saveGemini(g); setGem(g); }} />}
    </section>
  );
}
