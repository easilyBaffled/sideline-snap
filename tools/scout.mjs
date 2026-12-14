// Scouting step checks (plan Task 4). Exits 1 on the first failed assertion.
import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', headless:'new', args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const p = await b.newPage(); await p.setViewport({width:375,height:812,isMobile:true,hasTouch:true});
const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>{ if(m.type()==='error' && !/404/.test(m.text())) errs.push(m.text())});
const fail = async (m) => { console.log('FAIL', m); await b.close(); process.exit(1); };
const ok = (m) => console.log('ok', m);
await p.goto('http://localhost:8765/index.html?test=1'); await p.waitForFunction('window.__ready',{timeout:90000}); await p.evaluate(()=>{ __game.store.speed = 1; });
await p.evaluate(() => __game.start()); // a normal drive start (PLAY's quick start skips snap 1's scouting; tools/quick.mjs covers it)
// (a) frozen scouting phase
let r = await p.evaluate(() => { const G = __game.G, t0 = G.t; __game.step(1/30, 60); return [G.phase, t0, G.t]; });
if (r[0] !== 'scout' || r[1] !== r[2]) await fail('(a) phase/clock ' + JSON.stringify(r)); ok('(a) scout phase, clock frozen');
// (b) buy booth
r = await p.evaluate(() => { __game.buy('booth'); return [__game.G.loadout.left, document.getElementById('scout')?.textContent || '']; });
if (r[0] !== 2 || !r[1].includes('81')) await fail('(b) ' + JSON.stringify(r)); ok('(b) booth costs 2, line shown');
// (f) binder round trip keeps the clock frozen
r = await p.evaluate(() => __game.G.t);
await p.click('#scoutBinder'); await p.click('#closeBin');
const r2 = await p.evaluate(() => { __game.step(1/30, 10); return [__game.G.phase, __game.G.t, !!document.getElementById('scout')]; });
if (r2[0] !== 'scout' || r2[1] !== r || !r2[2]) await fail('(f) ' + JSON.stringify(r2)); ok('(f) binder round trip');
// (c) READY
r = await p.evaluate(() => { __game.ready(); return [__game.G.phase, document.getElementById('reads').textContent]; });
if (r[0] !== 'pre' || !r[1].includes('BOOTH')) await fail('(c) ' + JSON.stringify(r)); ok('(c) READY → pre, BOOTH chip');
// (d) snap 1, nothing bought for bullet time: no bullet time near the catch
r = await p.evaluate(() => { const g = __game, G = g.G; g.moveTo(-19); g.step(1/30, Math.round(-G.t*30)+2); let mx = 0; for (let i = 0; i < 80; i++) { g.step(1/30, 1); mx = Math.max(mx, G.bt); } return mx; });
if (r !== 0) await fail('(d) bt=' + r); ok('(d) no bullet time without the card');
// (e) snap 7 (deep ball down your sideline) with bullet time bought; snap 11 (out at you) without
r = await p.evaluate(() => { const g = __game, G = g.G; g.beginPlay(6); g.buy('bullet'); g.ready(); g.moveTo(10); g.step(1/30, Math.round(-G.t*30)+2); let mx = 0; for (let i = 0; i < 90; i++) { g.step(1/30, 1); mx = Math.max(mx, G.bt); }
  g.beginPlay(10); const left = G.loadout.left; g.ready(); g.moveTo(33); g.step(1/30, Math.round(-G.t*30)+2); let mx3 = 0; for (let i = 0; i < 90; i++) { g.step(1/30, 1); mx3 = Math.max(mx3, G.bt); } return [mx, left, mx3]; });
if (!(r[0] > 0.5) || r[1] !== 4 || r[2] !== 0) await fail('(e) ' + JSON.stringify(r)); ok('(e) bullet time only when bought; fresh pool next snap');
// (h) auto-zoom bought, lens left at 1x: zoom still frames the play (final-review finding)
r = await p.evaluate(() => { const g = __game, G = g.G; g.beginPlay(0); g.buy('zoom'); g.ready(); g.setZoom(1); g.moveTo(-19); g.step(1/30, Math.round(-G.t*30)+2); let mx = 0; for (let i = 0; i < 60; i++) { g.step(1/30, 1); mx = Math.max(mx, G.zoom); } return mx; });
if (!(r > 1.6)) await fail('(h) auto-zoom at 1x stayed ' + r); ok('(h) auto-zoom works from lens 1x');
// (i) help icons sit on the film strip, clear of the snap bar (final-review finding)
r = await p.evaluate(() => { const g = __game; g.beginPlay(1); ['spot','zoom','now'].forEach((id) => g.buy(id)); g.ready(); g.step(1/30, 2); const a = document.querySelector('#loadout span').getBoundingClientRect(), s = document.getElementById('snap').getBoundingClientRect(); return [a.bottom, s.top, a.top, s.bottom]; });
if (r[0] > r[1] && r[2] < r[3]) await fail('(i) icons overlap snap bar ' + JSON.stringify(r)); ok('(i) help icons clear of the snap bar');
if (errs.length) await fail('(g) errors ' + JSON.stringify(errs)); ok('(g) no page errors');
await b.close();
