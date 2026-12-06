// Injection-recovery: what would wobble report if every ESA orbit were exactly right?
//
// ESA's own fitted orbits (P, e, tp, a0, i, omega, Omega) are added to the real
// per-CCD measurements of matched control stars (ordinary single stars in the
// same ~0.5 deg sky pixel and within 0.25 mag of a candidate, so the same scan
// pattern and noise level). The identical pipeline (search + forced fit +
// classifier) is then run on them. The class fractions it produces are the
// disagreement you should expect from noise, sampling and our method alone.
// The same controls without injection give the false-alarm rate.
//
//   node bench/injection.ts [--per-control 5] [--jobs 3]
// Writes results/injection.csv and results/null.csv and prints the summary.
import { Worker, isMainThread, parentPort } from "node:worker_threads";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { parseEpochCsv, DAYS_PER_YEAR, type Epochs } from "../src/epoch.ts";
import { orbitXY, thieleInnes } from "../src/kepler.ts";
import { analyseStar } from "../src/star.ts";
import { a0Significance } from "../src/fit.ts";
import { mulberry32 } from "../src/random.ts";
import { CLASS_ORDER, RULES } from "../src/classify.ts";
import { parseCsv } from "../scripts/archive.ts";

interface Inj {
  control: string; cand: string; P: number; Perr: number; ecc: number; tp: number; a0: number; inc: number; omega: number; node: number;
  type: string; esaSig: number;
}

const DEG = Math.PI / 180;

/** Add an orbit (Campbell elements, mas/deg/days) to every CCD abscissa. */
export function addOrbit(e: Epochs, o: Inj): Epochs {
  const [A, B, F, G] = thieleInnes(o.a0, o.inc * DEG, o.omega * DEG, o.node * DEG);
  const w = new Float64Array(e.w);
  for (let i = 0; i < w.length; i++) {
    const [x, y] = orbitXY(e.t[i] * DAYS_PER_YEAR, o.P, o.ecc, o.tp);
    w[i] += e.sin[i] * (B * x + G * y) + e.cos[i] * (A * x + F * y);
  }
  return { ...e, w };
}

function planInjections(perControl: number): Inj[] {
  const controls = parseCsv(readFileSync("data/controls.csv", "utf8")).filter((c) => existsSync(`data/raw/${c.control_id}.csv.gz`));
  const gmag = new Map(parseCsv(readFileSync("data/esa_astrometry.csv", "utf8")).map((r) => [r.source_id, +r.phot_g_mean_mag]));
  const astroIds = new Set(readFileSync("data/astro_ids.txt", "utf8").split(/\s+/));
  const orbits = parseCsv(readFileSync("data/esa_orbits.csv", "utf8")).filter(
    (o) => astroIds.has(o.source_id) && o.semi_major_axis && o.inclination && o.t_periastron && o.solution_type.startsWith("Orbital"),
  );
  const toInj = (o: Record<string, string>, control: string): Inj => ({
    control, cand: o.source_id, P: +o.period, Perr: +o.period_error, ecc: +o.eccentricity, tp: +o.t_periastron,
    a0: +o.semi_major_axis, inc: +o.inclination, omega: +o.arg_periastron, node: +o.pos_ascending_node,
    type: o.solution_type, esaSig: +o.significance,
  });
  const byCand = new Map<string, Record<string, string>[]>();
  for (const o of orbits) (byCand.get(o.source_id) ?? byCand.set(o.source_id, []).get(o.source_id)!).push(o);
  const rand = mulberry32(42);
  const out: Inj[] = [];
  for (const c of controls) {
    // 1) the orbit(s) of the candidate this control was matched to (its first astrometric solution)
    const own = byCand.get(c.cand_id)?.[0];
    if (own) out.push(toInj(own, c.control_id));
    // 2) further ESA orbits from candidates within 0.5 mag of the control
    const g = +c.phot_g_mean_mag;
    let tries = 0;
    while (out.filter((x) => x.control === c.control_id).length < perControl && tries++ < 200) {
      const o = orbits[Math.floor(rand() * orbits.length)];
      if (Math.abs((gmag.get(o.source_id) ?? 99) - g) < 0.5 && o.source_id !== c.cand_id) out.push(toInj(o, c.control_id));
    }
  }
  return out;
}

