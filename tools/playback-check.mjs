// Contact playback check (plan Task 7): the game plays the baked recording in poseAt, at any speed and in bullet time,
// the rival's shot uses the baked bodies, the tutorial snap bakes, leaving a snap mid-bake never leaks into the next one.
// Default pages bake synchronously (?test=1); the async path is exercised with ?test=1&asyncbake=1. Needs the dev server.
import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const fail = async (m) => { console.log('FAIL', m); await b.close(); process.exit(1); };
const ok = (m) => console.log('ok', m);
async function page(q = '') {
  const p = await b.newPage(); await p.setViewport({ width: 375, height: 812, isMobile: true, hasTouch: true });
  p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message)); p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/404/.test(m.text())) p.errs.push(m.text()); });
  await p.goto('http://localhost:8765/index.html?test=1' + q); await p.waitForFunction('window.__ready', { timeout: 90000 });
  await p.evaluate(() => { __game.store.speed = 1; __game.store.tutorialDone = false; });
  return p;
}
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

// ---- sync page ----
let p = await page(), r;
// 1. identical at any speed, with and without bullet time; positions come from the bake
const run = (speed, bullet) => p.evaluate(async (speed, bullet) => {
  const g = __game, G = g.G, C = await import('/js/contact.js'), CS = await import('/js/contactspec.js');
  g.store.speed = speed; g.beginPlay(0); if (bullet) g.buy('bullet'); g.ready(); g.moveTo(-19);
  if (typeof g.bake !== 'function' || !g.bake()) return { nobake: true };
  const tc = CS.contactSpec(G.sim).tContact, T = tc + 0.3;
  g.step(1 / 30, Math.round(-G.t * 30) + 2);
  G.t = T - 0.2; for (let i = 0; i < 4; i++) g.step(0.05 / (speed * (1 - 0.74 * G.bt)), 1); // really stepped at this speed
  G.t = T; g.step(0, 1);
  const s = g.states(), v = (a) => a.group.position.constructor, out = {};
  for (const id of ['NYG81', 'NE37']) { const a = g.actorFor(id); a.group.updateMatrixWorld(true); const q = a.bones.torso.getWorldPosition(new (v(a))()); out[id] = { x: s[id].x, z: s[id].z, anim: s[id].anim, tx: q.x, ty: q.y, tz: q.z }; }
  const bs = C.bakeState(g.bake(), 'NYG81', T);
  return { out, bsx: bs.x, bsz: bs.z, bt: G.bt, ids: g.bake().ids, ball: G.ball, bb: C.bakeBall(g.bake(), T) };
}, speed, bullet);
const A = await run(1, false), B = await run(0.3, false), Cc = await run(0.4, true);
if (A.nobake) await fail('no __game.bake() on snap 1');
const same = (x, y) => Object.keys(x).every((k) => (typeof x[k] === 'number' ? near(x[k], y[k]) : x[k] === y[k]));
for (const id of ['NYG81', 'NE37']) { if (!same(A.out[id], B.out[id])) await fail(`${id} differs between speed 1 and 0.3: ${JSON.stringify([A.out[id], B.out[id]])}`); if (!same(A.out[id], Cc.out[id])) await fail(`${id} differs with bullet time bought: ${JSON.stringify([A.out[id], Cc.out[id]])}`); }
ok('snap 1 at tContact+0.3 identical at speed 1.0, 0.3 and 0.4 with bullet time bought');
if (!near(A.out.NYG81.x, A.bsx) || !near(A.out.NYG81.z, A.bsz)) await fail('states.NYG81 is not bakeState ' + JSON.stringify([A.out.NYG81, A.bsx, A.bsz])); ok('states.NYG81 x,z equal bakeState');
if (!A.ids.includes('NYG81') || !A.ids.includes('NE37')) await fail('bake ids ' + A.ids);
if (!A.bb || !near(A.ball.x, A.bb.x) || !near(A.ball.y, A.bb.y) || !near(A.ball.z, A.bb.z)) await fail('G.ball is not bakeBall ' + JSON.stringify([A.ball, A.bb])); ok('G.ball equals bakeBall');
// 2. sampling outside the window falls back to the script (not baked)
r = await p.evaluate(async () => { const g = __game, G = g.G; g.beginPlay(0); g.ready(); const bk = g.bake(); G.t = bk.t0 - 0.5; g.step(0, 1); const { evalActor } = await import('/js/sim.js'); const st = g.states().NYG81, e = evalActor(G.sim.by.NYG81, G.t); return [st.x - e.x, st.z - e.z, bk.idx]; });
if (r[0] !== 0 || r[1] !== 0 || r[2] !== 0) await fail('outside the window should use the script ' + JSON.stringify(r)); ok('outside the bake window the script drives (bake idx tagged ' + r[2] + ')');
// 3. rival shot inside the contact window uses the baked bodies
r = await p.evaluate(async () => {
  const g = __game, G = g.G, C = await import('/js/contact.js'), CS = await import('/js/contactspec.js'), { evalActor } = await import('/js/sim.js');
  g.beginPlay(0); g.ready(); const sim = G.sim, spec = CS.contactSpec(sim), bk = g.bake();
  const R_OFF1 = 0.03, want = spec.tContact + 0.2; sim.mainPeak = { ...sim.mainPeak, t: want - R_OFF1 - (sim.p.rival.ok ? 0 : 0.32) };
  const riv = g.rivalShot(); const st = g.states()[riv.g.who.id], q = C.bakeState(bk, riv.g.who.id, riv.t);
  const e = evalActor(sim.by[riv.g.who.id], riv.t);
  return { t: riv.t, want, who: riv.g.who.id, st: [st.x, st.z], baked: q && [q.x, q.z], script: [e.x, e.z] };
});
if (!r.baked || !near(r.t, r.want, 1e-9) && !near(r.t, r.want, 1e-6)) await fail('rival shot setup ' + JSON.stringify(r));
if (Math.hypot(r.st[0] - r.baked[0], r.st[1] - r.baked[1]) > 0.5 || Math.hypot(r.st[0] - r.baked[0], r.st[1] - r.baked[1]) > 1e-6) await fail('rival shot subject is not at the baked torso ' + JSON.stringify(r)); ok(`rival shot at tContact+0.2 grades the baked body of ${r.who} (script would be ${Math.hypot(r.script[0] - r.baked[0], r.script[1] - r.baked[1]).toFixed(2)} yd away)`);
// 4. the same snap twice gives identical bakes
r = await p.evaluate(() => { const g = __game; g.beginPlay(0); const a = JSON.stringify(g.bake()); g.beginPlay(3); g.beginPlay(0); const c = JSON.stringify(g.bake()); return [a === c, a.length, !!a]; });
if (!r[0] || !r[1]) await fail('second run of snap 1 differs ' + JSON.stringify(r)); ok('snap 1 twice gives identical bakes (' + r[1] + ' chars)');
// 5. a non-contact snap has no bake and plays the script
r = await p.evaluate(() => { __game.beginPlay(1); return __game.bake(); }); if (r !== null) await fail('snap 2 should have no bake'); ok('snap 2 has no bake');
// 6. tutorial practice snap bakes before the snap
r = await p.evaluate(async () => { __game.tutorial(); await __game.bakeReady(); const k = __game.bake(); return [__game.G.tut && __game.G.phase, k && k.idx, k && k.ids]; });
if (r[0] !== 'scout' || r[1] !== 0 || !r[2]) await fail('tutorial bake ' + JSON.stringify(r)); ok('tutorial practice snap has its bake before READY');
// 7. from the handoff on, the ball stays with the carrier through every contact snap's window (it used to drop flat onto the turf after contact on catch snaps). Before the handoff a catch may still be in the air.
r = await p.evaluate(async () => {
  const g = __game, G = g.G, CS = await import('/js/contactspec.js'), { DRIVE } = await import('/data/drive.js'), out = [];
  for (let i = 0; i < DRIVE.length; i++) {
    g.beginPlay(i); const sim = G.sim, spec = CS.contactSpec(sim); if (!spec) continue; g.ready();
    const bk = g.bake(), a = g.actorFor(spec.carrier), V = a.group.position.constructor; let worst = 0, at = 0, holder = null;
    for (let t = spec.tHandoff; t <= bk.t1 - 1e-6; t += 1 / 60) { G.t = t; g.step(0, 1); a.group.updateMatrixWorld(true);
      const q = a.bones.torso.localToWorld(a.boneBoxes().torso.getCenter(new V())), b = g.ballAt(), d = Math.hypot(b[0] - q.x, b[1] - q.y, b[2] - q.z); if (d > worst) { worst = d; at = t; }
      if (G.ball.holder !== spec.carrier) holder = [t, G.ball.holder]; }
    out.push({ snap: i + 1, worst, at, holder });
  }
  return out;
});
for (const o of r) { if (!(o.worst <= 0.6)) await fail(`snap ${o.snap}: the ball is ${o.worst.toFixed(2)} yd from the carrier's torso at t ${o.at.toFixed(2)} (limit 0.6)`); if (o.holder) await fail(`snap ${o.snap}: G.ball.holder is ${o.holder[1]} at t ${o.holder[0].toFixed(2)}, not the carrier`); }
ok('the ball stays within 0.6 yd of the carrier\'s baked torso from the handoff to the end of every contact snap window, and he is the holder (worst ' + r.map((o) => o.snap + ':' + o.worst.toFixed(2)).join(' ') + ')');
// 8. the whistle comes after the window (bake.t1 <= tOver): endPlay's pose and every frame of the results sheet hold the last baked frame; nobody pops back to the script
r = await p.evaluate(async () => {
  const g = __game, G = g.G, CS = await import('/js/contactspec.js'), { DRIVE } = await import('/data/drive.js'), out = []; G.tut = null; // (test 6 left the tutorial running)
  const snapshot = (bk) => { const s = g.states(), o = { ball: [G.ball.x, G.ball.y, G.ball.z, G.ball.holder, G.ball.air] };
    for (const id of bk.ids) { const a = g.actorFor(id); a.group.updateMatrixWorld(true); const V = a.group.position.constructor; o[id] = [s[id].x, s[id].z, s[id].anim, ...['torso', 'head', 'arm-left', 'arm-right', 'leg-left', 'leg-right'].flatMap((n) => a.bones[n].getWorldPosition(new V()).toArray())]; }
    return o; };
  for (let i = 0; i < DRIVE.length; i++) {
    g.beginPlay(i); const sim = G.sim; if (!CS.contactSpec(sim)) continue; g.ready();
    const bk = g.bake(); G.t = bk.t1; g.step(0, 1); const at1 = snapshot(bk), ph1 = G.phase;
    G.t = sim.tOver + 0.5; g.step(0, 1); const late = snapshot(bk), phase = G.phase;
    G.t = sim.tOver + 3; g.step(0, 1); const later = snapshot(bk);
    const diff = (A, B) => Math.max(...Object.keys(A).flatMap((k) => A[k].map((v, j) => (typeof v === 'number' ? Math.abs(v - B[k][j]) : v === B[k][j] ? 0 : 1e9))));
    out.push({ snap: i + 1, t1: bk.t1, tOver: sim.tOver, phase: ph1 + '>' + phase, d1: diff(at1, late), d2: diff(at1, later), anims: bk.ids.map((id) => [at1[id][2], late[id][2]]) });
  }
  return out;
});
for (const o of r) { if (!(o.d1 <= 1e-9 && o.d2 <= 1e-9)) await fail(`snap ${o.snap}: after the whistle (tOver ${o.tOver.toFixed(2)}, bake ends ${o.t1.toFixed(2)}) the baked bodies or the ball differ from their last frame by ${o.d1.toExponential(1)} / ${o.d2.toExponential(1)} ${JSON.stringify(o.anims)}`); }
ok('at tOver + 0.5 and + 3 the baked bodies (x, z, anim, all six bones) and the ball equal their values at t1 on every contact snap (bake ends ' + r.map((o) => o.snap + ':' + o.t1.toFixed(2) + '/' + o.tOver.toFixed(2)).join(' ') + '; sheet phase ' + [...new Set(r.map((o) => o.phase))] + ')');
if (p.errs.length) await fail('errors ' + p.errs); await p.close();

