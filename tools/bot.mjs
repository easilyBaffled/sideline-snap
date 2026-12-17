// Bot: plays the whole drive standing at the rival's spot, shooting the main peak. Screens to /tmp/bot_*.png
import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', headless:'new', args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const p = await b.newPage(); await p.setViewport({width: 844, height: 390,isMobile:true,hasTouch:true});
const logs=[]; p.on('console',m=>{ if(!/GPU stall|404/.test(m.text())) logs.push(m.type()+': '+m.text())}); p.on('pageerror',e=>logs.push('PAGEERROR: '+e.message));
await p.goto('http://localhost:8765/index.html?test=1'); await p.waitForFunction('window.__ready',{timeout:90000}); await p.evaluate(()=>{ __game.store.speed = 1; });
await p.click('#startBtn');
const shots = (process.argv[2]||'').split(',').map(Number);
for (let i = 0; i < 12; i++) {
  const r = await p.evaluate((i) => {
    const g = __game, G = g.G; g.ready(); const sim = G.sim, rv = sim.p.rival;
    if (rv.end !== undefined) g.moveEnd(rv.end); else g.moveTo(rv.x + (i % 2 ? 3 : -2));
    g.step(1/30, Math.round(-G.t * 30));
    const pk = sim.mainPeak;
    g.step(1/30, Math.max(0, Math.round((pk.t - 0.05 - G.t) * 30)));
    const f = sim.featured(G.t).sort((a,b)=>b.w-a.w)[0].a; const s = g.states()[f.id];
    const P = g.cam.position; const d = Math.hypot(s.x-P.x, s.z-P.z);
    g.setZoom(Math.min(10, Math.max(1.6, d / 5.5))); g.aimAt(s.x, 1.1, s.z); g.step(1/30, 1);
    g.capture(); g.step(1/30, 2); g.aimAt(g.states()[f.id].x, 1.1, g.states()[f.id].z); g.capture();
    return [sim.p.id, G.t.toFixed(2), G.frames.map(x=>x.g.score).join('/'), (G.frames[0].g.rares||[]).join(',')];
  }, i);
  if (shots.includes(i+1)) await p.screenshot({path:`/tmp/bot_live${i+1}.png`});
  const r2 = await p.evaluate(() => { const g=__game, G=g.G; let n = 0; while (G.phase !== 'sheet' && n++ < 200) g.step(1/30, 10); const res=G.results[G.idx]; return [G.phase, res.rival.g.score, res.best && res.best.g.score]; });
  logs.push(JSON.stringify([...r, ...r2]));
  if (shots.includes(i+1)) await p.screenshot({path:`/tmp/bot_sheet${i+1}.png`});
  await p.click('#nextBtn');
}
await p.screenshot({path:'/tmp/bot_file.png'});
await p.evaluate(()=>{ const t=[...document.querySelectorAll('#screen .thumb')]; t.sort((a,b)=>+b.querySelector('.g').textContent - +a.querySelector('.g').textContent); t.slice(0,3).forEach(e=>e.click()); });
await p.evaluate(()=>{ const t=[...document.querySelectorAll('#screen .thumb:not(.sel)')]; });
await p.screenshot({path:'/tmp/bot_file2.png'});
await p.click('#fileBtn');
await p.screenshot({path:'/tmp/bot_review.png'});
await p.click('#revBtn'); await p.click('#revBtn'); await p.click('#revBtn');
await new Promise(r=>setTimeout(r,500));
await p.screenshot({path:'/tmp/bot_mag.png'});
await p.click('#binBtn'); await p.screenshot({path:'/tmp/bot_binder.png'});
console.log(logs.join('\n'));
await b.close();
