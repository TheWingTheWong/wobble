// Generated from src/star.ts by scripts/build-site.ts. Do not edit.
// Everything wobble does to one star, in one place, so the catalogue run, the
// injection run and the browser all execute the same code path.

import { normalPoints,             } from "./epoch.js";
import { searchOrbit, fitFixedPeriod, deltaBIC, baselineDays,                                  } from "./fit.js";
import { classify, isClosed, CLASS_ORDER,                     } from "./classify.js";

                           
                       
                 
                      
                                                                                          
               
              
                        
 

                             
                   
               
                    
                   
                       
                     
                       
                        
                  
             
 

/** Polynomial trend degree implied by an ESA solution type (acceleration 1, jerk 2). */
export function trendOf(solutionType        )         {
  return /Jerk/.test(solutionType) ? 2 : /Acceleration/.test(solutionType) ? 1 : 0;
}

export function analyseStar(ccd        , esa            )             {
  const t0 = performance.now();
  const np0 = normalPoints(ccd);
  // Compare like with like: a solution with acceleration (or jerk) terms is compared with wobble models that
  // carry the same terms, and a plain orbit with plain models. So the blind search runs once per family needed.
  const degrees = [...new Set(esa.map((s) => trendOf(s.solutionType)))];
  if (!degrees.length) degrees.push(0);
  const primary = degrees.includes(0) ? 0 : Math.min(...degrees);
  const searches = new Map                      ();
  // With acceleration/jerk terms in the model, an orbit longer than the baseline is degenerate with the
  // polynomial (it fits the same curvature with an arbitrary semi-major axis), so that family searches
  // periods only up to the baseline.
  const span = baselineDays(np0);
  for (const d of degrees) searches.set(d, searchOrbit({ ...np0, trend: d }, d > 0 ? { maxPeriod: span } : {}));
  const search = searches.get(primary) ;
  const baseline = span;
  const forced = esa.map((s) => {
    if (!(Number.isFinite(s.period) && s.period > 0)) return null                       ;
    const d = trendOf(s.solutionType);
    return fitFixedPeriod({ ...np0, trend: d }, s.period, searches.get(d) .single.jitter);
  });
  const forcedDBIC = forced.map((f, i) => (f ? deltaBIC(searches.get(trendOf(esa[i].solutionType)) .single, f, np0.t.length, false) : NaN));
  // Classify each solution against the blind search of its own model family; the best class wins.
  let klass                 = { klass: "trend", solution: -1 };
  esa.forEach((s, i) => {
    const sr = searches.get(trendOf(s.solutionType)) ;
    const c = classify(
      { period: sr.best.period, periodError: sr.best.periodError, m2logl: sr.best.m2logl, dBIC: sr.dBIC },
      [{ period: s.period, periodError: s.periodError, forcedM2logL: forced[i]?.m2logl ?? NaN, forcedDBIC: forcedDBIC[i] }],
    );
    if (CLASS_ORDER.indexOf(c.klass) < CLASS_ORDER.indexOf(klass.klass)) klass = { ...c, solution: c.solution >= 0 ? i : -1 };
  });
  return {
    sourceId: ccd.sourceId,
    nCcd: ccd.t.length,
    nTransits: np0.t.length,
    baseline,
    search,
    forced,
    forcedDBIC,
    klass,
    closed: isClosed(esa.map((s) => s.period), baseline),
    ms: performance.now() - t0,
  };
}
