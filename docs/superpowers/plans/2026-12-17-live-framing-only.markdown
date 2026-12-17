# Live Play: Framing Only — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Once the ball is live the player only frames (drag) and shoots (tap): spot locked, zoom automatic, no pre-snap shots.

**Architecture:** All changes sit in the existing input handlers and camera code in `js/main.js`, the energy card list in `js/energy.js`, and the practice-snap copy. The existing assist auto-zoom (`aimAssist`, live branch) becomes unconditional during the live play; the AUTO-ZOOM card is removed. A new browser check pins the live locks.

**Tech Stack:** three.js r170 game, plain ES modules, `node --test`, puppeteer-core checks in `tools/` against `python3 -m http.server 8765`.

**Spec:** `docs/superpowers/specs/2026-12-17-live-framing-only-design.markdown`

## Global Constraints

- Work and commit directly on `master` (no branches); push to `origin master` after the final check run.
- Markdown files use the `.markdown` extension.
- "Live" means `G.phase === 'live'` (snap to whistle). Before the snap (`'pre'`) nothing changes except the tap no longer shoots.
- Practice-snap final coach step copy, exactly: title `FRAME AND SHOOT`, text `After the snap your spot is locked and the camera follows and zooms for you. Drag to frame; it holds. Tap to fire. The catch is the money shot.`
- Pre-snap tap banner copy, exactly: `WAIT FOR THE SNAP` (the banner the practice snap already uses).
- Remaining energy cards and costs, exactly: `{ tendency: 1, booth: 2, spot: 1, bullet: 2, now: 1 }`; pool stays 4.
- Quick-start free kit, exactly: `['booth', 'spot', 'bullet', 'now']`.
- Server for browser checks: `(python3 -m http.server 8765 >/tmp/http.log 2>&1 &); sleep 1; node tools/<x>.mjs` in one command.

## Review Focus

- Mini-map taps and lens-down drags before the snap must still jog: only the live play is locked. (Task 1, check (b))
- A live play where nobody holds the ball (pre-throw handoff gaps, loose ball) leaves zoom where it was, possibly under 1.5×: drag must still frame, never jog. (Task 1, check (d) forces zoom 1 in live)
- The test hook `__game.setZoom` must still win briefly over auto-zoom so existing film/bot tools keep framing what they ask for. (Task 2, check in `tools/scout.mjs` (h))
- Help icons on the film strip: with the AUTO-ZOOM icon gone the row must still sit clear of the snap bar. (Task 2, scout (i) keeps passing with `['spot','now']`)
- Practice snap still completes end to end: its early-tap guard and the new pre-snap guard must not double-banner or block the live shot. (Task 1, `tools/tut.mjs`)

---

### Task 1: Lock the live play to framing

**Files:**
- Modify: `js/main.js` (canvas `pointermove`/`pointerdown` handlers, `#zoom` slider handlers, `#map` handler, `placeCamera`, `handheld`, `capture`, `TUT` last entry)
- Create: `tools/live-lock-check.mjs`

**Interfaces:**
- Consumes: existing hooks `__game.start()`, `ready()`, `step(dt, n)`, `setZoom(z)`, `G` (`phase`, `s`, `sTarget`, `zoom`, `frameOff`, `frames`).
- Produces: `const liveLocked = () => G.phase === 'live'` in `js/main.js`, used by every input handler below.

- [ ] **Step 1: Write the failing browser check `tools/live-lock-check.mjs`** (same puppeteer boilerplate as `tools/handheld-check.mjs`; page `index.html?test=1`; normal start via `__game.start(); __game.ready()`). Checks, each `ok`/`FAIL` line:
  - (a) pre-snap tap at the viewfinder centre: `G.frames.length` stays 0 and the banner text includes `WAIT FOR THE SNAP`.
  - (b) pre-snap: a 60 px horizontal touch drag at zoom 1 changes `G.sTarget`; a tap on `#map` changes `G.sTarget`.
  - (c) live (step until `G.t > 0.5`): the same 60 px drag at zoom 1 leaves `G.sTarget` unchanged and changes `G.frameOff.x` by more than 0.1; a tap on `#map` leaves `G.sTarget` unchanged.
  - (d) live with `__game.setZoom(1)` then a drag: `G.frameOff.x` changes and the camera's look direction after `step(1/60, 5)` differs from before by more than 0.2° (framing applies under 1.5×).
  - (e) live: a pointer drag on `#zoom` and a two-finger pinch on the canvas leave `G.zoom` within 0.01 of its value before (sample `G.zoom` right before and right after the gesture, no game step between).
  - (f) live: a tap still adds one frame to `G.frames`.

- [ ] **Step 2: Run it, expect FAIL**
Run: `cd /home/claude/sideline-snap && (python3 -m http.server 8765 >/tmp/http.log 2>&1 &); sleep 1; node tools/live-lock-check.mjs`
Expected: `FAIL (a) ...` (the pre-snap tap still shoots).

