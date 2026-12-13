// Models: Kenney "Mini Arena" CC0 rig (body + head) re-skinned into football players, officials,
// a rival photographer and a seated crowd. Helmets, pads, ball and camera are modeled here
// as lathe/extrude/tube geometry (shaped props, not placeholder boxes).
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from '../vendor/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from '../vendor/addons/utils/BufferGeometryUtils.js';
import { R, setRegion } from './toon.js';

export const LIB = {};

export async function loadModels(url) {
  // The model ships as base64 GLB inside JSON (the host serves .json but not .glb).
  const res = await fetch(url); const j = await res.json();
  const bin = Uint8Array.from(atob(j.glb), (c) => c.charCodeAt(0)).buffer;
  const g = await new GLTFLoader().parseAsync(bin, url.replace(/[^/]*$/, ''));
  LIB.gltf = g;
  LIB.clips = Object.fromEntries(g.animations.map((a) => [a.name, a]));
  let body, head;
  g.scene.traverse((o) => { if (o.name === 'body-mesh') body = o; if (o.name === 'head-mesh') head = o; });
  // classify texels of the palette texture for the head mesh
  const img = body.material.map.image;
  const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
  const cx = cv.getContext('2d'); cx.drawImage(img, 0, 0);
  const px = cx.getImageData(0, 0, cv.width, cv.height).data;
  const sample = (u, v) => { const x = Math.min(cv.width - 1, Math.max(0, Math.floor(u * cv.width))); const y = Math.min(cv.height - 1, Math.max(0, Math.floor(v * cv.height))); const i = (y * cv.width + x) * 4; return [px[i], px[i + 1], px[i + 2]]; };

  // Regions are assigned per triangle (centroid), so a face never straddles two colors.
  body.geometry = body.geometry.toNonIndexed(); head.geometry = head.geometry.toNonIndexed();
  const bones = body.skeleton.bones.map((b) => b.name);
  const bg = body.geometry, pos = bg.attributes.position, si = bg.attributes.skinIndex, sw = bg.attributes.skinWeight;
  const reg = new Float32Array(pos.count);
  const domBone = (i) => { let best = 0, bw = -1; for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; best = si.getComponent(i, k); } } return bones[best]; };
  for (let f = 0; f < pos.count; f += 3) {
    const y = (pos.getY(f) + pos.getY(f + 1) + pos.getY(f + 2)) / 3, x = Math.abs((pos.getX(f) + pos.getX(f + 1) + pos.getX(f + 2)) / 3);
    const name = domBone(f);
    let r = R.JERSEY;
    if (name.startsWith('leg')) r = y < 0.035 ? R.CLEATS : y < 0.085 ? R.SOCKS : R.PANTS;
    else if (name === 'torso') r = y < 0.215 ? R.PANTS : R.JERSEY;
    else if (name.startsWith('arm')) r = x > 0.345 ? R.SOCKS : x > 0.27 ? R.SKIN : R.JERSEY;
    else if (name === 'root') r = R.PANTS;
    reg[f] = reg[f + 1] = reg[f + 2] = r;
  }
  bg.setAttribute('region', new THREE.BufferAttribute(reg, 1));

  const hg = head.geometry, hp = hg.attributes.position, huv = hg.attributes.uv;
  const hreg = new Float32Array(hp.count);
  for (let f = 0; f < hp.count; f += 3) {
    const [r, gg, b] = sample((huv.getX(f) + huv.getX(f + 1) + huv.getX(f + 2)) / 3, (huv.getY(f) + huv.getY(f + 1) + huv.getY(f + 2)) / 3);
    let c = R.HAT;
    if (Math.abs(r - 242) < 12 && Math.abs(gg - 191) < 14) c = R.SKIN;
    else if (Math.abs(r - 241) < 10 && Math.abs(gg - 151) < 12) c = R.SKIN;
    else if (r < 100 && gg < 100 && b < 110) c = R.INK;
    else if (r > 160 && gg < 140 && b < 120) c = R.HIDE; // the red crest
    if ((hp.getY(f) + hp.getY(f + 1) + hp.getY(f + 2)) / 3 > 0.73) c = R.HIDE; // crest stem
    hreg[f] = hreg[f + 1] = hreg[f + 2] = c;
  }
  hg.setAttribute('region', new THREE.BufferAttribute(hreg, 1));
  LIB.bodyGeo = bg; LIB.headGeo = hg;
  return LIB;
}

