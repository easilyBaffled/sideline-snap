import test from 'node:test'; import assert from 'node:assert/strict';
import { orientToAim, OneEuro, MotionAim } from '../js/motion.js';
const D = Math.PI / 180, near = (a, b, e = 1e-6) => Math.abs(a - b) < e;

test('a phone held upright in portrait looks level, along its heading', () => {
  const a = orientToAim({ alpha: 0, beta: 90, gamma: 0 });
  assert.ok(near(a.pitch, 0), 'pitch ' + a.pitch); assert.ok(near(a.yaw, 0), 'yaw ' + a.yaw);
});

test('tipping the top away looks up; turning right looks right; wraps at north', () => {
  assert.ok(near(orientToAim({ alpha: 0, beta: 100, gamma: 0 }).pitch, 10 * D, 1e-9));
  assert.ok(near(orientToAim({ alpha: 0, beta: 80, gamma: 0 }).pitch, -10 * D, 1e-9));
  assert.ok(near(orientToAim({ alpha: 350, beta: 90, gamma: 0 }).yaw, 10 * D, 1e-9), 'alpha falls as you turn right');
  assert.ok(near(orientToAim({ alpha: 10, beta: 90, gamma: 0 }).yaw, -10 * D, 1e-9));
});

test('held upright, the two ways the angles can turn the phone agree (no gimbal flip at 90 degrees)', () => {
  // upright, a turn shows up as alpha or as gamma depending on the device; both must turn the aim the same way it really turned
  const viaAlpha = orientToAim({ alpha: 352, beta: 90, gamma: 0 }), viaGamma = orientToAim({ alpha: 0, beta: 90, gamma: -8 });
  assert.ok(near(viaAlpha.yaw, viaGamma.yaw, 1e-9) && near(viaAlpha.pitch, viaGamma.pitch, 1e-9), JSON.stringify({ viaAlpha, viaGamma }));
});

test('the jitter filter calms a shaky hand but follows a real move', () => {
  const f = new OneEuro(); let out = [], t = 0;
  for (let i = 0; i < 120; i++) { t += 1 / 60; out.push(f.filter(0.002 * Math.sin(i * 2.7), t)); }
  assert.ok(Math.max(...out.slice(60).map(Math.abs)) < 0.0012, 'jitter left ' + Math.max(...out.slice(60).map(Math.abs)));
  for (let i = 0; i < 15; i++) { t += 1 / 60; f.filter(0.2, t); }
  assert.ok(f.filter(0.2, t + 1 / 60) > 0.18, 'lags a real 0.2 rad move');
});

test('motion aim maps turning to framing: about 12 degrees for a full push, finer with lower sensitivity, re-centered on demand', () => {
  const m = new MotionAim(); let t = 0;
  const feed = (alpha, beta, n = 40) => { let o; for (let i = 0; i < n; i++) { t += 1 / 60; o = m.update({ alpha, beta, gamma: 0 }, t); } return o; };
  feed(30, 90); m.recenter();
  let o = feed(24, 90); // 6 degrees to the right
  assert.ok(near(o.x, 0.3, 0.02) && near(o.y, 0, 0.01), JSON.stringify(o));
  o = feed(30 - 20, 90); assert.equal(o.x, 0.6, 'clamped at the framing limit');
  o = feed(30, 96); assert.ok(near(o.y, 0.275, 0.02) && near(o.x, 0, 0.01), 'tipping up raises the framing ' + JSON.stringify(o));
  m.recenter(); o = feed(30, 96, 2); assert.ok(Math.abs(o.x) < 0.01 && Math.abs(o.y) < 0.01, 'recenter makes the current hold neutral');
  m.sens = 0.5; m.recenter(); o = feed(24, 96); assert.ok(near(o.x, 0.15, 0.02), 'half sensitivity, half the push ' + o.x);
});

test('a tiny wobble inside the dead zone does not move the framing', () => {
  const m = new MotionAim(); let t = 0, o;
  for (let i = 0; i < 30; i++) { t += 1 / 60; m.update({ alpha: 0, beta: 90, gamma: 0 }, t); }
  m.recenter();
  for (let i = 0; i < 60; i++) { t += 1 / 60; o = m.update({ alpha: 0.2 * Math.sin(i), beta: 90 + 0.2 * Math.cos(i), gamma: 0 }, t); }
  assert.ok(Math.abs(o.x) < 1e-9 && Math.abs(o.y) < 1e-9, JSON.stringify(o));
});

test('no sensor data means no motion: missing angles are ignored', () => {
  const m = new MotionAim();
  assert.deepEqual(m.update({ alpha: null, beta: null, gamma: null }, 1), { x: 0, y: 0 });
  assert.equal(m.live, false);
});
