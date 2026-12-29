# Measurement definitions and equations

Use one identified operating point for each performance comparison. Record the device, overlap geometry, area definition, wavelength, bias, optical background, gain setting, modulation frequency, electrical bandwidth and temperature. Keep model inputs and measured inputs distinguishable.

## 1. Optical response

DetectorCheck uses the SI defining values `q = 1.602176634 × 10⁻¹⁹ C`, `h = 6.62607015 × 10⁻³⁴ J s`, `c = 299792458 m/s` and `k = 1.380649 × 10⁻²³ J/K`.

| Quantity | Calculation | Assumptions |
|---|---|---|
| Net current | ΔI = I_light − I_dark | Signed measurements under matched bias and gain. A net input bypasses this subtraction. |
| Optical power | P = irradiance × illuminated overlap | Uniform irradiance on the overlap. A direct power input already represents power incident on the device. |
| Responsivity | R = \|ΔI\| / P | Positive magnitude in A/W. For a nonlinear response distinguish a finite ratio from a differential slope. |
| External quantum efficiency | EQE (%) = 100 R h c / (q λ) | Monochromatic incident photons, λ in m. Internal gain can yield apparent EQE above 100%. |

The overlap may differ from the active area. For a nonuniform beam, integrate the irradiance over the calibrated aperture and enter the resulting power. When R or EQE is an input, that same field has no independent comparison. A near-canceling difference in signed currents requires a precision check.

## 2. Noise, NEP and specific detectivity

Use input-referred **one-sided** noise densities. One Jones is 1 cm √Hz/W. The symbol A below means active area in cm².

| Input | Conversion to current amplitude spectral density iₙ, in A/√Hz |
|---|---|
| Current ASD | Use the supplied amplitude density. |
| Current PSD Sᵢ | iₙ = √Sᵢ. For example 1 pA²/Hz uses a factor of 10⁻²⁴ in SI. |
| Integrated RMS current | iₙ = Iᵣₘₛ / √ENBW only for effectively white noise over the filter passband. |
| Output voltage ASD | iₙ = eₙ / \|Zₜ(f)\| using transimpedance at that frequency. |
| Shot model | √(2 q \|I_dark\|), assuming independent Poisson carrier arrivals. |
| Thermal model | √(4 k T / Rsh), assuming an equilibrium shunt with a positive differential resistance. |

**NEP = iₙ / R** in W/√Hz and **D* = R √A / iₙ** in Jones. The density form already contains bandwidth normalization. Applying another square-root bandwidth factor would change the units. For a white-noise RMS measurement the equivalent formula is `D* = R √(A ENBW) / Iᵣₘₛ`.

The implied noise for a stated D* is `R √A / D*`. The implied area for known noise is `(D* iₙ / R)²`. These are alternative one-variable reconstructions. A numerical match with one model cannot identify the experiment's processing history.

The two ideal noise components are evaluated separately. Real signals can contain background current, generation-recombination noise, correlations, excess gain noise, low-frequency noise and amplifier contributions. These estimates cannot establish a universal measurement floor.

### Relative comparison

The signed percentage difference is `100 × (reported / calculated − 1)`. A difference exceeding the selected absolute percentage tolerance is marked for review. The equality boundary is accepted, allowing floating-point roundoff. The default 5% is a display choice. A meaningful experiment-specific tolerance requires a calibration and uncertainty budget, including shared inputs and covariance.

## 3. Spectra

Selected coordinates must increase strictly. The method preserves row identity and performs no sorting, interpolation, averaging or cross-sweep merging. Wavelength coordinates are displayed in nm and frequencies in Hz. Optical and density columns are converted before comparison.

At consecutive frequencies `fⱼ`, integrate **power** density on the linear frequency axis. The reported band RMS is

```text
sqrt( sum_j (f[j+1] − f[j]) (S[j] + S[j+1]) / 2 )
```

A logarithmic display leaves the integral unchanged. This approximation assumes linear change of PSD between samples. Missing low frequencies, narrow spurs, gaps, finite analyzer bandwidth and sparse logarithmic sampling can materially affect the answer. The calculation never extrapolates. The peak is the highest sampled value. On ties the first point is shown. Constant responsivity or noise across a sweep is a user-supplied assumption.

## 4. Two-trace comparison

### Residual alignment

1. Use the original values or their base-10 logarithms. Logarithms require positive entries. Preserve sample order and remove trailing empty padding separately in each channel. Interior gaps invalidate the selected range.
2. At each interior index, subtract the centered moving mean of width `2r + 1`. On a uniform index grid this is also the fitted center of a local straight line. Exclude the r end samples at either edge. The calculation works in **index space**, including for irregularly sampled coordinates.
3. Orient B as requested. Scan integer lags from −m through +m. Positive lag skips initial points in the oriented B sequence. Use the whole overlap when its length is at least 12 pairs and 60% of the shorter interior. An explicit window width of at least 12 instead scans every such window with stride 1.
4. Compute the Pearson correlation of the two residual vectors. A standard deviation at or below 128 machine epsilons times the numerical reference scale is treated as unresolved. The reference uses the larger of the absolute residual mean and the RMS of local source magnitudes. This protects a nearly constant residual against subtraction roundoff.
5. Select the largest absolute correlation and retain its sign. Numerical ties within 10⁻¹³ prefer more points, forward orientation, then smaller absolute lag. A remaining tie follows scan order. The display reports all tried and usable windows, the winning source rows, and an ordinary least-squares fit of B on A on the selected signal scale.
6. Overlays center and scale each plotted channel by its own population standard deviation. The CSV includes the original values, signed residuals, standardized values and fit errors. A search over 250,000 windows or 24 million evaluated pairs is rejected in full.

