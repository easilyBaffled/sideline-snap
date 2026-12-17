import * as THREE from 'three';
import { loadModels } from './models.js';
import { buildWorld } from './world.js';
import { Actor, Ball } from './actors.js';
import { buildPlay, evalActor, trackPos, trackS, TRACK } from './sim.js';
import { DRIVE, GAME, BINDER, RARE_LABELS } from '../data/drive.js';
import { TEAMS } from '../data/teams.js';
import { renderPhoto, gradeFrame, focusDistance, PHOTO_H, actorBox, liveChecks } from './photo.js';
import { Sound } from './sound.js';
import * as UI from './ui.js';
import { newLoadout, toggle, has } from './energy.js';
import { tendencyFor } from '../data/tendencies.js';
import { contactSpec } from './contactspec.js';
import { bakeContact, sampleBake, bakeState, bakeBall } from './contact.js';
import { dragVelocity, coast, sway, Settle } from './handheld.js';
import { MotionAim } from './motion.js';

const Q = new URLSearchParams(location.search);
const TEST = Q.has('test');
const SYNC_BAKE = TEST && !Q.has('asyncbake'); // tools call ready() right after beginPlay, so test pages bake inside beginPlay
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const angLerp = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
const reducedMotion = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
const FRAME_LIM = { x: 0.6, y: 0.55 }; // how far a drag can push the framing, in viewfinder half-sizes
const settle = new Settle(); // the lens's clunk when the reticle locks on someone new

// ---------- renderer & layout ----------
const canvas = $('gl');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
catch (e) { document.getElementById('loading').innerHTML = '<div class="sub" style="padding:30px;text-align:center">SIDELINE SNAP NEEDS 3D GRAPHICS (WEBGL),<br>WHICH THIS BROWSER HAS TURNED OFF.</div>'; throw e; }
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
const scene = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(50, 1, 0.1, 600);
const photoCam = new THREE.PerspectiveCamera(50, 1, 0.1, 600);
const checkCam = new THREE.PerspectiveCamera(50, 1, 0.1, 600);
let W = 375, H = 812, VF = { x: 0, y: 0, w: 1, h: 1 };
const BASE_FOV = 50, MAX_ZOOM = 10, FRAMES = 5, EYE = 1.15, JOG = 9.5;

function layout() {
  W = window.innerWidth; H = window.innerHeight;
  renderer.setSize(W, H, false); cam.aspect = W / H; cam.updateProjectionMatrix();
  const vfW = Math.min(W - 88, (H - 330) * 0.8), vfH = vfW * 1.25;
  VF = { x: (W - vfW) / 2, y: (H - vfH) / 2, w: vfW, h: vfH };
  Object.assign($('vf').style, { left: VF.x + 'px', top: VF.y + 'px', width: VF.w + 'px', height: VF.h + 'px' });
  const th = [['th1', VF.w / 3, 0, 1.5, VF.h], ['th2', (VF.w * 2) / 3, 0, 1.5, VF.h], ['th3', 0, VF.h / 3, VF.w, 1.5], ['th4', 0, (VF.h * 2) / 3, VF.w, 1.5]];
  for (const [id, l, t, w, h] of th) Object.assign($(id).style, { left: l + 'px', top: t + 'px', width: w + 'px', height: h + 'px' });
  Object.assign($('zoom').style, { left: VF.x + VF.w + (W - VF.x - VF.w - 44) / 2 + 'px', top: VF.y + 'px', height: VF.h + 'px' });
  $('banner').style.top = VF.y + 18 + 'px';
  const mc = $('map'), r = mc.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
  mc.width = Math.max(10, r.width * dpr); mc.height = 58 * dpr;
}
window.addEventListener('resize', layout);

// ---------- persistent store ----------
const STORE_KEY = 'sidelineSnap.v1';
const store = { binder: {}, rares: {}, best: 0, runs: 0, speed: 0.7, tutorialDone: false, assist: true, motion: true, motionSens: 1 };
try { Object.assign(store, JSON.parse(localStorage.getItem(STORE_KEY) || '{}')); } catch (e) { /* storage unavailable */ }
const save = () => { try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch (e) { /* ignore */ } };

// ---------- game state ----------
const G = {
  phase: 'loading', idx: 0, sim: null, t: 0, pre: 7, s: 0, sTarget: 0, zoom: 1, yaw: Math.PI, pitch: 0, manual: false,
  frames: [], results: [], reads: new Map(), readProg: 0, readKey: null, shake: 0, roll: 0, rivalFrom: 0, rivalTo: 0,
  firedPeaks: new Set(), runover: false, titleT: 0, tut: null, bt: 0, frameOff: { x: 0, y: 0 }, motionNeutral: null, motionNeutralAt: -1, flick: { x: 0, y: 0 }, flickS: [], settleOff: { x: 0, y: 0 }, swayT: 0,
};
const setSpeed = (v) => { store.speed = Math.min(1, Math.max(0.4, v)); save(); };

// ---------- motion aim: the phone's tilt nudges the framing (only where the page gets the motion sensor: not inside Claude's viewer) ----------
const motion = new MotionAim(); motion.sens = store.motionSens;
const CAN_MOTION = Q.has('motion') || (typeof DeviceOrientationEvent !== 'undefined' && window.top === window);
let motionListening = false;
function listenMotion() {
  if (motionListening) return; motionListening = true;
  addEventListener('deviceorientation', (e) => motion.update(e, performance.now() / 1000));
  setTimeout(() => { if (store.motion && !motion.live) UI.banner('NO MOTION SENSOR · DRAG TO AIM'); }, 2500);
}
function startMotion() { // from a tap: iPhones ask permission here
  if (!CAN_MOTION || !store.motion) return;
  const ask = typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission;
  if (typeof ask === 'function') ask.call(DeviceOrientationEvent).then((r) => { if (r === 'granted') listenMotion(); else UI.banner('MOTION OFF · DRAG TO AIM'); }, () => {});
  else listenMotion();
}
// the phone owns the aim from the snap until the whistle, once its sensor is talking (and it has been re-centered for this snap)
const motionReady = () => store.motion && motion.live && G.phase === 'live';
const motionOwns = () => motionReady() && G.motionNeutralAt === G.idx;
const motionUI = CAN_MOTION ? { onPlay: startMotion, onToggle: (on) => { store.motion = on; save(); }, onSens: (v) => { store.motionSens = motion.sens = v; save(); } } : null;
const sound = new Sound();
const pool = new Map();
let rival, ball, world, fx;
let states = {};
// cannon-es is only needed for the contact bake: load it in the background, never block boot on it
let CANNON = null, bakeWarned = false;
const warnOnce = (...a) => { if (!bakeWarned) { bakeWarned = true; console.warn(...a); } }; // one warning per page load, however many snaps fail
const cannonP = import('../vendor/cannon-es.js').then((m) => (CANNON = m), (e) => { warnOnce('contact bake unavailable, snaps play unbaked', e); return null; });

function actorFor(spec) {
  let A = pool.get(spec.id);
  if (!A) { A = new Actor(spec, spec.team === 'REF' ? 'ref' : 'player'); scene.add(A.group); pool.set(spec.id, A); }
  return A;
}

