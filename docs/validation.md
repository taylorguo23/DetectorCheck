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
python3 tools/preview_check.py
python3 tools/bounds_check.py
python3 tools/search_demo.py
```

The unchanged reference checker reconstructs selected results for the 11 original examples, including photon counting, RMS from endpoint weights, exact rational local means, direct Hann-window sums and independent histogram counts. It compares six equivalent signal and noise routes with the reference diode.

The preview checker runs the CLI for the seven added exercises. It uses finite differences and a covariance term for uncertainty, an analytic integral for the 1/f spectrum, eight vertex samples for the three-device upper bound and explicit raw samples for the paired and one-extreme checks. A second enumeration checks 7,074 valid rounded summaries against both or either observed extreme and three spread definitions. The trace replay uses Python correlations and independently enumerates 15,490 windows. These are developer-visible controls throughout.

The bounds checker independently solves 64 rounded small-sample problems using exact rational arithmetic. It represents each as ordered observations with linear constraints. For the maximum squared deviation it enumerates feasible vertices. For the minimum it checks stationary points on faces after averaging interior observations. It compares both SD limits for 51 intervals and verifies 13 cases with incompatible means.

The search demonstration applies the engine to independent signals, with Python cross-checks of the fixed windows. See [the protocol and recorded results](preview.md). Use `python3 tools/search_demo.py --csv path/to/new-file.csv --html path/to/new-demo.html` to retain the 1,024 synthetic pair scores and the offline visualization. The two simulation conditions do not model any specific experiment.

For the optional browser suite, use an environment with Python Playwright and Chromium already installed. Set `--browser` to the path of a local Chromium executable, or omit it to use Playwright's installed browser.

```sh
python3 tools/browser_check.py --browser /usr/bin/chromium
python3 tools/preview_browser.py --browser /usr/bin/chromium
```

The suite loads the compiled HTML in memory in an offline browser context. It checks desktop and mobile layouts, both languages, JSON reopening, CSV and SVG downloads, print output, invalid files, batch filtering and a two-sheet workbook with an intentionally stale formula cache. It fails on page errors or outgoing requests. A managed browser may restrict local HTML, script execution or downloads. Test the intended desktop environment before distributing the app there.

The preview browser check loads the generated HTML into an offline Chromium tab. It exercises the seven additions in English and Chinese at viewport widths of 320, 390, 768, 960 and 1,360 pixels. The desktop pass checks 14 print jobs plus agreement of all seven browser JSON and CSV exports with the command line. The tests load document content directly, so local file navigation policies, other browsers and actual printers need separate testing.

## Verify the hosted app

GitHub Pages serves `index.html` and the separate synthetic `search-experiment.html` from the root of the `gh-pages` branch. The only other file is an empty `.nojekyll` marker. To compare both public pages with the matching build, run these commands from the published source checkout.

```sh
curl --fail --silent --show-error https://taylorguo23.github.io/DetectorCheck/ --output dist/pages-check.html
cmp dist/DetectorCheck.html dist/pages-check.html
curl --fail --silent --show-error https://taylorguo23.github.io/DetectorCheck/search-experiment.html --output dist/experiment-check.html
cmp dist/search-experiment.html dist/experiment-check.html
```

To check local processing, open the browser's Network panel in a clean profile, load the [web app](https://taylorguo23.github.io/DetectorCheck/) and clear the initial page request. Open a synthetic worksheet, change the noise basis and export a CSV. The app should make no further network requests. Switch the browser to offline mode without refreshing and repeat the calculation. Use only synthetic files for this check.

## Interpretation

These checks test software behavior on known data. They do not estimate the prevalence of experimental problems. The controls are public, deterministic and reproducible. They are unsuitable for measuring generalization to held-out experiments.

A prospective evaluation should independently preserve original records, establish source types, freeze input selection and search limits, and include both manipulated positives and unrelated experimental negatives. Use instrument-matched controls for environmental and processing effects. Report all prespecified tests, exclusions, false-positive rates and uncertainty intervals. Keep held-out data separate from development, and use a separate custodian. No empirical significance threshold is claimed for residual similarity.

## Building a distribution

Run `python3 tools/package_release.py` to write `dist/DetectorCheck-offline.zip` with a fresh build, generated examples and an explicit list of public guides. The package command replaces only its named build products.

The repository includes a ready-to-run [HTML file](../dist/DetectorCheck.html) and [offline ZIP](../dist/DetectorCheck-offline.zip). To check these against the [included hashes](../dist/SHA256SUMS.txt), run the following before rebuilding on a system with `sha256sum`.

```sh
cd dist
sha256sum --check SHA256SUMS.txt
```

For a new release, review the archive contents, then regenerate the checksums from inside `dist` with `sha256sum DetectorCheck-offline.zip DetectorCheck.html search-scores.csv search-experiment.html > SHA256SUMS.txt`. Commit the verified downloads and their hashes together.

1. Test from a clean checkout and build `dist/DetectorCheck.html`. Repeat the build and compare SHA-256.
2. Check the HTML offline with synthetic data. Bundle the single file with the user guides, synthetic examples and license. Keep exported reports outside the repository and release assets.
3. Inspect the exact source file list and commit history. Exclude personal records, original papers, internal discussions, proprietary calibration files, unpublished measurements, credentials and external validation labels.
4. Record the source commit, software version, release filenames and checksums. Verify the archives in a new directory and run the source tests again.
