// Observed vs expected: how wobble's verdicts on the real candidates compare with
// its verdicts on ESA's own orbits injected into matched single stars.
//   node bench/calibration.ts
// Reads results/fits.csv, results/injection.csv, results/null.csv, data/esa_orbits.csv.
// Writes results/calibration.json (used by the explorer and the README chart).
//
// Two yardsticks bracket the expectation:
//   "all injections"  every injected orbit, whatever its strength in the control star;
//   "selected"        only injections wobble's forced fit sees at a0/σ > 5, a proxy for ESA's
//                     significance cut that is biased towards wobble detecting them.
// The verdict rows split the classifier's classes (src/classify.ts, unchanged) by two
// descriptive diagnostics, so "same period" and "different period" mean what they say.
import { readFileSync, writeFileSync } from "node:fs";
import { parseCsv } from "../scripts/archive.ts";

type Row = Record<string, string>;
const inj = parseCsv(readFileSync("results/injection.csv", "utf8"));
const nul = parseCsv(readFileSync("results/null.csv", "utf8"));
const real = parseCsv(readFileSync("results/fits.csv", "utf8")).filter((r) => r.klass !== "trend");

export const VERDICTS = [
  ["same5", "same period, within 5%"],
  ["sameErr", "same period within errors, more than 5% off"],
  ["unconstrained", "same, but wobble's period unconstrained (σ > P/3)"],
  ["alias", "alias of ESA's period"],
  ["ambiguous", "data can't decide"],
  ["differentGood", "a different, well-constrained period"],
  ["unsupported", "ESA's period not supported, no good alternative"],
  ["miss", "wobble's search missed ESA's better period"],
  ["none", "no significant orbit"],
] as const;

/**
 * "Well constrained" for a different period means: e below 0.9, a period inside the data and at least
 * twice the 5-day search floor, and ΔBIC >= 50 (0.7% of null controls reach that; see results/false_alarm.csv).
 */
export const WELL_CONSTRAINED = { maxEcc: 0.9, minPeriod: 10, minDBIC: 50 };

/** Map a classifier class plus diagnostics onto a verdict row. */
function verdict(klass: string, ours: number, oursErr: number, esa: number, ecc: number, baseline: number, dBIC: number): string {
  if (klass === "agree") {
    if (Math.abs(ours - esa) <= 0.05 * esa) return "same5";
    return Number.isFinite(oursErr) && oursErr <= ours / 3 ? "sameErr" : "unconstrained";
  }
  if (klass === "different") {
    const w = WELL_CONSTRAINED;
    return ecc < w.maxEcc && ours < baseline && ours >= w.minPeriod && dBIC >= w.minDBIC ? "differentGood" : "unsupported";
  }
  return ({ alias: "alias", ambiguous: "ambiguous", "search-miss": "miss", "no-orbit": "none" } as Record<string, string>)[klass] ?? "none";
}
const num = (v: string) => (v === "" || v === "null" ? NaN : +v);
const realVerdict = (r: Row) => verdict(r.klass, +r.P, num(r.Perr), +r.matchedP || +r.esaPeriods.split(";")[0], +r.e, +r.baseline, +r.dBIC);
const injVerdict = (r: Row) => verdict(r.klass, +r.ours_P, num(r.ours_Perr), +r.P, +r.ours_e, +r.baseline, +r.dBIC);

// The stars behind the "different, well-constrained" row, so the README can name them.
const good = real.filter((r) => r.closed === "true" && realVerdict(r) === "differentGood").map((r) => `${r.source_id} (${(+r.P).toFixed(1)} d vs ESA ${(+r.matchedP || +r.esaPeriods.split(";")[0]).toFixed(1)} d, ΔBIC ${r.dBIC})`);

const fractions = (rows: Row[], f: (r: Row) => string) => {
  const out: Record<string, number> = {};
  for (const [k] of VERDICTS) out[k] = +(rows.filter((r) => f(r) === k).length / Math.max(1, rows.length)).toFixed(4);
  return out;
};
const pct = (x: number) => `${(100 * x).toFixed(1)}%`;
const se = (p: number, n: number) => Math.sqrt((p * (1 - p)) / Math.max(1, n));

function table(title: string, obs: Row[], all: Row[], sel: Row[]) {
  const o = fractions(obs, realVerdict), a = fractions(all, injVerdict), s = fractions(sel, injVerdict);
  console.log(`\n${title}`);
  console.log(`  ${"verdict".padEnd(50)} ${"observed".padStart(9)} ${"expected: all".padStart(18)} ${"selected".padStart(16)}`);
  console.log(`  ${"".padEnd(50)} ${`n=${obs.length}`.padStart(9)} ${`n=${all.length}`.padStart(18)} ${`n=${sel.length}`.padStart(16)}`);
  for (const [k, label] of VERDICTS) {
    console.log(`  ${label.padEnd(50)} ${pct(o[k]).padStart(9)} ${`${pct(a[k])} ± ${(100 * se(a[k], all.length)).toFixed(1)}`.padStart(18)} ${`${pct(s[k])} ± ${(100 * se(s[k], sel.length)).toFixed(1)}`.padStart(16)}`);
  }
  return { observed: o, n: obs.length, expectedAll: a, nAll: all.length, expectedSelected: s, nSelected: sel.length };
}

// Stars are grouped by their best ESA solution type: plain Orbital if they have one.
const candTypes = new Map<string, Set<string>>();
for (const r of parseCsv(readFileSync("data/esa_orbits.csv", "utf8"))) {
  if (!candTypes.has(r.source_id)) candTypes.set(r.source_id, new Set());
  candTypes.get(r.source_id)!.add(r.solution_type);
}
const typeOf = (types: Iterable<string>) => {
  const ts = [...types];
  return ts.includes("Orbital") ? "Orbital" : ts.includes("OrbitalAlternative") ? "OrbitalAlternative" : (ts.find((t) => t.startsWith("Orbital")) ?? "");
};
const closed = (r: Row) => r.closed === "true";
const sel = (r: Row) => r.selected === "true";

const out: Record<string, unknown> = {};
out.closed = table("CLOSED orbits", real.filter(closed), inj.filter(closed), inj.filter((r) => closed(r) && sel(r)));
out.open = table("OPEN orbits", real.filter((r) => !closed(r)), inj.filter((r) => !closed(r)), inj.filter((r) => !closed(r) && sel(r)));
for (const t of ["Orbital", "OrbitalAlternative"]) {
  const o = real.filter((r) => closed(r) && typeOf(r.esaTypes.split(";")) === t);
  const a = inj.filter((r) => closed(r) && typeOf(candTypes.get(r.cand) ?? []) === t);
  out[`closed_${t}`] = table(`CLOSED orbits, stars whose best ESA solution is ${t} (injections grouped by the source candidate)`, o, a, a.filter(sel));
}

console.log("\nnull controls (no injection): fraction with a blind 'orbit' above each ΔBIC threshold");
const fa = ["threshold,false_alarm_rate,n"];
for (const t of [10, 25, 50, 100]) {
  const f = nul.filter((r) => +r.dBIC >= t).length / nul.length;
  console.log(`  ΔBIC >= ${String(t).padStart(3)}: ${pct(f).padStart(6)}  (n=${nul.length})`);
  fa.push(`${t},${f.toFixed(4)},${nul.length}`);
}
writeFileSync("results/false_alarm.csv", fa.join("\n") + "\n");
console.log(`\nclosed-orbit stars with a different, well-constrained period: ${good.length}\n  ${good.join("\n  ")}`);
writeFileSync("results/calibration.json", JSON.stringify({ verdicts: VERDICTS, ...out }, null, 1) + "\n");
