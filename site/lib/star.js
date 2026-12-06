// Generated from src/star.ts by scripts/build-site.ts. Do not edit.
// Everything wobble does to one star, in one place, so the catalogue run, the
// injection run and the browser all execute the same code path.

import { normalPoints,             } from "./epoch.js";
import { searchOrbit, fitFixedPeriod, deltaBIC, baselineDays,                                  } from "./fit.js";
import { classify, isClosed,                                       } from "./classify.js";

                           
                       
                 
                      
                                                                                          
               
              
                        
 

                             
                   
               
                    
                   
                       
                     
                       
                        
                  
             
 

export function analyseStar(ccd        , esa            )             {
  const t0 = performance.now();
  // Compare like with like: if ESA's solution carries acceleration (or jerk) terms, so do all our models.
  const trend = Math.max(0, ...esa.map((s) => (/Jerk/.test(s.solutionType) ? 2 : /Acceleration/.test(s.solutionType) ? 1 : 0)));
  const np = { ...normalPoints(ccd), trend };
  const search = searchOrbit(np);
  const baseline = baselineDays(np);
  const forced = esa.map((s) =>
    Number.isFinite(s.period) && s.period > 0 ? fitFixedPeriod(np, s.period, search.single.jitter) : (null                       ),
  );
  const forcedDBIC = forced.map((f) => (f ? deltaBIC(search.single, f, np.t.length, false) : NaN));
  const esaSolutions                = esa.map((s, i) => ({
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
