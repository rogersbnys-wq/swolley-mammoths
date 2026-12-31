import React, { useEffect, useRef, useState } from "react";

const scriptIn = (doc) => doc.querySelector('script[type="module"][src]')?.getAttribute("src") || null;

/* Asks the server which build is live. Asset names are hashed, so a
   different script name means a different build. Any failure means "no". */
export async function newerBuildExists(running = scriptIn(document)) {
  if (!running) return false;
  try {
    /* the query string gets past both the offline cache and the host's cache */
    const res = await fetch(`${import.meta.env.BASE_URL}?check=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) return false;
    const live = scriptIn(new DOMParser().parseFromString(await res.text(), "text/html"));
    return !!live && live !== running;
  } catch { return false; }
}

/* A phone can keep a home screen app in memory for days and never reload it.
   So look for a new build on opening and on every return to the app. It asks
   before reloading, because a half-typed set or note would be lost. */
export default function UpdateBar() {
  const [ready, setReady] = useState(false);
  const last = useRef(0);
  useEffect(() => {
    let off = false;
    const check = async () => {
      if (document.visibilityState !== "visible" || Date.now() - last.current < 60000) return;
      last.current = Date.now();
      if ((await newerBuildExists()) && !off) setReady(true);
    };
    check();
    document.addEventListener("visibilitychange", check);
    return () => { off = true; document.removeEventListener("visibilitychange", check); };
  }, []);
  if (!ready) return null;
  return (
    <div className="update" role="status">
      <span>A new version is ready.</span>
      <button onClick={() => window.location.reload()}>Update</button>
    </div>
  );
}
