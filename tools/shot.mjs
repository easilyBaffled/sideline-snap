import puppeteer from 'puppeteer-core';
const [,, url, out, w='375', h='812', waitExpr='window.__ready', extra=''] = process.argv;
const b = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', headless:'new',
  args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const p = await b.newPage();
await p.setViewport({width:+w,height:+h,deviceScaleFactor:1,isMobile:true,hasTouch:true});
const logs=[]; p.on('console',m=>logs.push(m.type()+': '+m.text())); p.on('pageerror',e=>logs.push('PAGEERROR: '+e.message));
await p.goto(url,{waitUntil:'load',timeout:60000});
try{ await p.waitForFunction(waitExpr,{timeout:90000}); }catch(e){ logs.push('WAIT TIMEOUT '+e.message); }
if(extra){ const r = await p.evaluate(extra); if(r!==undefined) logs.push('EVAL: '+JSON.stringify(r)); }
await p.screenshot({path:out});
console.log(logs.join('\n'));
await b.close();
