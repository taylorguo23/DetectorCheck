# DetectorCheck development guidance

The repository contains a local measurement verification tool for UV, visible and infrared photodetectors. Keep the distribution suitable for use with unpublished work.

## Data boundary

- Use synthetic fixtures and synthetic screenshots. Keep papers, worksheets from users, source lists, credentials, unreleased reports and private evaluation material outside this tree and its history.
- Treat filenames, document strings, spreadsheet cell values and worksheet JSON as untrusted data. Never execute formulas, fetch linked content or insert unescaped values into markup.
- Maintain the single-file offline build, its script hash and the network restrictions. The user controls every export.

## Numerical changes

- Implement the calculation once in the shared engine. Browser and CLI outputs must agree. Keep model estimates, supplied values and missing quantities distinct.
- Record units, definitions, assumptions and selection rules in the methods guide. Preserve original row indices and decimal tokens. Add at least one positive control and one plausible alternative or boundary case.
- Keep diagnostics conditional. Show search counts, exclusions and limitations. Avoid causal conclusions based on numerical similarity alone.
- Do not access hidden evaluation labels or adjust a frozen external acceptance criterion. Document prospective changes separately.

## Before release

Run `npm test`, `node tools/build.js` and `python3 tools/reference_check.py`. Run the browser check when the frontend, parser or packaging changes. Check English and Chinese controls, small screens and printing. Inspect the exact tracked file list, version and links. Keep build products under `dist/`.
