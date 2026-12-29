# Validation and release checks

## Run the checks

From a clean checkout with Node.js 22.8 or newer, run the following. No npm install step is needed.

```sh
npm test
node tools/build.js
node cli/check.js --batch examples/operating-points.csv
```

The JavaScript suite tests units, signed current subtraction, noise models, bandwidth, energy integration, missing and invalid inputs, synthetic data controls, batch behavior, command-line output, the bilingual renderer, exported SVG, CSV and the inline script hash. The finite-sample test enumerates 6,836 valid combinations of sample values, SD conventions and display precision. The tests also reject a correlation driven by roundoff in a constant quadratic residual.

The optional second calculation needs Python 3.11+ and Node.js on the path.

```sh
python3 tools/reference_check.py
```

This script launches the CLI separately. It reconstructs selected results for all 11 visible examples, including photon counting, RMS from endpoint weights, exact rational local means, direct Hann-window sums and independent histogram counts. Six equivalent choices of signal and noise inputs are compared with the reference diode. It uses the Python standard library.

For the optional browser suite, use an environment with Python Playwright and Chromium already installed. Set `--browser` to the path of a local Chromium executable, or omit it to use Playwright's installed browser.

```sh
python3 tools/browser_check.py --browser /usr/bin/chromium
```

The suite loads the compiled HTML in memory in an offline browser context. It checks desktop and mobile layouts, both languages, JSON reopening, CSV and SVG downloads, print output, invalid files, batch filtering and a two-sheet workbook with an intentionally stale formula cache. It fails on page errors or outgoing requests. A managed browser may restrict local HTML, script execution or downloads. Test the intended desktop environment before distributing the app there.

## Verify the hosted app

GitHub Pages serves `index.html` from the root of the `gh-pages` branch. The branch contains only the released standalone HTML and an empty `.nojekyll` marker. For each deployment, compare the public page with the matching release on a trusted checkout. For example, run these commands from the repository root on a system with `curl` and `cmp`.

```sh
curl --fail --silent --show-error https://taylorguo23.github.io/DetectorCheck/ --output dist/pages-check.html
cmp dist/DetectorCheck.html dist/pages-check.html
```

To check local processing, open the browser's Network panel in a clean profile, load the [web app](https://taylorguo23.github.io/DetectorCheck/) and clear the initial page request. Open a synthetic worksheet, change the noise basis and export a CSV. The app should make no further network requests. Switch the browser to offline mode without refreshing and repeat the calculation. Use only synthetic files for this check.

## Interpretation

These checks test software behavior on known data. They do not estimate the prevalence of experimental problems. The controls are public, deterministic and reproducible. They are unsuitable for measuring generalization to held-out experiments.

A prospective evaluation should independently preserve original records, establish source types, freeze input selection and search limits, and include both manipulated positives and unrelated experimental negatives. Use instrument-matched controls for environmental and processing effects. Report all prespecified tests, exclusions, false-positive rates and uncertainty intervals. Keep held-out data separate from development, and use a separate custodian. No empirical significance threshold is claimed for residual similarity.

## Building a distribution

Run `python3 tools/package_release.py` to write `dist/DetectorCheck-offline.zip` with a fresh build, generated examples and an explicit list of public guides. The package command replaces only its named build products.

The repository includes a ready-to-run [HTML file](../dist/DetectorCheck.html) and [offline ZIP](../dist/DetectorCheck-offline.zip). To check these against the [published hashes](../dist/SHA256SUMS.txt), run the following before rebuilding on a system with `sha256sum`.

```sh
cd dist
sha256sum --check SHA256SUMS.txt
```

For a new release, review the archive contents, then regenerate the checksums from inside `dist` with `sha256sum DetectorCheck-offline.zip DetectorCheck.html > SHA256SUMS.txt`. Commit the verified downloads and their hashes together.

1. Test from a clean checkout and build `dist/DetectorCheck.html`. Repeat the build and compare SHA-256.
2. Check the HTML offline with synthetic data. Bundle the single file with the user guides, synthetic examples and license. Keep exported reports outside the repository and release assets.
3. Inspect the exact source file list and commit history. Exclude personal records, original papers, internal discussions, proprietary calibration files, unpublished measurements, credentials and external validation labels.
4. Record the source commit, software version, release filenames and checksums. Verify the archives in a new directory and run the source tests again.
