# Sideline Snap plays in landscape

## Why

Danny wants the game held sideways. A wide screen and a wide frame make it easier to keep the play in view, which is the same problem the framing-only change attacks ("too hard to track the action"). It's also how a real sideline shooter holds a camera.

## Goals

- Landscape only. Held upright, the game shows a "turn your phone sideways" screen (the reverse of today).
- Photos are wide 3:2 (Danny's choice), not 4:5.
- Every screen and the whole HUD fit a sideways phone (about 844×390, less in Safari with its bars) with no scrolling during play.

## Non-goals

- No change to controls. The framing-only change (`2026-12-17-live-framing-only-design.markdown`) is built first and carries over as is. A dedicated right-thumb shutter button was raised and left out.
- No portrait mode kept alongside.

## Approaches

1. **Wide 3:2 photos, HUD on the edges (picked).** The viewfinder takes most of the screen, and you see more of the play around the ball. Cost: the portrait magazine cover has to cut a slice out of a wide photo.
2. **Keep 4:5 photos in a landscape screen.** Less work, and the cover is untouched. But the viewfinder is a narrow box smaller than today's, which makes tracking harder.
3. **Support both orientations.** Twice the layouts to tune and check, for no gain Danny asked for.

## Design

- **Orientation.** Held upright, a full-screen "TURN YOUR PHONE SIDEWAYS" prompt shows. Where the browser allows (Android, full screen) the page asks to lock to landscape. iPhone can't lock, so it relies on the prompt.
- **Viewfinder.** 3:2, as large as fits between the HUD edges, centred. The photo render, the grading (thirds, framing checks, focus), the fly-to-slot animation and the thumbnails all use 3:2.
- **HUD** (`[ ]` = button or panel):

  ```
  [SCOREBUG][reads…]                      [film]
            ┌───────────────────────┐ zoom  [ □ ]
            │   3:2 viewfinder      │  ▮    [ □ ]
            └───────────────────────┘       [ □ ]
  [ mini-map ……… ][ SNAP bar ……… ]          [BIND]
  ```

  - Scorebug and read chips run along the top.
  - The mini-map and snap bar sit side by side along the bottom.
  - The film strip is a column of 5 slots down the right edge, with the binder button at its foot.
  - The zoom slider sits between the viewfinder and the film strip.
  - Coach and tip panels float on the left over the field.
  - Safe areas on the left and right (the notch) are respected.
- **Screens.** Title, scouting, results, cover and binder reflow into two columns or wide rows.
  - The results show the frames in one row.
  - The magazine cover stays portrait and sits beside the editor's notes. It is cut from the wide photo around the subject, not just the centre.
  - Scouting cards use a wider grid.
- **Checks.** Every browser check tool moves to an 844×390 touch phone. A new check covers the upright prompt.

## Left to the builder

- Exact sizes, margins and font sizes, as long as tap targets stay at least 44 px and nothing overlaps at 844×390 or 667×375.
- How the cover finds the subject (for example, store the subject's horizontal position with each frame).
- Whether the saved-photo and saved-cover images change size.
