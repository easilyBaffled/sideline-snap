# Landscape with Wide 3:2 Photos — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sideline Snap plays held sideways, with a wide 3:2 viewfinder and 3:2 photos, the HUD on the screen edges, and every screen reflowed for a short wide phone.

**Architecture:** Three steps that each leave the game working. First the photos and viewfinder turn 3:2 while the screen is still portrait (photo size, rival camera, grading output, cover crop, thumbnails). Then the play screen turns landscape: the rotate prompt flips, `layout()` places a 3:2 viewfinder between edge HUD columns, and every check tool moves to a sideways phone. Last, the overlay screens (title, scouting, results, file, review, magazine, binder, viewer) reflow, and `tools/fit.mjs` becomes a pass/fail check at three sideways sizes.

**Tech Stack:** three.js r170, plain ES modules, CSS in `index.html`, `node --test`, puppeteer-core checks in `tools/` against `python3 -m http.server 8765`.

**Spec:** `docs/superpowers/specs/2026-12-17-landscape-design.markdown`

## Global Constraints

- Work and commit directly on `master`; push to `origin master` after the final check run. Markdown files use `.markdown`.
- Photos: `PHOTO_W = 960`, `PHOTO_H = 640` (3:2). Viewfinder aspect `VF.w / VF.h = 1.5` (±0.01).
- Sideways phone sizes every layout check runs at: `844×390` (main), `667×375` (small), `812×340` (Safari with its bars showing). Tool default viewport: `{ width: 844, height: 390, isMobile: true, hasTouch: true }`.
- Viewfinder height at least `0.55 × innerHeight` at each of those sizes.
- Tap targets stay at least 44×44 px.
- Upright prompt copy, exactly: `TURN YOUR PHONE SIDEWAYS.<br>SIDELINE SNAP PLAYS IN LANDSCAPE.` It shows when `(orientation: portrait) and (max-width: 900px)`.
- Title "how it works" line for after the snap, exactly: `<b>After the snap:</b> your spot locks and the camera follows and zooms. Drag to frame, tap to shoot.`
- Safe areas: CSS variables `--sl: env(safe-area-inset-left, 0px)` and `--sr: env(safe-area-inset-right, 0px)` on `:root`, used by every edge-anchored HUD element and by `#screen`'s side padding. `layout()` reads them from the computed style of `document.documentElement`.
- Controls do not change (framing-only change stays as is).

## Review Focus

- Turning the phone upright and back in the middle of a play: the viewfinder, map canvas and film strip must re-fit with no errors, and the next tap must still shoot. (Task 2, check (h))
- A notch on the left or right edge: the scorebug, viewfinder and film strip must stay clear of it. (Task 2, check (g), simulated by setting `--sl` / `--sr`)
- The subject at the far left or right edge of a photo: the portrait cover crop must stay inside the photo and still contain him. (Task 1, `tests/crop.test.mjs`)
- The practice snap's coach panel on a short screen: it must not cover the viewfinder. (Task 2, check (i))
- Safari with its bars showing (812×340): the HUD and every screen must still fit without overlap or scrolling. (Task 2 check (e) and Task 3 `fit.mjs`, both run at 812×340)

---

### Task 1: Wide 3:2 photos and viewfinder (screen still portrait)

**Files:**
- Create: `js/crop.js`, `tests/crop.test.mjs`, `tools/landscape-check.mjs`
- Modify: `js/photo.js` (photo size; grading result), `js/main.js` (`layout()` viewfinder aspect; `rivalShot()` camera aspect and lead-room width), `js/ui.js` (`.thumb` users, `viewPhoto`, `showMag` cover, `coverImage`), `index.html` (`.thumb` aspect)

