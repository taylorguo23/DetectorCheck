'use strict';
const {
  esc,
  t,
  metric,
  symbol,
  unit,
  short,
  fmt,
  interval,
  withUnit,
  signedPct,
  summary,
  note,
  table,
  tile,
  status,
  originName,
} = require('./view');
const { notes, formula } = require('./notes');
const { card } = require('./plots');
const { opts } = require('./forms');

function metrics(heading, items, tag = '') {
  return `<section class="band"><div class="row"><h2>${heading}</h2>${tag ? '<span class="bandTag">' + tag + '</span>' : ''}</div>
    <div class="metrics" style="--count:${items.length}">${items
      .map(
        ([label, value, units = '']) => `<div><div class="metricTitle">${label}</div>
      <strong>${value}</strong>${units ? '<div class="metricUnit">' + units + '</div>' : ''}</div>`
      )
      .join('')}</div></section>`;
}
function overline(text) {
  return '<p class="hint">' + text + '</p>';
}
const rowText = (row) => t('Row ', '第 ') + row + t('', ' 行');
const rowsText = (a, b) => t('Rows ', '行 ') + a + ' → ' + b;
const quantity = (key, v) => [symbol[key] + ' · ' + metric(key), fmt(v), unit[key]];
const valueAt = (point, units) =>
  point ? fmt(point.value) + ' ' + units + ' · ' + rowText(point.row) : '—';
const relativeHint = (tol) =>
  t(
    'Difference = (reported / calculated − 1) × 100%. The ±',
    '相对差 = (报告值 / 计算值 − 1) × 100%。±'
  ) +
  short(tol) +
  t(
    '% tolerance is a screening choice, independent of experimental uncertainty.',
    '% 为所选筛查容差，与实验不确定度不同。'
  );
