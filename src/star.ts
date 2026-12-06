// Everything wobble does to one star, in one place, so the catalogue run, the
// injection run and the browser all execute the same code path.

import { normalPoints, type Epochs } from "./epoch.ts";
import { searchOrbit, fitFixedPeriod, deltaBIC, baselineDays, type OrbitFit, type SearchResult } from "./fit.ts";
import { classify, isClosed, type Classification, type EsaSolution } from "./classify.ts";

export interface EsaOrbit {
  solutionType: string;
  period: number;
  periodError: number;
  /** ESA's published eccentricity, semi-major axis (mas) and significance, where given */
  ecc?: number;
  a0?: number;
  significance?: number;
}

export interface StarResult {
  sourceId: string;
  nCcd: number;
  nTransits: number;
  baseline: number;
  search: SearchResult;
  forced: OrbitFit[];
  forcedDBIC: number[];
  klass: Classification;
  closed: boolean;
  ms: number;
}

export function analyseStar(ccd: Epochs, esa: EsaOrbit[]): StarResult {
  const t0 = performance.now();
  // Compare like with like: if ESA's solution carries acceleration (or jerk) terms, so do all our models.
  const trend = Math.max(0, ...esa.map((s) => (/Jerk/.test(s.solutionType) ? 2 : /Acceleration/.test(s.solutionType) ? 1 : 0)));
  const np = { ...normalPoints(ccd), trend };
  const search = searchOrbit(np);
  const baseline = baselineDays(np);
  const forced = esa.map((s) =>
    Number.isFinite(s.period) && s.period > 0 ? fitFixedPeriod(np, s.period, search.single.jitter) : (null as unknown as OrbitFit),
  );
  const forcedDBIC = forced.map((f) => (f ? deltaBIC(search.single, f, np.t.length, false) : NaN));
  const esaSolutions: EsaSolution[] = esa.map((s, i) => ({
    period: s.period,
    periodError: s.periodError,
    forcedM2logL: forced[i]?.m2logl ?? NaN,
    forcedDBIC: forcedDBIC[i],
  }));
  const klass = classify(
    { period: search.best.period, periodError: search.best.periodError, m2logl: search.best.m2logl, dBIC: search.dBIC },
    esaSolutions,
  );
  return {
    sourceId: ccd.sourceId,
    nCcd: ccd.t.length,
    nTransits: np.t.length,
    baseline,
    search,
    forced,
    forcedDBIC,
    klass,
    closed: isClosed(esa.map((s) => s.period), baseline),
    ms: performance.now() - t0,
  };
}
