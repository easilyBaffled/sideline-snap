import test from 'node:test'; import assert from 'node:assert/strict';
import { ENERGY_POOL, CARDS, newLoadout, toggle, has, canAfford } from '../js/energy.js';
test('pool and prices', () => {
  assert.equal(ENERGY_POOL, 4);
  assert.deepEqual(Object.fromEntries(CARDS.map((c) => [c.id, c.cost])), { tendency: 1, booth: 2, spot: 1, bullet: 2, now: 1 });
  assert.ok(!CARDS.some((c) => c.id === 'zoom'));
});
test('buy, refuse, refund', () => {
  const L = newLoadout();
  assert.equal(toggle(L, 'booth'), true); assert.equal(L.left, 2);
  assert.equal(toggle(L, 'bullet'), true); assert.equal(L.left, 0);
  assert.equal(canAfford(L, 'now'), false); assert.equal(toggle(L, 'now'), false); assert.equal(L.left, 0);
  assert.equal(toggle(L, 'booth'), false); assert.equal(L.left, 2); assert.equal(has(L, 'booth'), false);
});
test('fresh loadout per snap', () => { const a = newLoadout(); toggle(a, 'now'); assert.equal(newLoadout().left, 4); });
