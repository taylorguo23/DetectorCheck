'use strict';
const { esc, short, t, icon } = require('./view');
const { limits } = require('./base');
const colors = ['#087973', '#c75b21', '#4566aa', '#8452a5', '#607484'];
const ink = '#193240',
  muted = '#536977',
  grid = '#d9e4e8';
function niceTicks(low, high, max) {
  const step = (high - low) / max;
  const base = 10 ** Math.floor(Math.log10(step));
  const gap = [1, 2, 2.5, 5, 10].find((x) => x >= step / base) ?? 10;
  const h = gap * base;
  const start = Math.ceil(low / h - 1e-10);
  const ticks = [];
  for (let i = 0; i <= max + 2; i++) {
    const x = (start + i) * h;
    if (x > high + 1e-9 * h) break;
    if (x >= low - 1e-9 * h) ticks.push(Math.abs(x) < 1e-12 * h ? 0 : x);
  }
  return ticks;
}
function axis(vector, log, max, fromZero = false, pad = 0.045) {
  const [a, b] = limits(vector);
  const f = log ? Math.log10 : (x) => x;
  const inv = log ? (x) => 10 ** x : (x) => x;
  let low = f(fromZero ? Math.min(a, 0) : a),
    high = f(fromZero ? Math.max(0, b) : b);
  if (high - low <= Math.max(1e-300, Math.abs(high) * 1e-12, Math.abs(low) * 1e-12)) {
    const more = log ? 0.12 : Math.abs(high) * 0.05 || 1;
    low -= more;
    high += more;
  }
  const extra = (high - low) * pad;
  if (!fromZero || low < 0) low -= extra;
  high += extra;
  let ticks;
  if (log && high - low >= 1.85) {
    const step = Math.max(1, Math.ceil((Math.floor(high) - Math.ceil(low) + 1) / (max + 1)));
    ticks = [];
    for (let i = Math.ceil(low); i <= Math.floor(high); i += step) ticks.push(i);
  } else ticks = niceTicks(low, high, max);
  let numbers = ticks.map(inv);
  if (numbers.length < 2) numbers = [a, b].filter((x, i, v) => i === 0 || x !== v[0]);
  const digits =
    [3, 4, 5, 6].find((n) => new Set(numbers.map((x) => short(x, n))).size === numbers.length) || 6;
  return { pos: (x) => (f(x) - low) / (high - low), ticks: numbers.map((v) => [v, short(v, digits)]) };
}
const round = (v) => Number(v.toFixed(2));
const stroke = (x1, y1, x2, y2, c = grid, w = 1, more = '') =>
  `<line x1="${round(x1)}" y1="${round(y1)}" x2="${round(x2)}" y2="${round(y2)}" stroke="${c}" stroke-width="${w}" ${more}/>`;
const label = (x, y, value, align = 'middle', size = 12, color = muted) =>
  `<text x="${round(x)}" y="${round(y)}" fill="${color}" text-anchor="${align}" font-size="${size}">${esc(value)}</text>`;
