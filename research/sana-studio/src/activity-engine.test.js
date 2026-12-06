import test from 'node:test';
import assert from 'node:assert/strict';
import { activityControls, activityValues, calculateActivity } from './activity-engine.js';
import { renderActivity } from '../server/activity-renderer.mjs';
import { validateActivity } from '../server/activities.mjs';

test('calculates independently checked circle, fraction, graph, probability and motion values', () => {
  const cases = [
    ['circle', [3], 28.274333882308138],
    ['fraction', [3, 4], 0.75],
    ['linear', [2, -3, 4], 5],
    ['quadratic', [2, -3, 1, -2], 15],
    ['probability', [2, 5], 0.4],
    ['motion', [12, 7], 84],
  ];
  for (const [kind, values, expected] of cases)
    assert.ok(Math.abs(calculateActivity(kind, values).value - expected) < 1e-10);
});

for (const lang of ['kk', 'ru', 'en'])
  for (const kind of Object.keys(activityControls))
    test(`renders a complete isolated ${kind} activity in ${lang}`, () => {
      const result = renderActivity({ kind, values: [] }, lang);
      assert.ok(validateActivity(result).id);
      assert.ok(result.html.includes('addEventListener'));
      assert.ok(!/undefined|NaN/.test(result.html.split('<script>')[0]));
    });

test('normalizes linked counts, rejects zero denominator and invalid numeric bounds', () => {
  assert.deepEqual(activityValues('fraction', [10, 3]), [3, 3]);
  for (const values of [[NaN], [Infinity], [-1], [1.2], [11]])
    assert.throws(() => activityValues('circle', values), /activity/);
  assert.throws(() => activityValues('probability', [1, 0]), /activity/);
  assert.throws(() => calculateActivity('fraction', [1, 0]), /activity/);
});
