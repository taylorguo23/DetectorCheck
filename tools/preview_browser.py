"""Exercise the seven new workflows from the single local HTML file while offline."""
import argparse
import csv
import io
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
CASES = {
    'missing-noise': ('performance', 'D* remains unverified', 'D* 仍未得到独立核实', '12.6728'),
    'calibration': ('performance', 'Measurement uncertainty', '测量不确定度', '5.099'),
    'sparse-noise': ('spectrum', 'How much does interpolation matter?', '插值方法影响多大', '2.62826'),
    'controls': ('traces', 'Same search on control traces', '对照曲线的相同搜索', '4 / 4'),
    'three-devices': ('statistics', 'Outside the stated constraints', '与给定条件不相容', '5.00501'),
    'one-extreme': ('statistics', 'What does ± mean?', '± 代表什么', '0.5'),
    'pairings': ('statistics', 'Two possible pairings', '两种可能的配对', '2.75'),
}


def run(page, width, html, temp, samples):
    errors, attempted = [], []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: attempted.append(r.url))
    page.set_default_timeout(5500)
    # Load the exact document bytes offline even in managed browsers that
    # disable all file:// navigation. The application needs no base URL.
    page.set_content(html.read_text(encoding='utf-8'))

    def click(action):
        page.locator(f'[data-action="{action}"]:visible').first.click()

    def download(key, fmt):
        click('save')
        with page.expect_download() as dl:
            click(fmt)
        path = temp / (key + '.' + fmt)
        dl.value.save_as(str(path))
        return path

    for key, (mode, en, zh, num) in CASES.items():
        page.locator(f'[data-mode="{mode}"]').click()
        click('example')
        page.locator(f'[data-case="{key}"]').click()
        for lang, expected in [('en', en), ('zh', zh)]:
            text = page.inner_text('#out')
            assert expected in text and num in text, (key, lang, text[:850])
            assert not any(x in text for x in ['undefined', 'NaN', 'Infinity'])
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), (width, key, lang)
            assert page.evaluate("""Array.from(document.querySelectorAll(
                '.tool,.metrics>div,.inputWrap,.plotCanvas,.tile,.verdict,.readings'))
                .every(el => el.scrollWidth <= el.clientWidth+2)"""), (width, key, lang)
            if key == 'missing-noise':
                assert 'Within tolerance' not in text and '在容差内' not in text
            if width == 1360:
                pdf = page.pdf(format='A4', print_background=True)
                assert pdf.startswith(b'%PDF-') and len(pdf) > 10000
                if samples:
                    (samples / (key + '-' + lang + '.pdf')).write_bytes(pdf)
            if samples and width in [1360, 390] and key in ['calibration', 'controls', 'three-devices']:
                page.locator('#out').screenshot(path=str(samples / f'{key}-{lang}-{width}.png'))
            click('lang')
        if width == 1360:
            cli = ['node', 'cli/check.js']
            path = download(key, 'json')
            saved = json.loads(path.read_text(encoding='utf-8-sig'))
            original = ROOT / 'examples' / (key + '.json')
            expected = json.loads(subprocess.check_output(cli + [str(original)], cwd=ROOT))
            assert saved == expected, (key, 'Browser and CLI JSON disagree')
            data = download(key, 'csv').read_text(encoding='utf-8-sig')
            reference = subprocess.check_output(cli + ['--csv', str(path)], cwd=ROOT, text=True)
            assert list(csv.reader(io.StringIO(data))) == list(csv.reader(io.StringIO(reference))), key
            if key == 'calibration':
                page.fill('#i_rhoRA', '.90')
                assert page.locator('#i_rhoRA').get_attribute('aria-invalid') == 'true'
                assert not page.locator('.band').count()
                page.fill('#i_rhoRA', '-.80')
                assert '1.4142' in page.inner_text('#out')
            if key == 'controls':
                page.fill('#i_controlCols', 'C, C')
                assert page.locator('#i_controlCols').get_attribute('aria-invalid') == 'true'
                page.fill('#i_controlCols', 'C, D')
                assert '2 / 2' in page.inner_text('#out')
    assert not errors and not attempted, (width, errors, attempted)
    print(width, 'px. Seven examples, English and Chinese, no page errors or extra requests.')


def experiment(page, width, folder, samples):
    scores = list(csv.reader((folder / 'search-scores.csv').read_text(encoding='utf-8').splitlines()))[1:]
    assert len(scores) == 1024
    errors, attempted = [], []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: attempted.append(r.url))
    page.set_content((folder / 'search-experiment.html').read_text(encoding='utf-8'))
    page.set_default_timeout(3500)
    for model, phi in [('white', 0), ('red', .9)]:
        group = [row[2:] for row in scores if float(row[1]) == phi]
        assert len(group) == 512
        page.locator('#' + model).click()
        for lang in ['en', 'zh']:
            for level in [0, 40, 80, 95, 100, 90]:
                page.locator('#level').fill(str(level))
                counts = [sum(float(x) >= level/100 for x in col) for col in zip(*group)]
                caption = page.locator('#plot').get_attribute('aria-label')
                assert all(str(n) + ' / 512' in caption for n in counts), (caption, counts)
                assert page.locator('#stats strong').all_text_contents() == [
                    f'{n*100/512:.1f}%' for n in counts], (width, level, counts)
                assert page.locator('#plot circle').count() == 3
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
                assert page.locator('html').get_attribute('lang').startswith(lang)
            if samples and width in [1360, 390]:
                page.screenshot(path=str(samples / f'search-{model}-{lang}-{width}.png'), full_page=True)
            page.locator('#lang').click()
    assert not errors and not attempted, (width, errors, attempted)
    print(width, 'px. Search experiment agrees with CSV counts at six levels in both models.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--browser', help='Path to Chromium')
    parser.add_argument('--file', type=Path, default=ROOT / 'dist/DetectorCheck.html')
    parser.add_argument('--study-only', action='store_true', help='Check just the companion experiment.')
    parser.add_argument('--study-dir', type=Path, default=ROOT / 'dist')
    parser.add_argument('--samples', type=Path, help='Optional local folder for synthetic print and screen checks.')
    args = parser.parse_args()
    if args.samples:
        args.samples.mkdir(exist_ok=True, parents=True)
    with sync_playwright() as pw, TemporaryDirectory() as temp:
        browser = pw.chromium.launch(executable_path=args.browser, headless=True)
        for width in [1360, 960, 768, 390, 320]:
            ctx = browser.new_context(offline=True, accept_downloads=True,
                                      viewport={'width': width, 'height': 860})
            if not args.study_only:
                run(ctx.new_page(), width, args.file, Path(temp), args.samples)
            experiment(ctx.new_page(), width, args.study_dir, args.samples)
            ctx.close()
        browser.close()
    if not args.study_only:
        print('Seven JSON/CSV exports agree with CLI. Fourteen A4 print jobs completed.')


if __name__ == '__main__':
    main()
