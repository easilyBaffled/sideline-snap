// Deterministic play simulation: every actor and the ball are pure functions of time t (seconds after snap).
// That lets the game re-pose the whole field at any moment (for the rival's photo, replays and grading).
import { ROSTER } from '../data/teams.js';
import { pileStop } from './contactspec.js';

const F_OFF = Math.PI / 2, F_DEF = -Math.PI / 2, F_SIDE = Math.PI;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const LOOP = new Set(['idle', 'walk', 'sprint', 'holding-both', 'crouch']);
export const isLoop = (a) => LOOP.has(a);

export function evalKf(kf, t) {
  if (t <= kf[0].t) return { x: kf[0].x, z: kf[0].z, i: 0 };
  for (let i = 0; i < kf.length - 1; i++) {
    const a = kf[i], b = kf[i + 1];
    if (t < b.t) { const k = (t - a.t) / Math.max(1e-6, b.t - a.t); return { x: lerp(a.x, b.x, k), z: lerp(a.z, b.z, k), i }; }
  }
  const l = kf[kf.length - 1]; return { x: l.x, z: l.z, i: kf.length - 1 };
}

function finalize(a) {
  a.kf.sort((p, q) => p.t - q.t);
  for (let i = 0; i < a.kf.length; i++) if (a.kf[i].a === 'AUTO') a.kf[i].a = (a.kf[i + 1] || a.kf[0]).a;
  // A leg that goes (almost) nowhere is not a sprint: he stands until the next keyframe instead of running on the spot (arrivals, the rushers' settle).
  for (let i = a.kf.length - 2; i >= 0; i--) { const k = a.kf[i], n = a.kf[i + 1]; if (k.a === 'sprint' && Math.hypot(n.x - k.x, n.z - k.z) < 0.5 * (n.t - k.t)) k.a = 'idle'; }
  let lastF = a.face0, runStart = a.kf[0].t;
  const fx = Math.sin(a.face0), fz = Math.cos(a.face0);
  for (let i = 0; i < a.kf.length; i++) {
    const k = a.kf[i], n = a.kf[i + 1];
    if (k.f !== undefined) lastF = k.f;
    else if (n) {
      const dx = n.x - k.x, dz = n.z - k.z, d = Math.hypot(dx, dz);
      if (d > 0.25) {
        const back = (dx * fx + dz * fz) / d < -0.3 && d < 3.5 && a.role !== 'WR';
        lastF = back ? a.face0 : Math.atan2(dx, dz);
      }
    }
    k.F = lastF;
    if (i > 0 && a.kf[i - 1].a !== k.a) runStart = k.t;
    k.s = runStart;
  }
}

const HIT_RUN = 9; // yd/s: the fastest a tackler closes on the carrier

export function evalActor(a, t) {
  const p = evalKf(a.kf, t), k = a.kf[p.i];
  return { x: p.x, z: p.z, f: k.F, anim: k.a, animT: Math.max(0, t - k.s), pre: t < 0.12 };
}

