// Live play is framing only: before the snap you can jog (drag, mini-map) and a tap does not shoot; from the snap to the whistle
// your spot is locked, the zoom slider and pinch do nothing, a drag frames at any zoom, and a tap shoots. Needs the dev server on :8765.
import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const fail = async (m) => { console.log('FAIL', m); await b.close(); process.exit(1); };
const ok = (m) => console.log('ok', m);

async function open() {
  const p = await b.newPage(); await p.setViewport({ width: 844, height: 390, isMobile: true, hasTouch: true });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/index.html?test=1'); await p.waitForFunction('window.__ready', { timeout: 90000 });
  await p.evaluate(() => __game.start());
  await p.waitForFunction(() => { __game.ready(); return __game.G.phase === 'pre'; }, { timeout: 30000, polling: 200 });
  await p.evaluate(() => { __game.setZoom(1); __game.step(1 / 60, 5); });
  return { p, errs };
}
const toLive = (p) => p.evaluate(() => { let n = 0; while (__game.G.t < 0.5 && n++ < 900) __game.step(1 / 30, 1); return __game.G.phase; });
const centre = async (p) => { const vf = await p.evaluate(() => __game.VF()); return { x: vf.x + vf.w / 2, y: vf.y + vf.h / 2 }; };
async function drag(p, dx) {
  const c = await centre(p); await p.touchscreen.touchStart(c.x - dx / 2, c.y);
  for (let i = 1; i <= 6; i++) await p.touchscreen.touchMove(c.x - dx / 2 + (dx * i) / 6, c.y);
  await p.touchscreen.touchEnd();
}
const rect = (p, id) => p.evaluate((id) => { const r = document.getElementById(id).getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }, id);
async function mapTaps(p) { // taps near both ends of the mini-map; returns the spots it asked for
  const r = await rect(p, 'map'), out = [];
  for (const f of [0.2, 0.8]) { await p.touchscreen.tap(r.x + r.w * f, r.y + r.h * 0.5); out.push(await p.evaluate(() => __game.G.sTarget)); }
  return out;
}
const G = (p, k) => p.evaluate((k) => JSON.parse(JSON.stringify(__game.G[k])), k);

