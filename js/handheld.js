// Handheld feel for the lens: flick momentum, a slight sway on a long lens, and a settle when the reticle locks. Pure functions,
// no three.js: framing offsets are in viewfinder half-widths (the same units as G.frameOff), angles in radians.
import { Spring } from './curves.js';

const FLICK_WINDOW = 0.08; // seconds of drag that set the flick
const COAST_TAU = 0.08;    // seconds for the flick to lose about two thirds of its speed: it glides about as far as its last 80 ms
const MAX_FLICK = 2.8;      // framing units a second: a wild swipe glides at most about a quarter of the frame

// samples: [{ t, x, y }] of the framing offset while dragging; now: release time
export function dragVelocity(samples, now) {
  const recent = samples.filter((s) => now - s.t <= FLICK_WINDOW + 1e-9);
  if (recent.length < 2) return { x: 0, y: 0 };
  const a = recent[0], b = recent[recent.length - 1], span = Math.max(FLICK_WINDOW, b.t - a.t);
  const v = { x: (b.x - a.x) / span, y: (b.y - a.y) / span }, n = Math.hypot(v.x, v.y);
  return n > MAX_FLICK ? { x: v.x * MAX_FLICK / n, y: v.y * MAX_FLICK / n } : v;
}

// one step of coasting after a flick; lim: the framing limits. Hitting a limit stops that axis dead.
export function coast(off, v, dt, lim) {
  const k = Math.exp(-dt / COAST_TAU), o = { x: off.x + v.x * dt, y: off.y + v.y * dt }, nv = { x: v.x * k, y: v.y * k };
  for (const ax of ['x', 'y']) if (Math.abs(o[ax]) >= lim[ax]) { o[ax] = Math.sign(o[ax]) * lim[ax]; nv[ax] = 0; }
  return { off: o, v: nv };
}

// a hand-held long lens breathes: a slow sum of sines, a fraction of the view that grows with the lens. vf: vertical fov in radians.
const SWAY = [[0.55, 0.23, 0], [0.3, 0.41, 1.7], [0.15, 0.71, 4.1]];
export function sway(t, zoom, vf, reduced = false) {
  if (reduced || zoom < 1.5) return { yaw: 0, pitch: 0 };
  const amp = vf * (0.003 + 0.005 * Math.min(1, Math.max(0, (zoom - 1.5) / 4.5)));
  let yaw = 0, pitch = 0;
  for (const [w, f, ph] of SWAY) { yaw += w * Math.sin(2 * Math.PI * f * t + ph); pitch += w * Math.sin(2 * Math.PI * f * 1.13 * t + ph * 1.9 + 0.6); }
  return { yaw: amp * yaw, pitch: amp * pitch * 0.7 };
}

// the clunk of a lens finding focus: kick toward the new lock, overshoot once, settle
const SETTLE_HZ = 4, SETTLE_DAMP = 0.42;
export class Settle {
  constructor() { this.sx = new Spring(SETTLE_HZ, SETTLE_DAMP, 0); this.sy = new Spring(SETTLE_HZ, SETTLE_DAMP, 0); }
  // dir: direction toward the new lock (normalized here); size: how far the peak goes, in framing units
  kick(dx, dy, size) {
    const n = Math.hypot(dx, dy) || 1, v = size * this.sx.w * 1.25;
    this.sx.v += (dx / n) * v; this.sy.v += (dy / n) * v;
  }
  step(dt) {
    const n = Math.max(1, Math.ceil(dt / (1 / 240))), h = dt / n;
    for (let i = 0; i < n; i++) { this.sx.step(0, h); this.sy.step(0, h); }
    return { x: this.sx.x, y: this.sy.x };
  }
}
