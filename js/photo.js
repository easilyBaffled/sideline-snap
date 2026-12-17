// Photo capture (offscreen high-res render with depth of field) and the photo editor's grading.
import * as THREE from 'three';
import { RARE_LABELS } from '../data/drive.js';

export const PHOTO_W = 960, PHOTO_H = 640;

// ---------- depth of field + vignette pass ----------
const dofMat = new THREE.ShaderMaterial({
  uniforms: { tColor: { value: null }, tDepth: { value: null }, uNear: { value: 0.1 }, uFar: { value: 600 }, uFocus: { value: 20 },
    uAperture: { value: 1 }, uTexel: { value: new THREE.Vector2(1 / PHOTO_W, 1 / PHOTO_H) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `
    uniform sampler2D tColor, tDepth; uniform float uNear, uFar, uFocus, uAperture; uniform vec2 uTexel; varying vec2 vUv;
    float lin(float d){ float z = d * 2.0 - 1.0; return 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear)); }
    float coc(vec2 uv){ float d = lin(texture2D(tDepth, uv).r); return clamp(abs(d - uFocus) / d * uAperture, 0.0, 1.0); }
    void main(){
      float c = coc(vUv);
      vec3 acc = texture2D(tColor, vUv).rgb; float wsum = 1.0;
      const int N = 16;
      for (int i = 0; i < N; i++) {
        float a = float(i) * 2.39996; float r = sqrt(float(i) + 0.5) / sqrt(float(N));
        vec2 off = vec2(cos(a), sin(a)) * r * c * 7.0 * uTexel;
        vec2 uv = vUv + off;
        float w = max(coc(uv), c * 0.35);
        acc += texture2D(tColor, uv).rgb * w; wsum += w;
      }
      vec3 col = acc / wsum;
      vec2 q = vUv - 0.5; float v = 1.0 - smoothstep(0.42, 0.78, length(q * vec2(1.0, 0.9)));
      col *= mix(0.78, 1.0, v);
      gl_FragColor = vec4(col, 1.0);
      #include <colorspace_fragment>
    }`,
  depthTest: false, depthWrite: false,
});
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), dofMat);
const qScene = new THREE.Scene(); qScene.add(quad);
const qCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
let rtA, rtB, pix, cv, cctx;

export function renderPhoto(renderer, scene, cam, focus) {
  if (!rtA) {
    rtA = new THREE.WebGLRenderTarget(PHOTO_W, PHOTO_H, { type: THREE.HalfFloatType, samples: 4 });
    rtA.depthTexture = new THREE.DepthTexture(PHOTO_W, PHOTO_H);
    rtA.texture.colorSpace = THREE.LinearSRGBColorSpace;
    rtB = new THREE.WebGLRenderTarget(PHOTO_W, PHOTO_H); rtB.texture.colorSpace = THREE.SRGBColorSpace;
    pix = new Uint8Array(PHOTO_W * PHOTO_H * 4);
    cv = document.createElement('canvas'); cv.width = PHOTO_W; cv.height = PHOTO_H; cctx = cv.getContext('2d');
  }
  const prevTarget = renderer.getRenderTarget();
  renderer.setRenderTarget(rtA); renderer.clear(); renderer.render(scene, cam);
  dofMat.uniforms.tColor.value = rtA.texture; dofMat.uniforms.tDepth.value = rtA.depthTexture;
  dofMat.uniforms.uNear.value = cam.near; dofMat.uniforms.uFar.value = cam.far; dofMat.uniforms.uFocus.value = focus;
  const effFov = cam.view && cam.view.enabled ? cam.fov * (cam.view.height / cam.view.fullHeight) : cam.fov;
  dofMat.uniforms.uAperture.value = THREE.MathUtils.clamp(14 / effFov, 0.4, 5);
  renderer.setRenderTarget(rtB); renderer.render(qScene, qCam);
  renderer.readRenderTargetPixels(rtB, 0, 0, PHOTO_W, PHOTO_H, pix);
  renderer.setRenderTarget(prevTarget);
  const img = cctx.createImageData(PHOTO_W, PHOTO_H);
  for (let y = 0; y < PHOTO_H; y++) img.data.set(pix.subarray((PHOTO_H - 1 - y) * PHOTO_W * 4, (PHOTO_H - y) * PHOTO_W * 4), y * PHOTO_W * 4);
  cctx.putImageData(img, 0, 0);
  return cv.toDataURL('image/jpeg', 0.84);
}

