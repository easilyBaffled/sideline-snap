// Every screen fits a sideways phone at three sizes: no page scroll, nothing off screen (content inside its own scroll box is
// judged by that box), tap targets >= 44px. Plus: the magazine cover is portrait and sits beside the score, and the title explains
// the live controls. Prints FAIL and exits 1 on the first problem. Needs the dev server on :8765.
import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const fail = async (m) => { console.log('FAIL', m); await b.close(); process.exit(1); };
const SIZES = [[844, 390], [667, 375], [812, 340], [737, 318]]; // 737x318: the Claude app's artifact viewer on an iPhone
// The Claude app's viewer on an iPhone has shown text ~1.5x bigger than the page asks for (boxes unchanged). Last pass: the same
// size with every font 1.5x; every button must still be on screen and tappable (content may scroll, buttons may not leave).
const BIG = [737, 318, 1.5];

for (const [w, h, big] of [...SIZES, BIG]) {
  const tag = `${w}x${h}` + (big ? ` text x${big}` : '');
  const p = await b.newPage(); await p.setViewport({ width: w, height: h, isMobile: true, hasTouch: true });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errs.push(m.text()); });
  await p.goto('http://localhost:8765/index.html?test=1'); await p.waitForFunction('window.__ready', { timeout: 90000 }); await p.evaluate(() => { __game.store.speed = 1; });
  const check = async (name) => {
    await new Promise((r) => setTimeout(r, 700)); // pop-in animations settle
    if (big) return reachable(name);
    const r = await p.evaluate(() => {
      const H = innerHeight, W = innerWidth, bad = [];
      const scroller = (el) => { for (let a = el.parentElement; a && a.id !== 'screen' && a.id !== 'hud'; a = a.parentElement) { const o = getComputedStyle(a).overflowY; if (o === 'auto' || o === 'scroll') return a; } return null; };
      for (const el of document.querySelectorAll('#screen *, #hud *')) {
        if (el.closest('.hidden') || scroller(el)) continue;
        const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
        if (r.bottom > H + 1 || r.right > W + 1 || r.left < -1 || r.top < -1) bad.push((el.id || el.className || el.tagName) + ':' + [r.left, r.top, r.right, r.bottom].map(Math.round));
      }
      const min = 44 * (parseFloat(document.documentElement.style.getPropertyValue('--k')) || 1) - 0.5; // targets shrink with the UI on very short screens
      const small = [...document.querySelectorAll('button, #zoom, #map, .scard')].filter((e) => !e.closest('.hidden') && !scroller(e))
        .map((e) => [e.id || e.className, e.getBoundingClientRect()]).filter(([, r]) => r.width && (r.width < min || r.height < min)).map(([n, r]) => n + ':' + Math.round(r.width) + 'x' + Math.round(r.height));
      return { scroll: Math.max(0, document.documentElement.scrollHeight - H, document.documentElement.scrollWidth - W), overflow: bad.slice(0, 5), small: small.slice(0, 5) };
    });
    if (r.scroll > 0 || r.overflow.length || r.small.length) await fail(`${tag} ${name} ${JSON.stringify(r)}`);
    if (errs.length) await fail(`${tag} ${name} page errors ${errs}`);
    console.log('ok', tag, name);
  };
  const reachable = async (name) => { // inflate every font (from a snapshot, so nothing compounds), then every button must be on screen and on top
    const r = await p.evaluate((big) => {
      const els = [...document.querySelectorAll('#screen *, #hud *')], fs = els.map((e) => parseFloat(getComputedStyle(e).fontSize));
      els.forEach((e, i) => { e.style.fontSize = fs[i] * big + 'px'; });
      const H = innerHeight, W = innerWidth, bad = [];
      for (const b of document.querySelectorAll('#screen button')) {
        if (b.closest('.hidden') || b.closest('details:not([open])') || b.closest('.scroll')) continue;
        const q = b.getBoundingClientRect(); if (!q.width) continue;
        const x = (q.left + q.right) / 2, y = (q.top + q.bottom) / 2, top = document.elementFromPoint(x, y);
        if (q.bottom > H + 1 || q.right > W + 1 || q.top < -1 || q.left < -1 || !(top && (top === b || b.contains(top)))) bad.push((b.id || b.textContent.trim().slice(0, 14)) + ':' + [q.left, q.top, q.right, q.bottom].map(Math.round));
      }
      return bad;
    }, big);
    if (r.length) await fail(`${tag} ${name} buttons out of reach: ${r.join(' ')}`);
    if (errs.length) await fail(`${tag} ${name} page errors ${errs}`);
    console.log('ok', tag, name);
  };
  await check('title');
  const how = await p.evaluate(() => document.getElementById('screen').textContent);
  if (!big && (!how.includes('your spot locks and the camera follows and zooms. Drag to frame, tap to shoot.') || /drag to aim/i.test(how))) await fail(`${tag} title how-it-works copy is stale`);
  await p.evaluate(() => __game.start()); await p.waitForFunction(() => __game.G.phase === 'scout', { timeout: 30000 }); await check('scout');
  await p.evaluate(() => { __game.buy('booth'); __game.buy('tendency'); }); await check('scout-bought');
  await p.click('#readyBtn'); await p.evaluate(() => __game.step(1 / 30, 10)); await check('presnap');
  for (let i = 0; i < 12; i++) {
    await p.evaluate(() => { const g = __game, G = g.G; g.ready(); g.step(1 / 30, Math.round((G.sim.mainPeak.t - G.t) * 30)); g.capture(); let n = 0; while (G.phase !== 'sheet' && n++ < 200) g.step(1 / 30, 10); });
    if (i === 0) await check('sheet');
    await p.click('#nextBtn');
  }
  await check('file');
  const ft = await p.evaluate(() => { const t = document.querySelector('#screen .title').getBoundingClientRect(), u = document.querySelector('#screen .sub').getBoundingClientRect(); return [t.bottom, u.top]; });
  if (!big && ft[0] > ft[1] + 1) await fail(`${tag} file title covers its subtitle ${JSON.stringify(ft)}`);
  await p.evaluate(() => [...document.querySelectorAll('#screen .thumb')].slice(0, 3).forEach((e) => e.click()));
  await p.click('#fileBtn'); await check('review');
  await p.click('#revBtn'); await p.click('#revBtn'); await p.click('#revBtn'); await check('mag');
  const mag = await p.evaluate(() => { const c = document.getElementById('magCover'), s = document.getElementById('magScore'); if (!c || !s) return null; const a = c.getBoundingClientRect(), b = s.getBoundingClientRect(); return { ratio: a.height / a.width, coverRight: a.right, scoreLeft: b.left }; });
  if (!big && (!mag || Math.abs(mag.ratio - 1.25) > 0.05 || mag.scoreLeft < mag.coverRight)) await fail(`${tag} magazine cover not portrait beside the score ${JSON.stringify(mag)}`);
  console.log('ok', tag, 'cover portrait beside the score');
  await p.click('#binBtn'); await check('binder');
  await p.close();
}
console.log('ok all');
await b.close();
