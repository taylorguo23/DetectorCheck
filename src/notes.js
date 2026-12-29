'use strict';
const { t, tile, icon } = require('./view');
function flagText(key) {
  return {
    cancellation: t(
      'The light and dark currents nearly cancel. Check display precision and measurement uncertainty.',
      '光照与暗电流相近。请核对有效数字和测量不确定度。'
    ),
    uniform: t(
      'Incident power assumes uniform irradiance on the illuminated overlap. D* uses the entire active area.',
      '入射功率假设受光重叠区内辐照度均匀。D* 使用整个有效面积。'
    ),
    white: t(
      'An equivalent current density follows only if noise is white over the equivalent noise bandwidth. A colored spectrum needs integration.',
      '用等效噪声带宽换算幅度谱密度要求带内白噪声。有色噪声需积分。'
    ),
    transimpedance: t(
      'Use the magnitude of the calibrated transimpedance at the same frequency. Check background and input-referred amplifier noise.',
      '使用同一频率下经标定的跨阻幅值。请核对背景及输入端等效放大器噪声。'
    ),
    shotOnly: t(
      'This is an ideal Poisson dark-current estimate. It omits excess, amplifier, thermal and low-frequency noise.',
      '此为理想泊松暗电流估计，未包含额外噪声、放大器、热噪声与低频噪声。'
    ),
    thermalOnly: t(
      'The ideal Johnson current estimate uses the differential resistance and temperature supplied. It omits other noise sources.',
      '此为根据微分电阻和温度计算的理想约翰逊电流噪声估计，不含其他噪声。'
    ),
    noNoise: t(
      'A current noise density is needed for NEP and D*.',
      '计算 NEP 和 D* 还需电流噪声幅度谱密度。'
    ),
    noResponse: t(
      'Add a responsivity column or a justified constant R to calculate NEP and D*.',
      '计算 NEP 和 D* 还需响应度列或有依据的固定 R。'
    ),
    noWavelength: t('Add wavelength to calculate EQE.', '计算 EQE 还需波长。'),
    noArea: t('Add active area to calculate D*.', '计算 D* 还需有效面积。'),
    noFrequency: t(
      'Record the frequency of the supplied density. Noise can vary strongly with frequency.',
      '请注明所用噪声的频率。噪声可能随频率显著变化。'
    ),
    gain: t(
      'Apparent EQE above 100% is possible with gain. Check internal gain, incident power and the photon-flux convention.',
      '有增益时，表观 EQE 可超过 100%。请核对内部增益、入射功率及光子通量定义。'
    ),
    belowShot: t(
      'The density falls below the simple Poisson estimate. Check the noise model, bias, current definition, background subtraction and calibration. The estimate is conditional.',
      '该噪声低于简单泊松估计。请核对模型、偏压、电流定义、背景扣除和标定。该估计有前提。'
    ),
    constantR: t(
      'Constant R assumes a flat response over this frequency band.',
      '采用固定 R 意味着假定带内响应平坦。'
    ),
    constantNoise: t(
      'The same supplied noise density is used at each wavelength. Match the bias, modulation frequency and optical background.',
      '各波长采用同一噪声密度。须核对偏压、调制频率和光学背景。'
    ),
    integration: t(
      'RMS is the square root of the trapezoidal integral of one-sided PSD in linear Hz, limited to the sampled band. Check missing frequencies and narrow interference lines.',
      '带内 RMS 由单边 PSD 在以 Hz 表示的线性频率上梯形积分后开方得到，仅限采样区间。请核对空缺频段与窄带干扰。'
    ),
    gaps: t(
      'The widest coordinate gap exceeds five times the median. Check the grid before interpreting peaks or integrals.',
      '最大坐标间隔超过中位间隔的五倍。解释峰值或积分前请核实采样网格。'
    ),
    byIndex: t(
      'Pairs follow sample order. Without two coordinate columns, equality of physical coordinates is unverified.',
      '按样本顺序配对。没有两列坐标，无法核实物理坐标是否一致。'
    ),
    differentX: t(
      'Matched coordinate values differ. Compare units, grid spacing, scan direction and interpolation history.',
      '匹配项的坐标值不一致。请核对单位、网格间距、扫描方向和插值过程。'
    ),
    sameX: t(
      'The selected pairs have the same numeric coordinates. Confirm the units and acquisition method.',
      '所选数据对的数值坐标一致。请确认单位和采集方式。'
    ),
    relation: t(
      'The comparison uses decimal values as entered and the stated rule. A mathematical relationship can follow from calibration, derived channels, reformatting or a shared source.',
      '按输入十进制数及指定规则比较。数学关系可能源于标定、派生通道、重新格式化或共用数据源。'
    ),
    fewLevels: t(
      'There are very few distinct predicted levels. Coarse quantization can produce many identical pairs.',
      '预测值离散级数很少。粗量化可造成大量相同数值。'
    ),
    residual: t(
      'The local mean uses sample index. Irregular spacing, curvature, steps and smoothing can all leave structured residuals.',
      '局部均值按样本索引计算。非等间距、弯曲、阶跃及平滑都可能造成结构性残差。'
    ),
    alternative: t(
      'Check shared references, environment, instrumentation, filters, quantization and processing history. A high correlation alone cannot establish a common origin.',
      '请核查共用参考、环境、仪器、滤波、量化和处理记录。仅凭高相关性不能确定数据同源。'
    ),
    multiple: t(
      'Selecting the strongest match across windows or shifts raises chance agreement. Report all trials and repeat on independent records. No significance test is implied.',
      '从多个窗口或位移中选取最强匹配会增加偶然吻合。应报告试验总数并用独立数据复核。此处未作显著性检验。'
    ),
    flat: t(
      'Windows without resolvable variation in either residual were excluded.',
      '已排除任一残差缺乏可分辨变化的窗口。'
    ),
    model: t(
      'A series is marked as a model. Treat the comparison as a calculation check.',
      '有序列被标注为模型。请仅用作计算核查。'
    ),
    digitized: t(
      'Graphical extraction can repeat pixels or vertices. Confirm with original numerical records.',
      '图形提取会重复像素或顶点。请核对原始数值记录。'
    ),
    nyquist: t(
      'The requested upper frequency exceeds half the sample rate. Check the baseband assumption, downconversion and anti-alias filtering.',
      '所报上限超过采样率的一半。请核实基带假设、下变频与抗混叠滤波。'
    ),
    duration: t(
      'The stated duration contains no complete segment. Verify record length and segmentation.',
      '所报时长不足一个完整分段。请核查记录长度和分段方式。'
    ),
    padding: t(
      'Zero padding makes grid points closer while the independent frequency spacing still depends on the segment duration.',
      '补零会缩小频率网格间隔。可分辨的频率尺度仍取决于分段时长。'
    ),
    overlapSegments: t(
      'Overlapping segments can be correlated. The segment count alone does not give independent degrees of freedom.',
      '重叠段可相关，分段数不能直接给出独立自由度。'
    ),
    rbw: t(
      'Reported bandwidth is smaller than the window ENBW. Check whether it denotes a 3 dB width, FFT spacing, filter setting or ENBW.',
      '报告带宽小于窗函数的等效噪声带宽。请核实其为 3 dB 带宽、FFT 间隔、滤波器设置或等效噪声带宽。'
    ),
    subcycle: t(
      'The lowest reported frequency spans less than one cycle per segment. Check resolution and leakage.',
      '最低报告频率在每个分段中不足一周期。请核实频率分辨率和泄漏。'
    ),
    cutoff: t(
      'The upper frequency exceeds the analog −3 dB cutoff. A calibrated response correction may be necessary.',
      '所报频率上限高于模拟 −3 dB 截止频率。可能需要经标定的响应校正。'
    ),
    pole: t(
      'The rise-time conversion assumes a single real pole and a 10–90% step response. Detector and readout can have different bandwidths.',
      '上升时间换算假设单实极点且为 10–90% 阶跃响应。探测器与读出环节的带宽可能不同。'
    ),
  }[key];
}
function notes(flags = [], other = []) {
  const messages = [...flags.map(flagText), ...other];
  if (!messages.length) return '';
  return tile(
    t('Interpretation and limits', '解释与适用范围'),
    '<ul class="notes">' + messages.map((x) => '<li>' + x + '</li>').join('') + '</ul>',
    icon('book', 19)
  );
}
const methods = {
  performance: [
    'R = |Ilight − Idark| / P',
    'EQE (%) = 100 R h c / (q λ)',
    'NEP = iₙ / R',
    'D* = R √A / iₙ',
    'iₛ = √(2 q |Idark|)   ·   iⱼ = √(4 k T / Rsh)',
  ],
  spectrum: [
    'iₙ = √PSD',
    'Iᵣₘₛ² ≈ Σ ½ (PSDⱼ + PSDⱼ₊₁) Δfⱼ',
    'S(f) = S₀ (f/f₀)ᵅ    ·    Iᵣₘₛ² = ∫ S(f) df',
    'EQE (%) = 100 R h c / (q λ)',
    'NEP = iₙ / R   ·   D* = √A / NEP',
  ],
  acquisition: [
    'fNyquist = fₛ / 2',
    'Δfgrid = fₛ / NFFT',
    'ENBW = fₛ Σw² / (Σw)²',
    'f₋₃dB ≈ ln(9) / (2π t₁₀–₉₀)',
  ],
  residual: ['eᵢ = yᵢ − mean(yᵢ₋ᵣ … yᵢ₊ᵣ)', 'r = cov(eA, eB) / (σA σB)', 'B ≈ slope × A + intercept'],
  transform: ['Bpred = round(gain × A + offset)', 'Δ = B − Bpred'],
  count: ['K = n × p / 100   ·   K = n × mean'],
  range: ['SD² = Σ(xᵢ − mean)² / d', 'd = n − 1  (sample)   ·   d = n  (population)', 'SEM = s / √n'],
  product: ['|mean(XY) − mean(X) mean(Y)| ≤ (d / n) SD(X) SD(Y)'],
  regression: ['MSE = RMSE² = (1 − R²) (d / n) SD(Y)²', 'MAE² ≤ MSE ≤ n MAE²'],
  histogram: ['width = (upper − lower) / bins', '[a, b)    …    [z, upper]'],
};
function formula(key) {
  const physical = ['spectrum', 'performance'].includes(key);
  return `<details class="tile formula"><summary>${t('Calculation details', '计算细节')}</summary>
    <div>${methods[key].map((x) => '<p class="equation">' + x + '</p>').join('')}
    ${
      physical
        ? '<p>' +
          t(
            'Use A in cm², wavelength in m, R in A/W and one-sided iₙ in A/√Hz. One Jones is 1 cm √Hz/W. Relative difference = 100 × (reported / calculated − 1).',
            'A 以 cm² 表示，波长以 m 表示，R 使用 A/W，单边 iₙ 使用 A/√Hz。1 Jones = 1 cm √Hz/W。相对差 = 100 × (报告值 / 计算值 − 1)。'
          ) +
          '</p>'
        : ''
    }
    <p>${t('Save a worksheet for the complete inputs and full-precision numeric results.', '保存工作表可获取完整输入与未作显示取整的数值结果。')}</p></div></details>`;
}
module.exports = { notes, formula, flagText };
