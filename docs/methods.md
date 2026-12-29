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

The headline uses the same decision for a single device and a batch row. A comparison outside tolerance calls for review. If no comparison is outside tolerance but a requested check lacks an independent input, the row is incomplete. A row is within tolerance only when every requested comparison is available and passes. With no reported claims, it is a calculation only. Noise estimates retain their model labels. An implied noise density or area never fills the missing input in the forward equation.

### Optional measurement uncertainty

Use relative standard uncertainties u in percent for effective values at a single operating point. Start with the combined uncertainty in responsivity R, including optical power and dark subtraction if applicable. The direct EQE route instead starts with the uncertainty in the supplied efficiency. Let S denote that starting quantity. Enter current **ASD** uncertainty after any PSD, bandwidth or transimpedance conversion. For small relative errors, the relative uncertainty of ASD from PSD alone is half the relative uncertainty of PSD.

Let s, b, a, and w be the relative standard uncertainties of S, noise ASD, area, and wavelength. Let r be the correlation of S with noise ASD and c the correlation of S with area. Noise and area are assumed uncorrelated. Wavelength is uncorrelated with the other three inputs. The correlation matrix must be positive semidefinite, which here requires `r² + c² ≤ 1`. Unspecified correlations default to zero. Missing uncertainties leave the dependent outputs unquantified. A value of zero explicitly treats the input as exact.

For small perturbations, linearize the logarithms of the metric equations. Set L to w² for direct EQE input and to zero otherwise.

```text
u(R)²   = s² + L
u(EQE)² = s² + w² − L
u(NEP)² = s² + L + b² − 2rsb
u(D*)²  = s² + L + b² + a²/4 − 2rsb + csa
```

The program uses sums of squares to reduce cancellation in correlated cases. The independent column repeats the propagation with r = c = 0. Positive shared gain errors can cancel between R and noise. A common area used to compute incident power and normalize D* can give a negative c. Establish these relations from calibration records. Absolute standard uncertainty is the magnitude times the relative percentage divided by 100. For EQE in percent, the absolute result is in percentage points.

The calculation assumes small errors and a linear response near the supplied point. It propagates only the entered components. Check the calibration chain for omitted sources, dependence among the other inputs or near cancellation. Use a fuller covariance model or simulation where necessary. The displayed values use k = 1. They do not give a coverage probability, include model error, quantify uncertainty in the reported claim or change the tolerance comparison.

## 3. Spectra

Selected coordinates must increase strictly. The method preserves row identity and performs no sorting, resampling, averaging or cross-sweep merging of measured points. Wavelength coordinates are displayed in nm and frequencies in Hz. Optical and density columns are converted before comparison.

At consecutive frequencies `fⱼ`, integrate **power** density on the linear frequency axis. The reported band RMS is

```text
sqrt( sum_j (f[j+1] − f[j]) (S[j] + S[j+1]) / 2 )
```

A logarithmic display leaves the integral unchanged. This approximation assumes linear change of PSD between samples. Missing low frequencies, narrow spurs, gaps, finite analyzer bandwidth and sparse logarithmic sampling can materially affect the answer. The calculation never extrapolates. The peak is the highest sampled value. On ties the first point is shown. Constant responsivity or noise across a sweep is a user-supplied assumption.

As a sensitivity check, integrate a power law through each pair of positive PSD samples. On [f₀,f₁], define gᵢ = fᵢ Sᵢ. Integrated power equals `ln(f₁/f₀) (g₁ − g₀) / ln(g₁/g₀)`. Equal g values give the 1/f limit `g₀ ln(f₁/f₀)`. Sum the powers before taking a square root. The displayed percentage compares this RMS with the trapezoidal baseline. Highlight the interval with the largest absolute change in power, preferring the earliest numerical tie. Neither interpolation resolves missing lines. The difference describes sensitivity to a modeling choice and has no statistical coverage interpretation.

