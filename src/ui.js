'use strict';
const { InputError, check, missing, number } = require('./base');
const { modes, VERSION, blank, loadSheet, run, tidyCSV } = require('./engine');
const { batchView } = require('./batch_view');
const { example, exampleKeys, operatingPoints } = require('./examples');
const { t, esc, icon, fmt, setLanguage, modeLabel, originName, sourceName, summary } = require('./view');
const { title, form, preview, description, exampleName, opts } = require('./forms');
const { results } = require('./results');
const { bindPlots, draw } = require('./plots');
const { parseTable, suggestFirst } = require('./tables');
const { workbook, maxFile } = require('./workbook');

const $ = (id) => document.getElementById(id);
const sheets = Object.fromEntries(modes.map((m) => [m, example(m)]));
const previous = {};
const charts = {};
const helpText = () => `<div class="prose">
  <p>${t('DetectorCheck recalculates photodetector performance across ultraviolet, visible and infrared wavelengths. Use it for experimental review or to check a manuscript.', 'DetectorCheck 可复算紫外、可见和红外波段的探测器指标，适用于实验复核与投稿前核查。')}</p>
  <h3>${t('Start with your data', '开始处理自己的数据')}</h3>
  <ol><li>${t('Choose a workspace. Each starts with clearly marked synthetic numbers. Use “New worksheet” for a clean sheet. Changes stay in memory when you switch tabs.', '选择工具。每个工具初始显示带标记的模拟示例。使用“新建工作表”清空输入。切换工具时修改保留在内存中。')}</li>
    <li>${t('Set units and input definitions explicitly. Enter decimal values or scientific notation, such as 2.7e-13. Optional fields may stay empty.', '明确设置单位和输入量定义。可输入小数或科学记数法，例如 2.7e-13。选填项可留空。')}</li>
    <li>${t('Open a local CSV, TSV, plain text table, XLSX sheet or saved worksheet. Importing a table starts a fresh sheet. Map the columns and verify the first and last data rows.', '打开本地 CSV、TSV、文本表格、XLSX 工作表或已保存的工作表。导入表格会新建工作表。请映射列并核对起止数据行。')}</li>
    <li>${t('Save JSON for the selected tab before closing this file. Reopen it to recalculate. CSV exports results. Print produces a report in the selected language.', '关闭前请将当前工具保存为 JSON。重新打开会自动复算。CSV 导出结果，打印生成当前语言的报告。')}</li></ol>
  <p>${t('For several operating points, choose Performance → Examples → Batch CSV template. Edit a copy, open it here and export the results. Each populated physical quantity needs its own unit.', '若有多个工作点，选择性能 → 示例 → 批量 CSV 模板。编辑副本后在此打开并导出结果。每个物理量都要填写其单位。')}</p>
  <h3>${t('Data handling', '数据处理')}</h3>
  <p>${t('The app runs in this tab. It has no account, telemetry, network calls or automatic storage. Saved files and printouts can contain private information. Choose a private local folder.', '应用在当前标签页运行。无需账户，无遥测、联网调用或自动存储。保存文件和打印输出可能含私人信息。请选择私有本地目录。')}</p>
  <p>${t('Use UTF-8 text and a decimal point. Keep tables within 20,000 rows, 512 columns, 300,000 cells and 2.4 million characters. Spreadsheet import is limited to ordinary XLSX files up to 32 MiB and 20 MiB per XML part. Formulas are marked and cannot be used as measurements. Numeric formats, including percentages and dates, are not applied. Hidden rows are included.', '使用 UTF-8 文本和小数点。表格上限为 2 万行、512 列、30 万个单元格和 240 万字符。仅支持普通 XLSX 工作簿，文件不超过 32 MiB，各 XML 部分不超过 20 MiB。公式会被标记，不能作为测量值。忽略百分比、日期等显示格式，包含隐藏行。')}</p>
  <h3>${t('What the output means', '如何解释结果')}</h3>
  <p>${t('Results are conditional on units, definitions, sample identity and model assumptions. Compare against original records. A numerical difference or correlation alone cannot explain how a measurement was made.', '结果依赖单位、定义、样本身份与模型假设。请核对原始记录。仅凭数值差异或相关性无法确定测量过程。')}</p>
  <p class="hint">DetectorCheck ${VERSION} · ${t('Offline edition', '离线版')} · MIT</p></div>`;

