// Quick start checks: PLAY on the title goes straight into snap 1 (no scouting panel, free kit, short clock); snap 2 scouts as usual.
// Runs the sync-bake page and the real async-bake path. Needs the dev server on :8765.
import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const fail = async (m) => { console.log('FAIL', m); await b.close(); process.exit(1); };
const ok = (m) => console.log('ok', m);
for (const q of ['test=1', 'test=1&asyncbake=1']) {
  const p = await b.newPage(); await p.setViewport({ width: 844, height: 390, isMobile: true, hasTouch: true });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8765/index.html?' + q); await p.waitForFunction('window.__ready', { timeout: 90000 });
  await p.evaluate(() => { __game.store.tutorialDone = false; });
  // the title: PLAY is the big button, on screen, at least 44 px tall, rules folded away
  let r = await p.evaluate(() => {
    const s = document.getElementById('startBtn').getBoundingClientRect(), t = document.getElementById('tutBtn').getBoundingClientRect();
    return { play: document.getElementById('startBtn').textContent, h: s.height, w: s.width, tw: t.width, bottom: Math.max(s.bottom, t.bottom), how: !!document.querySelector('details.how:not([open])') };
  });
  if (!/PLAY/.test(r.play) || r.h < 44 || r.bottom > 812 || !r.how) await fail(q + ' title ' + JSON.stringify(r)); ok(q + ' title: PLAY on screen, rules folded');
  await p.tap('#startBtn');
  r = await p.waitForFunction(() => __game.G.phase === 'pre', { timeout: 5000 }).then(() => true, () => false);
  if (!r) await fail(q + ' PLAY did not reach the pre-snap, phase ' + (await p.evaluate(() => __game.G.phase)));
  r = await p.evaluate(() => ({ screen: !document.getElementById('screen').classList.contains('hidden') && document.getElementById('screen').textContent.includes('READY'),
    kit: [...__game.G.loadout.owned], t: __game.G.t, idx: __game.G.idx, intel: __game.G.intel.map((i) => i.who), tip: document.getElementById('tip')?.textContent || '' }));
  if (r.screen || r.idx !== 0) await fail(q + ' scouting panel shown on the quick snap ' + JSON.stringify(r));
  for (const id of ['booth', 'spot', 'bullet', 'now']) if (!r.kit.includes(id)) await fail(q + ' kit missing ' + id + ' ' + JSON.stringify(r));
  if (r.kit.includes('zoom')) await fail(q + ' kit still has the AUTO-ZOOM card ' + JSON.stringify(r));
  if (r.t < -4.01 || !r.intel.includes('BOOTH')) await fail(q + ' clock/intel ' + JSON.stringify(r));
  ok(q + ' snap 1: no panel, free kit, booth call, clock ' + r.t.toFixed(2));
  await p.evaluate(() => { let n = 0; while (__game.G.phase !== 'live' && n++ < 400) __game.step(1 / 30, 1); });
  r = await p.evaluate(() => __game.G.phase); if (r !== 'live') await fail(q + ' never snapped'); ok(q + ' snaps on its own');
  const vc = await p.evaluate(() => { __game.step(1 / 30, 45); const v = __game.VF(); return [v.x + v.w / 2, v.y + v.h / 2]; }); await p.touchscreen.tap(vc[0], vc[1]); await p.evaluate(() => __game.step(1 / 30, 2));
  await p.evaluate(() => { let n = 0; while (__game.G.phase !== 'sheet' && n++ < 300) __game.step(1 / 30, 10); });
  r = await p.evaluate(() => [__game.G.phase, __game.G.frames.length]); if (r[0] !== 'sheet' || r[1] < 1) await fail(q + ' sheet ' + JSON.stringify(r)); ok(q + ' shot and sheet');
  await p.tap('#nextBtn');
  await p.waitForFunction(() => __game.G.idx === 1, { timeout: 5000 });
  r = await p.evaluate(() => [__game.G.phase, document.getElementById('screen').textContent.includes('READY'), __game.G.loadout.left, document.getElementById('screen').textContent]);
  if (r[0] !== 'scout' || !r[1] || r[2] !== 4) await fail(q + ' snap 2 should scout with 4 energy ' + JSON.stringify(r.slice(0, 3))); ok(q + ' snap 2 scouts as usual');
  if (!/Spend 4 energy, then READY/.test(r[3]) || !/booth headset names the target/i.test(r[3])) await fail(q + ' snap 2 lacks the first-panel tip'); ok(q + ' snap 2 explains the panel');
  if (errs.length) await fail(q + ' page errors ' + errs);
  await p.close();
}
ok('all');
await b.close();
