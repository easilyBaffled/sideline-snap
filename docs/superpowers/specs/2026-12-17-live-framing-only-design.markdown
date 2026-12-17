# Live play: framing only

**Status:** short design, for Danny's approval. 2026-12-17.

## Why

During a live play Danny was doing three jobs at once: tracking the action, picking his spot on the sideline, and framing and timing the shot. Motion aim added a fourth (his whole body) and "maxed out my mental RAM"; it was reverted. Real sideline shooters split those jobs in time: spot before the snap, gear tracks, attention on the moment. The game should too.

## Goals

- When the ball is live, the player has one job: **framing**. Drag nudges composition; tap shoots.
- Before the snap stays the thinking phase: scouting, reads, and **picking where to stand** (the bet).

## Non-goals

- Choosing who the camera follows (considered, dropped by Danny).
- Motion / gyro aim (reverted).
- New scouting tools.

## Anti-goals

- The camera fighting the player's framing.
- Losing the play because a control was taken away: if the player can't jog or zoom, the camera must keep the play in frame on its own.

## Decisions

1. **Your spot locks at the snap.** No jogging along the sideline once the ball is live (today a lens-down drag still jogs).
2. **Zoom is automatic during the play.** The existing auto-zoom (frames the ball's owner at a good size) becomes the default for everyone; the zoom slider and pinch do nothing while the ball is live. Manual zoom stays before the snap, for reading tells.
3. **Drag frames at any zoom during the play** (today framing only works with the lens up; lens down, a drag jogs).
4. **The follow-cam is unchanged:** it follows whoever has the ball, and keeps your framing nudge.
5. **The handheld feel stays:** flick coast, lens sway, lock clunk.
6. *(Claude's call)* **A tap before the snap no longer shoots.** No pre-snap photo can score, so those taps only burnt frames. The brackets still lock and reads still work.
7. *(Claude's call)* **The AUTO-ZOOM energy card goes away**, since everyone gets it now. Its energy goes back into the pool for the other cards; the quick-start free kit drops it.
8. *(Claude's call)* **The practice snap's last coach step** says the camera follows and zooms for you, and your thumb frames.

## Approaches considered

- **Lock and automate everything but framing** (chosen): the lightest live load that still leaves the player a craft.
- **Timing only** (camera frames for you, you just shoot): lightest of all, but Danny wants composition to stay his.
- **Framing plus choosing the subject before the snap:** dropped by Danny.

## Left to the builder

- Auto-zoom tuning if a snap frames too tight or too loose without manual zoom.
- Any HUD tweak to show the zoom slider is inactive during the play.
