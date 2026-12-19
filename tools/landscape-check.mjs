// Landscape and 3:2 checks. Needs the dev server on :8765.
import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const fail = async (m) => { console.log('FAIL', m); await b.close(); process.exit(1); };
const ok = (m) => console.log('ok', m);
const VIEW = { width: 844, height: 390, isMobile: true, hasTouch: true };
const SIZES = [[844, 390], [667, 375], [812, 340], [737, 318]]; // 737x318: the Claude app's artifact viewer on an iPhone

async function open(view = VIEW) {
  const p = await b.newPage(); await p.setViewport(view);
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/index.html?test=1'); await p.waitForFunction('window.__ready', { timeout: 90000 });
  return { p, errs };
}
const toPre = (p, buy = []) => p.evaluate((buy) => { __game.start(); buy.forEach((id) => __game.buy(id)); }, buy).then(() => p.waitForFunction(() => { __game.ready(); return __game.G.phase === 'pre'; }, { timeout: 30000, polling: 200 }));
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
const box = (p, sel) => p.evaluate((sel) => [...document.querySelectorAll(sel)].filter((e) => !e.closest('.hidden') && e.getClientRects().length)
  .map((e) => { const r = e.getBoundingClientRect(); return { n: sel + (e.id ? '#' + e.id : ''), l: r.left, t: r.top, r: r.right, b: r.bottom }; }), sel);
const vfBox = (p) => p.evaluate(() => { const v = __game.VF(); return { n: 'VF', l: v.x, t: v.y, r: v.x + v.w, b: v.y + v.h, w: v.w, h: v.h }; });
const hit = (a, c) => a.l < c.r - 1 && c.l < a.r - 1 && a.t < c.b - 1 && c.t < a.b - 1;
const fmt = (o) => `${o.n}[${[o.l, o.t, o.r, o.b].map(Math.round)}]`;

