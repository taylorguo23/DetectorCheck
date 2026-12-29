"""Independent numerical checks of the bundled synthetic examples.

Python 3.11+ standard library. Runs the public CLI on the original fixtures.
The reference calculations below intentionally use different implementations.
These are visible regression examples, not a blind evaluation.
"""
from __future__ import annotations

import csv
import io
import json
import math
import shutil
import statistics
import subprocess
import tempfile
from decimal import Decimal as D, localcontext
from fractions import Fraction as F
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
EXAMPLES = ROOT / "examples"
NODE = shutil.which("node")


def check(condition, msg):
    if not condition:
        raise ValueError(msg)


def close(a, b, description, tol=2e-12):
    check(math.isclose(a, float(b), rel_tol=tol, abs_tol=0), f"{description}: {a} vs {b}")


def run(file, *flags):
    result = subprocess.run(
        [NODE, "cli/check.js", *flags, str(file)],
        cwd=ROOT, check=True, stdout=subprocess.PIPE, timeout=15,
    )
    return json.loads(result.stdout)


def case(name):
    path = EXAMPLES / (name + ".json")
    given = json.loads(path.read_text(encoding="utf-8"))
    computed = run(path)
    check(given["input"] == computed["input"], name + " inputs changed")
    return given["input"], computed["output"]


def rows(s):
    grid = list(csv.reader(io.StringIO(s["data"])))
    return grid[int(s["first"]) - 1 : int(s["last"]) if s["last"] else None]


def detector():
    s, o = case("diode")
    q = D("1.602176634e-19")
    hc = D("6.62607015e-34") * D("299792458")
    k = D("1.380649e-23")
    watts = D(s["power"]) / 10**6
    area = D(s["area"]) / 100
    amperes = D(s["net"]) / 10**6
    density = D(s["noise"]) / 10**15
    photons = watts * D(s["wavelength"]) / 10**9 / hc
    charge = amperes / q
    close(o["values"]["eqe"], 100 * charge / photons, "photon counting")
    close(o["values"]["response"], amperes / watts, "net response")
    snr = amperes / density
    close(o["values"]["nep"], watts / snr, "power at unit SNR")
    close(o["values"]["detectivity"], snr * area.sqrt() / watts, "area normalized SNR")
    close(o["shotASD"] ** 2, 2 * q * D(s["dark"]) / 10**9, "Poisson PSD")
    resistance = D(s["shunt"]) * 10**9
    johnson_volts = (4 * k * D(s["temperature"]) * resistance).sqrt()
    close(o["thermalASD"], johnson_volts / resistance, "Johnson voltage conversion")

    # Same operating point entered through independent input routes.
    sheet = json.loads((EXAMPLES / "diode.json").read_text(encoding="utf-8"))
    equivalent = [
        {"signalMode": "total", "illuminated": "-1.0995"},
        {"powerMode": "irradiance", "irradiance": "8", "irradianceUnit": "W/m²",
         "overlap": "250000", "overlapUnit": "µm²"},
        {"signalMode": "eqe", "eqe": str(100 * charge / photons)[:34]},
        {"noiseMode": "voltage", "vnoise": "1.8", "transfer": "100", "transferUnit": "kV/A"},
        {"noiseMode": "psd", "psd": "3.24e-28"},
        {"noiseMode": "rms", "rms": "0.18", "enbw": "0.1", "enbwUnit": "kHz"},
    ]
    with tempfile.TemporaryDirectory() as temp:
        file = Path(temp) / "equivalent.json"
        for alternative in equivalent:
            changed = {**sheet, "input": {**sheet["input"], **alternative}}
            file.write_text(json.dumps(changed), encoding="utf-8")
            r = run(file)["output"]
            for key, expected in o["values"].items():
                close(r["values"][key], expected, f"{alternative} {key}")


def spectra():
    s, o = case("frequency")
    vals = [[D(token) for token in r] for r in rows(s)]
    area = D(s["area"]) / 100
    density = [v[1] * D("1e-15") for v in vals]
    # Equivalent trapezoid weights placed at the original observations.
    f = [v[0] for v in vals]
    weights = [(f[min(i + 1, len(f)-1)] - f[max(0, i-1)]) / 2 for i in range(len(f))]
    energy = sum(w * x**2 for w, x in zip(weights, density, strict=True))
    close(o["rms"], energy.sqrt(), "band RMS")
    count = 0
    for record, noise, point in zip(vals, density, o["points"], strict=True):
        expected = area.sqrt() / (noise / record[2])
        close(point["detectivity"], expected, "spectral D*")
        count += abs(record[3] - expected) > D(s["tolerance"]) / 100 * expected
    check(o["beyondD"] == count == 7, "spectral comparison count")
    s, o = case("wavelength")
    for v, p in zip(rows(s), o["points"], strict=True):
        nm, response, _ = map(D, v)
        # Photon energy in eV with wavelength in nm.
        close(p["eqe"], 100 * response * D("1239.8419843320026") / nm, "spectral EQE")
        close(p["nep"], D(s["fixedASD"]) / 10**15 / response, "spectral NEP")


