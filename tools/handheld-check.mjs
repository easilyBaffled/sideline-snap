// Handheld lens checks in the real game: a flick keeps the framing coasting after release, the long lens sways a little, a new lock
// clunks (bracket pulse plus a small settle kick), and reduced motion turns sway and kick off. Needs the dev server on :8765.
import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const fail = async (m) => { console.log('FAIL', m); await b.close(); process.exit(1); };
const ok = (m) => console.log('ok', m);
async function live(reduced) {
  const p = await b.newPage(); await p.setViewport({ width: 375, height: 812, isMobile: true, hasTouch: true });
  if (reduced) await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/index.html?test=1'); await p.waitForFunction('window.__ready', { timeout: 90000 });
  await p.evaluate(() => { __game.start(); __game.ready(); let n = 0; while (__game.G.t < 1.0 && n++ < 900) __game.step(1 / 30, 1); __game.setZoom(3); __game.step(1 / 60, 10); });
  return { p, errs };
}
// how far the camera looks away from the game's own aim (yaw/pitch), in radians
const offAim = (p) => p.evaluate(() => { const d = __game.cam.getWorldDirection(new __game.cam.position.constructor()); const G = __game.G;
  const y = Math.atan2(d.x, d.z), pt = Math.asin(d.y); return Math.hypot(Math.atan2(Math.sin(y - G.yaw), Math.cos(y - G.yaw)), pt - G.pitch); });

{ // flick
  const { p, errs } = await live(false);
  const vf = await p.evaluate(() => __game.VF()), cx = vf.x + vf.w / 2, cy = vf.y + vf.h / 2;
  await p.touchscreen.touchStart(cx - 30, cy);
  for (let i = 1; i <= 6; i++) { await p.touchscreen.touchMove(cx - 30 + i * 8, cy); }
  await p.touchscreen.touchEnd();
  const atRelease = await p.evaluate(() => new Promise((r) => setTimeout(() => r(__game.G.frameOff.x), 50))); // nothing moves until the game steps
  const after = await p.evaluate(() => { __game.step(1 / 60, 15); return __game.G.frameOff.x; });
  if (!(after - atRelease > 0.02)) await fail(`flick did not coast: ${atRelease.toFixed(3)} -> ${after.toFixed(3)}`);
  const rest = await p.evaluate(() => { __game.step(1 / 60, 60); const a = __game.G.frameOff.x; __game.step(1 / 60, 10); return Math.abs(__game.G.frameOff.x - a); });
  if (rest > 0.002) await fail('flick never stops: ' + rest); ok(`flick coasts ${(after - atRelease).toFixed(3)} after release, then stops`);
  // sway: the camera breathes a little around the aim, and never far
  let lo = 1, hi = 0; for (let i = 0; i < 40; i++) { await p.evaluate(() => __game.step(1 / 30, 1)); const o = await offAim(p); lo = Math.min(lo, o); hi = Math.max(hi, o); }
  const vfov = await p.evaluate(() => __game.cam.fov * Math.PI / 180);
  if (!(hi > 0.0005 * vfov && hi < 0.03 * vfov)) await fail(`sway out of range: ${(hi / vfov).toFixed(4)} of the view`); ok(`lens sway up to ${(hi / vfov * 100).toFixed(2)}% of the view`);
  // clunk: drop the lock, the reticle finds someone, the bracket pulses and the settle kicks
  const c = await p.evaluate(() => { __game.G.lock = null; __game.step(1 / 60, 1); const k = Math.hypot(__game.G.settleOff.x, __game.G.settleOff.y);
    return { lock: !!__game.G.lock, clunk: document.getElementById('af').classList.contains('clunk'), k }; });
  if (!c.lock || !c.clunk || !(c.k > 0)) await fail('no clunk on a new lock ' + JSON.stringify(c)); ok('new lock: bracket pulse and settle kick');
  if (errs.length) await fail('page errors ' + errs); await p.close();
}
{ // reduced motion
  const { p, errs } = await live(true);
  let hi = 0; for (let i = 0; i < 20; i++) { await p.evaluate(() => __game.step(1 / 30, 1)); hi = Math.max(hi, await offAim(p)); }
  const k = await p.evaluate(() => { __game.G.lock = null; __game.step(1 / 60, 1); return Math.hypot(__game.G.settleOff.x, __game.G.settleOff.y); });
  if (hi > 1e-6 || k > 0) await fail(`reduced motion still moves the lens: sway ${hi}, kick ${k}`); ok('reduced motion: no sway, no kick');
  if (errs.length) await fail('page errors ' + errs); await p.close();
}
ok('all');
await b.close();
