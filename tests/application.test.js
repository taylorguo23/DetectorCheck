'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execute } = require('../cli/check');
const { build } = require('../tools/build');
const { examples } = require('../tools/examples');
const { blank, run, tidyCSV, loadSheet, VERSION } = require('../src/engine');
const { batch } = require('../src/batch');
const { form } = require('../src/forms');
const { flagText } = require('../src/notes');
const { setLanguage } = require('../src/view');
const { results } = require('../src/results');
const { draw } = require('../src/plots');
const { parseTable } = require('../src/tables');
const { example, variations, operatingPoints } = require('../src/examples');
const { InputError } = require('../src/base');
const local = (...args) => path.resolve(__dirname, '..', ...args);

test('deterministic standalone build with a valid CSP hash and no remote resources', () => {
  const html = build();
  assert.equal(html, build());
  const script = html.match(/<script>([\s\S]+?)<\/script>/)[1];
  const expected = createHash('sha256').update(script).digest('base64');
  assert.ok(html.includes("script-src 'sha256-" + expected + "'"));
  assert.ok(html.includes("connect-src 'none'"));
  assert.doesNotMatch(html, /<(?:script|link|img|iframe|object)\b[^>]*\s(?:src|href)\s*=/i);
  assert.doesNotMatch(
    script,
    /\b(fetch|XMLHttpRequest|WebSocket|EventSource|localStorage|indexedDB|eval)\s*[.(]/
  );
  assert.equal(JSON.parse(readFileSync(local('package.json'), 'utf8')).version, VERSION);
});
test('the downloadable HTML is the exact standalone build', () => {
  assert.equal(readFileSync(local('dist', 'DetectorCheck.html'), 'utf8'), build(),
    'Rebuild the offline app with node tools/build.js');
});
test('shipped synthetic fixtures match the generators', () => {
  for (const [key, s] of Object.entries(examples())) {
    assert.equal(readFileSync(local('examples', key), 'utf8').replace(/\r\n/g, '\n'), s, key);
  }
});
test('every worksheet replays in two languages with valid plots and rectangular CSV', () => {
  let n = 0;
  for (const [mode, names] of Object.entries(variations))
    for (const name of names) {
      const state = example(mode, name),
        result = run(state);
      assert.deepEqual(loadSheet(result), state);
      assert.deepEqual(run(JSON.parse(JSON.stringify(result))), result);
      const grid = parseTable(tidyCSV(result));
      assert.ok(grid.rows.every((row) => row.length === grid.cols));
      for (const zh of [false, true]) {
        setLanguage(zh);
        const fields = form(state);
        for (const flag of result.output.flags || []) assert.ok(flagText(flag));
        const { html, plots } = results(result, {}, zh);
        assert.doesNotMatch(fields.html + html, /undefined|NaN|Infinity/);
        for (const spec of plots) {
          const svg = draw(spec, false, true).svg;
          assert.match(svg, /DetectorCheck/);
          assert.doesNotMatch(svg, /undefined|NaN|Infinity|<script/);
        }
      }
      n++;
    }
  setLanguage(false);
  assert.equal(n, 11);
});
test('HTML escapes untrusted text including pasted column headings', () => {
  const state = example('spectrum');
  state.input.data = state.input.data.replace('frequency_Hz', '</textarea><script>throw 1</script>');
  state.meta.label = '" onmouseover="alert(0)';
  state.meta.notes = '</textarea><img onerror=x>';
  const { html } = form(state);
  assert.doesNotMatch(html, /<script|<img |" onmouseover=/);
  assert.match(html, /&lt;script&gt;/);
});
test('aliases normalize to the displayed unit, invalid selectors fail before rendering', () => {
  const p = example('performance');
  const state = (input) => ({ ...p, input: { ...p.input, ...input } });
  for (const netUnit of ['uA', 'μA', 'µA', ' µA ']) {
    assert.equal(loadSheet(state({ netUnit })).input.netUnit, 'µA');
    assert.equal(run(state({ netUnit })).output.values.response, 0.55);
  }
  for (const v of [
    { powerUnit: 'kHz' },
    { signalMode: 'foo' },
    { temperatureUnit: 'C' },
    { noiseMode: 'measured' },
  ]) {
    assert.throws(() => loadSheet(state(v)), InputError);
  }
  assert.throws(
    () =>
      run(
        state({
          signalMode: 'total',
          illuminated: '-0.1',
          illuminatedUnit: 'nA',
          dark: '-100',
          darkUnit: 'pA',
        })
      ),
    InputError
  );
  for (const m of Object.keys(variations)) assert.equal(loadSheet(blank(m)).mode, m);
});
test('batch is independent across rows, strict about units and safe for spreadsheet labels', () => {
  const b = batch(operatingPoints());
  assert.deepEqual(
    b.reports.map((r) => r.state),
    ['within', 'within', 'review', 'calculated']
  );
  assert.equal(b.reports[2].result.output.values.response, 0.55);
  assert.equal(b.reports[3].result.output.mode, 'response');
  const text =
    'label,signalMode,response,responseUnit,noiseMode\n=1+1,response,1,A/W,none\nB,response,2,,none\nC,response,3,mA/W,none\nD,x';
  const v = batch(text);
  assert.equal(v.invalid, 2);
  assert.match(v.csv, /'=1\+1,/, v.csv);
  assert.equal(v.reports[2].result.output.values.response, 0.003);
  const { rows, cols } = parseTable(v.csv);
  assert.ok(rows.every((r) => r.length === cols));
  assert.throws(() => batch('label,label\nx,y'), InputError);
  assert.throws(() => batch('label,wrong\nx,y'), InputError);
});
test('CLI matches the in-browser core and distinguishes input errors from review rows', () => {
  function cli(...args) {
    const files = { out: '', err: '' };
    const io = {
      stdout: { write: (x) => (files.out += x) },
      stderr: { write: (x) => (files.err += x) },
      exitCode: 0,
    };
    execute(args, io);
    return { ...files, status: io.exitCode };
  }
  const one = JSON.parse(cli(local('examples/diode.json')).out);
  assert.deepEqual(one, run(example('performance')));
  const many = cli('--batch', local('examples/operating-points.csv'));
  assert.equal(many.status, 0);
  assert.equal(many.out, batch(operatingPoints()).csv);
  const wrong = cli(local('examples/frequency.csv'));
  assert.equal(wrong.status, 1);
  assert.match(wrong.err, /Invalid JSON/);
});