let mode = 'performance',
  zh = false,
  active = null,
  plots = [],
  labels = {},
  notifyTimer = null,
  updateTimer = null;
let importing = null;
const compact = () => window.innerWidth <= 600;
const current = () => sheets[mode];
const working = () => current().origin === 'local';
const strError = (e) =>
  e instanceof InputError
    ? t(e.message, e.zh)
    : t(
        'Unable to read this file or complete the check. Verify the format and inputs.',
        '无法读取此文件或完成核查，请检查文件格式与输入。'
      );
const logo = `<svg class="logo" width="37" height="37" viewBox="0 0 40 40" aria-hidden="true">
  <rect width="40" height="40" rx="11" fill="#073d48"/><path d="M6.5 23H12l4.6-12.6 5.7 18.7 4.5-11.2h6.7" fill="none" stroke="#7defd0" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.7"/>
  <circle cx="27" cy="18" r="3.1" fill="#fff"/></svg>`;
function button(action, image, label, cls = 'button', attr = '') {
  return `<button type="button" class="${cls}" data-action="${action}" ${attr}>${image ? icon(image) : ''}${label}</button>`;
}
function toolLabel(k) {
  const names = {
    performance: t('Metrics', '性能'),
    spectrum: t('Spectra', '谱线'),
    traces: t('Traces', '曲线'),
    statistics: t('Stats', '统计'),
    acquisition: t('FFT', '采集'),
  };
  return (
    '<span class="fullLabel">' + modeLabel(k) + '</span><span class="shortLabel">' + names[k] + '</span>'
  );
}
function quickSummary() {
  const s = active?.output;
  let v = t('Check inputs', '核对输入');
  if (s) {
    if (mode === 'performance')
      v =
        s.values.detectivity !== null
          ? 'D*  ' + fmt(s.values.detectivity) + ' Jones'
          : 'R  ' + fmt(s.values.response) + ' A/W';
    if (mode === 'spectrum') v = s.count + t(' points', ' 个数据点');
    if (mode === 'acquisition') v = t('Nyquist  ', '奈奎斯特频率  ') + fmt(s.nyquist) + ' Hz';
    if (mode === 'traces')
      v =
        s.method === 'residual'
          ? (s.trials > 1 ? t('Selected r  ', '选中 r  ') : t('Residual r  ', '残差 r  ')) +
            (Math.abs(s.residualR) < 1 && Math.abs(s.residualR) > 0.9999999 ? '≈ ' : '') +
            fmt(s.residualR, 7)
          : s.matches + ' / ' + s.count + t(' matches', ' 对相符');
    if (mode === 'statistics')
      v =
        s.conflict === null
          ? s.n + t(' rows', ' 行')
          : s.conflict
            ? t('Check constraints', '核对约束')
            : t('No conflict found', '未见冲突');
  }
  $('quickValue').innerHTML = v;
  switchQuick();
}
function switchQuick() {
  const jump = $('jump');
  if (!jump || window.innerWidth > 959) return;
  const up = $('out').getBoundingClientRect().top < innerHeight * 0.56;
  if (up === jump.classList.contains('up') && jump.textContent) return;
  jump.classList.toggle('up', up);
  jump.innerHTML = (up ? t('Inputs', '输入') : t('Results', '结果')) + icon('down', 17);
}
window.addEventListener('scroll', switchQuick, { passive: true });
function renderChrome() {
  document.documentElement.lang = zh ? 'zh-CN' : 'en';
  document.title = 'DetectorCheck · ' + t('Photodetector performance verification', '光电探测器性能核查');
  $('app').innerHTML = `<header class="appHead"><div class="shell row mast">
    <div class="brand">${logo}<span>Detector<span>Check</span></span><small>${t('Photodetector performance verification', '光电探测器性能核查')}</small></div>
    <div class="actions noPrint"><span class="localTag">${icon('lock', 15)}${t('Offline', '离线')}</span>
    ${button('help', 'help', '', 'iconBtn', 'aria-label="' + t('Help', '帮助') + '" title="' + t('Help', '帮助') + '"')}
    ${button('lang', 'lang', t('中文', 'EN'), 'textBtn language')}
    ${button('open', 'open', t('Open', '打开'))}${button('save', 'save', t('Export', '导出'), 'button primary')}</div>
    <div class="printOnly">v${VERSION} · ${t('Local report', '本地报告')}</div></div>
    <nav class="shell tools noPrint" aria-label="${t('Workspaces', '工具选择')}">${modes
      .map((k) =>
        button(
          'mode',
          k,
          toolLabel(k),
          'tool',
          'aria-label="' + modeLabel(k) + '" data-mode="' + k + '" aria-pressed="' + (mode === k) + '"'
        )
      )
      .join('')}</nav></header>
    <main class="shell"><div class="intro row">
      <div><div class="titleLine"><h1>${title(mode)}</h1><span id="origin"></span></div><p>${description(mode)}</p></div>
      <div class="actions noPrint">${previous[mode] ? button('undo', 'back', t('Restore previous', '恢复上份'), 'textBtn') : ''}
      ${button('example', 'book', t('Examples', '示例'), 'textBtn')}
      ${button('new', 'plus', t('New worksheet', '新建工作表'))}</div></div>
      <div id="fileInfo"></div>
      <div class="quick noPrint"><strong aria-live="polite" id="quickValue"></strong><button id="jump" data-action="jump"></button></div>
      <div class="workspace">
        <aside class="sheet noPrint" aria-label="${t('Inputs', '输入数据')}" id="fields"></aside>
        <div id="out" aria-label="${t('Results', '计算结果')}"></div>
      </div><div id="printInput" class="printOnly"></div>
      <footer><span>DetectorCheck v${VERSION}</span>
        <span>${t('Results depend on the supplied units, definitions and measurement conditions.', '结果取决于输入单位、定义和测量条件。')}</span>
        ${button('help', 'help', t('Guide', '指南'), 'textBtn noPrint')}</footer>
    </main>`;
  renderForm();
  calculate();
  const selected = document.querySelector('.tools [aria-pressed=true]');
  if (selected.offsetLeft + selected.offsetWidth > window.innerWidth)
    selected.parentElement.scrollLeft = selected.offsetLeft - selected.offsetWidth * 0.5;
}
function renderForm() {
  const details = $('metadata')?.open,
    budget = $('budget')?.open,
    peek = document.querySelector('#preview details')?.open;
  const content = form(current());
  $('fields').innerHTML = content.html;
  labels = content.labels;
  if (details) $('metadata').open = true;
  if (budget && $('budget')) $('budget').open = true;
  if (peek && document.querySelector('#preview details'))
    document.querySelector('#preview details').open = true;
}
function origin() {
  $('origin').className = working() ? 'sheetTag local' : 'sheetTag';
  $('origin').textContent = originName(current().origin);
  const { file, sheet, edited, label } = current().meta;
  $('fileInfo').innerHTML =
    file || label
      ? `<div class="fileInfo">${icon('file', 15)}<span>${[label, file, sheet].filter(Boolean).map(esc).join(' · ')}
    ${edited ? ' · ' + t('Table edited after import', '导入后已编辑数据') : ''}${sheet ? ' · ' + t('Stored values, including hidden rows. Check units and cell formats.', '使用存储值，含隐藏行。请核实单位和单元格格式。') : ''}</span></div>`
      : '';
}
function showError(e) {
  const msg = strError(e);
  const target =
    $('i_' + e.field) ||
    Array.from(document.querySelectorAll('#fields [data-key]')).find((el) => el.dataset.key === e.field);
  const label = labels[e.field] || target?.labels?.[0]?.innerText || t('Inputs', '输入');
  const empty = target && missing(target.value);
  if (target) {
    target.setAttribute('aria-invalid', 'true');
    target.setAttribute('aria-describedby', 'problem');
    const err = document.createElement('span');
    err.className = 'fieldError';
    err.id = 'problem';
    err.textContent = empty ? t('Required for this check', '本项核查必填') : msg;
    const where = target.closest('.field') || target;
    if (where === target) where.after(err);
    else where.append(err);
  }
  $('out').innerHTML = `<section class="tile empty" role="status">
   <div class="emptyIcon">${icon(mode, 32)}</div><h2>${empty ? t('Enter the required inputs', '请输入必要数据') : t('Check the input', '请核对输入')}</h2>
   <p><b>${esc(label)}</b> · ${esc(msg)}</p>
   ${target ? button('focus', null, t('Go to field', '跳至输入项')) : ''}
   <p class="hint">${t('Results update as you type. You can save an incomplete worksheet as JSON.', '输入后自动更新结果。未完成的工作表可存为 JSON。')}</p></section>`;
}
function clearProblem() {
  $('problem')?.remove();
  for (const el of document.querySelectorAll('[aria-invalid]')) {
    el.removeAttribute('aria-invalid');
    el.removeAttribute('aria-describedby');
  }
}
function calculate() {
  clearTimeout(updateTimer);
  clearProblem();
  origin();
  active = null;
  plots = [];
  try {
    const output = run(current());
    const result = results(output, charts[mode] || {}, compact());
    $('out').innerHTML = result.html;
    bindPlots($('out'), result.plots, compact());
    plots = result.plots;
    active = output;
  } catch (error) {
    if (!(error instanceof InputError)) console.error(error);
    showError(error);
  }
  quickSummary();
}
function notify(text) {
  clearTimeout(notifyTimer);
  $('notice').hidden = false;
  $('notice').textContent = text;
  notifyTimer = setTimeout(() => {
    $('notice').hidden = true;
  }, 4800);
}
function replace(state) {
  const sheet = loadSheet(state);
  mode = sheet.mode;
  previous[mode] = current();
  sheets[mode] = sheet;
  charts[mode] = {};
  renderChrome();
  window.scrollTo(0, 0);
}
function activate(name) {
  mode = name;
  renderChrome();
  window.scrollTo(0, 0);
  document.querySelector('.tools [aria-pressed=true]').focus({ preventScroll: true });
}
function modal(title, html) {
  const d = $('dialog');
  d.innerHTML = `<header class="row"><h2 id="dialogTitle">${esc(title)}</h2>${button('close', 'close', '', 'iconBtn', 'aria-label="' + t('Close', '关闭') + '"')}</header>
    <div class="dialogBody">${html}</div>`;
  if (!d.open) d.showModal();
  d.scrollTop = 0;
}
function close() {
  if ($('dialog').open) $('dialog').close();
  importing = null;
}
function menuItem(id, title, info, ico, attr = '') {
  return button(
    id,
    ico,
    '<span><b>' + title + '</b><small>' + info + '</small></span>',
    'menuItem',
    attr
  );
}
function download(data, name, type) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
function saveMenu() {
  calculate();
  modal(
    t('Export worksheet', '导出工作表'),
    '<p class="hint">' +
      modeLabel(mode) +
      ' · ' +
      originName(current().origin) +
      '</p>' +
      menuItem(
        'json',
        t('Worksheet · JSON', '工作表 · JSON'),
        t(
          'Save inputs, source details and results for local rechecking.',
          '保存输入、来源信息与计算结果，方便本地复算。'
        ),
        'file'
      ) +
      (active
        ? menuItem(
            'csv',
            t('Results · CSV', '计算结果 · CSV'),
            t('Open numeric results in a spreadsheet.', '在电子表格中查看数值结果。'),
            'table'
          ) +
          menuItem(
            'print',
            t('Print or save PDF', '打印或保存 PDF'),
            t(
              'Use the browser print dialog for a report in the current language.',
              '通过浏览器打印对话框生成当前语言报告。'
            ),
            'print'
          )
        : '<p>' + t('Complete the inputs to enable results export.', '补齐数据后可导出结果。') + '</p>') +
      '<p class="hint">' +
      t(
        'Only this workspace will be saved. Exported files may contain private data.',
        '仅保存当前工具的内容。文件可能包含私人数据。'
      ) +
      '</p>'
  );
}

