'use strict';

// A deliberately small OOXML reader for ordinary data sheets in a browser.
// Read named parts only, never extract files, follow URLs or evaluate formulas.
const { check, InputError } = require('./base');
const { colIndex, csvText, LIMITS } = require('./tables');
const maxFile = 32 * 1024 * 1024;
const xmlLimit = 20 * 1024 * 1024;
const text = new TextDecoder('utf-8', { fatal: true });
function ensure(ok) {
  check(
    ok,
    'data',
    'Unsupported or damaged XLSX file. Use a values-only UTF-8 CSV instead.',
    'XLSX 文件受损或不支持，请改用仅含数值的 UTF-8 CSV。'
  );
}
const crcTable = Array.from({ length: 256 }, (_, x) => {
  for (let i = 0; i < 8; i++) x = (x >>> 1) ^ (x & 1 ? 0xedb88320 : 0);
  return x;
});
function crc32(bytes) {
  let r = 0xffffffff;
  for (const b of bytes) r = (r >>> 8) ^ crcTable[(r ^ b) & 255];
  return ~r >>> 0;
}
async function inflate(data, size) {
  let stream;
  try {
    stream = new DecompressionStream('deflate-raw');
  } catch {
    throw new InputError(
      'data',
      'This browser needs CSV or TSV. Raw DEFLATE support is unavailable.',
      '浏览器缺少解压支持，请改用 CSV 或 TSV。'
    );
  }
  const reader = new Blob([data]).stream().pipeThrough(stream).getReader();
  const result = new Uint8Array(size);
  let position = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      ensure(position + value.length <= size);
      result.set(value, position);
      position += value.length;
    }
    ensure(position === size);
    return result;
  } finally {
    await reader.cancel().catch(() => {});
  }
}
function safePath(path) {
  return (
    path &&
    !/[\\\x00-\x1f:?#]/.test(path) &&
    !path.startsWith('/') &&
    !path.split('/').some((s) => s === '..' || s === '.')
  );
}
function directory(bytes) {
  ensure(bytes instanceof Uint8Array && bytes.byteLength <= maxFile);
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (i) => v.getUint16(i, true),
    u32 = (i) => v.getUint32(i, true);
  let end = bytes.length - 22;
  while (
    end >= Math.max(0, bytes.length - 65557) &&
    (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== bytes.length)
  )
    end--;
  ensure(end >= Math.max(0, bytes.length - 65557) && u16(end + 4) === 0 && u16(end + 6) === 0);
  const count = u16(end + 10),
    offset = u32(end + 16);
  ensure(u16(end + 8) === count && count <= 4096 && offset + u32(end + 12) === end);
  const entries = new Map();
  let cursor = offset;
  for (let i = 0; i < count; i++) {
    const p = cursor;
    ensure(p + 46 <= end && u32(p) === 0x02014b50);
    const size = u32(p + 24),
      packed = u32(p + 20),
      crc = u32(p + 16);
    const len = u16(p + 28),
      local = u32(p + 42),
      method = u16(p + 10);
    cursor += 46 + len + u16(p + 30) + u16(p + 32);
    ensure(cursor <= end && len <= 1024 && local + 30 <= offset && u32(local) === 0x04034b50);
    const name = text.decode(bytes.subarray(p + 46, p + 46 + len));
    ensure(safePath(name) && !entries.has(name) && !/vbaProject\.bin$/i.test(name));
    ensure(
      (u16(p + 8) & 1) === 0 &&
        (u16(local + 6) & 1) === 0 &&
        method === u16(local + 8) &&
        (method === 0 || method === 8)
    );
    const start = local + 30 + u16(local + 26) + u16(local + 28);
    ensure(
      start + packed <= offset &&
        text.decode(bytes.subarray(local + 30, local + 30 + u16(local + 26))) === name
    );
    entries.set(name, { size, packed, crc, start, method });
  }
  ensure(cursor === end);
  return {
    has: (name) => entries.has(name),
    async read(name) {
      const info = entries.get(name);
      ensure(info && info.size <= xmlLimit);
      const { size, packed, crc, start, method } = info;
      const data = bytes.subarray(start, start + packed);
      const raw = method === 0 ? data : await inflate(data, size);
      ensure(raw.length === size && crc32(raw) === crc);
      return text.decode(raw);
    },
  };
}
function xml(raw) {
  ensure(!/<!\s*(?:DOCTYPE|ENTITY)|<\?xml-stylesheet/i.test(raw));
  const doc = new DOMParser().parseFromString(raw, 'application/xml');
  ensure(!doc.doctype && !doc.getElementsByTagNameNS('*', 'parsererror').length);
  return doc.documentElement;
}
function all(root, name) {
  return Array.from(root.getElementsByTagNameNS('*', name));
}
function plain(el) {
  return all(el, 't')
    .filter((x) => x.parentNode.localName !== 'rPh')
    .map((x) => x.textContent)
    .join('')
    .replace(/[\r\n\t]/g, ' ');
}
function sheetTable(doc, strings) {
  const data = all(doc, 'sheetData');
  ensure(data.length === 1);
  const rows = [];
  let characters = 0,
    seen = 0,
    width = 0,
    formulaCount = 0,
    hidden = 0;
  for (const group of all(data[0], 'row')) {
    const isHidden = ['true', '1'].includes(group.getAttribute('hidden'));
    let used = false;
    for (const cell of all(group, 'c')) {
      const typ = cell.getAttribute('t') || 'n';
      const v = all(cell, 'v')[0]?.textContent ?? '';
      let value = '';
      if (all(cell, 'f').length) {
        value = '[formula]';
        formulaCount++;
      } else if (typ === 'inlineStr') value = plain(cell);
      else if (v === '') continue;
      else if (typ === 's') {
        ensure(/^\d+$/.test(v) && +v < strings.length);
        value = strings[+v];
      } else if (typ === 'n' || typ === 'str') value = v.replace(/[\r\n\t]/g, ' ');
      else value = '[non-numeric]';
      const addr = /^([A-Z]{1,3})([1-9]\d*)$/.exec(cell.getAttribute('r') || '');
      ensure(addr);
      const row = Number(addr[2]),
        col = colIndex(addr[1], 'data');
      width = Math.max(width, col + 1);
      check(
        row <= LIMITS.rows &&
          ++seen <= LIMITS.cells &&
          Math.max(row, rows.length) * width <= LIMITS.cells,
        'data',
        'Use a smaller data-only worksheet or a CSV subset.',
        '请使用更小的数值工作表或 CSV 子集。'
      );
      while (rows.length < row) rows.push([]);
      ensure(rows[row - 1][col] === undefined);
      characters += value.length;
      ensure(characters <= LIMITS.characters);
      rows[row - 1][col] = value;
      used = true;
    }
    if (isHidden && used) hidden++;
  }
  check(
    rows.length > 0,
    'data',
    'This sheet is empty. Select another sheet.',
    '此页为空，请换一个工作表。'
  );
  const table = csvText(
    rows.map((row) => Array.from({ length: width }, (_, i) => row[i] ?? '')),
    false
  );
  check(table.length <= LIMITS.characters, 'data', 'Choose a smaller worksheet.', '请选择更小的工作表。');
  return { data: table, formulaCount, hidden, rows: rows.length, cols: width };
}
async function workbook(bytes) {
  const z = directory(bytes);
  const book = xml(await z.read('xl/workbook.xml'));
  const relations = xml(await z.read('xl/_rels/workbook.xml.rels'));
  const targets = new Map();
  for (const r of all(relations, 'Relationship')) {
    if (!r.getAttribute('Type')?.endsWith('/worksheet')) continue;
    const path = r.getAttribute('Target') || '',
      id = r.getAttribute('Id');
    const full = path.startsWith('/') ? path.slice(1) : 'xl/' + path.replace(/^\.\//, '');
    ensure(
      id &&
        !targets.has(id) &&
        !/^external$/i.test(r.getAttribute('TargetMode') || '') &&
        safePath(full) &&
        full.startsWith('xl/worksheets/') &&
        full.endsWith('.xml') &&
        z.has(full)
    );
    targets.set(id, full);
  }
  const sheets = [];
  for (const s of all(book, 'sheet')) {
    const name = s.getAttribute('name'),
      id = Array.from(s.attributes).find((x) => x.localName === 'id')?.value;
    if (!targets.has(id)) continue;
    ensure(name && name.length <= 150);
    sheets.push({
      name,
      path: targets.get(id),
      hidden: !!s.getAttribute('state') && s.getAttribute('state') !== 'visible',
    });
  }
  ensure(sheets.length > 0);
  let strings = null;
  return {
    sheets,
    async read(index) {
      ensure(Number.isInteger(index) && index >= 0 && index < sheets.length);
      if (strings === null) {
        strings = z.has('xl/sharedStrings.xml')
          ? all(xml(await z.read('xl/sharedStrings.xml')), 'si').map(plain)
          : [];
      }
      return sheetTable(xml(await z.read(sheets[index].path)), strings);
    },
  };
}
module.exports = { workbook, directory, crc32, maxFile };
