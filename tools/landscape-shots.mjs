// Screenshots of the main screens on a sideways phone, for eyeballing the layout: films/shots-<name>.png. Needs the dev server on :8765.
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'fs';
const [w, h] = (process.argv[2] || '844x390').split('x').map(Number);
mkdirSync('films', { recursive: true });
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage(); await p.setViewport({ width: w, height: h, isMobile: true, hasTouch: true });
await p.goto('http://localhost:8765/index.html?test=1'); await p.waitForFunction('window.__ready', { timeout: 90000 });
const shot = async (n) => { await new Promise((r) => setTimeout(r, 700)); await p.screenshot({ path: `films/shots-${w}-${n}.png` }); console.log('shot', n); };
await shot('title');
await p.evaluate(() => { __game.store.speed = 1; __game.start(); }); await p.waitForFunction(() => __game.G.phase === 'scout', { timeout: 30000 }); await shot('scout');
await p.evaluate(() => { __game.buy('booth'); __game.buy('tendency'); }); await p.click('#readyBtn'); await p.evaluate(() => { __game.step(1 / 30, 40); __game.setZoom(2.4); __game.step(1 / 30, 5); }); await shot('presnap');
await p.evaluate(() => { const G = __game.G; __game.step(1 / 30, Math.round((G.sim.mainPeak.t - G.t) * 30)); __game.capture(); __game.step(1 / 30, 6); }); await shot('live');
for (let i = 0; i < 12; i++) {
  await p.evaluate(() => { const g = __game, G = g.G; g.ready(); if (G.phase !== 'live' && G.phase !== 'sheet') g.step(1 / 30, Math.round((G.sim.mainPeak.t - G.t) * 30)); if (G.phase === 'live') g.capture(); let n = 0; while (G.phase !== 'sheet' && n++ < 200) g.step(1 / 30, 10); });
  if (i === 0) await shot('sheet');
  await p.click('#nextBtn');
}
await shot('file');
await p.evaluate(() => [...document.querySelectorAll('#screen .thumb')].slice(0, 3).forEach((e) => e.click())); await p.click('#fileBtn'); await shot('review');
await p.click('#revBtn'); await p.click('#revBtn'); await p.click('#revBtn'); await shot('mag');
await p.click('#binBtn'); await shot('binder');
await b.close();
