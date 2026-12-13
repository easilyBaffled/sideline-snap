// Actor checks: feet on the turf, toy posing on the hips pivot, segments() shape, baked posing and restore.
import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const fail = async (m) => { console.log('FAIL', m); await b.close(); process.exit(1); };
const ok = (m) => console.log('ok', m);
const p = await b.newPage(); await p.setViewport({ width: 375, height: 812, isMobile: true, hasTouch: true });
const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errs.push(m.text()); });
await p.goto('http://localhost:8765/index.html?test=1'); await p.waitForFunction('window.__ready', { timeout: 90000 });
await p.evaluate(() => { __game.store.speed = 1; __game.start(); __game.G.t = 0.5; __game.step(1 / 30, 1); });

// 1. feet on the turf
const low = await p.evaluate(() => __game.G.sim.actors.map((a) => [a.id, __game.lowestPoint(a.id)]));
const bad = low.filter(([, y]) => !(y >= -0.03));
if (bad.length) await fail('feet below turf ' + JSON.stringify(bad.slice(0, 4))); ok(`feet on the turf (${low.length} players, lowest ${Math.min(...low.map((l) => l[1])).toFixed(3)})`);

// 2. toy posing: pitch + lift on the pivot
const toy = await p.evaluate(() => {
  const A = __game.actorFor('NYG81');
  if (typeof A.applyToy !== 'function') return { err: 'no applyToy' };
  const h0 = (A.group.updateMatrixWorld(true), A.bones.torso.getWorldPosition(new A.group.position.constructor()).y);
  const t = { w: 1, pitch: 1.4, lift: 0.3, sq: 1, alY: 0, alZ: 0, arY: 0, arZ: 0, ll: 0, lr: 0, head: 0 };
  const springs = {}; for (let i = 0; i < 120; i++) { A.apply({ x: 0, z: 0, f: 0, anim: 'sprint', animT: 0.5, pre: false }); A.applyToy(t, springs, 1 / 120); }
  A.group.updateMatrixWorld(true);
  const h1 = A.bones.torso.getWorldPosition(new A.group.position.constructor()).y;
  const pv = [A.pivot.rotation.x, A.pivot.position.y];
  A.apply({ x: 0, z: 0, f: 0, anim: 'sprint', animT: 0.5, pre: false }); // apply() must reset the pivot
  return { h0, h1, pv, back: [A.pivot.rotation.x, A.pivot.position.y, A.pivot.scale.y] };
});
if (toy.err) await fail(toy.err);
if (!(toy.h1 > 0.9 && toy.h1 < 1.6)) await fail('torso height ' + JSON.stringify(toy)); ok(`toy pitch/lift torso y ${toy.h0.toFixed(2)} -> ${toy.h1.toFixed(2)}`);
if (Math.abs(toy.pv[0] - 1.4) > 0.05) await fail('pivot pitch ' + JSON.stringify(toy.pv));
if (toy.back[0] !== 0 || Math.abs(toy.back[1] - 1.05) > 1e-6 || toy.back[2] !== 1) await fail('apply() did not reset pivot ' + JSON.stringify(toy.back)); ok('apply() resets the pivot');

// 3. segments()
const seg = await p.evaluate(() => {
  const A = __game.actorFor('NE37'); A.apply({ x: 0, z: 0, f: 0, anim: 'sprint', animT: 0.5, pre: false });
  const s = A.segments(), isArr = (a, n) => Array.isArray(a) && a.length === n && a.every(Number.isFinite);
  const names = ['torso', 'head', 'arm-left', 'arm-right', 'leg-left', 'leg-right'];
  return { keys: Object.keys(s).sort(), good: names.every((n) => s[n] && isArr(s[n].pivot, 3) && isArr(s[n].q, 4) && isArr(s[n].center, 3) && isArr(s[n].half, 3) && s[n].half.every((h) => h > 0) && isArr(s[n].v, 3) && isArr(s[n].w, 3) && s[n].v.every((x) => x === 0)), tq: s.torso.torsoLocalQ, half: names.map((n) => s[n].half.map((x) => +x.toFixed(2))) };
});
if (seg.keys.length !== 6 || !seg.good) await fail('segments ' + JSON.stringify(seg)); if (!Array.isArray(seg.tq) || seg.tq.length !== 4) await fail('torsoLocalQ'); ok('segments(): 6 parts, positive halves ' + JSON.stringify(seg.half));
const ref = await p.evaluate(() => { const r = __game.G.sim.actors.find((a) => a.team === 'REF'); if (!r) return 'none'; const s = __game.actorFor(r.id).segments(); return s.head.half.every((h) => h > 0) ? 'good' : 'bad'; });
if (ref === 'bad') await fail('ref head segment'); ok('ref (no helmet) head segment ' + ref);

// 4. baked posing, then restore
const bk = await p.evaluate(() => {
  const A = __game.actorFor('NE37'), st = { x: 3, z: 2, f: 0.7, anim: 'sprint', animT: 0.5, pre: false };
  if (typeof A.applyBaked !== 'function') return { err: 'no applyBaked' };
  A.apply(st);
  const s = Math.SQRT1_2, root = { p: [10, 1.2, -4], q: [0, s, 0, s] };
  const bones = { torso: [0.1, 0, 0, Math.sqrt(1 - 0.01)], head: [0, 0.2, 0, Math.sqrt(1 - 0.04)] };
  A.applyBaked({ root, bones });
  A.group.updateMatrixWorld(true);
  const wp = A.rig.root.getWorldPosition(new A.group.position.constructor()), wq = A.rig.root.getWorldQuaternion(new A.group.quaternion.constructor()), ws = A.rig.root.getWorldScale(new A.group.position.constructor());
  const out = { wp: wp.toArray(), wq: wq.toArray(), ws: ws.toArray(), tq: A.bones.torso.quaternion.toArray(), sh: A.shadow.getWorldPosition(new A.group.position.constructor()).toArray() };
  A.apply(st); A.group.updateMatrixWorld(true);
  out.rootBack = [A.rig.root.position.y, A.rig.root.parent === A.pivot, A.pivot.position.y, A.group.position.x];
  out.low = __game.lowestPoint('NE37');
  return out;
});
if (bk.err) await fail(bk.err);
const near = (a, b, e = 1e-4) => a.every((x, i) => Math.abs(x - b[i]) < e);
if (!near(bk.wp, [10, 1.2, -4]) || !near(bk.wq, [0, Math.SQRT1_2, 0, Math.SQRT1_2]) || Math.abs(bk.ws[0] - 2.65) > 1e-4) await fail('baked root ' + JSON.stringify(bk)); ok('applyBaked sets the root world transform, scale kept');
if (!near(bk.tq, [0.1, 0, 0, Math.sqrt(0.99)])) await fail('baked torso q ' + JSON.stringify(bk.tq)); ok('applyBaked sets bone quaternions');
if (bk.rootBack[1] !== true || bk.rootBack[3] !== 3 || bk.low < -0.03) await fail('apply() did not restore ' + JSON.stringify(bk.rootBack) + ' low ' + bk.low); ok('apply() restores normal posing after a bake');

if (errs.length) await fail('page errors ' + errs);
console.log('ok all'); await b.close();