if (isMainThread) {
  const args = process.argv.slice(2);
  const opt = (n: string, d: string) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
  const perControl = Number(opt("--per-control", "5"));
  const jobs = Number(opt("--jobs", "3"));
  const plan = planInjections(perControl).slice(0, 10_000);
  const controls = [...new Set(plan.map((p) => p.control))];
  console.log(`${plan.length} injections into ${controls.length} control stars, ${jobs} workers`);
  type Msg = { kind: "inj"; row: string; klass: string; closed: boolean; esaSig: number; sel: boolean } | { kind: "null"; row: string };
  const tasks: (["inj", Inj] | ["null", string])[] = [...controls.map((c) => ["null", c] as ["null", string]), ...plan.map((p) => ["inj", p] as ["inj", Inj])];
  const injRows: string[] = ["control,cand,type,P,ecc,a0,esa_sig,ours_P,ours_Perr,ours_e,baseline,dBIC,forced_dBIC,forced_sig,klass,alias,closed,selected"];
  const nullRows: string[] = ["control,n_transits,dBIC,best_P,best_a0,jitter"];
  const results: Msg[] = [];
  let next = 0;
  const t0 = Date.now();
  await Promise.all(Array.from({ length: jobs }, () => new Promise<void>((resolve, reject) => {
    const w = new Worker(new URL(import.meta.url));
    const feed = () => (next < tasks.length ? w.postMessage(tasks[next++]) : w.terminate().then(() => resolve()));
    w.on("message", (m: Msg) => {
      results.push(m);
      if (m.kind === "inj") injRows.push(m.row); else nullRows.push(m.row);
      if (results.length % 500 === 0) console.log(`${results.length}/${tasks.length} ${((Date.now() - t0) / 1000).toFixed(0)} s`);
      feed();
    });
    w.on("error", reject);
    feed();
  })));
  mkdirSync("results", { recursive: true });
  writeFileSync("results/injection.csv", injRows.join("\n") + "\n");
  writeFileSync("results/null.csv", nullRows.join("\n") + "\n");
  console.log(`done in ${((Date.now() - t0) / 1000).toFixed(0)} s; summarise with: node bench/calibration.ts`);
} else {
  const cache = new Map<string, Epochs>();
  const load = (id: string) => {
    if (!cache.has(id)) {
      if (cache.size > 20) cache.clear();
      cache.set(id, parseEpochCsv(gunzipSync(readFileSync(`data/raw/${id}.csv.gz`)).toString()));
    }
    return cache.get(id)!;
  };
  parentPort!.on("message", ([kind, payload]: ["inj", Inj] | ["null", string]) => {
    if (kind === "null") {
      const r = analyseStar(load(payload), []);
      const b = r.search.best;
      parentPort!.postMessage({ kind, row: [payload, r.nTransits, r.search.dBIC.toFixed(2), b.period.toFixed(3), b.a0.toFixed(5), r.search.single.jitter.toFixed(4)].join(",") });
      return;
    }
    const o = payload;
    const e = addOrbit(load(o.control), o);
    const r = analyseStar(e, [{ solutionType: o.type, period: o.P, periodError: o.Perr }]);
    const f = r.forced[0];
    const sig = a0Significance(f);
    // Selection proxy for ESA's significance cut: the injected orbit must be recovered at its own period
    // with a0/sigma(a0) > 5 in our forced fit (ESA also applied ExoProba and other filters we cannot mimic).
    const sel = sig > 5;
    parentPort!.postMessage({
      kind,
      row: [o.control, o.cand, o.type, o.P.toFixed(3), o.ecc.toFixed(3), o.a0.toFixed(4), o.esaSig.toFixed(2), r.search.best.period.toFixed(3),
        r.search.best.periodError.toPrecision(4), r.search.best.ecc.toFixed(3), r.baseline.toFixed(1), r.search.dBIC.toFixed(2), r.forcedDBIC[0].toFixed(2), sig.toFixed(2), r.klass.klass,
        r.klass.alias ?? "", r.closed, sel].join(","),
    });
  });
}

export { CLASS_ORDER, RULES };
