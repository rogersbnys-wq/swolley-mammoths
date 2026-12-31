# Swolley Mammoths

A lifting log that shows you last time, right where you need it.

Local-first: every set lives in `localStorage` on the device. No account, no server,
no backend bill. Export to JSON any time from the History tab.

---

## Run it locally

```bash
npm install
npm run dev
```

Open the printed URL. To test on your actual phone over wifi, run `npm run dev -- --host`
and open the network address it prints.

---

## Deploy it

### GitHub Pages (current)

Live at `rogersbnys-wq.github.io/swolley-mammoths`, deployed by
[`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml) — every push to
`main` runs the tests, builds, and publishes automatically. No separate hosting account,
so no separate billing relationship that can hit a wall (this replaced Netlify after that
team's plan paused production deploys with zero warning on the app itself — the git repo
kept taking pushes fine, the deploy step just silently stopped happening).

One-time setup this workflow can't do on its own: in the repo's **Settings → Pages**, set
**Source** to **GitHub Actions**. After that it's hands-off.

Pages serves from a subpath, which is why `vite.config.js` sets:

```js
base: "/swolley-mammoths/",
```

Deploying somewhere else (Netlify, Vercel, a custom domain) needs this commented back out
first — those serve from the domain root instead.

### Netlify / Vercel

Both work the same way: push this repo to GitHub, then at
[app.netlify.com](https://app.netlify.com) or [vercel.com/new](https://vercel.com/new),
**import the repo** — either one detects Vite automatically (build command `npm run build`,
publish directory `dist`) and redeploys on every push to `main`. Remember to comment out
the `base` line above first.

---

## Install it to a home screen

**iPhone (Safari — must be Safari, not Chrome):** open the URL → Share button →
**Add to Home Screen**. It launches fullscreen with no browser chrome.

**Android (Chrome):** open the URL → menu → **Install app**.

Send your friend the same link and they do the same. Their data is theirs — it's
stored on their phone, not yours. Nothing syncs between you, which is the right
default for v1.

---

## Where the data lives

One `localStorage` key: `swolleymammoths:v1`.

```js
{
  unit: "lb",
  exercises: [{ id, name, group, bar }],
  workouts: [{ id, date, sets: [{ id, exerciseId, weight, reps, ts }] }]
}
```

Every set is stored as its own row, never aggregated. Charts, PRs, volume, 1RM
projections, and future coaching are all queries over that table.

### What it does

- **Any exercise type** — barbell, dumbbell, machine, bodyweight, timed/carry. Each mode
  asks only for the fields that apply, and barbell lifts get a plate-loading strip.
- **Live or previous session** — Today logs either one. A previous session is saved on the
  day you pick and nothing about it is timed: no rest timer, set times or duration.
- **Exercise library** — 179 exercises filed by main muscle and equipment, plus a Hyrox list in
  race order. Sleds, race carries and lunges log weight, distance and time, so faster is better.
  Lives in `src/library.js`; exercise ids there are permanent.
- **Last time, in full** — every set from your previous session for that lift, with the best
  one highlighted and any note you left. Entry fields pre-fill with last session's load.
- **Plans** — reusable templates with per-exercise cues and set/rep targets. Load one into
  today, reorder, add, or **swap** an exercise when the equipment is taken.
- **1RM from every set** — see below.
- **Bodyweight** — tracked with a date, and counted into pull-ups, dips, and every
  bodyweight lift.

### How the 1RM estimate works

Single-set formulas like Epley assume everyone loses ~3.3% per extra rep. That isn't true —
some lifters hold reps far better than others, and for them Epley overestimates badly.

Instead, every set you've logged becomes a point of (reps, load), and a weighted least
squares line is fitted through them and read off at one rep. Each set is weighted by three
things: how close it was to your peak effort (so warmups taper out), how recent it is
(45-day half life), and whether you tagged reps-in-reserve.

The fit needs *rep-range variety* to find a slope. Sets at a single rep count are all kept
and counted, but until you log a different rep range the app falls back to the single-set
formula and says so.

Tagging **reps left in the tank** matters more than volume: 225x5 with two in reserve is a
very different data point from 225x5 grinding. Untagged sets are treated as if taken to
failure, which makes the estimate a floor rather than a ceiling.

### Units

Each set stores the unit it was logged in. Flipping lb/kg re-expresses your whole
history for display; it never rewrites the stored numbers, so toggling back and forth
can't accumulate rounding drift.

### Offline

`public/sw.js` caches the app shell, so once it's been opened online it launches with
no connection. It uses runtime caching rather than a precache list, because Vite hashes
asset filenames and a hardcoded list would go stale on every deploy. Navigations go to
the network first, so a redeploy is picked up on the next launch.

**Caveat worth knowing:** `localStorage` is per-browser and per-device. Clearing site
data wipes it, and it does not follow you to a new phone. Use **Export ledger as JSON**
in the History tab as your backup. When that stops being good enough, swap `loadData`
and `saveData` at the top of `src/App.jsx` — they're the only two functions that touch
storage. Everything else lives in `src/logic.js` as pure functions (`epley`, `platesPerSide`,
`todayKey`, the Coach's `planCoverage`/`goalVerdict`/`balancedScorecard`, …), covered by
`src/logic.test.js` — see **Tests** below.

---

## Tests

```bash
npm test          # run once (Vitest)
npm run test:watch
```

`src/logic.js` is the pure core — no DOM, no storage — and `src/logic.test.js` is the
main suite. `src/App.test.jsx` adds a handful of render-level smoke tests on top of it.

---

## The AI coach

On the Coach tab you type a question and tap **Copy question and log**, then paste it into
Claude, ChatGPT or any other AI. No key, passcode or setup, and it works on anyone's account.

- `skills/swolley-coach/SKILL.md` is the coach's playbook: how to read the log, judge
  progress, handle Hyrox and pain, and shape an answer. Edit it to change how the coach
  behaves. The same file can be installed as a Claude skill.
- `src/askAi.js` puts the question, the playbook and the last 8 weeks of training into one
  message. Nothing leaves the app until the person pastes or shares it.

### Answers inside the app (free Gemini key)

Tap **Get answers in the app, free** on the Coach tab and paste a key from
[Google AI Studio](https://aistudio.google.com/apikey). `src/gemini.js` checks the key, picks a
model it can use, and falls back to another when one is out of free allowance. The key is
stored apart from the log, so it's never in an export.

Google may use and review free-plan questions, so this path leaves out bodyweight, notes and
pain flags (`hidePrivate` in `src/askAi.js`), and the app shows recent pain flags itself.

#### Skills

With a Gemini key, the Coach tab also offers skills (`src/skills.js`): a goal interview, a goal
review and a workout plan. Each adds its own instructions to the playbook. A skill can offer
goals or a plan to save. The app checks the offer, shows it, and saves only on a tap.

**Photo check-in** (`src/photo.js`, `src/PhotoCheck.jsx`) gives a rough body fat range. It's
locked until the person confirms billing is on for their key, asks for consent every time, and
stores the range but never the photos.

**Testing the skills.** `npm run evals` plays made-up lifters (`evals/people.js`) through the
real skill code, with Claude standing in for Gemini. Each case in `evals/cases.js` has checks in
code plus statements a second model grades against the log. `CASES=plan RUNS=3 npm run evals`
picks cases and repeats them. It needs the `claude` command and never touches saved data.

Ideas for the playbook came from reading other open source coach skills, reworded for this app:
[strength-coach-skill](https://github.com/jeffery-han/strength-coach-skill),
[fitness-skill](https://github.com/neilberget/fitness-skill),
[physique-coach](https://github.com/saurabhbh20/physique-coach),
[personal-trainer-skill](https://github.com/npapatheodorou/personal-trainer-skill) and
[running-coach-skill](https://github.com/barcia/running-coach-skill). None of their text or code is used.

### Answers inside the app (optional relay)

- `src/coach.js` is the harness: the rules, six read-only tools built on `logic.js`, and the
  loop that lets the model look things up before it answers. It can't change your data.
- `worker/` is a small relay that holds the API key. Setup is in
  [`worker/README.md`](worker/README.md).
- The log still lives on the phone. When you ask something, the parts needed to answer it
  are sent through your relay to Anthropic.
- The address and passcode are stored apart from the log, so they're never in a JSON export.

### The private copy (no key, no relay)

`npm run build:private` builds a second, completely separate single-file app
(`dist-private/index.html`) meant to be published as a Claude Artifact rather than hosted
anywhere. Opened inside Claude, the coach answers directly on the viewer's own Claude
account — there's no API key, no Cloudflare Worker, nothing to deploy. It uses Claude's
Artifact capabilities instead:

- **Storage** — `src/private/store.js` saves the log as a handful of Artifact database
  documents (sharded by ~10-day chunks of workouts, so no single document grows unbounded),
  with its own retry queue for a write that hasn't reached Claude yet.
- **The coach** — `src/private/claudeCoach.js` wires the same rules and read-only tools from
  `coach.js` to Claude's own `sample` capability, instead of the relay's `fetch`.
- **Export** — uses the Artifact `downloads` capability instead of a browser blob download.

This build and the phone build share every other file (`src/App.jsx` and everything under
it) — `src/private/main.jsx` is the only thing that's actually different, swapping in a
`host` object (storage, save, and the coach's `ask`) that the rest of the app is written
against without knowing which one it's talking to.

Bringing your log over the first time: export a JSON ledger from the phone app's History
tab, then use the private copy's own "Bring your log over" prompt to import it. The two
copies don't sync afterward — treat whichever one you're actively logging into as the one
real copy for that stretch of time.

---

## What's next

- **Phase 1–3.5** ✅ — exercise library, five exercise modes, plans with mid-session swap,
  multi-set weighted 1RM, goals with capability-based pace tracking, rule-based coaching,
  bodyweight-adjusted strength, warmup/pain tagging excluded from analysis.
- **Phase 4** ✅ — **the Coach evaluation engine**: `planCoverage`, per-goal green/amber/red
  verdicts, plan-save critique, and a balanced scorecard (volume leans + trajectory
  divergence) framed as leans and trends with an evidence qualifier, never an asserted
  target ratio. See the PRD's §8.5.
- **Phase 5** ✅ — warmup ramp auto-generation, set edit + 6-second undo, a per-exercise
  rest timer, multi-day programs, the movement-equivalence model with cross-exercise
  progression continuity, adherence (log ↔ plan), the remaining scorecard layers
  (strength-ratio + domain balance), and a session-completion summary screen. Also closed
  §8.10's data-durability gap (JSON import + a backup-due nag) — the PRD's own
  top-flagged risk, since Safari can evict `localStorage` under disk pressure on iPhone.
- **Phase 6** ✅ — **"this week" capability status** on the Coach tab: per goal capability,
  actual sessions logged this calendar week against a target — the real cadence of an
  active multi-day program when one exists, or `CAPABILITY_FREQUENCY_FLOOR`'s sourced,
  hedged frequency-floor guidance (train a pattern ≥2x/week) when it doesn't. Fills the
  gap between `planCoverage` (checks the plan's blueprint, never whether it got trained)
  and the balanced scorecard (compares patterns against each other, never against what a
  goal actually needs).
- **Next up — accounts + cloud sync (decided, not yet started).** Real sign-in with
  data following you across devices, replacing the current local-first/export-import
  model. This is the single biggest architectural change so far — it needs a backend
  (a serverless function + managed DB) — and it's also the foundation the conversational
  coach (below) will need regardless. Everything else on this list can wait behind it if
  it needs to.
- **Later** — IndexedDB migration, conversational coach, myth buster, progress photos,
  side-by-side comparison, nutrition/supplements. Onboarding wizard remains deliberately
  skipped — goal creation lives on the Coach tab instead of first-run.
  - **LLM-personalized weekly targets.** The frequency floor above is deliberately
    generic, sourced guidance — the same architectural fork as the conversational coach:
    a live model call, grounded in the user's own goals, history, and equipment, could
    replace it with an actually-reasoned recommendation instead of a population default.
    Rides on the same backend as accounts/conversational coach; not worth its own
    infrastructure before that lands.
