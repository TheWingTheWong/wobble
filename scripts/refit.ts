// Catalogue run: analyse every downloaded candidate with worker threads.
//   node scripts/refit.ts [--jobs 3] [--ids data/astro_ids.txt] [--force]
// Per-star results are cached in data/cache/<id>.json (so the run is incremental
// while downloads continue); the summary table is results/fits.csv.
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { parseEpochCsv, normalPoints } from "../src/epoch.ts";
import { a0Significance } from "../src/fit.ts";
import { analyseStar, type EsaOrbit, type StarResult } from "../src/star.ts";
import { parseCsv } from "./archive.ts";

const CACHE = "data/cache";

export const SPECTRO_ONLY = /^(SB1|SB2|EclipsingBinary|EclipsingSpectroSB2)$/;

export function loadEsaOrbits(): Map<string, EsaOrbit[]> {
  const map = new Map<string, EsaOrbit[]>();
  for (const o of parseCsv(readFileSync("data/esa_orbits.csv", "utf8"))) {
    // Purely spectroscopic or photometric solutions (SB1, SB2, eclipsing) make no astrometric claim; a
    // 3-day SB1 orbit is far below what the abscissae can see, so comparing against it is meaningless.
    if (SPECTRO_ONLY.test(o.solution_type)) continue;
    const list = map.get(o.source_id) ?? [];
    const num = (v: string) => (v === "" ? NaN : +v);
    list.push({
      solutionType: o.solution_type, period: num(o.period), periodError: num(o.period_error),
      ecc: num(o.eccentricity), a0: num(o.semi_major_axis), significance: num(o.significance),
    });
    map.set(o.source_id, list);
  }
  // Two-companion solutions contribute both periods.
  if (existsSync("data/esa_multiple.csv")) {
    for (const o of parseCsv(readFileSync("data/esa_multiple.csv", "utf8"))) {
      const list = map.get(o.source_id) ?? [];
      const num = (v: string) => (v === "" ? NaN : +v);
      list.push({ solutionType: `${o.solution_type}:1`, period: num(o.period), periodError: num(o.period_error), ecc: num(o.eccentricity), a0: num(o.semi_major_axis), significance: num(o.significance) });
      if (o.period2) list.push({ solutionType: `${o.solution_type}:2`, period: num(o.period2), periodError: num(o.period2_error), ecc: num(o.eccentricity2), a0: num(o.semi_major_axis2), significance: num(o.significance) });
      map.set(o.source_id, list);
    }
  }
  return map;
}

/** Compact, JSON-friendly record of one star: what the table and the site need. */
export function summarise(r: StarResult, esa: EsaOrbit[]) {
  const b = r.search.best;
  const pg = r.search.pgram;
  // Downsample the periodogram to <= 400 points keeping each bin's maximum.
  const bins = 400, step = Math.max(1, Math.ceil(pg.periods.length / bins));
  const pgP: number[] = [], pgPow: number[] = [];
  for (let i = 0; i < pg.periods.length; i += step) {
    let k = i;
    for (let j = i; j < Math.min(i + step, pg.periods.length); j++) if (pg.power[j] > pg.power[k]) k = j;
    pgP.push(+pg.periods[k].toPrecision(6));
    pgPow.push(+pg.power[k].toPrecision(4));
  }
  return {
    id: r.sourceId,
    nCcd: r.nCcd,
    nTransits: r.nTransits,
    baseline: +r.baseline.toFixed(1),
    klass: r.klass.klass,
    alias: r.klass.alias ?? "",
    matched: r.klass.solution,
    closed: r.closed,
    dBIC: +r.search.dBIC.toFixed(2),
    single: { x: Array.from(r.search.single.x, (v) => +v.toPrecision(9)), jitter: +r.search.single.jitter.toPrecision(4) },
    best: {
      P: +b.period.toPrecision(8), Perr: +b.periodError.toPrecision(4), e: +b.ecc.toFixed(4), tp: +b.tp.toFixed(3),
      a0: +b.a0.toPrecision(5), inc: +b.inc.toFixed(4), omega: +b.omega.toFixed(4), node: +b.node.toFixed(4),
      x: Array.from(b.x, (v) => +v.toPrecision(9)), jitter: +b.jitter.toPrecision(4), m2logl: +b.m2logl.toFixed(3),
    },
    peaks: r.search.candidates.map((c) => ({ P: +c.period.toPrecision(7), e: +c.ecc.toFixed(3), m2logl: +c.m2logl.toFixed(3) })),
    esa: esa.map((s, i) => ({
      type: s.solutionType, P: s.period, Perr: s.periodError, e: s.ecc ?? NaN, a0: s.a0 ?? NaN, sig: s.significance ?? NaN,
      forced: r.forced[i] ? {
        m2logl: +r.forced[i].m2logl.toFixed(3), dBIC: +r.forcedDBIC[i].toFixed(2), e: +r.forced[i].ecc.toFixed(4),
        tp: +r.forced[i].tp.toFixed(3), a0: +r.forced[i].a0.toPrecision(5), sig: +a0Significance(r.forced[i]).toFixed(2),
        x: Array.from(r.forced[i].x, (v) => +v.toPrecision(9)),
      } : null,
    })),
    pgram: { P: pgP, power: pgPow },
    ms: Math.round(r.ms),
  };
}
export type Summary = ReturnType<typeof summarise>;

