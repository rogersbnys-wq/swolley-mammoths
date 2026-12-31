/* Saving for the private copy inside Claude.
   The log is split into a "meta" record (plans, goals, exercises, bodyweight)
   and one record per ten days of workouts, so no record gets too big.
   Only records that changed are written. A change that hasn't reached Claude
   yet is also kept on this device and sent again on the next open. */
import { migrate } from "../logic.js";

const PENDING = "swolleymammoths:private:unsent";

export function split(data) {
  const { workouts = [], ...meta } = data;
  const docs = { meta: JSON.stringify(meta) };
  const chunks = {};
  workouts.forEach((w) => { const k = `w_${w.date.slice(0, 9)}`; (chunks[k] = chunks[k] || []).push(w); });
  Object.entries(chunks).forEach(([k, list]) => { docs[k] = JSON.stringify({ workouts: list }); });
  return docs;
}

export function join(docs) {
  const keys = Object.keys(docs);
  if (!keys.length) return null;
  const meta = docs.meta ? JSON.parse(docs.meta) : {};
  const workouts = keys.filter((k) => k.startsWith("w_")).sort().flatMap((k) => JSON.parse(docs[k]).workouts || []);
  return migrate({ ...meta, workouts });
}

const readPending = (ls) => { try { return JSON.parse(ls.getItem(PENDING)) || {}; } catch { return {}; } };
const keepPending = (ls, p) => { try { if (Object.keys(p).length) ls.setItem(PENDING, JSON.stringify(p)); else ls.removeItem(PENDING); } catch { /* best effort */ } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function makeStore({ getCollection, onStatus = () => {}, ls = (() => { try { return localStorage; } catch { return null; } })(), delay = 400 }) {
  let col = null, saved = null, unsent = {}, timer = null, running = null;

  async function read() {
    col = col || await getCollection();
    for (let i = 0; i < 2; i++) {
      if (i) await wait(1200);
      const snap = await col.limit(1000).get();
      if (!snap.metadata?.fromCache) {
        const docs = {};
        snap.docs.forEach((d) => { docs[d.id] = JSON.stringify(d.data()); });
        return docs;
      }
    }
    throw new Error("not confirmed");
  }

  /* throws when the log can't be read. The app must then show an error and
     never start from an empty log, or it would save over the real one. */
  async function load() {
    const docs = await read();
    unsent = readPending(ls);
    Object.entries(unsent).forEach(([k, v]) => { if (v == null) delete docs[k]; else docs[k] = v; });
    saved = null;
    return join(docs);
  }

  async function pump() {
    while (Object.keys(unsent).length) {
      const [k, v] = Object.entries(unsent)[0];
      onStatus("saving");
      try {
        for (let i = 0; ; i++) {
          try { if (v == null) await col.doc(k).delete(); else await col.doc(k).set(JSON.parse(v)); break; }
          catch (e) { if (i || !["unavailable", "resource_exhausted"].includes(e?.code)) throw e; await wait(1500); }
        }
      } catch (e) { console.error("save failed", k, e); onStatus("failed"); return false; }
      if (unsent[k] === v) delete unsent[k];
      keepPending(ls, unsent);
    }
    onStatus("saved");
    return true;
  }
  const flush = () => { clearTimeout(timer); return (running = running || pump().finally(() => { running = null; })); };

  function save(data) {
    const next = split(data);
    if (!saved) {                       // first call after a load: nothing has changed yet
      saved = next;
      if (Object.keys(unsent).length) flush();
      return;
    }
    let changed = false;
    new Set([...Object.keys(saved), ...Object.keys(next)]).forEach((k) => {
      if (saved[k] !== next[k]) { unsent[k] = next[k] ?? null; changed = true; }
    });
    saved = next;
    if (!changed) return;
    keepPending(ls, unsent);
    onStatus("saving");
    clearTimeout(timer);
    timer = setTimeout(flush, delay);
  }

  /* pick up what another device saved, only when nothing here is waiting */
  async function refresh() {
    if (!saved || running || Object.keys(unsent).length) return null;
    const before = saved;
    const fresh = join(await read());
    if (!fresh || saved !== before || Object.keys(unsent).length) return null;
    const next = split(fresh);
    const same = Object.keys({ ...next, ...saved }).every((k) => next[k] === saved[k]);
    if (same) return null;
    saved = null;
    return fresh;
  }

  return { load, save, flush, refresh };
}
