// Contact bake check: every contact snap bakes twice (identical), stays above the turf, ends near the sim's end spot,
// stays in the camera's reach, bakes fast, and the baked pose matches the ragdoll torso. Run with the dev server up.
import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const fail = async (m) => { console.log('FAIL', m); await b.close(); process.exit(1); };
const ok = (m) => console.log('ok', m);
const p = await b.newPage(); await p.setViewport({ width: 375, height: 812, isMobile: true, hasTouch: true });
const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errs.push(m.text()); });
await p.goto('http://localhost:8765/index.html?test=1'); await p.waitForFunction('window.__ready', { timeout: 90000 });
const count = 12;

const tuning = [], perf = [];
for (let i = 0; i < count; i++) {
  const r = await p.evaluate(async (i) => {
    const C = await import('/js/contact.js'), CS = await import('/js/contactspec.js'), CANNON = await import('/vendor/cannon-es.js');
    __game.beginPlay(i);
    const sim = __game.G.sim, spec = CS.contactSpec(sim);
    if (!spec) return { snap: i + 1, none: true };
    let hand = null; const af = (s) => __game.actorFor(s.id);
    const run = () => { const t = performance.now(); const bake = C.bakeContact(sim, spec, af, CANNON, { onHandoff: (x) => { hand = { overlap: x.overlap, moved: x.moved, torso: x.ids.map((id, j) => [id, +x.path[j].speed.toFixed(2), +Math.hypot(x.segs[j].torso.v[0], x.segs[j].torso.v[2]).toFixed(2)]), speeds: x.ids.map((id, j) => [id, +x.path[j].speed.toFixed(1), +Math.max(...Object.values(x.segs[j]).map((s) => Math.hypot(...s.v))).toFixed(1)]) }; } }); return { bake, ms: performance.now() - t }; };
    const A = run(), B = run(), C2 = run(), D = run();
    const same = JSON.stringify(A.bake) === JSON.stringify(B.bake) && JSON.stringify(B.bake) === JSON.stringify(C2.bake) && JSON.stringify(C2.bake) === JSON.stringify(D.bake);
    const bake = B.bake, ids = bake.ids, out = { snap: i + 1, kind: spec.kind, ids, ms: [A.ms, B.ms, C2.ms, D.ms], same, hand, n: bake.frames[ids[0]].length, t0: bake.t0, t1: bake.t1, downAt: bake.downAt };
    // lowest pivot, torso match, reach
    let bottom = Infinity, bottomAt = null, peakY = 0, low = Infinity, lowAt = null, torsoErr = 0, reach = 0, preReach = 0, torsoChecked = 0;
    const V = (a) => a.group.position.constructor, handoffI = Math.round((spec.tHandoff - bake.t0) * bake.hz);
    for (const id of ids) {
      const a = __game.actorFor(id), v = new (V(a))();
      bake.frames[id].forEach((f, k) => {
        a.applyBaked(f); a.group.updateMatrixWorld(true);
        { const lb = C.lowestBottom(a); if (lb < bottom) { bottom = lb; bottomAt = [id, bake.t0 + k / bake.hz]; } }
        for (const nme of ['torso', 'head', 'arm-left', 'arm-right', 'leg-left', 'leg-right']) { a.bones[nme].getWorldPosition(v); if (v.y < low) { low = v.y; lowAt = [id, nme, bake.t0 + k / bake.hz]; } }
        a.bones.torso.getWorldPosition(v); peakY = Math.max(peakY, v.y);
        const d = Math.abs(v.x - sim.endX), t = bake.t0 + k / bake.hz;
        if (t >= spec.tContact) reach = Math.max(reach, d); else preReach = Math.max(preReach, d);
        if (bake.torso[id][k]) { const q = bake.torso[id][k]; torsoErr = Math.max(torsoErr, Math.hypot(v.x - q[0], v.y - q[1], v.z - q[2])); torsoChecked++; }
      });
    }
    out.bottom = bottom; out.bottomAt = bottomAt; out.peakY = peakY; out.low = low; out.lowAt = lowAt; out.torsoErr = torsoErr; out.torsoChecked = torsoChecked; out.reach = reach; out.preReach = preReach;
    // handoff continuity: each part's world displacement into the first ragdoll frame vs its neighbouring steps (a pop is a jump in distance)
    { const iH = bake.iHandoff, P = (a, k) => { a.applyBaked(bake.frames[a.spec.id][k]); a.group.updateMatrixWorld(true); const v = new (V(a))(); return PART().map((n) => a.bones[n].getWorldPosition(v.clone()).toArray()); };
      function PART() { return ['torso', 'head', 'arm-left', 'arm-right', 'leg-left', 'leg-right']; }
      const d = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); let worstRatio = 0, worstAbs = 0, bad = null, inMax = 0;
      for (const id of ids) { const a = __game.actorFor(id), f = [P(a, iH - 2), P(a, iH - 1), P(a, iH), P(a, iH + 1)];
        PART().forEach((n, q) => { const d0 = d(f[0][q], f[1][q]), d1 = d(f[1][q], f[2][q]), d2 = d(f[2][q], f[3][q]), lim = 2 * Math.max(d0, d2) + 0.01; inMax = Math.max(inMax, d1); if (d1 > lim && !bad) bad = [id, n, d0, d1, d2];
          worstRatio = Math.max(worstRatio, d1 / (Math.max(d0, d2) + 0.01)); }); }
      out.hand2 = { iH, worstRatio, inMax, bad }; }
    // legs above the head after contact (headstands, legs-up curls), seconds per player
    { out.inv = {}; const iC = Math.round((spec.tContact - bake.t0) * bake.hz);
      for (const id of ids) { let inv = 0; const a = __game.actorFor(id), V = a.group.position.constructor;
        for (let k = iC; k < bake.frames[id].length; k += 2) { a.applyBaked(bake.frames[id][k]); a.group.updateMatrixWorld(true); const y = (n) => a.bones[n].localToWorld(a.boneBoxes()[n].getCenter(new V())).y; if ((y('leg-left') + y('leg-right')) / 2 > y('head') + 0.15) inv += 2 / bake.hz; }
        out.inv[id] = +inv.toFixed(2); } }
    // pursuit clearance: after contact nobody outside the bake comes within 1.5 yd (ground distance) of a baked torso. Someone already
    // closer than that at the moment of contact (a lineman standing in the pile at the line, snap 5) is the pre-contact choreography
    // overlap that is deferred: he only has to get no closer.
    { const { evalActor } = await import('/js/sim.js'), CSm = await import('/js/contactspec.js'); const iC = Math.round((spec.tContact - bake.t0) * bake.hz); let worst = Infinity, at = null, deferred = [], extent = 0;
      const gd = (o, k) => { const e = evalActor(o, bake.t0 + k / bake.hz); let m = Infinity, w = null; for (const id of ids) { const T = bake.torso[id][k]; if (!T) continue; const dd = Math.hypot(e.x - T[0], e.z - T[2]); if (dd < m) { m = dd; w = id; } } return [m, w]; };
      for (const o of sim.actors) { if (ids.includes(o.id)) continue; const d0 = gd(o, iC)[0], lim = Math.min(1.5, d0 - 0.1); if (d0 < 1.5) deferred.push([o.id, +d0.toFixed(2)]);
        for (let k = iC; k < bake.frames[ids[0]].length; k += 2) { const [m, w] = gd(o, k); if (m - lim < worst) { worst = m - lim; at = [o.id, w, +(bake.t0 + k / bake.hz).toFixed(2), +m.toFixed(2), +lim.toFixed(2)]; } } }
      for (const id of ids) for (let k = iC; k < bake.torso[id].length; k++) { const T = bake.torso[id][k]; if (T) extent = Math.max(extent, Math.hypot(T[0] - sim.endX, T[2] - sim.endZ)); }
      out.clear = { worst, at, deferred, extent, stop: CSm.pileStop(sim.p) }; }
    // end spot
    const cf = bake.frames[spec.carrier], ca = __game.actorFor(spec.carrier); ca.applyBaked(cf[cf.length - 1]); ca.group.updateMatrixWorld(true);
    const e = ca.bones.torso.getWorldPosition(new (V(ca))()); out.endD = Math.hypot(e.x - sim.endX, e.z - sim.endZ); out.end = [e.x, e.y, e.z]; out.simEnd = [sim.endX, sim.endZ];
    // fidelity of the keyed part: carrier baked frame vs a live apply at the same clock
    { const { evalActor } = await import('/js/sim.js'); const tt = spec.tStart + 0.2; const live = (ca.apply(evalActor(sim.by[spec.carrier], tt), null, null), ca.group.updateMatrixWorld(true), ca.bones.torso.getWorldPosition(new (V(ca))()));
      const f = C.sampleBake(bake, spec.carrier, tt); ca.applyBaked(f); ca.group.updateMatrixWorld(true); const bk = ca.bones.torso.getWorldPosition(new (V(ca))()); out.keyedErr = Math.hypot(live.x - bk.x, live.z - bk.z) + Math.max(0, Math.abs(live.y - bk.y) - 0.05); }
    // API
    out.api = { before: C.sampleBake(bake, ids[0], bake.t0 - 0.01) === null, after: C.sampleBake(bake, ids[0], bake.t1 + 0.01) === null, unknown: C.sampleBake(bake, 'XX00', bake.t0) === null,
      mid: !!C.sampleBake(bake, ids[0], bake.t0 + 0.0123), state: C.bakeState(bake, spec.carrier, bake.t1), stateEarly: C.bakeState(bake, spec.carrier, bake.t0), ball: C.bakeBall(bake, bake.t0 + 0.5), ballOut: C.bakeBall(bake, bake.t1 + 1) === null, hz: bake.hz };
    return out;
  }, i);
  if (r.none) { console.log(`-- snap ${r.snap}: no contact`); continue; }
  console.log(`snap ${r.snap} (${r.kind}) ids ${r.ids} frames ${r.n} bake ${r.ms[0].toFixed(0)} ms cold / ${r.ms.slice(1).map((x) => x.toFixed(0)).join(', ')} ms warm; endD ${r.endD.toFixed(2)} reach ${r.reach.toFixed(2)} (pre-contact ${r.preReach.toFixed(2)}) peakY ${r.peakY.toFixed(1)} low ${r.low.toFixed(3)} torsoErr ${r.torsoErr.toExponential(1)} keyedErr ${r.keyedErr.toExponential(1)} downAt ${JSON.stringify(r.downAt)}`);
  console.log(`   handoff (id, path yd/s, max piece yd/s): ${JSON.stringify(r.hand.speeds)}; overlap left ${r.hand.overlap.toFixed(2)} yd${r.hand.moved ? ' (players separated)' : ''}`);
  if (!r.same) await fail(`snap ${r.snap}: three bakes differ`); ok(`snap ${r.snap} deterministic (4 bakes identical)`);
  if (!(r.low > -0.12)) await fail(`snap ${r.snap}: lowest pivot ${r.low} at ${JSON.stringify(r.lowAt)}`); ok(`snap ${r.snap} above the turf`);
  const med = [...r.ms.slice(1)].sort((a, b) => a - b)[1];
  if (!(med < 150)) await fail(`snap ${r.snap}: median warm bake ${med.toFixed(0)} ms (${r.ms.slice(1).map((x) => x.toFixed(0))}; must be under 150)`); ok(`snap ${r.snap} median warm bake ${med.toFixed(0)} ms under 150`);
  if (!(r.ms[0] < 300)) await fail(`snap ${r.snap}: cold bake ${r.ms[0].toFixed(0)} ms (hard limit 300)`);
  if (!(r.ms[0] < 150)) { console.log(`PERF snap ${r.snap}: the first (cold JIT) bake took ${r.ms[0].toFixed(0)} ms, over the 150 ms budget (warm ${r.ms[1].toFixed(0)}, ${r.ms[2].toFixed(0)})`); perf.push(`snap ${r.snap} cold ${r.ms[0].toFixed(0)}`); }
  if (!(r.bottom >= -0.05)) await fail(`snap ${r.snap}: a part box reaches ${r.bottom.toFixed(3)} under the turf at ${JSON.stringify(r.bottomAt)}`); ok(`snap ${r.snap} part boxes stay above the turf (lowest ${r.bottom.toFixed(3)})`);
  console.log(`   inv ${JSON.stringify(r.inv)} pile extent ${r.clear.extent.toFixed(2)} (stop radius ${r.clear.stop.toFixed(2)}) nearest outsider ${JSON.stringify(r.clear.at)} deferred ${JSON.stringify(r.clear.deferred)} `);
  for (const [id, v] of Object.entries(r.inv)) if (!(v <= 0.3)) await fail(`snap ${r.snap}: ${id} has his legs above his head for ${v} s after contact (limit 0.3)`);
  ok(`snap ${r.snap} no legs-up after contact (${JSON.stringify(r.inv)})`);
  if (!(r.clear.worst >= 0)) await fail(`snap ${r.snap}: ${r.clear.at[0]} (not in the bake) comes within ${r.clear.at[3]} yd of ${r.clear.at[1]}'s torso at t ${r.clear.at[2]} (limit ${r.clear.at[4]})`);
  ok(`snap ${r.snap} everyone outside the bake stays clear of the pile after contact (deferred overlaps: ${JSON.stringify(r.clear.deferred)})`);
  if (!(r.clear.extent + 1.5 <= r.clear.stop + 1e-9)) await fail(`snap ${r.snap}: the pile reaches ${r.clear.extent.toFixed(2)} yd from the end spot but the pursuers stop at ${r.clear.stop.toFixed(2)} (update PILE_REACH in js/contactspec.js to ${Math.ceil(r.clear.extent * 10) / 10})`);
  ok(`snap ${r.snap} pursuer stop radius covers the pile (reach ${r.clear.extent.toFixed(2)} + 1.5 <= ${r.clear.stop.toFixed(2)})`);
  for (const [id, path, handed] of r.hand.torso) if (!(handed <= 1.5 * path + 1 && handed >= path / 1.5 - 1)) await fail(`snap ${r.snap}: ${id} runs the keyed approach at ${path} yd/s but physics takes him at ${handed} yd/s (limit 1.5x)`);
  ok(`snap ${r.snap} handoff speed matches the approach (path vs handed, yd/s: ${JSON.stringify(r.hand.torso.map(([id, p, h]) => [id, p, h]))})`);
  if (r.hand2.bad) await fail(`snap ${r.snap}: pop at the handoff ${JSON.stringify(r.hand2.bad)}`); ok(`snap ${r.snap} no pop at the handoff (largest step in ${r.hand2.inMax.toFixed(3)} yd, worst ratio to neighbours ${r.hand2.worstRatio.toFixed(2)})`);
  if (!(r.torsoChecked > 0 && r.torsoErr < 1e-3)) await fail(`snap ${r.snap}: torso mismatch ${r.torsoErr} over ${r.torsoChecked}`); ok(`snap ${r.snap} baked torso matches the ragdoll (${r.torsoChecked} frames)`);
  if (!(r.keyedErr < 1e-3)) await fail(`snap ${r.snap}: keyed frame differs from live pose by ${r.keyedErr}`); ok(`snap ${r.snap} keyed frames match the live pose`);
  const a = r.api;
  if (!(a.before && a.after && a.unknown && a.mid && a.hz === 120 && a.state && Number.isFinite(a.state.x) && Number.isFinite(a.state.z) && typeof a.state.down === 'boolean' && a.stateEarly && a.stateEarly.down === false && a.ball && Number.isFinite(a.ball.y) && a.ballOut)) await fail(`snap ${r.snap}: api ${JSON.stringify(a)}`); ok(`snap ${r.snap} sample/state/ball API`);
  if (r.snap === 11 && !Number.isFinite(r.downAt[r.ids[0]])) await fail(`snap 11: the carrier never stays down inside the window (hard on snap 11: knocked down past the sideline)`);
  if (!Number.isFinite(r.downAt[r.ids[0]])) { console.log(`TUNING snap ${r.snap}: carrier never stays down inside the window`); tuning.push(`snap ${r.snap} carrier never down`); }
  if (r.peakY > 4) { console.log(`TUNING snap ${r.snap}: a torso is launched to y ${r.peakY.toFixed(1)}`); tuning.push(`snap ${r.snap} launch y ${r.peakY.toFixed(1)}`); }
  if ([1, 4, 6].includes(r.snap) && !(r.endD <= 3.5)) await fail(`snap ${r.snap}: carrier ends ${r.endD.toFixed(2)} yd from the sim end spot (hard limit 3.5 on snaps 1, 4 and 6)`);
  if (r.snap === 6 && !(r.reach <= 4)) await fail(`snap 6: pile reaches ${r.reach.toFixed(2)} yd from the sim end spot (hard limit 4)`);
  if (!(r.endD <= 3.5)) { console.log(`TUNING snap ${r.snap}: carrier ends ${r.endD.toFixed(2)} yd from the sim end spot (limit 3.5)`); tuning.push(`snap ${r.snap} end spot ${r.endD.toFixed(2)}`); }
  if (!(r.reach <= 4)) { console.log(`TUNING snap ${r.snap}: pile reaches ${r.reach.toFixed(2)} yd from the sim end spot (limit 4)`); tuning.push(`snap ${r.snap} camera reach ${r.reach.toFixed(2)}`); }
}
if (errs.length) await fail('page errors ' + errs);
console.log(tuning.length ? 'known tuning items for Task 8: ' + tuning.join('; ') : 'no tuning items');
console.log(perf.length ? 'PERF (cold bake over budget): ' + perf.join('; ') : 'cold bake under budget');
console.log('ok all'); await b.close();
