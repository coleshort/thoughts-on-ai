// charts.js — plain SVG charts in the app's muted palette. Every mark answers the pointer: it darkens, its row lights up,
// and a note beside the pointer gives its numbers (ui.js: chartTips).
import { esc } from './ui.js';

export const PALETTE = ['#7f9cbf', '#d1927a', '#9db59b', '#b3a0c4', '#d6bf8c', '#86b0ae', '#d6a3ab', '#a9acb0', '#6f8db0', '#b8b78f'];
export const FOCAL = '#e0a083', OTHER = '#6c747e', INK = '#e7e5e0', MUTE = '#9aa0a7', GRID = '#2a2e34';
const SANS = "-apple-system,'Helvetica Neue',Helvetica,Arial,sans-serif";

const svg = (w, hgt, body, title) => `<div class="chart">${title ? `<div class="chart-title">${esc(title)}</div>` : ''}<svg viewBox="0 0 ${w} ${hgt}" width="100%" style="max-width:${w}px;font-family:${SANS}" role="img">${body}</svg></div>`;
const nice = (lo, hi, n = 5) => {
  const span = hi - lo || 1, step0 = span / n, mag = Math.pow(10, Math.floor(Math.log10(step0))), f = step0 / mag;
  const step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * mag, out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-6; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  return out;
};
const short = v => (Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(Math.abs(v % 1) > 0.05 ? 1 : 0) : v.toFixed(Math.abs(v * 10 % 1) > 0.05 ? 2 : Math.abs(v % 1) > 0.05 ? 1 : 0));

// Horizontal bars. rows: [{label, value, color, tip, text}]. Negative values run left of a zero line.
// valFmt (optional) writes the value at the end of the bar while the pointer is on its row.
export function hbar(rows, { title = '', xlabel = '', width = 560, labelW = 150, barH = 18, gap = 7, color = PALETTE[0], suffix = '', valFmt = null } = {}) {
  if (!rows.length) return '';
  const lo = Math.min(0, ...rows.map(r => r.value)), hi = Math.max(0, ...rows.map(r => r.value)) || 1;
  const x0 = labelW + 8, x1 = width - 46, top = 6, hgt = top + rows.length * (barH + gap) + 34;
  const X = v => x0 + (v - lo) / (hi - lo || 1) * (x1 - x0);
  let b = '';
  for (const t of nice(lo, hi, 5)) b += `<line x1="${X(t)}" x2="${X(t)}" y1="${top}" y2="${hgt - 30}" stroke="${GRID}" stroke-width="1"/><text x="${X(t)}" y="${hgt - 16}" fill="${MUTE}" font-size="11" text-anchor="middle">${short(t)}${suffix}</text>`;
  rows.forEach((r, i) => {
    const y = top + i * (barH + gap), a = X(Math.min(0, r.value)), w = Math.max(1, Math.abs(X(r.value) - X(0)));
    b += `<g class="mk" data-tip="${esc(r.tip || `${r.label}: ${short(r.value)}${suffix}`)}"><rect class="hit" x="0" y="${y - gap / 2}" width="${width}" height="${barH + gap}" rx="4"/>`;
    b += `<text class="lab" x="${labelW}" y="${y + barH * 0.72}" fill="${INK}" font-size="12.5" text-anchor="end">${esc(r.label.length > 24 ? r.label.slice(0, 23) + '…' : r.label)}</text>`;
    b += `<rect class="m" x="${a}" y="${y}" width="${w}" height="${barH}" rx="2" fill="${r.color || color}"/>`;
    if (r.text) b += `<text x="${r.value >= 0 ? a + w + 5 : a - 5}" y="${y + barH * 0.72}" fill="${MUTE}" font-size="11" text-anchor="${r.value >= 0 ? 'start' : 'end'}">${esc(r.text)}</text>`;
    else if (valFmt && lo >= 0) b += `<text class="val" x="${a + w + 5}" y="${y + barH * 0.72}" fill="${INK}" font-size="11.5">${esc(valFmt(r.value))}</text>`;
    b += '</g>';
  });
  if (lo < 0) b += `<line x1="${X(0)}" x2="${X(0)}" y1="${top}" y2="${hgt - 30}" stroke="${MUTE}" stroke-width="1" pointer-events="none"/>`;
  if (xlabel) b += `<text x="${(x0 + x1) / 2}" y="${hgt - 2}" fill="${MUTE}" font-size="11" text-anchor="middle">${esc(xlabel)}</text>`;
  return svg(width, hgt, b, title);
}

