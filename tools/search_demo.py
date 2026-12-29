"""Compare fixed and searched absolute r on independent synthetic trace pairs.

No data downloads or fitted thresholds. All search scores come from the
shipped DetectorCheck engine. The fixed-window scores get a second check via
Python's statistics module. This is an illustration, not a significance test.
"""
import argparse
import base64
import csv
import hashlib
import io
import json
import math
from pathlib import Path
import random
import statistics
import subprocess

ROOT = Path(__file__).resolve().parents[1]
N = 512
SEED = 20261229

SCORE = """
const {run,blank} = require('./src/engine');
const data = JSON.parse(require('node:fs').readFileSync(0,'utf8'));
const settings = [
  {last:'19',span:'12'},
  {maxLag:'10',direction:'both',span:'12'},
  {maxLag:'10',direction:'both',span:'36'},
];
const answers = data.map(table => settings.map(plan => {
  const sheet = blank('traces');
  Object.assign(sheet.input, {data:table,sourceA:'model',sourceB:'model'}, plan);
  const {eligible,trials,residualR} = run(sheet).output;
  if (eligible !== trials) throw new Error('Unusable synthetic window.');
  return [trials,Math.abs(residualR)];
}));
process.stdout.write(JSON.stringify(answers));
"""


def simulate(rng, phi):
    x = rng.gauss(0, 1)
    yield x
    for _ in range(95):
        x = phi * x + math.sqrt(1 - phi**2) * rng.gauss(0, 1)
        yield x


def fixed_trace(x):
    return [x[i] - statistics.fmean(x[i - 3:i + 4]) for i in range(3, 15)]


def one_condition(rng, phi):
    pairs = [(list(simulate(rng, phi)), list(simulate(rng, phi))) for _ in range(N)]
    tables = ['a,b\n' + '\n'.join(f'{x},{y}' for x, y in zip(a, b)) for a, b in pairs]
    scores = json.loads(subprocess.run(
        ['node', '-e', SCORE], cwd=ROOT, text=True, input=json.dumps(tables),
        capture_output=True, check=True).stdout)
    # Independent fixed-window calculation and search size from the protocol.
    assert len(scores) == N
    for (a, b), row in zip(pairs, scores):
        assert [size for size, _ in row] == [1, 3098, 2090]
        ref = abs(statistics.correlation(fixed_trace(a), fixed_trace(b)))
        assert math.isclose(row[0][1], ref, abs_tol=2e-12)
        assert row[1][1] + 2e-12 >= ref
    for k, label in enumerate(('fixed12', 'search12', 'search36')):
        values = [r[k][1] for r in scores]
        print(f'phi={phi:.1f}  {label:8s}  windows={scores[0][k][0]:4d}  '
              f'median={statistics.median(values):.4f}  '
              f'|r|>=0.90: {sum(x >= .9 for x in values)}/{N}')
    return [[i, phi, *(f'{score:.12f}' for _, score in row)]
            for i, row in enumerate(scores, 1)]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--csv', type=Path, help='Optional destination for synthetic per-pair scores.')
    parser.add_argument('--html', type=Path, help='Optional self-contained interactive demonstration.')
    args = parser.parse_args()
    rng = random.Random(SEED)
    print(f'Simulated independent pairs. Seed {SEED}. No papers or experimental records.')
    rows = [row for phi in (0, 0.9) for row in one_condition(rng, phi)]
    if args.csv:
        buf = io.StringIO()
        writer = csv.writer(buf, lineterminator='\n')
        writer.writerow(['pair', 'AR1_phi', 'fixed_12_abs_r', 'best_12_abs_r', 'best_36_abs_r'])
        writer.writerows(rows)
        args.csv.write_text(buf.getvalue(), encoding='utf-8', newline='\n')
    if args.html:
        # Embed only the generated numeric scores. There is no user data
        # input, tracking, storage or network access in the demonstration.
        template = (ROOT / 'tools/search_template.html').read_text(encoding='utf-8')
        payload = json.dumps([[float(v) for v in row[1:]] for row in rows], separators=(',', ':'))
        html = template.replace('{{SCORES}}', payload)
        script = html.split('<script>', 1)[1].split('</script>', 1)[0]
        digest = base64.b64encode(hashlib.sha256(script.encode()).digest()).decode()
        args.html.write_text(html.replace('{{HASH}}', digest), encoding='utf-8', newline='\n')


if __name__ == '__main__':
    main()
