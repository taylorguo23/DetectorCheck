'use strict';
const { check, pick, number, decimal, missing, finiteTree, sum } = require('./base');
const { selected, cell, strictX } = require('./tables');

const sources = ['unknown', 'numeric', 'vector', 'raster', 'model'];
const budget = { windows: 250000, pairs: 24000000 };
const signed = {};
// Each channel may have its own coordinate and trailing empty padding. We
// preserve the original row numbers. No resampling, sorting or gap filling.
function tracks(s, labels) {
  const keys = labels.map((_, i) => 'control' + (i + 1));
  const mapped = { ...s };
  keys.forEach((key, i) => { mapped[key] = labels[i]; });
  const { columns, rows } = selected(mapped, ['aCol', 'bCol', ...keys], ['aX', 'bX']);
  function read(key, xKey) {
    const hasX = Object.hasOwn(columns, xKey);
    const track = [];
    let end = rows.length;
    while (end && missing(rows[end - 1][key]) && (!hasX || missing(rows[end - 1][xKey]))) end--;
    check(end >= 2, key, 'Select two or more values in each trace.', '每条曲线至少需要两个数值。');
    for (const row of rows.slice(0, end)) {
      const x = hasX ? cell(mapped, row, xKey, signed) : null;
      if (hasX) strictX(x, track.at(-1)?.x, xKey, row.row);
      track.push({ row: row.row, v: cell(mapped, row, key, signed), text: row[key], x });
    }
    return track;
  }
  const a = read('aCol', 'aX'), b = read('bCol', 'bX');
  const controls = keys.map((key) => read(key, 'bX'));
  check(controls.every((x) => x.length === b.length), 'controlCols',
    'Controls must cover exactly the same rows as B.', '对照列必须与 B 列覆盖相同的数据行。');
  return { columns, a, b, controls };
}
function overlap(a, b, lag) {
  const i = Math.max(0, -lag),
    j = Math.max(0, lag);
  return { i, j, n: Math.min(a.length - i, b.length - j) };
}
function pair(a, b) {
  return { rowA: a.row, rowB: b.row, xA: a.x, xB: b.x, a: a.v, b: b.v };
}
function axisFlags(points) {
  if (points[0].xA === null || points[0].xB === null) return ['byIndex'];
  if (points.some((p) => p.xA !== p.xB)) return ['differentX'];
  return ['sameX'];
}

