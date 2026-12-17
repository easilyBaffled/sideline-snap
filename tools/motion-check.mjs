// Motion aim in the real game, fed synthetic deviceorientation events: offered on the title only where the page is not framed,
// turning nudges the framing with the lens up after the snap, drag still adds, every snap re-centers, and OFF turns it off.
// Needs the dev server on :8765.
import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const fail = async (m) => { console.log('FAIL', m); await b.close(); process.exit(1); };
const ok = (m) => console.log('ok', m);
const page = async (url) => { const p = await b.newPage(); await p.setViewport({ width: 375, height: 812, isMobile: true, hasTouch: true }); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); await p.goto(url); return { p, errs }; };
// hold the phone at (alpha, beta) for n frames of real time, stepping the game alongside; returns where the camera looks
const hold = (p, alpha, beta, n = 40) => p.evaluate(async (alpha, beta, n) => {
  for (let i = 0; i < n; i++) { dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha, beta, gamma: 0 })); __game.step(1 / 60, 1); await new Promise((r) => setTimeout(r, 16)); }
  const c = __game.cam, d = c.getWorldDirection(new c.position.constructor()), r = new c.position.constructor(1, 0, 0).applyQuaternion(c.quaternion);
  return { d: [d.x, d.y, d.z], r: [r.x, r.y, r.z], yaw: __game.G.yaw, t: __game.G.t };
}, alpha, beta, n);
const D = 180 / Math.PI;
// how far the look turned from a to b: to screen-right (positive) and up (positive), in degrees
const turned = (a, b) => ({ right: Math.asin(Math.max(-1, Math.min(1, b.d[0] * a.r[0] + b.d[1] * a.r[1] + b.d[2] * a.r[2]))) * D, up: (Math.asin(b.d[1]) - Math.asin(a.d[1])) * D });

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
const a0 = await hold(p, 30, 90, 20), a1 = await hold(p, 30, 90, 40);
let tr = turned(a0, a1);
if (Math.abs(tr.right) > 0.3 || Math.abs(tr.up) > 0.3) await fail(`the camera moved on its own while the phone held still: ${JSON.stringify(tr)} over ${(a1.t - a0.t).toFixed(2)} s of play`);
ok(`phone still, camera still: ${tr.right.toFixed(2)} deg over ${(a1.t - a0.t).toFixed(2)} s while the play runs`);
const a2 = await hold(p, 24, 90); tr = turned(a1, a2);
if (!(Math.abs(tr.right - 5.6) < 0.8) || Math.abs(tr.up) > 0.5) await fail('turning the phone 6 deg right ' + JSON.stringify(tr)); ok(`turn the phone right 6 deg: the view turns right ${tr.right.toFixed(1)} deg`);
const a3 = await hold(p, 24, 96); tr = turned(a2, a3);
if (!(Math.abs(tr.up - 5.6) < 0.8) || Math.abs(tr.right) > 0.5) await fail('tipping the phone up 6 deg ' + JSON.stringify(tr)); ok(`tip the phone up 6 deg: the view tilts up ${tr.up.toFixed(1)} deg`);
// next snap: neutral is the camera's aim at the snap, however you're holding the phone
await p.evaluate(() => { let n = 0; while (__game.G.phase !== 'sheet' && n++ < 400) __game.step(1 / 30, 1); });
await p.tap('#nextBtn'); await p.waitForFunction(() => __game.G.idx === 1, { timeout: 5000 });
const pre = await p.evaluate(() => { __game.ready(); let n = 0; while (__game.G.phase !== 'live' && n++ < 900) __game.step(1 / 30, 1); return __game.G.yaw; });
const b0 = await hold(p, 24, 96, 20);
if (Math.abs(b0.yaw - pre) > 0.02) await fail(`snap 2 did not start from the camera's aim at the snap: ${(b0.yaw - pre) * D} deg off`); ok('snap 2 starts from the aim at the snap');
// OFF in settings: the camera follows the play again
await p.evaluate(() => { __game.store.motion = false; });
const c0 = await hold(p, 24, 96, 10), c1 = await hold(p, 24, 96, 60);
if (Math.abs(turned(c0, c1).right) < 0.3) await fail('with motion off the camera should follow the play'); ok('MOTION AIM off: the camera follows the play again');
if (errs.length) await fail('page errors ' + errs);
ok('all');
await b.close();
