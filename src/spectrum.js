'use strict';
const {
  check,
  pick,
  qty,
  factor,
  sane,
  finiteTree,
  tolerance,
  compare,
  limits,
  sum,
  median,
} = require('./base');
const { metrics, eqePercent, fromEQE } = require('./physics');
const { selected, cell, strictX } = require('./tables');
// Under a power law between positive PSD samples, the integral equals
// log(f1/f0) times the logarithmic mean of f*PSD. This also covers 1/f.
function powerLawArea(f0, f1, S0, S1) {
  const g0 = f0 * S0, g1 = f1 * S1;
  const a = Math.min(g0, g1), b = Math.max(g0, g1);
  const width = Math.log1p((f1 - f0) / f0);
  if (a === b) return width * a;
  const logRatio = b < 2 * a ? Math.log1p((b - a) / a) : Math.log(b) - Math.log(a);
  return width * ((b - a) / logRatio);
}
function spectrum(s) {
  const hz = pick(s.sweep, ['frequency', 'wavelength'], 'sweep') === 'frequency';
  const psd = hz && pick(s.density, ['asd', 'psd'], 'density') === 'psd';
  const eqe = !hz && pick(s.optical, ['response', 'eqe'], 'optical') === 'eqe';
  const optional = { positive: true, optional: true };
  const tol = tolerance(s),
    area = qty(s, 'area', 'area', optional);
  const { columns, rows } = selected(
    s,
    ['xCol', 'yCol'],
    hz ? ['auxCol', 'claimCol'] : ['auxCol', 'claimCol', 'crossCol']
  );
  check(rows.length >= 2, 'data', 'Select at least two spectral points.', '请至少选择两个光谱点。');
  const hasAux = Object.hasOwn(columns, 'auxCol'),
    hasD = Object.hasOwn(columns, 'claimCol');
  const flags = [];
  const constant = hasAux
    ? null
    : hz
      ? qty(s, 'fixedR', 'response', optional)
      : qty(s, 'fixedASD', 'asd', optional);
  const hasCross = Object.hasOwn(columns, 'crossCol');
  if (hasD) {
    check(area !== null, 'area', 'D* checking requires active area.', '核查 D* 需要有效面积。');
    check(
      hasAux || constant !== null,
      hz ? 'fixedR' : 'fixedASD',
      hz ? 'Enter responsivity or map its column.' : 'Enter noise or map its column.',
      hz ? '请输入响应度或选择对应列。' : '请输入噪声或选择对应列。'
    );
  }
  if (!hasAux && constant !== null) flags.push(hz ? 'constantR' : 'constantNoise');
  if (!hasAux && constant === null) flags.push(hz ? 'noResponse' : 'noNoise');
  if (area === null) flags.push('noArea');
  const type = hz ? (psd ? 'psd' : 'asd') : eqe ? 'efficiency' : 'response';
  const xScale = factor(
    hz ? 'freq' : 'length',
    hz ? s.hzUnit : s.lambdaUnit,
    hz ? 'hzUnit' : 'lambdaUnit'
  );
  const yScale = factor(type, s[type + 'Unit'], type + 'Unit');
  const aScale = hasAux
    ? factor(hz ? 'response' : 'asd', hz ? s.responseUnit : s.asdUnit, hz ? 'responseUnit' : 'asdUnit')
    : null;
  const cScale = hasCross
    ? factor(
        eqe ? 'response' : 'efficiency',
        eqe ? s.responseUnit : s.efficiencyUnit,
        eqe ? 'responseUnit' : 'efficiencyUnit'
      )
    : null;
  let prev = null,
    previousPSD = null,
    worstD = null,
    worstCross = null;
  const integral = [], logIntegral = [],
    gaps = [],
    points = [];
  for (const row of rows) {
    const x = cell(s, row, 'xCol') * xScale,
      y = cell(s, row, 'yCol') * yScale;
    strictX(x, prev, 'xCol', row.row);
    const a = hasAux ? cell(s, row, 'auxCol') * aScale : constant;
    const noise = hz ? (psd ? Math.sqrt(y) : y) : a;
    const r = hz ? a : eqe ? fromEQE(y, x) : y;
    const efficiency = hz ? null : eqe ? y : eqePercent(r, x);
    const v = r === null ? { nep: null, detectivity: null } : metrics(r, noise, area);
    const dc = hasD ? compare('detectivity', v.detectivity, cell(s, row, 'claimCol'), tol) : null;
    const qc = hasCross
      ? compare(eqe ? 'response' : 'eqe', eqe ? r : efficiency, cell(s, row, 'crossCol') * cScale, tol)
      : null;
    const point = {
      row: row.row,
      x: hz ? x : x * 1e9,
      noise,
      response: r,
      eqe: efficiency,
      ...v,
      reportedD: dc?.reported ?? null,
      deltaD: dc?.deltaPct ?? null,
      outsideD: dc?.outside ?? null,
      reportedCross: qc?.reported ?? null,
      deltaCross: qc?.deltaPct ?? null,
      outsideCross: qc?.outside ?? null,
    };
    if (dc && (!worstD || Math.abs(dc.deltaPct) > Math.abs(worstD.deltaPct)))
      worstD = { ...dc, row: row.row, x: point.x };
    if (qc && (!worstCross || Math.abs(qc.deltaPct) > Math.abs(worstCross.deltaPct)))
      worstCross = { ...qc, row: row.row, x: point.x };
    if (prev !== null) {
      gaps.push(x - prev);
      if (hz) {
        point.intervalFromRow = points.at(-1).row;
        point.linearPower = ((x - prev) * (previousPSD + noise * noise)) / 2;
        point.powerLawPower = powerLawArea(prev, x, previousPSD, noise * noise);
        integral.push(point.linearPower);
        logIntegral.push(point.powerLawPower);
      }
    }
    prev = x;
    previousPSD = hz ? noise * noise : null;
    points.push(point);
  }
  if (!hz && points.some((p) => p.eqe > 100 * (1 + 1e-12))) flags.push('gain');
  if (hz) flags.push('integration');
  const maxGap = limits(gaps)[1],
    gapRatio = maxGap / median(gaps);
  if (gapRatio > 5) flags.push('gaps');
  const peakOf = (key) =>
    points[0][key] == null
      ? null
      : points.reduce((q, p) => (p[key] > q.value ? { x: p.x, row: p.row, value: p[key] } : q), {
          x: points[0].x,
          row: points[0].row,
          value: points[0][key],
        });
  const rms = hz ? sane(Math.sqrt(sum(integral)), 'yCol', true) : null;
  let interpolation = null;
  if (hz) {
    const powerLawRMS = sane(Math.sqrt(sum(logIntegral)), 'yCol', true);
    const change = (p) => Math.abs(p.powerLawPower - p.linearPower);
    // Retain the earliest interval when differences agree within roundoff.
    const sensitive = points.slice(1).reduce((best, p) =>
      change(p) > change(best) * (1 + 1e-12) ? p : best);
    interpolation = {
      powerLawRMS, deltaPct: 100 * (powerLawRMS / rms - 1),
      mostSensitive: change(sensitive) > 1e-12 * Math.max(rms ** 2, powerLawRMS ** 2)
        ? { first: sensitive.intervalFromRow, last: sensitive.row, deltaPower: change(sensitive) } : null,
    };
  }
  return finiteTree({
    sweep: s.sweep,
    area,
    sourceQuantity: type,
    count: points.length,
    constant,
    points,
    flags,
    rms,
    interpolation,
    columns,
    range: [points[0].x, points.at(-1).x],
    xUnit: hz ? 'Hz' : 'nm',
    gapRatio,
    tolerancePct: tol,
    peakD: peakOf('detectivity'),
    peakR: peakOf('response'),
    worstD,
    worstCross,
    beyondD: points.filter((p) => p.outsideD).length,
    beyondCross: points.filter((p) => p.outsideCross).length,
  });
}
module.exports = { spectrum };
