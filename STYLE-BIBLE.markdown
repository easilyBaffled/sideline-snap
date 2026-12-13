# Sideline Snap — Style Bible

1. **Direction:** Cel-shaded (`cel-shaded`). References: The Legend of Zelda: The Wind Waker, Hi-Fi Rush, Jet Set Radio.
2. **Palette (cap: 14 scene colors + 2 per team from data, each team color gets one shadow step ~25% darker, shifted blue):** turf `#3f9b4a` / turf shadow `#2c6e45`, field paint `#f4f1e6`, sky `#7cc6ef` / sky band `#4f9fd8`, stands `#3a3f6b` / stands shadow `#262a4f`, skin `#f1c7a1` `#c98e62` `#7a4b2c`, ink `#1b1a2e`, editor highlight `#ffd23f` (also goalposts), rival marker `#e8453c`, paper `#fbf3e2`, ball `#8a4a24`, crowd hair `#3a2a22`. No pure white or black in the scene.
3. **Outline:** Inverted hull, ink `#1b1a2e`. Silhouettes 3 px, interior lines 2 px at 375 px width. Scales with the camera, not the screen.
4. **Shading:** Two-step toon (light, shadow). Thin rim light on the lit edge. One hard white specular dot on helmets and visors. No soft gradients.
5. **Camera and orientation:** First-person through a telephoto lens. Perspective FOV ~50° wide to ~6° at full zoom (real FOV narrowing, no digital crop). Portrait.
6. **Grid:** No grid.
7. **UI font:** Rubik, vendored (800 for labels and numerals, 600 for body), 2 px ink outline on labels over the scene. Body 14 px minimum. Grade numerals oversized. Banned: Bangers, Permanent Marker, Space Grotesk.
8. **UI chrome:** The viewfinder is the HUD: frame lines, focus brackets, a 5-slot film strip along the bottom. Panels have a flat fill, a 3 px ink border and diagonal-cut corners. Buttons squash on press. The payoff screen is a fictional magazine spread on paper `#fbf3e2`. No white rounded cards, no tab bar, no pill buttons.
9. **Juice (high):** (a) Shutter blackout of 40 ms plus a click, and the thumbnail slides into the film strip. (b) Impact frames with smear, speed lines and impact stars that are baked into the captured photo (flavor only, not graded). (c) Sideline run-over: big shake plus a tilted frame.
10. **Post FX:** Live view has none beyond the outlines. The captured photo is re-rendered offscreen at high resolution with bokeh depth of field and a light vignette. No bloom. Framing must match the live view exactly.
