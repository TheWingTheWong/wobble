// Reads results/injection.csv, results/null.csv and results/fits.csv and prints
// the expected class fractions (if ESA's orbits were all exactly right) next
// to the observed ones, plus the false-alarm curve of the null controls.
//   node bench/calibration.ts
import { readFileSync, writeFileSync } from "node:fs";
import { parseCsv } from "../scripts/archive.ts";
import { CLASS_ORDER } from "../src/classify.ts";

const inj = parseCsv(readFileSync("results/injection.csv", "utf8"));
const nul = parseCsv(readFileSync("results/null.csv", "utf8"));
const real = parseCsv(readFileSync("results/fits.csv", "utf8")).filter((r) => r.klass !== "trend");

const frac = (rows: Record<string, string>[], k: string) => rows.filter((r) => r.klass === k).length / Math.max(1, rows.length);
const pct = (x: number) => `${(100 * x).toFixed(1)}%`.padStart(7);

function compare(title: string, realSel: Record<string, string>[], injSel: Record<string, string>[]) {
  console.log(`\n${title}`);
  console.log(`  class         observed (n=${realSel.length})   expected from injected ESA orbits (n=${injSel.length})   excess`);
  for (const k of CLASS_ORDER.slice(0, 6)) {
    const o = frac(realSel, k), e = frac(injSel, k);
    // binomial standard error of the expected fraction
    const se = Math.sqrt((e * (1 - e)) / Math.max(1, injSel.length));
    console.log(`  ${k.padEnd(12)} ${pct(o).padStart(14)} ${pct(e).padStart(30)} ± ${(100 * se).toFixed(1)}%   ${(100 * (o - e) >= 0 ? "+" : "") + (100 * (o - e)).toFixed(1)}%`);
  }
}

const closedReal = real.filter((r) => r.closed === "true");
const closedInj = inj.filter((r) => r.closed === "true");
compare("CLOSED orbits, all injections", closedReal, closedInj);
compare("CLOSED orbits, injections passing the selection proxy (forced a0/σ > 5)", closedReal, closedInj.filter((r) => r.selected === "true"));
compare("OPEN orbits, injections passing the selection proxy", real.filter((r) => r.closed !== "true"), inj.filter((r) => r.closed !== "true" && r.selected === "true"));

// By ESA solution type: the observed star's primary type vs injections of orbits of that type.
// A star counts as "Orbital" if ESA gave it a plain Orbital solution, else by its first Orbital* type.
const primaryType = (types: string) => {
  const ts = types.split(";");
  return ts.includes("Orbital") ? "Orbital" : ts.includes("OrbitalAlternative") ? "OrbitalAlternative" : (ts.find((t) => t.startsWith("Orbital")) ?? "");
};
const candTypes = new Map<string, Set<string>>();
for (const r of parseCsv(readFileSync("data/esa_orbits.csv", "utf8"))) {
  if (!candTypes.has(r.source_id)) candTypes.set(r.source_id, new Set());
  candTypes.get(r.source_id)!.add(r.solution_type);
}
const byType: Record<string, unknown> = {};
for (const t of ["Orbital", "OrbitalAlternative"]) {
  const o = closedReal.filter((r) => primaryType(r.esaTypes) === t);
  // Injections are grouped the same way, by the solution types of the candidate the orbit came from.
  const e = closedInj.filter((r) => primaryType([...(candTypes.get(r.cand) ?? [])].join(";")) === t);
  compare(`CLOSED orbits, stars whose best ESA solution type is ${t}`, o, e);
  byType[t] = { observed: Object.fromEntries(CLASS_ORDER.slice(0, 6).map((k) => [k, +frac(o, k).toFixed(4)])), n: o.length,
    expected: Object.fromEntries(CLASS_ORDER.slice(0, 6).map((k) => [k, +frac(e, k).toFixed(4)])), nExpected: e.length };
}
writeFileSync("results/calibration_by_type.json", JSON.stringify(byType, null, 1) + "\n");

console.log("\nnull controls (no injection): fraction with a blind 'orbit' above each ΔBIC threshold");
const rows = ["threshold,false_alarm_rate,n"];
for (const t of [10, 25, 50, 100]) {
  const f = nul.filter((r) => +r.dBIC >= t).length / nul.length;
  console.log(`  ΔBIC >= ${String(t).padStart(3)}: ${pct(f)}  (n=${nul.length})`);
  rows.push(`${t},${f.toFixed(4)},${nul.length}`);
}
writeFileSync("results/false_alarm.csv", rows.join("\n") + "\n");

const fractions = (sel: Record<string, string>[]) => Object.fromEntries(CLASS_ORDER.slice(0, 6).map((k) => [k, +frac(sel, k).toFixed(4)]));
const selected = closedInj.filter((r) => r.selected === "true");
writeFileSync("results/calibration.json", JSON.stringify({
  closedSelected: fractions(selected), closedSelectedN: selected.length,
  closedAll: fractions(closedInj), closedAllN: closedInj.length,
  observedClosed: fractions(closedReal), observedClosedN: closedReal.length,
}, null, 1) + "\n");
