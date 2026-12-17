// Practice snap checks (plan Task 5): scouting step first, then the original flow; plus SKIP during scouting.
import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', headless:'new', args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const fail = async (m) => { console.log('FAIL', m); await b.close(); process.exit(1); };
const ok = (m) => console.log('ok', m);
async function page() {
  const p = await b.newPage(); await p.setViewport({width: 844, height: 390,isMobile:true,hasTouch:true});
  p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
  await p.goto('http://localhost:8765/index.html?test=1'); await p.waitForFunction('window.__ready',{timeout:90000});
  await p.evaluate(() => { __game.store.speed = 1; __game.store.tutorialDone = false; });
  return p;
}
// run 1: full practice snap
let r;
let p = await page();
r0: { const t = await p.evaluate(() => document.getElementById('screen').textContent); if (!/READY/.test(t) || !/energy/i.test(t)) await fail('title copy missing scouting/READY'); ok('title explains scouting'); }
await p.tap('#tutBtn');
r = await p.evaluate(() => [__game.G.phase, document.querySelector('#coach .k + .k')?.textContent || document.getElementById('coach').textContent]);
if (r[0] !== 'scout' || !r[1].includes('SCOUT FIRST')) await fail('scout first ' + JSON.stringify(r)); ok('practice opens on scouting');
await p.tap('#readyBtn'); r = await p.evaluate(() => __game.G.phase); if (r !== 'scout') await fail('READY with nothing bought should wait, got ' + r); ok('READY waits for a card');
await p.tap('.scard[data-id="booth"]'); await p.tap('.scard[data-id="tendency"]'); await p.tap('#readyBtn');
r = await p.evaluate(() => { const c = document.getElementById('coach').getBoundingClientRect(), rd = [...document.querySelectorAll('#reads .chip')].map((e) => e.getBoundingClientRect().bottom); return [c.top, Math.max(...rd)]; });
if (r[0] < r[1] - 1) await fail('coach covers intel chips ' + JSON.stringify(r)); ok('coach clears the intel chips');
r = await p.evaluate(() => [__game.G.phase, __game.G.tut.step]); if (r[0] !== 'pre' || r[1] !== 1) await fail('after READY ' + JSON.stringify(r)); ok('READY → pre, jog step');
const vc = await p.evaluate(() => { const v = __game.VF(); return [v.x + v.w / 2, v.y + v.h / 2]; });
await p.touchscreen.touchStart(vc[0] - 50, vc[1]); for (let x = -50; x <= 50; x += 20) await p.touchscreen.touchMove(vc[0] + x, vc[1]); await p.touchscreen.touchEnd();
await p.evaluate(() => __game.step(1/30, 20));
const z = await p.$eval('#zoom', e => { const r = e.getBoundingClientRect(); return [r.left + 22, r.top, r.height]; });
await p.touchscreen.touchStart(z[0], z[1] + z[2] - 10); await p.touchscreen.touchMove(z[0], z[1] + z[2] / 2); await p.touchscreen.touchEnd();
await p.evaluate(() => __game.step(1/30, 150));
await p.evaluate(() => { const q = __game.states().NYG10; __game.aimAt(q.x, 1.1, q.z); __game.step(1/30, 40); });
r = await p.evaluate(() => __game.G.tut.step); if (r < 4) await fail('read step not reached, step ' + r); ok('jog, zoom, read');
await p.evaluate(() => { let n = 0; while (__game.G.phase !== 'live' && n++ < 400) __game.step(1/30, 1); __game.step(1/30, 40); });
await p.touchscreen.tap(vc[0], vc[1]); await p.evaluate(() => __game.step(1/30, 2));
r = await p.evaluate(() => [__game.G.tut.step, __game.G.frames.length]); if (r[0] !== 6 || r[1] < 1) await fail('shoot step ' + JSON.stringify(r)); ok('shot taken');
await p.evaluate(() => { let n = 0; while (__game.G.phase !== 'sheet' && n++ < 200) __game.step(1/30, 10); });
await p.tap('#nextBtn'); r = await p.evaluate(() => [__game.G.tut, __game.G.phase, __game.G.idx, __game.store.tutorialDone]);
if (r[0] !== null || r[1] !== 'scout' || r[2] !== 0 || r[3] !== true) await fail('into the drive ' + JSON.stringify(r)); ok('practice → real drive scouting');
if (p.errs.length) await fail('errors ' + p.errs); await p.close();
// run 2: SKIP during the scouting step
p = await page();
await p.tap('#tutBtn'); await new Promise(r => setTimeout(r, 400)); await p.tap('#skipTut');
r = await p.evaluate(() => [__game.G.tut, __game.G.idx, __game.G.phase, __game.store.tutorialDone, __game.G.loadout.left]);
if (r[0] !== null || r[1] !== 0 || r[2] !== 'scout' || r[3] !== true || r[4] !== 4) await fail('skip ' + JSON.stringify(r)); ok('SKIP mid-scouting → snap 1 scouting, pool 4');
if (p.errs.length) await fail('errors ' + p.errs);
await b.close();
