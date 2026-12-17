// Landscape and 3:2 checks. Needs the dev server on :8765.
import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const fail = async (m) => { console.log('FAIL', m); await b.close(); process.exit(1); };
const ok = (m) => console.log('ok', m);
const VIEW = { width: 375, height: 812, isMobile: true, hasTouch: true };

async function open(view = VIEW) {
  const p = await b.newPage(); await p.setViewport(view);
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/index.html?test=1'); await p.waitForFunction('window.__ready', { timeout: 90000 });
  return { p, errs };
}
const toPre = (p) => p.evaluate(() => __game.start()).then(() => p.waitForFunction(() => { __game.ready(); return __game.G.phase === 'pre'; }, { timeout: 30000, polling: 200 }));
const toLive = (p) => p.evaluate(() => { let n = 0; while (__game.G.t < 0.5 && n++ < 900) __game.step(1 / 30, 1); return __game.G.phase; });
const size = (p, src) => p.evaluate(async (src) => { const im = new Image(); im.src = src; await im.decode(); return [im.naturalWidth, im.naturalHeight]; }, src);

{ // (a)-(c): 3:2 viewfinder and photos
  const { p, errs } = await open();
  const vf = await p.evaluate(() => __game.VF());
  if (Math.abs(vf.w / vf.h - 1.5) > 0.01) await fail(`(a) viewfinder is ${vf.w.toFixed(0)}x${vf.h.toFixed(0)}, not 3:2`); ok('(a) viewfinder is 3:2');
  await toPre(p); if ((await toLive(p)) !== 'live') await fail('never went live');
  const f = await p.evaluate(() => { __game.capture(); const f = __game.G.frames.at(-1); return f && { img: f.img, cx: f.g.cx }; });
  if (!f) await fail('(b) no frame captured');
  const s = await size(p, f.img);
  if (s[0] !== 960 || s[1] !== 640) await fail('(b) photo is ' + s.join('x'));
  if (!(Number.isFinite(f.cx) && Math.abs(f.cx) <= 1.05)) await fail('(b) grade has no subject position: ' + f.cx);
  ok(`(b) photo 960x640, subject at ${f.cx.toFixed(2)}`);
  const r = await p.evaluate(() => __game.rivalShot().img), rs = await size(p, r);
  if (rs[0] !== 960 || rs[1] !== 640) await fail('(c) rival photo is ' + rs.join('x')); ok('(c) rival photo 960x640');
  if (errs.length) await fail('page errors ' + errs); await p.close();
}
ok('all');
await b.close();
