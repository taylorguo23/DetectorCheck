'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { variations, exampleKeys, example, operatingPoints } = require('../src/examples');

function examples() {
  const files = {};
  for (const mode of Object.keys(variations)) {
    for (const k of exampleKeys(mode)) {
      const sheet = example(mode, k);
      files[k + '.json'] = JSON.stringify(sheet, null, 2) + '\n';
      if (sheet.input.data) files[k + '.csv'] = sheet.input.data.replace(/\r\n?/g, '\n').trimEnd() + '\n';
    }
  }
  files['operating-points.csv'] = operatingPoints();
  return files;
}
if (require.main === module) {
  const dir = path.resolve(__dirname, '../examples');
  fs.mkdirSync(dir, { recursive: true });
  for (const [file, text] of Object.entries(examples())) fs.writeFileSync(path.join(dir, file), text);
}
module.exports = { examples };
