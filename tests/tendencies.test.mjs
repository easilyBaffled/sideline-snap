import test from 'node:test'; import assert from 'node:assert/strict';
import { tendencyFor, TENDENCIES } from '../data/tendencies.js';
import { DRIVE } from '../data/drive.js';
test('every snap gets a tendency with a real sample', () => {
  for (const p of DRIVE) { const t = tendencyFor(p); assert.ok(t.n >= 15, `snap ${p.id} n=${t.n}`); assert.match(t.label, /^(1ST|2ND|3RD|4TH) & \d+/); }
});
test('small buckets fall back to down-only', () => {
  const t = tendencyFor({ down: 4, dist: 1, shotgun: true });
  assert.equal(t.n, TENDENCIES['4-all'].n);
});
test('percentages are percentages', () => { const t = tendencyFor(DRIVE[7]); for (const k of ['pass', 'run', 'right', 'short']) assert.ok(t[k] >= 0 && t[k] <= 100); });
