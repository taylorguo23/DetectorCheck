#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const { run, tidyCSV, VERSION } = require('../src/engine');
const { batch } = require('../src/batch');
const { InputError } = require('../src/base');
const usage = `DetectorCheck ${VERSION}    Photodetector performance verification

    node cli/check.js WORKSHEET.json
    node cli/check.js --csv WORKSHEET.json
    node cli/check.js --batch OPERATING-POINTS.csv
    node cli/check.js --batch-json OPERATING-POINTS.csv

Read one local UTF-8 file. Write a fresh result on stdout. Diagnostics go to
stderr. A batch with invalid rows still emits results and sets exit code 2.
A review flag is a numerical comparison and does not change the exit code.
`;
function main(args, io = process) {
  if (args[0] === '--help' || args[0] === '-h') {
    io.stdout.write(usage);
    return;
  }
  if (args[0] === '--version') {
    io.stdout.write(VERSION + '\n');
    return;
  }
  const flag = args.length === 2 ? args[0] : '',
    file = args.at(-1);
  if (
    ![1, 2].includes(args.length) ||
    !['', '--csv', '--batch', '--batch-json'].includes(flag) ||
    file.startsWith('--')
  )
    throw Error(usage);
  const info = fs.statSync(file);
  if (!info.isFile() || info.size > 32 * 1024 * 1024)
    throw Error('Choose a regular file of up to 32 MiB.');
  const body = new TextDecoder('utf-8', { fatal: true }).decode(fs.readFileSync(file));
  if (flag === '--batch' || flag === '--batch-json') {
    const out = batch(body);
    io.stdout.write(flag === '--batch' ? out.csv : JSON.stringify(out.reports, null, 2) + '\n');
    if (out.invalid) {
      io.stderr.write(out.invalid + ' invalid row(s). Check the status and detail fields.\n');
      io.exitCode = 2;
    }
    return;
  }
  const sheet = JSON.parse(body);
  io.stdout.write(flag === '--csv' ? tidyCSV(sheet) : JSON.stringify(run(sheet), null, 2) + '\n');
}
function execute(args, io = process) {
  try {
    main(args, io);
  } catch (error) {
    const field = error instanceof InputError && error.field ? error.field + ' · ' : '';
    io.stderr.write(
      field +
        (error instanceof SyntaxError
          ? 'Invalid JSON. Choose a worksheet or use --batch for CSV.'
          : error.message) +
        '\n'
    );
    io.exitCode = 1;
  }
}
if (require.main === module) execute(process.argv.slice(2));
module.exports = { execute };