function preparePrint() {
  const { meta, origin } = current();
  const refs = [
    [t('Worksheet', '工作表'), meta.label],
    [t('Reference', '来源'), meta.reference],
    [t('Conditions', '条件'), meta.conditions],
    [t('Source type', '来源类型'), mode === 'traces' ? null : sourceName(meta.source)],
    [t('File', '文件'), meta.file],
    [t('Sheet', '页名'), meta.sheet],
    [t('Original SHA-256', '原件 SHA-256'), meta.digest],
    [t('Table edited after import', '导入后已编辑数据'), meta.edited ? t('Yes', '是') : ''],
    [t('Notes', '备注'), meta.notes],
  ].filter(([, v]) => v);
  const fields = form(current()).fields;
  $('printInput').innerHTML =
    `<section class="printInputs"><h2>${t('Inputs and assumptions', '输入与假设')}</h2>${summary(fields.map(([k, v]) => [esc(k), esc(v)]))}
    <h2>${t('Source details', '来源信息')} · ${originName(origin)}</h2>${summary(refs.map(([k, v]) => [esc(k), esc(v)]))}
    <p>${t('The worksheet JSON holds the source table and numeric results where applicable. Keep the original source files separately.', '如涉及表格，工作表 JSON 会保存输入数据及计算结果。请另存原始来源文件。')}</p>
    <p>${t('Printed', '打印于')} ${new Date().toISOString().slice(0, 10)} · UTC · DetectorCheck ${VERSION}</p></section>`;
  for (const e of document.querySelectorAll('.formula')) {
    e.dataset.prior = String(e.open);
    e.open = true;
  }
}
window.addEventListener('beforeprint', preparePrint);
window.addEventListener('afterprint', () => {
  for (const e of document.querySelectorAll('.formula')) e.open = e.dataset.prior === 'true';
  $('printInput').innerHTML = '';
});
function startImport(onlyTable = false) {
  $('picker').value = '';
  $('picker').accept = onlyTable ? '.csv,.txt,.tsv,.xlsx' : '.json,.csv,.txt,.tsv,.xlsx';
  $('picker').click();
}
function problemDialog(e) {
  modal(
    t('Could not import', '无法导入'),
    '<p>' +
      esc(strError(e)) +
      '</p><p class="hint">' +
      t(
        'Your previous worksheet is unchanged. Try a plain-text table.',
        '原工作表保持不变。可改用纯文本表格。'
      ) +
      '</p>'
  );
}
function importMenu() {
  const job = importing;
  const options = {
    batch: t('Performance · batch template', '性能 · 批量模板'),
    frequency: t('Spectrum · frequency', '频率扫描'),
    wavelength: t('Spectrum · wavelength', '波长扫描'),
    residual: t('Trace comparison · residuals', '曲线比较 · 残差'),
    transform: t('Trace comparison · specified rule', '曲线比较 · 指定规则'),
    histogram: t('Statistics · histogram', '统计 · 直方图'),
  };
  let sheetChoice = '';
  if (job.book) {
    const names = job.book.sheets.map((v, i) => [
      String(i),
      v.name + (v.hidden ? t(' (hidden)', '（已隐藏）') : ''),
    ]);
    sheetChoice = `<label class="caption" for="sheetName">${t('Sheet', '工作表')}</label>
      <select id="sheetName">${opts(Object.fromEntries(names), String(job.index))}</select>
      <p class="hint">${t(
        'Stored cell values include hidden rows. Display formats, dates and percentages are not converted. Formula cells are marked and excluded from numerical use.',
        '导入单元格存储值，含隐藏行。日期、百分数等显示格式不换算。公式会标记，无法作为数值使用。'
      )}</p>`;
  }
  modal(
    t('Import a data table', '导入数据表'),
    `<b class="filename">${esc(job.meta.file)}</b>${sheetChoice}
    <label class="caption" for="target">${t('Open in', '打开方式')}</label><select id="target">${opts(options, job.target)}</select>
    <div id="sheetPreview"></div>
    <div id="standardRow"><label class="caption" for="firstRecord">${t('First data row, counting from 1', '起始数据行，从 1 开始')}</label>
    <input type="text" id="firstRecord" value="2" maxlength="5">
    <p class="hint">${t(
      'Starts a clean worksheet with default units. Check the axis units and columns after import. You can restore the previous sheet.',
      '将按默认单位新建工作表。导入后请核对坐标单位及列映射。可恢复上个工作表。'
    )}</p>
    </div><p class="hint" id="batchHelp" hidden>${t('Use the operating-points template with the header in row 1 and explicit units for each populated quantity. Results are calculated in memory.', '请使用批量模板，第一行为表头，每个物理量均须填写单位。结果在内存中计算。')}</p>
    <p id="importError"  role="alert"></p>
    <div class="actions">${button('close', '', t('Cancel', '取消'))}${button('import', 'table', t('Use table', '使用数据表'), 'button primary', 'id="useTable" disabled')}</div>`
  );
  $('target').onchange = () => {
    job.target = $('target').value;
    importChoice();
  };
  importChoice();
  updateSheetPreview();
}
function importChoice() {
  const many = $('target').value === 'batch';
  $('standardRow').hidden = many;
  $('batchHelp').hidden = !many;
}