// Clone a rigged character. Returns { root, body, head, bones, mixer }.
export function cloneRig() {
  const root = SkeletonUtils.clone(LIB.gltf.scene);
  let body, head; const bones = {};
  root.traverse((o) => {
    if (o.name === 'body-mesh') body = o; if (o.name === 'head-mesh') head = o;
    if (o.isBone) bones[o.name] = o;
    if (o.isMesh) o.frustumCulled = false;
  });
  return { root, body, head, bones };
}

// ---------- props ----------
const lathe = (pts, seg = 18, ps = 0, pl = Math.PI * 2) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg, ps, pl);

export function helmetGeos() {
  if (LIB.helmet) return LIB.helmet;
  const crown = lathe([[0.0, 0.272], [0.06, 0.266], [0.105, 0.245], [0.135, 0.21], [0.148, 0.17], [0.15, 0.15]], 18);
  const band = lathe([[0.15, 0.15], [0.148, 0.11], [0.142, 0.07], [0.135, 0.035], [0.128, 0.0]], 18, 0.85, Math.PI * 2 - 1.7);
  const shell = mergeGeometries([crown, band].map((g) => g.toNonIndexed()));
  shell.scale(1, 1, 1.13); shell.computeVertexNormals();
  const face = lathe([[0, 0.17], [0.06, 0.16], [0.09, 0.12], [0.095, 0.08], [0.085, 0.04], [0.05, 0.015], [0, 0.01]], 12);
  face.translate(0, 0.0, 0.02);
  const bars = [];
  const bar = (pts, r = 0.0085) => bars.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 12, r, 5));
  bar([[-0.13, 0.115, 0.095], [-0.07, 0.11, 0.16], [0, 0.108, 0.175], [0.07, 0.11, 0.16], [0.13, 0.115, 0.095]]);
  bar([[-0.12, 0.055, 0.1], [-0.065, 0.045, 0.158], [0, 0.04, 0.172], [0.065, 0.045, 0.158], [0.12, 0.055, 0.1]]);
  bar([[0, 0.13, 0.17], [0, 0.085, 0.178], [0, 0.03, 0.17]]);
  const mask = mergeGeometries(bars);
  const sp = []; for (let i = 0; i <= 16; i++) { const a = 0.18 + (Math.PI + 0.2) * (i / 16); sp.push(new THREE.Vector3(0, 0.125 + 0.152 * Math.sin(a), 0.172 * Math.cos(a))); }
  const stripe = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(sp), 24, 0.016, 5); stripe.scale(1.6, 1, 1);
  const eye = new THREE.CircleGeometry(0.014, 8);
  const eyes = mergeGeometries([eye.clone().translate(-0.035, 0.115, 0.118), eye.clone().translate(0.035, 0.115, 0.118)]);
  LIB.helmet = { shell: setRegion(shell, 0), face: setRegion(face, 0), mask: setRegion(mask, 0), stripe: setRegion(stripe, 0), eyes: setRegion(eyes, 0) };
  return LIB.helmet;
}

export function padsGeo(big) {
  const key = big ? 'padsBig' : 'pads';
  if (LIB[key]) return LIB[key];
  const w = 0.2, d = 0.1, r = 0.06;
  const s = new THREE.Shape();
  s.moveTo(-w + r, -d); s.lineTo(w - r, -d); s.quadraticCurveTo(w, -d, w, -d + r); s.lineTo(w, d - r); s.quadraticCurveTo(w, d, w - r, d);
  s.lineTo(-w + r, d); s.quadraticCurveTo(-w, d, -w, d - r); s.lineTo(-w, -d + r); s.quadraticCurveTo(-w, -d, -w + r, -d);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.035, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 2, curveSegments: 6 });
  g.rotateX(-Math.PI / 2); g.translate(0, 0, 0); if (big) g.scale(1.12, 1.1, 1.1);
  g.computeVertexNormals();
  return (LIB[key] = setRegion(g, 0));
}