// ---------- juice: impact star + speed lines (cel-shaded flat shapes, they land in photos too) ----------
function makeFx() {
  const star = document.createElement('canvas'); star.width = star.height = 256;
  const s = star.getContext('2d');
  const burst = (r0, r1, n, fill) => { s.beginPath(); for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * Math.PI * 2 + 0.2, r = i % 2 ? r0 : r1 * (0.85 + ((i * 37) % 7) / 30); s.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); } s.closePath(); s.fillStyle = fill; s.fill(); s.lineWidth = 9; s.strokeStyle = '#1b1a2e'; s.lineJoin = 'round'; s.stroke(); };
  burst(52, 118, 11, '#ffd23f'); burst(26, 62, 8, '#fbf3e2');
  const lines = document.createElement('canvas'); lines.width = 256; lines.height = 128;
  const l = lines.getContext('2d'); l.lineCap = 'round';
  for (let i = 0; i < 7; i++) { const y = 14 + i * 16 + ((i * 13) % 5), x0 = 20 + ((i * 47) % 70), x1 = 236 - ((i * 29) % 40); l.strokeStyle = '#1b1a2e'; l.lineWidth = 9; l.beginPath(); l.moveTo(x0, y); l.lineTo(x1, y); l.stroke(); l.strokeStyle = '#fbf3e2'; l.lineWidth = 3.5; l.beginPath(); l.moveTo(x0 + 6, y); l.lineTo(x1 - 6, y); l.stroke(); }
  const tex = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
  const starS = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(star), depthTest: true, transparent: true }));
  const lineS = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(lines), transparent: true, depthWrite: false }));
  starS.visible = lineS.visible = false; scene.add(starS, lineS);
  return { star: starS, lines: lineS, vel: new THREE.Vector3() };
}
const _v = new THREE.Vector3(), _w = new THREE.Vector3();
function aimFx(camera) {
  if (!fx.lines.visible) return;
  _v.copy(fx.lines.position).project(camera); _w.copy(fx.lines.position).add(fx.vel).project(camera);
  fx.lines.material.rotation = Math.atan2((_w.y - _v.y) / camera.aspect, _w.x - _v.x);
}

// ---------- posing the world at time t ----------
function rivalSpot(i) { const r = DRIVE[i].rival; return trackS(r.end !== undefined ? { end: r.end } : { x: r.x }); }
function rivalWorld(s) { const p = trackPos(s); return p.end ? { x: p.x + 2.2, z: p.z } : { x: p.x, z: p.z + 2.2 }; }

function poseAt(t) {
  const sim = G.sim; states = {};
  for (const A of pool.values()) A.group.visible = false;
  // Contact recording: from its start on. Past its end (the whistle comes later than the window) the last frame holds: bodies, states and ball stay where they lay.
  const bk = G.bake && G.bake.idx === G.idx && t >= G.bake.t0 ? G.bake : null, tb = bk ? Math.min(t, bk.t1) : t;
  for (const a of sim.actors) {
    const A = actorFor(a); let st = evalActor(a, t);
    const fr = bk && bk.ids.includes(a.id) ? sampleBake(bk, a.id, tb) : null;
    A.group.visible = true;
    if (fr) { // baked body: the recording drives the pose and where he stands, and a lying player grades as down
      const bs = bakeState(bk, a.id, tb);
      A.applyBaked(fr); st = { ...st, x: bs.x, z: bs.z, ...(bs.down ? { anim: 'die' } : {}) };
    } else A.apply(st, a, reactFor(a, st, t));
    states[a.id] = { ...st, id: a.id, num: a.num, team: a.team, name: a.name, vis: true,
      who: a.team === 'REF' ? 'The ' + a.name.toLowerCase() : `#${a.num} ${a.name}` };
  }
  // rival photographer
  const pre = t < 0, k = pre ? clamp((t + G.pre) / 2.6, 0, 1) : 1;
  let rs = lerp(G.rivalFrom, G.rivalTo, k);
  if (G.phase !== 'title' && Math.abs(rs - G.s) < 3.5) rs = G.s + (rs >= G.s ? 3.5 : -3.5); // she won't stand on top of you
  const rp = rivalWorld(rs);
  // Inside the recording the ball rides the carrier's chest; once physics has him, he holds it (the sim's own ball may be loose by then).
  const held = (u) => (u >= bk.t0 + bk.iHandoff / bk.hz ? { holder: bk.ids[0], air: false, spin: false } : {});
  const bb = bk && bakeBall(bk, tb), bp = bk && bakeBall(bk, Math.min(t - 0.02, bk.t1));
  const b = bb ? { ...sim.ballAt(t), ...bb, ...held(tb) } : sim.ballAt(t);
  const face = Math.atan2(b.x - rp.x, b.z - rp.z);
  rival.group.visible = true;
  rival.apply({ x: rp.x, z: rp.z, f: face, anim: k < 1 && Math.abs(G.rivalTo - G.rivalFrom) > 1 ? 'sprint' : 'holding-both', animT: t + 10, pre: false });
  rival.cam.visible = true;
  states.RIVAL = { x: rp.x, z: rp.z, f: face, anim: 'idle', id: 'RIVAL', num: -1, team: 'PH', vis: true, who: 'Your rival' };
  // ball
  ball.apply(b, t, bp ? { ...sim.ballAt(t - 0.02), ...bp, ...held(Math.min(t - 0.02, bk.t1)) } : sim.ballAt(t - 0.02)); G.ball = b;
  // fx
  fx.star.visible = false; fx.lines.visible = false;
  for (const pk of sim.peaks) {
    if (pk.w < 0.8 || !/catch|hit|sack|collision|pile|shove/.test(pk.label)) continue;
    const u = t - pk.t;
    if (u > -0.03 && u < 0.18) {
      const who = states['NYG' + pk.who[0]] || states['NE' + pk.who[0]];
      if (!who) continue;
      fx.star.visible = true; const pop = u < 0.06 ? 0.7 + u * 7 : 1.12 - (u - 0.06) * 1.2;
      fx.star.position.set(who.x + Math.sin(who.f) * 0.75, 1.05, who.z + Math.cos(who.f) * 0.75); fx.star.scale.setScalar(1.15 * pop);
    }
  }
  const tg = sim.target, a0 = evalActor(tg, t), a1 = evalActor(tg, t - 0.06);
  const sp = Math.hypot(a0.x - a1.x, a0.z - a1.z) / 0.06;
  if (t > 0.2 && sp > 6.5 && (a0.anim === 'sprint')) {
    fx.lines.visible = true; fx.vel.set(a0.x - a1.x, 0, a0.z - a1.z).normalize();
    fx.lines.position.set(a0.x - fx.vel.x * 1.1, 1.2, a0.z - fx.vel.z * 1.1); fx.lines.scale.set(2.2, 1.1, 1);
  }
}

// ---------- ball reactions: who is going for the ball, and how hard ----------
const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const _look = new THREE.Vector3(), _aimP = new THREE.Vector3();
function reactFor(a, st, t) {
  const sim = G.sim, p = sim.p;
  if (t < 0.3 || st.anim === 'die' || a.team === 'PH') return null;
  const ball = sim.ballAt(t);
  if (p.catch && p.tThrow && (a === sim.target || a.num === p.coverDB && a.team === 'NE')) {
    const tc = p.catch.t, isT = a === sim.target;
    const on = smooth((t - (tc - 0.65)) / 0.55), off = 1 - smooth((t - (tc + 0.1)) / 0.35);
    const k = Math.min(on, off);
    if (t < p.tThrow - 0.2) return { look: _look.set(sim.by.NYG10.kf[0].x, 1.9, sim.by.NYG10.kf[0].z), lookK: isT ? 0.25 : 0, aim: null, armK: 0 };
    const arrive = sim.ballAt(Math.min(t + 0.12, tc));
    const reach = smooth((t - (tc - 0.25)) / 0.2) * off;
    return { look: _look.set(ball.x, ball.y, ball.z), lookK: Math.max(0.6, k), aim: _aimP.set(arrive.x, Math.max(arrive.y, 1.2), arrive.z),
      armK: k * (isT ? 1 : 0.85), stretch: reach * (isT ? 0.65 : p.inc === 'deflect' || p.inc === 'nearint' ? 0.55 : 0.35) };
  }
  if (a.role === 'QB' && p.tThrow && t > p.tThrow - 0.9 && t < p.tThrow) {
    return { look: _look.set(50 - p.yl + p.catch.dx, 1.6, p.catch.z), lookK: smooth((t - (p.tThrow - 0.9)) / 0.3), aim: null, armK: 0 };
  }
  if (ball.holder === a.id) return null;
  return { look: _look.set(ball.x, ball.y, ball.z), lookK: 0.7, aim: null, armK: 0 }; // everyone's helmet follows the ball
}

