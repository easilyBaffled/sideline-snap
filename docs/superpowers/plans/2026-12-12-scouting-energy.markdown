# Scouting Energy Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a frozen, turn-based scouting step before every snap. You spend a 4-point energy pool on intel (tendency card, booth headset) and in-play help (stand-here marker, bullet time, auto-zoom, "now" flash), then tap READY to start the clock.

**Architecture:** A pure `js/energy.js` holds the card table and the loadout rules. `data/tendencies.js` is generated from nflverse play-by-play by a build script, and booth lines live in `data/drive.js`. `js/main.js` gains a `'scout'` phase in front of `'pre'`, and every in-play help checks the loadout instead of `store.assist`. `js/ui.js` renders the clipboard panel.

**Tech Stack:** Vanilla ES modules, three.js r170 (unchanged), Node 18+ `node:test` for pure-module tests, puppeteer-core with the scripts in `tools/` for in-browser checks, and Python 3 for the build script.

**Spec:** `docs/specs/2026-12-12-scouting-energy-design.markdown`

## Global Constraints

- Energy pool: **4** per snap. Nothing carries over and nothing is drive-wide.
- Card costs: tendency **1**, booth headset **2**, stand-here marker **1**, bullet time **2**, auto-zoom **1**, now flash **1**.
- The snap clock is frozen until READY. Lens tells can only be read after READY (phase `'pre'`).
- Reading 2 lens tells still earns the stand-here marker for free.
- These stay free: follow camera, magnetic reticle, live checks, speed slider, editor tip (shown on the panel), binder auto-reveals.
- Removed: the ASSIST toggle, the ASSISTED stamp and pre-snap sticky aim. Credentials count every drive.
- Tendency buckets: down 1–4 × distance short ≤3 / medium 4–7 / long 8+ × shotgun. A bucket with fewer than 15 plays falls back to down only. Source: nflverse play_by_play_2007, posteam NYG, regular season plus playoffs.
- Tendency copy format: `3RD & 5 · SHOTGUN: PASS 82% · RIGHT 58% · SHORT 70%` (the run share replaces the pass share when run > 50%).
- Every screen fits 375×812 with no scroll, and every tap target is at least 44px.
- Markdown files use the `.markdown` extension. The project is not a git repo, so each "Commit" step means: run the regression scripts listed there.
- Publishing goes to artifact slug `b25c2837-b146-4bdb-ba9f-1168f1f57743` with `publish_files` in `mode: "patch"` (Task 6 only).

## Review Focus

1. Tapping READY with nothing bought gives a normal snap with no errors, full energy unused, and no bullet time. Tested in Task 4.
2. Buying until the pool is short: a card you can't afford is disabled and buy() refuses it. Tapping an owned card refunds it. Tested in Task 1.
3. The next snap resets the loadout to 4 energy, and bullet time bought on snap N doesn't trigger on snap N+1. Tested in Task 4.
4. Opening the binder from the scouting panel and closing it returns to the panel with the clock still frozen. Tested in Task 4.
5. SKIP during the practice snap's scouting step starts the real drive cleanly at the scouting step of snap 1. Tested in Task 5.

---

### Task 1: Energy rules module

**Files:**
- Create: `js/energy.js`
- Test: `tests/energy.test.mjs`

