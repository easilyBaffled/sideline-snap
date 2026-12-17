import test from 'node:test'; import assert from 'node:assert/strict';
import { dragVelocity, coast, sway, Settle } from '../js/handheld.js';

test('flick velocity comes from the last 80 ms of the drag only', () => {
  const s = [{ t: 0, x: 0, y: 0 }, { t: 0.5, x: 0.5, y: 0 }, { t: 0.95, x: 0.5, y: 0 }, { t: 1.0, x: 0.6, y: -0.05 }];
  const v = dragVelocity(s, 1.0);
  assert.ok(Math.abs(v.x - 0.1 / 0.08) < 1e-9 && Math.abs(v.y + 0.05 / 0.08) < 1e-9, JSON.stringify(v));
  assert.deepEqual(dragVelocity([{ t: 0, x: 0, y: 0 }, { t: 0.2, x: 0.4, y: 0 }], 1.0), { x: 0, y: 0 }, 'a finger held still before release does not flick');
  assert.deepEqual(dragVelocity([], 1), { x: 0, y: 0 });
});

test('a flick coasts, then dies out within half a second', () => {
  let off = { x: 0, y: 0 }, v = { x: 2, y: 0 }, moved = 0;
  for (let i = 0; i < 60; i++) { const r = coast(off, v, 1 / 120, { x: 0.6, y: 0.55 }); moved += r.off.x - off.x; off = r.off; v = r.v; }
  assert.ok(moved > 0.12 && moved < 0.2, 'coast distance about the last 80 ms of drag again: ' + moved);
  assert.ok(Math.abs(v.x) < 0.02 * 2, 'velocity left ' + v.x);
});

test('a wild flick is capped: it never coasts more than a quarter of the frame', () => {
  let off = { x: 0, y: 0 }, v = dragVelocity([{ t: 0, x: 0, y: 0 }, { t: 0.08, x: 2, y: 0 }], 0.08);
  for (let i = 0; i < 120; i++) { const r = coast(off, v, 1 / 120, { x: 9, y: 9 }); off = r.off; v = r.v; }
  assert.ok(off.x <= 0.25, 'coasted ' + off.x);
});

test('coasting stops dead at the framing limit', () => {
  const r = coast({ x: 0.59, y: -0.54 }, { x: 3, y: -3 }, 0.05, { x: 0.6, y: 0.55 });
  assert.equal(r.off.x, 0.6); assert.equal(r.off.y, -0.55);
  assert.equal(r.v.x, 0); assert.equal(r.v.y, 0);
});

test('lens sway is small, smooth and grows with the lens', () => {
  const vf = 0.5; let maxShort = 0, maxLong = 0, maxStep = 0, prev = sway(0, 1.5, vf);
  for (let t = 0; t < 20; t += 1 / 60) {
    const a = sway(t, 1.5, vf), b = sway(t, 6, vf);
    maxShort = Math.max(maxShort, Math.abs(a.yaw), Math.abs(a.pitch)); maxLong = Math.max(maxLong, Math.abs(b.yaw), Math.abs(b.pitch));
    maxStep = Math.max(maxStep, Math.abs(a.yaw - prev.yaw)); prev = a;
  }
  assert.ok(maxShort > 0.001 * vf && maxShort <= 0.006 * vf, 'short lens sway ' + maxShort / vf);
  assert.ok(maxLong > maxShort && maxLong <= 0.012 * vf, 'long lens sway ' + maxLong / vf);
  assert.ok(maxStep < 0.0008 * vf, 'sway jumps ' + maxStep / vf);
  assert.deepEqual(sway(3.3, 1.2, vf), { yaw: 0, pitch: 0 }, 'no sway with the lens down');
  assert.deepEqual(sway(3.3, 6, vf, true), { yaw: 0, pitch: 0 }, 'no sway under reduced motion');
});

test('a new lock kicks the framing toward it, overshoots a little and settles fast', () => {
  const s = new Settle(); s.kick(1, 0, 0.02);
  let peak = 0, end, over = 0;
  for (let i = 0; i < 120; i++) { const o = s.step(1 / 120); peak = Math.max(peak, o.x); over = Math.min(over, o.x); end = o; }
  assert.ok(peak > 0.008 && peak <= 0.02, 'kick ' + peak);
  assert.ok(over < 0, 'overshoots back past rest');
  assert.ok(Math.abs(end.x) < 0.001 && Math.abs(end.y) < 0.001, 'settled after 1 s ' + end.x);
});