function setOutlines(camera, px, h) {
  for (const A of pool.values()) if (A.group.visible) A.setOutlinePx(camera, px, h);
  rival.setOutlinePx(camera, px, h); ball.setOutlinePx(camera, px * 0.8, h);
}

// ---------- camera ----------
function photogPos() { const p = trackPos(G.s); return { x: p.x, z: p.z, end: p.end }; }
function placeCamera(dt) {
  const p = photogPos();
  const bob = Math.abs(G.s - G.sTarget) > 0.3 ? Math.sin(performance.now() / 70) * 0.05 : 0;
  cam.position.set(p.x, EYE + bob, p.z);
  if (G.shake > 0) { cam.position.x += (Math.random() - 0.5) * G.shake; cam.position.y += (Math.random() - 0.5) * G.shake; G.shake = Math.max(0, G.shake - dt * 1.6); }
  const lensUp = G.zoom >= 1.5;
  // Motion aim: after the snap the phone is the camera. It starts from the aim at the snap and turns exactly as you turn; no ball-follow.
  if (motionOwns()) {
    const m = motion.angles();
    let ty = G.motionNeutral.yaw - m.yaw, tp = G.motionNeutral.pitch + m.pitch; // the game's yaw grows to the left
    if (lensUp) { const vf = THREE.MathUtils.degToRad(BASE_FOV / G.zoom), hf = 2 * Math.atan(Math.tan(vf / 2) * cam.aspect); ty += G.frameOff.x * (hf / 2) * (VF.w / W); tp += G.frameOff.y * (vf / 2) * (VF.h / H); }
    const k = Math.min(1, (G.realDt || dt) * 20); // the filter already smoothed it: stay close to the hand
    G.yaw = angLerp(G.yaw, ty, k); G.pitch = lerp(G.pitch, tp, k);
  } else
  // The camera follows the ball's owner once the ball is snapped (and always with the lens down).
  // With the lens up, your drag sets a framing offset that the follow keeps.
  if (G.phase === 'live' || (!lensUp && G.phase !== 'title')) {
    const o = ownerPoint();
    let ty = Math.atan2(o.x - p.x, o.z - p.z), tp = Math.atan2(Math.max(0.6, o.y) - EYE, Math.hypot(o.x - p.x, o.z - p.z));
    if (lensUp) {
      const vf = THREE.MathUtils.degToRad(BASE_FOV / G.zoom), hf = 2 * Math.atan(Math.tan(vf / 2) * cam.aspect);
      ty += G.frameOff.x * (hf / 2) * (VF.w / W); tp += G.frameOff.y * (vf / 2) * (VF.h / H);
    } else tp += 0.05;
    const k = Math.min(1, (G.realDt || dt) * (lensUp ? 7 : 5));
    G.yaw = angLerp(G.yaw, ty, k); G.pitch = lerp(G.pitch, tp, k);
  }
  if (G.phase === 'live' && has(G.loadout, 'zoom')) aimAssist(G.realDt || dt, p); // the card zooms from any lens height
  G.pitch = clamp(G.pitch, -0.6, 0.6);
  cam.fov = BASE_FOV / G.zoom; cam.updateProjectionMatrix();
  // handheld: the long lens breathes, and settles after a new lock. These bend where the lens looks this frame, not the aim.
  let yaw = G.yaw, pitch = G.pitch;
  if (lensUp && ['pre', 'live'].includes(G.phase) && !motionOwns()) { // real hands need no fake sway
    const vf = THREE.MathUtils.degToRad(cam.fov), hf = 2 * Math.atan(Math.tan(vf / 2) * cam.aspect), sw = sway(G.swayT, G.zoom, vf, reducedMotion());
    yaw += sw.yaw + G.settleOff.x * (hf / 2) * (VF.w / W); pitch += sw.pitch + G.settleOff.y * (vf / 2) * (VF.h / H);
  }
  _v.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).add(cam.position);
  cam.up.set(0, 1, 0); cam.lookAt(_v);
  G.roll = lerp(G.roll, 0, Math.min(1, dt * 2.5)); if (Math.abs(G.roll) > 0.001) cam.rotateZ(G.roll);
  cam.updateMatrixWorld();
}

// ---------- assist: sticky aim with lead room, subject-tracking focus, auto-zoom, suggested spot, shutter cue ----------
function assistSubject() {
  if (G.phase === 'pre') {
    // before the snap: stick to whichever unread tell's player is nearest the center
    let best = null, bd = 1e9;
    for (const tl of G.sim.p.tells) {
      if (G.reads.has(tl.who + tl.text) || tl.who === 'CROWD') continue;
      const list = tl.who === 'OL' ? G.sim.actors.filter((a) => a.role === 'OL') : [G.sim.by['NYG' + tl.who] || G.sim.by['NE' + tl.who]];
      for (const a of list) {
        const st = a && states[a.id]; if (!st) continue;
        _v.set(st.x, 1.1, st.z).project(cam); if (_v.z >= 1) continue;
        const d = Math.hypot(_v.x * W / 2, _v.y * H / 2); if (d < bd) { bd = d; best = { a, lead: false }; }
      }
    }
    return best;
  }
  if (G.phase !== 'live') return null;
  const f = G.sim.featured(G.t).sort((a, b) => b.w - a.w)[0];
  return f ? { a: f.a, lead: true } : null;
}
// whoever the ball belongs to right now: the holder, the receiver it's flying to, or the loose ball itself
function ballOwner() {
  const b = G.ball; if (!b || !G.sim) return null;
  if (b.holder) return G.sim.actors.find((a) => a.id === b.holder) || null;
  const p = G.sim.p;
  if (b.air && G.phase === 'live' && p.catch && G.t >= (p.tThrow || 0) && G.t < p.catch.t + 0.05) return G.sim.target;
  return null;
}
function ownerPoint() {
  const a = ballOwner(), st = a && states[a.id];
  if (st) return { x: st.x, y: st.anim === 'die' ? 0.8 : 1.15, z: st.z };
  return G.ball || { x: 0, y: 1, z: 0 };
}

function aimAssist(dt, p) {
  if (G.phase === 'live') { // the follow camera aims; Assist only zooms to frame the ball's owner
    const a = ballOwner(); G.assistSub = a; if (!a || performance.now() - (G.zoomTouched ?? -1e9) <= 1200) return;
    const st = states[a.id], d = Math.hypot(st.x - p.x, st.z - p.z);
    const vfV = 2 * Math.atan(2.1 / 0.5 / 2 / Math.max(1, d)), scrV = 2 * Math.atan(Math.tan(vfV / 2) * H / VF.h);
    G.zoom = lerp(G.zoom, clamp(BASE_FOV / THREE.MathUtils.radToDeg(scrV), 1.6, MAX_ZOOM), Math.min(1, dt * 2.5));
    return;
  }
  const sub = assistSubject(); G.assistSub = null;
  if (!sub) return;
  const st = states[sub.a.id]; if (!st) return;
  _v.set(st.x, 1.15, st.z).project(cam);
  // before the snap it only grabs what's already near the frame; after the snap it follows the play
  if (G.phase === 'pre' && (_v.z >= 1 || Math.hypot(_v.x * W / 2, _v.y * H / 2) > VF.h * 0.62)) return;
  G.assistSub = sub.a;
  const d = Math.hypot(st.x - p.x, st.z - p.z);
  let ax = st.x, az = st.z;
  if (sub.lead) {
    // lead room: put him on the third behind his motion, the way the editor likes it
    const prev = evalActor(sub.a, G.t - 0.12), vx = st.x - prev.x, vz = st.z - prev.z;
    const rx = Math.cos(G.yaw), rz = -Math.sin(G.yaw); // screen-right on the ground
    const side = Math.sign(vx * rx + vz * rz) || 1;
    const hf = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2) * cam.aspect);
    const fw = 2 * d * Math.tan(hf / 2) * (VF.w / W);
    if (Math.hypot(vx, vz) > 0.05) { ax += rx * side * fw / 6; az += rz * side * fw / 6; }
  }
  const ty = Math.atan2(ax - p.x, az - p.z), tp = Math.atan2(1.15 - EYE, Math.hypot(ax - p.x, az - p.z));
  const k = Math.min(1, dt * (G.dragging ? 1.2 : 6) * (1 + G.bt));
  G.yaw = angLerp(G.yaw, ty, k); G.pitch = lerp(G.pitch, tp, k);
  // auto-zoom after the snap: frame him at about half the viewfinder, unless you touched zoom recently
  if (G.phase === 'live' && performance.now() - (G.zoomTouched ?? -1e9) > 1200) {
    const vfV = 2 * Math.atan(2.1 / 0.5 / 2 / Math.max(1, d)); // viewfinder vertical fov that frames him
    const scrV = 2 * Math.atan(Math.tan(vfV / 2) * H / VF.h);
    const want = clamp(BASE_FOV / THREE.MathUtils.radToDeg(scrV), 1.6, MAX_ZOOM);
    G.zoom = lerp(G.zoom, want, Math.min(1, dt * 2.5));
  }
}
function bestSpot(p) {
  const x0 = 50 - p.yl;
  if (p.td) return { end: p.mirror ? 12 : -12 };
  if (p.kind === 'catch' || p.kind === 'inc') { const cx = x0 + p.catch.dx; return { x: p.faceBall ? cx - 6 : cx + 5 }; }
  if (p.kind === 'run') return { x: x0 + 4 };
  if (p.kind === 'sack') return { x: x0 - 1 };
  return { x: x0 + (p.end ? p.end.dx : 0) + 4 };
}