**Interfaces:**
- Produces: `export const ENERGY_POOL = 4`;
  `export const CARDS: Array<{ id: 'tendency'|'booth'|'spot'|'bullet'|'zoom'|'now', name: string, cost: number, kind: 'intel'|'help', blurb: string }>` in that order;
  `newLoadout(): { owned: Set<string>, left: number }`;
  `toggle(loadout, id): boolean` (buys if affordable and not owned, refunds if owned; returns whether it's owned afterward);
  `has(loadout, id): boolean`; `canAfford(loadout, id): boolean`.

- [ ] **Step 1: Write the failing tests**

```js
import test from 'node:test'; import assert from 'node:assert/strict';
import { ENERGY_POOL, CARDS, newLoadout, toggle, has, canAfford } from '../js/energy.js';
test('pool and prices', () => {
  assert.equal(ENERGY_POOL, 4);
  assert.deepEqual(Object.fromEntries(CARDS.map((c) => [c.id, c.cost])), { tendency: 1, booth: 2, spot: 1, bullet: 2, zoom: 1, now: 1 });
});
test('buy, refuse, refund', () => {
  const L = newLoadout();
  assert.equal(toggle(L, 'booth'), true); assert.equal(L.left, 2);
  assert.equal(toggle(L, 'bullet'), true); assert.equal(L.left, 0);
  assert.equal(canAfford(L, 'now'), false); assert.equal(toggle(L, 'now'), false); assert.equal(L.left, 0);
  assert.equal(toggle(L, 'booth'), false); assert.equal(L.left, 2); assert.equal(has(L, 'booth'), false);
});
test('fresh loadout per snap', () => { const a = newLoadout(); toggle(a, 'zoom'); assert.equal(newLoadout().left, 4); });
```

- [ ] **Step 2: Run it and confirm it fails.** Run `node --test tests/energy.test.mjs`. Expected: FAIL with `Cannot find module`.
- [ ] **Step 3: Implement `js/energy.js` to the interface above.** Card names and blurbs come from the spec table, such as `booth` → name `BOOTH HEADSET`, blurb `The producer names the target and depth`.
- [ ] **Step 4: Run it and confirm it passes.** Run `node --test tests/energy.test.mjs`. Expected: 3 passing.
- [ ] **Step 5: Commit (regression):** `node --check js/energy.js`.

### Task 2: Tendency data from real play-by-play

**Files:**
- Create: `tools/build_tendencies.py`, generated `data/tendencies.js`
- Test: `tests/tendencies.test.mjs`

**Interfaces:**
- Consumes: `/tmp/dl/data/pbp2007.csv.gz`. If it's missing, re-download from `https://github.com/nflverse/nflverse-data/releases/download/pbp/play_by_play_2007.csv.gz`.
- Produces: `data/tendencies.js` exporting `TENDENCIES` (a map of key `"<down>-<short|medium|long>-<sg|uc>"` and `"<down>-all"` to `{ n, pass, run, right, left, middle, short, deep }` percentages) and
  `tendencyFor(play): { label: string, n: number, pass: number, run: number, right: number, left: number, middle: number, short: number, deep: number }`,
  where `label` is in the Global Constraints copy format.

- [ ] **Step 1: Write the failing tests**

```js
import test from 'node:test'; import assert from 'node:assert/strict';
import { tendencyFor, TENDENCIES } from '../data/tendencies.js';
import { DRIVE } from '../data/drive.js';
test('every snap gets a tendency with a real sample', () => {
  for (const p of DRIVE) { const t = tendencyFor(p); assert.ok(t.n >= 15, `snap ${p.id} n=${t.n}`); assert.match(t.label, /^(1ST|2ND|3RD|4TH) & \d+/); }
});
test('small buckets fall back to down-only', () => {
  const t = tendencyFor({ down: 4, dist: 1, shotgun: true });
  assert.equal(t.n, TENDENCIES['4-all'].n);
});
test('percentages are percentages', () => { const t = tendencyFor(DRIVE[7]); for (const k of ['pass', 'run', 'right', 'short']) assert.ok(t[k] >= 0 && t[k] <= 100); });
```

- [ ] **Step 2: Run it and confirm it fails.** Run `node --test tests/tendencies.test.mjs`. Expected: FAIL, module not found.
- [ ] **Step 3: Write `tools/build_tendencies.py`.** Use only Giants offensive plays where `play_type` is pass or run, from all weeks. Pass% counts pass plays plus `qb_scramble == 1`. Direction comes from `pass_location` or `run_location`, and depth from `pass_length` (passes only). Write `data/tendencies.js` with the table and a `tendencyFor` that buckets by `p.down`, `p.dist` and `p.shotgun`, falling back to `"<down>-all"` when n < 15.
- [ ] **Step 4: Run it and confirm it passes.** Run `python3 -I tools/build_tendencies.py && node --test tests/tendencies.test.mjs`. Expected: 3 passing.
- [ ] **Step 5: Commit (regression):** `node --test tests/`.

### Task 3: Booth lines per snap

**Files:**
- Modify: `data/drive.js` (add `booth: string` to all 12 plays)
- Test: `tests/drive.test.mjs`

**Interfaces:**
- Produces: `DRIVE[i].booth`, one short line in the producer's voice that names the target's jersey number and the depth or run/sack. Example for snap 8: `"Iso on 85 — he's going deep over the middle. Eli's in trouble first."`

- [ ] **Step 1: Write the failing test.** `test('booth names the real target', …)`: for every play, `p.booth` is a non-empty string under 90 characters and contains `String(p.target)`.
- [ ] **Step 2: Run it and confirm it fails.** Run `node --test tests/drive.test.mjs`. Expected: FAIL on `p.booth` undefined.
- [ ] **Step 3: Add the 12 lines,** true to each play's `desc`. For runs, sacks and scrambles, name the player in `target` (27, 10, 10).
- [ ] **Step 4: Run it and confirm it passes.** Run `node --test tests/`. Expected: all passing.
- [ ] **Step 5: Commit (regression):** `node --test tests/`.

### Task 4: The scouting phase and loadout-gated help

**Files:**
- Modify: `js/main.js`, `js/ui.js`, `index.html`
- Create: `tools/scout.mjs` (puppeteer check)

**Interfaces:**
- Consumes: Task 1 `newLoadout/toggle/has/CARDS/ENERGY_POOL`, Task 2 `tendencyFor`, Task 3 `p.booth`.
- Produces:
  - Phase order per snap: `'scout'` → `'pre'` → `'live'` → `'sheet'`. `beginPlay(i)` sets `G.phase = 'scout'` and `G.loadout = newLoadout()`. `G.t` doesn't advance in `'scout'`.
  - `readyToSnap()` sets phase `'pre'`, hides the panel and turns bought intel into chips.
  - `G.intel: Array<{ who: 'TENDENCY'|'BOOTH', text: string }>`, rendered first in the reads row.
  - Help gates: bullet time only if `has(G.loadout,'bullet')`. Auto-zoom (the live branch of `aimAssist`) only if `has(…,'zoom')`. The now cue only if `has(…,'now')`. The spot marker if `has(…,'spot') || G.reads.size >= 2`.
  - `UI.showScout({ play, loadout, tip, tendency, booth }, onToggle(id), onReady(), onBinder())` and `UI.hideScout()`. The panel is a `.cut` clipboard: 4 battery bars, a 2-column grid of 6 card buttons (at least 44px tall, disabled when `!canAfford && !owned`, gold when owned), the editor tip line on top, and a full-width `READY` button.
  - Help buys show as small icons in the film strip row via `UI.loadoutIcons(ids: string[])`.
  - Removed: `setAssist`, the ASSIST button in `speedRow`, `G.assistUsed`, the ASSISTED stamp and its credential text in `showMag`, `store.assist` checks, and the pre-snap branch of `aimAssist`.
  - The `__game` test hooks gain `ready()` and `buy(id)`.

- [ ] **Step 1: Write the failing check `tools/scout.mjs`.** Load `index.html?test=1`, set speed 1, click `#startBtn`, then assert in order:
  - (a) `G.phase === 'scout'`, and `G.t` doesn't change after `step(1/30, 60)`.
  - (b) `buy('booth')` leaves `G.loadout.left === 2`, and `#scout` shows the booth line.
  - (c) `ready()` gives phase `'pre'`, and the reads row contains `BOOTH`.
  - (d) Snap 1 standing at x −16 with nothing bought: `G.bt` stays 0 through the catch (Review Focus 1).
  - (e) Snap 2 with `buy('bullet')`, standing at the catch x: `G.bt > 0.5` near the catch. Snap 3 with no buy: `G.bt` stays 0 (Review Focus 3).
  - (f) In `'scout'`, click `#binderBtn`, then `#closeBin`: phase is still `'scout'`, `G.t` is unchanged, and `#scout` is visible (Review Focus 4).
  - (g) No page errors.
- [ ] **Step 2: Run it and confirm it fails.** Start the server with `(python3 -m http.server 8765 &)`, then run `node tools/scout.mjs`. Expected: assertion (a) fails, phase `'pre'`.
- [ ] **Step 3: Implement the phase, the panel and the gates** in `main.js`, `ui.js` and `index.html` to the interfaces above. Clicking a card calls `toggle`, then re-renders the panel. `tendencyFor(p).label` and `p.booth` become the chip text when those cards are owned. The binder button stays available in `'scout'`.
- [ ] **Step 4: Run it and confirm it passes.** Run `node tools/scout.mjs`. Expected: all checks pass, `errors []`.
- [ ] **Step 5: Commit (regression).** Update `tools/fit.mjs`, `tools/bot.mjs` and `tools/play.mjs` so they call `__game.ready()` (or click `#readyBtn`) after each `beginPlay`. In `fit.mjs`, add a check of the scouting panel's layout. Then run `node tools/fit.mjs && node tools/bot.mjs`. Expected: every screen `{"scroll":0,"overflow":[],"smallTargets":0}`, the bot reaches the magazine screen, and no errors.

### Task 5: Practice snap teaches the cards

**Files:**
- Modify: `js/main.js` (`TUT` steps, `tutorialTick`, `startTutorial`, `skipTutorial`)
- Modify: `tools/tut.mjs`

**Interfaces:**
- Consumes: Task 4 `'scout'` phase, `UI.showScout`, `readyToSnap()`.
- Produces: the practice snap opens in `'scout'` with coach step 1 `SCOUT FIRST`: "Spend energy on intel or help. Try the booth headset, then tap READY." The step completes when READY is tapped with at least one card owned. The existing jog, zoom, read, clock and frame steps follow. The practice snap's scouting step is free: the loadout starts with `left = 99`, shown as a full battery with a FREE label.

- [ ] **Step 1: Extend `tools/tut.mjs`.** After tapping `#tutBtn`, assert phase `'scout'` and that the coach title is `SCOUT FIRST`. Tap the booth card, then `#readyBtn`, and assert phase `'pre'`. The rest of the existing flow runs unchanged. Add a second run: tap `#tutBtn`, then `#skipTut` while in `'scout'`, and assert `G.tut === null`, `G.idx === 0`, `G.phase === 'scout'` and `store.tutorialDone === true` (Review Focus 5).
- [ ] **Step 2: Run it and confirm it fails.** Run `node tools/tut.mjs`. Expected: the coach-title assertion fails.
- [ ] **Step 3: Update the tutorial flow** to the interface above.
- [ ] **Step 4: Run it and confirm it passes.** Run `node tools/tut.mjs`. Expected: both runs pass, no errors.
- [ ] **Step 5: Commit (regression):** `node --test tests/ && node tools/scout.mjs && node tools/fit.mjs`.

### Task 6: Verify and publish

**Files:**
- Modify: `VERIFY-REPORT.markdown` (append a dated section)

- [ ] **Step 1: Run the full suite.** Run `node --test tests/ && node tools/scout.mjs && node tools/tut.mjs && node tools/fit.mjs && node tools/bot.mjs`. Expected: all pass, `errors []`.
- [ ] **Step 2: Take screenshots** of the scouting panel on snap 1 and snap 8 with booth plus bullet time bought. Check against `STYLE-BIBLE.markdown`: an ink-bordered cut panel, Rubik, gold for owned cards, no web-app chrome.
- [ ] **Step 3: Append the results** to `VERIFY-REPORT.markdown` with a VERDICT line.
- [ ] **Step 4: Publish** with `publish_files`: slug as in Global Constraints, `mode: "patch"`, `base_version` from `get_artifact`. Files: `index.html`, `js/main.js`, `js/ui.js`, `js/energy.js`, `data/drive.js`, `data/tendencies.js`.
