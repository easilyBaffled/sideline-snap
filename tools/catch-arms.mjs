// Where are the receiver's and the cover DB's hands at the catch? Keyed run-in baked with and without the live ball reaction,
// against the live pose. Prints hand-tip heights (yd) and the gap between the two hands. Needs the dev server.
import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage(); await p.setViewport({ width: 844, height: 390, isMobile: true, hasTouch: true });
p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await p.goto('http://localhost:8765/index.html?test=1'); await p.waitForFunction('window.__ready', { timeout: 90000 });
const rows = await p.evaluate(async (snaps) => {
  const C = await import('/js/contact.js'), CS = await import('/js/contactspec.js'), CANNON = await import('/vendor/cannon-es.js'), { evalActor } = await import('/js/sim.js');
  const out = [];
  for (const i of snaps) {
    __game.beginPlay(i); const sim = __game.G.sim, spec = CS.contactSpec(sim), p = sim.p, af = (s) => __game.actorFor(s.id);
    const tc = p.catch.t + 0.02, V = __game.actorFor(spec.carrier).group.position.constructor;
    const bakeNo = C.bakeContact(sim, spec, af, CANNON), bakeRe = C.bakeContact(sim, spec, af, CANNON, { react: __game.reactFor });
    const tip = (a, n) => { const bone = a.bones[n], bx = a.boneBoxes()[n], o = bone.getWorldPosition(new V()); let best = null, d = -1;
      for (const x of [bx.min.x, bx.max.x]) for (const y of [bx.min.y, bx.max.y]) for (const z of [bx.min.z, bx.max.z]) { const w = new V(x, y, z).applyMatrix4(bone.matrixWorld); const dd = w.distanceTo(o); if (dd > d) { d = dd; best = w; } }
      return best; };
    const hands = (a) => { a.group.updateMatrixWorld(true); const l = tip(a, 'arm-left'), r = tip(a, 'arm-right'); const bl = sim.ballAt(tc), B = new V(bl.x, bl.y, bl.z); return { yL: +l.y.toFixed(2), yR: +r.y.toFixed(2), gap: +l.distanceTo(r).toFixed(2), toBall: +Math.min(l.distanceTo(B), r.distanceTo(B)).toFixed(2) }; };
    const ids = [sim.target.id, 'NE' + p.coverDB].filter((id) => bakeRe.ids.includes(id));
    for (const id of ids) {
      const a = __game.actorFor(id), st = evalActor(sim.by[id], tc);
      for (let t = Math.max(0, tc - 1); t < tc - 1e-9; t += 1 / 60) { const u = evalActor(sim.by[id], t); a.apply(u, null, __game.reactFor(sim.by[id], u, t)); } // the live game's frames up to the catch
      a.apply(st, null, __game.reactFor(sim.by[id], st, tc)); const live = hands(a);
      a.applyBaked(C.sampleBake(bakeNo, id, tc)); const no = hands(a);
      a.applyBaked(C.sampleBake(bakeRe, id, tc)); const re = hands(a);
      out.push({ snap: i + 1, id, tc, t0: bakeRe.t0, live, bakedNoReact: no, bakedReact: re });
    }
  }
  return out;
}, [0, 3, 7]);
for (const r of rows) console.log(JSON.stringify(r));
await b.close();
