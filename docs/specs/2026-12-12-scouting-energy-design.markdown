# Scouting energy — design (short)

## Intent
Scouting fought the snap clock: reading tells, jogging and framing all at once was too much for one thumb.
Make it turn-based for now: a frozen scouting step before each snap, paid for with a per-play energy budget that
also buys in-play help. Danny's calls are marked (Danny); the rest are proposals he approved by picking this approach.

## Goals
- Before each snap, the clock is frozen until you tap READY (Danny: turn-based, before the timer).
- One energy pool per play, split between scouting and in-play help (Danny), bought before the snap as a loadout (Danny).
- New scouting sources: the tendency card and a headset call from the producer/director booth (Danny).

## Non-goals
- No scouting inside the 3D scene (approach 2), and no random hands of scouting cards (approach 3).
- No carry-over of energy between snaps, and no drive-wide budget.
- No change to the follow camera, the magnetic reticle or the live checks. They stay free: they're the camera itself.

## Anti-goals (a failure even if it works)
- A scouting step that slows every snap to a crawl. It must be a few taps, then READY.
- Energy that doesn't matter: if you could always afford everything, the choice is fake.

## The step, as you meet it
After the whistle, the field freezes and a clipboard panel slides up, showing 4 energy bars styled as camera battery. The cards to buy:

| Card | Cost | What you get |
|---|---|---|
| Tendency card | 1 | Real 2007 Giants numbers for this down, distance and formation, e.g. "3rd & 5, shotgun: pass 82% · right 58% · short 70%". A lean, not a promise. |
| Booth headset | 2 | The producer in your ear names the target and depth: "Iso on 85, he's going deep." Near-certain. |
| Stand-here marker | 1 | The editor's spot (gold marker plus mini-map diamond), shown right away. Reading two tells still earns it free. |
| Bullet time | 2 | Bullet time for this play when the ball comes near you. It no longer triggers for free. |
| Auto-zoom | 1 | Zoom frames the ball's owner during the play. |
| "Now" flash | 1 | The brackets flash at the catch, hit or sack. |

Scouting buys land as chips in the reads row; help buys show as small icons on the film strip. Tap a card again to refund it before READY.
READY starts the normal snap clock. Lens tells stay free but can only be read once the clock runs (Danny accepted).

## Removed
- The ASSIST toggle and the ASSISTED stamp. Spending energy is fair play, so nothing gets stamped. Credentials count every drive.
- Pre-snap sticky aim is gone; the magnetic reticle covers it.

## Kept
- The speed slider, the editor tip (now shown on the scouting panel), the binder auto-reveals and the practice snap.
- The practice snap gives a free scouting step that explains the cards first.

## Builder's calls (Claude)
- Tendency numbers are computed at build time from nflverse play_by_play_2007, Giants offense, 2007 season plus playoffs.
  Buckets: down (1st/2nd/3rd/4th), distance (short ≤3 / medium 4–7 / long 8+) and shotgun. A bucket with fewer than 15
  plays falls back to down only. Saved to data/tendencies.js, part of the swappable data layer.
- Booth lines are written per snap in data/drive.js, true to the real play.
- Prices and the pool of 4 live in one table so they're easy to tune.
- The test tools learn to tap READY.