export function ballGeo() {
  if (LIB.ball) return LIB.ball;
  const pts = []; for (let i = 0; i <= 12; i++) { const y = -0.25 + 0.5 * (i / 12); pts.push([0.15 * Math.sqrt(Math.max(0, 1 - (y / 0.25) ** 2)) + 0.002, y]); }
  const g = lathe(pts, 14); g.rotateX(Math.PI / 2);
  const lace = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.14, -0.08), new THREE.Vector3(0, 0.152, 0), new THREE.Vector3(0, 0.14, 0.08)]), 6, 0.012, 4);
  return (LIB.ball = { body: setRegion(g, 0), lace: setRegion(lace, 0) });
}

export function cameraGeo() {
  if (LIB.cam) return LIB.cam;
  const lens = lathe([[0.04, 0], [0.045, 0.05], [0.05, 0.22], [0.062, 0.3], [0.062, 0.34], [0.0, 0.34]], 12);
  lens.rotateX(Math.PI / 2);
  const s = new THREE.Shape(); s.moveTo(-0.06, -0.05); s.lineTo(0.06, -0.05); s.lineTo(0.06, 0.04); s.lineTo(0.02, 0.07); s.lineTo(-0.06, 0.05); s.closePath();
  const bodyG = new THREE.ExtrudeGeometry(s, { depth: 0.07, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 1 });
  bodyG.translate(0, 0, -0.08);
  return (LIB.cam = { lens: setRegion(lens, 0), body: setRegion(bodyG, 0) });
}

// Number decal texture
const numCache = new Map();
export function numberTex(num, fill, trim) {
  const key = num + fill + trim;
  if (numCache.has(key)) return numCache.get(key);
  const c = document.createElement('canvas'); c.width = 256; c.height = 192;
  const x = c.getContext('2d');
  x.font = '800 150px Rubik'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.lineJoin = 'round'; x.lineWidth = 22; x.strokeStyle = trim; x.strokeText(String(num), 128, 104);
  x.fillStyle = fill; x.fillText(String(num), 128, 104);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  numCache.set(key, t); return t;
}

// Bake a posed rig into a static geometry (for the crowd).
export function bakePose(clipName, time) {
  const rig = cloneRig();
  const mixer = new THREE.AnimationMixer(rig.root);
  const act = mixer.clipAction(LIB.clips[clipName]); act.play(); mixer.setTime(time);
  rig.root.updateMatrixWorld(true);
  const out = [];
  for (const m of [rig.body, rig.head]) {
    m.skeleton.update();
    const g = m.geometry, n = g.attributes.position.count;
    const p = new Float32Array(n * 3), v = new THREE.Vector3();
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(g.attributes.position, i); m.applyBoneTransform(i, v); p.set([v.x, v.y, v.z], i * 3); }
    const ng = new THREE.BufferGeometry();
    ng.setAttribute('position', new THREE.BufferAttribute(p, 3));
    ng.setAttribute('region', g.attributes.region.clone());
    if (g.index) ng.setIndex(g.index.clone());
    out.push(ng);
  }
  const merged = mergeGeometries(out);
  // drop hidden triangles (the crest) so the crowd costs less
  const rg = merged.attributes.region, keep = [];
  for (let f = 0; f < rg.count; f += 3) if (rg.getX(f) !== R.HIDE) keep.push(f);
  const lean = new THREE.BufferGeometry();
  for (const name of ['position', 'region']) {
    const a = merged.attributes[name], n = a.itemSize, arr = new Float32Array(keep.length * 3 * n);
    keep.forEach((f, i) => { for (let k = 0; k < 3 * n; k++) arr[i * 3 * n + k] = a.array[f * n + k]; });
    lean.setAttribute(name, new THREE.BufferAttribute(arr, n));
  }
  lean.computeVertexNormals();
  return lean;
}