The result is exploratory. Searching shifts, directions or short windows inflates apparent agreement. Residuals can reflect unresolved deterministic features, common excitation or references, mains pickup, quantization, smoothing, graphical extraction, interpolated points or an export transformation. A high correlation has no associated p-value or estimate of experimental independence. Check unrelated controls from comparable instruments and seek independent source records before interpreting it.

### Specified numerical rule

Test one stated direction, lag, gain g, offset b and rounding rule on the full original overlap. This check includes endpoints. The expected value is the chosen rounding of `g × A + b`. Gain cannot be zero. Decimal input tokens are represented by integers divided by powers of ten. Equality and longest consecutive runs are evaluated with exact arithmetic. Nearest rounding sends midpoint ties away from zero. Floor rounds toward negative infinity. Truncation rounds toward zero. Negative decimal places round to powers of ten.

Plots and numeric CSV fields have floating-point display precision. The boolean match mask uses the original decimal tokens. Save the JSON when precision matters. Many matches can be expected for quantized outputs, deterministic transformations or a derived channel. Keep the selection history for any rule chosen after seeing the data.

## 5. Statistics

All checks assume the same unweighted observations and a known sample size n. Set d to n for population SD or n − 1 for sample SD. In rounded mode each printed value has a closed interval extending half a last-place unit in either direction. The endpoints allow both midpoint conventions. For example `2.0` contributes ±0.05 and `2.00` contributes ±0.005. Nonnegative dispersions are intersected with their physical domain. The range, product and regression comparisons allow a small floating-point margin, on the order of 10⁻¹² of the reference magnitude.

### Observed extrema, mean and SD

Let L and H be attained extremes and m the arithmetic mean. For n ≥ 2 it is necessary that

```text
L + (H − L)/n ≤ m ≤ H − (H − L)/n.
```

For exact inputs the minimum sum of squared deviations keeps one observation at each extreme and all other observations equal to `(nm − L − H)/(n − 2)`. For n = 2 only the endpoints contribute. The maximum places as many observations at endpoints as possible, with at most one interior observation. For normalized mean `z = (m − L)/(H − L)`, write `k = floor(nz)` and `u = nz − k`. The maximizing normalized sample contains k copies of 1, one copy of u and n − k − 1 copies of 0. Divide the appropriate sum of squared deviations by d and take the square root. Coincident endpoints require zero SD.

For rounded data the test deliberately widens the admissible region. Intersect the printed mean with the outer possible mean range. Bound the variance below using the minimum unavoidable endpoint deviations. Bound it above using `n(m − L)(H − m)/d` maximized over the enlarged support and admissible mean interval. These are outer bounds. Overlap alone cannot prove a feasible raw dataset exists.

### Integer totals, products and regression

- For an unweighted percent p, require an integer `K = np/100` in [0, n]. For a mean of nonnegative integer observations require integer `K = n × mean`. Compute the possible integer interval with exact decimal arithmetic.
- For paired observations, Cauchy–Schwarz gives `|mean(XY) − mean(X)mean(Y)| ≤ (d/n) SD(X) SD(Y)`. Rounded inputs use the outer product interval and the upper SDs. A central correlation estimate is descriptive.
- For unweighted predictions on the same targets, `MSE = RMSE² = (1 − R²)(d/n) SD(Y)²` and `MAE² ≤ MSE ≤ n MAE²`. Check that the four MSE intervals intersect. This assumes nonconstant targets, `R² = 1 − SSE/SST` and `MSE = SSE/n`. Adjusted R², squared Pearson correlation, cross-validation averages and differently scaled targets require other definitions.
- Equal-width histograms use left-closed, right-open bins. Include the final right edge. Assign source numbers to bins by exact decimal comparison. Counts outside the range are listed separately. Summary moments use every selected row. The reported bar series must be integer counts.

Check for standard errors, different exclusions, sample weights, rounding, transformations, alternate denominators and axis definitions. An empty intersection describes the supplied assumptions and numbers. It cannot identify the cause of a mismatch.

## 6. Acquisition

For real baseband samples at rate fₛ, the Nyquist frequency is fₛ/2. Estimate the available sample count from fₛ times duration, rounded down with a machine-precision guard. Count full segments of N samples stepped by N minus overlap. A zero-padded FFT has grid spacing fₛ/NFFT. The reciprocal segment duration is fₛ/N. Padding introduces no additional measured information.

For periodic rectangular, Hann, Hamming and Blackman windows, `ENBW = fₛ Σw² / (Σw)²`. Resolve whether reported bandwidth means ENBW, 3 dB width, FFT grid spacing or an instrument filter setting. Overlapping segments can be correlated. For a first-order 10–90% step, `f₋₃dB = ln(9)/(2π tᵣ)`. Compare like signal paths, including source, device and amplifier. Heterodyne measurements, equivalent-time sampling and multi-pole devices need their own model.
