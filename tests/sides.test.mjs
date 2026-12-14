import test from 'node:test'; import assert from 'node:assert/strict';
import { DRIVE } from '../data/drive.js';
import { buildPlay, evalActor } from '../js/sim.js';
import { tendencyFor } from '../data/tendencies.js';

// +z is the near sideline, where the photographer works.
test('every play ends on your half of the field', () => {
  for (const p of DRIVE) {
    const sim = buildPlay(p);
    assert.ok(sim.endZ >= 0, `snap ${p.id} ends at z ${sim.endZ}`);
    if (p.catch) assert.ok(sim.ballAt(p.catch.t).z >= 0, `snap ${p.id} ball arrives at z ${sim.ballAt(p.catch.t).z}`);
    const bc = evalActor(sim.target, sim.tOver);
    assert.ok(bc.z >= -0.5, `snap ${p.id} ball carrier finishes at z ${bc.z}`);
  }
});

test('a mirrored play is the exact mirror of the real one, line judge aside', () => {
  for (const p of DRIVE.filter((q) => q.mirror)) {
    const real = buildPlay({ ...p, mirror: false }), m = buildPlay(p);
    for (const a of real.actors) {
      const b = m.by[a.id];
      for (const t of [-1, 0.5, 1.5, 2.5, real.tOver]) {
        const s = evalActor(a, t), r = evalActor(b, t);
        assert.ok(Math.abs(s.x - r.x) < 1e-9, `snap ${p.id} ${a.id} x at ${t}`);
        const z = a.name === 'LINE JUDGE' ? s.z : -s.z;
        assert.ok(Math.abs(z - r.z) < 1e-9, `snap ${p.id} ${a.id} z at ${t}`);
        if (a.name !== 'LINE JUDGE') assert.ok(Math.abs(Math.cos(r.f) - Math.cos(Math.PI - s.f)) < 1e-9 && Math.abs(Math.sin(r.f) - Math.sin(Math.PI - s.f)) < 1e-9, `snap ${p.id} ${a.id} facing at ${t}`);
        assert.equal(r.anim, s.anim, `snap ${p.id} ${a.id} anim at ${t}`);
      }
    }
    for (const t of [-0.5, 0.1, 1, 2, 3, real.tOver]) {
      const s = real.ballAt(t), r = m.ballAt(t);
      assert.ok(Math.abs(s.x - r.x) < 1e-9 && Math.abs(s.y - r.y) < 1e-9 && Math.abs(-s.z - r.z) < 1e-9, `snap ${p.id} ball at ${t}`);
      assert.equal(r.holder, s.holder, `snap ${p.id} ball holder at ${t}`);
    }
    assert.equal(m.target.id, real.target.id);
    assert.ok(m.featured(1.5).every((f) => m.by[f.a.id] === f.a), `snap ${p.id} featured players are the mirrored ones`);
    assert.equal(m.p.catch && m.p.catch.z, p.catch && -p.catch.z);
  }
});

test('the play text says your side, never the far side', () => {
  for (const p of DRIVE) {
    const words = [p.booth, p.desc, ...p.tells.filter((t) => t.truth).map((t) => t.text)].join(' ');
    assert.doesNotMatch(words, /far side|far sideline|far corner|short left|deep left|LEFT SLOT|FAR SIDE/i, `snap ${p.id}: ${words}`);
  }
});

test('the tendency card does not call a side, since every play comes to you', () => {
  for (const p of DRIVE) assert.doesNotMatch(tendencyFor(p).label, /RIGHT|LEFT|MIDDLE/, `snap ${p.id}`);
});