// Exact decimal arithmetic for checking ONE specified relation on the
// original numbers. No search over gains, rounding or offsets.
function mapped(a, gain, offset, rule, digits) {
  let n = a.num * gain.num * offset.scale + offset.num * a.scale * gain.scale;
  let d = a.scale * gain.scale * offset.scale;
  if (rule === 'exact' || n === 0n) return { n, d };
  const sign = n < 0n ? -1n : 1n;
  if (n < 0n) n = -n;
  let places = digits;
  if (rule === 'significant') {
    let order = String(n).length - String(d).length;
    if (order >= 0 ? n < d * 10n ** BigInt(order) : n * 10n ** BigInt(-order) < d) order--;
    places = digits - 1 - order;
  }
  // All denominators are powers of ten. Round ties away from zero.
  const unit = 10n ** BigInt(Math.max(0, -places));
  const scale = 10n ** BigInt(Math.max(0, places));
  n *= scale;
  d *= unit;
  let k = n / d;
  if (rule === 'floor') {
    if (sign < 0n && n % d) k++;
  } else if (rule !== 'truncate' && (n % d) * 2n >= d) k++;
  return { n: k * sign * unit, d: scale };
}
function rationalToNumber(n, d) {
  // The denominator is always a power of ten, possibly too large to cast.
  return Number(String(n) + 'e-' + (String(d).length - 1));
}
function fixed(s, first, second) {
  const reversed = pick(s.direction, ['forward', 'reverse'], 'direction') === 'reverse';
  const b = reversed ? second.slice().reverse() : second;
  const lag = number(s.mapLag, 'mapLag', { integer: true, min: -20000, max: 20000 });
  const { i, j, n } = overlap(first, b, lag);
  check(n >= 2, 'mapLag', 'The given shift has fewer than two pairs.', '此位移后的重叠点少于两个。');
  const gain = decimal(s.gain, 'gain'),
    offset = decimal(s.offset, 'offset');
  check(gain.num !== 0n, 'gain', 'Specify a nonzero gain.', '请输入非零增益。');
  const rule = pick(s.roundRule, ['exact', 'significant', 'places', 'floor', 'truncate'], 'roundRule');
  const digits =
    rule === 'exact'
      ? 0
      : number(s.digits, 'digits', { integer: true, min: rule === 'significant' ? 1 : -15, max: 15 });
  let matches = 0,
    run = 0,
    longest = 0,
    start = null,
    distinct = new Set();
  const points = [];
  for (let k = 0; k < n; k++) {
    const a = first[i + k],
      v = b[j + k];
    const expected = mapped(decimal(a.text, 'aCol'), gain, offset, rule, digits);
    const observed = decimal(v.text, 'bCol');
    const diff = observed.num * expected.d - expected.n * observed.scale;
    const match = diff === 0n;
    if (match) {
      matches++;
      run++;
      if (run > longest) {
        longest = run;
        start = k - run + 1;
      }
    } else run = 0;
    const predicted = rationalToNumber(expected.n, expected.d);
    distinct.add(predicted);
    points.push({
      ...pair(a, v),
      match,
      predicted,
      difference: rationalToNumber(diff, observed.scale * expected.d),
    });
  }
  const bestRun =
    start === null
      ? null
      : {
          startA: points[start].rowA,
          endA: points[start + longest - 1].rowA,
          startB: points[start].rowB,
          endB: points[start + longest - 1].rowB,
        };
  const flags = [...axisFlags(points), 'relation'];
  if (distinct.size < Math.min(5, n)) flags.push('fewLevels');
  return {
    lag,
    reversed,
    rule,
    digits,
    gain: s.gain,
    offset: s.offset,
    points,
    count: n,
    matches,
    longest,
    bestRun,
    levels: distinct.size,
    flags,
    method: 'transform',
  };
}

// The prediction at the centre of a symmetric local linear fit equals
// the local mean on a regular index grid. Average differences instead of
// subtracting two large means. Exclude incomplete edge windows.
function residuals(values, radius, log, key) {
  const z = values.map((p) => {
    if (log)
      check(
        p.v > 0,
        key,
        'Logarithms require positive values. Check row ' + p.row + '.',
        '对数运算要求正数，请检查第 ' + p.row + ' 行。'
      );
    return log ? Math.log10(p.v) : p.v;
  });
  const out = [];
  for (let i = radius; i < z.length - radius; i++) {
    const terms = [];
    let scale = Math.abs(z[i]);
    for (let j = 1; j <= radius; j++) {
      scale = Math.max(scale, Math.abs(z[i - j]), Math.abs(z[i + j]));
      terms.push(z[i] - z[i - j], z[i] - z[i + j]);
    }
    const d = sum(terms) / (2 * radius + 1);
    out.push({ ...values[i], y: z[i], res: d, sourceScale: scale });
  }
  return out;
}