def traces():
    s, o = case("residual")
    r = int(s["radius"])
    arrays = [[F(row[j]) for row in rows(s) if row[j]] for j in range(2)]
    # Exact rational moving mean, independent of floating-point detrending.
    a, b = [
        [float(v[k] - statistics.mean(v[k-r:k+r+1])) for k in range(r, len(v)-r)]
        for v in arrays
    ]
    candidates = []
    m = int(s["maxLag"])
    for reverse in (False, True):
        v = b[::-1] if reverse else b
        for lag in range(-m, m+1):
            pairs = [(x, v[i+lag]) for i, x in enumerate(a) if 0 <= i + lag < len(v)]
            if len(pairs) < max(12, math.ceil(0.6 * min(len(a), len(v)))):
                continue
            corr = statistics.correlation(*zip(*pairs))
            candidates.append((abs(corr), reverse, lag, len(pairs)))
    score, direction, lag, n = max(candidates)
    close(score, abs(o["residualR"]), "residual r")
    check((o["reversed"], o["lag"], o["count"]) == (direction, lag, n), "trace alignment")
    check(len(candidates) == o["trials"], "number of searched windows")
    s, o = case("transform")
    mask = [math.floor(F(a)*F(s["gain"]) + F(s["offset"])) == F(b) for a, b in rows(s)]
    check(mask == [p["match"] for p in o["points"]], "exact rounding mask")
    check(sum(mask) == o["matches"] == 38, "exact rounding count")


def summaries():
    s, o = case("histogram")
    x = list(map(F, (r[0] for r in rows(s))))
    edges = [F(i, 5) for i in range(6)]
    counts = [sum(a <= v < b for v in x) for a, b in zip(edges, edges[1:])]
    counts[-1] += x.count(edges[-1])
    check(counts == [p["observed"] for p in o["bins"]], "histogram")
    close(o["mean"], statistics.mean(x), "sample mean")
    close(o["sd"], statistics.stdev(x), "sample SD")
    s, o = case("range")
    # The endpoints have deviations of at least 1.90 even at favorable rounding.
    lower = (D(2) * D("1.90")**2 / (int(s["n"]) - 1)).sqrt()
    close(o["sdBounds"][0], lower, "SD lower bound")
    check(lower > D("0.255") and o["outside"], "range example")
    s, o = case("count")
    n = int(s["n"])
    possible = [k for k in range(n+1) if abs(F(100*k, n)-F(s["stat"])) <= F(1, 20)]
    check(not possible and o["outside"], "integer percentage")
    s, o = case("product")
    # Even the population version gives too small an upper bound.
    check(D("2.005")*D("3.005")+D(".105")**2 < D("6.095") and o["outside"], "paired product")
    s, o = case("regression")
    check(D("0.105")*D("1.005")**2 < D("0.245") and o["outside"], "MSE and R²")


def fft():
    s, o = case("fft")
    n, rate = int(s["samples"]), int(s["rate"])
    window = [math.sin(math.pi*i/n)**2 for i in range(n)]
    independent = rate * math.fsum(x*x for x in window) / math.fsum(window)**2
    close(o["enbw"], independent, "direct sum of periodic Hann window")
    starts = range(0, int(s["duration"])*rate-n+1, n-int(s["overlapSamples"]))
    check(o["segments"] == len(starts), "complete segments")
    close(o["bin"], rate / int(s["nfft"]), "frequency grid")
    check(o["nyquist"] < int(s["upper"]) and "nyquist" in o["flags"], "sampling flag")


def main():
    check(bool(NODE), "Install Node.js to run the JavaScript application under test.")
    with localcontext() as context:
        context.prec = 55
        for verify in (detector, spectra, traces, summaries, fft):
            verify()
            print("OK", verify.__name__)
    print("Verified all 11 synthetic examples and 6 equivalent input routes.")


if __name__ == "__main__":
    main()
