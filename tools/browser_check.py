"""Optional offline integration tests. Requires Playwright and a local Chromium."""
from __future__ import annotations

import argparse
import io
import json
from pathlib import Path
import tempfile
from zipfile import ZipFile, ZIP_DEFLATED
from xml.etree import ElementTree as ET

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def spreadsheet():
    """A minimal two-sheet OOXML fixture with a deliberately stale formula cache."""
    book = io.BytesIO()
    rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
    main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
    parts = {
        'xl/workbook.xml': f'<workbook xmlns="{main}" xmlns:r="{rel}"><sheets>'
        '<sheet name="Derived" sheetId="1" r:id="rId1"/>'
        '<sheet name="Raw &amp; test" sheetId="2" r:id="rId2"/></sheets></workbook>',
        'xl/_rels/workbook.xml.rels':
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        f'<Relationship Id="rId1" Type="{rel}/worksheet" Target="worksheets/sheet1.xml"/>'
        f'<Relationship Id="rId2" Type="{rel}/worksheet" Target="/xl/worksheets/sheet2.xml"/></Relationships>',
        'xl/sharedStrings.xml': f'<sst xmlns="{main}"><si><t>Hz</t></si></sst>',
    }
    for i in [1, 2]:
        formula = '<f>1+1</f>' if i == 1 else ''
        parts[f'xl/worksheets/sheet{i}.xml'] = (
            f'<worksheet xmlns="{main}"><sheetData>'
            '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="inlineStr"><is><t>ASD</t></is></c></row>'
            f'<row r="2"><c r="A2"><v>1</v></c><c r="B2">{formula}<v>2e-14</v></c></row>'
            '<row r="3" hidden="1"><c r="A3"><v>3</v></c><c r="B3"><v>4e-14</v></c></row>'
            '</sheetData></worksheet>')
    with ZipFile(book, 'w', compression=ZIP_DEFLATED) as z:
        for name, content in parts.items():
            z.writestr(name, content)
    return book.getvalue()