if (isMainThread && import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const opt = (n: string, d: string) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
  const jobs = Number(opt("--jobs", "3"));
  const force = args.includes("--force");
  const ids = readFileSync(opt("--ids", "data/astro_ids.txt"), "utf8").split(/\s+/).filter(Boolean);
  mkdirSync(CACHE, { recursive: true });
  const todo = ids.filter((id) => existsSync(`data/raw/${id}.csv.gz`) && (force || !existsSync(`${CACHE}/${id}.json`)));
  console.log(`${ids.length} ids, ${todo.length} to analyse with ${jobs} workers`);
  let next = 0, done = 0;
  const t0 = Date.now();
  await Promise.all(
    Array.from({ length: jobs }, () => new Promise<void>((resolve, reject) => {
      const w = new Worker(new URL(import.meta.url), { workerData: {} });
      const feed = () => (next < todo.length ? w.postMessage(todo[next++]) : w.terminate().then(() => resolve()));
      w.on("message", () => {
        done++;
        if (done % 100 === 0) console.log(`${done}/${todo.length} ${((Date.now() - t0) / done / 1000).toFixed(2)} s/star wall`);
        feed();
      });
      w.on("error", reject);
      feed();
    })),
  );
  console.log(`analysed ${done} stars in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
} else if (!isMainThread) {
  const esa = loadEsaOrbits();
  parentPort!.on("message", (id: string) => {
    try {
      const ccd = parseEpochCsv(gunzipSync(readFileSync(`data/raw/${id}.csv.gz`)).toString());
      const orbits = esa.get(id) ?? [];
      const r = analyseStar(ccd, orbits);
      const s = summarise(r, orbits);
      const np = normalPoints(ccd);
      // Normal points for the explorer: t (yr), sin, cos, f_AL, colour factor, w (mas), sigma (mas).
      const pts = Array.from(np.t, (_, i) => [
        +np.t[i].toFixed(6), +np.sin[i].toFixed(6), +np.cos[i].toFixed(6), +np.fal[i].toFixed(5),
        +np.cf[i].toPrecision(5), +np.w[i].toFixed(4), +np.sig[i].toPrecision(4),
      ]);
      writeFileSync(`${CACHE}/${id}.json`, JSON.stringify({ ...s, ra0: ccd.ra0, dec0: ccd.dec0, pts }));
    } catch (err) {
      writeFileSync(`${CACHE}/${id}.json`, JSON.stringify({ id, error: String((err as Error).message) }));
    }
    parentPort!.postMessage(id);
  });
}
