// README figures, drawn as plain SVG from the committed results:
//   assets/classes.svg    observed vs expected class fractions (closed orbits)
//   assets/alias-map.svg  wobble's period against ESA's, with the alias families marked
//   node bench/charts.ts
import { readFileSync, writeFileSync } from "node:fs";
import { parseCsv } from "../scripts/archive.ts";

const INK = "#1f2328", MUTED = "#59636e", GRID = "#d1d9e0", BG = "#ffffff";
const ORDER = ["agree", "alias", "ambiguous", "different", "search-miss", "no-orbit"] as const;
const LABEL: Record<string, string> = {
  agree: "same period as ESA", alias: "alias of ESA's period", ambiguous: "data can't decide", different: "different period",
  "search-miss": "our search missed", "no-orbit": "no significant orbit",
};
// Validated categorical order (dataviz validator, light mode); the neutral gray is the residual class.
const COLOR: Record<string, string> = { agree: "#2a78d6", alias: "#1baf7a", ambiguous: "#eda100", different: "#6250d6", "search-miss": "#eb6834", "no-orbit": "#8b949e" };
const FONT = `font-family="ui-sans-serif,-apple-system,Segoe UI,Helvetica,Arial,sans-serif"`;

const fits = parseCsv(readFileSync("results/fits.csv", "utf8"));
const cal = JSON.parse(readFileSync("results/calibration.json", "utf8"));
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

// ---------- classes.svg ----------
{
  // Verdict colours: validated categorical hues with a lighter tint of the same hue for the weaker half
  // of each split, and neutral gray for "no significant orbit".
  const VC: Record<string, string> = {
    same5: "#2a78d6", sameErr: "#9cc1ec", unconstrained: "#d3e3f6", alias: "#1baf7a", ambiguous: "#eda100",
    differentGood: "#6250d6", unsupported: "#bdb4ee", miss: "#eb6834", none: "#8b949e",
  };
  const verdicts: [string, string][] = cal.verdicts;
  const c = cal.closed;
  const rows: [string, string, Record<string, number>][] = [
    ["Gaia DR4 candidates, refit", `n = ${c.n.toLocaleString("en-US")} stars`, c.observed],
    ["ESA's orbits injected into matched stars", `all, n = ${c.nAll.toLocaleString("en-US")}`, c.expectedAll],
    ["…only those wobble sees at a0/σ > 5", `n = ${c.nSelected.toLocaleString("en-US")}`, c.expectedSelected],
  ];
  const W = 900, H = 290, x0 = 300, bw = W - x0 - 24;
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" ${FONT}>`;
  svg += `<rect width="${W}" height="${H}" fill="${BG}"/>`;
  svg += `<text x="20" y="28" font-size="15" font-weight="600" fill="${INK}">Closed orbits: wobble's verdict on ESA's period, observed vs expected for correct orbits</text>`;
  rows.forEach(([a, b, fr], i) => {
    const y = 50 + i * 50;
    svg += `<text x="20" y="${y + 13}" font-size="13" fill="${INK}">${esc(a)}</text><text x="20" y="${y + 30}" font-size="12" fill="${MUTED}">${esc(b)}</text>`;
    let x = x0;
    for (const [k, label] of verdicts) {
      const w = (fr[k] ?? 0) * bw;
      if (w <= 0) continue;
      svg += `<rect x="${x.toFixed(1)}" y="${y}" width="${Math.max(0.5, w - 2).toFixed(1)}" height="30" rx="3" fill="${VC[k]}"><title>${esc(label)}: ${(100 * fr[k]).toFixed(1)}%</title></rect>`;
      if (w > 46) svg += `<text x="${(x + 6).toFixed(1)}" y="${y + 20}" font-size="12" fill="${k === "sameErr" || k === "unsupported" ? INK : "#ffffff"}" font-weight="600">${(100 * fr[k]).toFixed(1)}%</text>`;
      x += w;
    }
  });
  let lx = 20, ly = 214;
  for (const [k, label] of verdicts) {
    if (lx + label.length * 6.3 + 30 > W - 10) { lx = 20; ly += 20; }
    svg += `<rect x="${lx}" y="${ly - 10}" width="10" height="10" rx="2" fill="${VC[k]}"/><text x="${lx + 15}" y="${ly}" font-size="12" fill="${MUTED}">${esc(label)}</text>`;
    lx += 30 + label.length * 6.3;
  }
  svg += `</svg>\n`;
  writeFileSync("assets/classes.svg", svg);
}

