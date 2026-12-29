'use strict';
const { U, missing } = require('./base');
const { sources } = require('./compare');
const { budgetKeys } = require('./uncertainty');
const { t, esc, icon, table, sourceName } = require('./view');
const { parseTable, colName } = require('./tables');
const description = (mode) =>
  ({
    performance: t(
      'Reconstruct detector metrics at one operating point.',
      '在同一工作点复算探测器指标。'
    ),
    spectrum: t(
      'Check noise versus frequency or optical response versus wavelength.',
      '核查噪声频谱或随波长变化的光响应。'
    ),
    traces: t('Compare two numeric records by sample index.', '按采样顺序比较两组数值。'),
    statistics: t(
      'Test mathematical constraints under stated assumptions.',
      '在给定前提下核查统计约束。'
    ),
    acquisition: t('Check sampling, FFT settings and bandwidth.', '核查采样、FFT 设置及带宽。'),
  })[mode];
const title = (mode) =>
  ({
    performance: t('Performance verification', '性能核查'),
    spectrum: t('Spectral analysis', '谱线分析'),
    traces: t('Trace comparison', '曲线比较'),
    statistics: t('Statistical consistency', '统计一致性'),
    acquisition: t('Acquisition settings', '采集设置'),
  })[mode];
const exampleName = (k) =>
  ({
    diode: t('Photodiode at 850 nm', '850 nm 光电二极管'),
    'missing-noise': t('D* with missing noise data', '缺少噪声数据的 D*'),
    calibration: t('Shared calibration and uncertainty', '共同标定与不确定度'),
    'sparse-noise': t('Four points on a 1/f spectrum', '1/f 谱的四个点'),
    controls: t('Short windows on unrelated traces', '无关曲线的短窗口搜索'),
    'three-devices': t('Three devices and a rounded SD', '三个器件与取整标准差'),
    'one-extreme': t('One extreme and an ambiguous ±', '单个极值与含义不明的 ±'),
    pairings: t('Only two possible pairings', '只有两种配对'),
    frequency: t('Noise versus frequency', '噪声频谱'),
    wavelength: t('Responsivity versus wavelength', '响应度光谱'),
    residual: t('Reversed signals', '反向信号'),
    transform: t('Scaled and rounded values', '缩放与取整'),
    range: t('Range, mean and SD', '极值、均值和标准差'),
    count: t('Whole counts', '整数计数'),
    product: t('Mean of a product', '乘积均值'),
    regression: t('Regression errors', '回归误差'),
    histogram: t('Histogram and raw values', '直方图和原始值'),
    fft: t('FFT settings', 'FFT 设置'),
  })[k];
