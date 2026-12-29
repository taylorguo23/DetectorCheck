'use strict';
// Entirely synthetic fixtures. No publication, manuscript or instrument data.
const { blank } = require('./engine');
const { csvText } = require('./tables');

function signal(seed) {
  let v = seed;
  return () => {
    v = (Math.imul(1664525, v) + 1013904223) >>> 0;
    return v / 4294967296;
  };
}
function noiseSweep() {
  const rows = [['frequency_Hz', 'ASD_fA_sqrtHz', 'response_A_W', 'reported_D_Jones']];
  const random = signal(414);
  for (let i = 0; i <= 60; i++) {
    const f = 10 ** (i / 15);
    const noise = 17 * Math.sqrt(1 + 85 / f) * (0.9 + random() * 0.2);
    const r = 0.53 / Math.sqrt(1 + (f / 4200) ** 2);
    rows.push([
      +f.toPrecision(5),
      +noise.toPrecision(4),
      +r.toPrecision(4),
      +(((r * 0.05) / (noise * 1e-15)) * (i >= 35 && i <= 41 ? 1.15 : 1)).toPrecision(4),
    ]);
  }
  return csvText(rows);
}
function lightSweep() {
  const rows = [['wavelength_nm', 'response_A_W', 'EQE_percent']];
  for (let nm = 300; nm <= 1100; nm += 20) {
    const r = (0.64 * (nm / 920) ** 1.28) / (1 + Math.exp((nm - 976) / 35));
    rows.push([nm, +r.toPrecision(5), +(((r * 1239.84) / nm) * 100).toPrecision(4)]);
  }
  return csvText(rows);
}
function paired() {
  const random = signal(256);
  const a = Array.from(
    { length: 100 },
    (_, i) => +(14 + 8 * Math.exp(-i / 25) + 0.9 * (random() - 0.5)).toFixed(4)
  );
  const b = a
    .slice(13, 91)
    .reverse()
    .map((x) => +(1.7 * x + 3.1).toFixed(3));
  return csvText([['channel_A', 'channel_B'], ...a.map((v, i) => [v, b[i] ?? ''])]);
}
function mapped() {
  const random = signal(137);
  return csvText([
    ['reference', 'display'],
    ...Array.from({ length: 40 }, (_, i) => {
      const x = Math.floor(1000 * random());
      return [x, Math.floor(x * 2.5 + 4) + (i === 3 || i === 31 ? 10 : 0)];
    }),
  ]);
}
const variations = {
  performance: ['diode'],
  spectrum: ['frequency', 'wavelength'],
  traces: ['residual', 'transform'],
  statistics: ['range', 'histogram', 'count', 'product', 'regression'],
  acquisition: ['fft'],
};
// Keep the original release fixtures separate so its reference checks
// remain reproducible. The preview exercises use only synthetic data.
const exercises = {
  performance: ['missing-noise', 'calibration'],
  spectrum: ['sparse-noise'],
  traces: ['controls'],
  statistics: ['three-devices', 'one-extreme', 'pairings'],
  acquisition: [],
};
const exampleKeys = (mode) => [...variations[mode], ...exercises[mode]];
const cases = {
  calibration: () => ({
    wavelength: '850', area: '0.25', frequency: '1000',
    net: '1.10', power: '2.00', noise: '18', reported_detectivity: '1.65e12',
    uResponsePct: '5', uNoisePct: '4', uAreaPct: '6', uLambdaPct: '0.2', rhoRN: '0.60',
  }),
  'missing-noise': () => ({
    area: '0.25', wavelength: '850', net: '1.10', power: '2.00', noiseMode: 'none',
    reported_response: '0.55', reported_detectivity: '2.17e12',
  }),
  'sparse-noise': () => ({
    density: 'psd', psdUnit: 'pA²/Hz',
    data: 'frequency_Hz,PSD_pA2_Hz\n1,1\n10,0.1\n100,0.01\n1000,0.001',
  }),
  controls: () => {
    const draw = signal(852026);
    const data = csvText([
      ['A', 'B', 'Control_1', 'Control_2', 'Control_3', 'Control_4'],
      ...Array.from({ length: 96 }, () => Array.from({ length: 6 }, () => (1 + draw()).toFixed(7))),
    ]);
    return {
      data, sourceA: 'model', sourceB: 'model', direction: 'both', maxLag: '10',
      span: '12', controlCols: 'C, D, E, F',
    };
  },
  'three-devices': () => ({
    n: '3', minimum: '0.00', maximum: '10.00', mean: '5.00', sd: '6.00',
  }),
  'one-extreme': () => ({
    n: '5', minimum: '8', mean: '10', sd: '0.50', precision: 'exact',
  }),
  pairings: () => ({
    n: '2', model: 'product', precision: 'exact', convention: 'population',
    mx: '1', my: '2', sx: '1', sy: '1', mz: '2.75',
  }),
  diode: () => ({
    wavelength: '850',
    area: '0.25',
    dark: '0.50',
    bias: '-1',
    temperature: '300',
    shunt: '1.0',
    frequency: '1000',
    net: '1.10',
    power: '2.00',
    noise: '18',
    reported_response: '0.55',
    reported_eqe: '80.2',
    reported_nep: '3.27e-14',
    reported_detectivity: '2.17e12',
  }),
  frequency: () => ({ area: '0.25', asdUnit: 'fA/√Hz', auxCol: 'C', claimCol: 'D', data: noiseSweep() }),
  wavelength: () => ({
    sweep: 'wavelength',
    area: '0.5',
    fixedASD: '34',
    crossCol: 'C',
    data: lightSweep(),
  }),
  residual: () => ({
    direction: 'both',
    maxLag: '20',
    radius: '3',
    sourceA: 'model',
    sourceB: 'model',
    data: paired(),
  }),
  transform: () => ({
    method: 'transform',
    gain: '2.5',
    offset: '4',
    roundRule: 'floor',
    digits: '0',
    sourceA: 'model',
    sourceB: 'model',
    data: mapped(),
  }),
  range: () => ({ model: 'range', n: '20', mean: '10.0', minimum: '8.0', maximum: '12.0', sd: '0.25' }),
  histogram: () => ({
    model: 'histogram',
    binLow: '0',
    binHigh: '1.0',
    bins: '5',
    binCounts: '2, 4, 8, 4, 2',
    data: 'efficiency_fraction\n0.1\n0.16\n0.22\n0.31\n0.33\n0.38\n0.39\n0.4\n0.45\n0.49\n0.5\n0.53\n0.58\n0.61\n0.66\n0.67\n0.72\n0.78\n0.89\n1.0',
  }),
  count: () => ({ model: 'count', countType: 'percent', n: '28', stat: '90.0' }),
  product: () => ({
    model: 'product',
    n: '40',
    mx: '2.00',
    my: '3.00',
    sx: '0.10',
    sy: '0.10',
    mz: '6.10',
  }),
  regression: () => ({
    model: 'regression',
    n: '25',
    mse: '0.25',
    rmse: '0.50',
    mae: '0.42',
    targetSD: '1.00',
    r2: '0.90',
  }),
  fft: () => ({
    rate: '10000',
    duration: '3',
    lower: '1',
    upper: '6000',
    samples: '4096',
    overlapSamples: '2048',
    nfft: '8192',
    window: 'hann',
    cutoff: '4500',
    rise: '80',
    rbw: '1.25',
  }),
};
function example(mode, key = variations[mode][0]) {
  if (!exampleKeys(mode).includes(key)) throw Error('Unknown example.');
  const s = blank(mode);
  Object.assign(s.input, cases[key]());
  s.origin = 'demo';
  s.meta.source = 'model';
  return s;
}
function operatingPoints() {
  const header = [
    'label',
    'source',
    'signalMode',
    'wavelength',
    'wavelengthUnit',
    'area',
    'areaUnit',
    'response',
    'responseUnit',
    'net',
    'netUnit',
    'power',
    'powerUnit',
    'noiseMode',
    'noise',
    'noiseUnit',
    'dark',
    'darkUnit',
    'reported_detectivity',
    'reported_detectivityUnit',
    'tolerance',
  ];
  return csvText([
    header,
    [
      'Synthetic UV',
      'model',
      'response',
      310,
      'nm',
      0.03,
      'mm²',
      0.14,
      'A/W',
      '',
      '',
      '',
      '',
      'asd',
      12,
      'fA/√Hz',
      '',
      '',
      '2.02e11',
      'Jones',
      5,
    ],
    [
      'Synthetic visible',
      'model',
      'net',
      540,
      'nm',
      0.01,
      'cm²',
      '',
      '',
      0.33,
      'µA',
      1,
      'µW',
      'asd',
      6,
      'fA/√Hz',
      '',
      '',
      '5.5e12',
      'Jones',
      5,
    ],
    [
      'Synthetic near IR',
      'model',
      'net',
      850,
      'nm',
      0.25,
      'mm²',
      '',
      '',
      1.1,
      'µA',
      2,
      'µW',
      'asd',
      18,
      'fA/√Hz',
      0.5,
      'nA',
      '2.17e12',
      'Jones',
      5,
    ],
    [
      'Synthetic IR estimate',
      'model',
      'response',
      3.5,
      'µm',
      0.1,
      'mm²',
      0.8,
      'A/W',
      '',
      '',
      '',
      '',
      'shot',
      '',
      '',
      1,
      'nA',
      '',
      'Jones',
      5,
    ],
  ]).replace(/\r\n/g, '\n');
}
module.exports = { variations, exercises, exampleKeys, example, operatingPoints };
