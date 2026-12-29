'use strict';

// Input tokens remain strings in the saved worksheet. Never treat a missing
// value, a Boolean, a formula, a thousands separator or an infinity as zero.
const C = Object.freeze({ q: 1.602176634e-19, h: 6.62607015e-34, c: 299792458, k: 1.380649e-23 });
class InputError extends Error {
  constructor(field, en, zh) {
    super(en);
    this.name = 'InputError';
    this.field = field;
    this.zh = zh;
  }
}
function check(ok, key, en, zh) {
  if (!ok) throw new InputError(key, en, zh);
}
const missing = (x) => x == null || (typeof x === 'string' && !x.trim());
function pick(v, keys, name) {
  check(keys.includes(v), name, 'Choose a listed option.', '请选择列表中的选项。');
  return v;
}
function number(v, key = '', opts = {}) {
  if (opts.optional && missing(v)) return null;
  const text = typeof v === 'string' || typeof v === 'number' ? String(v).trim().replace(/^−/, '-') : '';
  const n = Number(text);
  check(
    text.length <= 48 &&
      /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d{1,3})?$/i.test(text) &&
      Number.isFinite(n) &&
      Math.abs(n) <= 1e60 &&
      (Math.abs(n) >= 1e-60 || (n === 0 && !/[1-9]/.test(text.split(/e/i)[0]))),
    key,
    'Enter a finite number using a decimal point or e notation (zero or magnitude 10⁻⁶⁰ to 10⁶⁰).',
    '请输入有限数值，可用小数或科学记数法。可输入零，非零绝对值范围为 10⁻⁶⁰ 至 10⁶⁰。'
  );
  if (opts.integer) {
    const [mantissa, exponent = '0'] = text.replace(/^[+-]/, '').toLowerCase().split('e');
    const places = (mantissa.split('.')[1] || '').length - Number(exponent);
    const fraction = places > 0 ? mantissa.replace('.', '').slice(-places) : '';
    check(
      Number.isSafeInteger(n) && !/[1-9]/.test(fraction),
      key,
      'Enter a whole number.',
      '请输入整数。'
    );
  }
  if (opts.positive) check(n > 0, key, 'Use a value greater than zero.', '请输入正数。');
  if (opts.min != null)
    check(n >= opts.min, key, 'Minimum allowed is ' + opts.min + '.', '最小允许值为 ' + opts.min + '。');
  if (opts.max != null)
    check(n <= opts.max, key, 'Maximum allowed is ' + opts.max + '.', '最大允许值为 ' + opts.max + '。');
  return n;
}
const U = {
  current: { A: 1, mA: 1e-3, µA: 1e-6, nA: 1e-9, pA: 1e-12, fA: 1e-15 },
  power: { W: 1, mW: 1e-3, µW: 1e-6, nW: 1e-9, pW: 1e-12, fW: 1e-15 },
  irradiance: { 'W/cm²': 1, 'mW/cm²': 1e-3, 'µW/cm²': 1e-6, 'W/m²': 1e-4, 'mW/mm²': 0.1, 'W/mm²': 100 },
  // Area is kept in cm² so D* is in cm √Hz/W (Jones).
  area: { 'cm²': 1, 'mm²': 1e-2, 'µm²': 1e-8, 'm²': 1e4 },
  length: { nm: 1e-9, µm: 1e-6, m: 1 },
  asd: { 'A/√Hz': 1, 'nA/√Hz': 1e-9, 'pA/√Hz': 1e-12, 'fA/√Hz': 1e-15, 'aA/√Hz': 1e-18 },
  voltageASD: { 'V/√Hz': 1, 'µV/√Hz': 1e-6, 'nV/√Hz': 1e-9, 'pV/√Hz': 1e-12 },
  psd: { 'A²/Hz': 1, 'nA²/Hz': 1e-18, 'pA²/Hz': 1e-24, 'fA²/Hz': 1e-30 },
  response: { 'A/W': 1, 'mA/W': 1e-3, 'µA/W': 1e-6, 'kA/W': 1e3 },
  resistance: { Ω: 1, kΩ: 1e3, MΩ: 1e6, GΩ: 1e9, TΩ: 1e12 },
  zt: { 'V/A': 1, 'kV/A': 1e3, 'MV/A': 1e6, 'GV/A': 1e9, 'TV/A': 1e12 },
  time: { s: 1, ms: 1e-3, µs: 1e-6, ns: 1e-9, ps: 1e-12 },
  freq: { Hz: 1, mHz: 1e-3, kHz: 1e3, MHz: 1e6, GHz: 1e9, THz: 1e12 },
  efficiency: { '%': 1, fraction: 100 },
  detectivity: { Jones: 1 },
  temp: { K: 1 },
  voltage: { V: 1, mV: 1e-3 },
  nep: { 'W/√Hz': 1, 'nW/√Hz': 1e-9, 'pW/√Hz': 1e-12, 'fW/√Hz': 1e-15, 'aW/√Hz': 1e-18 },
};
function decimal(v, key) {
  number(v, key);
  const [mantissa, exp = '0'] = String(v).trim().replace(/^−/, '-').toLowerCase().split('e');
  const power = Number(exp) - (mantissa.split('.')[1] || '').length;
  check(Math.abs(power) <= 130, key, 'Display exponent is out of range.', '显示指数超出范围。');
  const scale = 10n ** BigInt(Math.max(0, -power));
  const step = 10n ** BigInt(Math.max(0, power));
  const num = BigInt(mantissa.replace('.', '')) * step;
  return { num, step, scale };
}
function factor(type, unit, key) {
  const u = typeof unit === 'string' ? unit.trim().replace(/[μu]/g, 'µ') : '';
  check(
    Object.hasOwn(U, type) && Object.hasOwn(U[type], u),
    key,
    'Unit missing or incompatible.',
    '单位缺失或不兼容。'
  );
  return U[type][u];
}
function qty(input, key, unitType, opts = { positive: true }) {
  const v = number(input[key], key, opts);
  return v == null ? null : v * factor(unitType, input[key + 'Unit'], key);
}
function sane(v, key, positive = false) {
  check(
    Number.isFinite(v) && (!positive || v > 0),
    key,
    'Result is outside the numerical range. Check units and scale.',
    '结果超出数值范围，请核对单位及量级。'
  );
  return v;
}
function finiteTree(obj) {
  if (obj && typeof obj === 'object') {
    for (const v of Object.values(obj)) finiteTree(v);
  } else if (typeof obj === 'number') sane(obj);
  else check(obj !== undefined, '', 'Missing result field.', '结果字段缺失。');
  return obj;
}
function tolerance(input) {
  return number(input.tolerance, 'tolerance', { min: 0, max: 1000 });
}
// The denominator is the reconstructed value. Percentages are never a
// probability or a test of significance. Guard only numerical roundoff.
function compare(key, calculated, reported, allowance) {
  if (reported === null || calculated === null) return null;
  sane(calculated, key, true);
  const ratio = sane(reported / calculated, key, true);
  const delta = 100 * (ratio - 1);
  return {
    key,
    calculated,
    reported,
    ratio,
    deltaPct: delta,
    outside: Math.abs(delta) > allowance + 64 * Number.EPSILON * Math.max(100, Math.abs(delta)),
  };
}
function sum(a) {
  let s = 0,
    c = 0;
  for (const x of a) {
    const y = x - c,
      t = s + y;
    c = t - s - y;
    s = t;
  }
  return s;
}
function median(a) {
  check(a.length > 0, '', 'No values to summarize.', '没有可计算的值。');
  const b = a.slice().sort((x, y) => x - y),
    i = b.length >> 1;
  return b.length % 2 ? b[i] : (b[i - 1] + b[i]) / 2;
}
function limits(a) {
  let lo = Infinity,
    hi = -Infinity;
  for (const x of a) {
    if (x < lo) lo = x;
    if (x > hi) hi = x;
  }
  return [lo, hi];
}
module.exports = {
  C,
  U,
  decimal,
  InputError,
  check,
  pick,
  missing,
  number,
  qty,
  factor,
  sane,
  finiteTree,
  tolerance,
  compare,
  sum,
  median,
  limits,
};