def test_desktop(page, temp):
    def click(name):
        page.locator(f'[data-action="{name}"]:visible').first.click()

    def change(name, value):
        page.select_option('#i_' + name, value)

    def save(action):
        if action in ('csv', 'json'):
            click('save')
        with page.expect_download(timeout=5000) as dl:
            click(action)
        file = dl.value
        path = temp / file.suggested_filename
        file.save_as(str(path))
        return path.read_bytes()

    def load(name, data):
        page.set_input_files('#picker', {'name': name, 'mimeType': 'application/octet-stream', 'buffer': data})

    def demo(name):
        click('example')
        page.locator(f'[data-case="{name}"]').click()

    def switch(name):
        page.locator(f'[data-mode="{name}"]').click()

    def finish():
        page.wait_for_selector('#useTable:enabled')
        click('import')

    # Get usable SVG, JSON, CSV and printed report without a server.
    assert '1.528' in page.inner_text('.metrics')
    assert '18 fA/√Hz' in page.inner_text('output')
    click('help')
    assert page.locator('dialog[open]').count() == 1
    page.keyboard.press('Escape')
    data = save('json')
    record = json.loads(data)
    assert record['input']['net'] == '1.10' and record['origin'] == 'demo'
    assert record['output']['values']['response'] == .55
    assert b'detectivity,Jones' in save('csv')
    svg = ET.fromstring(save('svg'))
    assert svg.tag.endswith('svg') and b'Synthetic example' in ET.tostring(svg)
    page.locator('input[type=range]').first.focus()
    before = page.inner_text('output')
    page.keyboard.press('ArrowRight')
    assert before != page.inner_text('output')
    page.fill('#i_noise', '0')
    assert page.locator('#i_noise').get_attribute('aria-invalid') == 'true'
    assert page.locator('.band').count() == 0
    click('save')
    assert not page.locator('[data-action=csv]').count()
    click('close')
    page.fill('#i_noise', '36')
    assert '7.639' in page.inner_text('.metrics')
    assert 'Edited example' in page.inner_text('#origin')
    change('noiseMode', 'shot')
    assert '2.173' in page.inner_text('.metrics') and 'Shot model' in page.inner_text('.bandTag')
    change('noiseMode', 'none')
    assert 'Incomplete' in page.inner_text('.metricsTable')
    click('new')
    assert not page.input_value('#i_net') and not page.input_value('#i_reported_eqe')
    change('signalMode', 'response')
    page.fill('#i_response', '0.50')
    change('noiseMode', 'none')
    assert '0.5' in page.inner_text('.metrics')
    click('undo')
    assert page.input_value('#i_noiseMode') == 'none'
    record['output']['values']['eqe'] = -200
    record['meta']['label'] = '<b id="bad">Not markup</b>'
    load('worksheet.json', json.dumps(record).encode())
    page.wait_for_selector('.metricsTable')
    assert '80.23' in page.inner_text('.metrics')
    assert not page.locator('#bad').count()
    assert '<b' in page.inner_text('#fileInfo')
    assert page.pdf(format='A4', print_background=True).startswith(b'%PDF-')
    click('lang')
    assert '计算值' in page.inner_text('#out')
    assert page.pdf(format='A4').startswith(b'%PDF-')
    click('lang')
    # A batch can be checked and filtered with no command line installed.
    switch('performance')
    click('example')
    template = save('template')
    click('close')
    assert 'Synthetic IR' in template.decode('utf-8-sig')
    load('operating-points.csv', template)
    page.wait_for_selector('#useTable:enabled')
    assert page.input_value('#target') == 'batch'
    finish()
    assert page.locator('.batchGrid tbody tr').count() == 4
    page.select_option('#batchSelect', 'review')
    assert page.locator('.batchGrid tbody tr').count() == 1
    assert 'Synthetic near IR' in page.inner_text('.batchGrid')
    csv = save('batch-save').decode('utf-8-sig')
    assert len(csv.splitlines()) == 5 and 'review' in csv
    click('batch-row')
    assert page.input_value('#i_wavelength') == '850'
    assert page.input_value('#i_noise') == '18'
    assert 'Source row 4' in page.input_value('#i_notes')
    # Every synthetic worksheet must display in either language and export results.
    for mode, demos in {
        'performance': ['diode'], 'spectrum': ['frequency', 'wavelength'],
        'traces': ['residual', 'transform'],
        'statistics': ['range', 'histogram', 'count', 'product', 'regression'],
        'acquisition': ['fft']
    }.items():
        switch(mode)
        for name in demos:
            demo(name)
            assert page.locator('.band,.verdict').count() == 1, name
            for _ in range(2):
                section = page.inner_text('#out')
                assert not any(x in section for x in ('NaN', 'undefined', 'Infinity')), name
                click('lang')
            assert json.loads(save('json'))['mode'] == mode
            assert 'origin' in save('csv').decode('utf-8-sig')
    switch('spectrum')
    demo('frequency')
    page.select_option('[data-chart=quantity]', 'detectivity')
    assert 'Reported' in page.inner_text('.legend')
    page.select_option('[data-chart=scale]', 'linear')
    assert 'log₁₀' not in page.inner_text('.plotCanvas')
    # Formula results cannot silently enter a numerical column.
    xlsx = spreadsheet()
    load('device.xlsx', xlsx)
    page.wait_for_selector('#useTable:enabled')
    assert '[formula]' in page.inner_text('#sheetPreview')
    finish()
    assert 'B2' in page.inner_text('#problem')
    load('device.xlsx', xlsx)
    page.wait_for_selector('#useTable:enabled')
    page.select_option('#sheetName', '1')
    page.wait_for_selector('#useTable:enabled')
    assert '0 formula cells' in page.inner_text('#sheetPreview')
    finish()
    assert 'Raw & test' in page.inner_text('#fileInfo')
    assert '4.472' in page.inner_text('.metrics')
    assert not page.input_value('#i_area') and not page.input_value('#i_claimCol')
    restored = json.loads(save('json'))
    assert restored['origin'] == 'local' and restored['meta']['sheet'] == 'Raw & test'
    assert restored['output']['count'] == 2
    load('example.csv', b'v\n.1\n.4\n.5')
    page.wait_for_selector('#useTable:enabled')
    page.select_option('#target', 'histogram')
    finish()
    page.fill('#i_binLow', '0')
    page.fill('#i_binHigh', '1')
    page.fill('#i_bins', '2')
    page.fill('#i_binCounts', '2,1')
    assert 'Counts agree' in page.inner_text('#out')
    load('columns.tsv', b'a\tb\n1\t4\n2\t6\n3\t8')
    page.wait_for_selector('#useTable:enabled')
    page.select_option('#target', 'transform')
    finish()
    page.fill('#i_gain', '2')
    page.fill('#i_offset', '2')
    assert '3' in page.inner_text('.metrics')
    assert '3' in page.inner_text('.facts')
    assert json.loads(save('json'))['output']['matches'] == 3
    load('unsupported.xlsx', b'Not an XLSX')
    page.wait_for_selector('dialog[open]')
    assert 'Could not import' in page.inner_text('#dialog')
    click('close')
    assert '3' in page.inner_text('.facts')
    load('wrong.json', b'{"schema":"wrong"}')
    page.wait_for_selector('dialog[open]')
    assert 'Could not import' in page.inner_text('#dialog')
    click('close')


def check(path, executable):
    html = path.read_text(encoding='utf-8')
    with sync_playwright() as pw, tempfile.TemporaryDirectory() as work:
        browser = pw.chromium.launch(executable_path=executable, headless=True)
        for width in [1360, 960, 768, 390, 320]:
            ctx = browser.new_context(viewport={'width': width, 'height': 850}, offline=True,
                                      accept_downloads=True)
            page = ctx.new_page()
            page.set_default_timeout(4500)
            errors, requests = [], []
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.on('console', lambda e: errors.append(e.text) if e.type == 'error' else None)
            page.on('request', lambda r: requests.append(r.url))
            page.set_content(html)
            if width == 1360:
                test_desktop(page, Path(work))
            for mode in ['performance', 'spectrum', 'statistics', 'acquisition', 'traces']:
                page.locator(f'[data-mode="{mode}"]').click()
                for _ in range(2):
                    assert page.evaluate('document.body.scrollWidth<=innerWidth'), (width, mode)
                    assert page.evaluate("""Array.from(document.querySelectorAll('.tool,.metrics>div,.inputWrap,.plotCanvas'))
                                      .every(el=>el.scrollWidth<=el.clientWidth+2)"""), (width, mode)
                    page.locator('[data-action=lang]').click()
            if width < 500:
                page.locator('#jump').click()
                page.wait_for_selector('#jump.up')
                page.locator('#jump').click()
                page.wait_for_selector('#jump:not(.up)')
            assert not errors and not requests, (errors, requests)
            ctx.close()
            print('Offline display and controls verified at', width)
        browser.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--browser', help='Path to a local Chromium executable')
    parser.add_argument('--file', type=Path, default=ROOT / 'dist/DetectorCheck.html')
    args = parser.parse_args()
    check(args.file, args.browser)
