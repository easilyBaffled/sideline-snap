import test from 'node:test'; import assert from 'node:assert/strict';
import { DRIVE } from '../data/drive.js';
test('booth names the real target', () => {
  for (const p of DRIVE) { assert.equal(typeof p.booth, 'string', `snap ${p.id}`); assert.ok(p.booth.length > 0 && p.booth.length < 90, `snap ${p.id} length`); assert.ok(p.booth.includes(String(p.target)), `snap ${p.id} names ${p.target}`); }
});
test('the touchdown has no fake read: every tell and the booth point at the corner', () => {
  const p = DRIVE.find((q) => q.td);
  assert.ok(p.tells.every((t) => t.truth), p.tells.map((t) => t.text).join(', '));
  assert.ok(p.tells.some((t) => t.who === 10 && /YOUR CORNER/.test(t.text)), 'Eli\'s tell names your corner');
  assert.doesNotMatch(p.booth, /looks (left|right)/i);
});
