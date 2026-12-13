import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage(); p.on('pageerror', (e) => console.log('PAGEERROR', e.message)); p.on('console', (m) => m.type() === 'error' && console.log('ERR', m.text().slice(0, 200)));
await p.setViewport({ width: 720, height: 900 });
await p.goto('http://localhost:8765/tools/spike-ragdoll.html'); await p.waitForFunction('window.__ready', { timeout: 90000 });
for (const t of [0.9, 1.0, 1.15, 1.4, 1.9]) { await p.evaluate((t) => window.frame(t), t); await p.screenshot({ path: `/tmp/rg-${t}.jpg`, clip: { x: 60, y: 160, width: 600, height: 520 } }); }
await b.close();
