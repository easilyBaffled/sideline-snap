// node tools/contact-metrics.mjs [snap...]: tuning numbers for each contact snap's bake (dev server up).
// Per player: downAt, torso spin after landing (total turn in rad from downAt + 0.2 to the end, peak rad/s after downAt + 0.3),
// slide after landing (torso travel from downAt + 0.2), peak torso y, inv = seconds after contact
// with the legs above the head (headstands, legs-up curls). Per snap: carrier end distance and camera reach.
import puppeteer from 'puppeteer-core';
const want = process.argv.slice(2).map(Number), TRY = JSON.parse(process.env.TUNE_TRY || '{}'); // TUNE_TRY='{"1":{"pitchCap":1}}' tries overrides by snap number
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage(); await p.setViewport({ width: 844, height: 390, isMobile: true, hasTouch: true });
p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await p.goto('http://localhost:8765/index.html?test=1'); await p.waitForFunction('window.__ready', { timeout: 90000 });
const rows = await p.evaluate(async (want, TRY) => {
  const C = await import('/js/contact.js'), CS = await import('/js/contactspec.js'), CANNON = await import('/vendor/cannon-es.js');
  const ang = (a, b) => { const d = Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]); return 2 * Math.acos(Math.min(1, d)); };
  const out = [];
  for (let i = 0; i < 12; i++) {
    if (want.length && !want.includes(i + 1)) continue;
    __game.beginPlay(i); const sim = __game.G.sim, spec = CS.contactSpec(sim); if (!spec) continue; if (TRY[i + 1]) spec.tune = { ...spec.tune, ...TRY[i + 1] };
    const t = performance.now(), bake = C.bakeContact(sim, spec, (s) => __game.actorFor(s.id), CANNON, { react: __game.reactFor }), ms = performance.now() - t;
    const hz = bake.hz, iC = Math.round((spec.tContact - bake.t0) * hz), pl = {};
    let reach = 0;
    for (const id of bake.ids) {
      const F = bake.frames[id], T = bake.torso[id], dn = bake.downAt[id];
      const iD = Number.isFinite(dn) ? Math.round((dn - bake.t0) * hz) : null;
      let turn = 0, peakW = 0, slide = 0, peakY = 0, inv = 0;
      for (let k = 1; k < F.length; k++) {
        const w = ang(F[k - 1].root.q, F[k].root.q) * hz;
        if (iD !== null && k > iD + 0.2 * hz) { turn += w / hz; slide += Math.hypot(T[k][0] - T[k - 1][0], T[k][2] - T[k - 1][2]); }
        if (iD !== null && k > iD + 0.3 * hz) peakW = Math.max(peakW, w);
        if (k >= iC && k % 2 === 0) { const a = __game.actorFor(id); a.applyBaked(F[k]); a.group.updateMatrixWorld(true); const y = (n) => a.bones[n].localToWorld(a.boneBoxes()[n].getCenter(new a.group.position.constructor())).y; if ((y('leg-left') + y('leg-right')) / 2 > y('head') + 0.15) inv += 2 / hz; } // legs above the head
        if (k >= iC) { peakY = Math.max(peakY, T[k][1]); reach = Math.max(reach, Math.abs(T[k][0] - sim.endX)); }
      }
      const e = T[T.length - 1];
      pl[id] = { down: iD === null ? null : +dn.toFixed(2), turn: +turn.toFixed(2), peakW: +peakW.toFixed(1), slide: +slide.toFixed(2), peakY: +peakY.toFixed(2), inv: +inv.toFixed(2), end: [+e[0].toFixed(1), +e[1].toFixed(2), +e[2].toFixed(1)] };
    }
    const e = bake.torso[spec.carrier][bake.torso[spec.carrier].length - 1];
    out.push({ snap: i + 1, ms: Math.round(ms), tContact: spec.tContact, t1: +bake.t1.toFixed(2), sim: [sim.endX, sim.endZ], endD: +Math.hypot(e[0] - sim.endX, e[2] - sim.endZ).toFixed(2), reach: +reach.toFixed(2), hash: [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(bake))))].slice(0, 8).map((x) => x.toString(16).padStart(2, '0')).join(''), pl });
  }
  return out;
}, want, TRY);
for (const r of rows) { console.log(`snap ${r.snap} bake ${r.ms} ms tContact ${r.tContact} t1 ${r.t1} sim end ${r.sim} endD ${r.endD} reach ${r.reach} hash ${r.hash}`); for (const [id, x] of Object.entries(r.pl)) console.log(`   ${id} ${JSON.stringify(x)}`); }
await b.close();