// ---------- capture ----------
function capture() {
  if (!['pre', 'live'].includes(G.phase) || G.frames.length >= FRAMES) return;
  if (G.tut && G.tut.step < 5) { UI.banner('WAIT FOR THE SNAP'); return; }
  sound.shutter();
  photoCam.copy(cam); photoCam.setViewOffset(W, H, VF.x, VF.y, VF.w, VF.h); photoCam.updateProjectionMatrix(); photoCam.updateMatrixWorld();
  aimFx(photoCam);
  let focus = focusDistance(photoCam, Object.values(states));
  if (G.lock) { const st = states[G.lock.id]; focus = { d: photoCam.position.distanceTo(_w.set(st.x, 1.1, st.z)), onActor: true }; } // focus follows the reticle
  setOutlines(cam, (3 * VF.h) / PHOTO_H, H);
  const img = renderPhoto(renderer, scene, photoCam, focus.d);
  setOutlines(cam, 2.6, H);
  const g = gradeFrame({ cam: photoCam, t: G.t, sim: G.sim, states, ball: G.ball, focus, photogPos: photogPos(), byId: states });
  const f = { img, g, t: G.t, play: G.sim.p.id };
  G.frames.push(f);
  UI.flash();
  UI.flyToSlot(img, VF, G.frames.length - 1, g.score);
  // rewards
  const msgs = [];
  for (const r of g.rares || []) { if (!store.rares[r]) msgs.push(RARE_LABELS[r] + '!'); store.rares[r] = true; }
  if (g.who && g.score >= 60 && BINDER[g.who.num] && BINDER[g.who.num].team === g.who.team && !store.binder[g.who.num]) { store.binder[g.who.num] = true; msgs.push('BINDER +' + g.who.num); }
  if (msgs.length) { UI.banner(msgs[0]); save(); }
}

// ---------- rival photo ----------
function rivalShot() {
  const sim = G.sim, pk = sim.mainPeak, ok = sim.p.rival.ok;
  // she's good, not perfect: a little early or late on most snaps, and badly off when she guessed wrong
  const R_OFF = [0.03, -0.1, 0.06, 0.12, -0.06, 0.0, 0.09, 0.02, -0.08, 0.11, 0.05, 0.0];
  const t = pk.t + R_OFF[(sim.p.id - 1) % 12] + (ok ? 0 : 0.32);
  poseAt(t);
  const feat = sim.featured(t).sort((a, b) => b.w - a.w)[0];
  const st = states[feat.a.id];
  const rp = rivalWorld(G.rivalTo), pos = new THREE.Vector3(rp.x, EYE, rp.z);
  const target = new THREE.Vector3(st.x, 1.15, st.z);
  const d = pos.distanceTo(target);
  const vfov = clamp(THREE.MathUtils.radToDeg(2 * Math.atan((2.1 / 0.42) / (2 * d))), BASE_FOV / MAX_ZOOM, 50);
  photoCam.clearViewOffset(); photoCam.fov = vfov; photoCam.aspect = 0.8; photoCam.position.copy(pos);
  photoCam.lookAt(target); photoCam.updateMatrixWorld();
  // leave lead room: put the subject on the third behind his motion
  const a1 = evalActor(feat.a, t - 0.1);
  const right = new THREE.Vector3().setFromMatrixColumn(photoCam.matrixWorld, 0);
  const vel = new THREE.Vector3(st.x - a1.x, 0, st.z - a1.z);
  const sgn = vel.dot(right) >= 0 ? 1 : -1;
  const fw = 2 * d * Math.tan(THREE.MathUtils.degToRad(vfov) / 2) * 0.8;
  target.addScaledVector(right, (sgn * fw) / (ok ? 6 : 2.4));
  photoCam.lookAt(target); photoCam.updateProjectionMatrix(); photoCam.updateMatrixWorld();
  rival.group.visible = false; states.RIVAL.vis = false;
  aimFx(photoCam);
  const focus = { d: d, onActor: true }; // she's a pro: focus is on her subject
  setOutlines(photoCam, 3, PHOTO_H);
  const img = renderPhoto(renderer, scene, photoCam, focus.d);
  setOutlines(cam, 2.6, H);
  const g = gradeFrame({ cam: photoCam, t, sim, states, ball: G.ball, focus, photogPos: rp, byId: states });
  g.miss = !ok;
  rival.group.visible = true;
  return { img, g, t };
}

// ---------- the editor's one-line tip before each snap: your worst recurring habit ----------
const TIPS = {
  face: (n) => `${n} of your snaps show his back. Stand where he’s running toward, or short of a far-side comeback.`,
  small: (n) => `He’s tiny in ${n} of your shots. Zoom until he fills a third of the frame.`,
  early: (n) => `You’re firing early (${n} snaps). Hold for the ball to arrive.`,
  late: (n) => `You’re a beat late (${n} snaps). Start shooting as the ball comes down.`,
  idle: (n) => `${n} snaps with nothing happening in frame. Shoot the catch, the hit, the sack.`,
  noball: (n) => `No ball in ${n} of your shots. Keep the ball and the man together.`,
  blocked: (n) => `Someone’s in your lane on ${n} snaps. Slide along the sideline for a clear angle.`,
  focus: (n) => `Your focus grabbed the wrong man (${n} snaps). Frame the ball carrier so the brackets lock on him.`,
  clip: (n) => `You’re clipping him (${n} snaps). Zoom out a touch.`,
  center: (n) => `Dead-center framing (${n} snaps). Put him on a third with room to run.`,
  miss: (n) => `${n} snaps where the play wasn’t in your frame. Read the tells, then jog to the side they point to.`,
};
function editorTip(i) {
  const done = G.results.slice(0, i).filter(Boolean);
  if (!done.length) return 'Read two tells and I’ll tell you where to stand.';
  const last = done[done.length - 1];
  if (!last.best) return 'You didn’t shoot last snap. Five frames: use them.';
  const counts = {};
  for (const r of done) if (r.best) new Set(r.best.g.notes.filter((n) => n.v < 0 && n.c).map((n) => n.c)).forEach((c) => (counts[c] = (counts[c] || 0) + 1));
  const top = Object.entries(counts).filter(([c]) => TIPS[c]).sort((a, b) => b[1] - a[1])[0];
  if (top && top[1] >= 2) return TIPS[top[0]](top[1]);
  const worst = last.best.g.notes.find((n) => n.v < 0 && n.c && TIPS[n.c]);
  if (last.best.g.score >= 80) return `Last snap ran (${last.best.g.score}). Read two tells and do it again.`;
  if (!worst) return `Clean frame last snap (${last.best.g.score}). Now land it on the catch or the hit.`;
  return worst.s;
}

