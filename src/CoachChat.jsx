import React, { useEffect, useRef, useState } from "react";
import { askCoach, makeSend, loadConnection, saveConnection, cleanUrl } from "./coach.js";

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

/* kept while the app is open, so changing tabs doesn't lose the chat */
let kept = [];

/* `askWith` is set in the private copy, where Claude answers directly and
   there's nothing to connect */
export default function CoachChat({ data, unit, askWith }) {
  const [conn, setConn] = useState(() => (askWith ? { builtIn: true } : loadConnection()));
  const [setup, setSetup] = useState(false);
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
    } catch (e) {
      /* put the question back so nothing has to be retyped */
      setChat((h) => h.slice(0, -1)); setDraft(question);
      if (!c.signal.aborted) setErr(e.message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="chat" aria-label="Ask the coach">
      <div className="chat__hd">
        <span className="prompt">Ask the coach</span>
        {conn && <span className="chat__links">
          {chat.length > 0 && !busy && <button onClick={() => { setChat([]); setErr(""); }}>Clear</button>}
          {!askWith && <button onClick={() => setSetup(true)}>Settings</button>}
        </span>}
      </div>

      {!conn ? (
        <>
          <p className="chat__intro">Ask questions about your own training. The coach reads your log, plans and goals, then tells you what it would do. It can't change anything.</p>
          <button className="ghost" onClick={() => setSetup(true)}>Connect your coach</button>
        </>
      ) : (
        <>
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
        </>
      )}
      {setup && <ConnectSheet conn={conn} onClose={() => setSetup(false)} onSave={(c) => { saveConnection(c); setConn(c); setSetup(false); setErr(""); if (!c) setChat([]); }} />}
    </section>
  );
}
