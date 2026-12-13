import test from 'node:test'; import assert from 'node:assert/strict';
import { toyTargets } from '../js/toyanim.js';
test('the tackler is flat in the air by contact', () => { assert.ok(toyTargets('tackler', 'tackle', 0.12).pitch >= 1.2); });
test('he sinks before he launches', () => { const a = toyTargets('tackler', 'tackle', -0.02); assert.ok(a.sq < 0.95 && a.lift < 0); });
test('a shove never dives', () => { for (let t = -0.3; t < 0.3; t += 0.01) assert.ok(toyTargets('tackler', 'shove', t).pitch <= 0.6); });
test('a shove does peak near 0.45 with no lift', () => { let m = 0; for (let t = -0.6; t < 0.6; t += 0.005) { const s = toyTargets('tackler', 'shove', t); m = Math.max(m, s.pitch); assert.equal(s.lift <= 0, true); } assert.ok(m > 0.4 && m <= 0.6, String(m)); });
test('the carrier is not overridden before the handoff', () => { for (const k of ['tackle', 'shove']) for (let t = -0.6; t < 0.6; t += 0.01) assert.equal(toyTargets('carrier', k, t).w, 0); assert.equal(toyTargets('carrier', 'tackle', -0.2).sq, 1); });
test('the tackler is not overridden early, and fully by the sink', () => { for (const k of ['tackle', 'shove']) { assert.equal(toyTargets('tackler', k, -0.6).w, 0); assert.equal(toyTargets('tackler', k, 0.1).w, 1); } });
test('no channel jumps', () => { for (const kind of ['tackle', 'shove']) for (const k of ['pitch', 'lift', 'sq', 'alY', 'arY']) for (let t = -0.6; t < 0.2; t += 0.001)
  assert.ok(Math.abs(toyTargets('tackler', kind, t + 0.001)[k] - toyTargets('tackler', kind, t)[k]) < 0.05, kind + k); });
test('every channel is present and finite', () => { for (const [r, k] of [['tackler', 'tackle'], ['tackler', 'shove'], ['carrier', 'tackle']]) { const s = toyTargets(r, k, 0.05); for (const c of ['w', 'pitch', 'lift', 'sq', 'alY', 'alZ', 'arY', 'arZ', 'll', 'lr', 'head']) assert.ok(Number.isFinite(s[c]), c); } });