// ---------- flow ----------
function beginPlay(i, quick = false) {
  G.idx = i; G.sim = buildPlay(DRIVE[i]); G.bake = null; G.bakeWait = false; G.bakePending = null; G.bakeSeq = (G.bakeSeq || 0) + 1;
  const p = G.sim.p;
  G.s = G.sTarget = trackS({ x: 50 - p.yl }); // every snap starts with you level with the ball
  G.pre = TEST ? 7 : p.noHuddle ? 5.5 : 7.5;
  G.t = -G.pre; G.phase = 'scout'; G.loadout = newLoadout(); G.intel = []; G.bt = 0; G.frameOff = { x: 0, y: 0 }; UI.bulletTime(0); sound.slow(0); G.frames = []; G.reads = new Map(); G.readProg = 0; G.firedPeaks = new Set(); G.runover = false;
  G.rivalFrom = i === 0 ? rivalSpot(0) - 6 : G.rivalTo; G.rivalTo = rivalSpot(i);
  for (const tl of p.tells) if (typeof tl.who === 'number' && store.binder[tl.who]) G.reads.set(tl.who + tl.text, { ...tl, binder: true });
  world.cheer.value = p.thirdDown ? 1 : 0;
  sound.crowdLevel(p.thirdDown ? 0.6 : 0.3, 1.2);
  UI.hud(true); layout(); UI.setBug(GAME, p, G.score); UI.renderReads(G.reads, 2, G.intel); UI.resetFilm(FRAMES); UI.loadoutIcons([]);
  UI.tip(null);
  prepareContact(i);
  if (quick) quickSnap(); else showScout();
}

// Quick start (PLAY on the title): the first snap skips the scouting panel. A free kit, the booth call and a short clock: you're shooting
// within seconds. Scouting starts on snap 2.
const QUICK_KIT = ['booth', 'spot', 'bullet', 'zoom', 'now'];
async function quickSnap() {
  const seq = G.bakeSeq;
  G.loadout = newLoadout(99); for (const id of QUICK_KIT) toggle(G.loadout, id);
  if (G.bakePending) await G.bakePending; // the contact bake, ~0.2 s
  if (seq !== G.bakeSeq || G.phase !== 'scout') return;
  readyToSnap();
  G.t = Math.max(G.t, -QUICK_PRE);
  UI.tip('Free kit for your first snap. It’s coming to you: wait for the catch, then tap to shoot.');
}
const QUICK_PRE = 4;
// the first scouting panel a quick-start player meets (snap 2) says what it is for
const FIRST_PANEL_TIP = 'Spend 4 energy, then READY. The booth headset names the target.';

// ---------- contact bake: recorded once while you scout, played back in poseAt ----------
// A bake only lands if the snap it was made for is still the current one (the seq changes on every beginPlay).
function prepareContact(i) {
  const sim = G.sim, seq = G.bakeSeq, spec = contactSpec(sim);
  if (!spec) return;
  const run = () => {
    if (seq !== G.bakeSeq) return null; // left the snap (SKIP, drive over) before the bake started
    const bake = bakeContact(sim, spec, actorFor, CANNON, { react: reactFor }); bake.idx = i; G.bake = bake; return bake;
  };
  const fail = (e) => { if (CANNON) warnOnce('contact bake failed, playing the snap unbaked', e); if (seq === G.bakeSeq) G.bake = null; };
  if (SYNC_BAKE && CANNON) { try { run(); } catch (e) { fail(e); } return; }
  G.bakeWait = true;
  G.bakePending = (async () => {
    try {
      await cannonP; if (!CANNON) throw new Error('cannon-es did not load');
      await new Promise((r) => setTimeout(r, 30)); // let the scouting screen paint before the busy part
      run();
    } catch (e) { fail(e); }
    if (seq === G.bakeSeq) { G.bakeWait = false; G.bakePending = null; if (G.phase === 'scout' && UI.scoutVisible()) showScout(); } // a Binder opened meanwhile stays; closing it redraws the card
  })();
}

// ---------- the scouting step: clock frozen, spend energy, then READY ----------
function showScout() {
  const p = G.sim.p;
  UI.showScout({ play: p, idx: G.idx, total: DRIVE.length, loadout: G.loadout, pending: G.bakeWait, tip: G.tut ? null : G.quick && G.idx === 1 ? FIRST_PANEL_TIP : editorTip(G.idx), tendency: tendencyFor(p), booth: p.booth, free: !!G.tut },
    (id) => { toggle(G.loadout, id); showScout(); }, readyToSnap, () => UI.showBinder(store, showScout));
}
function readyToSnap() {
  if (G.phase !== 'scout' || G.bakeWait) return; // READY waits for the contact bake
  if (G.tut && G.loadout.owned.size === 0) { UI.banner('BUY A CARD FIRST'); return; }
  const p = G.sim.p;
  G.intel = [];
  if (has(G.loadout, 'tendency')) G.intel.push({ who: 'TENDENCY', text: tendencyFor(p).label });
  if (has(G.loadout, 'booth')) G.intel.push({ who: 'BOOTH', text: p.booth });
  G.phase = 'pre';
  UI.hideScreen();
  UI.renderReads(G.reads, has(G.loadout, 'spot') ? 0 : 2, G.intel);
  UI.loadoutIcons(['spot', 'bullet', 'zoom', 'now'].filter((id) => has(G.loadout, id)));
  if (G.tut) tutorialTick();
}

function endPlay() {
  G.phase = 'sheet'; sound.whistle(); G.bt = 0; UI.bulletTime(0); sound.slow(0);
  const riv = rivalShot();
  const best = G.frames.reduce((m, f) => (!m || f.g.score > m.g.score ? f : m), null);
  const res = { play: G.sim.p, frames: G.frames.slice(), best, rival: riv };
  G.results[G.idx] = res;
  if (G.sim.p.td) G.score = { ...G.score, NYG: G.score.NYG + 6 };
  poseAt(G.t);
  world.cheer.value = G.sim.p.td ? 1 : 0;
  if (G.tut) {
    UI.coach(null);
    UI.showSheet(res, 0, DRIVE.length, () => { store.tutorialDone = true; save(); startDrive(); }, G.score, { tutorial: true, speed: store.speed, onSpeed: setSpeed });
    return;
  }
  UI.showSheet(res, G.idx, DRIVE.length, () => { if (G.idx + 1 < DRIVE.length) beginPlay(G.idx + 1); else finishDrive(); }, G.score, { speed: store.speed, onSpeed: setSpeed });
}

function finishDrive() {
  G.bakeSeq++; G.bake = null; G.bakeWait = false; G.bakePending = null; // leaving the last snap: a bake still running must not land
  G.phase = 'file'; UI.hud(false);
  UI.showFile(G.results, (picked) => {
    G.phase = 'review';
    UI.showReview(picked.map((r) => ({ mine: r.best, rival: r.rival, play: r.play })), () => {
      G.phase = 'mag';
      const total = picked.reduce((s, r) => s + (r.best ? r.best.g.score : 0), 0);
      const rivalTotal = picked.reduce((s, r) => s + r.rival.g.score, 0);
      store.runs++; const prevBest = store.best; store.best = Math.max(store.best, total); save();
      UI.showMag({ picked, total, rivalTotal, prevBest, store }, () => startDrive(true), () => UI.showBinder(store, () => UI.showMagAgain()));
    });
  });
}