**Interfaces:**
- Produces: `coverCrop(cx: number, srcW: number, srcH: number, aspect = 0.8) -> { sx, sy, sw, sh }` in `js/crop.js` (pure, no DOM). `cx` is the subject's horizontal position in the photo in NDC (-1 left edge … 1 right edge). Returns a source rectangle of full height, width `srcH × aspect`, centred on the subject, clamped inside the photo.
- Produces: every grade result from `gradeFrame` carries `cx: number` (the featured subject's box mid x in NDC; `0` when nobody who matters is in the frame).
- Produces: `#vf` and `VF` are 3:2 from here on.

- [ ] **Step 1: Write the failing tests**
  - `tests/crop.test.mjs`:
    - `centred subject gives a centred 4:5 slice`: `coverCrop(0, 960, 640)` deep-equals `{ sx: 224, sy: 0, sw: 512, sh: 640 }`.
    - `subject at the left edge clamps to the left`: `coverCrop(-1, 960, 640).sx === 0`; at `cx = 1` → `sx === 448`.
    - `subject stays inside the slice`: for `cx` in `[-0.9, -0.5, 0, 0.5, 0.9]`, the subject's pixel x `(cx + 1) / 2 × 960` lies within `[sx, sx + sw]`.
  - `tools/landscape-check.mjs` (puppeteer boilerplate as in `tools/live-lock-check.mjs`; viewport `375×812` for this task only), checks:
    - (a) `__game.VF()` has `w / h` within 0.01 of 1.5.
    - (b) after going live and `__game.capture()`, the last frame's image decodes to `naturalWidth 960`, `naturalHeight 640`, and its `g.cx` is a finite number in `[-1.05, 1.05]`.
    - (c) `__game.rivalShot()` image decodes to 960×640.

- [ ] **Step 2: Run, expect FAIL**
Run: `node --test tests/crop.test.mjs` → fails (module missing). `(python3 -m http.server 8765 >/tmp/http.log 2>&1 &); sleep 1; node tools/landscape-check.mjs` → `FAIL (a)`.

- [ ] **Step 3: Implement**
  - `js/crop.js`: `coverCrop` as in Interfaces.
  - `js/photo.js`: `PHOTO_W = 960, PHOTO_H = 640`; add `cx` to each scored candidate and to the "nobody" fallback.
  - `js/main.js` `layout()`: viewfinder 3:2 (`vfH = vfW / 1.5`), still sized to fit the portrait HUD. `rivalShot()`: `photoCam.aspect = 1.5` and the frame width in the lead-room line uses `1.5`.
  - `index.html`: `.thumb` `aspect-ratio: 3/2`. `js/ui.js`: `viewPhoto` thumb 3:2 (width capped so its height fits `68vh`); the magazine cover keeps its portrait box and shows the photo with `object-position` from the cover frame's `g.cx` (`coverCrop` turned into a percentage); `coverImage` draws the `coverCrop` source rectangle into its 640×800 canvas.

- [ ] **Step 4: Run, expect PASS**, then regressions
Run: `node --test tests/*.mjs`; `landscape-check`, `bot`, `playback-check`, `scout`, `live-lock-check`, `save` (server line).
Expected: all unit tests pass; landscape-check `ok all`; bot's last row starts `[12,` with `td`; no `FAIL` or `PAGEERROR`.

- [ ] **Step 5: Commit**
`git add js/crop.js tests/crop.test.mjs tools/landscape-check.mjs js/photo.js js/main.js js/ui.js index.html && git commit -m "Wide 3:2 photos and viewfinder; cover crops around the subject"`

### Task 2: The play screen turns landscape

**Files:**
- Modify: `index.html` (HUD CSS, `#rotate` rule and copy, `--sl`/`--sr`), `js/main.js` (`layout()`, title PLAY handler), `js/ui.js` only if the film strip markup must change, every `tools/*.mjs` that sets a `375×812` viewport, `tools/landscape-check.mjs`

**Interfaces:**
- Consumes: 3:2 `VF` from Task 1.
- Produces: `layout()` places, with `sl`/`sr` the safe-area insets in px: scorebug + reads across the top; `#map` and `#snap` side by side along the bottom; `#film` as a vertical column of `FRAMES` slots on the right edge with `#binderBtn` at its foot; `#zoom` between the viewfinder and the film column; the viewfinder centred in the space left, 3:2, as large as fits.

- [ ] **Step 1: Write the failing checks** — switch `tools/landscape-check.mjs` to the 844×390 default and add:
  - (d) at `390×844` the `#rotate` element is displayed and its text is `TURN YOUR PHONE SIDEWAYS.SIDELINE SNAP PLAYS IN LANDSCAPE.` (textContent, `<br>` gone); at `844×390` it is not displayed.
  - (e) at each of 844×390, 667×375, 812×340, in the pre-snap phase after buying `booth` and `tendency`: `VF` is 3:2 and `VF.h ≥ 0.55 × innerHeight`; the boxes of `#bug`, `#reads` (each chip), `#snap`, `#map`, `#film`, `#binderBtn`, `#zoom` lie inside the viewport and none overlaps another or the `VF` rectangle (1 px tolerance); `#zoom`, `#map`, `#binderBtn` are at least 44 px in both directions.
  - (f) the five `#slotN` boxes are stacked top to bottom (`slot[i+1].top ≥ slot[i].bottom - 1`) and share a left edge within 2 px.
  - (g) with `document.documentElement.style.setProperty('--sl', '44px')` and `--sr` `44px`, then `dispatchEvent(new Event('resize'))`: `#bug` left ≥ 44, `VF.x ≥ 44`, `#film` right ≤ `innerWidth - 44`.
  - (h) during a live play: set the viewport to 390×844, then back to 844×390; `VF` is 3:2 and inside the viewport, the map canvas width matches its box, a tap at the `VF` centre adds one frame, no page errors.
  - (i) after `__game.tutorial()` with the coach panel showing, at 844×390 and 667×375: `#coach` does not overlap `VF`.
  - (k) with `screen.orientation.lock` replaced by a stub that records its argument and returns a rejected promise, a click on `#startBtn` calls it once with `'landscape'` and causes no page error.

- [ ] **Step 2: Run, expect FAIL**
Run: `node tools/landscape-check.mjs` (server line). Expected: `FAIL (d)`.

- [ ] **Step 3: Implement**
  - `index.html`: `--sl`/`--sr`; `#rotate` shows under the Global Constraints media rule with the exact copy; HUD CSS for the edge layout (top row, bottom row, right film column, zoom beside it); coach and tip panels anchored on the left, clear of the viewfinder (narrower, shorter text box is fine).
  - `js/main.js` `layout()`: compute the free middle area from the edge elements' measured boxes and the insets, then the largest centred 3:2 viewfinder; place `#zoom` beside it; size the map canvas from its box (width and height × dpr).
  - Title PLAY handler: before `startDrive(true)`, `screen.orientation?.lock?.('landscape')?.catch(() => {})` — no fullscreen request.
  - Every tool with `width: 375, height: 812` (or `width:375,height:812`) moves to 844×390; `tools/film.mjs`'s contact-sheet viewport (line 20) and the 720×900 spike tools stay.

- [ ] **Step 4: Run, expect PASS**, then regressions
Run: `landscape-check`, `live-lock-check`, `handheld-check`, `quick`, `tut`, `scout`, `bot`, `playback-check`, `actor-check`, `contact-check`, `save` (server line); `node --test tests/*.mjs`.
Expected: landscape-check `ok all`; the rest end without `FAIL`/`PAGEERROR`; bot's last row starts `[12,` with `td`.

- [ ] **Step 5: Commit**
`git add -A index.html js tools && git commit -m "Play screen in landscape: edge HUD, 3:2 viewfinder, upright prompt"`

### Task 3: Every screen fits a sideways phone

**Files:**
- Modify: `js/ui.js` (`showTitle`, `showScout`, `showSheet`, `showFile`, `showReview`, `showMag`, `showBinder`, `viewPhoto`), `index.html` (screen CSS), `tools/fit.mjs`

**Interfaces:**
- Consumes: `coverCrop` and `g.cx` from Task 1; `--sl`/`--sr` from Task 2.
- Produces: the magazine screen's cover box has id `magCover` and the YOU/RIVAL panel id `magScore`.

- [ ] **Step 1: Make `tools/fit.mjs` a pass/fail check**
  - Runs its whole screen walk once per size: 844×390, 667×375, 812×340.
  - Per screen: `FAIL <size> <screen> …` when page scroll > 0, any element overflows the viewport (elements inside an ancestor with `overflow: auto|scroll` are judged by that ancestor's box instead), or any tap target is under 44 px; exits 1 on the first failure or any page error; prints `ok all` at the end.
  - On the magazine screen: `#magCover` height / width within 0.05 of 1.25, and `#magScore`'s left ≥ `#magCover`'s right (side by side).
  - On the title: the "how it works" text contains `your spot locks and the camera follows and zooms. Drag to frame, tap to shoot.` and not `drag to aim`.

- [ ] **Step 2: Run, expect FAIL**
Run: `node tools/fit.mjs` (server line). Expected: a `FAIL 844x390 …` line (portrait-built screens overflow the short height).

- [ ] **Step 3: Implement** the reflow in `js/ui.js` and `index.html`, per the spec's Screens section: title in two columns (name and buttons | match card and how-it-works); the title copy line from Global Constraints; scouting cards in a wider grid; results sheet frames in one row; the file grid wide (6 across); review pairs side by side; magazine = portrait cover (`#magCover`, filled via Task 1's crop) beside a column with the other picks, `#magScore` and the buttons; binder list scrolls inside its own box; viewer photo 3:2 sized to the height.

- [ ] **Step 4: Run, expect PASS**, then regressions
Run: `fit`, `landscape-check`, `tut`, `quick`, `scout`, `save`, `bot` (server line); `node --test tests/*.mjs`.
Expected: fit `ok all`; the rest end without `FAIL`/`PAGEERROR`.

- [ ] **Step 5: Commit**
`git add js/ui.js index.html tools/fit.mjs && git commit -m "Every screen fits a sideways phone"`

### Finish

- [ ] Full run: `node --test tests/*.mjs`; `actor-check`, `contact-check`, `handheld-check`, `live-lock-check`, `landscape-check`, `quick`, `tut`, `scout`, `save`, `fit`, `bot`, `playback-check` — none prints `FAIL` or `PAGEERROR`.
- [ ] Look at screenshots at 844×390 of the title, pre-snap HUD, a live frame, the results sheet and the magazine (e.g. a short puppeteer script saving PNGs) and fix anything that reads badly.
- [ ] `git push origin master` (GitHub Pages copy) — controller.
- [ ] Update the Claude artifact with the changed shipped files (`index.html`, `js/*.js` that changed, new `js/crop.js`) — controller.