export function buildPlay(p) {
  const x0 = 50 - p.yl, zb = p.zb;
  const actors = [], by = {};
  const add = (team, num, role, x, z, face) => {
    const a = { id: team + num, team, num, role, name: (ROSTER[team] || {})[num] || '', kf: [], face0: face,
      big: role === 'OL' || role === 'DL', lean: 0, look: 0, tall: false, x, z };
    a.kf.push({ t: -30, x, z, a: role === 'OL' || role === 'DL' ? 'crouch' : 'idle', f: face });
    a.kf.push({ t: 0, x, z, a: 'AUTO' });
    actors.push(a); by[a.id] = a; return a;
  };
  const K = (a, t, x, z, anim, f) => a.kf.push({ t, x, z, a: anim, f });
  const O = (n) => by['NYG' + n], D = (n) => by['NE' + n];
  const off = p.off;
  const passPlay = ['catch', 'inc', 'scramble', 'sack'].includes(p.kind);
  const tc = p.catch ? p.catch.t : (p.end ? p.end.t : 2);
  const endT = p.end ? p.end.t : tc + 0.5;
  const endX = p.end ? x0 + p.end.dx : x0 + p.catch.dx, endZ = p.end ? p.end.z : p.catch.z;

  // ---------- offense alignment ----------
  const olNums = [66, 69, 60, 76, 67], olZ = [-2.6, -1.3, 0, 1.3, 2.6];
  olNums.forEach((n, i) => add('NYG', n, 'OL', x0 - (i === 2 ? 0.55 : 0.85), zb + olZ[i], F_OFF));
  const qbX = p.shotgun ? x0 - 5 : x0 - 1.2;
  const qb = add('NYG', 10, 'QB', qbX, zb, F_OFF);
  const [rbN, rbZ, rbD] = off.rb;
  const rb = add('NYG', rbN, 'RB', p.shotgun ? x0 - 5 : x0 - (rbD || 6.5), zb + rbZ, F_OFF);
  const te = add('NYG', off.te[0], 'TE', x0 - 0.9, zb + off.te[1], F_OFF);
  const wrs = off.wr.map(([n, z]) => add('NYG', n, 'WR', x0 - 1.0, z, F_OFF));
  const slot = add('NYG', off.slot[0], 'WR', x0 - 1.6, off.slot[1], F_OFF);
  const allWR = [...wrs, slot];

  // ---------- defense alignment ----------
  const dl = [[94, -3.6], [75, -0.9], [93, p.id === 8 ? 0 : 0.9], [97, 3.6]];
  dl.forEach(([n, z]) => add('NE', n, 'DL', x0 + 1.0, zb + z, F_DEF));
  if (p.id === 8) D(75).z = D(75).kf[0].z = zb - 1.6;
  const t96 = p.wide96 ? add('NE', 96, 'DL', x0 + 1.0, zb + p.wide96, F_DEF) : add('NE', 96, 'LB', x0 + 4.5, zb + 2.5, F_DEF);
  add('NE', 50, 'LB', x0 + 4.5, zb - 2.5, F_DEF);
  const right = allWR.reduce((m, w) => (w.z > m.z ? w : m)), left = allWR.reduce((m, w) => (w.z < m.z ? w : m));
  const mid = allWR.find((w) => w !== right && w !== left) || slot;
  add('NE', 22, 'CB', x0 + 6, right.z - 0.5, F_DEF);
  add('NE', 27, 'CB', x0 + 6, left.z + 0.5, F_DEF);
  add('NE', 31, 'CB', x0 + 5, mid.z, F_DEF);
  add('NE', 37, 'S', x0 + 12, zb + 5, F_DEF);
  add('NE', 36, 'S', x0 + 13, zb - 9, F_DEF);
  if (p.tackleFrom) { const a = D(p.tackler); a.x = x0 + p.tackleFrom[0]; a.z = p.tackleFrom[1]; for (const k of a.kf) { k.x = a.x; k.z = a.z; } } // a closer pre-snap alignment, for plays whose tackle starts far from the ball
  // officials
  const hl = add('REF', 1, 'REF', x0, -26.4, 0); hl.name = 'LINE JUDGE'; // far sideline, so your spot at the line stays clear
  const ump = add('REF', 2, 'REF', x0 + 6.5, zb + 1.2, F_DEF); ump.name = 'UMPIRE';

  // ---------- tells as pre-snap pose ----------
  const olLean = p.kind === 'run' ? 0.62 : 0.1;
  actors.filter((a) => a.role === 'OL').forEach((a) => (a.lean = olLean));
  actors.filter((a) => a.role === 'DL').forEach((a) => (a.lean = 0.45));
  allWR.forEach((w) => (w.lean = 0.25));
  for (const tl of p.tells) {
    if (tl.who === 10) qb.look = /RIGHT/.test(tl.text) ? -0.65 : /LEFT/.test(tl.text) ? 0.65 : 0;
    const w = typeof tl.who === 'number' ? O(tl.who) : null;
    if (w && w.role === 'WR') { if (/TALL|DEEP/.test(tl.text)) { w.tall = true; w.lean = 0; } else w.lean = 0.42; }
  }

  // ---------- target (ball carrier / receiver) ----------
  const target = O(p.target) || D(p.target);
  const ballCarrier = target;
  if (p.kind === 'catch' || p.kind === 'inc') {
    for (const [t, dx, z] of p.route) K(target, t, x0 + dx, z, t === 0 ? 'sprint' : 'sprint');
    const c = p.catch, cx = x0 + c.dx;
    const high = c.y > 2.05;
    const fb = p.faceBall ? Math.atan2((p.escape ? x0 - 7 : x0 - 6) - cx, zb - c.z) : undefined;
    K(target, c.t - (high ? 0.4 : 0.3), lerp(target.kf[target.kf.length - 1].x, cx, 0.82), lerp(target.kf[target.kf.length - 1].z, c.z, 0.82), high ? 'jump' : 'holding-both', fb);
    K(target, c.t, cx, c.z, high ? 'jump' : 'holding-both', fb);
    if (p.kind === 'catch') {
      let last = { t: c.t, x: cx, z: c.z };
      for (const [t, dx, z] of p.after || []) { K(target, t, x0 + dx, z, 'sprint'); last = { t, x: x0 + dx, z }; }
      if (p.td) { K(target, last.t + 0.05, last.x, last.z, 'emote-yes', F_DEF + 0.6); }
      else if (!p.after) { K(target, c.t + 0.12, cx, c.z, 'sprint'); K(target, endT, endX, endZ, 'die'); }
      else K(target, endT, endX, endZ, 'die');
    } else {
      K(target, c.t + 0.3, cx + 0.8, c.z, 'emote-no'); K(target, c.t + 1.4, cx + 1.4, c.z, 'idle'); // frustration after the incompletion
    }
  } else if (p.kind === 'run') {
    const [[th, dxh, zh], [t1, dx1, z1]] = p.route;
    K(rb, th, x0 + dxh, zh, 'sprint'); K(rb, t1, x0 + dx1, z1, 'holding-both');
    K(rb, endT - 0.05, endX, endZ, 'holding-both'); K(rb, endT, endX, endZ, 'die');
  } else if (p.kind === 'scramble') {
    K(qb, 0.3, qbX, zb, 'idle'); K(qb, 1.0, qbX - 0.8, zb, 'walk', F_OFF);
    for (const [t, dx, z] of p.route) K(qb, t, x0 + dx, z, 'sprint');
    K(qb, endT, endX, endZ, 'die');
  } else if (p.kind === 'sack') {
    K(qb, 0.3, qbX, zb, 'idle'); K(qb, 1.0, qbX - 0.8, zb, 'walk', F_OFF); K(qb, endT - 0.02, qbX - 0.8, zb, 'idle', F_OFF);
    K(qb, endT, x0 + p.end.dx, p.end.z, 'die');
  }

  // ---------- QB ----------
  if (p.kind === 'catch' || p.kind === 'inc') {
    if (p.escape) {
      K(qb, 0.3, qbX, zb, 'idle'); K(qb, 1.2, qbX - 0.8, zb, 'walk', F_OFF);
      K(qb, 2.2, qbX - 1.3, zb - 0.6, 'holding-both', F_OFF); K(qb, 3.0, qbX - 1.8, zb + 0.4, 'holding-both', F_OFF);
      K(qb, 3.5, qbX - 2.6, zb + 1.8, 'sprint'); K(qb, p.tThrow - 0.25, qbX - 2.2, zb + 2.6, 'idle', F_OFF);
    } else {
      K(qb, 0.3, qbX, zb, 'idle'); K(qb, 0.9, qbX - 1.0, zb, 'walk', F_OFF); K(qb, p.tThrow - 0.3, qbX - 1.0, zb, 'idle', F_OFF);
    }
    const tq = evalKf(qb.kf.slice().sort((a, b) => a.t - b.t), p.tThrow - 0.3);
    K(qb, p.tThrow - 0.28, tq.x, tq.z, 'attack-melee-right', Math.atan2(x0 + p.catch.dx - tq.x, p.catch.z - tq.z));
    K(qb, p.tThrow + 0.5, tq.x, tq.z, 'idle', F_OFF);
  } else if (p.kind === 'run') {
    K(qb, 0.15, qbX, zb, 'walk'); K(qb, p.tHand, x0 - 2.2, zb - 0.9, 'holding-both', F_SIDE); K(qb, p.tHand + 0.6, x0 - 3.2, zb - 1.4, 'idle', F_OFF);
  }

  // ---------- offensive line, TE, RB blocking ----------
  for (const a of actors.filter((a) => a.role === 'OL' || (a.role === 'TE'))) {
    if (p.kind === 'run') { K(a, 0.25, a.x + 0.4, a.z, 'holding-both'); K(a, 1.4, a.x + 1.5, a.z, 'holding-both'); K(a, endT + 1.5, a.x + 1.7, a.z, 'holding-both'); }
    else {
      K(a, 0.45, a.x - 1.2, a.z, 'walk', F_OFF);
      for (let t = 0.9, s = 1; t < endT + 1.5; t += 0.55, s = -s) K(a, t, a.x - 1.2 + 0.18 * s, a.z + 0.12 * s, 'holding-both', F_OFF);
    }
  }
  if (rb !== target && passPlay) { K(rb, 0.4, qbX + 0.6, zb + Math.sign(rbZ || 1) * 1.1, 'walk'); K(rb, 0.8, qbX + 0.6, zb + Math.sign(rbZ || 1) * 1.1, 'holding-both', F_OFF); }

  // ---------- other receivers: go then curl ----------
  for (const w of allWR) {
    if (w === target) continue;
    const dir = w.z > zb ? 1 : -1;
    K(w, 1.7, w.x + 13, w.z + dir * 0.6, 'sprint'); K(w, 2.3, w.x + 11.8, w.z - dir * 0.4, 'walk', F_SIDE + (dir > 0 ? Math.PI : 0) + (dir > 0 ? -0.9 : 0.9));
    K(w, endT + 1.2, lerp(w.x + 11.8, endX, 0.25), lerp(w.z, endZ, 0.25), 'walk');
  }

  // ---------- defense ----------
  const ol = actors.filter((a) => a.role === 'OL');
  const nearestOL = (z) => ol.reduce((m, o) => (Math.abs(o.z - z) < Math.abs(m.z - z) ? o : m));
  const tgtAtActor = (a, t) => evalKf(a.kf.slice().sort((x, y) => x.t - y.t), t);
  const tgtAt = (t) => { const k = evalKf(target.kf.slice().sort((a, b) => a.t - b.t), t); return k; };
  // On a contact snap the baked pile slides and rolls out of the carrier's spot in a direction only the physics knows, so every pursuer
  // who is not in the bake stops short on his own side of the spot, PILE_STOP yd out (4.5, or the measured pile reach plus 1.5 when that is more).
  const pile = !!(p.end && p.tackler && !p.td), PILE_STOP = pile ? pileStop(p) : 0;
  for (const a of actors.filter((a) => a.team === 'NE')) {
    const special = a.num === p.tackler || a.num === p.tackler2 || a.num === p.coverDB;
    if (a.role === 'DL' && !(p.wide96 && a.num === 96)) {
      const o = nearestOL(a.z), ex = (p.kind === 'run' ? o.x + 0.4 : o.x - 1.2) + 1.0;
      K(a, 0.5, ex, a.z, 'sprint');
      if (p.escape && (a.num === 93 || a.num === 97)) {
        K(a, 1.6, qbX - 0.2, zb + (a.num === 93 ? 0.6 : -0.2), 'holding-both');
        K(a, 2.4, qbX - 0.8, zb - 0.1 + (a.num === 93 ? 0.4 : -0.6), 'holding-both');
        K(a, 3.0, qbX - 1.2, zb + 0.2 + (a.num === 93 ? 0.2 : -0.7), 'holding-both');
        K(a, 3.25, qbX - 1.5, zb + (a.num === 93 ? 0.6 : -0.4), 'die');
        continue;
      }
      if (special && (p.kind === 'run')) {
        K(a, 1.2, endX + 0.9, endZ + (a.num === 75 ? 0.5 : -0.6), 'holding-both'); K(a, endT, endX + 0.6, endZ + (a.num === 75 ? 0.3 : -0.5), 'die');
        continue;
      }
      for (let t = 0.95, s = 1; t < endT + 1.5; t += 0.5, s = -s) K(a, t, ex + 0.15 * s, a.z - 0.1 * s, 'holding-both', F_DEF);
      continue;
    }
    if (a.num === 96 && (p.kind === 'sack')) {
      K(a, 0.6, x0 - 1.5, a.z - 0.8, 'sprint'); K(a, 1.3, x0 - 4.0, zb + 4.4, 'sprint'); K(a, endT - 0.1, qbX - 0.2, zb + 1.6, 'sprint');
      K(a, endT, qbX - 0.7, zb + 1.0, 'die'); continue;
    }
    if (a.num === 96 && p.kind === 'scramble') {
      K(a, 1.0, x0 + 2.5, zb + 3, 'walk'); K(a, endT - 0.1, endX + 0.9, endZ + 0.4, 'sprint'); K(a, endT, endX + 0.5, endZ + 0.2, 'die'); continue;
    }
    if (a.num === p.coverDB && p.catch) {
      // shadow the target with a lag, then contest at the catch point
      for (let t = 0.3; t < tc - 0.35; t += 0.3) { const q = tgtAt(t - 0.3); K(a, t, q.x + 1.1, lerp(q.z, 0, 0.06), 'sprint'); }
      const cx = x0 + p.catch.dx;
      const contest = p.inc === 'nearint' ? 'jump' : p.inc === 'deflect' ? 'jump' : 'holding-both';
      if (p.td) K(a, tc - 0.3, cx - 2.6, p.catch.z + 2.6, 'sprint'); else K(a, tc - 0.3, cx + 1.3, lerp(p.catch.z, 0, 0.05), contest);
      if (p.inc === 'nearint') K(a, tc, cx + 0.3, p.catch.z - 0.2, contest);
      else if (p.td) K(a, tc, cx - 1.7, p.catch.z + 1.9, 'sprint');
      else K(a, tc, cx + 0.9, p.catch.z + (p.catch.z > 0 ? -0.5 : 0.5), contest);
      if (a.num === p.tackler) { K(a, endT - 0.05, endX + 0.6, endZ, 'holding-both'); K(a, endT, endX + 0.5, endZ, 'die'); }
      else if (p.kind === 'catch' && !p.td && !pile) { K(a, endT + 0.2, endX + 1.6, endZ - 0.8, 'sprint'); K(a, endT + 0.9, endX + 1.4, endZ - 1.1, 'idle'); }
      else if (p.kind === 'catch' && !p.td) {
        const at = tgtAtActor(a, endT), dx = at.x - endX, dz = at.z - endZ, d = Math.hypot(dx, dz) || 1, r = Math.max(PILE_STOP, d);
        const sx = endX + dx / d * r, sz = endZ + dz / d * r; // out along the ray from the spot through where he stands, to the stop radius
        K(a, endT + Math.max(0.2, (r - d) / 8), sx, sz, 'sprint'); K(a, endT + Math.max(0.2, (r - d) / 8) + 0.7, sx, sz, 'idle');
      }
      else { K(a, tc + 0.6, cx + 1.8, p.catch.z, 'walk'); K(a, tc + 1.6, cx + 2.0, p.catch.z, 'idle'); }
      continue;
    }
    // zone drop, then pursue the ball
    const hitman = a.num === p.tackler || a.num === p.tackler2;
    const drop = a.role === 'LB' ? 4.5 : a.role === 'S' ? 5 : 3;
    const ang = (a.num * 1.7) % (Math.PI * 2);
    let ox = endX + Math.cos(ang) * (a.num === p.tackler ? 0.5 : 2.6), oz = endZ + Math.sin(ang) * (a.num === p.tackler ? 0.4 : 2.6);
    if (pile && !hitman) { // the spot on the ray from the end spot back toward where he comes from, so his straight run never crosses the pile
      const fx = a.x + drop - endX, fz = a.z - endZ, d = Math.hypot(fx, fz) || 1;
      ox = endX + fx / d * PILE_STOP; oz = endZ + fz / d * PILE_STOP;
    }
    let t0 = Math.max(1.1, (p.kind === 'run' ? 0.7 : tc - 0.4)), from = { x: a.x + drop, z: a.z };
    if (hitman && Math.hypot(ox - from.x, oz - from.z) / Math.max(0.1, endT - t0) > HIT_RUN) { // too far to arrive at a human pace after the drop: pursue from the snap
      const dist0 = Math.hypot(ox - a.x, oz - a.z);
      t0 = Math.max(0.3, endT - dist0 / HIT_RUN); from = { x: a.x, z: a.z };
      K(a, t0 - 0.05, a.x, a.z, 'idle'); // stands until he starts running (the t = 0 keyframe takes this anim, not the sprint's)
    } else K(a, 1.0, a.x + drop, a.z + (a.z > zb ? 1 : -1), 'walk', F_DEF);
    const dist = Math.hypot(ox - from.x, oz - from.z);
    const arrive = a.num === p.tackler ? endT : Math.max(endT + 0.3, t0 + dist / 7.5);
    K(a, t0, from.x, from.z, 'sprint');
    if (a.num === p.tackler || a.num === p.tackler2) { K(a, arrive - 0.06, ox, oz, 'sprint'); K(a, arrive, ox - 0.3, oz, 'die'); }
    else { K(a, arrive, ox, oz, 'sprint'); K(a, arrive + 0.2, ox, oz, 'idle'); }
  }

  // ---------- officials ----------
  // the head linesman holds the line of scrimmage until the play is over, then walks to the spot
  K(hl, endT + 0.2, x0, -26.4, 'idle', 0);
  K(hl, endT + 0.2 + Math.abs(Math.min(endX, 60) - x0) / 4, Math.min(endX, 60), -26.4, 'walk');
  K(hl, endT + 0.4 + Math.abs(Math.min(endX, 60) - x0) / 4, Math.min(endX, 60), -26.4, 'idle', 0);
  K(ump, 0.5, x0 + 7.2, zb + 1.8, 'walk', F_DEF); K(ump, endT + 1.0, lerp(x0 + 7.2, endX, 0.5), lerp(zb, endZ, 0.4), 'walk');

  actors.forEach(finalize);

  // ---------- ball ----------
  const tThrow = p.tThrow, tHand = p.tHand;
  const qbHand = (t) => { const s = evalActor(qb, t); return { x: s.x + Math.sin(s.f) * 0.35, y: 1.25, z: s.z + Math.cos(s.f) * 0.35 }; };
  const carry = (a, t, y = 1.15) => { const s = evalActor(a, t); return { x: s.x + Math.sin(s.f) * 0.3, y: s.anim === 'die' ? Math.max(0.25, y - 0.9 * Math.min(1, s.animT * 2.2)) : y, z: s.z + Math.cos(s.f) * 0.3 }; };
  let rel = null; if (tThrow) { const s = evalActor(qb, tThrow); rel = { x: s.x + Math.sin(s.f) * 0.3, y: 2.1, z: s.z + Math.cos(s.f) * 0.3 }; }
  function ballAt(t) {
    if (t < 0) return { x: x0 + 0.15, y: 0.14, z: zb, holder: null, air: false };
    const snapT = p.shotgun ? 0.3 : 0.08;
    if (t < snapT) { const q = qbHand(snapT); const k = t / snapT; return { x: lerp(x0, q.x, k), y: lerp(0.3, q.y, k) + Math.sin(k * Math.PI) * 0.6, z: lerp(zb, q.z, k), holder: null, air: true }; }
    if (p.kind === 'run') { if (t < tHand) return { ...qbHand(t), holder: qb.id }; return { ...carry(rb, t), holder: rb.id }; }
    if (p.kind === 'scramble' || p.kind === 'sack') return { ...carry(qb, t, 1.25), holder: qb.id };
    if (t < tThrow) return { ...qbHand(t), holder: qb.id };
    const c = p.catch, cx = x0 + c.dx;
    if (t < c.t) {
      const k = (t - tThrow) / (c.t - tThrow), d = Math.hypot(cx - rel.x, c.z - rel.z);
      return { x: lerp(rel.x, cx, k), y: lerp(rel.y, c.y, k) + Math.sin(k * Math.PI) * d * 0.11, z: lerp(rel.z, c.z, k), holder: null, air: true, spin: true };
    }
    if (p.kind === 'catch') { if (t < endT + 0.05 || p.td) return { ...carry(target, t, c.y > 2 && t < c.t + 0.25 ? c.y : 1.2), holder: target.id }; return { ...carry(target, t, 0.3), holder: null }; }
    // incomplete: keep flying (overthrow), pop up (deflect) or slip through (near interception)
    const u = t - c.t, vx = (cx - rel.x) / (c.t - tThrow), vz = (c.z - rel.z) / (c.t - tThrow);
    const g = 9.8 * 1.0936, vy0 = p.inc === 'deflect' ? 4.2 : p.inc === 'nearint' ? 1.2 : -0.5;
    const sx = p.inc === 'deflect' ? 0.12 : 0.6, y = c.y + vy0 * u - 0.5 * g * u * u;
    if (y <= 0.14) { const tg = (vy0 + Math.sqrt(vy0 * vy0 + 2 * g * (c.y - 0.14))) / g; return { x: cx + vx * sx * tg, y: 0.14, z: c.z + vz * sx * tg * (p.inc === 'deflect' ? -1 : 1), holder: null, air: false }; }
    return { x: cx + vx * sx * u, y, z: c.z + vz * sx * u * (p.inc === 'deflect' ? -1 : 1), holder: null, air: true, spin: true };
  }

  // ---------- peaks: the moments a photo editor wants ----------
  const peaks = [];
  if (p.kind === 'catch' || p.kind === 'inc') {
    peaks.push({ t: tThrow, w: 0.55, label: 'the throw', who: [10] });
    peaks.push({ t: p.catch.t, w: 1, label: p.kind === 'inc' ? 'the ball arriving' : 'the catch', who: [p.target, p.coverDB] });
    if (p.kind === 'catch' && !p.td) peaks.push({ t: endT, w: 0.8, label: p.oob ? 'the shove out of bounds' : 'the hit', who: [p.target, p.tackler] });
    if (p.td) peaks.push({ t: endT - 1.0, w: 0.95, label: 'the celebration', who: [p.target] });
  } else if (p.kind === 'run') {
    peaks.push({ t: tHand, w: 0.45, label: 'the handoff', who: [10, p.target] });
    peaks.push({ t: 1.45, w: 0.9, label: 'the collision', who: [p.target, 75] });
    peaks.push({ t: endT, w: 0.85, label: 'the pile', who: [p.target, 75, 93] });
  } else if (p.kind === 'scramble') {
    peaks.push({ t: 1.95, w: 0.65, label: 'the escape', who: [10] });
    peaks.push({ t: endT, w: 0.9, label: 'the hit', who: [10, 96] });
  } else if (p.kind === 'sack') {
    peaks.push({ t: endT, w: 1, label: 'the sack', who: [96, 10] });
  }
  const mainPeak = peaks.reduce((m, k) => (k.w > m.w ? k : m));

  // who matters at time t (id + weight), used for grading
  function featured(t) {
    const f = [];
    const add = (team, n, w) => { const a = by[team + n]; if (a) f.push({ a, w }); };
    if (p.kind === 'run') { if (t < tHand) add('NYG', 10, 0.6); add('NYG', 27, 1); add('NE', 75, 0.7); add('NE', 93, 0.6); return f; }
    if (p.kind === 'scramble') { add('NYG', 10, 1); add('NE', 96, t > 2.6 ? 0.8 : 0.3); return f; }
    if (p.kind === 'sack') { add('NE', 96, 1); add('NYG', 10, 0.9); return f; }
    if (t < tThrow + 0.15) { add('NYG', 10, 1); if (p.escape) { add('NE', 93, 0.7); add('NE', 97, 0.6); } }
    add('NYG', p.target, t > tThrow - 0.2 ? 1 : 0.5);
    if (p.coverDB) add('NE', p.coverDB, p.inc === 'nearint' ? 0.95 : 0.75);
    if (p.tackler && p.tackler !== p.coverDB) add('NE', p.tackler, t > tc ? 0.75 : 0.3);
    return f;
  }

  const tOver = (p.td ? endT : p.kind === 'inc' ? tc + 1.1 : endT + 1.0) + 0.4;
  const sim = { p, x0, zb, actors, by, ballAt, peaks, mainPeak, featured, tOver, target: ballCarrier, endX, endZ };
  return p.mirror ? mirrorPlay(sim) : sim;
}

