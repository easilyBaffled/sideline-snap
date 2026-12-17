// Drive the game with the draw loop stopped: step the clock, act, and screenshot.
import puppeteer from 'puppeteer-core';
const steps = JSON.parse(process.argv[2]);
const b = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', headless:'new',
  args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const p = await b.newPage();
await p.setViewport({width: 844, height: 390,deviceScaleFactor:1,isMobile:true,hasTouch:true});
const logs=[]; p.on('console',m=>{ if(!/GPU stall|404/.test(m.text())) logs.push(m.type()+': '+m.text())}); p.on('pageerror',e=>logs.push('PAGEERROR: '+e.message));
await p.goto('http://localhost:8765/index.html?test=1',{waitUntil:'load'});
await p.waitForFunction('window.__ready',{timeout:90000}); await p.evaluate(()=>{ __game.store.speed = 1; });
for (const s of steps) {
  if (s.eval) { const r = await p.evaluate(s.eval); if (r !== undefined) logs.push('EVAL '+JSON.stringify(r).slice(0,1500)); }
  if (s.click) await p.click(s.click);
  if (s.shot) { await new Promise(r=>setTimeout(r, s.wait||400)); await p.screenshot({path:s.shot}); }
}
console.log(logs.join('\n'));
await b.close();