function choose(key, label, options, value) {
  return `<label class="plotChoice"><span>${label}</span><select data-chart="${key}">${opts(options, value)}</select></label>`;
}
function pointResult(o, plot) {
  const source = {
    supplied: t('Supplied density', '输入噪声密度'),
    model:
      o.noiseMode === 'shot'
        ? t('Shot model only', '仅散粒噪声模型')
        : t('Thermal model only', '仅热噪声模型'),
    whiteEstimate: t('White-noise estimate', '白噪声估计'),
    missing: t('No noise value', '无噪声数值'),
  }[o.source];
  const v = o.values;
  const keys = ['detectivity', 'response', 'eqe', 'nep'];
  const items = keys.map((key) => quantity(key, v[key]));
  if (v.detectivity === null) items.push(items.shift());
  let html = metrics(t('Detector metrics', '探测器指标'), items, source);
  const outside = o.comparisons.filter((x) => x.outside).length;
  const total = o.comparisons.length;
  const rendered = keys.map((key) => {
    const c = o.comparisons.find((x) => x.key === key),
      u = o.unavailable.find((x) => x.key === key);
    const reported = c?.reported ?? u?.reported;
    const result = c
      ? status(c.outside)
      : u
        ? u.reason === 'input'
          ? t('Used as input', '已作输入')
          : t('Incomplete', '缺少输入')
        : '—';
    return [
      `<strong>${symbol[key]}</strong> <small>${unit[key]}</small>`,
      fmt(v[key]),
      fmt(reported),
      signedPct(c?.deltaPct),
      result,
    ];
  });
  let comparison = table(
    [
      t('Metric', '指标'),
      t('Calculated', '计算值'),
      t('Reported', '报告值'),
      t('Difference', '相对差'),
      t('Check', '核查'),
    ],
    rendered,
    'metricsTable'
  );
  if (o.unavailable.length) {
    const requested = total + o.unavailable.length;
    comparison += overline(
      t('Compared ', '已核查 ') + total + ' / ' + requested +
        t(' reported values. Missing inputs and reused inputs cannot verify a claim.',
          ' 个报告值。缺少输入或直接使用报告值时，无法独立验证相应指标。')
    );
  } else if (!total)
    comparison += overline(
      t(
        'Enter reported values to compare them with the reconstruction. An input cannot verify itself.',
        '添加报告值即可与复算值比较。用作输入的量无法验证自身。'
      )
    );
  if (total) comparison += overline(relativeHint(o.tolerancePct));
  if (o.reportedD !== null && v.detectivity === null) {
    const requirement = o.impliedASD !== null
      ? t('At the given area, the reported D* implies a current noise density of ',
          '在给定面积下，报告的 D* 对应的电流噪声密度为 ') +
        '<b>' + withUnit(o.impliedASD * 1e15, 'fA/√Hz', 6) + '</b>'
      : o.impliedArea !== null
        ? t('With the selected noise basis, the reported D* implies an active area of ',
            '按所选噪声依据，报告的 D* 对应的有效面积为 ') +
          '<b>' + withUnit(o.impliedArea * 100, 'mm²', 6) + '</b>'
        : t('Both area and noise are missing', '缺少面积和噪声');
    comparison += note(requirement + t(
      '. D* remains unverified. Obtain independent noise and area records for this operating point.',
      '。D* 仍未得到独立核实。请核对同一工作条件下的噪声记录和面积依据。'
    ));
  } else if (o.comparisons.some((x) => x.key === 'detectivity' && x.outside)) {
    comparison += note(
      t('The reported D* would require ', '要得到报告的 D*，') +
        '<b>' +
        withUnit(o.impliedASD * 1e15, 'fA/√Hz') +
        '</b>' +
        t(' at the given area, or ', ' 为固定面积时所需的噪声密度，或 ') +
        '<b>' +
        withUnit(o.impliedArea * 100, 'mm²') +
        '</b>' +
        t(
          ' at the given noise. Check the noise model and area convention.',
          ' 为固定噪声时所需的面积。请核实噪声模型与面积定义。'
        ),
      'attention'
    );
  }
  const action = o.state === 'calculated' ? ''
    : o.state === 'incomplete' ? status(true, '', t('Incomplete', '核查未完成'))
    : status(o.state === 'review', t('Within tolerance', '在容差内'), outside + t(' to review', ' 项需核查'));
  html += tile(t('Reported vs calculated', '报告值与计算值'), comparison, action);
  if (o.uncertainty) {
    const u = o.uncertainty, sig = symbol[u.opticalQuantity];
    const rows = keys.filter((k) => v[k] !== null).map((k) => {
      const m = u.metrics[k];
      return [symbol[k], m ? withUnit(m.absolute, unit[k], 5) : '—',
        m ? fmt(m.relativePct, 5) + '%' : '—', m ? fmt(m.independentPct, 5) + '%' : '—'];
    });
    let body = table(
      [t('Metric', '指标'), t('Standard u', '标准不确定度'), t('Relative u', '相对不确定度'),
        t('If independent', '若相互独立')], rows
    ) + overline('ρ(' + sig + ', iₙ) = ' + fmt(u.rhoSignalNoise, 5) +
      '  ·  ρ(' + sig + ', A) = ' + fmt(u.rhoSignalArea, 5) + t(
        '. Other input correlations are zero. EQE uncertainty in % is in percentage points in the standard u column.',
        '。其他输入相关系数为零。标准不确定度一栏中的 EQE 以百分点表示。'
      ));
    if (keys.some((k) => v[k] !== null && u.metrics[k] === null))
      body += note(t('A dash means a required uncertainty is missing. Supply the uncertainties for that metric or leave it unquantified.',
        '横线表示尚缺必要的不确定度输入。请补充该指标所需的不确定度，或保留为空。'));
    body += overline(t(
      'First-order propagation for small changes (k = 1). The calculation excludes model errors and uncertainty in reported claims. It leaves the tolerance check unchanged.',
      '采用小扰动的一阶传播（k = 1）。不包含模型误差及报告值本身的不确定度，不改变容差核查。'
    ));
    html += tile(t('Measurement uncertainty', '测量不确定度'), body);
  }
  const refList = [
    [source, o.noise, v.detectivity],
    [t('Shot noise only', '仅散粒噪声'), o.shotASD, o.shotD],
    [t('Thermal noise only', '仅热噪声'), o.thermalASD, o.thermalD],
    [
      t('Implied by reported D*', '由报告 D* 反推'),
      o.impliedASD,
      o.reportedD,
    ],
  ];
  if (v.detectivity !== null) {
    const data = refList.filter(
      ([, i, d], j) =>
        i > 0 && d > 0 && !((j === 1 && o.noiseMode === 'shot') || (j === 2 && o.noiseMode === 'thermal'))
    );
    const xVals = data.map((x) => x[1] * 1e15);
    const a = Math.log10(Math.min(...xVals)) - 0.35,
      b = Math.log10(Math.max(...xVals)) + 0.35;
    const fn = (x) => (v.response * Math.sqrt(o.conditions.area) * 1e15) / x;
    const curve = Array.from({ length: 101 }, (_, k) => {
      const x = 10 ** (a + ((b - a) * k) / 100);
      return { x, y: fn(x) };
    });
    for (const x of xVals) curve.push({ x, y: fn(x) });
    curve.sort((x, y) => x.x - y.x);
    html += plot({
      title: t('Detectivity versus assumed noise', '比探测率与假设噪声的关系'),
      xLabel: t('Current noise ASD (fA/√Hz)', '电流噪声幅度谱密度 (fA/√Hz)'),
      xUnit: 'fA/√Hz',
      yLabel: 'D* (Jones)',
      xlog: true,
      ylog: true,
      series: [
        { name: 'D*', data: curve, noDots: true },
        ...data.map(([name, x, y]) => ({ name, data: [{ x: x * 1e15, y }] })),
      ],
      focus: curve.findIndex((p) => p.x === o.noise * 1e15),
      caption: t(
        'Calculated sensitivity curve at fixed area and responsivity. Each marker is an alternative noise basis. The horizontal axis is noise density.',
        '固定面积和响应度时的计算曲线。标记表示不同噪声依据。横坐标为噪声密度。'
      ),
    });
  }
  if (refList.some((v) => v[1] !== null)) {
    html += tile(
      t('Noise reference values', '噪声参考值'),
      table(
        [t('Basis', '依据'), 'iₙ (fA/√Hz)', 'D* (Jones)'],
        refList
          .filter(
            ([, i], j) =>
              i !== null &&
              !((j === 1 && o.noiseMode === 'shot') || (j === 2 && o.noiseMode === 'thermal'))
          )
          .map(([name, i, d]) => [name, fmt(i * 1e15), fmt(d)])
      ) +
        overline(
          t(
            'The two ideal component models omit other noise. The shot estimate uses the magnitude of dark current.',
            '两种理想分量模型均未包含其他噪声，散粒噪声使用暗电流幅值。'
          )
        )
    );
  }
  return (
    html +
    notes(o.flags, [
      t(
        'Match electrical bandwidth, optical overlap, wavelength and operating conditions. The calculation checks internal consistency only.',
        '请核对电学带宽、光斑重叠面积、波长和工作条件。此处仅核查内部一致性。'
      ),
    ]) +
    formula('performance')
  );
}
function spectrumResult(o, plot, view) {
  const hz = o.sweep === 'frequency';
  const hasClaims = !!(o.worstD || o.worstCross);
  const metricsList = [[t('Points', '数据点'), o.count, o.xUnit + ' · ' + interval(o.range, 4)]];
  if (hz) metricsList.push([t('Band RMS', '带内 RMS'), fmt(o.rms), 'A']);
  if (o.peakR) metricsList.push([t('Peak R', 'R 峰值'), fmt(o.peakR.value), 'A/W']);
  if (o.peakD) metricsList.push([t('Peak D*', 'D* 峰值'), fmt(o.peakD.value), 'Jones']);
  if (!hz && metricsList.length < 4)
    metricsList.push([t('Peak EQE', 'EQE 峰值'), fmt(Math.max(...o.points.map((p) => p.eqe))), '%']);
  let html = metrics(
    t('Spectral summary', '谱线概况'),
    metricsList,
    hz ? t('Frequency sweep', '频率扫描') : t('Wavelength sweep', '波长扫描')
  );
  const keys = (
    hz ? ['noise', 'response', 'detectivity', 'nep'] : ['response', 'eqe', 'detectivity', 'nep', 'noise']
  ).filter((key) => o.points[0][key] !== null);
  const preferred = hz ? 'noise' : o.sourceQuantity === 'efficiency' ? 'eqe' : 'response';
  const key = keys.includes(view.quantity) ? view.quantity : preferred;
  const label = symbol[key] + ' (' + unit[key] + ')';
  const reported =
    key === 'detectivity' && o.worstD ? 'reportedD' : o.worstCross?.key === key ? 'reportedCross' : null;
  const series = [{ name: metric(key), data: o.points.map((p) => ({ x: p.x, y: p[key], row: p.row })) }];
  if (reported)
    series.push({
      name: t('Reported', '报告值'),
      data: o.points.map((p) => ({ x: p.x, y: p[reported] })),
    });
  const scale = view.scale || (hz ? 'both' : 'linear');
  const control = `<div class="row control">${choose('quantity', t('Quantity', '物理量'), Object.fromEntries(keys.map((k) => [k, symbol[k] + ' · ' + metric(k)])), key)}${choose('scale', t('Axes', '坐标轴'), { linear: t('Linear', '线性'), x: t('Log x', 'x 对数'), y: t('Log y', 'y 对数'), both: t('Log x & y', '双对数') }, scale)}</div>`;
  html += plot({
    title: t('Spectral profile', '谱线'),
    control,
    xLabel: hz ? t('Frequency (Hz)', '频率 (Hz)') : t('Wavelength (nm)', '波长 (nm)'),
    xUnit: o.xUnit,
    yLabel: label,
    series,
    xlog: ['x', 'both'].includes(scale),
    ylog: ['y', 'both'].includes(scale),
    read: (p) => rowText(p.row) + ' · ' + short(p.x, 5) + ' ' + o.xUnit,
    caption: t(
      'Line segments connect the supplied coordinates. Use the slider to inspect values and the CSV export for every row.',
      '连线按输入坐标绘制。可使用滑块查看具体数值，CSV 导出包含所有行。'
    ),
  });
  if (hasClaims) {
    const comp = [
      [o.worstD, o.beyondD],
      [o.worstCross, o.beyondCross],
    ].filter(([a]) => a);
    const rows = comp.map(([a, beyond]) => [
      symbol[a.key],
      beyond + ' / ' + o.count,
      rowText(a.row),
      fmt(a.calculated),
      fmt(a.reported),
      signedPct(a.deltaPct),
    ]);
    html += tile(
      t('Largest differences', '最大相对差'),
      table(
        [
          t('Metric', '指标'),
          t('Outside', '超容差'),
          t('Source', '来源'),
          t('Calculated', '计算值'),
          t('Reported', '报告值'),
          'Δ',
        ],
        rows
      ) + overline(relativeHint(o.tolerancePct)),
      status(o.beyondD + o.beyondCross > 0)
    );
  }
  if (hz) {
    const { powerLawRMS, deltaPct, mostSensitive } = o.interpolation;
    const items = [
      [t('Linear PSD (default)', '功率谱密度线性插值（默认）'), withUnit(o.rms, 'A', 6)],
      [t('Power law between points', '相邻点间幂律插值'), withUnit(powerLawRMS, 'A', 6)],
      [t('Change in RMS', 'RMS 相对变化'), signedPct(deltaPct)],
    ];
    if (mostSensitive) items.push([
      t('Largest change in interval power', '区间噪声功率变化最大处'),
      rowsText(mostSensitive.first, mostSensitive.last),
    ]);
    html += tile(t('How much does interpolation matter?', '插值方法影响多大？'),
      summary(items) + overline(t(
        'Both estimates cover the same frequencies. A difference shows how the assumed curve between samples affects RMS. Check the original frequency bins, spurs and filtering.',
        '两个估计覆盖相同频段。差值反映采样点间曲线假设对 RMS 的影响。请核实原始频率分箱、窄带峰和滤波设置。'
      ))
    );
  }
  const peaks = [];
  if (o.peakR) peaks.push([t('Highest R', '最大 R'), valueAt(o.peakR, 'A/W')]);
  if (o.peakD) peaks.push([t('Highest D*', '最大 D*'), valueAt(o.peakD, 'Jones')]);
  peaks.push([t('Widest / median interval', '最大间隔 / 中位间隔'), fmt(o.gapRatio) + '×']);
  html += tile(
    t('Sampled points', '采样点'),
    summary(peaks) +
      overline(
        t(
          'Peak values are restricted to the supplied grid. Different quantities can peak at different coordinates.',
          '峰值仅限输入网格，不同物理量可在不同坐标达到峰值。'
        )
      )
  );
  return html + notes(o.flags) + formula('spectrum');
}
function traceResult(o, plot) {
  const scan = o.method === 'residual',
    p = o.points,
    first = p[0],
    last = p.at(-1);
  const dir = o.reversed ? t('B reversed', 'B 反向') : t('B as supplied', 'B 原始方向');
  const pairLabel = t('Aligned pair', '配对序号');
  const read = (_, k) => 'A ' + rowText(p[k].rowA) + ' · B ' + rowText(p[k].rowB);
  const series = (name, key) => ({
    name,
    data: p.map((v, j) => ({ x: j + 1, y: v[key] })),
    noDots: o.count > 60,
  });
  const caption = t(
    'Pairs are numbered within the selected overlap. The slider gives original A and B row numbers.',
    '配对序号从所选重叠段起点开始。滑块显示原始 A、B 行号。'
  );
  const base = { xLabel: pairLabel, xUnit: '', read, caption };
  const fields = [
    [t('Source rows A', 'A 原始行'), rowsText(first.rowA, last.rowA)],
    [t('Source rows B', 'B 原始行'), rowsText(first.rowB, last.rowB)],
    [t('Samples available in A / B', 'A / B 可用样本'), o.lengthA + ' / ' + o.lengthB],
    [t('Lag of oriented B', '调整方向后 B 的位移'), fmt(o.lag)],
  ];
  let html = '';
  if (scan) {
    const value = (r) =>
      r === null
        ? '—'
        : Math.abs(r) < 1 && Math.abs(r) > 0.99995
          ? (r < 0 ? '≈ −1' : '≈ 1') + '<sup>†</sup>'
          : fmt(r, 6);
    const domain = o.domain === 'log' ? 'log₁₀' : t('Linear', '线性');
    html += metrics(
      t('Strongest residual alignment', '最强残差对齐'),
      [
        [t('Residual r', '残差 r'), value(o.residualR), t('Pearson correlation', '皮尔逊相关')],
        [t('Signal r', '信号 r'), value(o.rawR), domain],
        [t('Matched pairs', '配对数'), o.count, t('Interior samples', '内部样本')],
        [t('Windows tried', '尝试窗口'), o.trials, fmt(o.eligible, 6) + t(' usable', ' 可用')],
      ],
      dir
    );
    if ([o.residualR, o.rawR].some((v) => Math.abs(v) > 0.99995 && Math.abs(v) < 1)) {
      html += overline(
        '† ' +
          t('Stored correlation', '存储的相关系数') +
          ' · ' +
          t('Residual', '残差') +
          ' ' +
          esc(o.residualR) +
          ' · ' +
          t('Signal', '信号') +
          ' ' +
          esc(o.rawR)
      );
    }
    if (o.trials > 1) {
      const w = o.referenceWindow;
      const reference = w.residualR === null ? t('Unresolved', '无法分辨') : fmt(w.residualR, 6);
      html += tile(
        t('How much did the search change r?', '搜索对相关系数的影响'),
        table(
          [t('Window', '窗口'), t('Rows A', 'A 行号'), t('Rows B', 'B 行号'), t('Residual r', '残差 r')],
          [[t('First at lag 0', '零位移首个窗口'), w.rowsA.join(' → '), w.rowsB.join(' → '), reference],
            [t('Best |r|', '最大 |r|'), rowsText(first.rowA, last.rowA), rowsText(first.rowB, last.rowB), value(o.residualR)]]
        ) + overline(t(
          'The reference uses the first zero-lag window in the first selected direction. The search picks the largest absolute r. Overlapping windows are dependent. Use unrelated controls with the same acquisition settings.',
          '参照值取首个所选方向下零位移的第一个窗口，搜索则选取绝对相关系数最大者。重叠窗口并不独立。建议使用采集条件一致且无关的对照。'
        ))
      );
    }
    if (o.controls) {
      const { rows, comparable, reaching, totalTrials } = o.controls;
      const tally = comparable
        ? t('Controls with a peak |r| at least as high as the selected pair', '最大 |r| 不低于目标配对的对照数')
        : t('No control covered the same usable windows', '没有对照覆盖相同的可用窗口');
      const describe = (row) => row.status === 'flat' ? t('Flat', '无变异')
        : row.status === 'differentWindows' ? t('Different windows', '窗口不同')
        : row.reaches ? t('At least as high', '达到或超过') : t('Lower', '较低');
      html += tile(
        t('Same search on control traces', '对照曲线的相同搜索'),
        summary([
          [tally, comparable ? reaching + ' / ' + comparable : '—'],
          [t('Total windows including controls', '含对照的窗口总数'), totalTrials],
        ]) +
        table(
          [t('Against A', '与 A 比较'), t('Peak |r|', '最大 |r|'), t('Usable', '可用'), t('Comparison', '对比')],
          rows.map((row) => [esc(row.column), row.residualR === null ? '—' : value(Math.abs(row.residualR)),
            row.eligible + ' / ' + row.trials, describe(row)])
        ) + overline(t(
          'Each control replaces B. Only identical sets of usable windows count. This tally describes these controls only. It gives no p-value or verdict about data origin. Save JSON for lags and source rows.',
          '各对照列分别替代 B。仅统计可用窗口集合完全相同的对照。计数只描述所选对照，不能用作 p 值或判断数据来源。保存 JSON 可查看位移和原始行号。'
        ))
      );
    }
    html += plot({
      ...base,
      title: t('Residual fingerprints', '残差指纹'),
      yLabel: t('Standardized residual', '标准化残差'),
      series: [series('A', 'resAZ'), series('B', 'resBZ')],
    });
    if (o.rawR !== null)
      html += plot({
        ...base,
        title: t('Aligned signals', '对齐信号'),
        yLabel: t('Standardized signal', '标准化信号') + ' · ' + domain,
        series: [series('A', 'aZ'), series('B', 'bZ')],
      });
    fields.push(
      [t('Trend width', '趋势宽度'), 2 * o.radius + 1],
      [t('Fit slope', '拟合斜率'), fmt(o.slope, 7)],
      [t('Fit intercept', '拟合截距'), fmt(o.intercept, 7)],
      [t('Fit RMSE', '拟合 RMSE'), fmt(o.rmse)]
    );
    html += tile(
      t('Alignment details', '对齐详情'),
      summary(fields) +
        overline(
          t(
            'Shift is in samples. The maximum absolute residual correlation selects the window. The fit predicts B from A in the selected signal scale before standardizing.',
            '位移以样本为单位。以残差相关系数绝对值最大的窗口为准。回归在标准化之前按所选信号尺度用 A 预测 B。'
          )
        )
    );
  } else {
    html += metrics(
      t('Specified rule', '指定规则'),
      [
        [t('Exact matches', '完全相符'), o.matches, '/ ' + o.count],
        [t('Longest run', '最长连续段'), o.longest, t('Consecutive pairs', '连续配对数')],
        [t('Other pairs', '其余配对'), o.count - o.matches, t('Different values', '不同数值')],
      ],
      dir
    );
    html += plot({
      ...base,
      title: t('Predicted and supplied values', '预测值与输入值'),
      yLabel: t('B in supplied units', 'B（输入单位）'),
      series: [series(t('Supplied B', '输入 B'), 'b'), series(t('Predicted B', '预测 B'), 'predicted')],
    });
    html += plot({
      ...base,
      title: t('Difference after the rule', '变换后差值'),
      yLabel: t('B − predicted B', 'B − 预测 B'),
      series: [series('Δ', 'difference')],
    });
    if (o.bestRun)
      fields.push(
        [t('Longest run A', 'A 最长连续段'), rowsText(o.bestRun.startA, o.bestRun.endA)],
        [t('Longest run B', 'B 最长连续段'), rowsText(o.bestRun.startB, o.bestRun.endB)]
      );
    fields.push([t('Distinct predicted display values', '不同预测显示值'), o.levels]);
    html += tile(
      t('Alignment details', '对齐详情'),
      summary(fields) +
        overline(
          t(
            'Pair equality uses exact decimal arithmetic. Plotting and CSV display use floating-point values.',
            '配对相等性以精确十进制运算判断。图形与 CSV 使用浮点显示值。'
          )
        )
    );
  }
  return html + notes(o.flags) + formula(o.method);
}
function statResult(o, plot) {
  const extra = [],
    calc = t('Calculated', '计算值'),
    claim = t('Reported', '报告值');
  let html = '';
  const convention = o.rounded ? t('Rounded', '按末位取整') : t('Exact inputs', '精确输入');
  if (o.model === 'histogram') {
    const has = o.reportedSum !== null;
    const series = [{ name: calc, data: o.bins.map((p) => ({ x: p.bin, y: p.observed })) }];
    if (has) series.push({ name: claim, data: o.bins.map((p) => ({ x: p.bin, y: p.reported })) });
    html = metrics(
      t('Reconstructed histogram', '重建直方图'),
      [
        [t('In range', '区间内'), o.inRange, '/ ' + o.n],
        [t('Mean', '均值'), fmt(o.mean), t('All rows', '所有行')],
        [t('SD', '标准差'), fmt(o.sd), t('All rows', '所有行')],
        [
          t('Different bins', '计数不同'),
          has ? o.different : '—',
          has ? '/ ' + o.bins.length : t('No comparison', '无对比'),
        ],
      ],
      t('Equal width', '等宽区间')
    );
    const read = (p, k) =>
      '[' +
      short(o.bins[k].left, 6) +
      ', ' +
      short(o.bins[k].right, 6) +
      (k === o.bins.length - 1 ? ']' : ')');
    html += plot({
      title: t('Counts by bin', '各区间计数'),
      bars: true,
      series,
      read,
      xLabel: t('Bin number', '区间序号'),
      yLabel: t('Count', '计数'),
      caption: t(
        'The rightmost endpoint is included. Move the slider to display a bin and its counts.',
        '包含最右端点。移动滑块查看对应区间与计数。'
      ),
    });
    html += tile(
      t('Counts and endpoints', '计数与端点'),
      summary([
        [t('Observed range', '实际范围'), interval([o.minimum, o.maximum])],
        [t('Bin width', '区间宽度'), fmt(o.width)],
        [t('Below / above limits', '低于下限 / 高于上限'), o.below + ' / ' + o.above],
        [t('Reported total', '报告总数'), has ? o.reportedSum : '—'],
      ]) +
        (has && o.different
          ? table(
              [t('Bin', '区间'), calc, claim, 'Δ'],
              o.bins
                .filter((b) => b.delta !== 0)
                .slice(0, 20)
                .map((b) => [read(null, b.bin - 1), b.observed, b.reported, b.delta])
            )
          : '') +
        (o.different > 20
          ? overline(
              t(
                'Showing the first 20 differences. Export CSV for all bins.',
                '仅显示前 20 处不同。导出 CSV 可查看所有区间。'
              )
            )
          : ''),
      has ? status(o.outside, t('Counts agree', '计数一致')) : ''
    );
    extra.push(
      t(
        'Verify inclusion rules, weighting, plotted axis limits, bin edges and whether the source was rounded before plotting.',
        '请核对纳入标准、权重、绘图轴限、区间边界及绘图前的取整处理。'
      )
    );
  } else {
    const outcome = o.conflict
      ? t('Outside the stated constraints', '与给定条件不相容')
      : t('No conflict in this check', '此项核查未见冲突');
    html = `<section class="verdict ${o.conflict ? 'question' : 'neutral'}"><span>${convention} · n = ${o.n}</span><h2>${outcome}</h2>
      <p>${t('This conclusion depends on the inputs, definitions and assumptions below.', '结论取决于以下输入、定义和假设。')}</p></section>`;
    if (o.model === 'range') {
      const rangeText = o.extremes === 'minimum' ? '≥ ' + fmt(o.meanBounds[0], 6)
        : o.extremes === 'maximum' ? '≤ ' + fmt(o.meanBounds[1], 6) : interval(o.meanBounds, 6);
      const sdName = o.den === o.n ? t('Population SD', '总体标准差') : t('Sample SD', '样本标准差');
      const rows = [
        [t('Mean', '均值'), interval(o.reportedMean, 6), rangeText],
        [sdName, interval(o.reportedSD, 6), interval(o.jointSDBounds, 6)],
      ];
      const reason =
        o.reason === 'mean'
          ? t(
              'The mean cannot fit the supplied extremes. The SD check was skipped.',
              '均值与所给实测极值不相容，已跳过标准差核查。'
            )
          : o.reason === 'sd'
            ? t(
                'The reported spread falls outside the bounds for the selected SD convention.',
                '所报离散度超出所选标准差定义的允许范围。'
              )
            : t(
                'Both stated intervals overlap their respective bounds.',
                '两个报告区间分别与相应的允许范围有交集。'
              );
      html += tile(
        t('Mean and standard deviation', '均值与标准差'),
        table([t('Metric', '指标'), claim, t('Allowed bounds', '允许范围')], rows) +
          note(reason, o.outside ? 'attention' : '')
      );
      if (o.interpretations) {
        const types = [
          ['sample', t('Sample SD', '样本标准差')],
          ['population', t('Population SD', '总体标准差')],
          ['sem', t('Standard error (SEM)', '均值标准误 (SEM)')],
        ];
        html += tile(
          t('What does ± mean?', '± 代表什么？'),
          table(
            [t('Definition', '定义'), t('Bounds', '界限'), t('Same ± value', '同一 ± 数值')],
            types.map(([key, label]) => {
              const test = o.interpretations[key];
              return [label, interval(test.bounds, 6),
                test.outside ? '<span class="rustText">' + t('Outside', '超出') + '</span>' : t('Overlaps', '有交集')];
            })
          ) + overline(t(
            'The headline uses the selected SD convention. SEM uses sample SD divided by √n for independent observations. Confirm the definition in the measurement record.',
            '上方结论按所选标准差定义给出。对独立观测，均值标准误为样本标准差除以 √n。请从测量记录核实实际定义。'
          ))
        );
      }
      extra.push(
        o.rounded
          ? t(
              'Rounded values use conservative outer bounds. Feasibility inside these bounds is not guaranteed. Verify the observed endpoints, n, weights, SD versus standard error and the divisor.',
              '取整值采用保守的外界限。落在界内不能保证存在可行样本。请核对实测极值、样本量、权重、标准差与标准误及分母。'
            )
          : t(
              'Exact-input limits assume continuous unweighted observations and at least one occurrence of each supplied endpoint. A missing endpoint has no additional limit.',
              '精确输入假设未加权的连续观测，所给极值均至少出现一次。未给出的极值不另加限制。'
            )
      );
    } else if (o.model === 'count') {
      const valid = o.outside ? t('None', '无') : o.least === o.most ? o.least : o.least + ' – ' + o.most;
      html += tile(
        t('Whole-count reconstruction', '整数计数复算'),
        summary([
          [t('Possible totals', '可行总数'), valid],
          [t('Number of feasible integers', '可行整数个数'), o.possible],
          [t('Nearest integer total', '最近的整数总计'), o.nearestTotal],
          [t('Reconstructed value', '复算值'), fmt(o.reconstructed, 8) + (o.rate ? '%' : '')],
        ])
      );
      extra.push(
        t(
          'Confirm the denominator, excluded observations, weights and any averaging across devices or runs. The integer decision uses decimal arithmetic.',
          '请核实分母、排除项、权重及跨器件或多次实验的平均。整数判定采用十进制运算。'
        )
      );
    } else if (o.model === 'product') {
      if (o.pairing) {
        html += tile(
          t('Two possible pairings', '两种可能的配对'),
          summary([
            [t('Same order', '同序配对'), interval(o.pairing.same, 7)],
            [t('Opposite order', '逆序配对'), interval(o.pairing.opposite, 7)],
          ]) + note(o.pairing.outside
            ? t('Neither pairing permits this mean product. Confirm that the same two rows supplied all five summaries.',
                '两种配对均无法得到所报乘积均值。请确认五项统计量是否来自同两行数据。')
            : t('The reported interval overlaps at least one pairing. Check the original row order.',
                '报告区间与至少一种配对有交集。请核对原始行顺序。'),
            o.pairing.outside ? 'attention' : '')
        );
      }
      html += tile(
        t('Covariance bound', '协方差界限'),
        summary([
          [t('Product of the two means', '两个均值的乘积'), fmt(o.centerProduct, 7)],
          [t('Reported mean product interval', '所报乘积均值区间'), interval(o.reported, 7)],
          [t('Allowed outer interval', '允许外区间'), interval(o.bounds, 7)],
          [t('Implied |r| at printed centers', '按显示中心值所需 |r|'), fmt(o.requiredAbsoluteR, 7)],
          [t('Covariance limit at centers', '按中心值所限协方差'), fmt(o.centerLimit, 7)],
        ])
      );
      extra.push(
        t(
          'The inequality follows from Cauchy–Schwarz. Use the same paired observations in the same units. The central correlation is descriptive. The interval test decides the displayed result.',
          '此不等式来自柯西–施瓦茨不等式。须为相同的配对观测且单位一致。中心值相关系数仅作描述，显示结论按区间判断。'
        )
      );
    } else {
      html += tile(
        t('Common MSE interval', '共同 MSE 区间'),
        table(
          [t('Constraint', '约束'), t('Lower', '下限'), t('Upper', '上限')],
          o.constraints.map((x) => [
            x.id === 'r2' ? 'R²' : x.id.toUpperCase(),
            fmt(x.lo, 7),
            fmt(x.hi, 7),
          ])
        ) +
          summary([
            [t('Intersection', '交集'), o.outside ? t('Empty', '空') : interval([o.lower, o.upper], 7)],
            [t('R² implied by central MSE', '由中心 MSE 推得的 R²'), fmt(o.impliedR2, 7)],
          ])
      );
      extra.push(
        t(
          'Verify identical target rows, scaling and weighting. Fold averages, adjusted R², squared correlation and out-of-sample definitions can differ.',
          '请核对同一目标行、尺度和权重。交叉验证各折平均、调整 R²、相关系数平方及样本外定义可能有差异。'
        )
      );
    }
    if (o.rounded)
      extra.push(
        t(
          'Rounding intervals include both ties and follow the final printed digit, including trailing zeros.',
          '取整区间包含两端的中点，按显示末位确定，末尾的零有意义。'
        )
      );
  }
  extra.push(
    t(
      'Request the original rows and calculation convention before drawing a conclusion about a discrepancy.',
      '说明差异前应核对原始行和计算约定。'
    )
  );
  return html + notes([], extra) + formula(o.model);
}
function acquisitionResult(o) {
  const freq = (v) => withUnit(v, 'Hz', 6);
  const rows = [
    [
      t('Nyquist limit', '奈奎斯特频率'),
      freq(o.nyquist),
      freq(o.upper),
      status(o.flags.includes('nyquist')),
    ],
    [
      t('One full segment', '一个完整段'),
      withUnit(o.minimumSeconds, 's', 6),
      withUnit(o.duration, 's', 6),
      status(!o.segments),
    ],
  ];
  if (o.rbw !== null)
    rows.push([
      t('Window ENBW', '窗口 ENBW'),
      freq(o.enbw),
      freq(o.rbw),
      status(o.flags.includes('rbw')),
    ]);
  if (o.low !== null)
    rows.push([
      t('One cycle / segment', '一周期 / 段'),
      freq(o.intrinsic),
      freq(o.low),
      status(o.flags.includes('subcycle')),
    ]);
  if (o.cutoff !== null)
    rows.push([
      t('Analog cutoff', '模拟截止频率'),
      freq(o.cutoff),
      freq(o.upper),
      status(o.flags.includes('cutoff')),
    ]);
  const ratio = (100 * o.upper) / o.nyquist;
  let html = metrics(
    t('Sampling summary', '采样概况'),
    [
      [t('Nyquist', '奈奎斯特频率'), fmt(o.nyquist), 'Hz'],
      [t('Grid spacing', '网格间隔'), fmt(o.bin), 'Hz'],
      ['ENBW', fmt(o.enbw), 'Hz'],
      [t('Full segments', '完整分段'), o.segments, t('Available', '可用')],
    ],
    o.window.toUpperCase()
  );
  html += tile(
    t('Frequency coverage', '频率覆盖'),
    `<div class="coverage"><div class="row"><span>${t('Upper frequency / Nyquist', '频率上限 / 奈奎斯特频率')}</span><b>${fmt(ratio)}%</b></div>
      <div class="track"><i style="width:${Math.min(100, ratio)}%" class="${ratio > 100 ? 'over' : ''}"></i></div></div>` +
      table(
        [t('Criterion', '指标'), t('Reference', '参考值'), t('Reported', '报告值'), t('Check', '核查')],
        rows
      ) +
      overline(
        t(
          'Checks assume the stated upper frequency is a direct baseband frequency. Window bandwidth is a reference for comparison.',
          '假设最高频率为直接测得的基带频率。窗函数带宽仅用作比较参照。'
        )
      )
  );
  html += tile(
    t('Record and response', '记录与响应'),
    summary([
      [t('Estimated sample count', '估算采样数'), o.available],
      [t('Whole-record 1/T', '全记录 1/T'), freq(o.recordHz)],
      [t('Segment 1/T', '分段 1/T'), freq(o.intrinsic)],
      [t('Window ENBW factor', '窗函数 ENBW 因子'), fmt(o.winFactor, 7)],
      [t('Single-pole bandwidth from rise time', '由上升时间推得的单极点带宽'), freq(o.bandwidth)],
    ])
  );
  return (
    html +
    notes(o.flags, [
      t(
        'The segment count assumes a contiguous record, no dropped samples and full windows. Check anti-alias filters and analog calibration separately.',
        '分段数假设记录连续、无丢样、使用完整窗口。请另核实抗混叠滤波与模拟标定。'
      ),
    ]) +
    formula('acquisition')
  );
}
function results(result, view = {}, compact = false) {
  const plots = [];
  function plot(spec) {
    spec.origin = originName(result.origin);
    plots.push(spec);
    return card(spec, plots.length - 1, compact);
  }
  const render = {
    performance: pointResult,
    spectrum: spectrumResult,
    traces: traceResult,
    statistics: statResult,
    acquisition: acquisitionResult,
  };
  const html = render[result.mode](result.output, plot, view);
  return { html, plots };
}
module.exports = { results };
