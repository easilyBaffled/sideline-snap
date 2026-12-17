import puppeteer from 'puppeteer-core'; import fs from 'fs';
const b = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', headless:'new', args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const p = await b.newPage(); await p.setViewport({width: 844, height: 390,isMobile:true,hasTouch:true});
await p.goto('http://localhost:8765/index.html?test=1'); await p.waitForFunction('window.__ready',{timeout:90000}); await p.evaluate(()=>{ __game.store.speed = 1; });
await p.click('#startBtn');
const out = await p.evaluate(()=>{ const g=__game; g.moveTo(-17); g.step(1/30,225); g.setZoom(1.9); g.aimAt(-22,1.2,21.5); g.step(1/30,36); g.capture(); g.step(1/30,80); return [g.G.results[0].frames[0].img, g.G.results[0].rival.img]; });
out.forEach((d,i)=>fs.writeFileSync(`/tmp/photo${i}.jpg`, Buffer.from(d.split(',')[1],'base64')));
await b.close();
