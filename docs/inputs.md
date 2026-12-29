# Input and export guide

## First use

Start a new worksheet to remove the active example. New worksheets retain a selected subtask such as a histogram or wavelength sweep and start with empty observations. A changed example remains labeled **Edited example**. Open a saved JSON file to restore its fields. The app keeps one previous worksheet for local recovery after a replacement.

Before comparing records, use **Source and conditions** to capture the identifier, figure, panel, device, experimental conditions, signal definition, calibration and transformation history. Keep the original source in a separate, read-only location. When available, a SHA-256 digest identifies the exact imported table file. A digest identifies bytes only. It cannot establish what an instrument measured.

## Local files

| Input | Behavior |
|---|---|
| CSV, TSV or TXT | UTF-8. Use a comma or tab separator and a decimal point. Quoted commas and doubled quotes work. Each physical line is one record. |
| XLSX | Select an ordinary worksheet. Stored cell values are used. Hidden rows enter the table. Dates, percentages and other display formats are ignored. Formulas become `[formula]` and a selected formula cell fails numeric validation. |
| DetectorCheck JSON | Restores one set of input strings. Saved outputs are ignored when recalculating. |
| Image or PDF | Extract a table separately and document the calibration, extraction version and source coordinates. |

Maximum input size is 32 MiB per file. The XLSX reader limits each XML part to 20 MiB and the directory to 4,096 entries. It reads standard worksheet parts, shared strings and numeric values. It does not evaluate macros, formulas or external links. Use a values-only CSV when the workbook layout, compression or browser lacks support. Confirm that a **stored fraction of 0.8** displayed as **80%** is interpreted using `fraction`.

The working grid allows at most 20,000 rows, 512 columns, 300,000 cells and 2.4 million text characters. Use inclusive, one-based row numbers. A header is optional. The import dialog suggests row 1 for a numeric first row and row 2 for a textual header. Check it, particularly for metadata rows or multi-line instrument headers. Use spreadsheet column letters such as A, C or AA. Coordinate and value fields have to map to distinct columns.

The numeric parser accepts up to 48 characters, decimal points and e notation. Values must be zero or have magnitude between 10⁻⁶⁰ and 10⁶⁰. Physical quantities that enter a denominator must be strictly positive. Reported optical metrics are treated as positive magnitudes. Signed currents are retained before subtraction. Unknown units, thousands separators, nonfinite numbers and interior missing samples trigger a validation message.

## Table examples

**Noise versus frequency** — open [frequency.csv](../examples/frequency.csv) as a frequency sweep. Select Hz for column A and fA/√Hz for B. Map C to R in A/W and D to reported D* in Jones. Set active area to 0.25 mm². The example contains seven rows outside the default 5% tolerance. Loading [frequency.json](../examples/frequency.json) restores those settings directly.

**Optical response** — open [wavelength.json](../examples/wavelength.json). Set **Quantity** to EQE to see the supplied comparison column. For independent use, select the wavelength unit, the R or EQE unit, any matching noise density and the area. Choose constant noise only with an explicit experimental justification.

**Trace comparison** — open [residual.json](../examples/residual.json) to see a cropped, reversed synthetic channel. [transform.json](../examples/transform.json) tests an explicit arithmetic rule. For separate exports, place the two value columns side by side without independently sorting them. Pad shorter columns only at the end. If there are two increasing coordinate grids, provide both. The result preserves original row numbers and compares by index.

**Histogram** — open [histogram.json](../examples/histogram.json). Choose one numeric column, two limits, a bin count from 1 through 200, and optional reported integer counts. Counts are entered from left to right, separated by commas or spaces. Statistics checks accept n from 2 through 10,000,000. Keep sample SD, population SD and standard error distinct.

## Batch performance checks

Start with [operating-points.csv](../examples/operating-points.csv). Every line after the first is independent. Keep header spelling and case exact. Use the same number of fields per row. A populated physical field must have a matching nonempty `Unit` column on that row, such as `net` and `netUnit`. Unit symbols are case-sensitive. The micro sign, Greek μ and ASCII u are accepted for micro. Use `²` for squared units.

| Fields | Accepted meaning |
|---|---|
| `label`, `reference`, `conditions`, `source` | Optional metadata. Source is `unknown`, `numeric`, `vector`, `raster` or `model`. |
| `signalMode` | `net` uses `net`. `total` subtracts `dark` from `illuminated`. `response` uses `response`. `eqe` uses `eqe` and `wavelength`. |
| `powerMode` | `power` uses incident `power`. `irradiance` uses `irradiance` and optical `overlap`. |
| `noiseMode` | `asd` uses `noise`. `psd` uses `psd`. `rms` uses `rms` and `enbw`. `voltage` uses `vnoise` and `transfer`. `shot` requires `dark`. `thermal` requires `temperature` and `shunt`. `none` omits noise. |
| `wavelength`, `area`, `bias`, `frequency` | Operating point. Area is the normalization area. Frequency means the noise evaluation frequency. |
| `reported_response`, `reported_eqe`, `reported_nep`, `reported_detectivity` | Optional positive values for comparison. All use their own `Unit` field. |
| `tolerance` | Absolute percentage difference allowed, from 0 through 1000. The default is 5. |

Blank modes default to `net`, `power` and `asd`. Prefer explicit choices. The complete unit list is in [base.js](../src/base.js). Use [diode.json](../examples/diode.json) for all performance field names.

- `within` means the requested comparisons were available and within tolerance.
- `review` means at least one requested comparison exceeded tolerance.
- `incomplete` means at least one requested comparison was unavailable, with none outside tolerance.
- `calculated` means no comparison was requested.
- `invalid` records a rejected row with the reason. Other rows still run.

Use `--batch` for a compact CSV and `--batch-json` for the complete inputs, assumptions and outputs of valid rows. The command line returns 0 after a successful calculation, 1 after a file or input failure and 2 when a processed batch contains invalid rows. Numerical review flags alone do not change the exit code.

## Worksheet and exports

The schema tag is `detectorcheck.worksheet.v1`. Use strings for all fields in `input` and `meta`. This preserves trailing zeros, significant digits and the exact text for decimal checks. A minimal operating point can be saved as follows.

```json
{
  "schema": "detectorcheck.worksheet.v1",
  "mode": "performance",
  "origin": "local",
  "meta": { "label": "Synthetic worked example", "source": "model" },
  "input": {
    "signalMode": "response",
    "response": "0.55",
    "responseUnit": "A/W",
    "wavelength": "850",
    "wavelengthUnit": "nm",
    "area": "0.25",
    "areaUnit": "mm²",
    "noiseMode": "asd",
    "noise": "18",
    "noiseUnit": "fA/√Hz",
    "frequency": "1000",
    "frequencyUnit": "Hz"
  }
}
```

JSON retains the input table, settings, inactive fields and source metadata. Result CSV is a convenience export and can round decimal values in spreadsheet software. The trace CSV contains only the winning segment or the specified overlap. Save JSON and the source for replay. SVG contains the displayed data, axes and legend. Browser printing adds an input summary and method details. Use the current language toggle before printing.

Save private outputs in a local folder outside the source tree. To share a problem with the project, replace the measurements, labels and filenames with a minimal synthetic example.