// ---------- grading ----------
const v = new THREE.Vector3();
function proj(cam, x, y, z) { v.set(x, y, z).project(cam); return { x: v.x, y: v.y, z: v.z }; }
const inF = (p, m = 0) => p.z < 1 && Math.abs(p.x) <= 1 + m && Math.abs(p.y) <= 1 + m;

// box of an actor in frame space: x/y in [-1,1]
export function actorBox(cam, st) {
  const head = proj(cam, st.x, st.anim === 'die' ? 0.9 : 1.95, st.z), feet = proj(cam, st.x, 0, st.z), mid = proj(cam, st.x, 1.15, st.z);
  const side = proj(cam, st.x + 0.5 * Math.cos(st.f), 1.15, st.z - 0.5 * Math.sin(st.f));
  const h = Math.abs(head.y - feet.y);
  const hw = Math.max(Math.abs(side.x - mid.x), (h * 0.176) / cam.aspect); // body-width floor: same width on screen for any frame shape (0.22 h on the tuned 4:5)
  return { head, feet, mid, h, hw, depth: cam.position.distanceTo(v.set(st.x, 1.1, st.z)) };
}

// Find what the autofocus point (frame center) lands on.
export function focusDistance(cam, states) {
  let best = null;
  for (const s of states) {
    const b = actorBox(cam, s);
    if (b.mid.z >= 1) continue;
    const top = Math.max(b.head.y, b.feet.y), bot = Math.min(b.head.y, b.feet.y);
    if (Math.abs(b.mid.x) < b.hw && bot < 0 && top > 0) if (!best || b.depth < best) best = b.depth;
  }
  if (best) return { d: best, onActor: true };
  const dir = new THREE.Vector3(); cam.getWorldDirection(dir);
  if (dir.y < -0.01) return { d: Math.min(200, cam.position.y / -dir.y), onActor: false };
  return { d: 70, onActor: false };
}

