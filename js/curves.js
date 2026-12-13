// Keyed curves and springs for the tackle choreography. Ported from tools/spike-tackle.html.

// Cubic Hermite through [t, v] keys with Catmull-Rom tangents. Flat at the first and last key; holds outside the range.
export function key(keys, t) {
  const n = keys.length;
  if (t <= keys[0][0]) return keys[0][1];
  if (t >= keys[n - 1][0]) return keys[n - 1][1];
  let i = 1; while (t > keys[i][0]) i++;
  const [t0, v0] = keys[i - 1], [t1, v1] = keys[i], h = t1 - t0, u = (t - t0) / h;
  const slope = (j) => (j <= 0 || j >= n - 1 ? 0 : (keys[j + 1][1] - keys[j - 1][1]) / (keys[j + 1][0] - keys[j - 1][0])); // ends start and finish at rest
  const m0 = slope(i - 1) * h, m1 = slope(i) * h, u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * v0 + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * v1 + (u3 - u2) * m1;
}

// A spring that chases its target with overshoot (semi-implicit Euler). The secondary motion that keeps stiff limbs alive.
export class Spring {
  constructor(hz, damp, x0) {
    this.w = 2 * Math.PI * hz;
    this.damp = damp;
    this.x = x0;
    this.v = 0;
  }
  step(target, dt) {
    const w = this.w;
    this.v += (-w * w * (this.x - target) - 2 * this.damp * w * this.v) * dt;
    this.x += this.v * dt;
    return this.x;
  }
}
