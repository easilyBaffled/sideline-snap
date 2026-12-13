import test from 'node:test'; import assert from 'node:assert/strict';
import { DRIVE } from '../data/drive.js';
test('booth names the real target', () => {
  for (const p of DRIVE) { assert.equal(typeof p.booth, 'string', `snap ${p.id}`); assert.ok(p.booth.length > 0 && p.booth.length < 90, `snap ${p.id} length`); assert.ok(p.booth.includes(String(p.target)), `snap ${p.id} names ${p.target}`); }
});
