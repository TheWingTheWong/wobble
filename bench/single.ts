// Data-model validation: refit ordinary single stars (the matched controls) with
// the 6-parameter model and compare to the DR4 gaia_source solution.
//   node bench/single.ts            -> table on stdout, results/single.csv
import { readFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { parseEpochCsv } from "../src/epoch.ts";
import { fitSingle } from "../src/fit.ts";
import { parseCsv } from "../scripts/archive.ts";

const astro = parseCsv(readFileSync("data/control_astrometry.csv", "utf8"));
if (!astro.some((s) => existsSync(`data/raw/${s.source_id}.csv.gz`))) {
  console.error("no control-star epoch files in data/raw/: run `node scripts/fetch-epochs.ts data/control_ids.txt` first.");
  console.error("The committed results/single.csv is left untouched.");
  process.exit(1);
}
const rows: string[] = ["source_id,g,n_obs,d_plx_sigma,d_pmra_sigma,d_pmdec_sigma,d_plx_mas,jitter,plx,pmra,pmdec"];
const stats: { g: number; d: number[] }[] = [];
for (const s of astro) {
  const path = `data/raw/${s.source_id}.csv.gz`;
  if (!existsSync(path)) continue;
  const e = parseEpochCsv(gunzipSync(readFileSync(path)).toString());
  if (e.t.length < 50) continue;
  const f = fitSingle(e);
  const d = [
    (f.x[2] - +s.parallax) / +s.parallax_error,
    (f.x[3] - +s.pmra) / +s.pmra_error,
    (f.x[4] - +s.pmdec) / +s.pmdec_error,
  ];
  stats.push({ g: +s.phot_g_mean_mag, d });
  rows.push([s.source_id, (+s.phot_g_mean_mag).toFixed(2), e.t.length, ...d.map((x) => x.toFixed(4)), (f.x[2] - +s.parallax).toFixed(5), f.jitter.toFixed(4), f.x[2].toFixed(6), f.x[3].toFixed(6), f.x[4].toFixed(6)].join(","));
}
mkdirSync("results", { recursive: true });
writeFileSync("results/single.csv", rows.join("\n") + "\n");

const q = (xs: number[], p: number) => {
  const a = [...xs].sort((x, y) => x - y);
  return a[Math.min(a.length - 1, Math.floor(p * a.length))];
};
const bins: [string, number, number][] = [["all", -99, 99], ["G<10", -99, 10], ["10-13", 10, 13], ["13-16", 13, 16], ["G>16", 16, 99]];
console.log("bin      n     |Δplx|/σ med  p95    |Δpmra|/σ med  p95   |Δpmdec|/σ med  p95");
for (const [name, lo, hi] of bins) {
  const sel = stats.filter((s) => s.g >= lo && s.g < hi);
  if (!sel.length) continue;
  const cols = [0, 1, 2].map((k) => sel.map((s) => Math.abs(s.d[k])));
  console.log(name.padEnd(8), String(sel.length).padStart(4), ...cols.flatMap((c) => [q(c, 0.5).toFixed(3).padStart(10), q(c, 0.95).toFixed(3).padStart(6)]));
}
