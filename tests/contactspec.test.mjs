import test from 'node:test'; import assert from 'node:assert/strict';
import { contactSpec, TUNE_DEFAULT, TUNING } from '../js/contactspec.js';
import { buildPlay } from '../js/sim.js';
import { DRIVE } from '../data/drive.js';

const spec = (i) => contactSpec(buildPlay(DRIVE[i]));

test('the seven contact snaps have a spec, the rest do not', () => {
  assert.deepEqual(DRIVE.map((p, i) => !!spec(i)), [true, false, false, true, true, true, false, true, true, false, true, false]);
});

test('snap 5 has two tacklers, the second a beat later', () => {
  const s = spec(4);
  assert.equal(s.tacklers.length, 2);
  assert.ok(Math.abs(s.tacklers[1].tLaunch - s.tacklers[0].tLaunch - 0.08) < 1e-9);
});

test('snap 11 is a shove, the rest are tackles', () => {
  assert.equal(spec(10).kind, 'shove');
  assert.equal(spec(0).kind, 'tackle');
});

test('handoff and window times follow contact', () => {
  const s = spec(0);
  assert.equal(s.tContact, DRIVE[0].end.t);
  assert.ok(Math.abs(s.tHandoff - (s.tContact - 0.12)) < 1e-9);
  assert.ok(Math.abs(s.tStart - (s.tContact - 0.6)) < 1e-9);
});

test('the carrier is the sim ball carrier and the sack spec carries the QB', () => {
  assert.equal(spec(8).carrier, 'NYG10');
  assert.equal(spec(0).carrier, 'NYG81');
});

test('the first tackler launches 0.18 s before contact, and the tackler ids are NE actors', () => {
  const s = spec(0);
  assert.ok(Math.abs(s.tacklers[0].tLaunch - (s.tContact - 0.18)) < 1e-9);
  assert.equal(s.tacklers[0].id, 'NE37');
});

test('TUNE_DEFAULT holds the spike values and TUNING starts empty', () => {
  assert.equal(TUNE_DEFAULT.gravity, -15);
  assert.equal(TUNE_DEFAULT.massTorso, 30);
  assert.equal(TUNE_DEFAULT.hzHead, 3);
  assert.equal(TUNE_DEFAULT.fadeTo, 0.3);
  assert.deepEqual(TUNING, {});
  assert.equal(spec(0).tune.gravity, -15);
});
