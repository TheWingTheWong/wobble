// Headline table: how wobble's blind refit compares with ESA's published orbits.
//   node bench/audit.ts            (reads data/cache/*.json or results/fits.csv)
// Writes results/fits.csv when per-star cache files are present, so CI can
// re-run the audit from the committed table alone.
import { readFileSync, readdirSync, existsSync, writeFileSync, mkdirSync } from "node:fs";
import { parseCsv } from "../scripts/archive.ts";
import { CLASS_ORDER, RULES } from "../src/classify.ts";

interface Row {
  source_id: string; klass: string; alias: string; closed: boolean; dBIC: number; P: number; Perr: number;
  e: number; a0: number; esaTypes: string; esaPeriods: string; matchedP: number; origin: string; nTransits: number; baseline: number;
  forcedDBICmax: number;
  /** wobble's -2 ln L at its blind best, and per ESA solution (';'-separated, same order as esaPeriods) */
  m2logl: number; esaForcedM2logL: string; esaForcedDBIC: string; esaSig: string;
  /** refined blind peaks as period:-2lnL */
  peaks: string;
}

const candidates = new Map(parseCsv(readFileSync("data/candidates.csv", "utf8")).map((r) => [r.source_id, r]));
const ids = readFileSync("data/astro_ids.txt", "utf8").split(/\s+/).filter(Boolean);

let rows: Row[] = [];
if (existsSync("data/cache")) {
  for (const f of readdirSync("data/cache")) {
    const s = JSON.parse(readFileSync(`data/cache/${f}`, "utf8"));
    if (s.error || !ids.includes(s.id)) continue;
    rows.push({
      source_id: s.id, klass: s.klass, alias: s.alias, closed: s.closed, dBIC: s.dBIC, P: s.best.P, Perr: s.best.Perr,
      e: s.best.e, a0: s.best.a0,
      esaTypes: s.esa.map((x: { type: string }) => x.type).join(";"),
      esaPeriods: s.esa.map((x: { P: number }) => (Number.isFinite(x.P) ? x.P.toFixed(2) : "")).join(";"),
      matchedP: s.matched >= 0 ? s.esa[s.matched].P : NaN,
      origin: candidates.get(s.id)?.origin ?? "",
      nTransits: s.nTransits, baseline: s.baseline,
      forcedDBICmax: Math.max(-1e9, ...s.esa.map((x: { forced: { dBIC: number } | null }) => x.forced?.dBIC ?? -1e9)),
      m2logl: s.best.m2logl,
      esaForcedM2logL: s.esa.map((x: { forced: { m2logl: number } | null }) => x.forced?.m2logl ?? "").join(";"),
      esaForcedDBIC: s.esa.map((x: { forced: { dBIC: number } | null }) => x.forced?.dBIC ?? "").join(";"),
      esaSig: s.esa.map((x: { sig: number | null }) => (x.sig == null ? "" : x.sig)).join(";"),
      peaks: s.peaks.map((p: { P: number; m2logl: number }) => `${p.P}:${p.m2logl}`).join(";"),
    });
  }
  rows.sort((a, b) => (a.source_id < b.source_id ? -1 : 1));
  mkdirSync("results", { recursive: true });
  const cols = Object.keys(rows[0]) as (keyof Row)[];
  writeFileSync("results/fits.csv", [cols.join(","), ...rows.map((r) => cols.map((c) => String(r[c])).join(","))].join("\n") + "\n");
} else {
  rows = parseCsv(readFileSync("results/fits.csv", "utf8")).map((r) => ({
    ...r, closed: r.closed === "true", dBIC: +r.dBIC, P: +r.P, Perr: +r.Perr, e: +r.e, a0: +r.a0, matchedP: +r.matchedP,
    nTransits: +r.nTransits, baseline: +r.baseline, forcedDBICmax: +r.forcedDBICmax,
  })) as unknown as Row[];
}

const pct = (n: number, d: number) => (d ? ((100 * n) / d).toFixed(1).padStart(5) + "%" : "    -");
function table(title: string, sel: Row[]) {
  console.log(`\n${title}  (n = ${sel.length})`);
  for (const k of CLASS_ORDER) {
    const n = sel.filter((r) => r.klass === k).length;
    if (n) console.log(`  ${k.padEnd(12)} ${String(n).padStart(6)}  ${pct(n, sel.length)}`);
  }
}

console.log(`coverage: ${rows.length} of ${ids.length} astrometric candidates analysed (${pct(rows.length, ids.length).trim()})`);
console.log(`rules: detect ΔBIC >= ${RULES.detectBIC}; period tolerance max(${RULES.nSigma}σ, ${RULES.fraction * 100}%); ambiguous margin ${RULES.ambiguousMargin}; closed = all ESA P < ${RULES.closedFraction} x baseline`);
const withPeriod = rows.filter((r) => r.klass !== "trend");
table("CLOSED orbits (headline)", withPeriod.filter((r) => r.closed));
table("OPEN orbits (some ESA period >= 0.8 baseline)", withPeriod.filter((r) => !r.closed));
table("no ESA period (trend)", rows.filter((r) => r.klass === "trend"));

// A star counts as "Orbital" if ESA gave it a plain Orbital solution, else by its first Orbital* type.
const primaryType = (r: Row) => {
  const ts = r.esaTypes.split(";");
  return ts.includes("Orbital") ? "Orbital" : ts.includes("OrbitalAlternative") ? "OrbitalAlternative" : (ts.find((t) => t.startsWith("Orbital")) ?? ts[0] ?? "none");
};
for (const t of ["Orbital", "OrbitalAlternative", "OrbitalPoorlyConstrained"]) {
  table(`closed, ESA ${t}`, withPeriod.filter((r) => r.closed && primaryType(r) === t));
}
const originOf = (r: Row) => r.origin.split(";").filter((o) => !o.startsWith("Gaia")).sort().join("+") || r.origin;
const origins = [...new Set(withPeriod.map(originOf))].sort();
console.log("\nclosed orbits by ESA origin flag:");
console.log("  origin".padEnd(28) + "within 5%".padStart(12) + CLASS_ORDER.slice(0, 6).map((k) => k.padStart(12)).join(""));
const within5 = (r: Row) => r.klass === "agree" && Math.abs(r.P - r.matchedP) <= 0.05 * r.matchedP;
for (const o of origins) {
  const sel = withPeriod.filter((r) => r.closed && originOf(r) === o);
  if (sel.length < 10) continue;
  console.log(`  ${o.padEnd(26)}` + pct(sel.filter(within5).length, sel.length).padStart(12) + CLASS_ORDER.slice(0, 6).map((k) => pct(sel.filter((r) => r.klass === k).length, sel.length).padStart(12)).join("") + `   n=${sel.length}`);
}
const aliases = withPeriod.filter((r) => r.klass === "alias");
const fam = new Map<string, number>();
for (const r of aliases) fam.set(r.alias, (fam.get(r.alias) ?? 0) + 1);
console.log("\nalias families:", [...fam].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(", "));
