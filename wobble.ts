// wobble: fit any Gaia DR4 star from its epoch astrometry and compare with ESA.
//   node wobble.ts <source_id> [--file epoch.csv[.gz]]
// Downloads the epoch astrometry from the Gaia Archive (no account needed) unless the file is
// already in data/raw/ or examples/; ESA's solutions come from the committed tables in data/.
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { parseEpochCsv } from "./src/epoch.ts";
import { analyseStar, trendOf, type EsaOrbit } from "./src/star.ts";
import { a0Significance } from "./src/fit.ts";
import { RULES } from "./src/classify.ts";
import { adql, epochAstrometry, parseCsv } from "./scripts/archive.ts";
import { loadEsaOrbits } from "./scripts/refit.ts";

const args = process.argv.slice(2);
const id = args.find((a) => /^\d+$/.test(a));
if (!id) {
  console.error("usage: node wobble.ts <gaia_dr4_source_id> [--file epoch.csv[.gz]]");
  process.exit(2);
}
// Local copies first: data/raw/ (after a catalogue fetch) or examples/ (three stars shipped with the repo).
const fileArg = args.includes("--file")
  ? args[args.indexOf("--file") + 1]
  : [`data/raw/${id}.csv.gz`, `examples/${id}.csv.gz`].find((p) => existsSync(p)) ?? "";
const readMaybeGz = (p: string) => (p.endsWith(".gz") ? gunzipSync(readFileSync(p)).toString() : readFileSync(p, "utf8"));
let csv: string;
try {
  csv = fileArg ? readMaybeGz(fileArg) : await epochAstrometry(id, 60_000, 2);
} catch (err) {
  console.error(`could not download ${id} from the Gaia Archive (${(err as Error).message.slice(0, 120)}).`);
  console.error("Try one of the stars shipped in examples/: " + readdirSync("examples").map((f) => f.replace(".csv.gz", "")).join(", "));
  process.exit(1);
}

// ESA's solutions: from the local tables for catalogue stars, otherwise straight from the archive.
const num = (v: string) => (v === "" || v === undefined ? NaN : +v);
let esa: EsaOrbit[] = existsSync("data/esa_orbits.csv") ? (loadEsaOrbits().get(id) ?? []) : [];
if (!esa.length) {
  const rows = parseCsv(await adql(`SELECT solution_type, period, period_error, eccentricity, semi_major_axis, significance FROM gaiadr4.nss_two_body_orbit WHERE source_id = ${id}`));
  esa = rows.map((r) => ({ solutionType: r.solution_type, period: num(r.period), periodError: num(r.period_error), ecc: num(r.eccentricity), a0: num(r.semi_major_axis), significance: num(r.significance) }));
}

const ccd = parseEpochCsv(csv);
const r = analyseStar(ccd, esa);
const s = r.search.single, b = r.search.best;
const f = (v: number, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : "-");

console.log(`Gaia DR4 ${id}: ${r.nCcd} along-scan CCD measurements in ${r.nTransits} transits over ${f(r.baseline, 0)} days`);
console.log(`single star  parallax ${f(s.x[2], 4)} mas  pm (${f(s.x[3], 3)}, ${f(s.x[4], 3)}) mas/yr  excess noise ${f(s.jitter, 3)} mas`);
console.log(`peaks        ${r.search.candidates.map((c) => `${f(c.period, 1)} d`).join(", ")}`);
console.log(`best orbit   P = ${f(b.period, 2)} ± ${f(b.periodError, 2)} d  e = ${f(b.ecc)}  a0 = ${f(b.a0, 4)} mas (${f(a0Significance(b), 1)}σ)  i = ${f((b.inc * 180) / Math.PI, 1)}°  ΔBIC = ${f(r.search.dBIC, 1)}`);
if (!esa.length) console.log("ESA          no orbit solution with a period for this source");
esa.forEach((o, i) => {
  const fo = r.forced[i];
  console.log(`ESA #${i + 1}       ${o.solutionType}: P = ${f(o.period, 2)} ± ${f(o.periodError, 2)} d  e = ${f(o.ecc ?? NaN)}  a0 = ${f(o.a0 ?? NaN, 4)} mas` +
    (fo ? `  | our fit at that period: ΔBIC ${f(r.forcedDBIC[i], 1)}` + (trendOf(o.solutionType) ? " (with ESA's trend terms)" : `, -2lnL ${fo.m2logl - b.m2logl >= 0 ? "+" : ""}${f(fo.m2logl - b.m2logl, 1)} vs our best`) : ""));
});
const open = esa.length && !r.closed ? ` [open orbit: an ESA period is >= ${RULES.closedFraction} x baseline]` : "";
const verdict = r.klass.klass === "trend" ? "nothing to compare (ESA gives no period)" : r.klass.klass + (r.klass.alias ? ` (${r.klass.alias})` : "");
console.log(`verdict      ${verdict}${open}  (${f(r.ms, 0)} ms)`);
