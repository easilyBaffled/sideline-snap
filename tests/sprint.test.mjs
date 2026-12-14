import test from 'node:test'; import assert from 'node:assert/strict';
import { DRIVE } from '../data/drive.js';
import { buildPlay, evalActor } from '../js/sim.js';
// An actor playing 'sprint' must be going somewhere: no snap has anyone running in place (the tackler used to sprint on the spot after the snap).
test('nobody sprints in place on any snap', () => {
  const bad = [];
  DRIVE.forEach((p, i) => {
    const sim = buildPlay(p);
    for (const a of sim.actors) for (let t = 0; t <= sim.tOver; t += 0.02) {
      const s = evalActor(a, t); let path = 0, all = s.anim === 'sprint', q = s; // distance travelled over the next 0.1 s (a turn is not standing still)
      for (let u = 1; u <= 5; u++) { const e = evalActor(a, t + 0.02 * u); path += Math.hypot(e.x - q.x, e.z - q.z); all = all && e.anim === 'sprint'; q = e; }
      if (all && path < 0.05) { bad.push(`snap ${i + 1} ${a.id} t ${t.toFixed(2)}`); break; }
    }
  });
  assert.deepEqual(bad, []);
});
