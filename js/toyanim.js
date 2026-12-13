// Keyed toy-animation targets for the contact choreography. Pure functions of time; no three.js.
// Tackle curves are the tackler table L from tools/spike-tackle.html, re-timed so spike time 0.82 (launch)
// is tRel 0 and spike contact (T0 = 1.0) is tRel 0.18. Spike keys are kept in spike time and shifted here.
// The spike's vx/x channels are dropped: body travel comes from the sim path and physics, not Toy.
import { key } from './curves.js';

const T0 = 1.0, STOP = 0.07, LAUNCH = 0.82;
const shift = (keys) => keys.map(([t, v]) => [t - LAUNCH, v]);

const TACKLE = {
  w: [[0.55, 0], [0.74, 1], [3, 1]], // 0 until tRel -0.27, full by -0.08 (before the handoff's sink at -0.12 matters)
  lift: [[0.7, 0], [0.82, -0.3], [0.92, 0.12], [T0, 0.02], [T0 + 0.5, -0.3], [T0 + 0.6, -0.2], [T0 + 0.72, -0.3]],
  pitch: [[0.7, 0.15], [0.82, 0.55], [0.92, 1.35], [T0, 1.42], [T0 + 0.5, 1.5], [T0 + 0.75, 1.5]],
  sq: [[0.7, 1], [0.82, 0.84], [0.88, 1.16], [T0, 1.1], [T0 + STOP, 0.86], [T0 + 0.2, 1.02], [T0 + 0.5, 0.86], [T0 + 0.62, 1.03], [T0 + 0.75, 1]],
  alY: [[0.7, -0.4], [0.82, 0.9], [0.92, -1.5], [T0, -1.45], [T0 + 0.4, -1.35]],
  alZ: [[0.7, -0.9], [0.82, -0.3], [0.92, 0.25], [T0 + STOP, -0.15], [T0 + 0.4, -0.25]],
  arY: [[0.7, 0.4], [0.82, -0.9], [0.92, 1.5], [T0, 1.45], [T0 + 0.4, 1.35]],
  arZ: [[0.7, -0.9], [0.82, 0.3], [0.92, -0.25], [T0 + STOP, 0.15], [T0 + 0.4, 0.25]],
  ll: [[0.7, 0], [0.82, -0.7], [0.92, 0.5], [T0 + 0.3, 0.3]],
  lr: [[0.7, 0], [0.82, 0.4], [0.92, 1.25], [T0 + 0.3, 0.9]],
  head: [[0.82, 0], [0.92, -0.9], [T0 + STOP, -0.6], [T0 + 0.5, -1.1]],
};
const TACKLE_KEYS = Object.fromEntries(Object.entries(TACKLE).map(([c, k]) => [c, shift(k)]));

// Shove: a short, upright, two-handed push. Already in tRel (0 = start of the lean-in, contact at 0.18 like the tackle).
// Pitch leans from 0 to a 0.45 peak (stays under 0.6) and holds; lift never goes positive (a small sink, no leap);
// squash dips at the plant then rebounds; arms cock back (-0.12..0) then drive forward and hold, like the tackle's
// arm channels but shorter in range; legs and head follow lightly.
const SHOVE_KEYS = {
  w: [[-0.2, 0], [-0.08, 1], [1, 1]],
  pitch: [[-0.12, 0], [0, 0.15], [0.12, 0.45], [0.4, 0.42]],
  lift: [[-0.12, 0], [-0.02, -0.1], [0.12, -0.05], [0.4, -0.05]],
  sq: [[-0.12, 1], [-0.04, 0.9], [0.08, 1.06], [0.4, 1]],
  alY: [[-0.12, -0.4], [0, 0.6], [0.12, -1.2], [0.4, -1.15]],
  alZ: [[-0.12, -0.9], [0, -0.4], [0.12, -0.2], [0.4, -0.2]],
  arY: [[-0.12, 0.4], [0, -0.6], [0.12, 1.2], [0.4, 1.15]],
  arZ: [[-0.12, -0.9], [0, 0.2], [0.12, 0.2], [0.4, 0.2]],
  ll: [[-0.12, 0], [0.12, -0.25], [0.4, -0.2]],
  lr: [[-0.12, 0], [0.12, 0.5], [0.4, 0.4]],
  head: [[-0.12, 0], [0.12, -0.3], [0.4, -0.25]],
};

const CHANNELS = ['w', 'pitch', 'lift', 'sq', 'alY', 'alZ', 'arY', 'arZ', 'll', 'lr', 'head'];

// tRel = t - tLaunch for a tackler, t - tContact for the carrier.
export function toyTargets(role, kind, tRel) {
  const out = { w: 0, pitch: 0, lift: 0, sq: 1, alY: 0, alZ: 0, arY: 0, arZ: 0, ll: 0, lr: 0, head: 0 };
  if (role !== 'tackler') return out; // the carrier is untouched until the handoff
  const table = kind === 'shove' ? SHOVE_KEYS : TACKLE_KEYS;
  for (const c of CHANNELS) out[c] = key(table[c], tRel);
  out.w = Math.min(1, Math.max(0, out.w)); // Hermite can overshoot the 0..1 blend
  return out;
}
