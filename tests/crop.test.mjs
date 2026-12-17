import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coverCrop } from '../js/crop.js';

test('centred subject gives a centred 4:5 slice', () => {
  assert.deepEqual(coverCrop(0, 960, 640), { sx: 224, sy: 0, sw: 512, sh: 640 });
});
test('subject at the left edge clamps to the left', () => {
  assert.equal(coverCrop(-1, 960, 640).sx, 0);
  assert.equal(coverCrop(1, 960, 640).sx, 448);
});
test('subject stays inside the slice', () => {
  for (const cx of [-0.9, -0.5, 0, 0.5, 0.9]) {
    const r = coverCrop(cx, 960, 640), px = ((cx + 1) / 2) * 960;
    assert.ok(px >= r.sx && px <= r.sx + r.sw, `cx ${cx}: ${px} outside ${r.sx}..${r.sx + r.sw}`);
  }
});
