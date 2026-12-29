'use strict';
const { check, missing, number, sane } = require('./base');

// Effective relative standard uncertainties. A common calibration can
// enter two quantities. The optical base S is the direct EQE input when
// converting EQE to R, or the effective responsivity in every other route.
const budgetDefaults = {
  uResponsePct: '', uEqePct: '', uNoisePct: '', uAreaPct: '', uLambdaPct: '',
  rhoRN: '', rhoRA: '', rhoEN: '', rhoEA: '',
};
function budgetKeys(mode) {
  return mode === 'eqe' ? ['uEqePct', 'rhoEN', 'rhoEA'] : ['uResponsePct', 'rhoRN', 'rhoRA'];
}
function uncertainty(s, values) {
  const [optical, sn, sa] = budgetKeys(s.signalMode);
  const inputs = [optical, 'uNoisePct', 'uAreaPct', 'uLambdaPct', sn, sa];
  if (inputs.every((k) => missing(s[k]))) return null;
  const u = (key) => number(s[key], key, { min: 0, optional: true });
  const rho = (key) => number(s[key], key, { min: -1, max: 1, optional: true }) ?? 0;
  const signal = u(optical), noise = u('uNoisePct'), area = u('uAreaPct'), lambda = u('uLambdaPct');
  const rn = rho(sn), ra = rho(sa);
  for (const [key, r, other] of [[sn, rn, noise], [sa, ra, area]]) {
    check(r === 0 || (signal > 0 && other > 0), key,
      'A nonzero correlation needs positive uncertainties for both quantities.',
      '非零相关系数要求两个量的不确定度均为正值。');
  }
  const norm = rn ** 2 + ra ** 2;
  check(norm <= 1 + 8 * Number.EPSILON, sa,
    'The squared correlations must sum to at most 1 when noise and area are independent.',
    '噪声与面积独立时，两个相关系数的平方和不能大于 1。');
  const eqeInput = s.signalMode === 'eqe';
  const point = (key, pct) => {
    if (values[key] === null || pct === null) return null;
    const absolute = sane(values[key] * (pct / 100), optical, pct > 0);
    return { relativePct: pct, absolute };
  };
  // Use a sum of squares, including the residual uncorrelated component
  // of S. This avoids subtracting nearly equal variances at cancellation.
  function propagation(needNoise, needArea, needLambda, withCorrelation) {
    if (signal === null || (needNoise && noise === null) || (needArea && area === null)
        || (needLambda && lambda === null)) return null;
    const r = needNoise && withCorrelation ? rn : 0;
    const a = needArea && withCorrelation ? ra : 0;
    return Math.hypot(
      signal * Math.sqrt(Math.max(0, 1 - (r ** 2 + a ** 2))),
      signal * r - (needNoise ? noise : 0),
      signal * a + (needArea ? area / 2 : 0),
      needLambda ? lambda : 0
    );
  }
  const out = {};
  for (const [key, n, a, l] of [
    ['response', false, false, eqeInput],
    ['eqe', false, false, !eqeInput],
    ['nep', true, false, eqeInput],
    ['detectivity', true, true, eqeInput],
  ]) {
    const result = point(key, propagation(n, a, l, true));
    out[key] = result && { ...result, independentPct: propagation(n, a, l, false) };
  }
  return {
    opticalQuantity: eqeInput ? 'eqe' : 'response',
    rhoSignalNoise: rn, rhoSignalArea: ra,
    standardPct: { signal, noise, area, wavelength: lambda },
    metrics: out,
  };
}
module.exports = { budgetDefaults, budgetKeys, uncertainty };
