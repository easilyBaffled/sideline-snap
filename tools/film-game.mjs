// node tools/film-game.mjs <snap 1-12> <outdir> [spot: default|rival|end|<x>] [zoom] [aim: game|pile] [t0 t1]
// Films one snap in the game at 60 fps of game time with the game's own camera (it follows the ball's owner, lens up at <zoom>;
// aim 'pile' instead points it, without lag, at the middle of the baked bodies so the whole contact stays framed; aim 'judge:dx,dy,dz' parks a free camera at that offset from the pile's mean spot; 'solo:dx,dy,dz' does too and hides
// everyone not in the contact),
// from the contact window's start (tContact - 0.6) to tContact + 1.2 unless t0/t1 are given. Writes f0000.jpg... of the
// viewfinder and prints JSON {t0, t1, tContact, frames, endX, endZ, spotX}.
import puppeteer from 'puppeteer-core'; import fs from 'fs';
const [,, snap, dir, spot = 'default', zoom = '2', aim = 'game', a0, a1] = process.argv;
fs.mkdirSync(dir, { recursive: true });
for (const f of fs.readdirSync(dir)) if (/^f\d+\.jpg$/.test(f)) fs.unlinkSync(`${dir}/${f}`);
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage(); await p.setViewport({ width: 375, height: 812, isMobile: true, hasTouch: true });
p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await p.goto('http://localhost:8765/index.html?test=1'); await p.waitForFunction('window.__ready', { timeout: 90000 });
await p.evaluate(() => { __game.store.speed = 1; }); await p.click('#startBtn');
const info = await p.evaluate(async (snap, spot, zoom, a0, a1) => {
  const g = __game, { DRIVE } = await import('/data/drive.js'), CS = await import('/js/contactspec.js');
  const i = +snap - 1; g.beginPlay(i);
  const spec = CS.contactSpec(g.G.sim), tc = spec ? spec.tContact : g.G.sim.p.end ? g.G.sim.p.end.t : 2;
  const t0 = a0 !== undefined ? +a0 : tc - 0.6, t1 = a1 !== undefined ? +a1 : Math.min(g.G.sim.tOver - 1e-3, tc + 1.2);
  g.ready();
  const r = DRIVE[i].rival;
  if (spot === 'rival') { if (r.end !== undefined) g.moveEnd(r.end); else g.moveTo(r.x); }
  else if (spot === 'end') g.moveTo(g.G.sim.endX);
  else if (spot !== 'default') g.moveTo(+spot);
  if (zoom !== 'auto') g.setZoom(+zoom);
  // run up to one second before the window so the camera's follow has settled
  const pre = Math.max(0, Math.round((t0 - 1 - g.G.t) * 60)); g.step(1 / 60, pre);
  while (g.G.t < t0 - 1 / 60 - 1 / 120) g.step(1 / 60, 1);
  if (zoom === 'auto') { // frame about 8 yd of field at the end spot
    const d = Math.hypot(g.cam.position.x - g.G.sim.endX, g.cam.position.z - g.G.sim.endZ);
    g.setZoom(Math.min(8, Math.max(1, 50 / (2 * Math.atan(4 / d) * 180 / Math.PI)))); g.step(1 / 60, 1);
  }
  const vf = g.VF();
  return { t0, t1, tContact: tc, zoom: g.G.zoom, startT: g.G.t, endX: g.G.sim.endX, endZ: g.G.sim.endZ, vf, baked: !!g.bake() };
}, snap, spot, zoom, a0, a1);
let n = 0;
for (;;) {
  const r = await p.evaluate(async (aim) => {
    const g = __game; g.step(1 / 60, 1); // render and read in one task: the canvas has no preserved drawing buffer
    const bk = g.bake();
    if (aim !== 'game' && bk) {
      const C = await import('/js/contact.js'); let x = 0, z = 0, n = 0;
      for (const id of bk.ids) { const s = C.bakeState(bk, id, Math.min(bk.t1, Math.max(bk.t0, g.G.t))); if (s) { x += s.x; z += s.z; n++; } }
      if (aim.startsWith('solo:')) for (const a of g.G.sim.actors) if (!bk.ids.includes(a.id)) { const A = g.actorFor(a.id); if (A) A.group.visible = false; } // only the contact
      if (aim.startsWith('judge:') || aim.startsWith('solo:')) { // a free camera parked at an offset from the pile's mean spot over the window, lens 50 / zoom
        if (!window.__judge) { let jx = 0, jz = 0, m = 0; for (let t = bk.t0; t <= bk.t1; t += 0.05) for (const id of bk.ids) { const s = C.bakeState(bk, id, t); jx += s.x; jz += s.z; m++; } window.__judge = [jx / m, jz / m]; }
        const o = aim.slice(aim.indexOf(':') + 1).split(',').map(Number); g.cam.position.set(window.__judge[0] + o[0], o[1], window.__judge[1] + o[2]);
        g.cam.fov = 50 / g.G.zoom; g.cam.updateProjectionMatrix();
      }
      if (n) { g.cam.lookAt(x / n, 0.8, z / n); g.cam.updateMatrixWorld(); g.step(0, 0); }
    }
    return { img: document.querySelector('canvas').toDataURL('image/jpeg', 0.85), t: g.G.t, phase: g.G.phase };
  }, aim);
  fs.writeFileSync(`${dir}/f${String(n++).padStart(4, '0')}.jpg`, Buffer.from(r.img.split(',')[1], 'base64'));
  if (r.t >= info.t1 || r.phase !== 'live') break;
}
info.frames = n; console.log(JSON.stringify(info)); await b.close();
