'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { InputError } = require('../src/base');
const { statistics } = require('../src/stats');
const { example } = require('../src/examples');
const stat = (k, fields = {}) => statistics({ ...example('statistics', k).input, ...fields });

test('impossible sample moments and feasible limiting observations', () => {
  assert.equal(stat('range').reason, 'sd');
  assert.equal(stat('range', { mean: '11.99' }).reason, 'mean');
  const two = { n: '2', mean: '2', minimum: '1', maximum: '3', precision: 'exact' };
  assert.equal(stat('range', { ...two, sd: '1', convention: 'population' }).outside, false);
  assert.equal(stat('range', { ...two, sd: '1' }).outside, true);
  assert.equal(stat('range', { ...two, sd: String(Math.SQRT2) }).outside, false);
  assert.equal(stat('range', { ...two, minimum: '2', maximum: '2', sd: '0' }).outside, false);
  assert.throws(() => stat('range', { n: '1' }), InputError);
  assert.throws(() => stat('range', { sd: '-1' }), InputError);
});
test('exact finite sample upper bound is tighter than a support-only variance bound', () => {
  const v = stat('range', {
    n: '3',
    minimum: '0',
    maximum: '10',
    mean: '5',
    sd: '6',
    precision: 'exact',
  });
  assert.deepEqual(v.sdBounds, [5, 5]);
  assert.ok(v.outside);
});
test('enumerated valid samples satisfy exact and rounded bounds under both SD conventions', () => {
  let checked = 0;
  function walk(x, n) {
    if (x.length < n) {
      for (let i = x.at(-1) ?? -2; i <= 3; i++) walk([...x, i], n);
      return;
    }
    const mean = x.reduce((a, b) => a + b, 0) / n;
    for (const convention of ['sample', 'population']) {
      const sd = Math.sqrt(
        x.reduce((acc, v) => acc + (v - mean) ** 2, 0) / (convention === 'sample' ? n - 1 : n)
      );
      for (const precision of ['exact', 'rounded']) {
        const f = (a) => (precision === 'exact' ? String(a) : a.toFixed(2));
        const v = stat('range', {
          n: String(n),
          mean: f(mean),
          minimum: f(x[0]),
          maximum: f(x.at(-1)),
          sd: f(sd),
          convention,
          precision,
        });
        assert.equal(v.outside, false, JSON.stringify({ x, convention, precision, v }));
        checked++;
      }
    }
  }
  for (let n = 2; n <= 7; n++) walk([], n);
  assert.equal(checked, 6836);
});
test('integer percentage checks retain decimal precision and both tie directions', () => {
  assert.ok(stat('count').outside);
  const v = stat('count', { n: '3', stat: '33.3' });
  assert.equal(v.least, '1');
  assert.equal(v.most, '1');
  assert.ok(stat('count', { n: '3', stat: '33.3', precision: 'exact' }).outside);
  assert.equal(stat('count', { n: '8', stat: '12' }).outside, false);
  assert.equal(stat('count', { n: '8', stat: '13' }).outside, false);
  assert.ok(stat('count', { n: '8', stat: '12.0' }).outside);
  assert.equal(stat('count', { n: '8', stat: '1.25e1', precision: 'exact' }).outside, false);
  assert.equal(stat('count', { n: '3', stat: '0' }).least, '0');
  assert.equal(stat('count', { n: '5', stat: '100.0' }).most, '5');
  assert.throws(() => stat('count', { stat: '100.2' }), InputError);
});
test('counted event mean and percentage use different scales', () => {
  const s = { n: '3', countType: 'mean' };
  assert.equal(stat('count', { ...s, stat: '1.33' }).nearestTotal, '4');
  assert.ok(stat('count', { ...s, stat: '1.34' }).outside);
  assert.equal(stat('count', { ...s, stat: '1.333333333333333333333333333333333333' }).outside, false);
});
test('product covariance bound and rounding sensitivity', () => {
  assert.ok(stat('product').outside);
  const v = { n: '2', mx: '1', my: '2', mz: '2.75', sx: '1', sy: '1', precision: 'exact' };
  assert.equal(stat('product', v).outside, true);
  assert.equal(stat('product', { ...v, convention: 'population' }).outside, false);
  assert.equal(stat('product', { ...v, precision: 'rounded' }).outside, false);
  assert.equal(stat('product', { ...v, mz: '2', sx: '0' }).requiredAbsoluteR, null);
  assert.equal(stat('product', { ...v, mx: '-1', mz: '-2.50' }).outside, false);
});
test('same unweighted residuals must have a common MSE', () => {
  assert.equal(stat('regression').outside, true);
  const good = { precision: 'exact', convention: 'population', r2: '0.75' };
  assert.equal(stat('regression', good).outside, false);
  for (const x of [{ mae: '0.6' }, { mae: '0.01' }, { rmse: '0.4' }, { r2: '1.01' }, { r2: '-1' }])
    assert.ok(stat('regression', { ...good, ...x }).outside);
  assert.throws(() => stat('regression', { targetSD: '0' }), InputError);
});
test('histogram counts use exact decimal edges and include the rightmost endpoint', () => {
  const base = {
    data: 'x\n-0.2\n0\n0.1\n0.2\n0.30\n0.2999999999999999999999999\n0.4\n0.50\n.6',
    bins: '5',
    binHigh: '.5',
    binCounts: '1, 1 2  1 2',
  };
  const o = stat('histogram', base);
  assert.equal(o.below, 1);
  assert.equal(o.above, 1);
  assert.equal(o.inRange, 7);
  assert.deepEqual(
    o.bins.map((x) => x.observed),
    [1, 1, 2, 1, 2]
  );
  assert.equal(o.outside, false);
  assert.equal(stat('histogram', { ...base, binCounts: '' }).outside, null);
  assert.ok(stat('histogram').outside);
  assert.throws(() => stat('histogram', { binCounts: '1 2 3' }), InputError);
});