{ // before the snap
  const { p, errs } = await open();
  const c = await centre(p); await p.touchscreen.tap(c.x, c.y);
  const a = await p.evaluate(() => ({ n: __game.G.frames.length, banner: document.getElementById('banner').textContent }));
  if (a.n !== 0 || !a.banner.includes('WAIT FOR THE SNAP')) await fail('(a) pre-snap tap: ' + JSON.stringify(a)); ok('(a) a tap before the snap does not shoot');
  const s0 = await G(p, 'sTarget'); await drag(p, 60); const s1 = await G(p, 'sTarget');
  if (s1 === s0) await fail('(b) lens-down drag before the snap did not jog');
  const m = await mapTaps(p); if (m[0] === s1 && m[1] === s1) await fail('(b) mini-map before the snap did not move you');
  ok('(b) before the snap, drag and mini-map still jog');
  if (errs.length) await fail('page errors ' + errs); await p.close();
}
{ // live
  const { p, errs } = await open();
  if ((await toLive(p)) !== 'live') await fail('never went live');
  await p.evaluate(() => { __game.setZoom(1); __game.step(1 / 60, 2); });
  const s0 = await G(p, 'sTarget'), f0 = await G(p, 'frameOff');
  await drag(p, 60);
  const s1 = await G(p, 'sTarget'), f1 = await G(p, 'frameOff');
  if (s1 !== s0) await fail(`(c) a live drag jogged: ${s0} -> ${s1}`);
  if (!(Math.abs(f1.x - f0.x) > 0.1)) await fail(`(c) a live drag at 1x did not frame: ${f0.x} -> ${f1.x}`);
  const m = await mapTaps(p); if (m.some((s) => s !== s0)) await fail('(c) mini-map moved you during the play');
  ok('(c) during the play drag frames, never jogs; mini-map ignored');
  // (e) zoom slider and pinch
  const z0 = await G(p, 'zoom'), zr = await rect(p, 'zoom');
  await p.touchscreen.touchStart(zr.x + zr.w / 2, zr.y + zr.h - 10); await p.touchscreen.touchMove(zr.x + zr.w / 2, zr.y + zr.h / 2); await p.touchscreen.touchMove(zr.x + zr.w / 2, zr.y + 10); await p.touchscreen.touchEnd();
  const z1 = await G(p, 'zoom');
  const cdp = await p.createCDPSession(), cc = await centre(p);
  const pts = (d) => [{ x: cc.x - d, y: cc.y, id: 1 }, { x: cc.x + d, y: cc.y, id: 2 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(30) });
  for (const d of [50, 80, 110]) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(d) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const z2 = await G(p, 'zoom');
  if (Math.abs(z1 - z0) > 0.01 || Math.abs(z2 - z0) > 0.01) await fail(`(e) zoom moved during the play: ${z0} slider ${z1} pinch ${z2}`);
  if (!(await p.evaluate(() => document.getElementById('zoom').classList.contains('locked')))) await fail('(e) zoom slider not shown as locked');
  ok('(e) zoom slider and pinch do nothing during the play');
  // (f) tap still shoots
  const n0 = await p.evaluate(() => __game.G.frames.length); await p.touchscreen.tap(cc.x, cc.y);
  if ((await p.evaluate(() => __game.G.frames.length)) !== n0 + 1) await fail('(f) a live tap did not shoot'); ok('(f) a tap shoots during the play');
  if (errs.length) await fail('page errors ' + errs); await p.close();
}
{ // (g) a jog still under way at the snap stops there: you hold your spot through the play
  const { p, errs } = await open();
  await p.evaluate(() => { let n = 0; while (__game.G.t < -0.25 && n++ < 900) __game.step(1 / 30, 1); });
  const r = await rect(p, 'map'), s0 = await G(p, 'sTarget');
  await p.touchscreen.tap(r.x + r.w * (s0 < 30 ? 0.9 : 0.1), r.y + r.h * 0.5);
  const res = await p.evaluate(() => { let n = 0; while (__game.G.t < 0.2 && n++ < 900) __game.step(1 / 30, 1); const a = __game.G.s; __game.step(1 / 30, 30); return { phase: __game.G.phase, a, b: __game.G.s, target: __game.G.sTarget }; });
  if (res.phase !== 'live') await fail('(g) never went live');
  if (Math.abs(res.b - res.a) > 0.01) await fail(`(g) still jogging during the play: ${res.a.toFixed(2)} -> ${res.b.toFixed(2)} (target ${res.target})`);
  ok('(g) a jog under way at the snap stops at the snap');
  if (errs.length) await fail('page errors ' + errs); await p.close();
}
{ // (d) framing applies under 1.5x: same play twice, one with a drag, the camera points differently
  const yaws = [];
  for (const withDrag of [false, true]) {
    const { p, errs } = await open(); await toLive(p);
    await p.evaluate(() => { __game.setZoom(1); __game.step(1 / 60, 2); });
    if (withDrag) await drag(p, 60);
    yaws.push(await p.evaluate(() => { __game.step(1 / 60, 20); return { yaw: __game.G.yaw, z: __game.G.zoom, s: __game.G.s }; }));
    if (errs.length) await fail('page errors ' + errs); await p.close();
  }
  const d = Math.abs(yaws[1].yaw - yaws[0].yaw) * 180 / Math.PI;
  if (yaws[1].s !== yaws[0].s) await fail('(d) the drag moved the photographer');
  if (!(d > 0.2)) await fail(`(d) framing under 1.5x did not turn the camera: ${d.toFixed(3)} deg ${JSON.stringify(yaws)}`);
  ok(`(d) a drag at ${yaws[1].z.toFixed(2)}x turns the camera ${d.toFixed(2)} deg`);
}
ok('all');
await b.close();