// ---------- practice snap (tutorial) ----------
const TUT = [
  ['SCOUT FIRST', 'The clock waits while you scout. Spend energy on intel or help — try the booth headset — then tap READY.', null],
  ['JOG TO YOUR SPOT', 'Drag left or right on the field to jog along the sideline. You can also tap the mini-map.', 'map'],
  ['RAISE YOUR LENS', 'Drag the zoom slider up, or pinch. Past 1.5× the lens is up: dragging aims instead of jogging.', 'zoom'],
  ['READ A TELL', 'Frame a player and the brackets snap onto him. Hold the lock until the ring fills. Try the quarterback, #10.', null],
  ['WATCH THE CLOCK', 'Tells say where the ball is going. This one is coming to your side, short. The snap is coming.', 'snap'],
  ['FRAME AND SHOOT', 'After the snap the camera follows the ball. Drag to nudge your framing; it holds. Tap to fire. The catch is the money shot.', 'film'],
];
function tutorialCoach() {
  const k = G.tut.step, t = TUT[k];
  if (!t) { UI.coach(null); return; }
  UI.coach(k + 1, TUT.length, t[0], t[1], skipTutorial);
  if (t[2]) UI.pulse(t[2]);
}
function tutorialTick() {
  const T = G.tut, before = T.step;
  if (T.step === 0 && G.phase === 'pre') { T.step = 1; T.s0 = G.sTarget; }
  if (T.step === 1 && Math.abs(G.sTarget - T.s0) > 4) T.step = 2;
  if (T.step === 2 && G.zoom >= 2.4) T.step = 3;
  if (T.step === 3 && G.reads.size > 0) { T.step = 4; G.t = Math.max(G.t, -4.5); }
  if (T.step === 4 && G.phase === 'live') T.step = 5;
  if (T.step === 5 && G.frames.length) T.step = 6;
  if (T.step !== before) tutorialCoach();
}
function startTutorial() {
  sound.start();
  G.results = []; G.score = { ...GAME.score };
  G.zoom = 1;
  G.tut = { step: 0, s0: 0 };
  beginPlay(0);
  G.loadout = newLoadout(99); // practice scouting is free
  G.t = -6; UI.tip(null);
  showScout(); tutorialCoach();
}
function skipTutorial() { G.tut = null; UI.coach(null); store.tutorialDone = true; save(); startDrive(); }

function startDrive(quick = false) {
  sound.start();
  G.tut = null; UI.coach(null);
  G.results = []; G.score = { ...GAME.score };
  G.s = G.sTarget = trackS({ x: -27 }); G.zoom = 1; G.quick = quick;
  beginPlay(0, quick);
}

// ---------- per-frame ----------
let last = performance.now();
function update(dt) {
  if (G.phase === 'title') {
    G.titleT += dt;
    if (!G.sim) G.sim = buildPlay(DRIVE[0]);
    poseAt(-3);
    const a = G.titleT * 0.05;
    cam.fov = 38; cam.updateProjectionMatrix();
    cam.position.set(-20 + Math.sin(a) * 14, 4.2, 33); cam.lookAt(-30 + Math.sin(a) * 6, 0.5, 0); cam.updateMatrixWorld();
    world.time.value += dt;
    return;
  }
  if (!['scout', 'pre', 'live', 'sheet'].includes(G.phase) || G.paused) return;
  G.realDt = dt;
  handheld(dt);
  bulletTime(dt);
  dt *= store.speed * (1 - 0.74 * G.bt); // game speed slider x bullet time: clock, players, ball and your jog
  if (G.tut) tutorialTick();
  if (G.phase !== 'sheet' && G.phase !== 'scout') {
    if (!(G.tut && G.phase === 'pre' && G.tut.step < 4)) G.t += dt; // the practice clock waits for you
    if (G.phase === 'pre' && G.t >= 0) { G.phase = 'live'; sound.hut(); sound.crowdLevel(0.45, 0.4); world.cheer.value = 0; }
    if (G.phase === 'live' && G.t >= G.sim.tOver) { endPlay(); return; }
  }
  // jog
  const ds = G.sTarget - G.s; G.s += Math.sign(ds) * Math.min(Math.abs(ds), JOG * dt);
  poseAt(G.t);
  // peaks: sound + crowd
  for (const pk of G.sim.peaks) if (!G.firedPeaks.has(pk) && G.t >= pk.t && G.phase === 'live') {
    G.firedPeaks.add(pk);
    if (/hit|sack|collision|pile|shove/.test(pk.label)) sound.hit();
    if (pk.w >= 0.9) sound.roar(G.sim.p.td || G.sim.p.id === 8 ? 1.0 : 0.7);
    if (G.sim.p.td && /catch/.test(pk.label)) world.cheer.value = 1;
  }
  // run-over on the sideline
  const rr = (G.sim.p.rare || []).find((r) => r.near);
  if (rr && !G.runover && G.t > rr.t0 + 0.15 && G.t < rr.t1) {
    const pp = photogPos();
    if (!pp.end && Math.abs(pp.x - (G.sim.x0 + rr.near.dx)) < rr.near.r) { G.runover = true; G.shake = 0.5; G.roll = 0.22 * (Math.random() < 0.5 ? -1 : 1); sound.hit(); UI.banner('RUN OVER!'); }
  }
  world.time.value += dt;
  placeCamera(dt);
  updateReticle(G.realDt || dt);
  readTells(dt);
}

// Bullet time: when the live ball comes near you, game time eases down to ~0.26x. Your aim stays full speed.
const BT_START = 14, BT_FULL = 9;
function bulletTime(realDt) {
  let target = 0;
  if (G.phase === 'live' && G.ball && G.t > 0.35 && has(G.loadout, 'bullet')) {
    // look a beat ahead, so slow-mo starts as the ball arrives, not after
    const p = photogPos(), d = Math.min(...[0, 0.2, 0.4].map((k) => { const b = G.sim.ballAt(G.t + k); return b.y < 6 ? Math.hypot(b.x - p.x, b.z - p.z) : 99; }));
    target = clamp((BT_START - d) / (BT_START - BT_FULL), 0, 1);
  }
  const was = G.bt;
  G.bt += (target - G.bt) * Math.min(1, realDt * (target > G.bt ? 9 : 4));
  if (G.bt < 0.01 && target === 0) G.bt = 0;
  if (was < 0.15 && G.bt >= 0.15) { sound.whoosh(); UI.banner('BULLET TIME'); }
  sound.slow(G.bt);
  UI.bulletTime(G.bt);
}