// 100% stacked bars. rows: [{label, parts: [{v, color, name}]}]
export function stacked(rows, { title = '', width = 900, labelW = 200, barH = 30, gap = 18 } = {}) {
  const x0 = labelW + 10, x1 = width - 16, legendH = 26, hgt = legendH + rows.length * (barH + gap) + 26;
  let b = '', lx = x0;
  for (const p of rows[0].parts) { b += `<rect x="${lx}" y="6" width="11" height="11" fill="${p.color}"/><text x="${lx + 17}" y="16" fill="${MUTE}" font-size="12">${esc(p.name)}</text>`; lx += 34 + p.name.length * 7; }
  rows.forEach((r, i) => {
    const y = legendH + i * (barH + gap); let x = x0;
    b += `<text x="${labelW}" y="${y + barH * 0.64}" fill="${INK}" font-size="13" text-anchor="end">${esc(r.label)}</text>`;
    for (const p of r.parts) {
      const w = (x1 - x0) * p.v / 100;
      b += `<rect class="m mk" data-tip="${esc(`${r.label}: ${p.v.toFixed(1)}% ${p.name}`)}" x="${x}" y="${y}" width="${Math.max(0, w)}" height="${barH}" fill="${p.color}"/>`;
      if (w > 34) b += `<text x="${x + w / 2}" y="${y + barH * 0.64}" fill="${p.dark ? INK : '#141619'}" font-size="12" text-anchor="middle" pointer-events="none">${p.v.toFixed(0)}%</text>`;
      x += w;
    }
  });
  for (const t of [0, 20, 40, 60, 80, 100]) b += `<text x="${x0 + (x1 - x0) * t / 100}" y="${hgt - 6}" fill="${MUTE}" font-size="11" text-anchor="middle">${t}%</text>`;
  return svg(width, hgt, b, title);
}

// Dots with intervals. rows: [{label, v, lo, hi, color, tip}]; ref draws a vertical reference line.
export function dotCI(rows, { title = '', xlabel = '', width = 560, labelW = 190, rowH = 24, ref = null, color = FOCAL } = {}) {
  if (!rows.length) return '';
  let lo = Math.min(...rows.map(r => r.lo ?? r.v), ref ?? Infinity), hi = Math.max(...rows.map(r => r.hi ?? r.v), ref ?? -Infinity);
  const pad = (hi - lo || 1) * 0.08; lo -= pad; hi += pad;
  const x0 = labelW + 10, x1 = width - 20, top = 6, hgt = top + rows.length * rowH + 36, X = v => x0 + (v - lo) / (hi - lo) * (x1 - x0);
  let b = '';
  for (const t of nice(lo, hi, 5)) b += `<line x1="${X(t)}" x2="${X(t)}" y1="${top}" y2="${hgt - 32}" stroke="${GRID}"/><text x="${X(t)}" y="${hgt - 18}" fill="${MUTE}" font-size="11" text-anchor="middle">${short(t)}</text>`;
  if (ref !== null) b += `<line x1="${X(ref)}" x2="${X(ref)}" y1="${top}" y2="${hgt - 32}" stroke="${MUTE}" stroke-dasharray="3 3"/>`;
  rows.forEach((r, i) => {
    const y = top + i * rowH + rowH / 2;
    b += `<g class="mk" data-tip="${esc(r.tip || `${r.label}: ${short(r.v)}`)}"><rect class="hit" x="0" y="${y - rowH / 2}" width="${width}" height="${rowH}" rx="4"/>`;
    b += `<text class="lab" x="${labelW}" y="${y + 4}" fill="${INK}" font-size="12.5" text-anchor="end">${esc(r.label.length > 30 ? r.label.slice(0, 29) + '…' : r.label)}</text>`;
    if (r.lo !== undefined && r.lo === r.lo) b += `<line class="m" x1="${X(r.lo)}" x2="${X(r.hi)}" y1="${y}" y2="${y}" stroke="${r.color || color}" stroke-width="2" opacity=".55"/>`;
    b += `<circle class="m" cx="${X(r.v)}" cy="${y}" r="5" fill="${r.color || color}"/></g>`;
  });
  if (xlabel) b += `<text x="${(x0 + x1) / 2}" y="${hgt - 3}" fill="${MUTE}" font-size="11" text-anchor="middle">${esc(xlabel)}</text>`;
  return svg(width, hgt, b, title);
}

