// Checks every screen fits 375x812 with nothing cut off, and tap targets are >= 44px.
import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', headless:'new', args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const p = await b.newPage(); await p.setViewport({width: 844, height: 390,isMobile:true,hasTouch:true});
const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>{ if(m.type()==='error' && !/404/.test(m.text())) errs.push(m.text())});
await p.goto('http://localhost:8765/index.html?test=1'); await p.waitForFunction('window.__ready',{timeout:90000}); await p.evaluate(()=>{ __game.store.speed = 1; });
const check = async (name) => console.log(name, JSON.stringify(await p.evaluate(() => {
  const H = innerHeight, W = innerWidth, bad = [];
  for (const el of document.querySelectorAll('#screen *, #hud *')) {
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
    if (el.closest('.hidden')) continue;
    if (r.bottom > H + 1 || r.right > W + 1 || r.left < -1 || r.top < -1) bad.push((el.id || el.className || el.tagName) + ':' + [r.left, r.top, r.right, r.bottom].map(Math.round));
  }
  const small = [...document.querySelectorAll('button, #zoom, #map, .scard')].filter(e => !e.closest('.hidden')).map(e => e.getBoundingClientRect()).filter(r => r.width && (r.width < 44 || r.height < 44)).length;
  return { scroll: document.documentElement.scrollHeight - H, overflow: bad.slice(0, 5), smallTargets: small };
})));
await check('title');
await p.evaluate(() => __game.start()); await check('scout'); await p.evaluate(() => { __game.buy('booth'); __game.buy('tendency'); }); await check('scout-bought'); await p.click('#readyBtn'); await p.evaluate(() => __game.step(1/30, 10)); await check('presnap');
for (let i = 0; i < 12; i++) {
  await p.evaluate(() => { const g = __game, G = g.G; g.ready(); g.step(1/30, Math.round((G.sim.mainPeak.t - G.t) * 30)); g.capture(); let n = 0; while (G.phase !== 'sheet' && n++ < 200) g.step(1/30, 10); });
  if (i === 0) await check('sheet');
  await p.click('#nextBtn');
}
await check('file');
await p.evaluate(() => [...document.querySelectorAll('#screen .thumb')].slice(0, 3).forEach(e => e.click()));
await p.click('#fileBtn'); await check('review');
await p.click('#revBtn'); await p.click('#revBtn'); await p.click('#revBtn'); await check('mag');
await p.click('#binBtn'); await check('binder');
console.log('errors', errs);
await b.close();