// ---------- magnetic reticle: the focus brackets slide to the most significant player near your framing ----------
const tellTargets = (tl) => tl.who === 'CROWD' ? [] : tl.who === 'OL' ? G.sim.actors.filter((a) => a.role === 'OL') : [G.sim.by['NYG' + tl.who] || G.sim.by['NE' + tl.who]].filter(Boolean);
function significance(a) {
  if (G.phase === 'pre') {
    let sig = a.role === 'QB' ? 0.55 : 0.25;
    for (const tl of G.sim.p.tells) if (tellTargets(tl).includes(a)) sig = Math.max(sig, G.reads.has(tl.who + tl.text) ? 0.45 : 1);
    return sig;
  }
  let sig = 0.2;
  for (const f of G.sim.featured(G.t)) if (f.a === a) sig = Math.max(sig, f.w * 0.8);
  const p = G.sim.p;
  if (a === G.sim.target && (!p.tThrow || G.t > p.tThrow - 0.3)) sig = Math.max(sig, 1.4); // the man the ball is going to
  if (G.ball && G.ball.holder === a.id) sig = Math.max(sig, 1.4);
  if (a === ballOwner()) sig = 3; // the reticle goes where the ball is going
  const st = states[a.id]; if (G.ball && st && Math.hypot(G.ball.x - st.x, G.ball.z - st.z) < 2.2) sig += 0.35; // near the ball
  return sig;
}
function handheld(realDt) {
  G.swayT += realDt;
  // motion aim: at the snap, however you hold the phone becomes the camera's aim at that moment
  if (motionReady() && G.motionNeutralAt !== G.idx) { motion.recenter(); G.motionNeutral = { yaw: G.yaw, pitch: G.pitch }; G.motionNeutralAt = G.idx; }
  if (G.dragging || (!G.flick.x && !G.flick.y)) return;
  if (G.phase !== 'live' || G.zoom < 1.5) { G.flick = { x: 0, y: 0 }; return; }
  const r = coast(G.frameOff, G.flick, realDt, FRAME_LIM);
  G.frameOff = r.off; G.flick = Math.hypot(r.v.x, r.v.y) < 0.01 ? { x: 0, y: 0 } : r.v;
}
function updateReticle(dt) {
  const prevLock = G.lock;
  if (!['pre', 'live'].includes(G.phase)) { G.lock = null; return; }
  const cx = W / 2, cy = H / 2, scores = new Map(); let best = null, bs = 0;
  for (const a of G.sim.actors) {
    if (a.team === 'REF') continue;
    const st = states[a.id]; _v.set(st.x, st.anim === 'die' ? 0.7 : 1.25, st.z).project(cam);
    if (_v.z >= 1) continue;
    const px = (_v.x * 0.5 + 0.5) * W, py = (-_v.y * 0.5 + 0.5) * H;
    if (px < VF.x + 6 || px > VF.x + VF.w - 6 || py < VF.y + 6 || py > VF.y + VF.h - 6) continue;
    const d = Math.hypot(px - cx, py - cy) / (VF.h * 0.5);
    const sc = significance(a) * (0.3 + 0.7 * Math.max(0, 1 - d));
    scores.set(a, { sc, px, py });
    if (sc > bs) { bs = sc; best = a; }
  }
  // stickiness: only switch when someone clearly matters more
  if (G.lock && scores.has(G.lock) && best !== G.lock && bs < scores.get(G.lock).sc * 1.2) best = G.lock;
  G.lock = best && scores.get(best).sc > 0.12 ? best : null;
  const tx = G.lock ? scores.get(G.lock).px : cx, ty = G.lock ? scores.get(G.lock).py : cy;
  G.ret = G.ret || { x: cx, y: cy };
  const k = Math.min(1, dt * 14);
  G.ret.x = lerp(G.ret.x, tx, k); G.ret.y = lerp(G.ret.y, ty, k);
  UI.reticle(G.ret.x - VF.x, G.ret.y - VF.y, !!G.lock);
  if (G.lock && G.lock !== prevLock && G.zoom >= 1.5) { // a new lock with the lens up: clunk
    UI.clunk(); sound.burst(0.02, 5200, 'highpass', 0.35);
    if (!reducedMotion() && !motionOwns()) settle.kick(tx - cx, -(ty - cy), 0.025);
  }
  G.settleOff = settle.step(dt);
}

function readTells(dt) {
  if (G.phase !== 'pre') { UI.ring(0); return; }
  const p = G.sim.p; let cand = null;
  if (G.zoom >= 2.4) {
    for (const tl of p.tells) {
      const key = tl.who + tl.text; if (G.reads.has(key)) continue;
      if (tl.who === 'CROWD') { const dir = cam.getWorldDirection(_v); if (dir.y > 0.035) cand = { tl, key }; continue; }
      // the magnetic reticle decides who you're reading: hold it locked on a tell's player
      if (G.lock && tellTargets(tl).includes(G.lock)) { cand = { tl, key }; break; }
    }
  }
  if (cand && cand.key === G.readKey) G.readProg += dt; else { G.readKey = cand ? cand.key : null; G.readProg = cand ? dt : 0; }
  if (cand && G.readProg >= 0.45) { G.reads.set(cand.key, cand.tl); UI.renderReads(G.reads, has(G.loadout, 'spot') ? 0 : 2, G.intel); UI.tip(null); G.readProg = 0; G.readKey = null; UI.pingRead(); }
  UI.ring(cand ? G.readProg / 0.45 : 0);
}

function hudFrame() {
  if (G.phase === 'scout') { UI.snapBar(1, 'SCOUTING · CLOCK STOPPED', false); UI.tags([]); UI.checks(null); return; }
  if (!['pre', 'live'].includes(G.phase)) return;
  const tags = [];
  const proj = (x, y, z) => { _v.set(x, y, z).project(cam); return _v.z < 1 && Math.abs(_v.x) < 1.05 && Math.abs(_v.y) < 1.05 ? { x: (_v.x * 0.5 + 0.5) * W, y: (-_v.y * 0.5 + 0.5) * H } : null; };
  if (G.phase === 'pre') {
    for (const tl of G.reads.values()) {
      if (typeof tl.who !== 'number') continue;
      const a = G.sim.by['NYG' + tl.who] || G.sim.by['NE' + tl.who]; const s = states[a.id];
      const p = proj(s.x, 2.25, s.z); if (p) tags.push({ ...p, text: tl.who + ' · ' + tl.text.split(' — ')[0], cls: tl.binder ? 'bk' : '' });
    }
  }
  const rs = states.RIVAL; const rp = rs && proj(rs.x, 2.3, rs.z); if (rp) tags.push({ ...rp, text: 'RIVAL', cls: 'riv' });
  G.spotHint = null;
  if (G.phase === 'pre' && (has(G.loadout, 'spot') || G.reads.size >= 2)) { // two reads earn the spot; the card buys it
    G.spotHint = trackPos(trackS(bestSpot(G.sim.p)));
    const sp = proj(G.spotHint.x, 1.6, G.spotHint.z); if (sp) tags.push({ ...sp, text: 'EDITOR: STAND HERE', cls: 'bk' });
  }
  // live viewfinder checks on the locked (or most important) player
  const subj = G.lock || (G.phase === 'live' ? G.sim.featured(G.t).sort((a, b) => b.w - a.w)[0]?.a : null);
  if (subj && states[subj.id] && (G.phase === 'live' || G.zoom >= 1.5)) {
    checkCam.copy(cam); checkCam.setViewOffset(W, H, VF.x, VF.y, VF.w, VF.h); checkCam.updateProjectionMatrix(); checkCam.updateMatrixWorld();
    UI.checks(liveChecks(checkCam, states[subj.id], G.ball));
  } else UI.checks(null);
  const pkNow = has(G.loadout, 'now') && G.phase === 'live' && G.sim.peaks.some((k) => k.w >= 0.8 && Math.abs(G.t - k.t) < 0.1);
  UI.nowCue(pkNow, !!G.lock);
  if (G.tut && G.tut.step === 3) { const q = states.NYG10, qp = q && proj(q.x, 2.3, q.z); if (qp) tags.push({ ...qp, text: '#10 · AIM HERE', cls: 'bk' }); }
  UI.tags(tags);
  // off-screen ball arrow
  const b = G.ball; _v.set(b.x, b.y, b.z).project(cam);
  const behind = _v.z > 1; let nx = _v.x, ny = _v.y; if (behind) { nx = -nx; ny = -ny; }
  const off = behind || Math.abs(nx) > 1 || Math.abs(ny) > 1;
  UI.offBall(off, nx, ny, W, H);
  UI.cadence(G.phase === 'pre' && G.t > -1.1 ? proj(states.NYG10.x, 2.5, states.NYG10.z) : null);
  // snap bar + zoom + map
  if (G.phase === 'pre') UI.snapBar(-G.t / G.pre, G.tut && G.tut.step < 4 ? 'CLOCK STOPPED · PRACTICE' : `SNAP IN ${Math.ceil(-G.t / store.speed)}` + (G.idx < 2 && !G.tut ? ' · ZOOM IN TO READ TELLS' : ''), false);
  else UI.snapBar(1, `${G.bt > 0.15 ? 'BULLET TIME' : 'LIVE'} · ${FRAMES - G.frames.length} FRAME${FRAMES - G.frames.length === 1 ? '' : 'S'} LEFT`, true, G.bt > 0.15);
  UI.zoom(G.zoom, MAX_ZOOM);
  UI.map(G, photogPos(), states, rivalWorld(lerp(G.rivalFrom, G.rivalTo, clamp((G.t + G.pre) / 2.6, 0, 1))), trackPos(G.sTarget), G.spotHint);
}

