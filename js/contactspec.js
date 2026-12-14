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
  // The helmet grips the turf harder than the body, so a landed player stops sliding on his head.
  headTurfFriction: 1.6,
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
  // The carrier's and the tacklers' speed at the handoff as a share of the run-in's (1 = unchanged), eased in over the last 0.1 s
  // of the run-in. Per-snap knobs for a player the run-in brings into the hit faster than the fall can absorb.
  carrierCarry: 1,
  tacklerCarry: 1,
  // Cap on the tackler's keyed dive pitch (rad; the tackle clip leans to 1.5). Infinity keeps the clip's own dive.
  pitchCap: Infinity,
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
  // Snap 1, NE37 dives on NYG81 at 10 yd/s: the keyed dive leaves him pitched past horizontal and nose first, the helmet and hands grip the
  // turf, and he pivots over his head into a headstand with his legs up for 0.8 s. A shallower dive (0.8 rad at the handoff) and a turf that lets
  // him skid put him down on his chest. The turf value is empirical: the engine clamps friction per step, so it takes about 0.006 (not the
  // 1.1 default) to skid without a headstand. The skid carries him on, so he also eases into the hit (tacklerCarry) and stops near the spot.
  0: { pitchCap: 0.8, turfFriction: 0.006, tacklerCarry: 0.7 },
  // Snap 4, NE37 dives on NYG81 from the far sideline: the same headstand (0.6 s). The dive tops out at 0.75 rad and the turf lets him skid a little (0.01, empirical: 0.02 and up is a headstand again).
  3: { pitchCap: 0.75, turfFriction: 0.01 },
  // Snap 6, QB scramble tackled by NE96: Eli hits the spot at a full 9.5 yd/s sprint and the side-on hit could not stop him;
  // he rode over the tackler and ended 4.4 yd past the spot, where the pursuit converges on nobody. He gears down into the hit.
  5: { carrierCarry: 0.7 },
  // Snap 11, NE31 shoves NYG12 out of bounds: both reached the hit at a full run (tackler 9.5, carrier 5.9 yd/s), their feet
  // gripped the turf and both somersaulted onto their heads and stayed there; the carrier never went down. Both ease into the shove
  // (the carry eases over the last 0.1 s of the run-in, so the speed physics takes is the speed they had just before).
  10: { tacklerCarry: 0.45, carrierCarry: 0.5 },
};

function indexOfPlay(p) {
  const i = DRIVE.indexOf(p);
  return i >= 0 ? i : DRIVE.findIndex((q) => q.id === p.id);
}
const snapIndex = (sim) => indexOfPlay(sim.p);

// How far from the sim's end spot the bake leaves a torso after contact (yd, measured with tools/contact-check.mjs, rounded up), by snap
// index. Only the snaps whose pile spreads past the common stop radius are listed; contact-check fails when a measured reach is over its entry.
export const PILE_REACH = { 0: 4.2, 3: 6.7, 5: 3.2 };
const PILE_STOP_MIN = 4.5, PILE_MARGIN = 1.5;
// The radius around the end spot outside which every pursuer who is not in the bake stops (the sim reads this).
export const pileStop = (p) => Math.max(PILE_STOP_MIN, (PILE_REACH[indexOfPlay(p)] || 0) + PILE_MARGIN);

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