- [ ] **Step 3: Implement in `js/main.js`**
  - `capture()`: if `G.phase === 'pre'` → `UI.banner('WAIT FOR THE SNAP')` and return (keep the existing tutorial guard; it becomes redundant for `pre`).
  - Canvas `pointermove`: when `liveLocked()`, a drag always edits `G.frameOff` (plus flick samples), at any zoom; never `G.sTarget`. Pinch: ignored when `liveLocked()`.
  - `#zoom` `pointerdown`/`pointermove`: no-op when `liveLocked()`. Add/remove class `locked` on `#zoom` as the phase enters/leaves live (style: `#zoom.locked{opacity:.35}` in `index.html`).
  - `#map` `pointerdown`: return when `liveLocked()`.
  - `placeCamera`: in the follow branch, apply `G.frameOff` whenever `G.phase === 'live'` (not only `lensUp`); keep the lens-down `tp += 0.05` only outside live.
  - `handheld`: the flick coast runs whenever `G.phase === 'live'` (drop the `G.zoom < 1.5` stop).
  - `TUT` last entry: the exact copy from Global Constraints.

- [ ] **Step 4: Run it, expect PASS**, then the regression checks
Run: the Step 2 command, then `node tools/tut.mjs`, `node tools/handheld-check.mjs`, `node tools/quick.mjs` (same server line).
Expected: `ok all` from live-lock-check; tut, handheld-check, quick end without `FAIL`.

- [ ] **Step 5: Commit**
`git add js/main.js index.html tools/live-lock-check.mjs && git commit -m "Live play: spot and zoom locked, drag frames at any zoom, no pre-snap shots"`

### Task 2: Auto-zoom for everyone; drop the AUTO-ZOOM card

**Files:**
- Modify: `js/energy.js` (`CARDS`), `js/main.js` (`placeCamera` aimAssist gate, `QUICK_KIT`, `loadoutIcons` list, `setZoom` hook), `tests/energy.test.mjs`, `tools/quick.mjs`, `tools/scout.mjs`

**Interfaces:**
- Consumes: `liveLocked()` from Task 1; `aimAssist(dt, p)` live branch (already zooms to frame `ballOwner()`, yields for 1200 ms after `G.zoomTouched`).
- Produces: nothing new.

- [ ] **Step 1: Update the tests first**
  - `tests/energy.test.mjs`: prices `deepEqual` to `{ tendency: 1, booth: 2, spot: 1, bullet: 2, now: 1 }`; add `assert.ok(!CARDS.some((c) => c.id === 'zoom'))`; the fresh-loadout test toggles `'now'` instead of `'zoom'`.
  - `tools/scout.mjs` (h): no `g.buy('zoom')`; title `(h) auto-zoom frames the play with no card, from lens 1x`; same `> 1.6` assertion. (i): buy `['spot','now']`.
  - `tools/quick.mjs`: kit list `['booth', 'spot', 'bullet', 'now']`, and assert `!r.kit.includes('zoom')`.

- [ ] **Step 2: Run them, expect FAIL**
Run: `node --test tests/energy.test.mjs` → FAIL on prices. `node tools/scout.mjs` (server line) → `FAIL (h)` (no auto-zoom without the card).

- [ ] **Step 3: Implement**
  - `js/energy.js`: remove the `zoom` card.
  - `js/main.js`: `aimAssist` runs in live for everyone (drop `has(G.loadout, 'zoom')`); `QUICK_KIT` per Global Constraints; `loadoutIcons` list `['spot', 'bullet', 'now']`; `setZoom` hook also sets `G.zoomTouched = performance.now()` so tools keep their zoom for a moment.

- [ ] **Step 4: Run, expect PASS**
Run: `node --test tests/*.mjs`, then `scout`, `quick`, `fit`, `bot`, `playback-check`, `live-lock-check` (server line).
Expected: all unit tests pass; scout `(h)` ok; bot's last row starts `[12,` with `td` and no `PAGEERROR`; the rest end without `FAIL`.

- [ ] **Step 5: Commit**
`git add js/energy.js js/main.js tests/energy.test.mjs tools/quick.mjs tools/scout.mjs && git commit -m "Auto-zoom for everyone during the play; AUTO-ZOOM card removed"`

### Finish

- [ ] Full run: `node --test tests/*.mjs`; `actor-check`, `contact-check`, `handheld-check`, `live-lock-check`, `quick`, `tut`, `scout`, `save`, `fit`, `bot`, `playback-check` — none prints `FAIL` or `PAGEERROR`.
- [ ] `git push origin master` (GitHub Pages copy) — controller.
- [ ] Update the Claude artifact with the changed shipped files (`js/main.js`, `js/energy.js`, `index.html`) — controller.