function marker(x, y, i, r = 4) {
  const color = colors[i % colors.length];
  if (i === 1)
    return `<path d="M${x} ${y - r}l${r} ${r} -${r} ${r} -${r} -${r}Z" stroke="${color}" stroke-width="1.7" fill="white"/>`;
  if (i === 2)
    return `<rect x="${x - r}" y="${y - r}" width="${2 * r}" height="${2 * r}" stroke="${color}" stroke-width="1.7" fill="white"/>`;
  if (i === 3)
    return `<path d="M${x} ${y - r}l${r} ${r * 2} -${r * 2} 0Z" stroke="${color}" stroke-width="1.7" fill="white"/>`;
  return `<circle cx="${x}" cy="${y}" r="${r}" stroke="${color}" stroke-width="1.7" fill="white"/>`;
}
function draw(spec, compact = false, file = false) {
  const lines = spec.series;
  const W = file ? 820 : compact ? 352 : 710,
    H = file ? 352 : compact ? 236 : 264;
  const top = 32,
    bottom = H - 47,
    right = W - (compact ? 20 : 32);
  const isBar = spec.bars || false;
  const xList = lines.flatMap((s) => s.data.map((p) => p.x));
  const yList = lines.flatMap((s) => s.data.map((p) => p.y));
  if (
    !xList.length ||
    yList.some((y) => !Number.isFinite(y)) ||
    xList.some((x) => !Number.isFinite(x)) ||
    (spec.xlog && xList.some((x) => x <= 0)) ||
    (spec.ylog && yList.some((y) => y <= 0))
  )
    throw Error('Invalid plot data');
  const xaxis = axis(
    isBar ? [0.5, lines[0].data.length + 0.5] : xList,
    spec.xlog,
    compact ? 3 : 6,
    false,
    isBar ? 0 : 0.024
  );
  if (isBar) {
    const gap = Math.ceil(lines[0].data.length / (compact ? 6 : 12));
    xaxis.ticks = lines[0].data.filter((_, i) => i % gap === 0).map((p) => [p.x, String(p.x)]);
  }
  const yaxis = axis(yList, spec.ylog, compact ? 4 : 5, isBar, 0.085);
  const size = compact ? 10.5 : 12;
  const left = Math.max(
    40,
    Math.ceil(Math.max(...yaxis.ticks.map((p) => p[1].length)) * 0.62 * size) + 16
  );
  const px = (x) => round(left + (right - left) * xaxis.pos(x));
  const py = (y) => round(bottom - (bottom - top) * yaxis.pos(y));
  const legendHeight = file ? 52 + lines.length * 21 : 0;
  const header = file ? 42 : 0;
  const height = H + legendHeight + header;
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${height}" role="img" aria-label="${esc(spec.title)}" font-family="system-ui, sans-serif"${file ? ` width="${W}" height="${height}"` : ''}><title>${esc(spec.title)}</title><desc>${esc(spec.caption)}</desc><rect width="100%" height="100%" fill="#fff"/>`;
  if (file) svg += label(20, 26, spec.title, 'start', 18, ink);
  svg += `<g transform="translate(0,${header})">`;
  svg += label(5, 15, spec.yLabel + (spec.ylog ? ' · log₁₀' : ''), 'start', size + 0.5, ink);
  svg += label(
    (left + right) / 2,
    H - 5,
    spec.xLabel + (spec.xlog ? ' · log₁₀' : ''),
    'middle',
    size + 0.5,
    ink
  );
  for (const [v, text] of yaxis.ticks) {
    const y = py(v);
    svg +=
      stroke(left, y, right, y, v === 0 ? '#99adb8' : grid) + label(left - 8, y + 4, text, 'end', size);
  }
  for (const [v, text] of xaxis.ticks) {
    const x = px(v);
    if (!isBar) svg += stroke(x, top, x, bottom, grid, 0.9, 'stroke-dasharray="3 4"');
    svg +=
      stroke(x, bottom, x, bottom + 4, muted) +
      label(Math.min(W - size * text.length * 0.33 - 1, x), bottom + 19, text, 'middle', size);
  }
  svg += stroke(left, top, left, bottom, '#afc0c7') + stroke(left, bottom, right, bottom, '#afc0c7');
  for (const [i, line] of lines.entries()) {
    const color = colors[i % colors.length];
    const points = line.data.map((p) => [px(p.x), py(p.y)]);
    if (isBar) {
      const band = (right - left) / points.length;
      const bw = (0.82 * band) / lines.length,
        zero = py(0);
      for (const [x, y] of points)
        svg += `<rect x="${round(x - 0.41 * band + i * bw)}" y="${Math.min(y, zero)}" width="${round(bw)}" height="${round(Math.abs(zero - y))}" fill="${color}" rx="0.6"/>`;
    } else if (points.length === 1) {
      const [[x, y]] = points;
      svg += stroke(x, y, x, bottom, color, 1, 'stroke-dasharray="4 4"') + marker(x, y, i, 5);
    } else {
      const path = points.map(([x, y], j) => (j ? 'L' : 'M') + x + ' ' + y).join('');
      svg += `<path d="${path}" fill="none" stroke="${color}" stroke-width="${points.length > 600 ? 1.35 : 2.3}" stroke-linejoin="round" stroke-linecap="round"${i === 1 ? ' stroke-dasharray="5 5"' : ''}/>`;
      if (!line.noDots && (points.length <= 48 || line.showDots)) {
        for (const [x, y] of points) svg += marker(x, y, i, 2.5);
      }
    }
  }
  if (file) {
    lines.forEach((line, i) => {
      const y = H + 20 + i * 21;
      svg += marker(26, y - 4, i, 4) + label(42, y, line.name, 'start', 13, ink);
    });
    svg += label(20, H + legendHeight - 12, 'DetectorCheck   /   ' + spec.origin, 'start', 12);
  }
  return { svg: svg + '</g></svg>', W, left, right, top, bottom, px, py };
}
function legend(spec) {
  return (
    '<div class="legend">' +
    spec.series
      .map(
        (s, i) =>
          `<span><svg aria-hidden="true" width="17" height="14" viewBox="0 0 17 14">${spec.bars ? `<rect width="12" height="11" x="2" y="1" fill="${colors[i]}"/>` : marker(8, 7, i, 4)}</svg>${esc(s.name)}</span>`
      )
      .join('') +
    '</div>'
  );
}
function card(spec, id, compact) {
  const { svg } = draw(spec, compact);
  return `<section class="tile plot" data-plot="${id}">
    <div class="tileHead"><h2>${esc(spec.title)}</h2><button class="textBtn noPrint" data-action="svg" data-id="${id}" aria-label="${esc(t('Download SVG for ', '下载 SVG ') + spec.title)}">${icon('save', 16)}SVG</button></div>
    ${spec.control || ''}${legend(spec)}
    <div class="plotCanvas">${svg}</div>
    <div class="plotFocus noPrint">
      <input type="range" aria-label="${t('Inspect plotted points', '查看曲线数据点')}" min="0" max="${spec.series[0].data.length - 1}" value="0" step="1">
      <output></output>
    </div>
    <p class="hint">${esc(spec.caption)}</p></section>`;
}
function bindPlots(parent, specs, compact) {
  for (const box of parent.querySelectorAll('[data-plot]')) {
    const spec = specs[Number(box.dataset.plot)];
    const { W, top, bottom, px, py } = draw(spec, compact);
    const canvas = box.querySelector('.plotCanvas');
    const svg = canvas.querySelector('svg');
    const guide = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    guide.setAttribute('class', 'noPrint');
    svg.append(guide);
    const range = box.querySelector('input[type=range]'),
      out = box.querySelector('output');
    const base = spec.series[0].data;
    const X = base.map((p) => px(p.x));
    function show(k) {
      const first = base[k],
        x = X[k];
      const parts = [spec.read ? spec.read(first, k) : short(first.x, 5) + ' ' + spec.xUnit];
      let g = stroke(x, top, x, bottom, '#728897', 0.9);
      for (const [i, s] of spec.series.entries()) {
        if (s.data.length !== base.length) continue;
        const p = s.data[k];
        if (!spec.bars) g += marker(x, py(p.y), i, 3.5);
        parts.push(s.name + ' ' + short(p.y, 5));
      }
      range.value = k;
      range.setAttribute('aria-valuetext', parts.join(' · '));
      guide.innerHTML = g;
      out.textContent = parts.join('   ·   ');
    }
    range.oninput = () => show(+range.value);
    function locate(e) {
      const rect = svg.getBoundingClientRect();
      const actual = ((e.clientX - rect.left) / rect.width) * W;
      let a = 0,
        b = base.length - 1;
      while (a < b) {
        const middle = (a + b) >> 1;
        if (X[middle] < actual) a = middle + 1;
        else b = middle;
      }
      if (a > 0 && actual - X[a - 1] < X[a] - actual) a--;
      show(a);
    }
    canvas.onpointermove = (e) => {
      if (e.pointerType !== 'touch') locate(e);
    };
    canvas.onpointerdown = locate;
    show(spec.focus ?? Math.floor((base.length - 1) / 2));
  }
}
module.exports = { draw, card, bindPlots, colors };
