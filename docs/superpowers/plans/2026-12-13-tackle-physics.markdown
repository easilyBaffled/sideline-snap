# Tackle Physics Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every snap that ends in contact plays as a keyed run-in and launch, then a muscled physics ragdoll for the hit and fall. Each snap's contact is baked once when the snap starts and played back identically at any speed.

**Architecture:** Five small pure modules: curve math, a contact spec per snap, keyed toy-animation targets, ragdoll physics on plain arrays, and the bake (the only part that touches three.js and the actors). `main.js` bakes during scouting and plays the recording back in `poseAt`. The physics core and curves are node-testable. The bake and its integration are checked in headless Chrome, like the existing tools.

**Tech Stack:** three.js r170 (vendored), cannon-es 0.20.0 (to vendor), node:test, puppeteer-core with headless Chrome (swiftshader).

**Spec:** `docs/specs/2026-12-13-tackle-physics-design.markdown`. Reference spikes: `tools/spike-tackle.html` (keyed curves and springs), `tools/spike-ragdoll.html` (handoff, ragdoll, muscle, all tuned values).

## Global Constraints

- Original Kenney figures and proportions; only the feet fix changes their look (lift the rig by `0.176 * (legS - 1) * SCALE`).
- Contact snaps: 1, 4, 5, 6, 8, 9, 11. No contact handling on 2, 3, 7, 10 or 12.
- Only players in the contact get physics; everyone else keeps their clips.
- Handoff at `tContact - 0.12`. Bake window: from `tContact - 0.6` to the end of the snap (the sim's `tOver`). Record at 120 Hz. Physics steps fixed at 1/480 s.
- Physics values (from the spike): gravity -15; turf friction 1.1, restitution 0.12; body-to-body friction 0.5, restitution 0.02, contact stiffness 2e5, relaxation 5. Masses: torso 30, head 6, legs 10, arms 5. Angular damping: torso 0.3, limbs 0.55. Handoff spin scaled by 0.25 (torso) and 0.45 (limbs); handoff vertical speed capped at 0.8. Cone joints (angle/twist): neck 0.55/0.4, shoulders 1.5/0.6, hips 1.1/0.3.
- Muscle: limb natural frequency arms 4.5 Hz, legs 3.5 Hz, head 3 Hz; damping ratio 0.8; full strength until `tContact + 0.55`, then linear to 0.3 over 0.5 s. Poses BRACE (carrier) and WRAP (tackler) exactly as in `spike-ragdoll.html`.
- A player's own pieces never collide with each other.
- Deterministic: the same snap gives the same recording every time, at any speed-slider setting and in bullet time.
- Docs use the `.markdown` extension. No git in this project: "checkpoint" means run the full suite and note it in the ledger.
- Test commands: `node --test tests/*.mjs` (node), and browser checks with the dev server started in the same command: `(python3 -m http.server 8765 >/tmp/http.log 2>&1 &); sleep 1; node tools/<check>.mjs`.

## Review Focus

1. Leaving a snap before its bake finishes (SKIP during scouting, or the drive ending) must not throw, and must not apply a stale bake to the next snap. Pinned in Task 7.
2. The tutorial's practice snap (snap 1) must bake and play like the real one. Pinned in Task 7.
3. Playing the same snap again (a second drive) must reuse or rebuild an identical recording. Pinned in Task 7.
4. Your rival's shot taken inside the contact window must use the baked bodies, not the script. Pinned in Task 7.
5. The bake must not stall a phone. It must take under 150 ms on desktop headless Chrome, and READY waits for it rather than playing unbaked. Pinned in Task 7.

---

### Task 1: Vendor cannon-es and the curve math

**Files:**
- Create: `vendor/cannon-es.js` (copy of cannon-es 0.20.0 `dist/cannon-es.js`; already staged at `tools/vendor/cannon-es.js`)
- Create: `js/curves.js`
- Test: `tests/curves.test.mjs`
- Modify: `assets/CREDITS.markdown` (add cannon-es, MIT)

**Interfaces:**
- Produces: `key(keys: Array<[t:number, v:number]>, t:number): number`, a cubic Hermite with Catmull-Rom tangents that is flat at the first and last key (copy the algorithm from `spike-tackle.html`). Also `class Spring { constructor(hz:number, damp:number, x0:number); step(target:number, dt:number): number; x:number; v:number }`, semi-implicit Euler as in the spike.

- [ ] **Step 1: Write the failing tests**

```js
test('key passes through every key and holds past the ends', () => { const K = [[0, 0], [1, 2], [2, -1]]; assert.equal(key(K, 1), 2); assert.equal(key(K, -5), 0); assert.equal(key(K, 9), -1); });
test('key has no velocity jump at an interior key', () => { const K = [[0, 0], [1, 2], [2, -1]], e = 1e-4;
  const vl = (key(K, 1) - key(K, 1 - e)) / e, vr = (key(K, 1 + e) - key(K, 1)) / e; assert.ok(Math.abs(vl - vr) < 0.01); });
test('spring overshoots then settles on its target', () => { const s = new Spring(5, 0.45, 0); let peak = 0;
  for (let i = 0; i < 480; i++) peak = Math.max(peak, s.step(1, 1 / 240)); assert.ok(peak > 1.05); assert.ok(Math.abs(s.x - 1) < 0.01); });
```

- [ ] **Step 2: Run and see them fail.** Run `node --test tests/curves.test.mjs`. Expected: FAIL, cannot find module `../js/curves.js`.
- [ ] **Step 3: Implement `js/curves.js`** and copy cannon-es into `vendor/`. Add one CREDITS line: cannon-es 0.20.0, MIT, pmndrs.
- [ ] **Step 4: Run.** `node --test tests/*.mjs`. Expected: all pass (the 7 existing tests plus 3 new).
- [ ] **Step 5: Checkpoint.**

### Task 2: Contact spec per snap

**Files:**
- Create: `js/contactspec.js`
- Test: `tests/contactspec.test.mjs`

**Interfaces:**
- Consumes: `buildPlay(p)` from `js/sim.js`: `sim.p`, `sim.target` (the ball carrier spec), `sim.by[teamNum]`, `sim.tOver`, and the play fields `tackler`, `tackler2`, `end.t`, `td`, `kind`, `oob`.
- Produces: `contactSpec(sim): ContactSpec | null`, where `ContactSpec = { kind: 'tackle' | 'shove', carrier: string /* actor id, e.g. 'NYG81' */, tacklers: Array<{ id: string, tLaunch: number }>, tContact: number, tStart: number /* tContact - 0.6 */, tHandoff: number /* tContact - 0.12 */, tEnd: number /* sim.tOver */, tune: Tune }`. Also `TUNE_DEFAULT: Tune` (all the physics and muscle values from Global Constraints) and `TUNING: { [snapIndex:number]: Partial<Tune> }` (empty to begin with; Task 8 fills it).
- Rules: a spec exists iff the play has `end` and a `tackler` and is not a `td`. `kind` is `'shove'` when `oob`. `tContact = end.t`. `tLaunch = tContact - 0.18` for the first tackler; a second tackler launches 0.08 s later.

- [ ] **Step 1: Write the failing tests**

```js
const spec = (i) => contactSpec(buildPlay(DRIVE[i]));
test('the seven contact snaps have a spec, the rest do not', () => {
  assert.deepEqual(DRIVE.map((p, i) => !!spec(i)), [true, false, false, true, true, true, false, true, true, false, true, false]); });
test('snap 5 has two tacklers, the second a beat later', () => { const s = spec(4); assert.equal(s.tacklers.length, 2); assert.ok(Math.abs(s.tacklers[1].tLaunch - s.tacklers[0].tLaunch - 0.08) < 1e-9); });
test('snap 11 is a shove, the rest are tackles', () => { assert.equal(spec(10).kind, 'shove'); assert.equal(spec(0).kind, 'tackle'); });
test('handoff and window times follow contact', () => { const s = spec(0); assert.equal(s.tContact, DRIVE[0].end.t); assert.ok(Math.abs(s.tHandoff - (s.tContact - 0.12)) < 1e-9); assert.ok(Math.abs(s.tStart - (s.tContact - 0.6)) < 1e-9); });
test('the carrier is the sim ball carrier and the sack spec carries the QB', () => { assert.equal(spec(8).carrier, 'NYG10'); assert.equal(spec(0).carrier, 'NYG81'); });
```

- [ ] **Step 2: Run and see them fail.** `node --test tests/contactspec.test.mjs`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `js/contactspec.js`.** Merge `TUNING[sim index]` over `TUNE_DEFAULT` into `tune`. The sim index comes from `DRIVE.indexOf(sim.p)`, falling back to matching `p.id`.
- [ ] **Step 4: Run.** `node --test tests/*.mjs`. Expected: all pass.
- [ ] **Step 5: Checkpoint.**

### Task 3: Ragdoll physics core (plain arrays, no three.js)

**Files:**
- Create: `js/ragdoll.js`
- Test: `tests/ragdoll.test.mjs`

**Interfaces:**
- Consumes: `CANNON` (passed in, so node imports `vendor/cannon-es.js` directly and the browser can lazy-load it); `Tune` from Task 2.
- Produces:
  - `makeWorld(CANNON, tune): World`
  - `addRagdoll(world, segs: Segs, group: 1|2|..., pose: 'BRACE'|'WRAP'|'NONE'): Ragdoll`. `Segs = { [part]: { pivot:[x,y,z], q:[x,y,z,w], center:[x,y,z], half:[x,y,z], v:[x,y,z], w:[x,y,z] } }` for parts `torso, head, arm-left, arm-right, leg-left, leg-right`. `head` is a sphere of radius `half[0]`. `torsoLocalQ:[x,y,z,w]` rides along in `segs.torso`: the torso bone's local rotation under the rig root, needed for leg muscle targets.
  - `stepWorld(world, dt: number, clock: number)`, which accumulates `dt` and runs fixed 1/480 steps, applying muscle before each.
  - `readRagdoll(r: Ragdoll): { [part]: { pivot:[x,y,z], q:[x,y,z,w] } }`, with each piece's pivot recovered from its body by the stored centre offset.
  - `POSES = { BRACE, WRAP }`: bone-local Euler triples copied from the spike.
- Settling (new, from the spec): the head sphere uses a higher-friction material (1.6 on turf). A body whose speed is under 0.6 and that has touched the turf at least 0.15 s earlier gets angular damping 0.95.

- [ ] **Step 1: Write the failing tests.** Two synthetic players: a T-pose stack (torso box at y 1.3, head sphere r 0.35 at y 2.0, arms boxes at x ±0.7, legs boxes at y 0.45 ±0.2). Player 1 moves +x at 5, player 2 moves -x at 7, 1.4 apart.

```js
test('same input, same fall', () => { assert.deepEqual(run(), run()); }); // run(): 1.5 s at dt 1/60, returns readRagdoll of both
test('nobody goes through the turf', () => { for (const f of runFrames()) for (const r of f) for (const p of Object.values(r)) assert.ok(p.pivot[1] > -0.12); });
test('no piece explodes', () => { for (const sp of runSpeeds().slice(3)) assert.ok(sp < 25, sp); }); // max piece speed per frame after the first 0.05 s
test('the pile ends near where it met', () => { const f = run(); assert.ok(Math.abs(f[0].torso.pivot[0]) < 3.5); });
test('muscle holds the wrap: arms stay forward of the chest at 0.3 s', () => { /* player 2 WRAP: arm direction · torso forward > 0.5 */ });
test('settled bodies stop rolling', () => { /* by 1.5 s every torso angular speed < 1 rad/s */ });
test('a player never collides with himself', () => { /* overlapping arm and leg of one ragdoll at start: no piece speed > 3 after 0.05 s with zero initial velocity */ });
```

- [ ] **Step 2: Run and see them fail.** `node --test tests/ragdoll.test.mjs`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `js/ragdoll.js`.** Port `toRagdoll`, `muscle` and the world setup from `spike-ragdoll.html`, on plain arrays. Each body is built at `center` with `q`; the joint pivot is the child's `pivot`, and its axis is the child's `center - pivot`, normalised. Collision filter: group bit per player; mask = turf | every other player's bit.
- [ ] **Step 4: Run.** `node --test tests/*.mjs`. Expected: all pass.
- [ ] **Step 5: Checkpoint.**

### Task 4: Keyed toy-animation targets

**Files:**
- Create: `js/toyanim.js`
- Test: `tests/toyanim.test.mjs`

**Interfaces:**
- Consumes: `key`, `Spring` (Task 1); `ContactSpec` (Task 2).
- Produces: `toyTargets(role: 'carrier'|'tackler', kind: 'tackle'|'shove', tRel: number): Toy`, where `tRel = t - tLaunch` for a tackler and `t - tContact` for the carrier, and `Toy = { w, pitch, lift, sq, alY, alZ, arY, arZ, ll, lr, head }` (radians, yards, squash factor).
  - **Tackler, tackle:** the curves from `spike-tackle.html` table `L`, re-timed so 0.82 becomes `tRel 0` (the sink starts at -0.12, the launch at 0, the arms cocked back at 0).
  - **Tackler, shove:** pitch peaks at 0.45 with no lift; arms drive forward.
  - **Carrier:** `w` stays 0. The carrier is untouched until the handoff.

- [ ] **Step 1: Write the failing tests**

```js
test('the tackler is flat in the air by contact', () => { assert.ok(toyTargets('tackler', 'tackle', 0.12).pitch >= 1.2); });
test('he sinks before he launches', () => { const a = toyTargets('tackler', 'tackle', -0.02); assert.ok(a.sq < 0.95 && a.lift < 0); });
test('a shove never dives', () => { for (let t = -0.3; t < 0.3; t += 0.01) assert.ok(toyTargets('tackler', 'shove', t).pitch <= 0.6); });
test('the carrier is not overridden before the handoff', () => { assert.equal(toyTargets('carrier', 'tackle', -0.2).w, 0); });
test('no channel jumps', () => { for (const k of ['pitch', 'lift', 'sq', 'alY', 'arY']) for (let t = -0.6; t < 0.2; t += 0.001)
  assert.ok(Math.abs(toyTargets('tackler', 'tackle', t + 0.001)[k] - toyTargets('tackler', 'tackle', t)[k]) < 0.05, k); });
```

- [ ] **Step 2: Run and see them fail.** Expected: FAIL, module not found.
- [ ] **Step 3: Implement `js/toyanim.js`.**
- [ ] **Step 4: Run.** `node --test tests/*.mjs`. Expected: all pass.
- [ ] **Step 5: Checkpoint.**

### Task 5: Actor: hips pivot, feet on the turf, toy and baked posing

**Files:**
- Modify: `js/actors.js`
- Create: `tools/actor-check.mjs` (browser check)

**Interfaces:**
- Consumes: `Toy` (Task 4).
- Produces on `Actor`:
  - `this.pivot` (THREE.Group at hips height 1.05, between `group` and `rig.root`); rig root at `y = -1.05 + feet fix`.
  - `applyToy(toy: Toy, springs: object, dt: number)`: blends the toy's targets over the current clip exactly as `poseFigure` does in the spike (springs keyed per channel name; `pitch`/`lift`/`sq` on the pivot).
  - `segments(): Segs` (Task 3's shape) for the current pose, from bone world matrices and bind-pose vertex boxes; the head uses the helmet bounds; `segs.torso.torsoLocalQ` is the torso bone's local quaternion. Velocities `v`/`w` are left zero here; the bake fills them from consecutive steps.
  - `applyBaked(frame: { root:{p:[x,y,z],q:[x,y,z,w]}, bones:{ [part]: [x,y,z,w] } })`: sets the rig root's world transform and each part's local quaternion, and moves the shadow under the torso.
  - `apply()` resets the pivot every frame, so non-contact players are unchanged apart from the feet fix.

- [ ] **Step 1: Write the failing browser check** `tools/actor-check.mjs`: in `index.html?test=1`, pose snap 1 at t 0.5 and assert every player's lowest skinned vertex is ≥ -0.03 (feet on the turf). Call `applyToy` with `pitch 1.4, lift 0.3` on one actor and assert its torso height falls between 0.9 and 1.6. Check that `segments()` returns 6 parts with positive half sizes. Expose test hooks `__game.actorFor(id)` and `__game.lowestPoint(id)`.
- [ ] **Step 2: Run and see it fail.** Expected: `feet below turf` (today they sit about 0.23 under) and missing methods.
- [ ] **Step 3: Implement** in `js/actors.js`.
- [ ] **Step 4: Run** `actor-check` (expected: all ok), then `bot`, `fit`, `tut`, `scout` and `save` (expected: as before, no page errors).
- [ ] **Step 5: Checkpoint.**

### Task 6: The bake

**Files:**
- Create: `js/contact.js`
- Create: `tools/contact-check.mjs` (browser check)

**Interfaces:**
- Consumes: Tasks 2 to 5; `evalActor`, `sim.ballAt` from `js/sim.js`; `actorFor` (passed in).
- Produces:
  - `bakeContact(sim, spec, actorFor, CANNON): Bake`. It steps from `spec.tStart` to `spec.tEnd` at 1/240: before the handoff it calls `actor.apply(evalActor(...))` and then `applyToy` for tacklers; at the handoff it builds ragdolls from `segments()` with velocities from the previous step; after that it steps physics. It records at 120 Hz.
  - `Bake = { t0, t1, hz: 120, ids: string[], frames: { [id]: Frame[] }, ball: Array<[x,y,z]>, downAt: { [id]: number } }`.
  - `sampleBake(bake, id, t): Frame | null`, interpolating linearly (slerp for quaternions) between samples; null outside `[t0, t1]` or for ids not in the bake.
  - `bakeState(bake, id, t): { x, z, down: boolean } | null`, giving torso x and z, and down once past `downAt`.
  - `bakeBall(bake, t): {x,y,z} | null`.
- The ball rides at the carrier's chest: torso local point `(0, 0.12, 0.16)`.
- `downAt` is when the torso first stays under 0.9 high for 0.1 s.
- The hit-stop is the same smooth clock dip as the spike, applied inside the bake (`rate(t)` around `tContact + 0.03`), so playback stays a plain lookup.

- [ ] **Step 1: Write the failing check** `tools/contact-check.mjs`. For each contact snap, bake twice and assert:
  - The two bakes are identical.
  - Every frame's lowest pivot is above -0.12.
  - The carrier's final torso is within 3.5 yd of the sim's end spot.
  - Every frame is within the camera's reach (|x| of the pile within 4 yd of the sim's end spot).
  - Bake time is under 150 ms.
  - Print per-snap timings.
- [ ] **Step 2: Run and see it fail.** Expected: `bakeContact` not defined.
- [ ] **Step 3: Implement `js/contact.js`.**
- [ ] **Step 4: Run** `contact-check`. Expected: every snap ok. Note any snap that fails the end-spot or camera-reach check for Task 8.
- [ ] **Step 5: Checkpoint.**

### Task 7: Play it in the game

**Files:**
- Modify: `js/main.js`
- Modify: `tools/contact-check.mjs` (playback cases)

**Interfaces:**
- Consumes: Task 6.
- Behaviour:
  - Boot starts `import('../vendor/cannon-es.js')` without awaiting it.
  - `beginPlay(i)` starts `prepareContact(i)`, which sets `G.bake` when done, tagged with the play index; a bake for a different index is ignored.
  - `readyToSnap` waits for a pending bake (the READY button shows "…" until it lands).
  - `poseAt(t)` uses `sampleBake` → `actor.applyBaked` for baked ids inside the window; `states[id]` takes x and z from `bakeState`, with `anim: 'die'` once down; `G.ball` comes from `bakeBall` when it isn't null.
  - New test hooks: `__game.bake()` returns the bake, and `__game.bakeReady()` returns a promise.

- [ ] **Step 1: Add failing playback cases** to `contact-check.mjs`:
  - Snap 1, stepped to `tContact + 0.3` at speed 1.0 and at speed 0.3: identical `states.NYG81` and `NE37`.
  - With bullet time bought: identical again.
  - `states.NYG81.x` equals `bakeState` x.
  - The rival shot taken at `tContact + 0.2` grades from baked positions (its `who` box centre within 0.5 yd of the baked torso).
  - Tutorial practice snap: a bake exists before the snap.
  - SKIP during scouting of snap 1, then snap 2: no page errors, and `G.bake` is null on snap 2.
  - Running snap 1 twice gives identical bakes.
- [ ] **Step 2: Run and see them fail.** Expected: `bake()` undefined; positions from the script.
- [ ] **Step 3: Implement** in `js/main.js`.
- [ ] **Step 4: Run** `contact-check`, then the full set (`bot`, `fit`, `tut`, `scout`, `save`) and `node --test tests/*.mjs`. Expected: everything passes, no page errors.
- [ ] **Step 5: Checkpoint.**

### Task 8: Tune every contact snap, then publish

**Files:**
- Modify: `js/contactspec.js` (`TUNING`)
- Use: `tools/film.mjs` (stills across a window) and `tools/film-spike.mjs`-style capture against the game for a 60 fps clip per snap

- [ ] **Step 1: Film each contact snap** (1, 4, 5, 6, 8, 9, 11) from the window start to `tContact + 1.2` at the rival's and your default spots. Look for explosions, a pile leaving the frame, limbs through bodies, a pop at the handoff, and the post-landing roll.
- [ ] **Step 2: Fix each finding with a `TUNING` entry** (launch speed, spin scale, muscle pose or strength) and a re-run of `contact-check` for that snap. Expected: the snap's check stays ok and the film is clean.
- [ ] **Step 3: Full verification.** `node --test tests/*.mjs`, then `contact-check`, `actor-check`, `bot`, `fit`, `tut`, `scout` and `save`. Expected: all pass. Record the bake time per snap.
- [ ] **Step 4: Publish** the changed files to the artifact (`vendor/cannon-es.js`, `js/curves.js`, `js/contactspec.js`, `js/ragdoll.js`, `js/toyanim.js`, `js/contact.js`, `js/actors.js`, `js/main.js`, `assets/CREDITS.md`) and send Danny a 60 fps clip of two contact snaps.