// Two shares per row joined by a line. rows: [{label, a, b, tip}]; names = [name of a, name of b]
export function dumbbell(rows, { title = '', names = ['others', 'with your terms'], width = 900, labelW = 300, rowH = 26 } = {}) {
  if (!rows.length) return '';
  const hi = Math.max(...rows.map(r => Math.max(r.a, r.b))) * 1.08 || 1, x0 = labelW + 10, x1 = width - 20, top = 30, hgt = top + rows.length * rowH + 26, X = v => x0 + v / hi * (x1 - x0);
  let b = `<circle cx="${x0 + 6}" cy="12" r="5" fill="${OTHER}"/><text x="${x0 + 16}" y="16" fill="${MUTE}" font-size="12">${esc(names[0])}</text><circle cx="${x0 + 40 + names[0].length * 7}" cy="12" r="5" fill="${FOCAL}"/><text x="${x0 + 50 + names[0].length * 7}" y="16" fill="${MUTE}" font-size="12">${esc(names[1])}</text>`;
  for (const t of nice(0, hi, 5)) b += `<line x1="${X(t)}" x2="${X(t)}" y1="${top}" y2="${hgt - 22}" stroke="${GRID}"/><text x="${X(t)}" y="${hgt - 7}" fill="${MUTE}" font-size="11" text-anchor="middle">${short(t)}%</text>`;
  rows.forEach((r, i) => {
    const y = top + i * rowH + rowH / 2;
    b += `<g class="mk" data-tip="${esc(r.tip || `${r.label}: ${r.b.toFixed(1)}% ${names[1]}, ${r.a.toFixed(1)}% of ${names[0]}`)}"><rect class="hit" x="0" y="${y - rowH / 2}" width="${width}" height="${rowH}" rx="4"/>`;
    b += `<text class="lab" x="${labelW}" y="${y + 4}" fill="${INK}" font-size="12.5" text-anchor="end">${esc(r.label.length > 46 ? r.label.slice(0, 45) + '…' : r.label)}</text>`;
    b += `<line x1="${X(r.a)}" x2="${X(r.b)}" y1="${y}" y2="${y}" stroke="${MUTE}" stroke-width="1.5" opacity=".6"/>`;
    b += `<circle class="m" cx="${X(r.a)}" cy="${y}" r="5" fill="${OTHER}"/><circle class="m" cx="${X(r.b)}" cy="${y}" r="5.5" fill="${FOCAL}"/></g>`;
  });
  return svg(width, hgt, b, title);
}

