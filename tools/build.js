'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.join(__dirname, '..');
const source = (name) => fs.readFileSync(path.join(root, 'src', name), 'utf8').replace(/\r\n?/g, '\n');
const list = [
  'base',
  'tables',
  'distribution',
  'uncertainty',
  'physics',
  'stats',
  'spectrum',
  'compare',
  'engine',
  'batch',
  'examples',
  'workbook',
  'view',
  'forms',
  'batch_view',
  'notes',
  'plots',
  'results',
  'ui',
];
function build() {
  const script = [
    "(()=>{'use strict';",
    'const library=Object.create(null),load=id=>library[id].exports;',
    ...list.map((name) => {
      const id = JSON.stringify('./' + name);
      return `library[${id}]={exports:{}};\n((module,require)=>{\n${source(name + '.js')}\n})(library[${id}],load);`;
    }),
    '})();',
  ].join('\n');
  if (/<\/script/i.test(script)) throw Error('Unsafe inline script boundary');
  const hash = crypto.createHash('sha256').update(script).digest('base64');
  return source('shell.html')
    .replace('{{HASH}}', hash)
    .replace('{{STYLE}}', () => source('styles.css'))
    .replace('{{SCRIPT}}', () => script);
}
if (require.main === module) {
  const dir = path.join(root, 'dist');
  fs.mkdirSync(dir, { recursive: true });
  const html = build();
  fs.writeFileSync(path.join(dir, 'DetectorCheck.html'), html, 'utf8');
  console.log('dist/DetectorCheck.html', Buffer.byteLength(html), 'bytes');
}
module.exports = { build, list };
