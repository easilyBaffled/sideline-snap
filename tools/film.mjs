// node tools/film.mjs <play> <t0> <t1> <n> <spot> <zoom> <targetId> <out.jpg>  -> contact strip of photos across time
import puppeteer from 'puppeteer-core'; import fs from 'fs';
const [,, play, t0, t1, n, spot, zoom, tid, out] = process.argv;
const b = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', headless:'new', args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const p = await b.newPage(); await p.setViewport({width: 844, height: 390,isMobile:true,hasTouch:true});
p.on('pageerror',e=>console.log('PAGEERROR', e.message));
await p.goto('http://localhost:8765/index.html?test=1'); await p.waitForFunction('window.__ready',{timeout:90000}); await p.evaluate(()=>{ __game.store.speed = 1; });
await p.click('#startBtn');
const imgs = await p.evaluate((play, t0, t1, n, spot, zoom, tid) => {
  const g = __game, out = []; g.beginPlay(+play - 1); g.ready(); g.moveTo(+spot);
  for (let i = 0; i < +n; i++) {
    const t = +t0 + (+t1 - +t0) * i / (+n - 1);
    g.step(1/30, Math.max(0, Math.round((t - g.G.t) * 30)));
    const s = g.states()[tid]; g.setZoom(+zoom); g.aimAt(s.x, 1.1, s.z); g.step(1/30, 0);
    g.capture(); const f = g.G.frames[g.G.frames.length - 1]; out.push([g.G.t.toFixed(2), f.img]);
  }
  return out;
}, play, t0, t1, n, spot, zoom, tid);
const html = `<body style="margin:0;background:#111;color:#fff;font:700 13px sans-serif"><div style="display:grid;grid-template-columns:repeat(${Math.min(6, imgs.length)},240px)">${imgs.map(([t, s]) => `<div><img src="${s}" width="240"><div style="padding:2px 4px">t ${t}</div></div>`).join('')}</div></body>`;
await p.setViewport({ width: 240 * Math.min(6, imgs.length), height: Math.ceil(imgs.length / 6) * 322 }); await p.setContent(html); await new Promise(r => setTimeout(r, 300));
await p.screenshot({ path: out, type: 'jpeg', quality: 85 }); await b.close();