// How many values fall in each narrow band between 0 and hi, on a log scale of counts, so that the long thin tail
// shows next to the tall first bands. Bands at or above the threshold (vline) are drawn in the accent color.
// step is the band width; the threshold sits on a band edge. unit names what is counted.
export function distro(values, { title = '', xlabel = '', ylabel = '', step = 0.01, hi = 1, vline = null, width = 640, hgt = 270, unit = 'interviews', zeros = 0 } = {}) {
  const bins = Math.max(1, Math.round(hi / step)), c = new Array(bins).fill(0), dec = step < 0.01 ? 3 : 2;
  for (const v of values) c[Math.min(bins - 1, Math.max(0, Math.floor(v / step + 1e-9)))]++;
  const mx = Math.max(10, ...c), x0 = 52, x1 = width - 14, y0 = hgt - 44, y1 = 26, bw = (x1 - x0) / bins;
  const top = Math.log10(mx) + 0.35, Y = n => y0 - (Math.log10(n) + 0.35) / top * (y0 - y1), X = v => x0 + v / hi * (x1 - x0);
  let b = '';
  for (let t = 1; t <= mx; t *= 10) b += `<line x1="${x0}" x2="${x1}" y1="${Y(t)}" y2="${Y(t)}" stroke="${GRID}"/><text x="${x0 - 7}" y="${Y(t) + 4}" fill="${MUTE}" font-size="11" text-anchor="end">${t.toLocaleString('en-US')}</text>`;
  b += `<line x1="${x0}" x2="${x1}" y1="${y0}" y2="${y0}" stroke="${GRID}"/>`;
  if (ylabel) b += `<text x="${x0 - 40}" y="12" fill="${MUTE}" font-size="11">${esc(ylabel)}</text>`;
  let above = values.length;                                   // values at or above the band's lower edge
  c.forEach((n, i) => {
    const a = i * step, on = vline !== null && a >= vline - 1e-9;
    const tip = `${a.toFixed(dec)} to ${(a + step).toFixed(dec)}: ${n.toLocaleString('en-US')} ${unit}` + (i === 0 && zeros ? ` (${zeros.toLocaleString('en-US')} share no words with your text)` : '') + `. ${above.toLocaleString('en-US')} are at ${a.toFixed(dec)} or closer.`;
    b += `<g class="mk" data-tip="${esc(tip)}"><rect class="hit" x="${x0 + i * bw}" y="${y1}" width="${bw}" height="${y0 - y1}"/>`;
    if (n) b += `<rect class="m" x="${x0 + i * bw + (bw > 3 ? 0.5 : 0)}" y="${Y(n)}" width="${Math.max(1, bw - (bw > 3 ? 1 : 0))}" height="${y0 - Y(n)}" fill="${on ? FOCAL : PALETTE[0]}" opacity="${on || vline === null ? 1 : 0.75}"/>`;
    b += '</g>';
    above -= n;
  });
  const xt = nice(0, hi, 6);
  for (const t of xt) b += `<line x1="${X(t)}" x2="${X(t)}" y1="${y0}" y2="${y0 + 4}" stroke="${MUTE}"/><text x="${X(t)}" y="${y0 + 17}" fill="${MUTE}" font-size="11" text-anchor="middle">${+t.toFixed(3)}</text>`;
  if (vline !== null && vline <= hi) b += `<line x1="${X(vline)}" x2="${X(vline)}" y1="${y1 - 8}" y2="${y0}" stroke="${FOCAL}" stroke-dasharray="3 3" stroke-width="1.5" pointer-events="none"/><text x="${X(vline) + (X(vline) > x1 - 90 ? -6 : 6)}" y="${y1 - 2}" fill="${FOCAL}" font-size="11" text-anchor="${X(vline) > x1 - 90 ? 'end' : 'start'}" pointer-events="none">threshold ${vline.toFixed(dec)}</text>`;
  if (xlabel) b += `<text x="${(x0 + x1) / 2}" y="${hgt - 6}" fill="${MUTE}" font-size="11.5" text-anchor="middle">${esc(xlabel)}</text>`;
  return svg(width, hgt, b, title);
}
