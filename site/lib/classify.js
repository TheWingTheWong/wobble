// Generated from src/classify.ts by scripts/build-site.ts. Do not edit.
// The pre-registered comparison between wobble's blind fit and ESA's published
// orbits. Thresholds are fixed here, before the catalogue run, and covered by
// tests; the README quotes them verbatim.

export const RULES = {
  /** ΔBIC (single - orbit) below which an orbit is not considered detected */
  detectBIC: 10,
  /** period tolerance: max(nSigma * combined sigma, fraction * P_esa) */
  nSigma: 3,
  fraction: 0.05,
  /** -2 ln L margin by which a forced fit at ESA's period must beat ours to call it a search miss */
  missMargin: 2,
  /** -2 ln L margin below which ESA's period and ours are not distinguishable */
  ambiguousMargin: 10,
  /** closed orbit: every ESA period shorter than this fraction of the baseline */
  closedFraction: 0.8,
  /** alias frequencies, 1/day: one year and Gaia's spin-axis precession period (62.97 d) */
  aliasFreqs: [1 / 365.25, 1 / 62.97],
}         ;

                                                                                                         

/** Order of preference when a star has several ESA solutions. */
export const CLASS_ORDER          = ["agree", "alias", "search-miss", "ambiguous", "different", "no-orbit", "trend"];

                              
                 
                      
                                                                       
                       
                     
 

                       
                 
                      
                 
               
 

                                 
               
                                                                                  
                   
                                            
                 
 

function within(p        , sigma        , target        , targetSigma        )          {
  // An undefined or infinite error (flat likelihood) must not widen the tolerance to everything:
  // such a period is unconstrained, so only the fractional floor applies.
  const ok = (x        ) => (Number.isFinite(x) && x > 0 ? x : 0);
  const tol = Math.max(RULES.nSigma * Math.hypot(ok(sigma), ok(targetSigma)), RULES.fraction * target);
  return Math.abs(p - target) <= tol;
}

/** Which alias family (if any) maps ESA's period onto ours, within the same tolerance. */
export function aliasOf(ours        , oursSigma        , esa        , esaSigma        )                     {
  const cands                             = [
    ["2P", 2 * esa, 2 * esaSigma],
    ["P/2", esa / 2, esaSigma / 2],
  ];
  const f = 1 / esa;
  const fSigma = esaSigma / (esa * esa);
  for (const [name, fa] of [["1yr", RULES.aliasFreqs[0]], ["precession", RULES.aliasFreqs[1]]]                      ) {
    for (const sign of [1, -1]) {
      const g = f + sign * fa;
      if (g > 0) cands.push([`${sign > 0 ? "+" : "-"}${name}`, 1 / g, fSigma / (g * g)]);
    }
  }
  for (const [name, p, s] of cands) if (within(ours, oursSigma, p, s)) return name;
  return undefined;
}

function classifyOne(ours      , esa             )                                   {
  const detected = ours.dBIC >= RULES.detectBIC || esa.forcedDBIC >= RULES.detectBIC;
  if (!detected) return { klass: "no-orbit" };
  if (within(ours.period, ours.periodError, esa.period, esa.periodError)) return { klass: "agree" };
  const alias = aliasOf(ours.period, ours.periodError, esa.period, esa.periodError);
  if (alias) return { klass: "alias", alias };
  const gap = esa.forcedM2logL - ours.m2logl; // > 0 means our period fits better
  if (gap < -RULES.missMargin) return { klass: "search-miss" };
  if (gap < RULES.ambiguousMargin) return { klass: "ambiguous" };
  return { klass: "different" };
}

/** Classify a star against all of its ESA solutions; the best class wins. */
export function classify(ours      , esa               )                 {
  const usable = esa.filter((s) => Number.isFinite(s.period) && s.period > 0);
  if (usable.length === 0) return { klass: "trend", solution: -1 };
  let best                 = { klass: "trend", solution: -1 };
  usable.forEach((s) => {
    const c = classifyOne(ours, s);
    if (CLASS_ORDER.indexOf(c.klass) < CLASS_ORDER.indexOf(best.klass)) best = { ...c, solution: esa.indexOf(s) };
  });
  return best;
}

/** Closed if every ESA period is shorter than closedFraction times the baseline (days). */
export function isClosed(esaPeriods          , baselineDays        )          {
  const ps = esaPeriods.filter((p) => Number.isFinite(p) && p > 0);
  return ps.length > 0 && ps.every((p) => p < RULES.closedFraction * baselineDays);
}
