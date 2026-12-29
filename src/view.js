'use strict';
let zh = false;
function setLanguage(chinese) {
  zh = !!chinese;
}
const t = (en, cn) => (zh ? cn : en);
const esc = (x) =>
  String(x ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
const paths = {
  performance: 'M3 18a10 10 0 1 1 18 0M12 14l5-6M6 14h1M17 14h1M8 8l1 1M12 6v1M12 14a1.4 1.4 0 1 0 .01 0',
  spectrum: 'M3 3v18h18M5 17c4 0 3-9 6-9s2 7 4 7 2-10 6-10',
  traces: 'M3 8h4l3-5 4 11 3-6h4M3 16h4l3-4 4 9 3-5h4',
  statistics: 'M3 20h18M5 16V9h3v7zM11 16V4h3v12zM17 16v-5h3v5z',
  acquisition: 'M3 12h4l2-8 4 16 3-13 2 5h3',
  open: 'M3 17V5a1 1 0 0 1 1-1h5l3 3h7a1 1 0 0 1 1 1v2M3 18l3-7h16l-3 8a1 1 0 0 1-1 1H4a1 1 0 0 1-1-2Z',
  save: 'M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4',
  help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M9 9a3 3 0 1 1 4 2.8c-1 .4-1 1.4-1 2.2M12 17h.01',
  check: 'M4 12l5 5L20 6',
  plus: 'M12 5v14M5 12h14',
  lock: 'M7 10V8a5 5 0 1 1 10 0v2M6 10h12a1 1 0 0 1 1 1v9H5v-9a1 1 0 0 1 1-1ZM12 14v2',
  book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5Q17 3 12 6v14',
  table: 'M3 4h18v16H3zM3 9h18M3 14h18M9 9v11M15 9v11',
  close: 'M5 5l14 14M19 5 5 19',
  down: 'M6 9l6 6 6-6',
  warn: 'M12 3 2 20h20L12 3ZM12 9v4M12 17h.01',
  lens: 'M9 16a7 7 0 1 0 0-14 7 7 0 0 0 0 14M14 14l7 7',
  file: 'M5 3h9l5 5v13H5zM14 3v6h5M8 13h8M8 17h6',
  print: 'M6 9V3h12v6M6 17H3V9h18v8h-3M6 15h12v6H6zM17 12h.1',
  lang: 'M2 5h12M8 3v2M12 5C10 12 7 15 3 17M5 8q2 4 6 7M12 21l5-12 5 12M14 17h6',
  back: 'M9 5l-6 6 6 6M3 11h11a6 6 0 0 1 6 6v2',
};
function icon(key, size = 18) {
  return `<svg width="${size}" height="${size}" class="ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[key]}"/></svg>`;
}
const modeLabel = (k) =>
  ({
    performance: t('Performance', '性能'),
    spectrum: t('Spectrum', '光谱与噪声'),
    traces: t('Trace comparison', '曲线比较'),
    statistics: t('Statistics', '统计'),
    acquisition: t('Acquisition', '采集'),
  })[k];
const metric = (k) =>
  ({
    response: t('Responsivity', '响应度'),
    eqe: t('External quantum efficiency', '外量子效率'),
    nep: t('Noise-equivalent power', '噪声等效功率'),
    detectivity: t('Specific detectivity', '比探测率'),
    noise: t('Current noise ASD', '电流噪声幅度谱密度'),
  })[k];
const symbol = { response: 'R', eqe: 'EQE', nep: 'NEP', detectivity: 'D*', noise: 'iₙ' };
const unit = { response: 'A/W', eqe: '%', nep: 'W/√Hz', detectivity: 'Jones', noise: 'A/√Hz' };
const short = (v, d = 4) => {
  if (v === null || v === undefined) return '—';
  if (!Number.isFinite(v)) return '—';
  if (v === 0) return '0';
  const x = Number(v.toPrecision(d));
  if (Math.abs(x) >= 1e4 || Math.abs(x) < 1e-3)
    return x.toExponential().replace('e+', 'e').replace(/-/g, '−');
  return String(x).replace('-', '−');
};
function fmt(v, d = 4) {
  const s = short(v, d);
  const [base, power] = s.split('e');
  return power ? `<span class="sci">${base} × 10<sup>${power}</sup></span>` : base;
}
function signedPct(number) {
  if (number == null) return '—';
  if (Math.abs(number) < 1e-10) return '0%';
  return (number > 0 ? '+' : '') + fmt(number, 3) + '%';
}
const interval = (bounds, d = 4) =>
  bounds == null ? '—' : fmt(bounds[0], d) + ' – ' + fmt(bounds[1], d);
const withUnit = (v, u = '', d = 4) =>
  fmt(v, d) + (v == null || !u ? '' : ' <span class="unit">' + esc(u) + '</span>');
const sourceName = (k) =>
  ({
    unknown: t('Unspecified', '未指定'),
    numeric: t('Native numbers', '原始数值'),
    raster: t('Raster digitization', '位图数字化'),
    vector: t('Vector extraction', '矢量图提取'),
    model: t('Model / simulation', '模型或模拟'),
  })[k];
function originName(key) {
  return key === 'demo'
    ? t('Synthetic example', '模拟示例')
    : key === 'adapted'
      ? t('Edited example', '已修改的模拟示例')
      : t('Local worksheet', '本地工作表');
}
function status(outside, ok = t('Within', '范围内'), problem = t('Review', '需复核')) {
  return `<span class="status ${outside ? 'amber' : 'green'}">${icon(outside ? 'warn' : 'check', 14)}${esc(outside ? problem : ok)}</span>`;
}
function table(head, rows, extra = 'readings') {
  const cell = (c, i) => {
    if (!i) return `<th scope="row">${c}</th>`;
    if (extra !== 'readings') return `<td>${c}</td>`;
    return `<td data-title="${esc(head[i])}"><span>${c}</span></td>`;
  };
  return `<div class="tablewrap ${extra}" tabindex="0"><table><thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map(cell).join('')}</tr>`).join('')}</tbody></table></div>`;
}
function tile(name, content, action = '', clazz = '') {
  return `<section class="tile ${clazz}"><div class="tileHead"><h2>${name}</h2>${action}</div>${content}</section>`;
}
function note(message, tone = '') {
  return `<div class="note ${tone}">${icon(tone === 'attention' ? 'warn' : 'lens', 17)}<div>${message}</div></div>`;
}
function summary(rows) {
  return `<dl class="facts">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
}
module.exports = {
  setLanguage,
  t,
  esc,
  icon,
  modeLabel,
  metric,
  symbol,
  unit,
  short,
  fmt,
  signedPct,
  interval,
  withUnit,
  sourceName,
  originName,
  status,
  table,
  tile,
  note,
  summary,
};
