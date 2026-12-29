# DetectorCheck 0.4.0-preview.1

**Local preview for UV, visible and infrared photodetector measurements**

Open the included HTML in a browser. Select **Examples** in the named workspace or open one of the JSON files below. Every example is synthetic. The calculations test specific assumptions and cannot establish experimental origin or intent.

## Is a reported D* independently checkable?

In **Performance**, open [D* with missing noise data](../examples/missing-noise.json). The net current of 1.10 µA divided by 2.00 µW gives 0.55 A/W. That verifies one of two reported quantities. With an area of 0.25 mm², the stated 2.17 × 10¹² Jones would require **12.6728 fA/√Hz**. A noise record at the matching operating point is still needed. In v0.3 the single-device headline could say “Within tolerance” while the same batch row was incomplete. Both now report **Incomplete**.

In [Shared calibration and uncertainty](../examples/calibration.json), the noise input is 18 fA/√Hz. The reconstructed D* is 1.528 × 10¹² Jones. The entered D* exceeds it by 8%, triggering review at a 5% tolerance. Entered relative standard uncertainties are 5% for R, 4% for current noise ASD and 6% for area. The independent model gives 7.07% relative standard uncertainty in D*. With a hypothetical R–noise correlation of +0.60 it is 5.10%. The tolerance decision stays the same. Check actual calibration records before entering any correlation.

## How sensitive is the noise integral?

In **Spectrum**, open [Sparse noise spectrum](../examples/sparse-noise.json). Four PSD values follow 1/f from 1 to 1,000 Hz. Linear interpolation of PSD gives **3.854 pA RMS**. A power law through the same points gives **2.628 pA RMS**, matching the analytic integral for this particular simulation. The change is −31.8% relative to the linear estimate. Sparse sampled points alone cannot select the correct interpolation. Check denser data and analyzer settings.

## Which statistics can the observations support?

| Synthetic worksheet | What to check |
|---|---|
| [Three devices](../examples/three-devices.json) | For n = 3, a minimum of 0.00, maximum of 10.00 and mean of 5.00, the underlying sample SD must fall between 4.995 and about 5.00501. The printed 6.00 requires at least 5.995. The earlier support-only upper bound missed this discrepancy. |
| [One observed extreme](../examples/one-extreme.json) | For n = 5 with an observed minimum of 8 and mean of 10, a reported ±0.50 conflicts with both SD conventions. It can be a standard error. The sample 8, 10.5, 10.5, 10.5, 10.5 has SEM = 0.50. Confirm the definition before drawing a conclusion. |
| [Two paired rows](../examples/pairings.json) | With X = (0, 2) and Y = (1, 3), the two possible means of XY are 3 and 1. The proposed 2.75 satisfies the wider covariance inequality but neither ordering can produce it. Confirm both summaries refer to the same paired rows. |

## How much can a search inflate correlation?

In **Trace comparison**, open [Control traces](../examples/controls.json). The first 12 usable residual pairs at zero lag give r = 0.681. The best of 3,098 candidate windows gives r = 0.863. Each of four unrelated synthetic control columns produces a peak at least this large. Review the selected rows, the total search and the other controls together. Record shared references, filtering, digitization and possible interference.

The separate [interactive search experiment](../dist/search-experiment.html) uses two sets of 512 independent Gaussian trace pairs of length 96. One set has white noise, the other has AR(1) dependence of 0.9 within each trace. The two traces in a pair are independent in both sets. Each residual subtracts a centered seven-point mean. Only the 90 interior values remain. The fixed comparison uses the first 12 interior pairs with no shift. Both searches consider forward and reversed directions, integer lags from −10 to +10, and every complete window of the chosen length. The 36-point search also changes the number of candidate windows.

| Within-trace model | Pairs in window | Windows searched | Median selected absolute r | Pairs reaching absolute r ≥ 0.90 |
|---|---:|---:|---:|---:|
| White noise | 12 | 1 | 0.2350 | 0 / 512 |
| White noise | 12 | 3,098 | 0.8737 | 105 / 512 |
| White noise | 36 | 2,090 | 0.5556 | 0 / 512 |
| AR(1) | 12 | 1 | 0.2366 | 0 / 512 |
| AR(1) | 12 | 3,098 | 0.8868 | 180 / 512 |
| AR(1) | 36 | 2,090 | 0.5685 | 0 / 512 |

The 0.90 level is illustrative. These numbers describe the generated samples only. Windows overlap and the three strategies reuse the same pairs. Zero observations above a level cannot establish zero risk. The simulation neither estimates the prevalence of irregularities in literature nor sets an acceptance threshold for a real instrument. Use genuinely independent, acquisition-matched controls and freeze the protocol before a blinded evaluation.

## Reproduction

The offline kit includes the [per-pair scores](../dist/search-scores.csv), the worksheets, [input guide](inputs.md) and [methods](methods.md). In the source bundle use Node.js 22.8+ and Python 3.11+. The original 11 examples retain their separate reference test. Seven more have Python checks including direct window enumeration, raw sample witnesses and finite-difference uncertainty propagation. The search demonstration uses Python's random generator with seed 20261229 and the local JavaScript engine.

```sh
npm test
python3 tools/reference_check.py
python3 tools/preview_check.py
python3 tools/bounds_check.py
python3 tools/search_demo.py --csv new-scores.csv --html new-experiment.html
```

## 中文速读

本预览版全部使用模拟数据，适用于紫外、可见光和红外光电探测器。解压后打开 HTML，点击右上角的“中文”，在各工具的“示例”中选择对应项目。旧版工作表可在预览版中复算。请保留本次使用的 HTML 和导出文件。

- **性能**　响应度吻合时，如缺少独立噪声记录，D* 仍显示“核查未完成”。反推的 12.6728 fA/√Hz 只说明达到该指标所需的条件。另一示例对比了独立输入和相关输入下的标准不确定度。容差判断与不确定度传播分开显示。
- **光谱与噪声**　对同一组四点 1/f 功率谱，线性插值和幂律插值得到 3.854 和 2.628 pA RMS。真实频谱需要结合更密集的采样和仪器设置判断。
- **统计**　三器件示例中，样本标准差上界约为 5.00501，无法得到报告的 6.00。另两个示例分别核查单个实测极值、标准误与标准差的区别，以及只有两行数据时的两种配对。
- **曲线比较**　对相互独立的白噪声曲线，固定窗口时 512 对中没有一对达到 |r| ≥ 0.90。每对搜索 3,098 个窗口后有 105 对达到该水平。此结果仅适用于本次模拟，不能当作真实仪器的误报率或判断数据来源的阈值。请先核对采集条件、信号处理和独立原始记录。
