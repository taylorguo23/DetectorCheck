'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { number, factor, compare, InputError } = require('../src/base');
const { performance, acquisition, shot, thermal, fromEQE } = require('../src/physics');
const { blank } = require('../src/engine');
const { example } = require('../src/examples');
const point = (a = {}) => performance({ ...example('performance').input, ...a });
const capture = (a) => acquisition({ ...example('acquisition').input, ...a });
function close(a, b, eps = 1e-12) {
  assert.ok(Number.isFinite(a) && Math.abs(a - b) <= eps * Math.max(Math.abs(b), 1e-250), a + ' != ' + b);
}
test('signed scientific notation and blanks', () => {
  assert.equal(number('−.4E+2'), -40);
  assert.equal(number(' ', 'k', { optional: true }), null);
  for (const x of [
    '',
    ' ',
    undefined,
    true,
    null,
    [],
    {},
    '01V',
    '1,000',
    'NaN',
    '2e-999',
    Infinity,
    '=B5',
    '0x2',
    '1e70',
  ])
    assert.throws(() => number(x), InputError);
  for (const x of ['-1', 0]) assert.throws(() => number(x, 'q', { positive: true }), InputError);
  assert.equal(number(0), 0);
});
test('prefixes, area, irradiance and squared units', () => {
  close(factor('irradiance', 'W/m²'), 1e-4);
  close(factor('irradiance', 'mW/mm²'), 0.1);
  close(factor('area', 'um²'), 1e-8);
  close(factor('psd', 'fA²/Hz'), 1e-30);
  close(factor('length', 'μm'), 1e-6);
  for (const x of ['Hz', 'Ω', 'toString', '__proto__', 'UA'])
    assert.throws(() => factor('current', x), InputError);
});
test('reference diode in centimetre-based Jones', () => {
  const o = point();
  close(o.values.response, 0.55);
  close(o.values.eqe, 80.2250695744237);
  close(o.values.nep, 3.2727272727272726e-14);
  close(o.values.detectivity, 1.527777777777778e12);
  close(o.shotASD, Math.sqrt(1.602176634e-28));
  close(o.thermalASD, Math.sqrt(4 * 1.380649e-23 * 300e-9));
  close(o.impliedASD, (0.55 * 0.05) / 2.17e12);
  close(o.impliedArea, ((2.17e12 * 18e-15) / 0.55) ** 2);
  assert.deepEqual(
    o.comparisons.map((c) => c.outside),
    [false, false, false, true]
  );
});
test('optical conversion UV, visible and IR under photoconductive gain', () => {
  for (const wavelength of ['250', '510', '1550', '4500']) {
    const o = point({ signalMode: 'eqe', eqe: '1.5', eqeUnit: 'fraction', wavelength });
    close(o.values.eqe, 150);
    close(o.values.response, (1.5 * Number(wavelength)) / 1239.8419843320026);
    assert.ok(o.flags.includes('gain'));
    assert.equal(o.unavailable[0].reason, 'input');
    close(fromEQE(100, Number(wavelength) * 1e-9), o.values.response / 1.5);
  }
});
test('signed subtraction, irradiance overlap and zero response protection', () => {
  const o = point({
    signalMode: 'total',
    illuminated: '-1.2',
    dark: '-100',
    powerMode: 'irradiance',
    irradiance: '1',
    overlap: '0.2',
  });
  close(o.values.response, 0.55);
  close(o.signal.net, -1.1e-6);
  close(o.signal.power, 2e-6);
  assert.throws(() => point({ powerMode: 'irradiance', irradiance: '1', overlap: '0.5' }), InputError);
  assert.throws(
    () => point({ signalMode: 'total', illuminated: '1', dark: '1', darkUnit: 'µA' }),
    InputError
  );
  assert.throws(() => point({ power: '0' }), InputError);
});
test('PSD, RMS white-noise conversion and transimpedance agree with ASD', () => {
  const ref = point();
  for (const inputs of [
    { noiseMode: 'psd', psd: '324', psdUnit: 'fA²/Hz' },
    { noiseMode: 'rms', rms: '.18', enbw: '100' },
    { noiseMode: 'voltage', vnoise: '18', transfer: '1' },
  ]) {
    close(point(inputs).noise, ref.noise);
    close(point(inputs).values.detectivity, ref.values.detectivity);
  }
  assert.equal(point({ noiseMode: 'rms', rms: '1', enbw: '1' }).source, 'whiteEstimate');
  for (const mode of ['psd', 'rms', 'voltage'])
    assert.throws(() => point({ noiseMode: mode }), InputError);
});
test('model-only D* and unavailable observations never substitute for a measured density', () => {
  const o = point({ noiseMode: 'shot' }),
    p = point({ noiseMode: 'thermal' });
  assert.equal(o.source, 'model');
  close(o.noise, shot(5e-10));
  close(p.noise, thermal(300, 1e9));
  assert.throws(() => point({ noiseMode: 'shot', dark: '0' }), InputError);
  assert.throws(() => point({ noiseMode: 'thermal', temperature: '' }), InputError);
  const sparse = performance({
    ...blank('performance').input,
    signalMode: 'response',
    response: '2',
    noiseMode: 'none',
  });
  assert.deepEqual(sparse.values, { response: 2, eqe: null, nep: null, detectivity: null });
  assert.ok(point({ noise: '1' }).flags.includes('belowShot'));
  assert.equal(point({ noiseMode: 'none' }).unavailable.length, 2);
});
test('tolerance uses reconstruction as denominator and accepts the boundary', () => {
  assert.equal(compare('r', 10, 10.5, 5).outside, false);
  assert.equal(compare('r', 10, 9.5, 5).outside, false);
  assert.equal(compare('r', 10, 9.49, 5).outside, true);
  assert.equal(compare('r', 10, 20, 5).deltaPct, 100);
});
test('periodic window factors, Nyquist, hop and padding', () => {
  const o = capture();
  assert.equal(o.available, 30000);
  assert.equal(o.segments, 13);
  assert.equal(o.nyquist, 5000);
  close(o.bin, 10000 / 8192);
  close(o.enbw, 15000 / 4096);
  assert.ok(
    ['nyquist', 'rbw', 'subcycle', 'padding', 'cutoff', 'overlapSegments'].every((k) =>
      o.flags.includes(k)
    )
  );
  for (const [window, coef] of Object.entries({
    rect: 1,
    hann: 1.5,
    hamming: 1.3628257887517146,
    blackman: 1.7267573696145124,
  })) {
    close(capture({ window }).winFactor, coef);
  }
  close(o.bandwidth, Math.log(9) / (2 * Math.PI * 80e-6));
  assert.equal(capture({ duration: '0.1' }).segments, 0);
  assert.equal(capture({ duration: '0.4096' }).segments, 1);
  assert.equal(capture({ duration: '0.2', rate: '5' }).available, 1);
  for (const bad of [{ samples: '1.5' }, { nfft: '10' }, { overlapSamples: '4096' }, { lower: '6001' }])
    assert.throws(() => capture(bad), InputError);
});