// A play flagged `mirror` really went to the far side; it is run as its exact mirror image across the long axis (z -> -z), so the action
// comes to the photographer's sideline. Built as the real play first, then reflected: every player, the ball and the play data the
// game reads. The line judge keeps his post on the far sideline.
const flipF = (f) => (f === undefined ? undefined : Math.PI - f);
function mirrorPlay(sim) {
  const twin = new Map(), by = {};
  const actors = sim.actors.map((a) => {
    const stay = a.name === 'LINE JUDGE';
    const m = { ...a, z: stay ? a.z : -a.z, face0: stay ? a.face0 : flipF(a.face0),
      kf: a.kf.map((k) => (stay ? { ...k } : { ...k, z: -k.z, f: flipF(k.f), F: flipF(k.F) })) };
    twin.set(a, m); by[m.id] = m; return m;
  });
  const z = (v) => v && { ...v, z: -v.z };
  const p0 = sim.p, p = { ...p0, zb: -p0.zb, catch: z(p0.catch), end: z(p0.end),
    route: p0.route && p0.route.map(([t, dx, rz]) => [t, dx, -rz]), after: p0.after && p0.after.map(([t, dx, rz]) => [t, dx, -rz]) };
  return { ...sim, p, zb: -sim.zb, endZ: -sim.endZ, actors, by, target: twin.get(sim.target),
    ballAt: (t) => { const b = sim.ballAt(t); return { ...b, z: -b.z }; },
    featured: (t) => sim.featured(t).map((f) => ({ ...f, a: twin.get(f.a) })) };
}

// Photographer track: near sideline, around the corner, along the NE end line.
export const TRACK = { z: 29.6, xMin: -45, xMax: 62, endX: 64.6, zEndMin: -24 };
TRACK.sideLen = TRACK.xMax - TRACK.xMin;
TRACK.len = TRACK.sideLen + (TRACK.z - TRACK.zEndMin);
export function trackPos(s) {
  s = clamp(s, 0, TRACK.len);
  if (s <= TRACK.sideLen) return { x: TRACK.xMin + s, z: TRACK.z, end: false };
  const u = s - TRACK.sideLen;
  const k = Math.min(1, u / 2.6); // round the corner
  return { x: lerp(TRACK.xMax, TRACK.endX, k), z: TRACK.z - u, end: u > 1.3 };
}
export function trackS(spot) {
  if (spot.end !== undefined) return TRACK.sideLen + (TRACK.z - spot.end);
  return clamp(spot.x - TRACK.xMin, 0, TRACK.sideLen);
}