## 4. Two-trace comparison

### Residual alignment

1. Use the original values or their base-10 logarithms. Logarithms require positive entries. Preserve sample order and remove trailing empty padding separately in each channel. Interior gaps invalidate the selected range.
2. At each interior index, subtract the centered moving mean of width `2r + 1`. On a uniform index grid this is also the fitted center of a local straight line. Exclude the r end samples at either edge. The calculation works in **index space**, including for irregularly sampled coordinates.
3. Orient B as requested. Scan integer lags from −m through +m. Positive lag skips initial points in the oriented B sequence. Use the whole overlap when its length is at least 12 pairs and 60% of the shorter interior. An explicit window width of at least 12 instead scans every such window with stride 1.
4. Compute the Pearson correlation of the two residual vectors. A standard deviation at or below 128 machine epsilons times the numerical reference scale is treated as unresolved. The reference uses the larger of the absolute residual mean and the RMS of local source magnitudes. This protects a nearly constant residual against subtraction roundoff.
5. Select the largest absolute correlation and retain its sign. Numerical ties within 10⁻¹³ prefer more points, forward orientation, then smaller absolute lag. A remaining tie follows scan order. The display reports all tried and usable windows, the winning source rows, and an ordinary least-squares fit of B on A on the selected signal scale.
6. Overlays center and scale each plotted channel by its own population standard deviation. The CSV includes the original values, signed residuals, standardized values and fit errors. A search over 250,000 windows or 24 million evaluated pairs is rejected in full.

The result is exploratory. Searching shifts, directions or short windows inflates apparent agreement. Residuals can reflect unresolved deterministic features, common excitation or references, mains pickup, quantization, smoothing, graphical extraction, interpolated points or an export transformation. A high correlation has no associated p-value or estimate of experimental independence. Check unrelated controls from comparable instruments and seek independent source records before interpreting it.

### Reference window and experimental controls

Report the first window at zero lag, using forward order when both directions are searched. Its length is the selected span or the full available overlap at zero lag. This reference stays fixed even if its variation is unresolved. A reference shown after exploring the data cannot make that exploration prospective.

Use up to eight optional comparison columns on B's row grid. Record each control's provenance in the worksheet notes. Each replaces B while A, preprocessing, coordinates, window lengths, orientations and search limits remain fixed. Compare the **maxima of absolute residual correlation**, using the same numerical tie tolerance of 10⁻¹³. A control counts only if the full mask of usable windows equals the target mask. A flat control or a different usable set remains visible with an exclusion reason. Search limits apply across the target and all controls together.

Controls should match acquisition, bandwidth, filtering, quantization, exposure and extraction method. Prefer clearly independent measurements. Document shared references, instrument history and interference. Neither trials nor controls are necessarily independent. The descriptive count has no p-value. Review the [synthetic search demonstration](preview.md) for an example of search selection.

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

For rounded data, intersect the printed mean interval with the mean range consistent with attaining both extrema. For possible extrema L in [a,b] and H in [c,d′], this range is `[((n−1)a + max(a,c))/n, ((n−1)d′ + min(b,d′))/n]`. Coordinates use a common decimal grid before subtracting offsets. In exact mode only, a mean discrepancy of up to 10⁻¹² of the span is allowed for roundoff.

For the minimum sum of squares, let P = max(0,m−b) and Q = max(0,c−m). At fixed mean the endpoint distances p = m−L and q = H−m must satisfy p ≥ P, q ≥ Q, p ≤ (n−1)q and q ≤ (n−1)p. The smallest jointly feasible distances are `p = max(P,Q/(n−1))` and `q = max(Q,P/(n−1))`. For n > 2 the other observations can all be equal. This gives `p² + q² + (p−q)²/(n−2)`, which is nondecreasing in each distance on the feasible region. For n = 2 use p = q and sum their squares. The minimum varies symmetrically around (b+c)/2 and is nondecreasing away from it. Choose the admissible mean nearest this midpoint. If the endpoint intervals overlap, the minimum can be zero.

