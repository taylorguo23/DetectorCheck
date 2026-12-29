'use strict';
const { check, InputError } = require('./base');
const { parseTable, csvText } = require('./tables');
const { run, blank } = require('./engine');

// A new input record per line, with no carry-over of units or missing values.
// The full, unmodified text remains with the caller. Only user-selected labels
// are emitted. Neutralize formula-like labels in the CSV output.
function batch(data) {
  const grid = parseTable(data);
  const header = grid.rows[0];
  const allowed = new Set([
    'label',
    'reference',
    'conditions',
    'source',
    ...Object.keys(blank('performance').input),
  ]);
  check(
    grid.rows.length >= 2,
    'data',
    'Use a header and at least one data row.',
    '请输入表头和至少一行数据。'
  );
  check(
    new Set(header).size === header.length && header.every((k) => allowed.has(k)),
    'data',
    'Check for empty, duplicate or unknown column names. Use the performance template.',
    '请检查空白、重复或未知列名。请使用性能模板。'
  );
  const rows = [
    [
      'source_row',
      'label',
      'reference',
      'status',
      'detail',
      'noise_basis',
      'response_A_W',
      'EQE_percent',
      'noise_A_sqrtHz',
      'NEP_W_sqrtHz',
      'Dstar_Jones',
      'delta_R_percent',
      'delta_EQE_percent',
      'delta_NEP_percent',
      'delta_Dstar_percent',
      'outside_tolerance',
      'unavailable',
      'flags',
      'implied_noise_A_sqrtHz',
      'implied_area_cm2',
      'u_R_percent',
      'u_EQE_percent',
      'u_NEP_percent',
      'u_Dstar_percent',
    ],
  ];
  const reports = [];
  let invalid = 0;
  for (let i = 1; i < grid.rows.length; i++) {
    const raw = grid.rows[i];
    const sheet = blank('performance');
    try {
      check(
        raw.length === header.length,
        'data',
        'Row length differs from the header.',
        '行长度与表头不一致。'
      );
      for (let j = 0; j < header.length; j++) {
        const key = header[j];
        const target = Object.hasOwn(sheet.input, key) ? sheet.input : sheet.meta;
        if (raw[j] !== '') target[key] = raw[j];
      }
      for (const [j, key] of header.entries()) {
        if (raw[j] !== '' && Object.hasOwn(sheet.input, key + 'Unit')) {
          check(
            !!raw[header.indexOf(key + 'Unit')],
            key + 'Unit',
            'Supply explicit units for each value.',
            '请为每个量填写单位。'
          );
        }
      }
      const result = run(sheet);
      const o = result.output,
        values = o.values;
      const outside = o.comparisons.filter((x) => x.outside).map((x) => x.key);
      const delta = (k) => o.comparisons.find((x) => x.key === k)?.deltaPct;
      const state = o.state;
      rows.push([
        i + 1,
        sheet.meta.label,
        sheet.meta.reference,
        state,
        '',
        o.noiseMode,
        values.response,
        values.eqe,
        o.noise,
        values.nep,
        values.detectivity,
        ...['response', 'eqe', 'nep', 'detectivity'].map(delta),
        outside.join('|'),
        o.unavailable.map((x) => x.key).join('|'),
        o.flags.join('|'),
        o.impliedASD,
        o.impliedArea,
        ...['response', 'eqe', 'nep', 'detectivity'].map((k) => o.uncertainty?.metrics[k]?.relativePct),
      ]);
      reports.push({ row: i + 1, state, result });
    } catch (error) {
      if (!(error instanceof InputError)) throw error;
      invalid++;
      const detail = error.field + ' · ' + error.message;
      const failure = [i + 1, sheet.meta.label, sheet.meta.reference, 'invalid', detail];
      while (failure.length < rows[0].length) failure.push('');
      rows.push(failure);
      reports.push({ row: i + 1, state: 'invalid', field: error.field, detail });
    }
  }
  return { invalid, reports, csv: csvText(rows) };
}
module.exports = { batch };
