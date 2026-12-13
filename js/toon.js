// Cel-shaded materials: two-step toon ramp, region colors per vertex, thin rim, inverted-hull ink outline.
import * as THREE from 'three';
export const INK = new THREE.Color('#1b1a2e');

let ramp;
export function toonRamp() {
  if (ramp) return ramp;
  const d = new Uint8Array([120, 120, 120, 255, 255, 255, 255, 255]);
  ramp = new THREE.DataTexture(d, 2, 1, THREE.RGBAFormat);
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter; ramp.needsUpdate = true;
  return ramp;
}

// Region ids written into the 'region' vertex attribute.
export const R = { SKIN: 0, JERSEY: 1, PANTS: 2, SOCKS: 3, CLEATS: 4, HAT: 5, HIDE: 6, INK: 7 };

// colors: array of 8 hex strings indexed by region. stripe: ref stripes on the jersey region.
export function regionToon(colors, { stripe = 0, instanced = false } = {}) {
  const m = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: toonRamp() });
  m.userData.rc = { value: colors.map((c) => new THREE.Color(c)) };
  m.userData.stripe = { value: stripe };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uRC = m.userData.rc; sh.uniforms.uStripe = m.userData.stripe;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float region;\nflat varying float vRegion;\nvarying vec3 vBind;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRegion = region; vBind = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uRC[8];\nuniform float uStripe;\nflat varying float vRegion;\nvarying vec3 vBind;')
      .replace('#include <color_fragment>', `
        int ri = int(vRegion + 0.5);
        if (ri == 6) discard;
        vec3 rc = uRC[ri];
        ${instanced ? '#if defined(USE_COLOR) || defined(USE_INSTANCING_COLOR)\n if (ri == 1) rc = vColor.rgb;\n#endif' : ''}
        if (uStripe > 0.5 && ri == 1 && fract(vBind.x * 22.0) > 0.5) rc = vec3(0.09, 0.08, 0.12);
        diffuseColor.rgb *= rc;`)
      .replace('#include <opaque_fragment>', `
        float rimK = 1.0 - max(dot(normal, normalize(vViewPosition)), 0.0);
        outgoingLight += step(0.74, rimK) * diffuseColor.rgb * 0.28;
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'regionToon' + (instanced ? 'I' : '');
  return m;
}

export function plainToon(color) {
  const m = new THREE.MeshToonMaterial({ color, gradientMap: toonRamp() });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
      float rimK = 1.0 - max(dot(normal, normalize(vViewPosition)), 0.0);
      outgoingLight += step(0.74, rimK) * diffuseColor.rgb * 0.28;
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'plainToon';
  return m;
}

// Inverted hull: back faces pushed out along the normal, drawn in ink. Thickness in object units,
// updated per actor each frame so it stays ~3 px on screen and grows a little with zoom.
export function outlineMat(thick = 0.01) {
  const m = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });
  m.userData.thick = { value: thick };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uThick = m.userData.thick;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uThick;\nattribute float region;\nattribute vec3 onormal;\nflat varying float vRegion;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRegion = region;\ntransformed += normalize(onormal + vec3(0.0, 1e-5, 0.0)) * uThick;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nflat varying float vRegion;')
      .replace('void main() {', 'void main() {\nif (vRegion > 5.5 && vRegion < 6.5) discard;');
  };
  m.customProgramCacheKey = () => 'outline';
  return m;
}

// Give a geometry a constant region attribute (for props without one).
export function setRegion(geo, r) {
  const n = geo.attributes.position.count;
  geo.setAttribute('region', new THREE.BufferAttribute(new Float32Array(n).fill(r), 1));
  return geo;
}

// Smooth normals keyed by position, so the hull of a flat-shaded mesh stays closed.
export function addOutlineNormals(geo) {
  if (geo.attributes.onormal) return geo;
  const p = geo.attributes.position, n = geo.attributes.normal, map = new Map();
  const key = (i) => `${Math.round(p.getX(i) * 2000)},${Math.round(p.getY(i) * 2000)},${Math.round(p.getZ(i) * 2000)}`;
  for (let i = 0; i < p.count; i++) { const k = key(i); const v = map.get(k) || [0, 0, 0]; v[0] += n.getX(i); v[1] += n.getY(i); v[2] += n.getZ(i); map.set(k, v); }
  const out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const v = map.get(key(i)); const l = Math.hypot(v[0], v[1], v[2]) || 1; out.set([v[0] / l, v[1] / l, v[2] / l], i * 3); }
  geo.setAttribute('onormal', new THREE.BufferAttribute(out, 3));
  return geo;
}