{ // (d) upright prompt
  const { p, errs } = await open({ width: 390, height: 844, isMobile: true, hasTouch: true });
  const up = await p.evaluate(() => { const e = document.getElementById('rotate'); return { shown: getComputedStyle(e).display !== 'none', text: e.textContent }; });
  if (!up.shown || up.text !== 'TURN YOUR PHONE SIDEWAYS.SIDELINE SNAP PLAYS IN LANDSCAPE.') await fail('(d) upright prompt ' + JSON.stringify(up));
  await p.setViewport(VIEW);
  if (await p.evaluate(() => getComputedStyle(document.getElementById('rotate')).display !== 'none')) await fail('(d) prompt still shown sideways');
  ok('(d) upright shows the turn-sideways prompt, sideways hides it');
  // iPhone enlarges text in landscape unless the page opts out; headless Chrome doesn't, so check the opt-out is in the CSS
  if (!(await p.evaluate(() => [...document.styleSheets].some((sh) => [...sh.cssRules].some((r) => /text-size-adjust:\s*100%/.test(r.cssText)))))) await fail('(d) no text-size-adjust: 100% — iPhone will enlarge the text sideways');
  ok('(d) text is not enlarged by iPhone in landscape');
  // a small diagnostic under HOW IT WORKS: screen size and how much the device enlarges text (1.00 here)
  const diag = await p.waitForFunction(() => /SCREEN 844×390 · TEXT ×\d\.\d\d/.exec(document.getElementById('screen').textContent)?.[0], { timeout: 5000 }).then((h) => h.jsonValue()).catch(() => null);
  if (!diag || !diag.includes('844×390') || !/TEXT ×(0\.9[5-9]|1\.0[0-5])/.test(diag)) await fail('(d) title diagnostic ' + diag);
  ok('(d) title shows ' + diag);
  if (errs.length) await fail('page errors ' + errs); await p.close();
}
{ // (e) HUD fits on the edges at every size; (f) film column; (g) safe areas
  const { p, errs } = await open(); await toPre(p, ['booth', 'tendency']); await p.evaluate(() => __game.step(1 / 30, 5));
  for (const [w, h] of SIZES) {
    await p.setViewport({ width: w, height: h, isMobile: true, hasTouch: true }); await p.evaluate(() => __game.step(1 / 30, 2));
    await new Promise((r) => setTimeout(r, 450)); // let the chips' pop animation finish
    const vf = await vfBox(p);
    if (Math.abs(vf.w / vf.h - 1.5) > 0.01 || vf.h < 0.55 * h) await fail(`(e) ${w}x${h} viewfinder ${vf.w.toFixed(0)}x${vf.h.toFixed(0)}`);
    const items = [];
    for (const sel of ['#bug', '#reads .chip', '#snap', '#map', '#film', '#binderBtn', '#zoom']) items.push(...(await box(p, sel)));
    if (items.filter((i) => i.n.startsWith('#reads')).length < 2) await fail(`(e) ${w}x${h} expected intel chips, got ${items.map((i) => i.n)}`);
    for (const a of items) {
      if (a.l < -1 || a.t < -1 || a.r > w + 1 || a.b > h + 1) await fail(`(e) ${w}x${h} off screen: ${fmt(a)}`);
      if (hit(a, vf)) await fail(`(e) ${w}x${h} ${fmt(a)} covers the viewfinder ${fmt(vf)}`);
      for (const c of items) if (c !== a && !(a.n.startsWith('#reads') && c.n.startsWith('#reads')) && hit(a, c)) await fail(`(e) ${w}x${h} ${fmt(a)} overlaps ${fmt(c)}`);
    }
    for (const a of items.filter((i) => ['#zoom', '#map', '#binderBtn'].some((s) => i.n.startsWith(s)))) { const k = await p.evaluate(() => parseFloat(document.documentElement.style.getPropertyValue('--k')) || 1); if (a.r - a.l < 44 * k - 0.5 || a.b - a.t < 44 * k - 0.5) await fail(`(e) ${w}x${h} small target ${fmt(a)}`); }
    const sl = await box(p, '.slot');
    for (let i = 1; i < sl.length; i++) if (sl[i].t < sl[i - 1].b - 1 || Math.abs(sl[i].l - sl[0].l) > 2) await fail(`(f) ${w}x${h} film slots not a column: ${sl.map(fmt)}`);
    if (sl.length !== 5) await fail('(f) expected 5 slots, got ' + sl.length);
  }
  ok('(e) HUD on the edges, clear of the 3:2 viewfinder, at ' + SIZES.map((s) => s.join('x')).join(', ')); ok('(f) film slots stacked in a column');
  await p.setViewport(VIEW);
  await p.evaluate(() => { const s = document.documentElement.style; s.setProperty('--sl', '44px'); s.setProperty('--sr', '44px'); dispatchEvent(new Event('resize')); __game.step(1 / 30, 2); });
  const g = await p.evaluate(() => ({ bug: document.getElementById('bug').getBoundingClientRect().left, vf: __game.VF().x, film: document.getElementById('film').getBoundingClientRect().right, W: innerWidth }));
  if (g.bug < 44 || g.vf < 44 || g.film > g.W - 44) await fail('(g) notch insets ignored ' + JSON.stringify(g)); ok('(g) scorebug, viewfinder and film keep clear of the notch');
  if (errs.length) await fail('page errors ' + errs); await p.close();
}
{ // (h) turned upright and back mid-play
  const { p, errs } = await open(); await toPre(p); await toLive(p);
  await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true }); await p.evaluate(() => __game.step(1 / 60, 2));
  await p.setViewport(VIEW); await p.evaluate(() => __game.step(1 / 60, 2));
  const vf = await vfBox(p), m = await p.evaluate(() => { const c = document.getElementById('map'), r = c.getBoundingClientRect(); return { cw: c.width, bw: r.width * Math.min(2, devicePixelRatio || 1) }; });
  if (Math.abs(vf.w / vf.h - 1.5) > 0.01 || vf.l < 0 || vf.r > 844 || vf.b > 390) await fail('(h) viewfinder after rotating ' + fmt(vf));
  if (Math.abs(m.cw - m.bw) > 2) await fail('(h) map canvas not resized ' + JSON.stringify(m));
  const n0 = await p.evaluate(() => __game.G.frames.length); await p.touchscreen.tap(vf.l + vf.w / 2, vf.t + vf.h / 2);
  if ((await p.evaluate(() => __game.G.frames.length)) !== n0 + 1) await fail('(h) tap after rotating did not shoot');
  ok('(h) upright and back mid-play: refits and still shoots');
  if (errs.length) await fail('page errors ' + errs); await p.close();
}
{ // (i) practice coach stays off the viewfinder
  for (const [w, h] of SIZES.slice(0, 2)) {
    const { p, errs } = await open({ width: w, height: h, isMobile: true, hasTouch: true });
    await p.evaluate(() => __game.tutorial()); await p.waitForFunction(() => __game.G.phase === 'scout', { timeout: 30000 });
    await p.evaluate(() => { __game.buy('booth'); }); await p.waitForFunction(() => { __game.ready(); return __game.G.phase === 'pre'; }, { timeout: 30000, polling: 200 });
    await p.evaluate(() => __game.step(1 / 30, 3)); await new Promise((r) => setTimeout(r, 600)); // pop animations settle
    const c = await box(p, '#coach'), vf = await vfBox(p);
    if (!c.length) await fail(`(i) ${w}x${h} coach not showing`);
    if (hit(c[0], vf)) await fail(`(i) ${w}x${h} coach ${fmt(c[0])} covers the viewfinder ${fmt(vf)}`);
    if (c[0].b > h + 1) await fail(`(i) ${w}x${h} coach runs off the bottom ${fmt(c[0])}`);
    if (w === 667) { // Safari's bars appear: 35 px shorter, the coach must re-place
      await p.setViewport({ width: w, height: 340, isMobile: true, hasTouch: true }); await new Promise((r) => setTimeout(r, 300));
      const c2 = await box(p, '#coach'), v2 = await vfBox(p);
      if (c2[0].b > 341 || hit(c2[0], v2)) await fail(`(i) ${w}x340 after a resize the coach is ${fmt(c2[0])}, viewfinder ${fmt(v2)}`);
    }
    if (errs.length) await fail('page errors ' + errs); await p.close();
  }
  ok('(i) practice coach stays off the viewfinder');
}
{ // (k) PLAY asks to lock landscape; a refusal is harmless
  const p = await b.newPage(); await p.setViewport(VIEW);
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.evaluateOnNewDocument(() => { window.__locks = []; Object.defineProperty(screen.orientation, 'lock', { configurable: true, value: (o) => { window.__locks.push(o); return Promise.reject(new Error('not allowed')); } }); });
  await p.goto('http://localhost:8765/index.html'); await p.waitForSelector('#startBtn', { visible: true, timeout: 90000 });
  await p.click('#startBtn'); await new Promise((r) => setTimeout(r, 800));
  const l = await p.evaluate(() => window.__locks);
  if (l.length !== 1 || l[0] !== 'landscape') await fail('(k) orientation lock calls ' + JSON.stringify(l));
  if (errs.length) await fail('(k) page errors ' + errs); ok('(k) PLAY asks for landscape; a refusal is harmless'); await p.close();
}
{ // (j) practice scouting: the coach stays off the scouting card's header, cards and buttons
  for (const [w, h] of SIZES) {
    const { p, errs } = await open({ width: w, height: h, isMobile: true, hasTouch: true });
    await p.evaluate(() => __game.tutorial()); await p.waitForFunction(() => __game.G.phase === 'scout', { timeout: 30000 }); await new Promise((r) => setTimeout(r, 600));
    const c = (await box(p, '#coach'))[0], parts = [...(await box(p, '#scoutHead')), ...(await box(p, '#scout .scard')), ...(await box(p, '#readyBtn')), ...(await box(p, '#scoutBinder'))];
    if (!c) await fail(`(j) ${w}x${h} coach not showing`);
    for (const q of parts) if (hit(c, q)) await fail(`(j) ${w}x${h} coach ${fmt(c)} covers ${fmt(q)}`);
    if (c.b > h + 1 || c.t < -1) await fail(`(j) ${w}x${h} coach off screen ${fmt(c)}`);
    if (errs.length) await fail('page errors ' + errs); await p.close();
  }
  ok('(j) practice coach clear of the scouting card');
}
{ // (l) the off-screen ball arrow sits inside the viewfinder, on both sides
  const { p, errs } = await open(); await toPre(p);
  for (const dx of [-25, 25]) {
    await p.evaluate((dx) => { __game.setZoom(5); const b = __game.ballAt(); __game.aimAt(b[0] + dx, 1, b[2]); __game.step(1 / 60, 1); }, dx);
    const a = await box(p, '#offball'), vf = await vfBox(p);
    if (!a.length) await fail(`(l) aiming ${dx} m off the ball shows no arrow`);
    const m = { l: (a[0].l + a[0].r) / 2, r: (a[0].l + a[0].r) / 2, t: (a[0].t + a[0].b) / 2, b: (a[0].t + a[0].b) / 2 };
    if (m.l < vf.l || m.l > vf.r || m.t < vf.t || m.t > vf.b) await fail(`(l) arrow ${fmt(a[0])} outside the viewfinder ${fmt(vf)}`);
  }
  ok('(l) off-screen ball arrow stays inside the viewfinder');
  if (errs.length) await fail('page errors ' + errs); await p.close();
}
{ // (n) the rival's arrow on the mini-map appears only after the snap (the map marks data-rival when it draws her)
  const { p, errs } = await open(); await toPre(p); await p.evaluate(() => __game.step(1 / 30, 10));
  const shown = () => p.evaluate(() => document.getElementById('map').dataset.rival);
  const pre = await shown(); await toLive(p); await p.evaluate(() => __game.step(1 / 30, 2)); const live = await shown();
  if (pre !== '0' || live !== '1') await fail(`(n) rival arrow on the map: before the snap ${pre}, after ${live}`);
  ok('(n) rival arrow hidden before the snap, shown after');
  if (errs.length) await fail('page errors ' + errs); await p.close();
}
ok('all');
await b.close();