async function updateSheetPreview() {
  const job = importing;
  const seq = ++job.seq;
  $('useTable').disabled = true;
  $('sheetPreview').textContent = t('Reading locally…', '正在本地读取…');
  $('importError').textContent = '';
  const i = Number($('sheetName')?.value || '0');
  try {
    const result = job.book ? await job.book.read(i) : { data: job.text };
    if (importing !== job || seq !== job.seq || !$('dialog').open) return;
    const grid = parseTable(result.data);
    job.index = i;
    job.data = result.data;
    job.rowCount = grid.rows.length;
    $('target').value =
      grid.rows[0].includes('signalMode') && grid.rows[0].includes('noiseMode') ? 'batch' : job.target;
    importChoice();
    const diagnostics = job.book
      ? `<p class="hint">${result.formulaCount} ${t('formula cells', '个公式单元格')} · ${result.hidden} ${t('hidden rows', '个隐藏行')}</p>`
      : '';
    $('sheetPreview').innerHTML = diagnostics + preview(result.data);
    $('sheetPreview').querySelector('details').open = true;
    $('firstRecord').value = suggestFirst(grid);
    $('useTable').disabled = false;
  } catch (e) {
    if (importing !== job || seq !== job.seq) return;
    $('sheetPreview').textContent = '';
    $('importError').textContent = strError(e);
  }
}
function importConfirmed() {
  const job = importing;
  if (!job || $('useTable').disabled) return;
  if ($('target').value === 'batch') {
    try {
      job.batch = batchView(job, modal, modeLabel('performance'));
    } catch (e) {
      $('importError').textContent = strError(e);
    }
    return;
  }
  let first;
  try {
    first = number($('firstRecord').value, 'first', { integer: true, min: 1, max: job.rowCount });
  } catch (e) {
    $('importError').textContent = strError(e);
    return;
  }
  const kind = $('target').value;
  const m = ['frequency', 'wavelength'].includes(kind)
    ? 'spectrum'
    : kind === 'histogram'
      ? 'statistics'
      : 'traces';
  const state = blank(m);
  if (m === 'traces') state.input.method = kind;
  if (m === 'statistics') state.input.model = kind;
  if (m === 'spectrum') state.input.sweep = kind;
  state.input.data = job.data;
  state.input.first = String(first);
  Object.assign(state.meta, job.meta, { sheet: job.book?.sheets[job.index].name || '' });
  try {
    replace(state);
    close();
    notify(t('Table loaded. Check columns and units.', '已加载表格，请核对数据列及单位。'));
  } catch (e) {
    $('importError').textContent = strError(e);
  }
}
let openSeq = 0;
async function openFile(file) {
  if (!file) return;
  const seq = ++openSeq;
  try {
    check(
      file.size > 0 && file.size <= maxFile,
      'data',
      'Choose a nonempty file up to 32 MiB.',
      '请选择不超过 32 MiB 的非空文件。'
    );
    const ext = file.name.split('.').at(-1).toLowerCase();
    check(
      ['csv', 'tsv', 'txt', 'json', 'xlsx'].includes(ext),
      'data',
      'Use JSON, UTF-8 CSV, TSV, TXT or XLSX.',
      '请使用 JSON、UTF-8 CSV、TSV、TXT 或 XLSX。'
    );
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (seq !== openSeq) return;
    const decoder = new TextDecoder('utf-8', { fatal: true });
    if (ext === 'json') {
      const state = loadSheet(JSON.parse(decoder.decode(bytes)));
      replace(state);
      close();
      notify(t('Worksheet opened. Saved results were recalculated.', '工作表已打开，已按输入重新计算。'));
      return;
    }
    let digest = '';
    if (globalThis.crypto?.subtle) {
      const result = await globalThis.crypto.subtle.digest('SHA-256', bytes);
      digest = Array.from(new Uint8Array(result), (v) => v.toString(16).padStart(2, '0')).join('');
    }
    const s = current().input;
    const target =
      mode === 'traces'
        ? s.method
        : mode === 'spectrum'
          ? s.sweep
          : mode === 'statistics'
            ? 'histogram'
            : 'frequency';
    const book = ext === 'xlsx' ? await workbook(bytes) : null;
    const text = book ? '' : decoder.decode(bytes);
    if (seq !== openSeq) return;
    importing = { book, text, target, index: 0, meta: { file: file.name, digest }, seq: 0 };
    importMenu();
  } catch (e) {
    if (seq === openSeq) problemDialog(e);
  }
}
function chartUpdate(target) {
  const key = target.dataset.chart;
  charts[mode] ??= {};
  charts[mode][key] = target.value;
  calculate();
  document.querySelector('[data-chart="' + key + '"]')?.focus({ preventScroll: true });
}
function inputChanged(el) {
  if (el.dataset.chart) {
    chartUpdate(el);
    return;
  }
  const key = el.dataset.key,
    meta = el.dataset.meta;
  if (!key && !meta) return;
  const sheet = current(),
    before = sheet.input[key];
  if (meta) sheet.meta[meta] = el.value;
  else sheet.input[key] = el.value;
  if (sheet.origin === 'demo') sheet.origin = 'adapted';
  if (key === 'data' && sheet.meta.file) sheet.meta.edited = '1';
  if (key === 'method' && el.value === 'transform' && sheet.input.direction === 'both')
    sheet.input.direction = 'forward';
  if (key === 'sweep') {
    charts[mode] = {};
    Object.assign(sheet.input, { auxCol: '', crossCol: '', claimCol: '', fixedR: '', fixedASD: '' });
  }
  if (key === 'optical' || key === 'density') charts[mode] = {};
  const recreate =
    [
      'signalMode',
      'powerMode',
      'noiseMode',
      'method',
      'sweep',
      'optical',
      'density',
      'model',
      'precision',
      'countType',
      'roundRule',
    ].includes(key) ||
    (key === 'auxCol' && missing(before) !== missing(el.value));
  if (recreate) {
    const start = el.selectionStart,
      end = el.selectionEnd;
    renderForm();
    const focus = $('i_' + key);
    focus?.focus({ preventScroll: true });
    if (start != null) focus?.setSelectionRange(start, end);
  }
  if (key === 'data' || (!meta && sheet.input.data?.length > 30000)) {
    clearTimeout(updateTimer);
    active = null;
    plots = [];
    origin();
    $('out').innerHTML =
      '<section class="tile" role="status">' + t('Calculating…', '正在计算…') + '</section>';
    updateTimer = setTimeout(() => {
      if (key === 'data' && $('preview')) $('preview').innerHTML = preview(current().input.data);
      calculate();
    }, 160);
  } else calculate();
}
function handleAction(el) {
  const action = el.dataset.action;
  const stem = 'DetectorCheck-' + mode + (working() ? '' : '-example');
  if (action === 'template') {
    download('\uFEFF' + operatingPoints(), 'operating-points.csv', 'text/csv;charset=utf-8');
    return;
  }
  if (action === 'batch-save' && importing?.batch) {
    download(
      '\uFEFF' + importing.batch.csv,
      'DetectorCheck-operating-points.csv',
      'text/csv;charset=utf-8'
    );
    return;
  }
  if (action === 'batch-row' && importing?.batch) {
    const source = importing.batch.reports.find((r) => r.row === Number(el.dataset.row));
    if (!source?.result) return;
    const state = loadSheet(source.result),
      job = importing;
    Object.assign(state.meta, job.meta, { sheet: job.book?.sheets[job.index].name || '' });
    const prefix = t('Source row ', '源行 ') + source.row;
    state.meta.notes = prefix;
    replace(state);
    close();
    return;
  }
  if (action === 'close') {
    close();
    return;
  }
  if (action === 'jump') {
    const panel = $(el.classList.contains('up') ? 'fields' : 'out');
    window.scrollTo(0, window.scrollY + panel.getBoundingClientRect().top - 68);
    return;
  }
  if (action === 'mode') {
    activate(el.dataset.mode);
    return;
  }
  if (action === 'new') {
    const fresh = blank(mode);
    const selector = { traces: 'method', statistics: 'model', spectrum: 'sweep' }[mode];
    if (selector) fresh.input[selector] = current().input[selector];
    replace(fresh);
    return;
  }
  if (action === 'undo' && previous[mode]) {
    const old = previous[mode];
    delete previous[mode];
    sheets[mode] = old;
    charts[mode] = {};
    activate(mode);
    return;
  }
  if (action === 'example') {
    modal(
      t('Synthetic examples', '模拟示例'),
      '<p class="hint">' +
        t(
          'Choose a demonstration. You can restore the preceding worksheet.',
          '选择模拟演示。可恢复上一份工作表。'
        ) +
        '</p>' +
        exampleKeys(mode)
          .map((k) => menuItem('demo', exampleName(k), modeLabel(mode), mode, 'data-case="' + k + '"'))
          .join('') +
        (mode === 'performance'
          ? menuItem(
              'template',
              t('Batch CSV template', '批量 CSV 模板'),
              t(
                'Download four synthetic operating points. Open the edited file to check all rows.',
                '下载四个模拟工作点。编辑后打开该文件即可批量核查。'
              ),
              'save'
            )
          : '')
    );
    return;
  }
  if (action === 'demo') {
    replace(example(mode, el.dataset.case));
    close();
    return;
  }
  if (action === 'lang') {
    zh = !zh;
    setLanguage(zh);
    renderChrome();
    return;
  }
  if (action === 'help') {
    modal(t('Using DetectorCheck', '使用 DetectorCheck'), helpText());
    return;
  }
  if (action === 'open' || action === 'data') {
    startImport(action === 'data');
    return;
  }
  if (action === 'import') {
    importConfirmed();
    return;
  }
  if (action === 'focus') {
    document.querySelector('[aria-invalid=true]')?.focus();
    return;
  }
  if (action === 'save') {
    saveMenu();
    return;
  }
  if (action === 'json') {
    download(JSON.stringify(active ?? current(), null, 2) + '\n', stem + '.json', 'application/json');
    close();
    return;
  }
  if (action === 'csv' && active) {
    download('\uFEFF' + tidyCSV(active), stem + '.csv', 'text/csv;charset=utf-8');
    close();
    return;
  }
  if (action === 'svg' && plots[el.dataset.id]) {
    const spec = plots[el.dataset.id],
      svg = draw(spec, false, true).svg;
    download(svg, stem + '-figure-' + (+el.dataset.id + 1) + '.svg', 'image/svg+xml;charset=utf-8');
    return;
  }
  if (action === 'print' && active) {
    close();
    window.print();
  }
}
$('picker').onchange = () => openFile($('picker').files[0]);
$('dialog').addEventListener('cancel', () => {
  importing = null;
});
document.addEventListener('click', (event) => {
  const el = event.target.closest('[data-action]');
  if (el && !el.disabled) handleAction(el);
});
document.addEventListener('input', (event) => inputChanged(event.target));
document.addEventListener('change', (event) => {
  if (event.target.id === 'sheetName') updateSheetPreview();
});
document.addEventListener('paste', (event) => {
  if (event.target.id === 'i_data' && (!working() || !event.target.value)) {
    const text = event.clipboardData?.getData('text/plain');
    if (!text) return;
    event.preventDefault();
    importing = {
      text,
      book: null,
      target: current().input.method || current().input.sweep || 'histogram',
      index: 0,
      meta: { file: t('Pasted table', '粘贴表格'), digest: '' },
      seq: 0,
    };
    importMenu();
  }
});
window.addEventListener('dragover', (e) => {
  if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
});
window.addEventListener('drop', (e) => {
  if (!e.dataTransfer?.files?.length) return;
  e.preventDefault();
  if (!$('dialog').open) openFile(e.dataTransfer.files[0]);
});
window.matchMedia('(max-width:959px)').addEventListener('change', quickSummary);
window.matchMedia('(max-width:600px)').addEventListener('change', () => calculate());
renderChrome();
