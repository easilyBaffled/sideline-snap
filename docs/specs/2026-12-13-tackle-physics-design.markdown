# Tackle physics: keyed hits, simulated falls

Status: proposed, 2026-12-13. Throwaway spikes: `tools/spike-tackle.html` (keyed only) and `tools/spike-ragdoll.html` (hybrid with muscle).

## Intent

The players' contact moments look stiff and unnatural. Danny judged the keyed-only tackle "better" once it was smooth, and wanted physics after seeing the hybrid ("Hell yeah"). The goal: every tackle and hit in the drive plays like the muscled hybrid spike. The run-in and launch are designed, the hit and the fall are simulated, and a still photo of any frame reads clearly.

## Goals

- Every snap that ends in contact uses the hybrid: snaps 1, 4, 5, 6, 8, 9 and 11.
  - Keyed animation up to just before contact: the tackler sinks, cocks his arms and launches; the carrier keeps running.
  - About 0.12 s before contact, the players involved hand off to physics, inheriting the animation's momentum.
  - Muscle holds a brace pose (carrier) and a wrap pose (tackler) through the fall, then relaxes.
- Smooth motion: continuous curves, momentum carried through contact, a gradual hit-stop.
- The original Kenney figures and proportions, with their feet fixed so they stand on the turf.
- The same fall every time, at any speed-slider setting, in bullet time, and when a moment is re-rendered (the rival's shot).
- The grader, the rival's shot, the minimap and the ball all use where the bodies actually are.

## Non-goals

- Catches, swats, the throw and celebrations stay as they are. The catch gets its own keyed treatment later.
- No physics for anyone not in the contact. Everyone else keeps their clips.
- Downed players don't get up; the snap ends first.
- No new character models.

## Anti-goals (failure even if it "works")

- A pile that explodes, launches someone into the air, or slides out of frame.
- Limp, dead-looking ragdolls with flopping limbs.
- A different outcome on replay or at a different speed, so a photo can't be retaken.
- A visible pop at the handoff between animation and physics.
- Anyone sinking into the turf.

## Approaches considered

1. **Keyed only** (`spike-tackle.html`): timed clips with springs and squash. Fully controllable, but the falls are invented and read as cartoon flips.
2. **Live physics:** simulate the ragdoll each frame as the game runs. Natural falls, but it's stateful. A moment shown again at a different speed, scrubbed, or re-rendered for the rival can drift.
3. **Baked hybrid (chosen):** when a snap starts, run its contact sequence once (keyed run-in, handoff, physics with muscle) at fixed steps, and record each involved player's bone transforms at 120 Hz. Play reads from that recording. It gets natural falls, is identical every time at any speed, and is cheap at runtime. The cost is a short bake when the snap starts.

## Design

### Contact spec, per snap

Built from the existing play data (`data/drive.js`, `js/sim.js`): who carries, who tackles (one or two), the contact time (`end.t`), and the direction each is moving. A small per-snap tuning table can override launch speed, spin damping and pose targets where a snap needs it.

- **Snap 5 (two tacklers):** both tacklers launch, a beat apart, making a pile of three.
- **Snap 9 (sack):** the tackler drives through the QB from his side. The QB braces with the ball.
- **Snap 11 (out-of-bounds shove):** a lighter hit with no dive. The tackler drives with his arms, and the carrier is knocked down past the sideline.

### Keyed layer

The spike's curves become a small data-driven module: keyframes with smooth (Hermite) interpolation, springs for limbs and helmets, volume-preserving squash and stretch, and a hips pivot so bodies turn about their middle. Run-in speed comes from the sim's path, so momentum matches what the sim was doing.

### Physics layer

- **Library:** cannon-es, vendored (about 75 KB gzipped). Loaded only once a snap with contact starts.
- **Bodies:** seven pieces per player (helmet, chest, two arms, two legs) sized from each bone's own vertices, joined by cone joints with twist limits. A player's own pieces never collide; players collide with each other and the turf.
- **Handoff:** each piece starts with the velocity the animation gave it. Spin is damped and hop is capped so no one somersaults.
- **Muscle:** each limb is pulled toward a brace or wrap pose relative to the chest, at full strength until the landing, then easing to 30%.
- **Settling:** the post-landing barrel roll is damped. The helmet gets more grip, and once a body has settled its spin is bled off.
- **Stepping:** fixed steps of 1/480 s.

### Bake and playback

- **When:** at snap start, for that snap's contact window (from about 0.6 s before contact to the end of the snap).
- **Playback:** `poseAt(t)` uses the recording for involved players inside the window, interpolated between samples. Outside the window and for everyone else, nothing changes.
- **State:** `states[]` for baked players reports their chest x and z, and `die` once they're down, so the grader's player box, significance, the minimap and the rival use real positions.
- **Ball:** follows the carrier's chest during the window, so the ball check and the ball on screen agree.

### Camera

The game already follows the ball's owner with the lens up. No change, but it gets checked against the pile's slide on every contact snap.

### Tests

- The bake is deterministic: two bakes of a snap produce identical recordings.
- No body is below the turf (with a small tolerance) and no piece exceeds a speed limit.
- The pile ends within a few yards of the sim's end spot.
- Playback is identical at speed 0.3 and 1.0 and in bullet time.
- Grader positions match the baked bodies.
- The existing checks still pass: the full-drive bot, layout fit, tutorial, scouting and saving.
- Visual: film each contact snap and check it for pops, explosions and limbs through bodies.

## Builder's calls

These are marked as mine, for Danny to check:

- Snap 11 knocks the carrier down rather than keeping him on his feet.
- The ragdoll runs only for players in the contact.
- The hit star effect is left as it is. Shrinking or offsetting it so it doesn't cover the hit is a separate, small change if wanted.
- The bake runs when the snap starts. If it takes noticeably long on a phone, it moves to the scouting phase.