// ---------- alias-map.svg ----------
{
  const pts = fits
    .filter((r) => r.klass !== "trend" && r.klass !== "no-orbit" && Number.isFinite(+r.matchedP || NaN))
    .map((r) => ({ esa: +(r.matchedP || r.esaPeriods.split(";")[0]), ours: +r.P, k: r.klass }))
    .filter((p) => p.esa > 0 && p.ours > 0);
  // stars whose class did not pick a matching solution: plot against ESA's first period
  for (const r of fits) {
    if (r.klass === "trend" || r.klass === "no-orbit" || Number.isFinite(+r.matchedP || NaN)) continue;
    const e = +r.esaPeriods.split(";").filter(Boolean)[0];
    if (e > 0) pts.push({ esa: e, ours: +r.P, k: r.klass });
  }
  const W = 640, H = 600, m = { l: 62, r: 20, t: 46, b: 92 };
  const lo = 5, hi = 7000;
  const X = (p: number) => m.l + ((Math.log10(p) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo))) * (W - m.l - m.r);
  const Y = (p: number) => H - m.b - ((Math.log10(p) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo))) * (H - m.t - m.b);
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" ${FONT}>`;
  svg += `<rect width="${W}" height="${H}" fill="${BG}"/>`;
  svg += `<text x="20" y="26" font-size="15" font-weight="600" fill="${INK}">wobble's blind period vs ESA's (every star with a detected orbit)</text>`;
  for (const t of [10, 30, 100, 300, 1000, 3000]) {
    svg += `<line x1="${X(t)}" y1="${m.t}" x2="${X(t)}" y2="${H - m.b}" stroke="${GRID}" stroke-width="1"/>`;
    svg += `<line x1="${m.l}" y1="${Y(t)}" x2="${W - m.r}" y2="${Y(t)}" stroke="${GRID}" stroke-width="1"/>`;
    svg += `<text x="${X(t)}" y="${H - m.b + 16}" font-size="11" text-anchor="middle" fill="${MUTED}">${t}</text>`;
    svg += `<text x="${m.l - 6}" y="${Y(t) + 4}" font-size="11" text-anchor="end" fill="${MUTED}">${t}</text>`;
  }
  svg += `<text x="${(m.l + W - m.r) / 2}" y="${H - m.b + 36}" font-size="12" text-anchor="middle" fill="${INK}">ESA period (days)</text>`;
  svg += `<text transform="translate(16 ${(m.t + H - m.b) / 2}) rotate(-90)" font-size="12" text-anchor="middle" fill="${INK}">wobble period (days)</text>`;
  // alias curves: y = x, 2x, x/2, and 1/(1/x +- 1/365.25)
  const curve = (f: (p: number) => number, label: string, dash: string) => {
    let d = "";
    let started = false;
    let lx = 0, ly = 0;
    for (let k = 0; k <= 400; k++) {
      const p = 10 ** (Math.log10(lo) + (k / 400) * (Math.log10(hi) - Math.log10(lo)));
      const q = f(p);
      if (!(q > lo && q < hi)) { started = false; continue; }
      d += `${started ? "L" : "M"}${X(p).toFixed(1)},${Y(q).toFixed(1)}`;
      started = true;
      lx = X(p); ly = Y(q);
    }
    return `<path d="${d}" fill="none" stroke="${MUTED}" stroke-width="1" stroke-dasharray="${dash}"/><text x="${lx - 4}" y="${ly - 4}" font-size="10" text-anchor="end" fill="${MUTED}">${label}</text>`;
  };
  svg += curve((p) => p, "same", "");
  svg += curve((p) => 2 * p, "2P", "4 3");
  svg += curve((p) => p / 2, "P/2", "4 3");
  svg += curve((p) => 1 / (1 / p + 1 / 365.25), "+1/yr", "1 3");
  svg += curve((p) => 1 / (1 / p - 1 / 365.25), "−1/yr", "1 3");
  const drawOrder = [...ORDER].reverse();
  for (const k of drawOrder) {
    for (const p of pts.filter((q) => q.k === k)) {
      if (p.esa < lo || p.esa > hi) continue;
      const y = Y(Math.min(hi, Math.max(lo, p.ours)));
      svg += `<circle cx="${X(p.esa).toFixed(1)}" cy="${y.toFixed(1)}" r="${k === "agree" ? 2 : 3.2}" fill="${COLOR[k]}" fill-opacity="${k === "agree" ? 0.35 : 0.9}" stroke="${BG}" stroke-width="0.6"/>`;
    }
  }
  let lx = 20, ly = H - 34;
  ORDER.filter((k) => k !== "no-orbit").forEach((k) => {
    const n = pts.filter((p) => p.k === k).length;
    const text = `${LABEL[k]} (${n.toLocaleString("en-US")})`;
    if (lx + text.length * 6.4 > W - 20) { lx = 20; ly += 18; }
    svg += `<circle cx="${lx + 5}" cy="${ly - 4}" r="4" fill="${COLOR[k]}"/><text x="${lx + 14}" y="${ly}" font-size="12" fill="${MUTED}">${text}</text>`;
    lx += 30 + text.length * 6.4;
  });
  svg += `</svg>\n`;
  writeFileSync("assets/alias-map.svg", svg);
}
console.log("wrote assets/classes.svg and assets/alias-map.svg");
