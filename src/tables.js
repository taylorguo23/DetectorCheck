'use strict';
const { check, number, missing, InputError } = require('./base');
const LIMITS = { characters: 2400000, rows: 20000, columns: 512, cells: 300000 };
// Strict single-line fields preserve the source row number. No dialect guessing
// beyond one tab or comma delimiter. Quoting protects commas in text headers.
function parseTable(raw, delimiter = 'auto') {
  check(
    typeof raw === 'string' && raw.trim() && raw.length <= LIMITS.characters,
    'data',
    'Enter a table of up to 2.4 million characters.',
    '请提供不超过 240 万字符的表格。'
  );
  check(
    !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(raw),
    'data',
    'Use plain UTF-8 CSV or tab-separated text.',
    '请用 UTF-8 编码的 CSV 或制表符分隔文本。'
  );
  const lines = raw
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split('\n');
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  check(lines.length <= LIMITS.rows, 'data', 'Select at most 20,000 rows.', '最多选择 20,000 行。');
  const sep =
    delimiter === 'auto' ? (lines.slice(0, 12).some((x) => x.includes('\t')) ? '\t' : ',') : delimiter;
  check(sep === ',' || sep === '\t', 'data', 'Use comma or tab separation.', '请用逗号或制表符分隔。');
  let cols = 0,
    count = 0;
  const rows = lines.map((line, i) => {
    const row = [];
    let value = '',
      quoted = false,
      closed = false;
    const bad = () =>
      new InputError(
        'data',
        'Check quotes on row ' + (i + 1) + '. Multiline fields are unsupported.',
        '请检查第 ' + (i + 1) + ' 行引号。不支持多行字段。'
      );
    function add() {
      row.push(value.trim());
      value = '';
      closed = false;
      check(
        row.length <= LIMITS.columns && ++count <= LIMITS.cells,
        'data',
        'Use up to 512 columns and 300,000 cells.',
        '最多 512 列和 30 万个单元格。'
      );
    }
    for (let j = 0; j < line.length; j++) {
      const ch = line[j];
      if (quoted) {
        if (ch === '"') {
          if (line[j + 1] === '"') {
            value += '"';
            j++;
          } else {
            quoted = false;
            closed = true;
          }
        } else value += ch;
      } else if (ch === sep) add();
      else if (closed) {
        if (!/\s/.test(ch)) throw bad();
      } else if (ch === '"') {
        if (value.trim()) throw bad();
        quoted = true;
        value = '';
      } else value += ch;
    }
    if (quoted) throw bad();
    add();
    cols = Math.max(cols, row.length);
    return row;
  });
  return { rows, cols, sep };
}
function colName(index) {
  let s = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26))
    s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}
function colIndex(name, key, max = LIMITS.columns) {
  const v = typeof name === 'string' ? name.trim().toUpperCase() : '';
  check(
    /^[A-Z]{1,3}$/.test(v),
    key,
    'Use a column letter such as A or AB.',
    '请输入列字母，例如 A 或 AB。'
  );
  let i = 0;
  for (const c of v) i = i * 26 + c.charCodeAt(0) - 64;
  check(i <= max, key, 'Column ' + v + ' is outside this table.', '列 ' + v + ' 超出表格范围。');
  return i - 1;
}
function selected(s, required, optional = []) {
  const grid = parseTable(s.data);
  const start = number(s.first, 'first', { integer: true, min: 1, max: grid.rows.length });
  const end = missing(s.last)
    ? grid.rows.length
    : number(s.last, 'last', { integer: true, min: start, max: grid.rows.length });
  const columns = {};
  for (const key of [...required, ...optional]) {
    if (optional.includes(key) && missing(s[key])) continue;
    const i = colIndex(s[key], key, grid.cols);
    check(
      !Object.values(columns).includes(i),
      key,
      'Choose different columns for the selected quantities.',
      '各量请选择不同列。'
    );
    columns[key] = i;
  }
  const rows = [];
  for (let i = start; i <= end; i++) {
    const values = {};
    for (const [key, c] of Object.entries(columns)) values[key] = grid.rows[i - 1][c] ?? '';
    rows.push({ row: i, ...values });
  }
  return { rows, columns };
}
function cell(s, row, field, opts = { positive: true }) {
  try {
    return number(row[field], field, opts);
  } catch (err) {
    if (!(err instanceof InputError)) throw err;
    const id = s[field].trim().toUpperCase() + row.row;
    throw new InputError(field, id + ' · ' + err.message, id + ' · ' + err.zh);
  }
}
function strictX(x, prev, key, r) {
  check(
    prev == null || x > prev,
    key,
    'Row ' + r + ' must have a strictly increasing coordinate. Split duplicates and separate sweeps.',
    '第 ' + r + ' 行横坐标须严格递增。请分开重复点或多次扫描。'
  );
}
function csvText(rows, safe = true) {
  return (
    rows
      .map((row) =>
        row
          .map((value) => {
            let text = String(value ?? '');
            if (safe && typeof value === 'string' && /^[\s\u200B]*[=+@-]/.test(text)) text = "'" + text;
            return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
          })
          .join(',')
      )
      .join('\r\n') + '\r\n'
  );
}
function suggestFirst(grid) {
  // A numeric first row must never be silently discarded as a header.
  // Mixed rows start at 1 for manual inspection. Only a fully textual row
  // with no numeric token suggests skipping one line.
  const values = grid.rows[0].filter((v) => v.trim());
  const numeric = (v) => /^[+−-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(v);
  return grid.rows.length < 2 || !values.length || values.some(numeric) ? '1' : '2';
}
module.exports = {
  parseTable,
  suggestFirst,
  selected,
  cell,
  strictX,
  csvText,
  colName,
  colIndex,
  LIMITS,
};
