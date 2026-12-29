'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { InputError } = require('../src/base');
const { csvText, parseTable, suggestFirst, colIndex, colName } = require('../src/tables');
const { spectrum } = require('../src/spectrum');
const { traces } = require('../src/compare');
const { workbook, crc32, directory } = require('../src/workbook');
const { example } = require('../src/examples');
const { run, blank, loadSheet, tidyCSV } = require('../src/engine');
const trace = (extras = {}) => traces({ ...example('traces').input, ...extras });
const map = (data, extra = {}) => traces({ ...example('traces', 'transform').input, data, ...extra });
const sweep = (extra = {}) => spectrum({ ...blank('spectrum').input, data: 'x,y\n1,2\n3,4', ...extra });
const near = (x, y, tol = 1e-12) => assert.ok(Math.abs(x - y) <= tol * Math.abs(y), x + ' != ' + y);
test('CSV, TSV, headers, blanks and explicit failures', () => {
  assert.deepEqual(parseTable('\uFEFF"volts, rms","a""b"\r\n-1, 2\r\n').rows, [
    ['volts, rms', 'a"b'],
    ['-1', '2'],
  ]);
  assert.deepEqual(parseTable('x\ty\n1\t\n3\t4\n').rows, [
    ['x', 'y'],
    ['1', ''],
    ['3', '4'],
  ]);
  for (const bad of [
    '',
    '\n',
    'a,"b',
    'a,"c"f',
    'a,b"',
    'x\u0000y',
    'x,\n'.repeat(20001),
    ','.repeat(512),
  ])
    assert.throws(() => parseTable(bad), InputError);
  for (let i = 0; i < 512; i++) assert.equal(colIndex(colName(i)), i);
  assert.equal(colName(27), 'AB');
  assert.throws(() => colIndex('A0'), InputError);
  assert.equal(csvText([['=1+1', '+1', '@link', -1]]), "'=1+1,'+1,'@link,-1\r\n");
});
test('power density integrates on the linear frequency axis', () => {
  near(sweep().rms, Math.sqrt(20));
  near(sweep({ density: 'psd' }).rms, Math.sqrt(6));
  near(sweep({ density: 'psd', hzUnit: 'kHz', psdUnit: 'pA²/Hz' }).rms, Math.sqrt(6000) * 1e-12);
  near(sweep({ data: 'x,y\n2,4\n8,4\n11,4' }).rms, 12);
  assert.equal(sweep().peakD, null);
  assert.equal(sweep({ fixedR: '1', area: '100' }).peakD.value, 0.5);
});
test('spectral responsivity, EQE, D* and alternative units', () => {
  const values = sweep({
    sweep: 'wavelength',
    data: 'µm,R,EQE\n.5,400,99.19\n1,500,0.1',
    lambdaUnit: 'µm',
    responseUnit: 'mA/W',
    crossCol: 'C',
    fixedASD: '10',
    area: '1',
  });
  assert.equal(values.beyondCross, 1);
  assert.equal(values.worstCross.row, 3);
  near(values.peakD.value, 5e12);
  near(values.peakD.x, 1000);
  const eqe = sweep({
    sweep: 'wavelength',
    optical: 'eqe',
    efficiencyUnit: 'fraction',
    data: 'nm,EQE\n500,1\n650,1.2',
  });
  near(eqe.points[0].response, 500 / 1239.8419843320026);
  assert.ok(eqe.flags.includes('gain'));
  assert.equal(run(example('spectrum')).output.beyondD, 7);
  assert.ok(tidyCSV(example('spectrum')).includes('reported_Dstar_Jones'));
});
test('out of range rows, gaps, nonmonotone axes and inappropriate columns fail', () => {
  for (const data of [
    'x,y\n1,1\n1,2',
    'x,y\n3,2\n1,2',
    'x,y\n1,2\n2,',
    'x,y\n1,1\n2,[formula]',
    'x,y\n1,2\n2,0',
  ])
    assert.throws(() => sweep({ data }), InputError);
  for (const extra of [
    { first: '4' },
    { last: '2' },
    { claimCol: 'B' },
    { auxCol: 'C' },
    { xCol: 'b' },
    { asdUnit: 'Hz' },
  ])
    assert.throws(() => sweep(extra), InputError);
});
test('reversed and truncated affine structure recovers original data row IDs', () => {
  const o = trace();
  assert.equal(o.reversed, true);
  assert.equal(o.lag, -13);
  assert.equal(o.count, 72);
  assert.deepEqual(
    [o.points[0].rowA, o.points.at(-1).rowA, o.points[0].rowB, o.points.at(-1).rowB],
    [18, 89, 76, 5]
  );
  assert.ok(o.residualR > 0.99999 && o.residualR < 1);
  near(o.slope, 1.7, 1e-4);
  near(o.intercept, 3.1, 0.002);
  assert.equal(o.trials, 82);
  assert.equal(o.eligible, o.trials);
});
test('window scan finds an inverted subsection, counts every trial and refuses excess work', () => {
  const x = Array.from({ length: 90 }, (_, i) => Math.sin(i ** 2 * 0.4) + Math.cos(i / 7));
  const data = csvText([
    ['a', 'b'],
    ...x.map((v, i) => [v, i >= 25 && i < 60 ? 17 - 3 * v : Math.sin(i ** 2)]),
  ]);
  const o = trace({ data, direction: 'forward', span: '27', maxLag: '0' });
  assert.equal(o.trials, 58);
  near(o.residualR, -1);
  near(o.slope, -3);
  assert.ok(o.points[0].rowA >= 30 && o.points.at(-1).rowA <= 58);
  assert.throws(
    () => trace({ data: 'a,b\n' + '1,2\n'.repeat(2000), maxLag: '2000', span: '12' }),
    /too large/
  );
});
test('no residual score for affine or constant traces, no imputing interior gaps', () => {
  const data = csvText([['a', 'b'], ...Array.from({ length: 70 }, (_, i) => [i * 0.3, Math.sin(i)])]);
  assert.throws(() => trace({ data }), /No window/);
  assert.throws(() => trace({ data: 'a,b\n' + '1.1,4.2\n'.repeat(100) }), /No window/);
  assert.throws(() => trace({ data: 'a,b\n1,2\n2,\n3,4' }), /B3/);
  assert.throws(() => trace({ data, domain: 'log' }), /positive/);
  assert.throws(() => trace({ data: 'a,b\n' + '1,2\n'.repeat(17) }), /12 interior/);
});
test('a fixed rule uses exact decimal and signed rounding, independent of floating point', () => {
  const o = map('a,b\n.1,.3\n.3,.9\n-.2,-.6\n.1,.30000000000000000001', {
    gain: '3',
    offset: '0',
    roundRule: 'exact',
  });
  assert.equal(o.matches, 3);
  assert.equal(o.longest, 3);
  assert.ok(o.points[3].difference > 0);
  for (const [roundRule, digits, data] of [
    ['significant', '3', '0.001995,0.00200\n-19.95,-20.0\n1055,1060'],
    ['places', '1', '-.35,-.4\n.15,.2\n-1.05,-1.1'],
    ['places', '-2', '150,200\n-50,-100\n140,100'],
    ['floor', '0', '-1.3,-2\n1.3,1\n0,0'],
    ['truncate', '0', '-1.3,-1\n1.3,1\n0,0'],
  ]) {
    const result = map('a,b\n' + data, { gain: '1', offset: '0', roundRule, digits });
    assert.equal(result.matches, 3, roundRule);
  }
});
test('specified shift direction, grid checks and trailing data', () => {
  const v = map('a,b,t,h\n1,4,0,0\n2,6,1,1\n3,9,2,2\n4,11,3,3\n,14,,4', {
    aX: 'C',
    bX: 'D',
    mapLag: '1',
  });
  assert.equal(v.count, 4);
  assert.equal(v.matches, 4);
  assert.ok(v.flags.includes('differentX'));
  assert.equal(v.bestRun.startB, 3);
  assert.throws(() => map('a,b\n1,2\n3,4', { gain: '0' }), InputError);
});
test('untrusted JSON and workbook fields', async () => {
  const state = example('performance');
  const sample = run(state);
  sample.output.values.eqe = 0;
  assert.ok(run(sample).output.values.eqe > 80);
  for (const invalid of [
    { schema: 'wrong' },
    { mode: 'toString' },
    { input: { net: false } },
    { input: JSON.parse('{"__proto__":"x"}') },
    { meta: { label: 'x\nbad' } },
    { origin: 'unknown' },
  ])
    assert.throws(() => loadSheet({ ...state, ...invalid }), InputError);
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  assert.throws(() => directory(new Uint8Array(10)), InputError);
  await assert.rejects(() => workbook(new Uint8Array(30)), InputError);
});

test('constant residual of a smooth quadratic has no numerical correlation score', () => {
  for (const scale of [0.1, 1, 1e9, 1e-16]) {
    const data = csvText([
      ['a', 'b'],
      ...Array.from({ length: 300 }, (_, i) => [scale * i * i, scale * i * i]),
    ]);
    assert.throws(() => trace({ data, maxLag: '0', direction: 'forward' }), /No window/);
  }
});

test('first-row suggestion preserves a headerless numeric record', () => {
  for (const raw of ['1,2\n3,4', '−1e4,0.1\n1,2', 'id,0\nlabel,10', '.01,4e-5\n1,4'])
    assert.equal(suggestFirst(parseTable(raw)), '1');
  assert.equal(suggestFirst(parseTable('nm,ASD\n200,3')), '2');
});
