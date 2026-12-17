import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', headless:'new', args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const p = await b.newPage(); await p.setViewport({width: 844, height: 390,isMobile:true,hasTouch:true});
p.on('pageerror',e=>console.log('ERR',e.message));
await p.goto('http://localhost:8765/index.html?test=1'); await p.waitForFunction('window.__ready',{timeout:90000}); await p.evaluate(()=>{ __game.store.speed = 1; });
await p.tap('#startBtn');
const s0 = await p.evaluate(() => __game.G.sTarget);
await p.touchscreen.touchStart(320, 190); for (let x = 150; x <= 250; x += 20) await p.touchscreen.touchMove(x + 170, 190); await p.touchscreen.touchEnd();
const s1 = await p.evaluate(() => __game.G.sTarget);
await p.touchscreen.tap(422, 190); await new Promise(r => setTimeout(r, 300));
const f = await p.evaluate(() => __game.G.frames.length);
// zoom slider drag to top
const z = await p.$eval('#zoom', e => { const r = e.getBoundingClientRect(); return [r.left + 22, r.top + 10]; });
await p.touchscreen.touchStart(z[0], z[1] + 200); await p.touchscreen.touchMove(z[0], z[1]); await p.touchscreen.touchEnd();
const zoom = await p.evaluate(() => __game.G.zoom);
// aim drag with lens up
const y0 = await p.evaluate(() => __game.G.yaw);
await p.touchscreen.touchStart(320, 190); for (let x = 150; x <= 210; x += 15) await p.touchscreen.touchMove(x + 170, 190); await p.touchscreen.touchEnd();
const y1 = await p.evaluate(() => __game.G.yaw);
// minimap tap
const m = await p.$eval('#map', e => { const r = e.getBoundingClientRect(); return [r.left + r.width * 0.75, r.top + r.height * 0.8]; });
await p.touchscreen.tap(m[0], m[1]);
const s2 = await p.evaluate(() => [__game.G.sTarget, __game.G.zoom]);
console.log({ s0, s1, frames: f, zoom, yawDelta: y1 - y0, afterMap: s2 });
await b.close();
