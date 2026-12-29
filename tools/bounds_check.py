"""Independent exact check for rounded, attained extrema on small samples.

Enumerate vertices for the maximum and stationary points on faces for
the minimum. This uses rational arithmetic, no fitted tolerances and no
formula for the position of the extremizing mean from the tool.
"""
from decimal import Decimal
from fractions import Fraction as F
from itertools import combinations
import json
import math
from pathlib import Path
import random
import subprocess

ROOT = Path(__file__).resolve().parents[1]


def interval(token):
    center = Decimal(token)
    step = Decimal(1).scaleb(center.as_tuple().exponent)
    return F(center) - F(step) / 2, F(center) + F(step) / 2


def solve(rows):
    """Solve one square system given augmented rows. Ignore singular sets."""
    a = [list(map(F, r)) for r in rows]
    for j in range(len(a)):
        k = next((q for q in range(j, len(a)) if a[q][j]), None)
        if k is None:
            return None
        a[j], a[k] = a[k], a[j]
        a[j] = [x / a[j][j] for x in a[j]]
        for i, line in enumerate(a):
            if i != j and line[j]:
                a[i] = [x - line[j] * y for x, y in zip(line, a[j])]
    return [line[-1] for line in a]


def constraints(s, weights):
    """Half-spaces for ordered samples, two rounded extrema and rounded mean."""
    dim = len(weights)
    identity = [[int(i == j) for j in range(dim)] for i in range(dim)]
    for i in range(dim - 1):
        yield [x-y for x, y in zip(identity[i], identity[i+1])], 0
    for key, v in [('minimum', identity[0]), ('maximum', identity[-1]),
                   ('mean', [F(w, sum(weights)) for w in weights])]:
        low, high = interval(s[key])
        yield v, high
        yield [-x for x in v], -low


def energies(s, minimize):
    n = int(s['n'])
    # Averaging all interior values keeps order, endpoints and mean,
    # and cannot increase squared spread. Enumerate the full n-vector
    # for the maximum, including all possible multiplicities.
    weights = [1, n - 2, 1] if minimize and n > 2 else [1] * n
    d = len(weights)
    planes = list(constraints(s, weights))
    # Q = diag(w) - w w' / n, so x'Qx is the squared deviation sum.
    q = [[(w if i == j else 0) - F(w * v, n)
          for j, v in enumerate(weights)] for i, w in enumerate(weights)]
    # A convex quadratic reaches a maximum at some vertex. For its
    # minimum, include stationary points on every lower-dimensional face.
    # A constant interior optimum can be translated to the boundary.
    for count in (range(1, d + 1) if minimize else [d]):
        for active in combinations(planes, count):
            if count == d:
                rows = [v + [b] for v, b in active]
            else:
                rows = [line + [v[i] for v, _ in active] + [0] for i, line in enumerate(q)]
                rows += [v + [0] * count + [b] for v, b in active]
            answer = solve(rows)
            if answer is None:
                continue
            x = answer[:d]
            if any(sum(a * y for a, y in zip(v, x)) > b for v, b in planes):
                continue
            values = [y for y, w in zip(x, weights) for _ in range(w)]
            mean = sum(values) / n
            yield sum((a - mean)**2 for a in values)


def fixtures():
    rng = random.Random(602)
    for n in (2, 3, 4, 5):
        for low, high, mean in [
            ('0.00', '10.00', '5.00'), ('0.0', '8.0', '1.95'),
            ('1', '2', '1.5'), ('1', '1.10', '1.12'),
            ('-8.000', '-8.000', '-8.0'), ('-2.1', '1.2', '5.0'),
            ('-1.002', '4.50', '0'), ('-5e-2', '1e-2', '-0.04'),
            ('1.20', '1.20', '1.2'), ('0', '10', '5'),
        ]:
            yield dict(n=str(n), minimum=low, maximum=high, mean=mean)
        for _ in range(6):
            sample = [Decimal(rng.randrange(-401, 501)) / 100 for _ in range(n)]
            def show(x):
                return f'{x:.{rng.randrange(3)}f}'
            yield dict(n=str(n), minimum=show(min(sample)), maximum=show(max(sample)),
                       mean=show(sum(sample) / n))


def main():
    cases = list(fixtures())
    runner = """
    const {statistics}=require('./src/stats');
    const inputs=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
    process.stdout.write(JSON.stringify(inputs.map(s =>
      statistics({...s,model:'range',convention:'sample',precision:'rounded',sd:'1.00'}).jointSDBounds)));
    """
    answers = json.loads(subprocess.run(['node', '-e', runner], input=json.dumps(cases),
                         text=True, stdout=subprocess.PIPE, cwd=ROOT, check=True).stdout)
    feasible = 0
    assert len(cases) == len(answers)
    for s, answer in zip(cases, answers):
        largest = max(energies(s, False), default=None)
        if largest is None:
            assert answer is None, s
            continue
        feasible += 1
        smallest = min(energies(s, True))
        assert 0 <= smallest <= largest
        for val, total in zip(answer, [smallest, largest]):
            expected = math.sqrt(total / (int(s['n']) - 1))
            assert math.isclose(val, expected, rel_tol=2e-12, abs_tol=1e-14), (s, answer, expected)
    print('Exact rational cross-check:', feasible, 'SD intervals and',
          len(cases) - feasible, 'incompatible mean ranges.')


if __name__ == '__main__':
    main()