// ---- async page ----
p = await page('&asyncbake=1');
r = await p.evaluate(async () => { const g = __game; g.beginPlay(0); const pend = g.bake() === null, txt = document.getElementById('readyBtn').textContent; g.ready(); const still = g.G.phase; await g.bakeReady(); return { pend, txt, still, after: g.G.phase, bake: !!g.bake(), txt2: document.getElementById('readyBtn')?.textContent }; });
if (!r.pend || !/…/.test(r.txt) || r.still !== 'scout' || !r.bake || /…/.test(r.txt2) || r.after !== 'scout') await fail('async READY ' + JSON.stringify(r)); ok('READY shows … and ignores taps until the bake lands, then reads READY');
r = await p.evaluate(async () => { const g = __game; g.beginPlay(0); await g.bakeReady(); g.ready(); return g.G.phase; }); if (r !== 'pre') await fail('READY after the bake ' + r); ok('READY proceeds once the bake has landed');
// SKIP during scouting of snap 1, then snap 2: no errors, no bake leaks
r = await p.evaluate(async () => { const g = __game; g.beginPlay(0); g.beginPlay(1); await g.bakeReady(); await new Promise((r) => setTimeout(r, 1500)); const b2 = g.bake(); g.beginPlay(0); g.beginPlay(3); await new Promise((r) => setTimeout(r, 1500)); const b4 = g.bake(); return { b2, idx4: b4 && b4.idx, ids4: b4 && b4.ids }; });
if (r.b2 !== null) await fail('stale bake landed on snap 2'); if (r.idx4 !== 3 || !r.ids4 || !r.ids4.length) await fail('snap 4 bake ' + JSON.stringify(r)); ok('leaving snap 1 mid-bake: snap 2 has no bake, snap 4 has its own');
// tutorial skip mid-bake
await p.evaluate(() => __game.tutorial()); await p.waitForSelector('#skipTut', { visible: true }); await new Promise((r) => setTimeout(r, 150)); await p.tap('#skipTut'); await new Promise((r) => setTimeout(r, 1500));
r = await p.evaluate(async () => { await __game.bakeReady(); return [__game.G.tut, __game.G.idx, __game.G.phase, __game.bake() && __game.bake().idx]; });
if (r[0] !== null || r[1] !== 0 || r[2] !== 'scout' || r[3] !== 0) await fail('tutorial skip ' + JSON.stringify(r)); ok('SKIP the tutorial mid-bake: drive snap 1 has one bake');
// ending the drive while a bake is pending: nothing lands, nothing throws
r = await p.evaluate(async () => { const g = __game; g.beginPlay(0); const pend = g.G.bakeWait; g.finishDrive(); await new Promise((r) => setTimeout(r, 1500)); return { pend, bake: g.bake(), wait: g.G.bakeWait, phase: g.G.phase }; });
if (!r.pend || r.bake !== null || r.wait || r.phase !== 'file') await fail('finishDrive mid-bake ' + JSON.stringify(r)); ok('leaving to the file screen mid-bake: no bake lands, no errors');
// first ordinary frames after a bake posed the actors look the same as without a bake
r = await p.evaluate(async () => {
  const g = __game, G = g.G, C = await import('/js/contact.js'), CS = await import('/js/contactspec.js');
  g.beginPlay(0); if (g.bake()) return { err: 'bake already there' };
  const spec = CS.contactSpec(G.sim), ids = ['NYG81', 'NE37'], names = ['torso', 'head', 'arm-left', 'arm-right', 'leg-left', 'leg-right'];
  const snapshot = () => { const o = {}; for (const id of ids) { const a = g.actorFor(id); a.group.updateMatrixWorld(true); o[id] = { bones: names.map((n) => a.bones[n].quaternion.toArray()), root: [...a.rig.root.position.toArray(), ...a.rig.root.quaternion.toArray(), ...a.rig.root.scale.toArray()], rootBone: [...a.rootBone.position.toArray(), ...a.rootBone.quaternion.toArray(), ...a.rootBone.scale.toArray()], pivot: [...a.pivot.position.toArray(), ...a.pivot.scale.toArray()], low: g.lowestPoint(id) }; } return o; };
  const T = -2; G.t = T; g.step(0, 2); const before = snapshot();
  await g.bakeReady(); if (!g.bake()) return { err: 'no bake landed' };
  const bk = g.bake(); // the bake itself poses these actors at contact-time frames; then the clock goes back to scouting time
  for (const id of ids) if (bk.ids.includes(id)) g.actorFor(id).applyBaked(C.sampleBake(bk, id, spec.tContact + 0.3));
  G.t = T; g.step(0, 2); const after = snapshot();
  const flat = (x) => Object.values(x).flat(2); let worst = 0, where = null;
  for (const id of ids) for (const k of Object.keys(before[id])) { const A = [before[id][k]].flat(2), B = [after[id][k]].flat(2); A.forEach((v, i) => { const d = Math.abs(v - B[i]); if (d > worst) { worst = d; where = [id, k, i]; } }); }
  return { worst, where, n: ids.length };
});
if (r.err) await fail(r.err); if (!(r.worst <= 1e-6)) await fail('pose after a bake differs from the pose without one ' + JSON.stringify(r)); ok('pose at scouting time identical before and after a bake posed the actors (max diff ' + r.worst.toExponential(1) + ': bones, rig root, root bone, pivot, lowestPoint)');
if (p.errs.length) await fail('errors ' + p.errs);
console.log('ok all'); await b.close();
