'use strict';
const { batch } = require('./batch');
const { table, t, esc, fmt, icon } = require('./view');
const chunk = 12;
function batchView(job, show, modeLabel) {
  const out = batch(job.data);
  const tally = { calculated: 0, within: 0, review: 0, incomplete: 0, invalid: 0 };
  for (const r of out.reports) tally[r.state]++;
  const heading = {
    within: t('Within', '范围内'),
    review: t('Review', '需核查'),
    invalid: t('Invalid input', '输入有误'),
    incomplete: t('Incomplete', '核查未完成'),
    calculated: t('Calculated only', '仅计算'),
  };
  const file = job.meta.file;
  const labels = t('Source row', '源行');
  function paint(level = '', start = 0) {
    const subset = out.reports.filter((x) => !level || x.state === level);
    const rows = subset.slice(start, start + chunk).map((r) => {
      const open = r.result
        ? `<button class="textBtn" data-action="batch-row" data-row="${r.row}">${t('View', '查看')}</button>`
        : '';
      return [
        String(r.row),
        r.result ? esc(r.result.meta.label) || '—' : esc(r.field),
        `<span class="${['review', 'invalid'].includes(r.state) ? 'rustText' : ''}">${heading[r.state]}</span>`,
        r.result ? fmt(r.result.output.values.detectivity) : '—',
        open,
      ];
    });
    const choices = Object.keys(tally)
      .filter((k) => tally[k])
      .map(
        (k) =>
          `<option value="${k}"${level === k ? ' selected' : ''}>${heading[k]} · ${tally[k]}</option>`
      );
    const html = `<p><strong class="filename">${esc(file)}</strong></p>
       <p class="hint">${t(
         'Each row is recalculated independently. Review compares supplied metrics with a tolerance. Look at the units and assumptions before interpreting a difference.',
         '逐行独立复算。需核查表示报告值超出所选容差。解释差异前请核实单位和假设。'
       )}</p>
       <label class="caption" for="batchSelect">${t('Show rows', '显示数据行')}</label>
       <select id="batchSelect"><option value="">${t('All', '全部')} · ${out.reports.length}</option>${choices.join('')}</select>
       ${table([labels, t('Label', '标签'), t('Status', '状态'), 'D* (Jones)', ''], rows, 'batchGrid')}
       <div class="row pageButtons"><button data-action="batch-back" class="textBtn" ${start === 0 ? 'disabled' : ''}>${t('Previous', '上一页')}</button>
       <span>${start + 1}–${Math.min(start + chunk, subset.length)} / ${subset.length}</span>
       <button data-action="batch-next" class="textBtn" ${start + chunk >= subset.length ? 'disabled' : ''}>${t('Next', '下一页')}</button></div>
       <p class="hint">${t('Export the CSV for all rows, differences and error details before opening a single row.', '打开单行工作表前请导出完整的 CSV，其中包括差异与错误详情。')}</p>
       <div class="actions"><button data-action="close" class="button">${t('Close', '关闭')}</button>
       <button data-action="batch-save" class="button primary">${icon('save')}${t('All results · CSV', '全部结果 · CSV')}</button></div>`;
    show(t('Operating points', '多个工作点') + ' · ' + modeLabel, html);
    document.getElementById('batchSelect').onchange = (e) => paint(e.target.value, 0);
    const button = (dir) => document.querySelector('[data-action="batch-' + dir + '"]');
    button('back').onclick = () => paint(level, start - chunk);
    button('next').onclick = () => paint(level, start + chunk);
  }
  paint();
  return out;
}
module.exports = { batchView };
