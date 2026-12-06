// Tiny SVG charts: no library needed.

/** series: [{ color, points: [{ t, v }] }], bands: [{ from, to, color }] */
export function lineChart({ series, bands = [], height = 260, yMin, yMax, unit = "" }) {
  const W = 720, H = height, L = 40, R = 14, T = 14, B = 26;
  const all = series.flatMap((s) => s.points);
  if (!all.length) return `<div class="empty-state">No readings yet.</div>`;
  const t0 = Math.min(...all.map((p) => p.t)), t1 = Math.max(...all.map((p) => p.t));
  const lo = yMin ?? Math.min(...all.map((p) => p.v)) - 10, hi = yMax ?? Math.max(...all.map((p) => p.v)) + 10;
  const x = (t) => L + (t1 === t0 ? (W - L - R) / 2 : ((t - t0) / (t1 - t0)) * (W - L - R));
  const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const ticks = 4, step = (hi - lo) / ticks;
  let g = "";
  for (const b of bands) g += `<rect x="${L}" y="${y(Math.min(b.to, hi))}" width="${W - L - R}" height="${Math.max(0, y(Math.max(b.from, lo)) - y(Math.min(b.to, hi)))}" fill="${b.color}"/>`;
  for (let i = 0; i <= ticks; i++) {
    const v = lo + i * step;
    g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)" stroke-dasharray="3 4"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${Math.round(v)}</text>`;
  }
  const days = new Set();
  for (const p of all) {
    const d = new Date(p.t).toLocaleDateString([], { day: "numeric", month: "short" });
    if (!days.has(d) && days.size < 7) { days.add(d); g += `<text x="${x(p.t)}" y="${H - 6}" text-anchor="middle">${d}</text>`; }
  }
  for (const s of series) {
    if (!s.points.length) continue;
    const pts = s.points.map((p) => `${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`);
    g += `<polyline points="${pts.join(" ")}" fill="none" stroke="${s.color}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>`;
    g += s.points.map((p) => `<circle cx="${x(p.t)}" cy="${y(p.v)}" r="4" fill="var(--surface)" stroke="${s.color}" stroke-width="2.4"><title>${p.v}${unit} · ${new Date(p.t).toLocaleString()}</title></circle>`).join("");
  }
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Chart">${g}</svg>`;
}

export function sparkline(values, color = "var(--brand)") {
  if (values.length < 2) return "";
  const W = 200, H = 46, lo = Math.min(...values), hi = Math.max(...values), span = hi - lo || 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * W},${H - 4 - ((v - lo) / span) * (H - 8)}`);
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts.join(" ")}" fill="none" stroke="${color}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

export function ring(frac) {
  const c = 226.2;
  return `<svg class="ring" viewBox="0 0 84 84"><circle class="bg" cx="42" cy="42" r="36"/><circle class="fg" cx="42" cy="42" r="36" style="stroke-dashoffset:${c * (1 - Math.max(0, Math.min(1, frac)))}"/></svg>`;
}
