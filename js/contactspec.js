// Contact spec per snap: which snaps end in a tackle or shove, who hits whom, and when.
// The bake (Task 6) reads this to know its window and launch times. Pure data, no three.js.
import { DRIVE } from '../data/drive.js';

// Every physics and muscle value the tackle uses. Flat on purpose: TUNING overrides merge shallowly.
export const TUNE_DEFAULT = {
  // World: heavier than real gravity for snappy, toy-like falls. Fixed physics step and record rate.
  gravity: -15,
  step: 1 / 480,
  recordHz: 120,
  // Turf contact (player body against the ground plane).
  turfFriction: 1.1,
  turfRestitution: 0.12,
  // Body-to-body contact. Soft stiffness and relaxation: bodies push, they do not interpenetrate.
  bodyFriction: 0.5,
  bodyRestitution: 0.02,
  bodyStiffness: 2e5,
  bodyRelaxation: 5,
  // Piece masses (kg).
  massTorso: 30,
  massHead: 6,
  massLeg: 10,
  massArm: 5,
  // Angular damping per piece: the torso keeps its spin, limbs shed it.
  angDampTorso: 0.3,
  angDampLimb: 0.55,
  // Handoff from the keyed clip to physics: scale the carried spin, cap the upward speed.
  spinTorso: 0.25,
  spinLimb: 0.45,
  vyCap: 0.8,
  // Scale on the carrier's and the tacklers' handoff velocity (1 = the run-in's own speed). Per-snap knobs for a player the
  // run-in brings into the hit faster than the fall can absorb.
  carrierCarry: 1,
  tacklerCarry: 1,
  // Joint cone limits (rad): swing cone and twist limit at the neck, shoulders and hips.
  coneNeckAngle: 0.55,
  coneNeckTwist: 0.4,
  coneShoulderAngle: 1.5,
  coneShoulderTwist: 0.6,
  coneHipAngle: 1.1,
  coneHipTwist: 0.3,
  // Muscle: each limb is pulled toward its pose by a spring. Natural frequency per group (Hz) and damping ratio.
  hzArm: 4.5,
  hzLeg: 3.5,
  hzHead: 3,
  muscleDamping: 0.8,
  // Muscle strength: full until tContact + fullUntil, then linear down to fadeTo over fadeTime.
  muscleFullUntil: 0.55,
  fadeTo: 0.3,
  fadeTime: 0.5,
};

// Per-snap overrides, keyed by snap index (0-based into DRIVE). One entry per filmed finding (Task 8).
export const TUNING = {
  // Snap 6, QB scramble tackled by NE96: Eli hits the spot at a full 9.5 yd/s sprint and the side-on hit could not stop him;
  // he rode over the tackler and ended 4.4 yd past the spot, where the pursuit converges on nobody. He gears down into the hit.
  5: { carrierCarry: 0.7 },
  // Snap 11, NE31 shoves NYG12 out of bounds: both reached the hit at a full run (tackler 9.5, carrier 5.9 yd/s), their feet
  // gripped the turf and both somersaulted onto their heads and stayed there; the carrier never went down. Both ease into the shove.
  10: { tacklerCarry: 0.6, carrierCarry: 0.5 },
};

function snapIndex(sim) {
  const i = DRIVE.indexOf(sim.p);
  return i >= 0 ? i : DRIVE.findIndex((q) => q.id === sim.p.id);
}

// Returns the contact spec for a built play, or null when the snap has no contact
// (no end, no tackler, or a touchdown).
export function contactSpec(sim) {
  const p = sim.p;
  if (!p.end || !p.tackler || p.td) return null;
  const tContact = p.end.t;
  const tacklerIds = [p.tackler, p.tackler2].filter((n) => n != null);
  const tacklers = tacklerIds.map((num, k) => ({ id: 'NE' + num, tLaunch: tContact - 0.18 + 0.08 * k }));
  const idx = snapIndex(sim);
  return {
    kind: p.oob ? 'shove' : 'tackle',
    carrier: sim.target.id,
    tacklers,
    tContact,
    tStart: tContact - 0.6,
    tHandoff: tContact - 0.12,
    tEnd: sim.tOver,
    tune: { ...TUNE_DEFAULT, ...(TUNING[idx] || {}) },
  };
}
