// Motion aim: after the snap, the phone is the camera. Pure: no DOM, no three.js. Angles in radians.
const D = Math.PI / 180;

// deviceorientation (degrees: alpha about the vertical, beta tipping forward, gamma rolling) -> where the back camera points.
// W3C order: R = Rz(alpha) * Rx(beta) * Ry(gamma); the back camera looks along the phone's -z. World: x east, y north, z up.
export function orientToAim({ alpha, beta, gamma }) {
  const a = alpha * D, b = beta * D, g = gamma * D;
  // -z through Ry(g): (-sin g, 0, -cos g); through Rx(b): (x, y cos b - z sin b, y sin b + z cos b); through Rz(a)
  const x1 = -Math.sin(g), z1 = -Math.cos(g);
  const y2 = -z1 * Math.sin(b), z2 = z1 * Math.cos(b);
  const x3 = x1 * Math.cos(a) - y2 * Math.sin(a), y3 = x1 * Math.sin(a) + y2 * Math.cos(a);
  return { yaw: Math.atan2(x3, y3), pitch: Math.asin(Math.max(-1, Math.min(1, z2))) };
}

// the 1-euro filter (Casiez et al.): heavy smoothing when the hand is still, little lag when it moves
const lowpass = (cut, dt) => 1 / (1 + 1 / (2 * Math.PI * cut * dt));
export class OneEuro {
  constructor(minCut = 1.2, beta = 6, dCut = 1) { Object.assign(this, { minCut, beta, dCut, x: null, dx: 0, t: null }); }
  filter(v, t) {
    if (this.x === null) { this.x = v; this.t = t; return v; }
    const dt = Math.max(1e-4, t - this.t); this.t = t;
    const ad = lowpass(this.dCut, dt); this.dx += ad * ((v - this.x) / dt - this.dx);
    const a = lowpass(this.minCut + this.beta * Math.abs(this.dx), dt);
    this.x += a * (v - this.x); return this.x;
  }
}

const DEAD = 0.4 * D;   // a still hand's wobble: turns smaller than this are ignored (the aim trails by this much)
const soft = (d) => Math.sign(d) * Math.max(0, Math.abs(d) - DEAD);
// After the snap the phone owns the aim: the game reads how far you've turned since the neutral and points the lens that far.
export class MotionAim {
  constructor() { this.sens = 1; this.fy = new OneEuro(); this.fp = new OneEuro(); this.live = false; this.ref = null; this.yaw = 0; this.pitch = 0; this.lastRaw = null; }
  // feed one deviceorientation reading
  update(e, t) {
    if (e.alpha == null || e.beta == null || e.gamma == null) return;
    const a = orientToAim(e);
    // unwrap yaw so turning past north is smooth
    const raw = this.lastRaw === null ? a.yaw : this.lastRaw + Math.atan2(Math.sin(a.yaw - this.lastRaw), Math.cos(a.yaw - this.lastRaw));
    this.lastRaw = raw; this.live = true;
    this.yaw = this.fy.filter(raw, t); this.pitch = this.fp.filter(a.pitch, t);
    if (!this.ref) this.recenter();
  }
  recenter() { if (this.live) this.ref = { yaw: this.yaw, pitch: this.pitch }; }
  // how far you've turned since the neutral: yaw positive to the right, pitch positive up, scaled by sensitivity, no limit
  angles() {
    if (!this.live || !this.ref) return { yaw: 0, pitch: 0 };
    return { yaw: this.sens * soft(this.yaw - this.ref.yaw), pitch: this.sens * soft(this.pitch - this.ref.pitch) };
  }
}
