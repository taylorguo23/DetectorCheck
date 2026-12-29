'use strict';
const { C, check, pick, missing, number, qty, sane, finiteTree, tolerance, compare } = require('./base');
const { uncertainty } = require('./uncertainty');
const optional = { optional: true, positive: true };
const eqePercent = (r, lambda) => ((r * C.h * C.c) / (C.q * lambda)) * 100;
const fromEQE = (percent, lambda) => ((percent / 100) * C.q * lambda) / (C.h * C.c);
const shot = (i) => Math.sqrt(2 * C.q * Math.abs(i));
const thermal = (T, R) => Math.sqrt((4 * C.k * T) / R);
const pole = (seconds) => Math.log(9) / (2 * Math.PI * seconds);
const metrics = (r, noise, area) => ({
  nep: noise == null ? null : sane(noise / r, 'noise', true),
  detectivity: noise == null || area == null ? null : sane((r * Math.sqrt(area)) / noise, 'noise', true),
});
const claimKeys = { response: 'response', eqe: 'efficiency', nep: 'nep', detectivity: 'detectivity' };
function performance(s) {
  const flags = [];
  const tol = tolerance(s);
  const wavelength = qty(s, 'wavelength', 'length', optional);
  const area = qty(s, 'area', 'area', optional);
  const dark = qty(s, 'dark', 'current', { optional: true });
  const temperature = qty(s, 'temperature', 'temp', optional);
  const shunt = qty(s, 'shunt', 'resistance', optional);
  const bias = qty(s, 'bias', 'voltage', { optional: true });
  const frequency = qty(s, 'frequency', 'freq', optional);
  const mode = pick(s.signalMode, ['net', 'total', 'response', 'eqe'], 'signalMode');
  let net = null,
    power = null,
    r,
    irradiance = null,
    overlap = null,
    illuminated = null,
    eqeInput = null;
  if (mode === 'response') r = qty(s, 'response', 'response');
  else if (mode === 'eqe') {
    check(
      wavelength !== null,
      'wavelength',
      'A wavelength is needed to convert EQE.',
      'EQE 换算需要波长。'
    );
    eqeInput = qty(s, 'eqe', 'efficiency');
    r = fromEQE(eqeInput, wavelength);
  } else {
    if (mode === 'total') {
      check(
        dark !== null,
        'dark',
        'Enter the signed dark current to subtract.',
        '请输入带符号的暗电流以便相减。'
      );
      illuminated = qty(s, 'illuminated', 'current', {});
      net = illuminated - dark;
      if (Math.abs(net) < 1e-8 * Math.max(Math.abs(illuminated), Math.abs(dark)))
        flags.push('cancellation');
    } else net = qty(s, 'net', 'current', {});
    check(
      net !== 0 &&
        (mode !== 'total' ||
          Math.abs(net) > 16 * Number.EPSILON * Math.max(Math.abs(illuminated), Math.abs(dark))),
      mode === 'total' ? 'illuminated' : 'net',
      'The net signal must be distinguishable from zero.',
      '本项计算要求净信号非零。'
    );
    if (pick(s.powerMode, ['power', 'irradiance'], 'powerMode') === 'power')
      power = qty(s, 'power', 'power');
    else {
      irradiance = qty(s, 'irradiance', 'irradiance');
      overlap = qty(s, 'overlap', 'area');
      check(
        area === null || overlap <= area * (1 + 1e-12),
        'overlap',
        'Illuminated overlap cannot exceed active area.',
        '受光重叠面积不能大于有效面积。'
      );
      power = irradiance * overlap;
      flags.push('uniform');
    }
    r = Math.abs(net) / power;
  }
  sane(r, 'response', true);
  const shotASD = dark === null ? null : shot(dark);
  const thermalASD = temperature === null || shunt === null ? null : thermal(temperature, shunt);
  const nm = pick(s.noiseMode, ['asd', 'psd', 'rms', 'voltage', 'shot', 'thermal', 'none'], 'noiseMode');
  let noise = null,
    enbw = null,
    transfer = null,
    given = null;
  if (nm === 'asd') noise = given = qty(s, 'noise', 'asd');
  if (nm === 'psd') {
    given = qty(s, 'psd', 'psd');
    noise = Math.sqrt(given);
  }
  if (nm === 'rms') {
    given = qty(s, 'rms', 'current');
    enbw = qty(s, 'enbw', 'freq');
    noise = given / Math.sqrt(enbw);
    flags.push('white');
  }
  if (nm === 'voltage') {
    given = qty(s, 'vnoise', 'voltageASD');
    transfer = qty(s, 'transfer', 'zt');
    noise = given / transfer;
    flags.push('transimpedance');
  }
  if (nm === 'shot') {
    check(
      shotASD !== null && shotASD > 0,
      'dark',
      'Use a nonzero dark current for the Poisson estimate.',
      '散粒噪声估计需要非零暗电流。'
    );
    noise = shotASD;
    flags.push('shotOnly');
  }
  if (nm === 'thermal') {
    check(
      thermalASD !== null,
      temperature === null ? 'temperature' : 'shunt',
      'Enter temperature and differential shunt resistance.',
      '请输入温度和并联微分电阻。'
    );
    noise = thermalASD;
    flags.push('thermalOnly');
  }
  if (nm === 'none') flags.push('noNoise');
  const source =
    nm === 'none'
      ? 'missing'
      : ['shot', 'thermal'].includes(nm)
        ? 'model'
        : nm === 'rms'
          ? 'whiteEstimate'
          : 'supplied';
  if (wavelength === null) flags.push('noWavelength');
  if (area === null) flags.push('noArea');
  if (source === 'supplied' && frequency === null) flags.push('noFrequency');
  const eqe = wavelength === null ? null : eqePercent(r, wavelength);
  if (eqe > 100 * (1 + 1e-12)) flags.push('gain');
  if (
    (source === 'supplied' || source === 'whiteEstimate') &&
    shotASD !== null &&
    noise < shotASD * (1 - 1e-12)
  )
    flags.push('belowShot');
  const values = { response: r, eqe, ...metrics(r, noise, area) };
  const inputMetric = mode === 'response' ? 'response' : mode === 'eqe' ? 'eqe' : null;
  const comparisons = [],
    unavailable = [];
  for (const [key, unit] of Object.entries(claimKeys)) {
    const field = 'reported_' + key;
    if (missing(s[field])) continue;
    const reported = qty(s, field, unit);
    if (key === inputMetric || values[key] === null) {
      unavailable.push({ key, reported, reason: key === inputMetric ? 'input' : 'missing' });
      continue;
    }
    comparisons.push(compare(key, values[key], reported, tol));
  }
  // Invert a reported D* only on the inputs each equation needs. Neither
  // inferred value may enter the forward calculation or count as a check.
  const claim = [...comparisons, ...unavailable].find((x) => x.key === 'detectivity');
  const impliedASD = claim && area !== null
    ? sane((r * Math.sqrt(area)) / claim.reported, 'reported_detectivity', true) : null;
  const impliedArea = claim && noise !== null
    ? sane(((claim.reported * noise) / r) ** 2, 'reported_detectivity', true) : null;
  const state = comparisons.some((x) => x.outside)
    ? 'review'
    : unavailable.length ? 'incomplete' : comparisons.length ? 'within' : 'calculated';
  const shotD = shotASD > 0 ? metrics(r, shotASD, area).detectivity : null;
  const thermalD = thermalASD > 0 ? metrics(r, thermalASD, area).detectivity : null;
  return finiteTree({
    mode,
    source,
    noiseMode: nm,
    values,
    uncertainty: uncertainty(s, values),
    signal: { net, illuminated, power, irradiance, overlap, eqeInput },
    conditions: { dark, area, wavelength, bias, temperature, shunt, frequency },
    noise,
    given,
    enbw,
    transfer,
    shotASD,
    thermalASD,
    shotD,
    thermalD,
    impliedASD,
    impliedArea,
    comparisons,
    unavailable,
    state,
    reportedD: claim?.reported ?? null,
    tolerancePct: tol,
    flags,
  });
}
const windows = {
  rect: 1,
  hann: 1.5,
  hamming: 1 + 0.5 * (0.46 / 0.54) ** 2,
  blackman: 1 + (0.5 ** 2 + 0.08 ** 2) / (2 * 0.42 ** 2),
};
function acquisition(s) {
  const rate = qty(s, 'rate', 'freq'),
    duration = qty(s, 'duration', 'time'),
    upper = qty(s, 'upper', 'freq');
  const seg = number(s.samples, 'samples', { integer: true, min: 8, max: 2 ** 32 });
  const nfft = number(s.nfft, 'nfft', { integer: true, min: seg, max: 2 ** 34 });
  const overlap = number(s.overlapSamples, 'overlapSamples', { integer: true, min: 0, max: seg - 1 });
  const win = pick(s.window, Object.keys(windows), 'window');
  const cutoff = qty(s, 'cutoff', 'freq', optional);
  const rise = qty(s, 'rise', 'time', optional);
  const rbw = qty(s, 'rbw', 'freq', optional);
  const low = qty(s, 'lower', 'freq', optional);
  check(
    low === null || low < upper,
    'lower',
    'Lower frequency must be below the upper frequency.',
    '频率下限必须小于上限。'
  );
  const samples = rate * duration;
  check(
    samples >= 1 - 8 * Number.EPSILON && samples <= 1e12,
    'duration',
    'Use a record with 1 to 10¹² samples.',
    '记录点数范围为 1 至 10¹²。'
  );
  const available =
    Math.abs(Math.round(samples) - samples) < 8 * Number.EPSILON * Math.max(1, samples)
      ? Math.round(samples)
      : Math.floor(samples);
  const step = seg - overlap,
    segments = available < seg ? 0 : Math.floor((available - seg) / step) + 1;
  const nyquist = rate / 2,
    bin = rate / nfft,
    intrinsic = rate / seg,
    enbw = windows[win] * intrinsic;
  const flags = [];
  if (upper > nyquist) flags.push('nyquist');
  if (!segments) flags.push('duration');
  if (nfft > seg) flags.push('padding');
  if (overlap > 0) flags.push('overlapSegments');
  if (rbw !== null && rbw < enbw * (1 - 1e-10)) flags.push('rbw');
  if (low !== null && low < intrinsic * (1 - 1e-10)) flags.push('subcycle');
  if (cutoff !== null && upper > cutoff) flags.push('cutoff');
  if (rise !== null) flags.push('pole');
  const bandwidth = rise === null ? null : pole(rise);
  return finiteTree({
    rate,
    duration,
    upper,
    low,
    seg,
    nfft,
    overlap,
    window: win,
    winFactor: windows[win],
    cutoff,
    rise,
    rbw,
    available,
    segments,
    nyquist,
    bin,
    intrinsic,
    enbw,
    bandwidth,
    recordHz: 1 / duration,
    minimumSeconds: seg / rate,
    flags,
  });
}
module.exports = {
  eqePercent,
  fromEQE,
  shot,
  thermal,
  pole,
  metrics,
  performance,
  acquisition,
  claimKeys,
  windows,
};
