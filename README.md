# DetectorCheck

**Photodetector performance verification · UV, visible and infrared**

**[Open DetectorCheck in your browser](https://taylorguo23.github.io/DetectorCheck/)** · [Download the offline app (ZIP)](https://raw.githubusercontent.com/taylorguo23/DetectorCheck/main/dist/DetectorCheck-offline.zip) · [Worked examples](docs/preview.md) · [中文说明](docs/README.zh-CN.md)

**v0.4.0-preview.1** · [Try the interactive trace search experiment](https://taylorguo23.github.io/DetectorCheck/search-experiment.html)

The preview distinguishes missing evidence from agreement, propagates measurement uncertainty, compares two noise integrations, checks small samples and repeats trace searches on optional controls. All demonstrations are synthetic.

Enter one operating point, inspect a spectrum, compare two traces or review multiple devices in a table. The web app needs no account or installation. GitHub Pages serves the app. Your browser reads your files and runs every calculation locally, even if you disconnect after opening the page.

Try the synthetic 850 nm photodiode below. Select **New worksheet** to enter your measurements or **Open** to import a local file. Use **Export** before closing the tab to keep your results.

[Input formats](docs/inputs.md) · [Equations](docs/methods.md) · [Validation](docs/validation.md) · [Checksums](dist/SHA256SUMS.txt)

![DetectorCheck showing a synthetic photodiode example with the operating point, calculated metrics and a detectivity comparison](docs/workspace.png)

## Keep a copy offline

1. Download and extract **DetectorCheck-offline.zip** using the link above.
2. Open **DetectorCheck.html** in a current desktop browser. If you downloaded the source using **Code → Download ZIP**, open [`dist/DetectorCheck.html`](dist/DetectorCheck.html) instead.

The app works offline in English and Chinese. The HTML file is self-contained. No installation, account or local server is needed.

To rebuild the included file from source, use Node.js 22.8 or newer. The build has no package dependencies.

```sh
node tools/build.js
```

### Why does the noise basis matter?

The opening example uses 1.10 µA net photocurrent, 2.00 µW incident power and a 0.25 mm² active area at 850 nm. It gives **0.55 A/W** responsivity and **80.23%** external quantum efficiency. Compare two calculations on the same device.

| Noise basis | Current noise in fA/√Hz | D* in Jones |
|---|---:|---:|
| Supplied one-sided amplitude density | 18.00 | 1.528 × 10¹² |
| Ideal shot noise from 0.50 nA dark current | 12.66 | 2.173 × 10¹² |

The example's entered value of 2.17 × 10¹² Jones is close to the ideal estimate. Check which noise basis the experiment used and whether the operating conditions match. Change **Noise basis** to **Model · Shot noise only** to repeat the estimate. Both sets of numbers are synthetic.

## Choose a check

| Workspace | Input | What it returns |
|---|---|---|
| Performance | Photocurrent and optical power, responsivity or EQE, plus selected noise and uncertainty data | R, EQE, NEP, D*, standard uncertainties, model references and the noise or area implied by a stated D* |
| Spectrum | Frequency and current ASD or PSD, or wavelength and R or EQE | In-band RMS, spectral conversions, sampled peaks, overlays and row-level differences |
| Trace comparison | Two numeric columns, optional coordinates and source types | Aligned traces, local residuals, searched windows, or a row-by-row test of a specified gain, offset and rounding rule |
| Statistics | Sample summaries, integer counts, paired means, error metrics or a sample column | Conditional bounds, integer feasibility, reconstructed histograms and count differences |
| Acquisition | Sample rate, duration, segment length, FFT length and optional analog settings | Nyquist limit, frequency spacing, window ENBW, complete segments and a single-pole bandwidth estimate |

**Check several operating points.** Choose **Performance → Examples → Batch CSV template**. Edit a copy, give each physical value a unit, then use **Open**. You can filter the results, export all rows or inspect a specific device. The [template](examples/operating-points.csv) includes four synthetic rows.

**Keep a record.** Add the device, source, figure, bias, temperature and calibration under **Source and conditions**. **Export** saves one workspace as JSON, a results table as CSV, or a report through the browser's print dialog. Plots have a separate SVG button. Reopening JSON recalculates from the stored inputs. Save each tab you need before closing the file.

## Command line

Each command reads local data and writes to standard output. Use a fresh filename when redirecting the result.

```sh
node cli/check.js examples/diode.json
node cli/check.js --csv examples/frequency.json
node cli/check.js --batch examples/operating-points.csv
node cli/check.js --batch-json examples/operating-points.csv
```

The [input guide](docs/inputs.md) covers columns, units, row selection, rounding and workbook limits. A worksheet includes the original input strings, so the distinction between `12` and `12.0` survives saving. Batch processing starts with a fresh record on each row.

## Verification and scope

```sh
npm test
python3 tools/reference_check.py
python3 tools/preview_check.py
python3 tools/bounds_check.py
python3 tools/search_demo.py
```

The JavaScript tests cover numerical formulas, input handling, precision, trace alignment, exports and the self-contained build. The Python 3.11+ checks recalculate all 18 examples and six equivalent input routes using the standard library. The [validation guide](docs/validation.md) covers browser verification, the reproducible search experiment and the limits of this evaluation.

DetectorCheck works with entered numerical data. A PDF figure needs a documented extraction step first. Verify area, units, modulation frequency, background, gain, sample identity and uncertainty before interpreting a discrepancy. A correlation may reflect shared instrumentation, processing, a model, a reference or graphical digitization. Agreement alone cannot establish how data were acquired.

## Privacy and contributions

The hosted app makes an initial request to GitHub Pages to load the HTML. DetectorCheck keeps worksheets in memory and has no telemetry, uploads or automatic saving. Its content security policy blocks network connections from the app. For work on a disconnected device, use the offline copy. Keep exported worksheets, source documents and reports in a private local folder. They may contain original data and filenames.

Use synthetic inputs in issues, examples and pull requests. See [contributing](CONTRIBUTING.md), [security](SECURITY.md) and the [MIT license](LICENSE).
