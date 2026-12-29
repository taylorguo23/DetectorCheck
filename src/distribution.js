'use strict';
const { number, check, pick, decimal, missing, limits, sum } = require('./base');
const { selected, cell } = require('./tables');

// Compare a published equal-width histogram with a single column. A lower
// edge belongs to its bin. Include the right edge only in the last bin.
// The assignment is exact on stored decimal numbers, even for fractional
// bin widths that cannot be represented in binary floating point.
function distribution(s) {
  const { rows, columns } = selected(s, ['rawCol']);
  check(rows.length >= 2, 'data', 'Select at least two rows.', '请至少选择两行。');
  const n = rows.length;
  const sample = pick(s.convention, ['sample', 'population'], 'convention') === 'sample';
  const lower = number(s.binLow, 'binLow'),
    upper = number(s.binHigh, 'binHigh');
  check(
    upper > lower && upper - lower > 64 * Number.EPSILON * Math.max(Math.abs(lower), Math.abs(upper)),
    'binHigh',
    'Use distinct increasing endpoints. Center large coordinates first.',
    '请输入递增的不同端点。大坐标请先平移。'
  );
  const count = number(s.bins, 'bins', { integer: true, min: 1, max: 200 });
  const L = decimal(s.binLow, 'binLow'),
    H = decimal(s.binHigh, 'binHigh');
  const denominator = H.num * L.scale - L.num * H.scale;
  const given = missing(s.binCounts) ? null : s.binCounts.trim().split(/[,\s，]+/);
  check(
    !given || given.length === count,
    'binCounts',
    'Give exactly one integer count for each bin.',
    '请为每个区间输入一个整数计数。'
  );
  const width = (upper - lower) / count;
  const bins = Array.from({ length: count }, (_, i) => ({
    bin: i + 1,
    left: lower + width * i,
    right: i + 1 === count ? upper : lower + width * (i + 1),
    observed: 0,
    reported: given ? number(given[i], 'binCounts', { integer: true, min: 0, max: 1e9 }) : null,
  }));
  const values = [];
  let below = 0,
    above = 0;
  for (const row of rows) {
    const x = cell(s, row, 'rawCol', {});
    values.push(x);
    const v = decimal(row.rawCol, 'rawCol');
    const top = (v.num * L.scale - L.num * v.scale) * H.scale;
    const bot = denominator * v.scale;
    if (top < 0n) below++;
    else if (top > bot) above++;
    else bins[top === bot ? count - 1 : Number((top * BigInt(count)) / bot)].observed++;
  }
  const mean = values[0] + sum(values.map((x) => x - values[0])) / n;
  const sd = Math.sqrt(sum(values.map((x) => (x - mean) ** 2)) / (n - (sample ? 1 : 0)));
  let different = 0,
    reportedSum = 0;
  if (given) {
    for (const b of bins) {
      b.delta = b.reported - b.observed;
      if (b.delta !== 0) different++;
      reportedSum += b.reported;
    }
  }
  const [minimum, maximum] = limits(values);
  return {
    n,
    columns,
    minimum,
    maximum,
    mean,
    sd,
    lower,
    upper,
    width,
    below,
    above,
    inRange: n - below - above,
    bins,
    different,
    reportedSum: given ? reportedSum : null,
    outside: given ? different > 0 : null,
  };
}
module.exports = { distribution };