function frame(now) {
  const dt = Math.min(1 / 30, (now - last) / 1000); last = now;
  update(dt);
  hudFrame();
  aimFx(cam);
  renderer.render(scene, cam);
  if (!TEST) requestAnimationFrame(frame);
}

// ---------- input ----------
const ptrs = new Map(); let pinch0 = null, down = null;
canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = { d: Math.hypot(a.x - b.x, a.y - b.y), z: G.zoom }; down = null; }
  else down = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false };
  G.flick = { x: 0, y: 0 }; G.flickS = []; // a touch catches a coasting lens
});
canvas.addEventListener('pointermove', (e) => {
  const p = ptrs.get(e.pointerId); if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
  if (ptrs.size === 2 && pinch0) { G.zoomTouched = performance.now(); const [a, b] = [...ptrs.values()]; G.zoom = clamp(pinch0.z * Math.hypot(a.x - b.x, a.y - b.y) / pinch0.d, 1, MAX_ZOOM); return; }
  if (!down) return;
  if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 9) down.moved = true;
  if (!down.moved || !['pre', 'live'].includes(G.phase)) return;
  if (G.zoom >= 1.5 && G.phase === 'live') {
    G.frameOff.x = clamp(G.frameOff.x + dx / (VF.w / 2), -FRAME_LIM.x, FRAME_LIM.x); G.frameOff.y = clamp(G.frameOff.y + dy / (VF.h / 2), -FRAME_LIM.y, FRAME_LIM.y); G.dragging = true;
    G.flickS.push({ t: performance.now() / 1000, x: G.frameOff.x, y: G.frameOff.y }); if (G.flickS.length > 12) G.flickS.shift();
  } else if (G.zoom >= 1.5) { const rpp = THREE.MathUtils.degToRad(cam.fov) / H; G.yaw += dx * rpp; G.pitch += dy * rpp; G.dragging = true; }
  else G.sTarget = clamp(G.sTarget + dx * 0.22, 0, TRACK.len);
});
const endPtr = (e) => {
  ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch0 = null;
  if (down && !down.moved && performance.now() - down.t < 350 && e.type === 'pointerup') capture();
  if (ptrs.size === 0) {
    if (G.flickS.length) G.flick = dragVelocity(G.flickS, performance.now() / 1000); // let go mid-swing: the lens keeps going a moment
    G.flickS = []; down = null; G.dragging = false;
  }
};
canvas.addEventListener('pointerup', endPtr); canvas.addEventListener('pointercancel', endPtr);
const zoomEl = $('zoom');
const zoomFromY = (y) => { G.zoomTouched = performance.now(); const r = zoomEl.getBoundingClientRect(); const k = clamp(1 - (y - r.top - 8) / (r.height - 16), 0, 1); G.zoom = Math.pow(MAX_ZOOM, k); };
zoomEl.addEventListener('pointerdown', (e) => { zoomEl.setPointerCapture(e.pointerId); zoomFromY(e.clientY); });
zoomEl.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'touch') zoomFromY(e.clientY); });
$('map').addEventListener('pointerdown', (e) => {
  if (!['pre', 'live'].includes(G.phase)) return;
  const r = e.currentTarget.getBoundingClientRect(); const fx2 = UI.mapToField((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
  G.sTarget = fx2.x > TRACK.xMax + 1 ? trackS({ end: clamp(fx2.z, TRACK.zEndMin, TRACK.z) }) : trackS({ x: fx2.x });
  G.zoom = 1;
});
$('binderBtn').addEventListener('click', () => { if (G.phase === 'pre' || G.phase === 'sheet') { const ph = G.phase; G.paused = ph; UI.showBinder(store, () => { G.paused = null; if (ph === 'sheet') UI.showSheetAgain(); else UI.hideScreen(); }); } });

// ---------- saving photos: the artifact's downloads capability (absent outside the viewer, so no save buttons) ----------
let downloads = null;
async function saveImage(dataUrl, filename) {
  if (!downloads) return 'unavailable';
  const bin = atob(dataUrl.split(',')[1]), u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  try { await downloads.save({ filename, data: u8 }); return 'saved'; } catch (e) { return (e && e.code) || 'unavailable'; }
}
try {
  if (window.claude && window.claude.use) window.claude.use('downloads').then((d) => { downloads = d; UI.setSaver(d ? saveImage : null); }).catch(() => {});
} catch (e) { /* not in the viewer */ }

// ---------- boot ----------
async function boot() {
  layout();
  UI.loading(0.2);
  await document.fonts.load('800 40px Rubik'); await document.fonts.load('600 14px Rubik');
  UI.loading(0.4);
  await loadModels('assets/character-soldier.json');
  UI.loading(0.7);
  world = buildWorld(scene);
  fx = makeFx();
  rival = new Actor({ id: 'RIVAL', num: 4, team: 'PH', role: 'PH', big: false }, 'photog'); scene.add(rival.group);
  ball = new Ball(); scene.add(ball.group);
  // pre-build every actor used in the drive so nothing hitches mid-drive
  for (const p of DRIVE) for (const a of buildPlay(p).actors) actorFor(a);
  if (SYNC_BAKE) await cannonP;
  G.score = { ...GAME.score };
  G.phase = 'title'; G.sim = buildPlay(DRIVE[0]); G.rivalFrom = G.rivalTo = rivalSpot(0);
  update(0); setOutlines(cam, 2.6, H); renderer.compile(scene, cam);
  UI.loading(1); UI.doneLoading();
  UI.showTitle(store, () => { G.phase = 'starting'; startDrive(true); }, () => { G.phase = 'starting'; startTutorial(); }, setSpeed, motionUI);
  last = performance.now();
  if (!TEST) requestAnimationFrame(frame); else frame(performance.now());
  window.__ready = true;
}

// test hooks for automated checks (stepping the clock with the draw loop stopped)
window.__game = {
  G, store, step(dt, n = 1) { for (let i = 0; i < n; i++) update(dt); hudFrame(); aimFx(cam); setOutlines(cam, 2.6, H); renderer.render(scene, cam); },
  start: () => startDrive(), quickStart: () => startDrive(true), tutorial: () => startTutorial(), capture, ready: () => readyToSnap(), buy: (id) => { toggle(G.loadout, id); if (G.phase === 'scout') showScout(); }, setZoom: (z) => (G.zoom = z), aimAt(x, y, z) { const p = photogPos(); G.yaw = Math.atan2(x - p.x, z - p.z); G.pitch = Math.atan2(y - EYE, Math.hypot(x - p.x, z - p.z)); },
  moveTo(x) { G.s = G.sTarget = trackS({ x }); }, moveEnd(z) { G.s = G.sTarget = trackS({ end: z }); },
  setSaver: (fn) => UI.setSaver(fn), states: () => states, photoCam, cam, VF: () => VF, info: () => ({ ...renderer.info.render, crowd: world.crowdCount, crowdTris: world.crowdTris }), endPlay, beginPlay, finishDrive, UI, reactFor,
  // actor hooks for tools/actor-check.mjs
  bake: () => G.bake || null, ballAt: () => ball.group.position.toArray(), bakeReady: () => G.bakePending || Promise.resolve(), rivalShot,
  actorFor: (id) => pool.get(id),
  lowestPoint(id) { // lowest world y over the actor's skinned body vertices, skinning applied
    const A = pool.get(id), m = A.rig.body, v = new THREE.Vector3(); let lo = Infinity;
    A.group.updateMatrixWorld(true); m.skeleton.update();
    for (let i = 0; i < m.geometry.attributes.position.count; i++) { m.getVertexPosition(i, v); v.applyMatrix4(m.matrixWorld); if (v.y < lo) lo = v.y; }
    return lo;
  },
};
boot().catch((e) => { console.error(e); document.getElementById('loading').innerHTML = '<div class="sub" style="padding:30px;text-align:center">COULD NOT LOAD THE STADIUM.<br>' + e.message + '</div>'; });
