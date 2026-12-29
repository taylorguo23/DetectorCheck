'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { example, exercises } = require('../src/examples');
const { run, tidyCSV } = require('../src/engine');
const { parseTable, csvText } = require('../src/tables');
const { batch } = require('../src/batch');
const { results } = require('../src/results');
const { setLanguage } = require('../src/view');

function derive(m, k, fields = {}) {
  const sheet = example(m, k);
  Object.assign(sheet.input, fields);
  return sheet;
}
const check = (m, k, f) => run(derive(m, k, f)).output;
const missing = (f) => check('performance', 'missing-noise', f);
const range = (f) => check('statistics', 'three-devices', f);
const pair = (f) => check('statistics', 'pairings', f);
const spec = (f) => check('spectrum', 'sparse-noise', f);
const traces = (f) => check('traces', 'controls', f);
function close(a, b, tolerance = 1e-12) {
  assert.ok(Math.abs(a - b) <= tolerance * Math.abs(b), a + ' vs ' + b);
}

test('an incomplete D* cannot pass on the strength of a correct R', () => {
  const o = missing();
  assert.equal(o.state, 'incomplete');
  assert.equal(o.noise, null);
  assert.equal(o.values.detectivity, null);
  assert.equal(o.impliedArea, null);
  assert.equal(o.comparisons.length, 1);
  assert.equal(o.unavailable[0].key, 'detectivity');
  close(o.impliedASD, .55 * .05 / 2.17e12);
  const html = results(run(example('performance', 'missing-noise'))).html;
  assert.match(html, /Incomplete/);
  assert.doesNotMatch(html, /Within tolerance/);
  assert.match(html, /D\* remains unverified/);
  const data = ['signalMode,net,netUnit,power,powerUnit,area,areaUnit,noiseMode,reported_response,reported_responseUnit,reported_detectivity,reported_detectivityUnit',
    'net,1.1,µA,2,µW,0.25,mm²,none,0.55,A/W,2.17e12,Jones'].join('\n');
  const b = batch(data);
  assert.equal(b.reports[0].state, o.state);
  assert.equal(b.reports[0].result.output.impliedASD, o.impliedASD);
  for (const csv of [b.csv, tidyCSV(example('performance', 'missing-noise'))]) {
    assert.match(csv, /implied_noise_A_sqrtHz/);
    assert.match(csv, /incomplete/);
    assert.match(csv, /1\.2672811/);
  }
});
test('performance state prioritizes deviations, then missing or reused evidence', () => {
  assert.equal(missing({ reported_response: '.25' }).state, 'review');
  assert.equal(missing({ noiseMode: 'asd', noise: '12.67' }).state, 'within');
  assert.equal(missing({ reported_response: '', reported_detectivity: '' }).state, 'calculated');
  const reuse = missing({ signalMode: 'response', response: '.55', reported_detectivity: '' });
  assert.equal(reuse.state, 'incomplete');
  assert.equal(reuse.unavailable[0].reason, 'input');
  assert.equal(reuse.impliedASD, null);
  const neither = missing({ area: '' });
  assert.equal(neither.impliedASD, null);
  assert.equal(neither.impliedArea, null);
  const needArea = missing({ area: '', noiseMode: 'asd', noise: '10' });
  assert.equal(needArea.impliedASD, null);
  close(needArea.impliedArea, (2.17e12 * 1e-14 / .55) ** 2);
  assert.equal(needArea.values.detectivity, null);
});
test('effective uncertainties allow shared calibration and retain the numerical tolerance', () => {
  const cal = (f) => check('performance', 'calibration', f);
  const q = cal(), m = q.uncertainty.metrics;
  close(m.response.absolute, .0275);
  close(m.eqe.relativePct, Math.hypot(5, .2));
  close(m.nep.relativePct, Math.sqrt(17));
  close(m.detectivity.relativePct, Math.sqrt(26));
  close(m.detectivity.independentPct, Math.sqrt(50));
  close(m.detectivity.absolute, q.values.detectivity * Math.sqrt(26) / 100);
  assert.equal(cal({ rhoRN: '0' }).state, q.state);
  assert.deepEqual(cal({ rhoRN: '-.6' }).comparisons, q.comparisons);
  close(cal({ rhoRN: '-.6' }).uncertainty.metrics.detectivity.relativePct, Math.sqrt(74));
  close(cal({ rhoRA: '-.8' }).uncertainty.metrics.detectivity.relativePct, Math.sqrt(2));
  const linked = cal({ uNoisePct: '5', rhoRN: '1' }).uncertainty.metrics;
  assert.equal(linked.nep.relativePct, 0);
  assert.equal(linked.detectivity.relativePct, 3);
  const area = cal({ rhoRN: '0', rhoRA: '-1', uNoisePct: '0', uAreaPct: '10' });
  assert.equal(area.uncertainty.metrics.detectivity.relativePct, 0);
  assert.equal(tidyCSV(example('performance', 'calibration')).includes('standard_uncertainty'), true);
});
test('uncertainty stays conditional, respects missing terms and counts wavelength once', () => {
  const cal = (f) => check('performance', 'calibration', f).uncertainty.metrics;
  assert.equal(missing().uncertainty, null);
  const partial = cal({ uAreaPct: '', uLambdaPct: '' });
  assert.equal(partial.detectivity, null);
  assert.equal(partial.eqe, null);
  assert.ok(partial.response && partial.nep);
  const zero = cal({ uAreaPct: '0', uLambdaPct: '0' });
  close(zero.nep.relativePct, zero.detectivity.relativePct);
  close(zero.eqe.relativePct, 5);
  const noNoise = cal({ noiseMode: 'none' });
  assert.equal(noNoise.nep, null);
  assert.equal(noNoise.detectivity, null);
  const e = cal({ signalMode: 'eqe', eqe: '40', uEqePct: '3', uLambdaPct: '4' });
  close(e.eqe.relativePct, 3);
  close(e.eqe.absolute, 1.2);
  close(e.response.relativePct, 5);
  close(e.nep.relativePct, Math.sqrt(41));
  close(e.detectivity.relativePct, Math.sqrt(50));
  const noLambda = cal({ signalMode: 'eqe', eqe: '40', uEqePct: '3', uLambdaPct: '' });
  assert.equal(noLambda.response, null);
  assert.equal(noLambda.detectivity, null);
  assert.ok(noLambda.eqe);
  const data = 'signalMode,response,responseUnit,noiseMode,noise,noiseUnit,area,areaUnit,uResponsePct,uNoisePct,uAreaPct,rhoRN\n' +
    'response,0.55,A/W,asd,18,fA/√Hz,0.25,mm²,5,4,6,0.6';
  const b = batch(data);
  assert.equal(b.invalid, 0);
  close(b.reports[0].result.output.uncertainty.metrics.detectivity.relativePct, Math.sqrt(26));
  close(Number(parseTable(b.csv).rows[1].at(-1)), Math.sqrt(26));
});
test('reject impossible covariance and invalid standard uncertainties', () => {
  for (const f of [{ rhoRN: '-1.2' }, { rhoRA: '.81' }, { uAreaPct: '-1' }, { uLambdaPct: 'NaN' },
    { uNoisePct: '' }, { uResponsePct: '0' }, { rhoRA: '1', rhoRN: '-1' }])
    assert.throws(() => check('performance', 'calibration', f), { name: 'InputError' });
});
test('rounded finite-n range rejects an unattainable spread and retains valid ties', () => {
  const o = range();
  assert.ok(o.conflict && o.outside);
  close(o.jointSDBounds[1], Math.hypot(-5.01, 0.01, 5) / Math.sqrt(2));
  close(o.jointSDBounds[0], 4.995);
  assert.deepEqual(o.jointSDBounds, o.interpretations.sample.bounds);
  close(o.sdBounds[0], 4.99);
  close(o.sdBounds[1], Math.sqrt(3 / 2) * 5.005);
  assert.equal(range({ sd: '4.992' }).conflict, true);
  assert.equal(range({ sd: '4.995' }).conflict, false);
  assert.equal(range({ sd: '5.00' }).conflict, false);
  assert.equal(range({ sd: '5.01' }).conflict, false); // printed interval reaches 5.005.
  assert.equal(range({ sd: '5.02' }).conflict, true);
  assert.equal(range({ mean: '9.00' }).reason, 'mean');
  assert.equal(range({ n: '2', sd: '7.07' }).conflict, false);
  assert.equal(range({ n: '2', sd: '4.00' }).conflict, true);
  const two = range({ n: '2', sd: '5.00', convention: 'population' });
  close(two.jointSDBounds[0], 4.995);
  close(two.jointSDBounds[1], 5.005);
  // At mean 1.955, the remaining observations equal (4*1.955 - 7.95)/3.
  const edge = range({ n: '4', minimum: '0.0', maximum: '8.0', mean: '1.95', sd: '4.00' });
  close(edge.jointSDBounds[0], (7.95 - 1.955) * 2 / 3);
  assert.equal(edge.conflict, false);
  const touching = range({ minimum: '1', maximum: '2', mean: '1.5', sd: '0.00' });
  assert.equal(touching.jointSDBounds[0], 0);
  assert.equal(touching.conflict, false);
  assert.equal(range({ n: '10000000', sd: '5.00' }).conflict, false);
  assert.equal(range({ n: '4', sd: '5.77' }).conflict, false);
  assert.equal(range({ sd: '0', mean: '2', minimum: '2', maximum: '2' }).conflict, false);
  assert.throws(() => range({ minimum: '14' }), /maximum/);
  const shifted = range({ minimum: '1000000000000000000.00', maximum: '1000000000000000010.00',
    mean: '1000000000000000005.00' });
  assert.deepEqual(shifted.sdBounds, o.sdBounds);
  assert.deepEqual(shifted.jointSDBounds, o.jointSDBounds);
  const large = { minimum: '1000000000000', maximum: '1000000000010',
    n: '2', mean: '1000000000005.5', precision: 'exact', sd: '5', convention: 'population' };
  assert.equal(range(large).reason, 'mean');
  assert.equal(range({ ...large, mean: '1000000000005' }).conflict, false);
  assert.equal(range({ ...large, minimum: '9e20', mean: '900000000000000000001',
    maximum: '9e20', sd: '0' }).reason, 'mean');
});
test('one observed extreme bounds dispersion and separates sample SD, population SD and SEM', () => {
  const o = check('statistics', 'one-extreme');
  assert.equal(o.conflict, true);
  assert.equal(o.interpretations.sample.outside, true);
  assert.equal(o.interpretations.population.outside, true);
  assert.equal(o.interpretations.sem.outside, false);
  close(o.interpretations.sem.bounds[0], .5);
  close(o.interpretations.sample.bounds[0], Math.sqrt(1.25));
  assert.deepEqual(o.meanBounds, [8, null]);
  const mirror = check('statistics', 'one-extreme', { maximum: '-8', mean: '-10', minimum: '' });
  assert.deepEqual(mirror.meanBounds, [null, -8]);
  assert.deepEqual(mirror.interpretations, o.interpretations);
  assert.equal(check('statistics', 'one-extreme', { sd: '1', convention: 'population' }).conflict, false);
  assert.equal(check('statistics', 'one-extreme', { sd: '10' }).conflict, true);
  assert.equal(check('statistics', 'one-extreme', { mean: '7.999' }).reason, 'mean');
  assert.equal(range({ minimum: '', mean: '10.00', sd: '0.00' }).conflict, false);
  assert.throws(() => range({ minimum: '', maximum: '' }), /extreme/);
});
test('two paired devices cannot realize arbitrary intermediate covariance', () => {
  const o = pair();
  assert.equal(o.outside, false); // Cauchy envelope is only necessary.
  assert.equal(o.conflict, true);
  assert.deepEqual(o.pairing.opposite, [1, 1]);
  assert.deepEqual(o.pairing.same, [3, 3]);
  for (const mz of ['1', '3']) assert.equal(pair({ mz }).conflict, false);
  assert.equal(pair({ sx: '0', mz: '2' }).conflict, false);
  assert.equal(pair({ mz: '2.5', convention: 'sample' }).conflict, false);
  assert.equal(pair({ n: '3' }).conflict, false);
  const rounded = { precision: 'rounded', mx: '1.00', my: '2.00', sx: '1.00', sy: '1.00' };
  assert.equal(pair(rounded).conflict, true);
  assert.equal(pair({ ...rounded, mz: '2.99' }).conflict, false);
  assert.equal(pair({ ...rounded, mz: '-3' }).outside, true);
  assert.match(tidyCSV(example('statistics', 'pairings')), /conflict,true/);
});
test('power-law integration covers inverse, white, rising and steep PSDs without extrapolation', () => {
  const o = spec();
  close(o.rms, Math.sqrt(14.85) * 1e-12);
  close(o.interpolation.powerLawRMS, Math.sqrt(Math.log(1000)) * 1e-12);
  close(o.interpolation.deltaPct, 100 * (Math.sqrt(Math.log(1000) / 14.85) - 1));
  const tests = [
    ['2,4\n3,4\n11,4', 36], ['1,1\n4,16', 21], ['1,1\n2,0.25', 0.5],
    ['1,1\n1.000001,1', 1.000001 - 1],
  ];
  for (const [rows, expected] of tests) {
    const q = spec({ data: 'f,p\n' + rows });
    close(q.interpolation.powerLawRMS, Math.sqrt(expected) * 1e-12);
  }
  assert.equal(spec({ data: 'f,p\n1,1\n2,1' }).interpolation.mostSensitive, null);
  const asd = spec({ density: 'asd', asdUnit: 'pA/√Hz', data: 'f,a\n1,1\n4,4' });
  close(asd.interpolation.powerLawRMS, Math.sqrt(21) * 1e-12);
  const { rows } = parseTable(tidyCSV(example('spectrum', 'sparse-noise')));
  assert.deepEqual(rows.map((r) => r.at(-3)), ['interval_from_row', '', '2', '3', '4']);
  close(rows.slice(2).reduce((a, r) => a + Number(r.at(-1)), 0), Math.log(1000) * 1e-24);
  assert.equal(check('spectrum', 'wavelength').interpolation, null);
  assert.doesNotMatch(tidyCSV(example('spectrum', 'wavelength')), /power_law/);
});
test('each control replaces B with identical direction, lag and span, preserving row numbers', () => {
  const o = traces();
  assert.equal(o.trials, 3098);
  const fixed = traces({ last: '19', maxLag: '0', direction: 'forward', controlCols: '' });
  assert.equal(o.referenceWindow.residualR, fixed.residualR);
  assert.deepEqual(o.referenceWindow.rowsA, [5, 16]);
  assert.deepEqual(o.referenceWindow.rowsB, [5, 16]);
  const reversed = traces({ direction: 'reverse' });
  assert.equal(reversed.referenceWindow.reversed, true);
  assert.deepEqual(reversed.referenceWindow.rowsB, [94, 83]);
  assert.equal(o.controls.totalTrials, o.trials * 5);
  assert.equal(o.controls.totalPairs, o.comparedPairs * 5);
  assert.equal(o.controls.comparable, 4);
  assert.equal(o.controls.reaching, 4);
  for (const row of o.controls.rows) {
    const manual = traces({ bCol: row.column, controlCols: '' });
    for (const key of ['residualR', 'lag', 'reversed', 'count', 'eligible', 'trials'])
      assert.equal(row[key], manual[key]);
    assert.deepEqual(row.rowsA, [manual.points[0].rowA, manual.points.at(-1).rowA]);
    assert.deepEqual(row.rowsControl, [manual.points[0].rowB, manual.points.at(-1).rowB]);
    assert.equal(row.status, 'matched');
  }
  assert.equal(check('traces', 'transform', { controlCols: 'Q' }).controls, undefined);
});
test('flat or differently eligible control windows are displayed and excluded', () => {
  const { rows } = parseTable(example('traces', 'controls').input.data);
  const data = csvText([['a', 'b', 'copy', 'flat', 'partial'],
    ...rows.slice(1).map(([a, b, c], i) => [a, b, Number(a) * 3 + 2, 0, i < 36 ? 1 : c])]);
  const { controls } = traces({ data, controlCols: 'c，D, E' });
  assert.equal(controls.comparable, 1);
  assert.equal(controls.reaching, 1);
  close(controls.rows[0].residualR, 1);
  assert.equal(controls.rows[1].status, 'flat');
  assert.equal(controls.rows[2].status, 'differentWindows');
  assert.equal(controls.rows[2].reaches, null);
  const none = traces({ data, controlCols: 'D' });
  assert.equal(none.controls.comparable, 0);
  assert.equal(none.controls.rows[0].residualR, null);
  const leadingFlat = traces({ data, bCol: 'E', controlCols: '' });
  assert.equal(leadingFlat.referenceWindow.residualR, null);
  assert.deepEqual(leadingFlat.referenceWindow.rowsB, [5, 16]);
});
test('control columns reject reused, missing, nonnumeric and excessive inputs', () => {
  for (const controlCols of ['C,C', 'B', 'A', 'G', 'C,,D', 'C,D,E,F,G,H,I,J,K'])
    assert.throws(() => traces({ controlCols }), { field: 'controlCols' });
  const { rows } = parseTable(example('traces', 'controls').input.data);
  rows.at(-1)[2] = '';
  assert.throws(() => traces({ data: csvText(rows) }), /same rows/);
  rows[7][2] = '=1+1';
  assert.throws(() => traces({ data: csvText(rows) }), { field: 'controlCols' });
  const data = csvText([rows[0], ...Array.from({ length: 1000 }, () => rows[1])]);
  assert.throws(() => traces({ data, maxLag: '40', controlCols: 'C' }), /combined search/);
});
test('preview fixtures round-trip in both languages without stale output or non-finite text', () => {
  try {
    for (const [m, ks] of Object.entries(exercises)) for (const k of ks) {
      const load = (ext) => fs.readFileSync(path.join(__dirname, '..', 'examples', k + ext), 'utf8');
      const s = example(m, k);
      assert.deepEqual(JSON.parse(load('.json')), s);
      if (s.input.data) assert.deepEqual(parseTable(load('.csv')).rows, parseTable(s.input.data).rows);
      const a = run(s);
      assert.deepEqual(run(JSON.parse(JSON.stringify({ ...a, output: { forged: true } }))), a);
      for (const lang of [false, true]) {
        setLanguage(lang);
        const rendered = results(a).html;
        assert.doesNotMatch(rendered, /undefined|NaN|Infinity|\[object Object\]/);
        if (lang) assert.match(rendered, /[\u4e00-\u9fff]/);
      }
    }
  } finally { setLanguage(false); }
});
