'use strict';

// The bounds below concern published summaries of the same unweighted rows.
// They are mathematical conditions, never estimates of intent or likelihood.
const { check, pick, number, decimal, finiteTree, missing } = require('./base');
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
// Keep printed endpoints and half-digit ties exact while subtracting a common
// offset. Each decimal denominator divides the largest power of ten here.
function locations(s, keys, rounded) {
  const values = keys.map((key) => {
    bound(s, key); // Apply the same printed-precision limits as the other checks.
    return decimal(s[key], key);
  });
  const base = values.reduce((a, x) => x.scale > a ? x.scale : a, 1n);
  const bounds = values.map(({ num, step, scale }) => {
    const half = rounded ? step : 0n;
    return [(2n * num - half) * (base / scale), (2n * num + half) * (base / scale)];
  });
  return { bounds, scale: base * 2n };
}
const minInt = (a, b) => a < b ? a : b;
const maxInt = (a, b) => a > b ? a : b;
function spreadResult(result, lowSS, highSS, reference) {
  const { n, den, reportedSD: [s0, s1] } = result;
  function checkDivisor(divisor) {
    const a = Math.sqrt(lowSS / divisor), b = Math.sqrt(highSS / divisor);
    return {
      bounds: [a, b],
      outside: disjoint(Math.max(s0, a), Math.min(s1, b), reference),
    };
  }
  const interpretations = {
    sample: checkDivisor(n - 1),
    population: checkDivisor(n),
    sem: checkDivisor(n * (n - 1)),
  };
  const chosen = den === n ? interpretations.population : interpretations.sample;
  return {
    ...result, interpretations, sdBounds: chosen.bounds, jointSDBounds: chosen.bounds,
    outside: chosen.outside, reason: chosen.outside ? 'sd' : 'range',
  };
}
function oneExtreme(s, result, key) {
  const { n, rounded } = result;
  const { bounds: [[a, b], [m, M]], scale } = locations(s, [key, 'mean'], rounded);
  const lowerEnd = key === 'minimum';
  const value = (x) => Number(x) / Number(scale);
  result.extremes = key;
  result.meanBounds = lowerEnd ? [value(a), null] : [null, value(b)];
  const low = value(maxInt(0n, lowerEnd ? m - b : a - M));
  const high = value(lowerEnd ? M - a : b - m);
  if (high < 0) return { ...result, outside: true, reason: 'mean' };
  // The other n−1 values are equal at minimum variance. At the upper
  // limit, n−1 values equal the given endpoint and one absorbs the rest.
  return spreadResult(result, n * low ** 2 / (n - 1), n * (n - 1) * high ** 2, high);
}
function twoExtremes(s, result) {
  const { n } = result;
  const N = BigInt(n);
  const { bounds: [[a, b], [c, d], [m, M]], scale } =
    locations(s, ['minimum', 'maximum', 'mean'], result.rounded);
  check(d >= a, 'maximum', 'The maximum must be at least the minimum.', '最大值须不小于最小值。');
  const value = (x) => Number(x) / Number(N * scale);
  const least = (N - 1n) * a + maxInt(c, a);
  const most = (N - 1n) * d + minInt(b, d);
  result.meanBounds = [value(least), value(most)];
  // lo and hi bound the sum, in units of the common decimal grid.
  const span = d - a;
  let lo = maxInt(least, N * m), hi = minInt(most, N * M);
  if (lo > hi) {
    // A decimal rendering of a computed mean such as 1/3 can lie just
    // outside an exact endpoint. Use the range, never the absolute offset,
    // for the same small roundoff guard used by the other moment checks.
    if (result.rounded || (lo - hi) * 1000000000000n > N * span)
      return { ...result, outside: true, reason: 'mean' };
    lo = hi = minInt(most, maxInt(least, N * m));
  }
  if (!span) return spreadResult(result, 0, 0, 0);
  // Choose the permitted mean nearest the midpoint of the inner endpoints.
  // Work with twice the sum to keep half-unit ties on the decimal grid.
  const center = maxInt(2n * lo, minInt(2n * hi, N * (b + c)));
  const left = value(maxInt(0n, center - 2n * N * b)) / 2;
  const right = value(maxInt(0n, 2n * N * c - center)) / 2;
  // Neither endpoint can be more than (n−1) times as far from the
  // mean as the other. Make both distances minimally feasible together.
  const p = Math.max(left, right / (n - 1));
  const q = Math.max(right, left / (n - 1));
  const lowSS = p ** 2 + q ** 2 + (n === 2 ? 0 : (p - q) ** 2 / (n - 2));
  // For a fixed sum t above the lower support, the maximizing sample
  // contains k upper endpoints and at most one interior point. Between
  // consecutive multiples of span its squared deviation sum is convex.
  function upperAt(t) {
    const k = Number(t / span);
    if (k >= n) return 0;
    return k * value(N * span - t) ** 2 + (n - k - 1) * value(t) ** 2
      + value(N * (t % span) - t) ** 2;
  }
  const start = lo - N * a, end = hi - N * a;
  let highSS = Math.max(upperAt(start), upperAt(end));
  const first = (start + span - 1n) / span, last = end / span;
  if (first <= last) {
    // At an interior breakpoint the objective is proportional to k(n−k).
    const k = minInt(last, maxInt(first, N / 2n));
    highSS = Math.max(highSS, upperAt(k * span));
  }
  const out = spreadResult(result, lowSS, highSS, value(N * span));
  if (result.rounded) {
    // Preserve the v0.3 outer support envelope for existing worksheet
    // consumers. It does not force both endpoint deviations to use the
    // same mean. The headline and interpretations use the joint limits.
    const L = value(maxInt(0n, lo - N * b));
    const H = value(maxInt(0n, N * c - hi));
    const peak = maxInt(2n * lo, minInt(2n * hi, N * (a + d)));
    const x = value(peak - 2n * N * a) / 2, y = value(2n * N * d - peak) / 2;
    out.sdBounds = [Math.sqrt((L ** 2 + H ** 2) / result.den), Math.sqrt(n * x * y / result.den)];
  }
  return out;
}
function rangeStats(s) {
  const n = size(s),
    den = n - (kind(s) === 'sample' ? 1 : 0),
    rounded = roundMode(s);
  const haveMin = !missing(s.minimum), haveMax = !missing(s.maximum);
  check(haveMin || haveMax, 'minimum', 'Enter at least one observed extreme.', '请至少输入一个实测极值。');
  const [m0, m1] = bound(s, 'mean'),
    [s0, s1] = bound(s, 'sd', { min: 0 });
  const result = {
    n, den, rounded, extremes: 'both',
    reportedMean: [m0, m1], reportedSD: [s0, s1],
    sdBounds: null, jointSDBounds: null, interpretations: null,
  };
  if (!haveMin || !haveMax) return oneExtreme(s, result, haveMin ? 'minimum' : 'maximum');
  return twoExtremes(s, result);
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
  // Two centered observations form a pair of opposites. With two rows
  // there are only two possible relative orderings, including if an SD
  // vanishes. Retain the legacy outer-envelope result for existing readers.
  let pairing = null;
  if (n === 2) {
    const low = Math.min(...ends), high = Math.max(...ends), minCov = f * sx[0] * sy[0];
    const opposite = [low - limit, high - minCov], same = [low + minCov, high + limit];
    const misses = ([a, b]) =>
      disjoint(Math.max(a, z[0]), Math.min(b, z[1]), Math.abs(centerProduct) + limit);
    pairing = { opposite, same, outside: misses(opposite) && misses(same) };
  }
  return {
    n,
    pairing,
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
  const result = {
    range: rangeStats,
    count: countStats,
    product: productStats,
    regression: regressionStats,
    histogram: distribution,
  }[model](s);
  const conflict = result.pairing?.outside || result.outside;
  return finiteTree({ model, conflict, ...result });
}
module.exports = { statistics, rangeStats, countStats, productStats, regressionStats, bound };
