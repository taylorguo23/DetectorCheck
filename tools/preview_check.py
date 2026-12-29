"""Recompute the preview's synthetic exercises independently with Python 3.10+.

No protected data or instrument records. The checks are visible to developers.
Run alongside the original tools/reference_check.py, never in place of it.
"""
import csv
from decimal import Decimal as D
from itertools import combinations_with_replacement as samples, permutations, product
import json
import math
from pathlib import Path
import statistics
import subprocess

ROOT = Path(__file__).resolve().parents[1]
EXAMPLES = ROOT / 'examples'


def cli(name):
    path = EXAMPLES / (name + '.json')
    return json.loads(subprocess.check_output(['node', 'cli/check.js', str(path)], cwd=ROOT))['output']


def close(got, want, rtol=5e-12):
    assert math.isclose(got, float(want), rel_tol=rtol), (got, want)


def detector():
    missing = cli('missing-noise')
    assert missing['state'] == 'incomplete' and missing['noise'] is None
    assert missing['values']['detectivity'] is None
    close(missing['impliedASD'], (D('1.10') / D('2.00')) * D('0.0025').sqrt() / D('2.17e12'))
    cal = cli('calibration')
    # Propagate in physical units with numerical partial derivatives.
    point = [.55, 18e-15, .0025, 850e-9]
    sd = [f * v for f, v in zip([.05, .04, .06, .002], point)]
    def metrics(r, noise, area, wavelength):
        return {
            'response': r, 'eqe': r * 100 * 6.62607015e-34 * 299792458 / (wavelength * 1.602176634e-19),
            'nep': noise / r, 'detectivity': r * math.sqrt(area) / noise,
        }
    for key, center in metrics(*point).items():
        effects = []
        for k in range(4):
            plus, minus = point.copy(), point.copy()
            h = point[k] * 1e-5
            plus[k] += h
            minus[k] -= h
            effects.append((metrics(*plus)[key] - metrics(*minus)[key]) * sd[k] / (2 * h))
        independent = math.hypot(*effects)
        with_cov = math.sqrt(independent**2 + 2 * .60 * effects[0] * effects[1])
        reported = cal['uncertainty']['metrics'][key]
        close(cal['values'][key], center)
        close(reported['absolute'], with_cov, 3e-9)
        close(reported['relativePct'], with_cov / center * 100, 3e-9)
        close(reported['independentPct'], independent / center * 100, 3e-9)
    print('OK  Inverse D* check and finite-difference uncertainty for four quantities')


def spectrum():
    out = cli('sparse-noise')
    with (EXAMPLES / 'sparse-noise.csv').open(encoding='utf-8') as f:
        rows = list(csv.reader(f))[1:]
    pairs = [(D(x), D(y)) for x, y in rows]
    assert all(x * y == 1 for x, y in pairs)
    linear = sum((u - x) * (v + y) / 2 for (x, y), (u, v) in zip(pairs, pairs[1:]))
    target = math.log(float(pairs[-1][0] / pairs[0][0]))
    close(out['rms'], linear.sqrt() * D('1e-12'))
    close(out['interpolation']['powerLawRMS'], math.sqrt(target) * 1e-12)
    close(out['interpolation']['deltaPct'], 100 * (math.sqrt(target / float(linear)) - 1))
    assert out['interpolation']['mostSensitive']['first'] == 2
    print('OK  Trapezoids in power and an analytic 1/f integral')


def extrema():
    out = cli('three-devices')
    # For n=3, after choosing L, H and m the third device is determined.
    # All eight vertices of this interval box are valid ordered triples.
    # Squared spread is convex, so its maximum occurs at a vertex.
    triples = [(low, 3 * mean - low - high, high) for low, high, mean in product(
        [-.005, .005], [9.995, 10.005], [4.995, 5.005])]
    assert all(a <= b <= c for a, b, c in triples)
    upper = max(map(statistics.stdev, triples))
    # H - L >= 9.99 forces the two endpoint squared deviations to sum to
    # at least (9.99)^2 / 2. The following midpoint sample attains equality.
    lower = statistics.stdev([.005, 5, 9.995])
    close(out['jointSDBounds'][0], lower)
    close(out['jointSDBounds'][1], upper)
    assert out['sdBounds'][0] < lower and out['sdBounds'][1] > upper
    assert upper < 5.995 and out['conflict']
    one = cli('one-extreme')
    witnesses = [[8, 10.5, 10.5, 10.5, 10.5], [8, 8, 8, 8, 18]]
    for k, sample in enumerate(witnesses):
        assert statistics.mean(sample) == 10
        for name, spread in [('sample', statistics.stdev(sample)),
                             ('population', statistics.pstdev(sample)),
                             ('sem', statistics.stdev(sample) / math.sqrt(5))]:
            close(one['interpretations'][name]['bounds'][k], spread)
    assert one['conflict'] and not one['interpretations']['sem']['outside']
    two = cli('pairings')
    possible = {statistics.mean(x * y for x, y in zip([0, 2], ys)) for ys in permutations([1, 3])}
    assert possible == {1, 3} and 2.75 not in possible
    assert two['conflict'] and not two['outside']
    print('OK  Three-device upper bound, one-endpoint samples and two possible product means')


