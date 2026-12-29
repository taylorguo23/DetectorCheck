'use strict';
const { U, check, pick, finiteTree } = require('./base');
const { performance, acquisition } = require('./physics');
const { budgetDefaults } = require('./uncertainty');
const { spectrum } = require('./spectrum');
const { statistics } = require('./stats');
const { traces, sources } = require('./compare');
const { csvText, LIMITS } = require('./tables');

const VERSION = '0.4.0-preview.1';
const SCHEMA = 'detectorcheck.worksheet.v1';
const engines = { performance, spectrum, traces, statistics, acquisition };
const modes = Object.keys(engines);
const units = {
  performance: {
    wavelength: 'nm',
    area: 'mm²',
    dark: 'nA',
    bias: 'V',
    temperature: 'K',
    shunt: 'GΩ',
    frequency: 'Hz',
    response: 'A/W',
    eqe: '%',
    net: 'µA',
    illuminated: 'µA',
    power: 'µW',
    irradiance: 'mW/cm²',
    overlap: 'mm²',
    noise: 'fA/√Hz',
    psd: 'A²/Hz',
    rms: 'pA',
    enbw: 'Hz',
    vnoise: 'nV/√Hz',
    transfer: 'MV/A',
    reported_response: 'A/W',
    reported_eqe: '%',
    reported_nep: 'W/√Hz',
    reported_detectivity: 'Jones',
  },
  spectrum: { area: 'mm²', fixedR: 'A/W', fixedASD: 'fA/√Hz' },
  acquisition: {
    rate: 'Hz',
    duration: 's',
    lower: 'Hz',
    upper: 'Hz',
    cutoff: 'Hz',
    rise: 'µs',
    rbw: 'Hz',
  },
};
const table = { data: '', first: '2', last: '' };
const defaults = {
  performance: { signalMode: 'net', powerMode: 'power', noiseMode: 'asd', tolerance: '5', ...budgetDefaults },
  spectrum: {
    ...table,
    sweep: 'frequency',
    density: 'asd',
    optical: 'response',
    xCol: 'A',
    yCol: 'B',
    auxCol: '',
    claimCol: '',
    crossCol: '',
    hzUnit: 'Hz',
    lambdaUnit: 'nm',
    asdUnit: 'A/√Hz',
    psdUnit: 'A²/Hz',
    responseUnit: 'A/W',
    efficiencyUnit: '%',
    tolerance: '5',
  },
  traces: {
    ...table,
    aCol: 'A',
    bCol: 'B',
    aX: '',
    bX: '',
    sourceA: 'unknown',
    sourceB: 'unknown',
    controlCols: '',
    method: 'residual',
    domain: 'linear',
    direction: 'forward',
    maxLag: '0',
    radius: '3',
    span: '',
    mapLag: '0',
    gain: '',
    offset: '0',
    roundRule: 'exact',
    digits: '3',
  },
  statistics: {
    ...table,
    rawCol: 'A',
    binLow: '',
    binHigh: '',
    bins: '',
    binCounts: '',
    model: 'range',
    precision: 'rounded',
    convention: 'sample',
    countType: 'percent',
    n: '',
    stat: '',
    mean: '',
    sd: '',
    minimum: '',
    maximum: '',
    mx: '',
    my: '',
    mz: '',
    sx: '',
    sy: '',
    r2: '',
    targetSD: '',
    mse: '',
    rmse: '',
    mae: '',
  },
  acquisition: { window: 'hann', samples: '', nfft: '', overlapSamples: '0' },
};
for (const [mode, fields] of Object.entries(units)) {
  for (const [name, unit] of Object.entries(fields)) {
    defaults[mode][name] = '';
    defaults[mode][name + 'Unit'] = unit;
  }
}
const metaDefaults = {
  label: '',
  reference: '',
  conditions: '',
  notes: '',
  source: 'unknown',
  file: '',
  sheet: '',
  digest: '',
  edited: '',
};
function blank(mode) {
  pick(mode, modes, 'mode');
  return {
    schema: SCHEMA,
    mode,
    origin: 'local',
    meta: { ...metaDefaults },
    input: { ...defaults[mode] },
  };
}
function checkKeys(fields, template, meta = false) {
  check(
    fields && typeof fields === 'object' && !Array.isArray(fields),
    '',
    'Expected a field object.',
    '应为字段对象。'
  );
  const out = { ...template };
  for (const [key, v] of Object.entries(fields)) {
    check(
      Object.hasOwn(template, key),
      '',
      'Unknown worksheet field. Check the file version.',
      '工作表中有未识别的字段，请检查文件版本。'
    );
    const limit =
      key === 'data'
        ? LIMITS.characters
        : key === 'notes' || key === 'binCounts'
          ? 4000
          : meta
            ? 400
            : 80;
    check(
      typeof v === 'string' && v.length <= limit && !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(v),
      key,
      'Fields must be plain text within the size limits.',
      '字段必须为长度限制内的纯文本。'
    );
    if (!['data', 'notes', 'binCounts'].includes(key))
      check(!/[\n\r\t]/.test(v), key, 'Use a single line of text.', '请使用单行文本。');
    out[key] = v;
  }
  return out;
}
// Store raw string fields, including trailing decimal zeros and unused settings.
// Always recompute from the raw fields. Saved outputs are for inspection only.
const options = {
  signalMode: ['net', 'total', 'response', 'eqe'],
  powerMode: ['power', 'irradiance'],
  noiseMode: ['asd', 'psd', 'rms', 'voltage', 'shot', 'thermal', 'none'],
  density: ['asd', 'psd'],
  sweep: ['frequency', 'wavelength'],
  optical: ['response', 'eqe'],
  sourceA: sources,
  sourceB: sources,
  domain: ['linear', 'log'],
  method: ['transform', 'residual'],
  direction: ['forward', 'reverse', 'both'],
  roundRule: ['exact', 'significant', 'places', 'floor', 'truncate'],
  model: ['range', 'histogram', 'count', 'product', 'regression'],
  precision: ['rounded', 'exact'],
  convention: ['sample', 'population'],
  countType: ['percent', 'mean'],
  window: ['rect', 'hann', 'hamming', 'blackman'],
};
const unitGroups = new Map();
for (const group of Object.values(U)) {
  for (const unit of Object.keys(group)) unitGroups.set(unit, Object.keys(group));
}
function normalizeInput(given, template) {
  const input = checkKeys(given, template);
  // Always display exactly the unit used by the engine, including aliases
  // from hand-written JSON such as uA and Greek mu.
  for (const key of Object.keys(input)) {
    if (key.endsWith('Unit')) {
      input[key] = input[key].trim().replace(/[uμ]/g, 'µ');
      pick(input[key], unitGroups.get(template[key]), key);
    }
    if (Object.hasOwn(options, key)) pick(input[key], options[key], key);
  }
  check(
    input.method !== 'transform' || input.direction !== 'both',
    'direction',
    'Use a single direction for a specified rule.',
    '指定变换只能使用单一方向。'
  );
  return input;
}
function loadSheet(sheet) {
  check(
    sheet?.schema === SCHEMA,
    '',
    'Open a DetectorCheck v1 worksheet in JSON format.',
    '请打开 DetectorCheck v1 JSON 工作表。'
  );
  const mode = pick(sheet.mode, modes, 'mode');
  const origin = pick(sheet.origin ?? 'local', ['local', 'demo', 'adapted'], 'origin');
  const meta = checkKeys(sheet.meta ?? {}, metaDefaults, true);
  pick(meta.source, sources, 'source');
  return { schema: SCHEMA, mode, origin, meta, input: normalizeInput(sheet.input, defaults[mode]) };
}
function run(sheet) {
  const state = loadSheet(sheet);
  const output = finiteTree(engines[state.mode](state.input));
  return { ...state, version: VERSION, output };
}
const outputUnits = { response: 'A/W', eqe: '%', nep: 'W/√Hz', detectivity: 'Jones' };
function tidyCSV(sheet) {
  const result = run(sheet);
  const { mode, origin, output: o } = result;
  let rows = [];
  if (mode === 'spectrum') {
    const headers = [
      'source_row',
      'x_' + o.xUnit,
      'noise_A_sqrtHz',
      'response_A_W',
      'eqe_percent',
      'nep_W_sqrtHz',
      'Dstar_Jones',
      'reported_Dstar_Jones',
      'delta_Dstar_percent',
      'outside_Dstar_tolerance',
      o.sourceQuantity === 'efficiency' ? 'reported_response_A_W' : 'reported_eqe_percent',
      'delta_cross_percent',
      'outside_cross_tolerance',
      ...(o.sweep === 'frequency'
        ? ['interval_from_row', 'interval_linear_PSD_A2', 'interval_power_law_PSD_A2'] : []),
    ];
    rows = [
      headers,
      ...o.points.map((p) => [
        p.row,
        p.x,
        p.noise,
        p.response,
        p.eqe,
        p.nep,
        p.detectivity,
        p.reportedD,
        p.deltaD,
        p.outsideD,
        p.reportedCross,
        p.deltaCross,
        p.outsideCross,
        ...(o.sweep === 'frequency' ? [p.intervalFromRow, p.linearPower, p.powerLawPower] : []),
      ]),
    ];
  } else if (mode === 'traces') {
    rows = [Object.keys(o.points[0]), ...o.points.map((p) => Object.values(p))];
  } else if (mode === 'statistics' && o.model === 'histogram') {
    rows = [Object.keys(o.bins[0]), ...o.bins.map((b) => Object.values(b))];
  } else if (mode === 'performance') {
    rows = [
      [
        'quantity',
        'unit',
        'noise_basis',
        'calculated',
        'reported',
        'delta_percent',
        'outside_tolerance',
        'check',
        'overall_status',
        'implied_noise_A_sqrtHz',
        'implied_area_cm2',
        'standard_uncertainty',
        'relative_standard_uncertainty_percent',
        'independent_uncertainty_percent',
      ],
    ];
    for (const [key, value] of Object.entries(o.values)) {
      const c = o.comparisons.find((t) => t.key === key),
        u = o.unavailable.find((t) => t.key === key);
      rows.push([
        key,
        outputUnits[key],
        o.noiseMode,
        value,
        c?.reported ?? u?.reported,
        c?.deltaPct,
        c?.outside,
        c ? 'compared' : (u?.reason ?? ''),
        o.state,
        key === 'detectivity' ? o.impliedASD : null,
        key === 'detectivity' ? o.impliedArea : null,
        o.uncertainty?.metrics[key]?.absolute,
        o.uncertainty?.metrics[key]?.relativePct,
        o.uncertainty?.metrics[key]?.independentPct,
      ]);
    }
  } else {
    rows = [['property', 'value']];
    function add(key, v) {
      if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) add(key + '.' + k, x);
      else rows.push([key, v]);
    }
    for (const [k, v] of Object.entries(o)) add(k, v);
  }
  return csvText(rows.map((r, i) => [i ? mode : 'mode', i ? origin : 'origin', ...r]));
}
module.exports = {
  VERSION,
  SCHEMA,
  defaults,
  metaDefaults,
  modes,
  blank,
  loadSheet,
  run,
  tidyCSV,
  outputUnits,
};
