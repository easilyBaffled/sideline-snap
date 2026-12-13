// Stadium: turf, painted lines as geometry (crisp at 400mm), end zones, goalposts, stands, seated crowd.
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/addons/utils/BufferGeometryUtils.js';
import { bakePose } from './models.js';
import { regionToon, plainToon, setRegion } from './toon.js';
import { TEAMS } from '../data/teams.js';
import { GAME } from '../data/drive.js';

const C = { turf: '#3f9b4a', turfShadow: '#2c6e45', paint: '#f4f1e6', sky: '#7cc6ef', skyBand: '#4f9fd8',
  stands: '#3a3f6b', standsShadow: '#262a4f', ink: '#1b1a2e', gold: '#ffd23f' };
const HALF_W = 26.65;

function strip(x0, x1, z0, z1, y = 0.02) {
  const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0); g.rotateX(-Math.PI / 2); g.translate((x0 + x1) / 2, y, (z0 + z1) / 2); return g;
}

function textTex(text, color, { w = 1024, h = 256, font = '800 200px Rubik', stroke = null } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'); x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle';
  if (stroke) { x.lineWidth = 14; x.lineJoin = 'round'; x.strokeStyle = stroke; x.strokeText(text, w / 2, h / 2 + 8); }
  x.fillStyle = color; x.fillText(text, w / 2, h / 2 + 8);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export function buildWorld(scene) {
  scene.background = new THREE.Color(C.sky);
  scene.add(new THREE.HemisphereLight('#dfeeff', '#5a5f9a', 1.15));
  const sun = new THREE.DirectionalLight('#fff4dc', 2.3); sun.position.set(30, 60, 45); scene.add(sun);

  // turf with mowing stripes every 5 yards
  const sd = new Uint8Array(24 * 4);
  const a = new THREE.Color(C.turf), b = new THREE.Color(C.turf).offsetHSL(0, 0, 0.035);
  for (let i = 0; i < 24; i++) { const c = i % 2 ? a : b; sd.set([c.r * 255, c.g * 255, c.b * 255, 255], i * 4); }
  const st = new THREE.DataTexture(sd, 24, 1); st.magFilter = st.minFilter = THREE.NearestFilter; st.colorSpace = THREE.SRGBColorSpace; st.needsUpdate = true;
  const field = new THREE.Mesh(strip(-60, 60, -HALF_W, HALF_W, 0), new THREE.MeshLambertMaterial({ map: st }));
  scene.add(field);
  const apron = new THREE.Mesh(strip(-90, 90, -60, 60, -0.01), new THREE.MeshLambertMaterial({ color: C.turfShadow }));
  scene.add(apron);

  // end zones
  for (const [abbr, x0, x1, rot] of [[GAME.home, 50, 60, -Math.PI / 2], [GAME.away, -60, -50, Math.PI / 2]]) {
    const T = TEAMS[abbr];
    scene.add(new THREE.Mesh(strip(x0, x1, -HALF_W, HALF_W, 0.005), new THREE.MeshLambertMaterial({ color: T.endzone })));
    const tg = new THREE.PlaneGeometry(36, 7.5); tg.rotateX(-Math.PI / 2); tg.rotateY(rot); tg.translate((x0 + x1) / 2, 0.03, 0);
    scene.add(new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ map: textTex(T.nick, T.endzoneText, { stroke: C.ink }), transparent: true, depthWrite: false })));
  }

  // painted lines
  const L = [];
  const lw = 0.17;
  L.push(strip(-62, 62, HALF_W, HALF_W + 2), strip(-62, 62, -HALF_W - 2, -HALF_W));
  L.push(strip(60, 62, -HALF_W, HALF_W), strip(-62, -60, -HALF_W, HALF_W));
  for (let x = -50; x <= 50; x += 5) L.push(strip(x - lw / 2, x + lw / 2, -HALF_W, HALF_W));
  for (let x = -49; x <= 49; x++) {
    if (x % 5 === 0) continue;
    for (const z of [-3.08, 3.08]) L.push(strip(x - lw / 2, x + lw / 2, z - 0.33, z + 0.33));
    for (const z of [HALF_W - 0.5, -HALF_W + 0.5]) L.push(strip(x - lw / 2, x + lw / 2, z - 0.33, z + 0.33));
  }
  scene.add(new THREE.Mesh(mergeGeometries(L), new THREE.MeshBasicMaterial({ color: C.paint })));

  // yard numbers
  const numMats = {};
  for (let x = -40; x <= 40; x += 10) {
    const yd = 50 - Math.abs(x);
    const key = String(yd);
    if (!numMats[key]) numMats[key] = new THREE.MeshBasicMaterial({ map: textTex(key.split('').join(' '), C.paint, { w: 512, h: 256, font: '800 210px Rubik' }), transparent: true, depthWrite: false });
    for (const side of [1, -1]) {
      const g = new THREE.PlaneGeometry(4.8, 2.4); g.rotateX(-Math.PI / 2); if (side < 0) g.rotateY(Math.PI); g.translate(x, 0.03, side * (HALF_W - 9));
      scene.add(new THREE.Mesh(g, numMats[key]));
    }
  }

  // goalposts
  const gp = [];
  for (const s of [1, -1]) {
    const xg = 60 * s + 0.4 * s;
    const base = new THREE.CylinderGeometry(0.18, 0.2, 3.4, 10); base.translate(xg + 0.7 * s, 1.7, 0);
    const neck = new THREE.CylinderGeometry(0.12, 0.12, 0.9, 8); neck.rotateZ(Math.PI / 2); neck.translate(xg + 0.3 * s, 3.33, 0);
    const bar = new THREE.CylinderGeometry(0.1, 0.1, 6.17, 8); bar.rotateX(Math.PI / 2); bar.translate(xg - 0.1 * s, 3.33, 0);
    const up1 = new THREE.CylinderGeometry(0.07, 0.08, 10, 8); up1.translate(xg - 0.1 * s, 8.33, 3.08);
    const up2 = up1.clone(); up2.translate(0, 0, -6.16);
    gp.push(base, neck, bar, up1, up2);
  }
  scene.add(new THREE.Mesh(mergeGeometries(gp), plainToon(C.gold)));

  // stands on all four sides
  const tiers = [], rows = [];
  const stand = (axis, start, dir, from, to, nRows, crowdRows) => {
    for (let r = 0; r < nRows; r++) {
      const d0 = start + dir * r * 1.3, h = 1.6 + r * 0.65;
      const g = axis === 'z' ? new THREE.BoxGeometry(to - from, h, 1.3) : new THREE.BoxGeometry(1.3, h, to - from);
      if (axis === 'z') g.translate((from + to) / 2, h / 2, d0 + dir * 0.65); else g.translate(d0 + dir * 0.65, h / 2, (from + to) / 2);
      tiers.push(g);
      if (r < crowdRows) rows.push({ axis, d: d0 + dir * 0.75, h, from, to, dir });
    }
    const top = start + dir * nRows * 1.3, hTop = 1.6 + nRows * 0.65;
    const wall = axis === 'z' ? new THREE.BoxGeometry(to - from, hTop + 6, 1.2) : new THREE.BoxGeometry(1.2, hTop + 6, to - from);
    if (axis === 'z') wall.translate((from + to) / 2, (hTop + 6) / 2, top + dir * 0.6); else wall.translate(top + dir * 0.6, (hTop + 6) / 2, (from + to) / 2);
    tiers.push(wall);
  };
  stand('z', -33.5, -1, -66, 66, 14, 7);
  stand('z', 34.5, 1, -66, 66, 10, 3);
  stand('x', 69, 1, -34, 34, 12, 5);
  stand('x', -69, -1, -34, 34, 12, 5);
  scene.add(new THREE.Mesh(mergeGeometries(tiers), plainToon(C.stands)));
  // facade ink band + sky band behind the bowl
  const band = new THREE.CylinderGeometry(160, 160, 40, 48, 1, true); band.translate(0, 8, 0);
  scene.add(new THREE.Mesh(band, new THREE.MeshBasicMaterial({ color: C.skyBand, side: THREE.BackSide })));

  // crowd: baked seated pose, instanced, 3 skin tones, shirt color per instance
  const crowdGeo = bakePose('sit', 0.2);
  const shirtPool = [TEAMS.NYG.helmet, TEAMS.NE.jersey, TEAMS.NYG.trim, TEAMS.NE.trim, '#f4f1e6', TEAMS.NE.pants, '#f4f1e6', TEAMS.NYG.helmet];
  const skins = ['#f1c7a1', '#c98e62', '#7a4b2c'];
  const spots = [];
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const rw of rows) for (let u = rw.from + 0.7; u < rw.to - 0.7; u += 1.6) { if (rnd() < 0.12) continue; spots.push({ ...rw, u: u + (rnd() - 0.5) * 0.3 }); }
  const cheer = { value: 0 }, time = { value: 0 };
  const meshes = skins.map((sk) => {
    const mat = regionToon([sk, '#ffffff', '#3a3f6b', '#3a3f6b', '#1b1a2e', '#3a2a22', '#000', '#1b1a2e'], { instanced: true });
    const prev = mat.onBeforeCompile;
    mat.onBeforeCompile = (sh) => {
      prev(sh); sh.uniforms.uCheer = cheer; sh.uniforms.uTime = time;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uCheer; uniform float uTime;')
        .replace('#include <project_vertex>', `
          #ifdef USE_INSTANCING
          float ph = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.91;
          transformed.y += uCheer * (0.06 + 0.05 * abs(sin(uTime * 7.0 + ph * 3.0)));
          #endif
          #include <project_vertex>`);
    };
    return mat;
  });
  const groups = [[], [], []];
  spots.forEach((s, i) => groups[Math.floor(rnd() * 3)].push(s));
  const crowd = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(2.4, 2.4, 2.4), p = new THREE.Vector3();
  groups.forEach((list, gi) => {
    const im = new THREE.InstancedMesh(crowdGeo, meshes[gi], list.length);
    list.forEach((s, i) => {
      const face = s.axis === 'z' ? (s.dir < 0 ? 0 : Math.PI) : (s.dir < 0 ? Math.PI / 2 : -Math.PI / 2);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), face);
      if (s.axis === 'z') p.set(s.u, s.h - 0.15, s.d); else p.set(s.d, s.h - 0.15, s.u);
      m4.compose(p, q, sc); im.setMatrixAt(i, m4);
      im.setColorAt(i, new THREE.Color(shirtPool[Math.floor(rnd() * shirtPool.length)]));
    });
    im.frustumCulled = false;
    scene.add(im); crowd.push(im);
  });
  return { cheer, time, crowdCount: spots.length, crowdTris: crowdGeo.attributes.position.count / 3 };
}
