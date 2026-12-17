// Motion aim in the real game, fed synthetic deviceorientation events: offered on the title only where the page is not framed,
// turning nudges the framing with the lens up after the snap, drag still adds, every snap re-centers, and OFF turns it off.
// Needs the dev server on :8765.
import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const fail = async (m) => { console.log('FAIL', m); await b.close(); process.exit(1); };
const ok = (m) => console.log('ok', m);
const page = async (url) => { const p = await b.newPage(); await p.setViewport({ width: 375, height: 812, isMobile: true, hasTouch: true }); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); await p.goto(url); return { p, errs }; };
// hold the phone at (alpha, beta) for n frames of real time, stepping the game alongside
const hold = (p, alpha, beta, n = 40) => p.evaluate(async (alpha, beta, n) => {
  for (let i = 0; i < n; i++) { dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha, beta, gamma: 0 })); __game.step(1 / 60, 1); await new Promise((r) => setTimeout(r, 16)); }
  return { ...__game.G.motionOff };
}, alpha, beta, n);

{ // framed, like Claude's viewer: no motion row
  const { p } = await page('http://localhost:8765/tools/frame.html');
  const f = await (await p.$('iframe')).contentFrame(); await f.waitForFunction('window.__ready', { timeout: 90000 });
  if (await f.$('#screen .mot')) await fail('motion aim offered inside a frame'); ok('framed page: no motion aim row');
  await p.close();
}
const { p, errs } = await page('http://localhost:8765/index.html?test=1');
await p.waitForFunction('window.__ready', { timeout: 90000 });
const row = await p.evaluate(() => { const m = document.querySelector('#screen .mot'); return m && { on: m.getAttribute('aria-pressed'), h: m.getBoundingClientRect().height, bottom: document.getElementById('tutBtn').getBoundingClientRect().bottom }; });
if (!row || row.on !== 'true' || row.h < 44 || row.bottom > 812) await fail('motion row ' + JSON.stringify(row)); ok('top-level page: MOTION AIM row, on by default, title still fits');
await p.tap('#startBtn');
await p.waitForFunction(() => __game.G.phase === 'pre', { timeout: 5000 });
await hold(p, 30, 90, 10);
await p.evaluate(() => { let n = 0; while (__game.G.t < 1.0 && n++ < 900) __game.step(1 / 30, 1); __game.setZoom(3); });
let o = await hold(p, 30, 90, 20);
if (Math.abs(o.x) > 0.01 || Math.abs(o.y) > 0.01) await fail('not neutral at the snap ' + JSON.stringify(o)); ok('neutral at the snap');
o = await hold(p, 24, 90);
if (!(Math.abs(o.x - 0.29) < 0.04) || Math.abs(o.y) > 0.02) await fail('turning right 6 degrees ' + JSON.stringify(o)); ok(`turn right 6 degrees: framing ${o.x.toFixed(2)}`);
o = await hold(p, 24, 96);
if (!(o.y > 0.2)) await fail('tipping up ' + JSON.stringify(o)); ok(`tip up 6 degrees: framing ${o.y.toFixed(2)}`);
// the camera really turns: compare where it looks with and without the tilt offset
const dz = await p.evaluate(() => { const G = __game.G, d = __game.cam.getWorldDirection(new __game.cam.position.constructor()); return Math.atan2(Math.sin(Math.atan2(d.x, d.z) - G.yaw), Math.cos(Math.atan2(d.x, d.z) - G.yaw)); });
if (Math.abs(dz) > 0.05) await fail('camera look strays from aim by ' + dz); ok('camera follows the tilted aim');
// next snap re-centers on however you're holding it
await p.evaluate(() => { let n = 0; while (__game.G.phase !== 'sheet' && n++ < 400) __game.step(1 / 30, 1); });
await p.tap('#nextBtn'); await p.waitForFunction(() => __game.G.idx === 1, { timeout: 5000 });
await p.evaluate(() => { __game.ready(); let n = 0; while (__game.G.t < 1.0 && n++ < 900) __game.step(1 / 30, 1); __game.setZoom(3); });
o = await hold(p, 24, 96, 20);
if (Math.abs(o.x) > 0.01 || Math.abs(o.y) > 0.01) await fail('snap 2 did not re-center ' + JSON.stringify(o)); ok('snap 2 re-centers on the new hold');
// OFF in settings: no motion
await p.evaluate(() => { __game.store.motion = false; });
o = await hold(p, 10, 96, 10);
if (o.x || o.y) await fail('motion off still moves ' + JSON.stringify(o)); ok('MOTION AIM off: no effect');
if (errs.length) await fail('page errors ' + errs);
ok('all');
await b.close();