const PERFECT = 0.07;
export function gradeFrame({ cam, t, sim, states, ball, focus, photogPos, byId }) {
  const feat = sim.featured(t);
  let best = null;
  const peak = sim.peaks.reduce((m, k) => { const s = k.w * Math.exp(-(((t - k.t) / 0.22) ** 2)); return s > m.s ? { s, k } : m; }, { s: 0, k: sim.mainPeak });
  const bp = proj(cam, ball.x, ball.y, ball.z), ballIn = inF(bp, -0.02);
  for (const { a, w } of feat) {
    const st = byId[a.id]; if (!st) continue;
    const b = actorBox(cam, st);
    const n = { parts: {}, notes: [], cx: Math.max(-1, Math.min(1, b.mid.x)) }; // cx: where he sits across the frame
    const fullIn = inF(b.head, 0.02) && inF(b.feet, 0.05) && Math.abs(b.mid.x) + b.hw * 0.6 <= 1.02;
    const midIn = inF(b.mid);
    const overlap = b.mid.z < 1 && Math.abs(b.mid.x) - b.hw < 0.98 && Math.min(b.head.y, b.feet.y) < 1 && Math.max(b.head.y, b.feet.y) > -1;
    if (!midIn && !overlap) { n.score = 0; n.who = a; n.parts = { frame: 0 }; n.notes.push({ v: -30, c: 'miss', s: `${a.name || '#' + a.num} isn’t in the frame.` }); if (!best || 0 > best.score) best = best || n; continue; }
    const size = b.h / 2; // fraction of frame height
    let frame = fullIn ? 15 : midIn ? 7 : 2;
    if (size >= 0.3 && size <= 0.8) frame += 10; else if (size >= 0.16) frame += 5; else if (size > 0.8) frame += 4;
    if (!midIn) n.notes.push({ v: -16, c: 'clip', s: `You clipped ${a.name || '#' + a.num} — most of him is out of the frame.` });
    else if (!fullIn) n.notes.push({ v: -8, c: 'clip', s: size > 0.8 ? 'Cropped tight — his helmet or feet are cut off.' : 'Part of him is out of the frame.' });
    if (size < 0.16) n.notes.push({ v: -12, c: 'small', s: `He’s tiny in the frame (${Math.round(size * 100)}% of its height). Zoom in.` });
    else if (size >= 0.3 && size <= 0.8 && fullIn) n.notes.push({ v: 6, s: 'He fills the frame without cropping him.' });
    // thirds: horizontal thirds at x = +-1/3, upper third line for the helmet
    const cx = b.mid.x, cy = (b.head.y + b.mid.y) / 2;
    const d3 = Math.min(Math.hypot(cx - 1 / 3, cy - 1 / 3), Math.hypot(cx + 1 / 3, cy - 1 / 3), Math.hypot(cx - 1 / 3, cy + 1 / 3), Math.hypot(cx + 1 / 3, cy + 1 / 3), Math.abs(cx - 1 / 3) + 0.15, Math.abs(cx + 1 / 3) + 0.15);
    let thirds = midIn ? Math.round(15 * THREE.MathUtils.clamp(1 - (d3 - 0.12) / 0.45, 0, 1)) : 0;
    if (Math.abs(cx) < 0.12 && size < 0.6) n.notes.push({ v: -4, c: 'center', s: 'Dead center. Put him on a third and leave room for where he’s going.' });
    else if (thirds >= 12) n.notes.push({ v: 4, s: 'He sits on a third, with room in front of him.' });
    // timing
    const timing = Math.round(25 * Math.min(1, peak.s / Math.max(0.5, peak.k.w)) * (peak.k.who.includes(a.num) ? 1 : 0.75));
    const dt = t - peak.k.t;
    if (timing >= 22) n.notes.push({ v: 10, s: `Shot right on ${peak.k.label}.` });
    else if (Math.abs(dt) < 0.6) n.notes.push({ v: -10, c: dt < 0 ? 'early' : 'late', s: `${Math.abs(dt).toFixed(2)}s ${dt < 0 ? 'early' : 'late'} for ${peak.k.label}.` });
    else n.notes.push({ v: -14, c: 'idle', s: 'Nothing’s happening in this frame. Shoot the action.' });
    // ball
    const ballRel = sim.p.kind !== 'run' || t > 0.5;
    let ballS = 0;
    if (ballIn && Math.hypot(bp.x - b.mid.x, bp.y - b.mid.y) < 0.7) { ballS = 10; if (ball.air) n.notes.push({ v: 5, s: 'The ball is in the frame with him.' }); }
    else if (ballIn) ballS = 5;
    else if (ballRel && peak.k.label.match(/catch|ball|throw/)) n.notes.push({ v: -6, c: 'noball', s: 'No ball in the frame.' });
    // face
    const fx = Math.sin(st.f), fz = Math.cos(st.f);
    const tx = cam.position.x - st.x, tz = cam.position.z - st.z, tl = Math.hypot(tx, tz) || 1;
    const dot = (fx * tx + fz * tz) / tl;
    const face = dot > 0.3 ? 10 : dot > -0.2 ? 5 : 0;
    if (face === 0) n.notes.push({ v: -9, c: 'face', s: fx < 0 ? 'You got the back of his helmet. He\u2019s facing the quarterback \u2014 stand short of the play to see his face.' : 'You got the back of his helmet. Stand downfield of the play to see his face.' });
    else if (face === 10) n.notes.push({ v: 5, s: 'His facemask points at you.' });
    // sharp + clear
    let clear = 15, blocked = false;
    const sharp = Math.abs(b.depth - focus.d) < Math.max(1.4, focus.d * 0.06);
    if (!sharp) { clear -= 8; n.notes.push({ v: -8, c: 'focus', s: `Focus landed ${focus.d > b.depth ? 'behind' : 'in front of'} him — your reticle locked onto someone else.` }); }
    for (const o of Object.values(byId)) {
      if (o === st || !o.vis) continue;
      const ob = actorBox(cam, o);
      if (ob.mid.z < 1 && ob.depth < b.depth - 0.35 && Math.abs(ob.mid.x - b.mid.x) < ob.hw * 0.85 + b.hw * 0.25 && b.mid.y < Math.max(ob.head.y, ob.feet.y) && b.mid.y > Math.min(ob.head.y, ob.feet.y)) {
        clear = 0; blocked = true; n.notes.push({ v: -25, c: 'blocked', s: `${o.who} is blocking him.` }); break;
      }
    }
    clear = Math.max(0, clear);
    // rare moments
    const rares = [];
    for (const r of sim.p.rare || []) {
      if (t < r.t0 || t > r.t1) continue;
      const ok = r.need.every((num) => { const s2 = Object.values(byId).find((s) => s.num === num && s.team !== 'REF'); return s2 && inF(actorBox(cam, s2).mid); });
      const big = size >= 0.12;
      const near = !r.near || Math.abs(photogPos.x - (sim.x0 + r.near.dx)) < r.near.r;
      if (ok && big && near && !blocked && midIn && (!r.ball || ballIn)) rares.push(r.id);
    }
    const parts = { frame, thirds, timing, ball: ballS, face, clear };
    let score = (frame + thirds + timing + ballS + face + clear) * w * (blocked ? 0.55 : 1);
    score += rares.length * 15;
    rares.forEach((id) => n.notes.push({ v: 20, s: `${RARE_LABELS[id]} — a shot the magazine will want.` }));
    n.score = Math.round(Math.min(100, score)); n.parts = parts; n.rares = rares; n.who = a; n.size = size; n.dt = dt; n.peak = peak.k.label;
    if (!best || n.score > best.score) best = n;
  }
  if (!best) best = { score: 0, parts: {}, cx: 0, notes: [{ v: -30, s: 'Nobody who matters is in this frame.' }], rares: [] };
  best.rares = best.rares || [];
  best.notes.sort((p, q) => Math.abs(q.v) - Math.abs(p.v));
  return best;
}

