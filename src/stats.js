'use strict';

// The bounds below concern published summaries of the same unweighted rows.
// They are mathematical conditions, never estimates of intent or likelihood.
const { check, pick, number, decimal, finiteTree } = require('./base');
function size(s) {
  return number(s.n, 'n', { integer: true, min: 2, max: 10000000 });
}
function kind(s) {
  return pick(s.convention, ['sample', 'population'], 'convention');
}
function roundMode(s) {
  return pick(s.precision, ['rounded', 'exact'], 'precision') === 'rounded';
}
function bound(s, key, opts = {}) {
  const center = number(s[key], key, opts);
  let radius = 0;
  if (roundMode(s)) {
    const { step, scale } = decimal(s[key], key);
    radius = Number(step) / Number(scale) / 2;
    check(
      Number.isFinite(radius) && radius > 0 && radius <= 1e60,
      key,
      'Display precision is out of range.',
      '显示精度超出范围。'
    );
  }
  const lower = center - radius;
  return [opts.min != null ? Math.max(opts.min, lower) : lower, center + radius];
}
function disjoint(low, high, scale = 0) {
  return low > high + 1e-12 * Math.max(Math.abs(low), Math.abs(high), scale, 1e-300);
}
function rangeStats(s) {
  const n = size(s),
    den = n - (kind(s) === 'sample' ? 1 : 0),
    rounded = roundMode(s);
  const [l0, l1] = bound(s, 'minimum'),
    [h0, h1] = bound(s, 'maximum');
  const [m0, m1] = bound(s, 'mean'),
    [s0, s1] = bound(s, 'sd', { min: 0 });
  check(h1 >= l0, 'maximum', 'The maximum must be at least the minimum.', '最大值须不小于最小值。');
  const meanBounds = [l0 + (h0 - l0) / n, h1 - (h1 - l1) / n];
  const lo = Math.max(meanBounds[0], m0),
    hi = Math.min(meanBounds[1], m1);
  const scale = Math.max(Math.abs(l0), Math.abs(h1), Math.abs(m0), Math.abs(m1));
  const result = {
    n,
    den,
    rounded,
    meanBounds,
    reportedMean: [m0, m1],
    reportedSD: [s0, s1],
    sdBounds: null,
  };
  if (disjoint(lo, hi, scale)) return { ...result, outside: true, reason: 'mean' };
  let minV = 0,
    maxV = 0;
  if (rounded) {
    // Enlarge the support and use the two required extremes for a lower bound.
    const m = Math.min(hi, Math.max(lo, (l0 + h1) / 2));
    minV = (Math.max(0, lo - l1) ** 2 + Math.max(0, h0 - hi) ** 2) / den;
    maxV = (n * Math.max(0, (m - l0) * (h1 - m))) / den;
  } else if (h1 > l0) {
    // One observed min and max, n-2 equal interior observations at minimum SD.
    // At maximum SD all but (at most) one observation lie at an endpoint.
    const span = h1 - l0;
    check(
      span > 64 * Number.EPSILON * scale,
      'minimum',
      'Rescale or center these nearly equal coordinates first.',
      '请先平移或缩放过于接近的数值。'
    );
    const z = Math.max(1 / n, Math.min(1 - 1 / n, (m0 - l0) / span));
    const k = Math.floor(n * z),
      f = n * z - k;
    minV = ((z * z + (1 - z) ** 2 + (n > 2 ? (2 * z - 1) ** 2 / (n - 2) : 0)) * span * span) / den;
    maxV = ((k * (1 - z) ** 2 + (n - k - 1) * z * z + (f - z) ** 2) * span * span) / den;
  }
  const a = Math.sqrt(Math.max(0, minV)),
    b = Math.sqrt(Math.max(0, maxV));
  const outside = disjoint(Math.max(s0, a), Math.min(s1, b), Math.abs(h1 - l0));
  return { ...result, sdBounds: [a, b], outside, reason: outside ? 'sd' : 'range' };
}
function countStats(s) {
  const n = size(s),
    rounded = roundMode(s);
  const rate = pick(s.countType, ['percent', 'mean'], 'countType') === 'percent';
  const v = number(s.stat, 'stat', rate ? { min: 0, max: 100 } : { min: 0, max: 1e9 });
  const { num, step, scale } = decimal(s.stat, 'stat');
  const d = scale * 2n * (rate ? 100n : 1n);
  const q = 2n * num * BigInt(n),
    u = rounded ? step * BigInt(n) : 0n;
  const lo = q <= u ? 0n : (q - u + d - 1n) / d,
    hi = (q + u) / d;
  const upper = rate && hi > BigInt(n) ? BigInt(n) : hi;
  const nearest = (q + d / 2n) / d;
  return {
    n,
    rounded,
    rate,
    reported: v,
    least: lo.toString(),
    most: upper.toString(),
    outside: lo > upper,
    nearestTotal: nearest.toString(),
    reconstructed: (Number(nearest) * (rate ? 100 : 1)) / n,
    possible: lo > upper ? '0' : (upper - lo + 1n).toString(),
  };
}
function productStats(s) {
  const n = size(s),
    f = kind(s) === 'sample' ? (n - 1) / n : 1;
  const x = bound(s, 'mx'),
    y = bound(s, 'my'),
    z = bound(s, 'mz');
  const sx = bound(s, 'sx', { min: 0 }),
    sy = bound(s, 'sy', { min: 0 });
  const ends = x.flatMap((a) => y.map((b) => a * b));
  const limit = f * sx[1] * sy[1];
  const bounds = [Math.min(...ends) - limit, Math.max(...ends) + limit];
  const centerProduct = number(s.mx) * number(s.my);
  const gap = number(s.mz) - centerProduct;
  const centerLimit = f * number(s.sx) * number(s.sy);
  return {
    n,
    rounded: roundMode(s),
    f,
    centerProduct,
    gap,
    centerLimit,
    requiredAbsoluteR: centerLimit > 0 ? Math.abs(gap) / centerLimit : null,
    limit,
    bounds,
    reported: z,
    outside: disjoint(
      Math.max(z[0], bounds[0]),
      Math.min(z[1], bounds[1]),
      Math.abs(centerProduct) + limit
    ),
  };
}
function regressionStats(s) {
  const n = size(s),
    f = kind(s) === 'sample' ? (n - 1) / n : 1;
  const mse = bound(s, 'mse', { min: 0 }),
    rmse = bound(s, 'rmse', { min: 0 }),
    mae = bound(s, 'mae', { min: 0 });
  const sd = bound(s, 'targetSD', { min: 0, positive: true }),
    r2 = bound(s, 'r2');
  const constraints = [
    { id: 'mse', lo: mse[0], hi: mse[1] },
    { id: 'rmse', lo: rmse[0] ** 2, hi: rmse[1] ** 2 },
    // For n equal weights, MAE² ≤ MSE ≤ n × MAE².
    { id: 'mae', lo: mae[0] ** 2, hi: n * mae[1] ** 2 },
    { id: 'r2', lo: Math.max(0, 1 - r2[1]) * f * sd[0] ** 2, hi: (1 - r2[0]) * f * sd[1] ** 2 },
  ];
  const lower = Math.max(...constraints.map((c) => c.lo)),
    upper = Math.min(...constraints.map((c) => c.hi));
  return {
    n,
    f,
    rounded: roundMode(s),
    constraints,
    lower,
    upper,
    impliedR2: 1 - number(s.mse) / f / number(s.targetSD) ** 2,
    outside: disjoint(lower, upper),
  };
}
const { distribution } = require('./distribution');
function statistics(s) {
  const model = pick(s.model, ['range', 'count', 'product', 'regression', 'histogram'], 'model');
  return finiteTree({
    model,
    ...{
      range: rangeStats,
      count: countStats,
      product: productStats,
      regression: regressionStats,
      histogram: distribution,
    }[model](s),
  });
}
module.exports = { statistics, rangeStats, countStats, productStats, regressionStats, bound };
