# Verify report — Sideline Snap (final pass, run by hand: no game-verifier agent in this session)

Direction: cel-shaded. Orientation: portrait. Style bible: STYLE-BIBLE.markdown.

| Check | Result |
|---|---|
| (a) Art matches direction: flat fills, two-step toon ramp, ink outlines | PASS: screenshots of the pre-snap view, the zoomed view and photos |
| (b) Fonts: Rubik vendored, no banned faces | PASS |
| (c) No web-app chrome: no white rounded cards, tab bar or pill buttons | PASS: cut-corner ink/paper panels, gold slab buttons |
| (d) No banned tropes: gradients, glass, emoji, confetti-only wins | PASS |
| (e) Fits 375x812, no page scroll, on all 7 screens | PASS: tools/fit.mjs |
| (f) Tap targets 44px or more | PASS: 0 small targets |
| (g) One full round playable: 12 snaps, file, review, magazine, binder | PASS: tools/bot.mjs, no page errors |
| (h) Orientation: portrait, with a rotate prompt in landscape | PASS |
| (i) Assets vendored, no CDN fetches; 60 fps on a real phone | PARTIAL: vendored. About 570k triangles and 220 draw calls per frame, not measured on a phone |

Hosted check: the artifact viewer loaded every file, but WebGL was off in that check, so the 3D scene could not be shown there.

VERDICT: PASS (blocking a, c, e, g pass; phone frame rate untested)

## 2026-12-12 — Scouting energy

| Check | Result |
|---|---|
| Unit tests (energy rules, tendency data, booth lines) | PASS 7/7 (`node --test tests/*.mjs`) |
| Scouting step (frozen clock, buying, READY, card-gated bullet time, binder round trip) | PASS 7/7 (`tools/scout.mjs`) |
| Practice snap (scout first, READY waits for a card, full flow, SKIP mid-scouting) | PASS 7/7 (`tools/tut.mjs`) |
| Fits 375x812, tap targets 44px or more (title, scout, scout-bought, presnap, sheet, file, review, mag, binder) | PASS (`tools/fit.mjs`) |
| Full drive playable to the magazine | PASS (`tools/bot.mjs`) |
| Art direction: ink-bordered cut panel, Rubik, gold for owned cards, no web chrome | PASS (screenshots of snap 8 and practice panels) |

VERDICT: PASS, pending the final review