// Why one shot beat another, in the editor's words.
export function compareNotes(mine, theirs) {
  const P = mine.parts || {}, Q = theirs.parts || {};
  const why = {
    timing: ['She fired on the moment.', 'You fired on the moment.'],
    face: ['Her angle shows his face; yours shows his back. Get downfield of the play.', 'Your angle shows his face; hers shows his back.'],
    frame: ['She filled the frame. Zoom in until he’s a third of the frame or more.', 'You filled the frame; she left him small.'],
    thirds: ['She put him on a third with room to run into.', 'Your framing puts him on a third; hers is centered.'],
    ball: ['Her frame has the ball in it.', 'Your frame has the ball; hers doesn’t.'],
    clear: ['Hers is sharp and clean; yours is soft or blocked.', 'Yours is sharp and clean; hers is soft or blocked.'],
  };
  const diffs = Object.keys(why).map((k) => ({ k, d: (Q[k] || 0) - (P[k] || 0) })).sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
  const out = [];
  const rm = (mine.rares || []).length, rt = (theirs.rares || []).length;
  if (theirs.miss) out.push({ s: 'She guessed the wrong side and was late to it.', good: true });
  if (rt > rm) out.push({ s: `She got the ${RARE_LABELS[theirs.rares[0]]}.`, good: false });
  if (rm > rt) out.push({ s: `You got the ${RARE_LABELS[mine.rares[0]]}. She didn’t.`, good: true });
  for (const { k, d } of diffs.slice(0, 2)) if (Math.abs(d) >= 3) out.push(d > 0 ? { s: why[k][0], good: false } : { s: why[k][1], good: true });
  if (!out.length) out.push({ s: 'Close call. Tiny differences decided it.', good: true });
  return out;
}

// Live viewfinder checks for one player: face toward you, ball with him, on a third. Same rules the editor uses.
export function liveChecks(cam, st, ball) {
  const b = actorBox(cam, st);
  if (b.mid.z >= 1 || Math.abs(b.mid.x) > 1.05 || Math.abs(b.mid.y) > 1.05) return { face: 0, ball: 0, third: 0, size: b.h / 2 };
  const fx = Math.sin(st.f), fz = Math.cos(st.f), tx = cam.position.x - st.x, tz = cam.position.z - st.z, tl = Math.hypot(tx, tz) || 1;
  const dot = (fx * tx + fz * tz) / tl;
  const bp = proj(cam, ball.x, ball.y, ball.z);
  const ballOk = inF(bp, -0.02) && Math.hypot(bp.x - b.mid.x, bp.y - b.mid.y) < 0.7;
  const cx = b.mid.x, cy = (b.head.y + b.mid.y) / 2;
  const d3 = Math.min(Math.hypot(cx - 1 / 3, cy - 1 / 3), Math.hypot(cx + 1 / 3, cy - 1 / 3), Math.hypot(cx - 1 / 3, cy + 1 / 3), Math.hypot(cx + 1 / 3, cy + 1 / 3), Math.abs(cx - 1 / 3) + 0.15, Math.abs(cx + 1 / 3) + 0.15);
  return { face: dot > 0.3 ? 2 : dot > -0.2 ? 1 : 0, ball: ballOk ? 2 : inF(bp, -0.02) ? 1 : 0, third: d3 < 0.22 ? 2 : d3 < 0.36 ? 1 : 0, size: b.h / 2 };
}
