import test from 'node:test'; import assert from 'node:assert/strict';
import { key, Spring } from '../js/curves.js';
test('key passes through every key and holds past the ends', () => { const K = [[0, 0], [1, 2], [2, -1]]; assert.equal(key(K, 0), 0); assert.equal(key(K, 1), 2); assert.equal(key(K, 2), -1); assert.equal(key(K, -5), 0); assert.equal(key(K, 9), -1); });
test('key has no velocity jump at an interior key', () => { const K = [[0, 0], [1, 2], [2, -1]], e = 1e-4;
  const vl = (key(K, 1) - key(K, 1 - e)) / e, vr = (key(K, 1 + e) - key(K, 1)) / e; assert.ok(Math.abs(vl - vr) < 0.01); });
test('spring overshoots then settles on its target', () => { const s = new Spring(5, 0.45, 0); let peak = 0;
  for (let i = 0; i < 480; i++) peak = Math.max(peak, s.step(1, 1 / 240)); assert.ok(peak > 1.05); assert.ok(Math.abs(s.x - 1) < 0.01); });
