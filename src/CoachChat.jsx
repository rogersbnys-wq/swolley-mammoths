import React, { useEffect, useRef, useState } from "react";
import { askCoach, makeSend, loadConnection, saveConnection, cleanUrl } from "./coach.js";
import { buildMessage } from "./askAi.js";

const STARTERS = ["What should I focus on this week?", "Am I on track for my goal?", "Which lift has stalled?"];

/* light formatting only: paragraphs, dash bullets, **bold** */
function Answer({ text }) {
  const bold = (s) => s.split(/\*\*(.+?)\*\*/g).map((p, i) => (i % 2 ? <strong key={i}>{p}</strong> : p));
  return text.split("\n").filter((l) => l.trim()).map((l, i) => {
    const m = l.match(/^\s*[-*]\s+(.*)/);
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
function AskMyAi({ data, unit, onConnect }) {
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

/* kept while the app is open, so changing tabs doesn't lose the chat */
let kept = [];

/* `askWith` is set in the private copy, where Claude answers directly and
   there's nothing to connect */
export default function CoachChat({ data, unit, askWith }) {
  const [conn, setConn] = useState(() => (askWith ? { builtIn: true } : loadConnection()));
  const [setup, setSetup] = useState(false);
  /* a saved relay only takes over once it has answered, so a wrong
     address can't leave someone stuck on a coach that never replies */
  const [useRelay, setUseRelay] = useState(() => !!askWith || !!loadConnection()?.worked);
  const [chat, setChat] = useState(kept);         // { role, text }
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(null);         // what it's doing right now
  const [err, setErr] = useState("");
  const ctrl = useRef(null);
  const end = useRef(null);

  useEffect(() => () => ctrl.current?.abort(), []);
  useEffect(() => { if (!busy) kept = chat; }, [chat, busy]);
  useEffect(() => { if (chat.length || busy) end.current?.scrollIntoView?.({ block: "nearest" }); }, [chat, busy]);

  const ask = async (q) => {
    const question = q.trim();
    if (!question || busy) return;
    const c = (ctrl.current = new AbortController());
    setErr(""); setDraft(""); setBusy("Thinking");
    setChat((h) => [...h, { role: "user", text: question }]);
    try {
      const args = { question, history: chat, data, unit, onTool: setBusy };
      const { text } = await (askWith ? askWith({ ...args, signal: c.signal }) : askCoach({ ...args, send: makeSend(conn, c.signal) }));
      if (!c.signal.aborted) setChat((h) => [...h, { role: "assistant", text }]);
      if (!askWith && !conn.worked) { const ok = { ...conn, worked: true }; saveConnection(ok); setConn(ok); }
    } catch (e) {
      /* put the question back so nothing has to be retyped */
      setChat((h) => h.slice(0, -1)); setDraft(question);
      if (!c.signal.aborted) setErr(e.message);
    } finally {
      setBusy(null);
    }
  };

  const sheet = setup && (
    <ConnectSheet conn={conn} onClose={() => setSetup(false)}
      onSave={(c) => { saveConnection(c); setConn(c); setUseRelay(!!c); setSetup(false); setErr(""); if (!c) setChat([]); }} />
  );
  if (!useRelay || !conn) return <><AskMyAi data={data} unit={unit} onConnect={() => setSetup(true)} />{sheet}</>;

  return (
    <section className="chat" aria-label="Ask the coach">
      <div className="chat__hd">
        <span className="prompt">Ask the coach</span>
        <span className="chat__links">
          {chat.length > 0 && !busy && <button onClick={() => { setChat([]); setErr(""); }}>Clear</button>}
          {!askWith && <button onClick={() => setSetup(true)}>Settings</button>}
          {!askWith && <button onClick={() => { setErr(""); setUseRelay(false); }}>Use my AI</button>}
        </span>
      </div>

          {chat.length === 0 && !busy && (
            <div className="chat__starters">{STARTERS.map((s) => <button key={s} onClick={() => ask(s)}>{s}</button>)}</div>
          )}
          <div aria-live="polite">
            {chat.map((m, i) => <div key={i} className={`chat__m chat__m--${m.role}`}>{m.role === "user" ? m.text : <Answer text={m.text} />}</div>)}
            {busy && <div className="chat__busy">{busy}...</div>}
          </div>
          {err && <div className="chat__err" role="alert">{err}</div>}
          <div ref={end} />
          <form className="chat__row" onSubmit={(e) => { e.preventDefault(); ask(draft); }}>
            <input className="sheet__input" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Ask about your training" aria-label="Your question" maxLength={1000} />
            {busy
              ? <button type="button" className="sheet__addb" onClick={() => ctrl.current?.abort()}>Stop</button>
              : <button className="sheet__addb" disabled={!draft.trim()}>Ask</button>}
          </form>
          <div className="chat__fine">{askWith ? "Runs on your Claude account and uses your plan's limits. It can only read your log." : "Asking sends the parts of your log it needs to Anthropic."} It can be wrong, so you make the call.</div>
      {sheet}
    </section>
  );
}
