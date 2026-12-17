import puppeteer from 'puppeteer-core'; import fs from 'fs';
const b = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', headless:'new', args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const p = await b.newPage(); await p.setViewport({width: 844, height: 390,isMobile:true,hasTouch:true});
await p.goto('http://localhost:8765/index.html?test=1'); await p.waitForFunction('window.__ready',{timeout:90000});
await p.evaluate(() => { __game.store.speed = 1; }); await p.click('#startBtn');
const url = await p.evaluate(async () => { const g = __game, G = g.G; g.beginPlay(7); g.ready(); g.moveTo(17); g.step(1/30, Math.round(-G.t*30)+2); g.setZoom(2.6); g.step(1/30, Math.round((5.8 - G.t)*30)); const s = g.states().NYG85; g.aimAt(s.x,1.1,s.z); g.step(1/30,1); g.capture(); return g.UI.coverImage(G.frames[0].img, 'THE CATCH', 8); });
fs.writeFileSync('/tmp/cover.jpg', Buffer.from(url.split(',')[1], 'base64')); await b.close();