For the upper bound enlarge the support to [a,d′]. At fixed total t above the minimum possible sum na, use k = floor(t / (d′−a)) upper endpoints and at most one interior value, as in the exact case. Between consecutive multiples of the span the maximizing sum of squared deviations is convex in t. Check the two ends of the allowed interval for t, plus the admissible breakpoint nearest k = n/2, where k(n−k) is largest. Overlap with these conservative bounds cannot prove existence of a feasible raw sample.

If only one **attained** extreme is supplied and its distance from the mean is h, the sum of squared deviations lies in `[nh²/(n−1), n(n−1)h²]`. The other n−1 observations coincide at the lower bound. At the upper bound n−1 values equal the supplied extreme. Rounded inputs use the smallest and largest possible h. An instrument limit or an axis boundary cannot stand in for an observed extreme.

Divide the bounds on sums of squares by n−1, n or n(n−1) before taking square roots for sample SD, population SD and conventional independent-sample SEM, respectively. Only the selected SD convention determines the headline. Overlap under another interpretation is a reason to check the definition in the original record.

The legacy export `sdBounds` records a wider support envelope for two rounded endpoints. It independently minimizes each endpoint distance over the mean interval and uses the largest `n(m−a)(d′−m)` over the same interval for an upper sum of squares. The criterion shown in the app uses `jointSDBounds` instead. For exact or one-endpoint inputs the fields agree.

### Integer totals, products and regression

- For an unweighted percent p, require an integer `K = np/100` in [0, n]. For a mean of nonnegative integer observations require integer `K = n × mean`. Compute the possible integer interval with exact decimal arithmetic.
- For paired observations, Cauchy–Schwarz gives `|mean(XY) − mean(X)mean(Y)| ≤ (d/n) SD(X) SD(Y)`. Rounded inputs use the outer product interval and the upper SDs. With exactly two paired rows the centered variables are opposites, giving only `mean(X)mean(Y) ± (d/n) SD(X) SD(Y)`. Test the two ordering intervals separately, including lower SD bounds. A central correlation estimate is descriptive.
- For unweighted predictions on the same targets, `MSE = RMSE² = (1 − R²)(d/n) SD(Y)²` and `MAE² ≤ MSE ≤ n MAE²`. Check that the four MSE intervals intersect. This assumes nonconstant targets, `R² = 1 − SSE/SST` and `MSE = SSE/n`. Adjusted R², squared Pearson correlation, cross-validation averages and differently scaled targets require other definitions.
- Equal-width histograms use left-closed, right-open bins. Include the final right edge. Assign source numbers to bins by exact decimal comparison. Counts outside the range are listed separately. Summary moments use every selected row. The reported bar series must be integer counts.

Check for standard errors, different exclusions, sample weights, rounding, transformations, alternate denominators and axis definitions. An empty intersection describes the supplied assumptions and numbers. It cannot identify the cause of a mismatch.

## 6. Acquisition

For real baseband samples at rate fₛ, the Nyquist frequency is fₛ/2. Estimate the available sample count from fₛ times duration, rounded down with a machine-precision guard. Count full segments of N samples stepped by N minus overlap. A zero-padded FFT has grid spacing fₛ/NFFT. The reciprocal segment duration is fₛ/N. Padding introduces no additional measured information.

For periodic rectangular, Hann, Hamming and Blackman windows, `ENBW = fₛ Σw² / (Σw)²`. Resolve whether reported bandwidth means ENBW, 3 dB width, FFT grid spacing or an instrument filter setting. Overlapping segments can be correlated. For a first-order 10–90% step, `f₋₃dB = ln(9)/(2π tᵣ)`. Compare like signal paths, including source, device and amplifier. Heterodyne measurements, equivalent-time sampling and multi-pole devices need their own model.
