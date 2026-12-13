// node tools/film-spike.mjs <page> <outdir>: real time 0..2.2s, then a 0.3x replay of 0.6..1.9s, 30 fps JPEG frames
import puppeteer from 'puppeteer-core'; import fs from 'fs';
const [,, page, dir] = process.argv; fs.mkdirSync(dir, { recursive: true });
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage(); p.on('pageerror', (e) => console.log('PAGEERROR', e.message)); await p.setViewport({ width: 720, height: 900 });
await p.goto('http://localhost:8765/' + page); await p.waitForFunction('window.__ready', { timeout: 90000 });
const times = []; for (let t = 0; t <= 2.4; t += 1 / 60) times.push(t);
const slow = []; for (let t = 0.7; t <= 1.8; t += 0.3 / 60) slow.push(t);
let n = 0;
for (const [list, reset] of [[times, true], [slow, true]]) {
  if (reset) await p.evaluate(() => location.reload()), await p.waitForFunction('window.__ready', { timeout: 90000 });
  for (const t of list) {
    const url = await p.evaluate((t) => { window.frame(t); return document.getElementById('c').toDataURL('image/jpeg', 0.88); }, t);
    fs.writeFileSync(`${dir}/f${String(n++).padStart(4, '0')}.jpg`, Buffer.from(url.split(',')[1], 'base64'));
  }
}
console.log('frames', n); await b.close();