def valid_samples():
    # Each input comes from a valid raw sample. Mix the numbers of displayed
    # decimals, signs, ties, multiplicities, SD definitions and known endpoints.
    cases = []
    grid = [D(k) / 40 for k in [-289, -41, 0, 56, 313]]
    for n in range(2, 8):
        for sample in samples(grid, n):
            m = statistics.mean(sample)
            sd = statistics.stdev(sample)
            for kind, v in [('sample', sd), ('population', statistics.pstdev(sample)),
                            ('sem', sd / D(n).sqrt())]:
                for seen in ['both', 'minimum', 'maximum']:
                    cases.append([kind, float(v), dict(
                        n=str(n), mean=f'{m:.2f}', sd=f'{v:.3f}',
                        minimum='' if seen == 'maximum' else f'{sample[0]:.1f}',
                        maximum='' if seen == 'minimum' else f'{sample[-1]:.2f}',
                        convention='population' if kind == 'population' else 'sample')])
    evaluate = """
    const {statistics} = require('./src/stats');
    const cases = JSON.parse(require('node:fs').readFileSync(0,'utf8'));
    for (const [kind,actual,fields] of cases) {
      const check = statistics({precision:'rounded',model:'range', ...fields});
      const result = check.interpretations?.[kind];
      if (!result || result.outside || (kind !== 'sem' && check.conflict) ||
          actual < result.bounds[0] - 1e-11 || actual > result.bounds[1] + 1e-11)
        throw new Error(JSON.stringify({fields, kind, actual, check}));
    }
    console.log(cases.length);
    """
    n = subprocess.run(['node', '-e', evaluate], input=json.dumps(cases), text=True,
                       stdout=subprocess.PIPE, cwd=ROOT, check=True).stdout
    assert int(n) == len(cases)
    print('OK ', len(cases), 'valid rounded summaries, including SEM and single extrema')


def traces():
    out = cli('controls')
    with (EXAMPLES / 'controls.csv').open(encoding='utf-8') as f:
        values = list(csv.reader(f))[1:]
    def residual(column):
        v = list(map(float, column))
        return [(k + 2, v[k] - statistics.fmean(v[k - 3:k + 4])) for k in range(3, len(v) - 3)]
    a, *others = [residual(x) for x in zip(*values)]
    first = statistics.correlation([x[1] for x in a[:12]], [y[1] for y in others[0][:12]])
    close(out['referenceWindow']['residualR'], first)
    assert out['referenceWindow']['rowsA'] == out['referenceWindow']['rowsB'] == [5, 16]
    peaks = []
    for tab, shown in zip(others, [out, *out['controls']['rows']]):
        # Directly enumerate all pairs of 12-point slices whose start
        # indices differ by at most ten. Do not reuse the engine's lag loop.
        scores = []
        for reverse, b in [(False, tab), (True, tab[::-1])]:
            for i in range(len(a) - 11):
                for j in range(max(0, i - 10), min(i + 11, len(b) - 11)):
                    ra, x = zip(*a[i:i + 12])
                    rb, y = zip(*b[j:j + 12])
                    r = statistics.correlation(x, y)
                    scores.append((abs(r), r, reverse, j - i, [ra[0], ra[-1]], [rb[0], rb[-1]]))
        assert len(scores) == shown['eligible'] == shown['trials'] == 3098
        magnitude, r, reverse, lag, ra, rb = max(scores)
        close(shown['residualR'], r)
        assert shown['reversed'] == reverse and shown['lag'] == lag
        if shown is out:
            assert ra == [out['points'][k]['rowA'] for k in (0, -1)]
            assert rb == [out['points'][k]['rowB'] for k in (0, -1)]
        else:
            assert shown['rowsA'] == ra and shown['rowsControl'] == rb
        peaks.append(magnitude)
    assert len(peaks) == 5
    assert sum(x >= peaks[0] for x in peaks[1:]) == out['controls']['reaching'] == 4
    assert len(peaks) * 3098 == out['controls']['totalTrials']
    print('OK  15,490 trace windows, selected rows, lags, directions and control count')


if __name__ == '__main__':
    detector()
    spectrum()
    extrema()
    valid_samples()
    traces()
    print('All seven new synthetic worksheets checked against separate Python calculations.')
