import React, { useEffect, useRef, useState } from "react";
import { MAX_PHOTOS, compareChecks, estimateFromPhotos, shrinkPhoto } from "./photo.js";
import { daysAgo, todayKey } from "./logic.js";

const range = (c) => `${c.low}–${c.high}%`;

export default function PhotoCheck({ data, unit, conn, onConn, update, onClose }) {
  const [paid, setPaid] = useState(false);
  const [photos, setPhotos] = useState([]);
  const [waist, setWaist] = useState("");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [result, setResult] = useState(null);
  const ctrl = useRef(null);
  useEffect(() => () => ctrl.current?.abort(), []);

  const today = todayKey();
  const waistUnit = unit === "kg" ? "cm" : "in";
  const checks = [...(data.photoChecks || [])].sort((a, b) => (a.date < b.date ? 1 : -1));
  const before = checks.find((c) => c.date < today);
  const recent = before && (new Date(`${today}T12:00`) - new Date(`${before.date}T12:00`)) / 86400000 < 21;

  const add = async (e) => {
    const files = [...e.target.files];
    e.target.value = "";
    setErr(""); setAgree(false);             // new photos need a new yes
    try {
      const next = await Promise.all(files.slice(0, MAX_PHOTOS - photos.length).map(shrinkPhoto));
      setPhotos((p) => [...p, ...next].slice(0, MAX_PHOTOS));
    } catch (x) { setErr(x.message); }
  };
  const send = async () => {
    const c = (ctrl.current = new AbortController());
    setBusy(true); setErr("");
    try {
      const { estimate, conn: used } = await estimateFromPhotos({ photos, conn, signal: c.signal });
      if (c.signal.aborted) return;
      onConn(used);
      const w = parseFloat(waist);
      setResult({ ...estimate, date: today, ...(w > 0 && w < 400 ? { waist: w, waistUnit } : {}) });
      setPhotos([]); setAgree(false);
    } catch (x) { if (!c.signal.aborted) setErr(x.message); } finally { if (!c.signal.aborted) setBusy(false); }
  };
  const save = () => {
    const { date, low, high, waist: w, waistUnit: u } = result;
    const entry = { date, low, high, ...(w ? { waist: w, waistUnit: u } : {}) };
    update((d) => ({ ...d, photoChecks: [...(d.photoChecks || []).filter((c) => c.date !== date), entry] }));
    onClose();
  };

  return (
    <div className="sheet" onClick={onClose}>
      <div className="sheet__in" role="dialog" aria-label="Photo check-in" onClick={(e) => e.stopPropagation()}>
        <div className="sheet__hd">Photo check-in</div>
        <div className="chat__form">
          {!conn.billing ? (
            <>
              <p className="gem__p">This is a premium extra. It needs billing turned on for your Gemini key, because Google's free plan may have people review what's sent.</p>
              <ol className="gem__steps">
                <li><a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer">Open Google AI Studio</a> and set up billing for your key's project.</li>
                <li>Set a low spending limit there if you can.</li>
                <li>Come back and tick the box below.</li>
              </ol>
              <label className="photo__tick"><input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} /><span>Billing is on for this key. I know Google will charge me for photo check-ins and for my other coach questions too.</span></label>
              <button className="sheet__addb" disabled={!paid} onClick={() => onConn({ ...conn, billing: true })}>Unlock photo check-ins</button>
              <div className="chat__fine">The app can't check your billing, so only tick this if you've turned it on.</div>
            </>
          ) : result ? (
            <>
              <div className="photo__range">{range(result)}</div>
              <p className="gem__p">Rough body fat range from your photos{result.clarity === "low" ? ". They were hard to judge, so trust this one less" : ""}. {compareChecks(result, before)}</p>
              {result.why && <p className="gem__p">{result.why}</p>}
              {result.better && <p className="gem__p">Next time: {result.better}</p>}
              <button className="sheet__addb" onClick={save}>Save this check-in</button>
              <button className="sheet__del" onClick={() => setResult(null)}>Discard</button>
              <div className="chat__fine">This is a guess from a picture, not a medical measurement. Saving keeps the range{result.waist ? " and waist" : ""}, not the photos.</div>
            </>
          ) : (
            <>
              <p className="gem__p">Add up to {MAX_PHOTOS}: front, side and back. Use fitted shorts or a sports top, the same spot, the same light and the same time of day each time.</p>
              {recent && <p className="gem__p">Your last one was {daysAgo(before.date)}. Once every 4 weeks is plenty, because photos can't show smaller changes.</p>}
              {photos.length > 0 && <div className="photo__row">{photos.map((p, i) => (
                <div key={i} className="photo__one"><img src={p} alt={`Photo ${i + 1}`} /><button aria-label={`Remove photo ${i + 1}`} disabled={busy} onClick={() => { setPhotos((x) => x.filter((_, j) => j !== i)); setAgree(false); }}>×</button></div>
              ))}</div>}
              {photos.length < MAX_PHOTOS && <label className="photo__add">{photos.length ? "Add another photo" : "Choose photos"}<input type="file" accept="image/*" multiple onChange={add} disabled={busy} aria-label="Choose photos" /></label>}
              <label>Waist at the navel in {unit === "kg" ? "centimeters" : "inches"} (optional, stays on this phone)
                <input className="sheet__input" type="number" inputMode="decimal" value={waist} onChange={(e) => setWaist(e.target.value)} />
              </label>
              {photos.length > 0 && <label className="photo__tick"><input type="checkbox" checked={agree} disabled={busy} onChange={(e) => setAgree(e.target.checked)} /><span>These photos are of me and only me, I'm 18 or older, and I agree to send them to Google's Gemini for this check-in.</span></label>}
              {err && <div className="chat__err" role="alert">{err}</div>}
              <button className="sheet__addb" disabled={!photos.length || !agree || busy} onClick={send}>{busy ? "Looking at your photos..." : "Send photos"}</button>
              <div className="chat__fine">You'll be asked every time. The app never saves the photos. Google charges your key, likely 1 to 3 cents each time.</div>
              {checks.length > 0 && <div className="photo__past">
                <strong>Past check-ins</strong>
                {checks.map((c) => <div key={c.date}><span>{c.date}</span><span>{range(c)}{c.waist ? `, waist ${c.waist} ${c.waistUnit}` : ""}</span>
                  <button aria-label={`Delete check-in ${c.date}`} onClick={() => update((d) => ({ ...d, photoChecks: d.photoChecks.filter((x) => x.date !== c.date) }))}>×</button></div>)}
              </div>}
              <button type="button" className="sheet__del" onClick={() => onConn({ ...conn, billing: false })}>Turn off photo check-ins</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