function choices(list, label) {
  return Object.fromEntries(list.map((k) => [k, label(k)]));
}
function opts(options, selected) {
  return Object.entries(options)
    .map(
      ([key, value]) =>
        `<option value="${esc(key)}"${key === selected ? ' selected' : ''}>${esc(value)}</option>`
    )
    .join('');
}
function preview(data) {
  if (!data.trim()) return '';
  let grid;
  try {
    grid = parseTable(data);
  } catch {
    return '';
  }
  const { rows, cols } = grid;
  const text = t(`${rows.length} rows · ${cols} columns`, `${rows.length} 行 · ${cols} 列`);
  const head = ['#', ...Array.from({ length: Math.min(cols, 14) }, (_, i) => colName(i))];
  const sample = rows
    .slice(0, 5)
    .map((row, i) => [String(i + 1), ...head.slice(1).map((_, j) => esc((row[j] || '').slice(0, 48)))]);
  return `<details class="sample"><summary>${t('Preview', '预览')} · ${text}</summary>${table(head, sample, 'compact')}<p class="hint">${t('First 5 rows and up to 14 columns.', '前 5 行，最多 14 列。')}</p></details>`;
}
function form(sheet) {
  const s = sheet.input,
    m = sheet.meta,
    fields = [],
    labels = {};
  const blocks = [];
  const link = (key, name, value, extra = '') => {
    labels[key] = name;
    if (!missing(value)) fields.push([name, String(value) + extra]);
  };
  const hint = (msg) => `<p class="hint">${msg}</p>`;
  function group(label, ...items) {
    blocks.push(`<section class="group"><h2>${label}</h2>${items.join('')}</section>`);
  }
  const dual = (a, b) => `<div class="dual">${a}${b}</div>`;
  function field(key, label, config = {}) {
    const { type, suffix, placeholder = '', meta = false, style = '' } = config;
    const v = (meta ? m : s)[key],
      attr = meta ? 'data-meta' : 'data-key';
    const unit = type ? s[key + 'Unit'] : suffix;
    if (!meta)
      link(
        key,
        (key.startsWith('reported_') ? t('Reported ', '报告 ') : '') + label,
        v,
        unit ? ' ' + unit : ''
      );
    const id = 'i_' + key,
      entry = `<input id="${id}" ${attr}="${key}" type="text" value="${esc(v)}" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="${meta ? 400 : 80}" placeholder="${esc(placeholder)}">`;
    let after = '';
    if (type && Object.keys(U[type]).length > 1) {
      labels[key + 'Unit'] = label;
      after = `<select class="unitPick" data-key="${key}Unit" aria-label="${esc(label)} ${t('unit', '单位')}">${opts(
        choices(Object.keys(U[type]), (x) => x),
        unit
      )}</select>`;
    } else if (unit) after = `<span class="fixedUnit">${esc(unit)}</span>`;
    return `<div class="field ${style}"><label for="${id}">${esc(label)}</label><div class="inputWrap">${entry}${after}</div></div>`;
  }
  function choice(key, label, options, meta = false) {
    const v = (meta ? m : s)[key];
    if (!meta) link(key, label, options[v] ?? '');
    return `<div class="field"><label for="i_${key}">${esc(label)}</label><select id="i_${key}" ${meta ? 'data-meta' : 'data-key'}="${key}">${opts(options, v)}</select></div>`;
  }
  const column = (key, label, placeholder = '') => field(key, label, { style: 'column', placeholder });
  const unit = (key, label, type) =>
    choice(
      key,
      label,
      choices(Object.keys(U[type]), (x) => x)
    );
  const val = (key, label, type, placeholder) => field(key, label, { type, placeholder });
  const optional = t('Optional', '可选');
  const area = () => val('area', t('Active area', '有效面积'), 'area', optional);
  const threshold = () => field('tolerance', t('Relative tolerance', '相对容差'), { suffix: '%' });
  const sourcesList = choices(sources, sourceName);
  const dataBlock = () => {
    labels.data = t('Data table', '数据表');
    const data = `<button type="button" class="button upload" data-action="data">${icon('open')}${t('Import CSV, TSV or XLSX', '导入 CSV、TSV 或 XLSX')}</button>
      <label class="caption" for="i_data">${t('Or paste columns here', '也可在此粘贴数据列')}</label>
      <textarea id="i_data" rows="4" maxlength="2400000" data-key="data" spellcheck="false" wrap="off" placeholder="${t('Paste numbers and optional headers', '粘贴数据和可选表头')}">
${esc(s.data)}</textarea>
      <div id="preview">${preview(s.data)}</div>`;
    group(
      t('Source table', '源数据表'),
      data,
      dual(
        field('first', t('First data row', '起始数据行')),
        field('last', t('Last row', '结束行'), { placeholder: t('To end', '至末行') })
      ),
      hint(
        t(
          'Rows start at 1. Use column letters. Unknown units must be checked against the source.',
          '行号从 1 开始。列请填字母。单位须与来源核对。'
        )
      )
    );
  };
  if (sheet.mode === 'performance') {
    group(
      t('Operating point', '工作点'),
      dual(val('wavelength', t('Wavelength', '波长'), 'length', optional), area()),
      dual(
        val('bias', t('Bias', '偏压'), 'voltage', optional),
        val('frequency', t('Noise frequency', '噪声频率'), 'freq', optional)
      )
    );
    const signal = choice('signalMode', t('Input quantity', '输入量'), {
      net: t('Net photocurrent', '净光电流'),
      total: t('Light and dark currents', '光照电流及暗电流'),
      response: t('Responsivity', '响应度'),
      eqe: t('External quantum efficiency', '外量子效率'),
    });
    const power = s.powerMode === 'power';
    let light = '';
    if (['net', 'total'].includes(s.signalMode)) {
      const current =
        s.signalMode === 'net'
          ? val('net', t('Net current', '净电流'), 'current')
          : val('illuminated', t('Total light current', '光照总电流'), 'current');
      light = choice('powerMode', t('Optical calibration', '光功率标定'), {
        power: t('Incident power on device', '器件接收功率'),
        irradiance: t('Uniform irradiance × overlap', '均匀辐照度 × 重叠面积'),
      });
      light += power
        ? dual(current, val('power', t('Incident power', '入射功率'), 'power'))
        : current +
          dual(
            val('irradiance', t('Irradiance', '辐照度'), 'irradiance'),
            val('overlap', t('Illuminated overlap', '受光重叠面积'), 'area')
          );
    } else
      light =
        s.signalMode === 'response'
          ? val('response', t('Responsivity', '响应度'), 'response')
          : val('eqe', 'EQE', 'efficiency');
    group(
      t('Optical signal', '光信号'),
      signal,
      light,
      s.signalMode === 'total'
        ? hint(t('Both current entries must be signed.', '光照及暗电流均须保留符号。'))
        : ''
    );
    const noise = choice('noiseMode', t('Noise basis', '噪声依据'), {
      asd: t('Current noise · ASD', '电流噪声幅度谱密度 ASD'),
      psd: t('Current noise · PSD', '电流噪声功率谱密度 PSD'),
      rms: t('Integrated RMS + ENBW', '积分 RMS 和等效噪声带宽'),
      voltage: t('Voltage ASD + transimpedance', '电压 ASD 和跨阻'),
      shot: t('Model · Shot noise only', '模型 · 仅散粒噪声'),
      thermal: t('Model · Thermal noise only', '模型 · 仅热噪声'),
      none: t('No noise supplied', '未提供噪声'),
    });
    let density = '';
    if (s.noiseMode === 'asd')
      density = val('noise', t('Current noise ASD', '电流噪声幅度谱密度'), 'asd');
    if (s.noiseMode === 'psd') density = val('psd', t('Current noise PSD', '电流噪声功率谱密度'), 'psd');
    if (s.noiseMode === 'voltage')
      density = dual(
        val('vnoise', t('Voltage noise', '电压噪声'), 'voltageASD'),
        val('transfer', t('Gain |Zₜ|', '跨阻 |Zₜ|'), 'zt')
      );
    if (s.noiseMode === 'rms')
      density = dual(val('rms', t('RMS noise', '噪声有效值'), 'current'), val('enbw', 'ENBW', 'freq'));
    group(
      t('Noise and reference models', '噪声及参考模型'),
      noise,
      density,
      val(
        'dark',
        t('Dark current', '暗电流'),
        'current',
        s.signalMode === 'total' || s.noiseMode === 'shot' ? '' : optional
      ),
      dual(
        val('temperature', t('Temperature', '温度'), 'temp', s.noiseMode === 'thermal' ? '' : optional),
        val(
          'shunt',
          t('Shunt resistance', '并联电阻'),
          'resistance',
          s.noiseMode === 'thermal' ? '' : optional
        )
      ),
      hint(
        t(
          'Use a one-sided spectrum. Enter differential shunt resistance for the thermal estimate.',
          '使用单边谱。热噪声估计采用并联微分电阻。'
        )
      )
    );
    group(
      t('Reported values', '报告值'),
      dual(
        val('reported_response', 'R', 'response', optional),
        val('reported_eqe', 'EQE', 'efficiency', optional)
      ),
      dual(
        val('reported_nep', 'NEP', 'nep', optional),
        val('reported_detectivity', 'D*', 'detectivity', optional)
      ),
      threshold(),
      hint(
        t(
          'Compare values at the same wavelength, bias, temperature and frequency.',
          '仅比较相同波长、偏压、温度和频率下的数值。'
        )
      )
    );
    const [optical, sn, sa] = budgetKeys(s.signalMode);
    const sig = s.signalMode === 'eqe' ? 'EQE' : 'R';
    const hasBudget = [optical, sn, sa, 'uAreaPct', 'uNoisePct', 'uLambdaPct'].some((k) => !missing(s[k]));
    const percent = (key, label) => field(key, label, { suffix: '%', placeholder: optional });
    const corr = (key, label) => field(key, label, { placeholder: '0' });
    blocks.push(
      '<details class="group metadata" id="budget"' + (hasBudget ? ' open' : '') +
      '><summary>' + icon('performance') + t('Measurement uncertainty', '测量不确定度') + '</summary>' +
      hint(t('Enter relative standard uncertainties (k = 1) for the effective values. Leave unknowns blank. Use zero only for known exact inputs.',
        '请填入各量的相对标准不确定度（k = 1）。未知时留空，仅对已知精确量填零。')) +
      dual(percent(optical, 'u(' + sig + ')'), percent('uNoisePct', t('u(Noise ASD)', 'u(噪声幅度谱密度)'))) +
      dual(percent('uAreaPct', t('u(Active area)', 'u(有效面积)')), percent('uLambdaPct', t('u(Wavelength)', 'u(波长)'))) +
      hint(t('For R derived from current and power, enter their combined uncertainty in R. For PSD, enter uncertainty after conversion to ASD.',
        '若 R 来自电流和光功率，请填写合成后的 R 不确定度。功率谱密度应先换算成幅度谱密度，再填写后者的不确定度。')) +
      dual(corr(sn, 'ρ(' + sig + ', iₙ)'), corr(sa, 'ρ(' + sig + ', A)')) +
      hint(t('Optional correlations from −1 to 1. Other correlations and blanks are zero. Use a shared calibration only when documented.',
        '相关系数可选，范围为 −1 至 1。其他相关系数及未填的系数按零处理。共同标定需有记录支持。')) +
      '</details>'
    );
  }
  if (sheet.mode === 'spectrum') {
    const hz = s.sweep === 'frequency',
      eqe = s.optical === 'eqe',
      psd = s.density === 'psd';
    group(
      t('Sweep type', '扫描类型'),
      choice('sweep', t('Horizontal axis', '横坐标'), {
        frequency: t('Frequency', '频率'),
        wavelength: t('Wavelength', '波长'),
      }),
      hz
        ? choice('density', t('Noise quantity', '噪声量'), {
            asd: t('Current noise ASD', '电流噪声幅度谱密度'),
            psd: t('Current noise PSD', '电流噪声功率谱密度'),
          })
        : choice('optical', t('Optical quantity', '光响应量'), {
            response: t('Responsivity', '响应度'),
            eqe: 'EQE',
          })
    );
    dataBlock();
    const chKey = hz ? 'hzUnit' : 'lambdaUnit',
      xType = hz ? 'freq' : 'length',
      qty = hz ? (psd ? 'psd' : 'asd') : eqe ? 'efficiency' : 'response';
    const xName = hz ? t('Frequency', '频率') : t('Wavelength', '波长');
    const yName = hz ? (psd ? 'PSD' : 'ASD') : eqe ? 'EQE' : 'R';
    const unitLabel = t('Unit', '单位'),
      aux = hz ? 'R' : 'ASD';
    group(
      t('Column mapping', '列映射'),
      dual(column('xCol', xName), unit(chKey, xName + ' · ' + unitLabel, xType)),
      dual(column('yCol', yName), unit(qty + 'Unit', yName + ' · ' + unitLabel, qty)),
      hint(
        t('Map extra columns only when they refer to the same rows.', '仅在附加列与上列逐行对应时填写。')
      ),
      dual(
        column('auxCol', aux, optional),
        unit(hz ? 'responseUnit' : 'asdUnit', aux + ' · ' + unitLabel, hz ? 'response' : 'asd')
      ),
      missing(s.auxCol)
        ? hz
          ? val('fixedR', t('Constant R', '固定 R'), 'response', optional)
          : val('fixedASD', t('Constant noise ASD', '固定噪声 ASD'), 'asd', optional)
        : '',
      hz
        ? ''
        : dual(
            column('crossCol', t('Reported ', '报告值 ') + (eqe ? 'R' : 'EQE'), optional),
            unit(
              eqe ? 'responseUnit' : 'efficiencyUnit',
              (eqe ? 'R' : 'EQE') + ' · ' + unitLabel,
              eqe ? 'response' : 'efficiency'
            )
          ),
      column('claimCol', t('Reported D* in Jones', '报告 D*，单位 Jones'), optional)
    );
    group(t('Comparison settings', '比较设置'), dual(area(), threshold()));
  }
  if (sheet.mode === 'traces') {
    const scan = s.method === 'residual';
    group(
      t('Method', '方法'),
      choice('method', t('Comparison', '比较'), {
        residual: t('Residual alignment', '残差对齐'),
        transform: t('Specified numerical rule', '指定数值变换'),
      }),
      hint(
        scan
          ? t(
              'Search for matching fluctuations after removing a local trend.',
              '去除局部趋势后寻找匹配的波动。'
            )
          : t(
              'Test B = round(gain × A + offset) without fitting parameters.',
              '检验 B = 取整(增益 × A + 偏移)，不拟合参数。'
            )
      )
    );
    dataBlock();
    group(
      t('Paired columns', '成对数据列'),
      dual(column('aCol', t('Values A', '数值 A')), column('bCol', t('Values B', '数值 B'))),
      dual(
        column('aX', t('A coordinates', 'A 坐标'), optional),
        column('bX', t('B coordinates', 'B 坐标'), optional)
      ),
      dual(
        choice('sourceA', t('A source', 'A 来源'), sourcesList),
        choice('sourceB', t('B source', 'B 来源'), sourcesList)
      ),
      hint(
        t(
          'Coordinates must increase. Use one shared coordinate in the A field only, or choose two different columns. No interpolation.',
          '坐标必须递增。共用坐标仅填 A 坐标，或使用两列不同坐标。不插值。'
        )
      )
    );
    const dir = choice('direction', t('Order of B', 'B 的顺序'), {
      forward: t('As supplied', '原始顺序'),
      reverse: t('Reversed', '反向'),
      ...(scan ? { both: t('Try both', '两者均试') } : {}),
    });
    if (scan) {
      group(
        t('Search settings', '搜索设置'),
        dual(
          dir,
          choice('domain', t('Signal scale', '信号尺度'), { linear: t('Linear', '线性'), log: 'log₁₀' })
        ),
        dual(
          field('radius', t('Trend radius', '趋势半径')),
          field('maxLag', t('Maximum ± lag', '最大正负位移'))
        ),
        field('span', t('Window length in pairs', '窗口内数据对数'), {
          placeholder: t('Whole overlap', '整个重叠区间'),
        }),
        field('controlCols', t('Control columns for B', 'B 的对照列'), {
          placeholder: t('Optional, e.g. C, D, E', '可选，例如 C, D, E'),
        }),
        hint(t(
          'Use up to eight independent recordings on B’s grid. Match acquisition settings and processing. Each repeats the same search against A.',
          '最多输入八列独立记录，须与 B 的网格、采集设置及处理方式一致。每列都将对 A 重复相同搜索。'
        )),
        hint(
          t(
            'Index units. A blank length uses the full overlap at each lag with at least 60% of the shorter interior. A fixed length slides one pair at a time. Minimum 12 pairs.',
            '以数据点为单位。长度留空时每个位移使用完整重叠段，要求覆盖较短内部序列至少 60%。固定长度窗口每次滑动一对。最少 12 对。'
          )
        )
      );
    } else {
      group(
        t('Rule for predicting B', '预测 B 的规则'),
        dual(dir, field('mapLag', t('Signed lag', '有符号位移'))),
        dual(field('gain', t('Gain', '增益')), field('offset', t('Offset', '偏移'))),
        choice('roundRule', t('Rounding', '取整'), {
          exact: t('No rounding', '不取整'),
          significant: t('Nearest · significant figures', '四舍五入 · 有效数字'),
          places: t('Nearest · decimal places', '四舍五入 · 小数位'),
          floor: t('Floor · toward −∞', '向下取整 · 趋向负无穷'),
          truncate: t('Truncate · toward zero', '截断 · 趋向零'),
        }),
        s.roundRule === 'exact'
          ? ''
          : field(
              'digits',
              s.roundRule === 'significant'
                ? t('Significant figures', '有效数字')
                : t('Decimal places', '小数位数')
            ),
        hint(
          t(
            'Positive lag skips entries at the beginning of oriented B. Nearest ties go away from zero.',
            '正位移跳过 B 调整方向后的前几项。就近取整时恰好一半向远离零方向取整。'
          )
        )
      );
    }
  }
  if (sheet.mode === 'statistics') {
    const k = s.model;
    const convention = choice('convention', t('SD convention', '标准差约定'), {
      sample: t('Sample · n − 1', '样本 · n − 1'),
      population: t('Population · n', '总体 · n'),
    });
    group(
      t('Summary type', '统计类型'),
      choice(
        'model',
        t('Check', '核查项目'),
        choices(['range', 'histogram', 'count', 'product', 'regression'], exampleName)
      ),
      k === 'histogram'
        ? convention
        : choice('precision', t('Printed values', '显示值'), {
            rounded: t('Rounded · last digit', '按末位取整'),
            exact: t('Treat as exact', '视为精确值'),
          }),
      k === 'histogram'
        ? ''
        : k === 'count'
          ? field('n', t('Number of observations', '观测数'))
          : dual(field('n', t('Sample size', '样本量')), convention),
      k !== 'histogram' && s.precision === 'rounded'
        ? hint(
            t(
              'Keep trailing zeros. Each last digit sets its own rounding interval, including ties.',
              '保留末尾的零。按照每个数值的末位确定取整区间，包含两端。'
            )
          )
        : ''
    );
    if (k === 'range') {
      group(
        t('Same unweighted sample', '同一未加权样本'),
        dual(
          field('minimum', t('Observed min', '实测最小值')),
          field('maximum', t('Observed max', '实测最大值'))
        ),
        dual(field('mean', t('Mean', '均值')), field('sd', t('Standard deviation', '标准差'))),
        hint(
          t(
            'Enter at least one observed extreme. Leave an unknown endpoint blank. The result compares SD and standard error interpretations of the same ± value.',
            '至少输入一个实测极值，未报告的另一端请留空。结果将分别按标准差和均值标准误核查同一个 ± 数值。'
          )
        )
      );
    }
    if (k === 'count')
      group(
        t('Integer constraint', '整数约束'),
        choice('countType', t('Reported statistic', '报告统计量'), {
          percent: t('Percent of observations', '观测占比'),
          mean: t('Mean of nonnegative integers', '非负整数的均值'),
        }),
        field('stat', t('Displayed value', '显示值'), { suffix: s.countType === 'percent' ? '%' : '' }),
        hint(
          t(
            'Use a known denominator and equal weights. Exclude normalized scores and averages of separate proportions.',
            '分母须已知且各点等权。请排除归一化得分及多组比例的平均。'
          )
        )
      );
    if (k === 'product')
      group(
        t('Paired observations', '配对观测'),
        dual(field('mx', t('Mean X', 'X 均值')), field('sx', 'SD X')),
        dual(field('my', t('Mean Y', 'Y 均值')), field('sy', 'SD Y')),
        field('mz', t('Reported mean of X × Y', 'X × Y 的报告均值')),
        hint(
          t(
            'Make sure all rows are paired and the units multiply correctly.',
            '请确保所有行成对匹配且乘积单位正确。'
          )
        )
      );
    if (k === 'regression')
      group(
        t('Same predictions and targets', '同一组预测与目标'),
        dual(field('mse', 'MSE'), field('rmse', 'RMSE')),
        dual(field('mae', 'MAE'), field('r2', 'R²')),
        field('targetSD', t('Standard deviation of targets', '目标值的标准差')),
        hint(
          t(
            'Assumes one unweighted test set, MSE = SSE / n, R² = 1 − SSE / SST and a nonconstant target.',
            '假设为同一未加权测试集，MSE = SSE / n，R² = 1 − SSE / SST，目标值非常量。'
          )
        )
      );
    if (k === 'histogram') {
      dataBlock();
      group(
        t('Equal-width bins', '等宽区间'),
        dual(column('rawCol', t('Source column', '数据列')), field('bins', t('Bin count', '区间数'))),
        dual(
          field('binLow', t('Left endpoint', '左端点')),
          field('binHigh', t('Right endpoint', '右端点'))
        ),
        `<label class="caption" for="i_binCounts">${t('Reported bin counts', '报告各区间计数')}</label>
          <textarea rows="2" maxlength="4000" id="i_binCounts" data-key="binCounts" placeholder="${t('Optional, comma separated', '可选，用逗号分隔')}">${esc(s.binCounts)}</textarea>`,
        hint(
          t(
            'Use raw counts in ascending bin order. Intervals are closed on the left. The final bin includes its right edge.',
            '按区间从低到高填写计数。各区间左闭右开，最后一个区间包含右端点。'
          )
        )
      );
      labels.binCounts = t('Reported bin counts', '报告各区间计数');
    }
  }
  if (sheet.mode === 'acquisition') {
    group(
      t('Sample record', '采样记录'),
      dual(
        val('rate', t('Sample rate', '采样率'), 'freq'),
        val('duration', t('Record length', '记录时长'), 'time')
      ),
      dual(
        val('lower', t('Lowest frequency', '最低频率'), 'freq', optional),
        val('upper', t('Highest frequency', '最高频率'), 'freq')
      )
    );
    group(
      t('FFT settings', 'FFT 设置'),
      dual(
        field('samples', t('Segment samples', '每段点数')),
        field('nfft', t('FFT length', 'FFT 长度'))
      ),
      dual(
        field('overlapSamples', t('Overlap samples', '重叠点数')),
        choice('window', t('Periodic window', '周期窗'), {
          rect: t('Rectangular', '矩形窗'),
          hann: 'Hann',
          hamming: 'Hamming',
          blackman: 'Blackman',
        })
      ),
      val('rbw', t('Reported resolution bandwidth', '报告分辨带宽'), 'freq', optional),
      hint(
        t(
          'Assumes real baseband samples, complete segments, fixed overlap and a one-sided spectrum.',
          '假设采用实基带采样、完整分段、固定重叠和单边谱。'
        )
      )
    );
    group(
      t('Analog response', '模拟响应'),
      val('cutoff', t('Analog −3 dB cutoff', '模拟 −3 dB 截止频率'), 'freq', optional),
      val('rise', t('10–90% rise time', '10–90% 上升时间'), 'time', optional),
      hint(
        t('Compare the same signal path and rise-time definition.', '需确认信号通路与上升时间定义一致。')
      )
    );
  }
  const provenance = `<details class="group metadata" id="metadata"><summary>${icon('file')}${t('Source and conditions', '来源与条件')}</summary>
    ${field('label', t('Worksheet name', '工作表名'), { meta: true, placeholder: optional })}
    ${field('reference', t('Source, DOI or figure', '来源、DOI 或图号'), { meta: true, placeholder: optional })}
    ${sheet.mode === 'traces' ? '' : choice('source', t('Source type', '数据来源'), sourcesList, true)}
    ${field('conditions', t('Device and measurement conditions', '器件和测量条件'), { meta: true, placeholder: optional })}
    <label for="i_notes" class="caption">${t('Notes and assumptions', '备注和假设')}</label>
    <textarea rows="3" maxlength="4000" data-meta="notes" id="i_notes">${esc(m.notes)}</textarea>
    ${m.file ? hint(esc(m.file) + (m.sheet ? ' · ' + esc(m.sheet) : '') + (m.digest ? '<br>SHA-256 ' + esc(m.digest) : '')) : ''}
  </details>`;
  return { html: blocks.join('') + provenance, labels, fields };
}
module.exports = { form, preview, description, title, exampleName, opts };
