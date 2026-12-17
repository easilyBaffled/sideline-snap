// node tools/snap.mjs <play> <t> <spot: x or e:z> <zoom> <targetId> <out.jpg>  -> photo + grade
import puppeteer from 'puppeteer-core'; import fs from 'fs';
const [,, play, t, spot, zoom, tid, out] = process.argv;
const b = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', headless:'new', args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const p = await b.newPage(); await p.setViewport({width: 844, height: 390,isMobile:true,hasTouch:true});
p.on('pageerror',e=>console.log('PAGEERROR', e.message));
await p.goto('http://localhost:8765/index.html?test=1'); await p.waitForFunction('window.__ready',{timeout:90000}); await p.evaluate(()=>{ __game.store.speed = 1; });
await p.click('#startBtn');
const r = await p.evaluate((play, t, spot, zoom, tid) => {
  const g = __game; g.beginPlay(+play - 1); g.ready();
  if (spot.startsWith('e:')) g.moveEnd(+spot.slice(2)); else g.moveTo(+spot);
  g.step(1/30, Math.round((+t - g.G.t) * 30));
  const s = g.states()[tid]; g.setZoom(+zoom); g.aimAt(s.x, 1.1, s.z); g.step(1/30, 1);
  g.capture(); const f = g.G.frames[0];
  return [f.img, g.G.t.toFixed(2), f.g.score, f.g.who && f.g.who.id, f.g.parts, f.g.rares, f.g.notes.map(n => n.s)];
}, play, t, spot, zoom, tid);
fs.writeFileSync(out, Buffer.from(r[0].split(',')[1], 'base64'));
console.log(JSON.stringify(r.slice(1)));
await b.close();
