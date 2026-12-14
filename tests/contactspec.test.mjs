import test from 'node:test'; import assert from 'node:assert/strict';
import { contactSpec, TUNE_DEFAULT, TUNING, PILE_REACH, pileStop } from '../js/contactspec.js';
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

test('TUNE_DEFAULT holds the spike values; TUNING only touches contact snaps and merges over the defaults', () => {
  assert.equal(TUNE_DEFAULT.gravity, -15);
  assert.equal(TUNE_DEFAULT.massTorso, 30);
  assert.equal(TUNE_DEFAULT.hzHead, 3);
  assert.equal(TUNE_DEFAULT.fadeTo, 0.3);
  assert.equal(TUNE_DEFAULT.carrierCarry, 1); // the per-snap knobs are neutral by default
  assert.equal(TUNE_DEFAULT.tacklerCarry, 1);
  assert.equal(TUNE_DEFAULT.pitchCap, Infinity);
  assert.equal(TUNE_DEFAULT.headTurfFriction, 1.6);
  assert.equal(TUNE_DEFAULT.turfFriction, 1.1);
  for (const k of Object.keys(TUNING)) assert.ok(spec(+k), `TUNING ${k} is a contact snap`);
  for (const [k, o] of Object.entries(TUNING)) {
    const t = spec(+k).tune;
    for (const [n, v] of Object.entries(o)) { assert.ok(n in TUNE_DEFAULT, `TUNING ${k}.${n} is a TUNE key`); assert.equal(t[n], v); }
    assert.equal(t.gravity, -15); // everything else stays the default
  }
  assert.equal(spec(0).tune.carrierCarry, 1);
});

test('pileStop: 4.5 yd unless the measured pile reach plus 1.5 is more', () => {
  assert.equal(pileStop(DRIVE[4]), 4.5);
  for (const [k, reach] of Object.entries(PILE_REACH)) assert.equal(pileStop(DRIVE[+k]), Math.max(4.5, reach + 1.5));
  assert.ok(pileStop(DRIVE[3]) > 4.5);
});