// Stable two-pass moments. Subtract a local anchor before centering. Do not
// report a correlation when numerical precision cannot resolve the variance.
function moments(a, b, i, j, n, field) {
  const x0 = a[i][field],
    y0 = b[j][field];
  let dx = 0,
    dy = 0;
  for (let k = 0; k < n; k++) {
    dx += a[i + k][field] - x0;
    dy += b[j + k][field] - y0;
  }
  dx /= n;
  dy /= n;
  let xx = 0,
    yy = 0,
    xy = 0,
    sourceXX = 0,
    sourceYY = 0;
  for (let k = 0; k < n; k++) {
    const x = a[i + k][field] - x0 - dx,
      y = b[j + k][field] - y0 - dy;
    xx += x * x;
    yy += y * y;
    xy += x * y;
    if (field === 'res') {
      sourceXX += a[i + k].sourceScale ** 2;
      sourceYY += b[j + k].sourceScale ** 2;
    }
  }
  const sx = Math.sqrt(xx / n),
    sy = Math.sqrt(yy / n),
    mx = x0 + dx,
    my = y0 + dy;
  // Subtraction errors depend on the undetrended scale. A quadratic can
  // have a nonzero but constant residual that varies only by roundoff.
  const ax = Math.max(Math.abs(mx), Math.sqrt(sourceXX / n)),
    ay = Math.max(Math.abs(my), Math.sqrt(sourceYY / n));
  if (sx <= 128 * Number.EPSILON * ax || sy <= 128 * Number.EPSILON * ay) return null;
  return {
    mx,
    my,
    sx,
    sy,
    r: Math.max(-1, Math.min(1, xy / Math.sqrt(xx) / Math.sqrt(yy))),
    slope: xy / xx,
  };
}
function better(candidate, best) {
  if (best === null) return true;
  const delta = Math.abs(candidate.stats.r) - Math.abs(best.stats.r);
  if (Math.abs(delta) > 1e-13) return delta > 0;
  if (candidate.n !== best.n) return candidate.n > best.n;
  if (candidate.reverse !== best.reverse) return !candidate.reverse;
  return Math.abs(candidate.lag) < Math.abs(best.lag);
}
function search(s, first, second, runs = 1, mask = null, control = false) {
  const log = pick(s.domain, ['linear', 'log'], 'domain') === 'log';
  const r = number(s.radius, 'radius', { integer: true, min: 1, max: 100 });
  const m = number(s.maxLag, 'maxLag', { integer: true, min: 0, max: 10000 });
  const direction = pick(s.direction, ['forward', 'reverse', 'both'], 'direction');
  const a = residuals(first, r, log, 'aCol'),
    v = residuals(second, r, log, control ? 'controlCols' : 'bCol');
  const shortest = Math.min(a.length, v.length);
  check(
    shortest >= 12,
    'radius',
    'Need at least 12 interior pairs after trimming both ends. Reduce the radius or add points.',
    '去掉两端后至少需要 12 对数据。请减小半径或增加数据。'
  );
  const span = missing(s.span) ? null : number(s.span, 'span', { integer: true, min: 12, max: shortest });
  const minimum = span ?? Math.max(12, Math.ceil(0.6 * shortest));
  const orders = direction === 'both' ? [false, true] : [direction === 'reverse'];
  let trials = 0,
    eligible = 0,
    total = 0,
    best = null;
  const plans = [];
  for (const reverse of orders) {
    const b = reverse ? v.slice().reverse() : v;
    for (let lag = -m; lag <= m; lag++) {
      const { i, j, n } = overlap(a, b, lag);
      if (n < minimum) continue;
      const width = span ?? n,
        count = span === null ? 1 : n - width + 1;
      trials += count;
      total += count * width;
      check(
        trials * runs <= budget.windows && total * runs <= budget.pairs,
        'maxLag',
        'The combined search is too large. Reduce rows, lag range or controls, or leave window length empty.',
        '总搜索量过大。请缩小行范围、位移或对照列数，或留空片段长度。'
      );
      plans.push({ reverse, b, lag, i, j, width, count });
    }
  }
  let index = 0, sameWindows = true, referenceWindow = null;
  for (const { reverse, b, lag, i, j, width, count } of plans) {
    for (let k = 0; k < count; k++) {
      const stats = moments(a, b, i + k, j + k, width, 'res');
      // A descriptive reference inside the search, with no extra trials.
      // Its location cannot shift to avoid a flat or low-correlation patch.
      if (!control && lag === 0 && k === 0 && reverse === orders[0]) {
        referenceWindow = {
          lag: 0, count: width, reversed: reverse, residualR: stats?.r ?? null,
          rowsA: [a[0].row, a[width - 1].row], rowsB: [b[0].row, b[width - 1].row],
        };
      }
      if (mask) {
        if (!control) mask[index] = Number(stats !== null);
        else if (mask[index] !== Number(stats !== null)) sameWindows = false;
        index++;
      }
      if (!stats) continue;
      eligible++;
      const hit = { reverse, b, lag, i: i + k, j: j + k, n: width, stats };
      if (better(hit, best)) best = hit;
    }
  }
  if (control) {
    if (!best) return { status: 'flat', trials, eligible, residualR: null };
    const { lag, reverse, b, i, j, n, stats } = best;
    return {
      status: sameWindows ? 'matched' : 'differentWindows', trials, eligible,
      residualR: stats.r, lag, reversed: reverse, count: n,
      rowsA: [a[i].row, a[i + n - 1].row], rowsControl: [b[j].row, b[j + n - 1].row],
    };
  }
  check(
    best !== null,
    'data',
    'No window has resolvable residual variation in both traces. Check raw values or use a specified transform.',
    '没有窗口在两条曲线上都呈现可分辨的残差变化。请检查数据或改用指定变换。'
  );
  const { reverse, b, lag, i, j, n, stats } = best;
  const raw = moments(a, b, i, j, n, 'y');
  const slope = raw?.slope ?? null,
    intercept = raw ? raw.my - slope * raw.mx : null;
  const points = [];
  for (let k = 0; k < n; k++) {
    const x = a[i + k],
      y = b[j + k];
    points.push({
      ...pair(x, y),
      aZ: raw ? (x.y - raw.mx) / raw.sx : null,
      bZ: raw ? (y.y - raw.my) / raw.sy : null,
      resA: x.res,
      resB: y.res,
      resAZ: (x.res - stats.mx) / stats.sx,
      resBZ: (y.res - stats.my) / stats.sy,
      fitError: raw ? y.y - raw.my - slope * (x.y - raw.mx) : null,
    });
  }
  const rmse = raw ? Math.sqrt(sum(points.map((p) => p.fitError ** 2)) / n) : null;
  const flags = [...axisFlags(points), 'residual', 'alternative'];
  if (trials > 1) flags.push('multiple');
  if (eligible < trials) flags.push('flat');
  return {
    lag,
    reversed: reverse,
    points,
    count: n,
    residualR: stats.r,
    referenceWindow,
    rawR: raw?.r ?? null,
    domain: s.domain,
    radius: r,
    span,
    minimum,
    trials,
    eligible,
    comparedPairs: total,
    slope,
    intercept,
    rmse,
    flags,
    method: 'residual',
  };
}
function traces(s) {
  const method = pick(s.method, ['residual', 'transform'], 'method');
  const sourceA = pick(s.sourceA, sources, 'sourceA'),
    sourceB = pick(s.sourceB, sources, 'sourceB');
  const labels = method === 'residual' && !missing(s.controlCols)
    ? s.controlCols.split(/[,，]/).map((v) => v.trim().toUpperCase()) : [];
  check(labels.length <= 8 && labels.every((x) => /^[A-Z]{1,3}$/.test(x)), 'controlCols',
    'Give up to eight distinct column letters separated by commas.', '最多提供八个不同的列号，使用逗号分隔。');
  let parsed;
  try {
    parsed = tracks(s, labels);
  } catch (err) {
    if (/^control\d+$/.test(err.field)) err.field = 'controlCols';
    throw err;
  }
  const { a, b, columns, controls } = parsed;
  // Compare maximum with maximum, using the same A and full search plan.
  // Even one changed eligibility decision excludes a control from the count.
  const runs = 1 + controls.length;
  const mask = controls.length ? new Uint8Array(budget.windows) : null;
  const result = method === 'residual' ? search(s, a, b, runs, mask) : fixed(s, a, b);
  if (controls.length) {
    const rows = controls.map((series, i) => {
      const hit = search(s, a, series, runs, mask, true);
      const reaches = hit.status === 'matched'
        ? Math.abs(hit.residualR) >= Math.abs(result.residualR) - 1e-13 : null;
      return { column: labels[i], ...hit, reaches };
    });
    result.controls = {
      rows, comparable: rows.filter((x) => x.reaches !== null).length,
      reaching: rows.filter((x) => x.reaches).length, totalTrials: runs * result.trials,
      totalPairs: runs * result.comparedPairs,
    };
  }
  if ([sourceA, sourceB].includes('model')) result.flags.push('model');
  if ([sourceA, sourceB].some((f) => f === 'raster' || f === 'vector')) result.flags.push('digitized');
  return finiteTree({ ...result, columns, lengthA: a.length, lengthB: b.length, sourceA, sourceB });
}
module.exports = { traces, residuals, mapped, sources, budget };
