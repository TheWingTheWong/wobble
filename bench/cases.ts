// List the disagreements worth reading by hand, strongest first.
//   node bench/cases.ts [class] [count]
// For each: ESA's solution(s) and significance, wobble's blind orbit, the forced
// fit at ESA's period, and two diagnostics that explain most disagreements:
// whether wobble's eccentricity sits at the 0.97 search bound (usually a fit to
// a few outlying transits or to a big unclosed orbit), and the excess noise.
import { readFileSync } from "node:fs";
import { parseCsv } from "../scripts/archive.ts";

const [klass = "different", countArg = "15"] = process.argv.slice(2);
const fits = parseCsv(readFileSync("results/fits.csv", "utf8")).filter((r) => r.klass === klass);
const rows = fits.map((r) => {
  const s = JSON.parse(readFileSync(`data/cache/${r.source_id}.json`, "utf8"));
  const esaSig = Math.max(...s.esa.map((e: { sig: number }) => e.sig ?? 0));
  return { r, s, esaSig };
});
rows.sort((a, b) => b.esaSig - a.esaSig);
const n = rows.length;
const atBound = rows.filter((x) => x.s.best.e >= 0.96).length;
console.log(`${klass}: ${n} stars, ${atBound} (${((100 * atBound) / Math.max(1, n)).toFixed(0)}%) with wobble's e at the 0.97 bound`);
for (const { r, s, esaSig } of rows.slice(0, Number(countArg))) {
  const esa = s.esa.map((e: { type: string; P: number; Perr: number; e: number; sig: number; forced: { dBIC: number; m2logl: number } | null }) =>
    `${e.type} P=${e.P?.toFixed(1)}±${e.Perr?.toFixed(1)} e=${e.e?.toFixed(2)} sig=${e.sig?.toFixed(1)} forcedΔBIC=${e.forced?.dBIC} Δ(-2lnL)=${e.forced ? (e.forced.m2logl - s.best.m2logl).toFixed(1) : "-"}`).join(" | ");
  console.log(`${r.source_id} ${r.closed === "true" ? "closed" : "open"} n=${s.nTransits} G=${r.origin}  wobble P=${s.best.P}±${s.best.Perr} e=${s.best.e} a0=${s.best.a0} ΔBIC=${s.dBIC} jit=${s.best.jitter}  ESA: ${esa}  (max sig ${esaSig.toFixed(1)})`);
}
