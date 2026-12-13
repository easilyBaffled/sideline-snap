import puppeteer from 'puppeteer-core';
const [,, url, out, w, h] = process.argv;
const b = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', headless:'new', args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const p = await b.newPage(); await p.setViewport({width:+w,height:+h});
p.on('pageerror', e => console.log('PAGEERROR', e.message)); p.on('console', m => { if (m.type()==='error' || m.type()==='warning') console.log(m.type(), m.text().slice(0,200)); });
await p.goto(url); try { await p.waitForFunction('window.__ready', {timeout: 90000}); } catch (e) { console.log('TIMEOUT'); }
await p.screenshot({path: out}); await b.close();
