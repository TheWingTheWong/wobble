// Generated from src/fit.ts by scripts/build-site.ts. Do not edit.
// Source models for Gaia along-scan abscissae and the fitting machinery.
//
// The along-scan abscissa of a single star relative to the reference position is
//   w = sin(theta) da* + cos(theta) dd + f_AL plx + t sin(theta) mua* + t cos(theta) mud + c_AL nu
// (Lindegren et al. 2021; gaiasupdate). An unseen companion adds the photocentre
// orbit, which in Thiele-Innes form is linear in (A, B, F, G) once the period P,
// eccentricity e and periastron time tp are fixed:
//   da*_orb = B X + G Y,  dd_orb = A X + F Y,
//   w_orb   = sin(theta) (B X + G Y) + cos(theta) (A X + F Y).
// So every model reduces to weighted linear least squares inside a search over
// at most three nonlinear parameters.

                                         
import { DAYS_PER_YEAR } from "./epoch.js";
import { Normal } from "./lsq.js";
import { orbitXY, campbell } from "./kepler.js";

export const SINGLE_PARAMS = ["ra_offset", "dec_offset", "parallax", "pmra", "pmdec", "pseudocolour"]         ;
export const ORBIT_PARAMS = [...SINGLE_PARAMS, "A", "B", "F", "G"]         ;

/** Number of trend columns (acceleration, jerk) the epochs ask for. */
export function trendCount(e        )         {
  return 2 * (e.trend ?? 0);
}

/** Fill the 6 single-star design coefficients of observation i. */
function singleRow(e        , i        , row              )       {
  const s = e.sin[i], c = e.cos[i], t = e.t[i];
  row[0] = s; row[1] = c; row[2] = e.fal[i]; row[3] = s * t; row[4] = c * t; row[5] = e.cf[i];
}

/** Fill the trend columns (t^2/2 and t^3/6 along each axis) starting at row[at]. */
function trendRow(e        , i        , row              , at        )       {
  const deg = e.trend ?? 0;
  const s = e.sin[i], c = e.cos[i], t = e.t[i];
  if (deg >= 1) { row[at] = 0.5 * t * t * s; row[at + 1] = 0.5 * t * t * c; }
  if (deg >= 2) { row[at + 2] = (t * t * t * s) / 6; row[at + 3] = (t * t * t * c) / 6; }
}

function weights(e        , jitter        )               {
  const w = new Float64Array(e.t.length);
  for (let i = 0; i < w.length; i++) w[i] = 1 / (e.sig[i] * e.sig[i] + jitter * jitter);
  return w;
}

/** -2 ln L for Gaussian errors with the given weights and chi2 (constant dropped). */
function minus2LogL(chi2        , wt              )         {
  let s = chi2;
  for (let i = 0; i < wt.length; i++) s -= Math.log(wt[i]);
  return s;
}

                            
                  
                    
               
                                     
                 
                 
              
 

/** Solve the linear model whose design row is produced by fill(), at fixed jitter. */
function solveLinear(e        , p        , fill                                        , jitter        , wantCov         )            {
  const ne = new Normal(p);
  const row = new Float64Array(p);
  const wt = weights(e, jitter);
  for (let i = 0; i < e.t.length; i++) {
    fill(i, row);
    ne.add(row, e.w[i], wt[i]);
  }
  const r = ne.solve(wantCov);
  return { x: r.x, cov: r.cov, chi2: r.chi2, m2logl: minus2LogL(r.chi2, wt), jitter, ok: r.ok };
}

/**
 * Fit with the jitter (excess noise, mas) as a free parameter by maximum
 * likelihood. -2 ln L is unimodal in jitter for a fixed linear model, so a
 * golden-section search on log(jitter) is enough.
 */
function solveWithJitter(e        , p        , fill                                        , wantCov         , fixedJitter         )            {
  if (fixedJitter !== undefined) return solveLinear(e, p, fill, fixedJitter, wantCov);
  const at = (lj        ) => solveLinear(e, p, fill, lj < -9 ? 0 : Math.exp(lj), false);
  const zero = solveLinear(e, p, fill, 0, false);
  // Golden-section over ln(jitter) in [ln 1e-3, ln 1e2] mas.
  let lo = Math.log(1e-3), hi = Math.log(1e2);
  const g = (Math.sqrt(5) - 1) / 2;
  let x1 = hi - g * (hi - lo), x2 = lo + g * (hi - lo);
  let f1 = at(x1).m2logl, f2 = at(x2).m2logl;
  for (let k = 0; k < 40; k++) {
    if (f1 < f2) { hi = x2; x2 = x1; f2 = f1; x1 = hi - g * (hi - lo); f1 = at(x1).m2logl; }
    else { lo = x1; x1 = x2; f1 = f2; x2 = lo + g * (hi - lo); f2 = at(x2).m2logl; }
  }
  const best = Math.exp((lo + hi) / 2);
  const fit = solveLinear(e, p, fill, best, wantCov);
  return zero.m2logl <= fit.m2logl ? solveLinear(e, p, fill, 0, wantCov) : fit;
}

                                              
                 
                          
 

export function fitSingle(e        , opts                      = {})            {
  const p = 6 + trendCount(e);
  const fill = (i        , row              ) => { singleRow(e, i, row); trendRow(e, i, row, 6); };
  const f = solveWithJitter(e, p, fill, true, opts.jitter);
  const residuals = new Float64Array(e.t.length);
  const row = new Float64Array(p);
  for (let i = 0; i < e.t.length; i++) {
    fill(i, row);
    let m = 0;
    for (let k = 0; k < p; k++) m += row[k] * f.x[k];
    residuals[i] = e.w[i] - m;
  }
  return { ...f, kind: "single", residuals };
}

/** Design row of the full orbit model at fixed (P, e, tp); times in days. */
function orbitFill(ep        , period        , ecc        , tp        ) {
  const n = ep.t.length;
  const X = new Float64Array(n), Y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const [x, y] = orbitXY(ep.t[i] * DAYS_PER_YEAR, period, ecc, tp);
    X[i] = x; Y[i] = y;
  }
  return (i        , row              ) => {
    singleRow(ep, i, row);
    const s = ep.sin[i], c = ep.cos[i];
    row[6] = c * X[i]; // A
    row[7] = s * X[i]; // B
    row[8] = c * Y[i]; // F
    row[9] = s * Y[i]; // G
    trendRow(ep, i, row, 10); // trend terms, if any, come after the Thiele-Innes constants
  };
}

                                    
                        
                                                                        
                      
                     
 

/**
 * Circular-orbit periodogram. With e = 0 the orbit is a pure sinusoid and the
 * periastron phase is absorbed into the four linear amplitudes, so each trial
 * period is one 10-parameter linear solve. Noise is held at the single-star
 * jitter so powers are comparable across periods.
 */
export function periodogram(e        , opts                                                                                   = {})                    {
  const tDays = Array.from(e.t, (x) => x * DAYS_PER_YEAR);
  const span = Math.max(...tDays) - Math.min(...tDays);
  const minP = opts.minPeriod ?? 5;
  const maxP = opts.maxPeriod ?? 3 * span;
  const over = opts.oversample ?? 10;
  const df = 1 / (over * span);
  const jitter = opts.jitter ?? fitSingle(e).jitter;
  const wt = weights(e, jitter);
  // The single-star block (6 + trend columns) and its right-hand side are the same at every period;
  // the four orbit columns are appended after it.
  const ns = 6 + trendCount(e), no = ns + 4;
  const base = new Normal(ns);
  const rowS = new Float64Array(ns);
  for (let i = 0; i < e.t.length; i++) {
    singleRow(e, i, rowS);
    trendRow(e, i, rowS, 6);
    base.add(rowS, e.w[i], wt[i]);
  }
  const chi2Single = base.solve().chi2;
  const freqs           = [];
  for (let f = 1 / maxP; f <= 1 / minP; f += df) freqs.push(f);
  const periods = new Float64Array(freqs.length);
  const power = new Float64Array(freqs.length);
  const row = new Float64Array(no);
  freqs.forEach((f, k) => {
    const ne = new Normal(no);
    // Seed with the shared block, then add the orbit columns.
    for (let a = 0; a < ns; a++) for (let b = 0; b <= a; b++) ne.n[a * no + b] = base.n[a * ns + b];
    for (let a = 0; a < ns; a++) ne.b[a] = base.b[a];
    ne.yy = base.yy;
    const w = 2 * Math.PI * f;
    for (let i = 0; i < e.t.length; i++) {
      singleRow(e, i, row);
      trendRow(e, i, row, 6);
      const cw = Math.cos(w * tDays[i]), sw = Math.sin(w * tDays[i]);
      const s = e.sin[i], c = e.cos[i];
      row[ns] = c * cw; row[ns + 1] = s * cw; row[ns + 2] = c * sw; row[ns + 3] = s * sw;
      const wi = wt[i], yi = e.w[i];
      for (let a = ns; a < no; a++) {
        const ra = row[a] * wi;
        ne.b[a] += ra * yi;
        for (let b = 0; b <= a; b++) ne.n[a * no + b] += ra * row[b];
      }
    }
    periods[k] = 1 / f;
    power[k] = chi2Single - ne.solve().chi2;
  });
  return { periods, power, chi2Single };
}

/** Indices of the highest local maxima, at least minSep apart in frequency index. */
export function topPeaks(power              , count        , minSep = 3)           {
  const idx           = [];
  for (let i = 0; i < power.length; i++) {
    const l = i > 0 ? power[i - 1] : -Infinity, r = i < power.length - 1 ? power[i + 1] : -Infinity;
    if (power[i] >= l && power[i] >= r) idx.push(i);
  }
  idx.sort((a, b) => power[b] - power[a]);
  const out           = [];
  for (const i of idx) {
    if (out.every((j) => Math.abs(i - j) >= minSep)) out.push(i);
    if (out.length >= count) break;
  }
  return out;
}

                                             
                
                 
                                                                                                            
                      
              
             
                                                                                 
             
              
                
               
 

function orbitAt(e        , P        , ecc        , tp        , jitter                    , wantCov         )           {
  const f = solveWithJitter(e, 10 + trendCount(e), orbitFill(e, P, ecc, tp), wantCov, jitter);
  const [A, B, F, G] = [f.x[6], f.x[7], f.x[8], f.x[9]];
  const c = campbell(A, B, F, G);
  return { ...f, kind: "orbit", period: P, periodError: NaN, ecc, tp, a0: c.a, inc: c.inc, omega: c.omega, node: c.node };
}

/**
 * Period uncertainty from a finite-difference Hessian of -2 ln L in
 * (ln P, e, M0), where M0 is the mean anomaly at the reference epoch so that
 * changing P does not slide the phase across the data. Marginal over e and M0.
 */
export function periodUncertainty(e        , fit          )         {
  const m0 = (-2 * Math.PI * fit.tp) / fit.period;
  const x0 = [Math.log(fit.period), Math.min(fit.ecc, 0.95), m0];
  const f = (x          ) => {
    const P = Math.exp(x[0]);
    const ecc = Math.max(0, Math.min(0.97, x[1]));
    return orbitAt(e, P, ecc, (-x[2] * P) / (2 * Math.PI), fit.jitter, false).m2logl;
  };
  const h = [2e-3, 0.01, 0.01];
  if (x0[1] < h[1]) x0[1] = h[1];
  const f0 = f(x0);
  const H = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < 3; i++) {
    for (let j = i; j < 3; j++) {
      const at = (si        , sj        ) => {
        const x = [...x0];
        x[i] += si * h[i];
        x[j] += sj * h[j];
        return f(x);
      };
      let v        ;
      if (i === j) v = (at(1, 0) - 2 * f0 + at(-1, 0)) / (h[i] * h[i]);
      else v = (at(1, 1) - at(1, -1) - at(-1, 1) + at(-1, -1)) / (4 * h[i] * h[j]);
      H[i][j] = H[j][i] = v / 2; // Fisher matrix = Hessian of -ln L = Hessian(-2 ln L) / 2
    }
  }
  // Invert the 3x3 Fisher matrix; the [0][0] element is var(ln P).
  const [a, b, c] = H[0], [, d, e2] = H[1], [, , g] = H[2];
  const det = a * (d * g - e2 * e2) - b * (b * g - e2 * c) + c * (b * e2 - d * c);
  const varLnP = (d * g - e2 * e2) / det;
  if (!(det > 0) || !(varLnP > 0)) {
    // Fall back to the conditional error if the full matrix is not positive definite.
    return a > 0 ? fit.period / Math.sqrt(a) : Infinity;
  }
  return fit.period * Math.sqrt(varLnP);
}

/** Nelder-Mead minimiser for small dimension. */
export function nelderMead(f                         , x0          , step          , iters = 300, tol = 1e-9)                              {
  const n = x0.length;
  let simplex = [x0, ...x0.map((_, i) => x0.map((v, j) => (i === j ? v + step[j] : v)))];
  let vals = simplex.map(f);
  for (let it = 0; it < iters; it++) {
    const ord = vals.map((v, i) => i).sort((a, b) => vals[a] - vals[b]);
    simplex = ord.map((i) => simplex[i]);
    vals = ord.map((i) => vals[i]);
    if (Math.abs(vals[n] - vals[0]) < tol * (1 + Math.abs(vals[0]))) break;
    const c = new Array(n).fill(0);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) c[j] += simplex[i][j] / n;
    const lerp = (a          , b          , t        ) => a.map((v, j) => v + t * (b[j] - v));
    const xr = lerp(c, simplex[n], -1);
    const fr = f(xr);
    if (fr < vals[0]) {
      const xe = lerp(c, simplex[n], -2);
      const fe = f(xe);
      if (fe < fr) { simplex[n] = xe; vals[n] = fe; } else { simplex[n] = xr; vals[n] = fr; }
    } else if (fr < vals[n - 1]) {
      simplex[n] = xr; vals[n] = fr;
    } else {
      const xc = lerp(c, simplex[n], 0.5);
      const fc = f(xc);
      if (fc < vals[n]) { simplex[n] = xc; vals[n] = fc; }
      else {
        for (let i = 1; i <= n; i++) { simplex[i] = lerp(simplex[0], simplex[i], 0.5); vals[i] = f(simplex[i]); }
      }
    }
  }
  const best = vals.indexOf(Math.min(...vals));
  return { x: simplex[best], fx: vals[best] };
}

/**
 * Refine a Keplerian orbit starting from a trial period: grid over (e, tp) at
 * that period, then Nelder-Mead over (ln P, e, tp) with the linear parameters
 * profiled out. Jitter is held fixed during the search and refitted at the end.
 */
export function refineOrbit(e        , P0        , jitter        , opts                                                                                  = {})           {
  const lnMin = Math.log(opts.minPeriod ?? 1), lnMax = Math.log(opts.maxPeriod ?? 1e6);
  const eccGrid = opts.eccGrid ?? [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9];
  const phases = opts.phases ?? 12;
  let best = { P: P0, ecc: 0, tp: 0, v: Infinity };
  for (const ecc of eccGrid) {
    for (let k = 0; k < (ecc === 0 ? 1 : phases); k++) {
      const tp = (k / phases) * P0;
      const v = orbitAt(e, P0, ecc, tp, jitter, false).chi2;
      if (v < best.v) best = { P: P0, ecc, tp, v };
    }
  }
  // Parametrise eccentricity through x = atanh(2e - 1) style squashing to keep 0 <= e < 0.97.
  const toEcc = (u        ) => 0.97 / (1 + Math.exp(-u));
  const fromEcc = (ecc        ) => Math.log(Math.max(ecc, 1e-3) / (0.97 - Math.max(ecc, 1e-3)));
  const obj = (x          ) => {
    // Keep the period inside the search range: clamp and add a steep penalty outside it.
    const lp = Math.min(lnMax, Math.max(lnMin, x[0]));
    const pen = 1e6 * (x[0] - lp) ** 2;
    return orbitAt(e, Math.exp(lp), toEcc(x[1]), x[2] * Math.exp(lp), jitter, false).chi2 + pen;
  };
  const x0 = [Math.log(best.P), fromEcc(best.ecc), best.tp / best.P];
  const r = nelderMead(obj, x0, [0.02, 0.5, 0.08], 400);
  const r2 = nelderMead(obj, r.x, [0.005, 0.2, 0.02], 300);
  const P = Math.exp(Math.min(lnMax, Math.max(lnMin, r2.x[0])));
  const ecc = toEcc(r2.x[1]);
  let tp = r2.x[2] * P;
  tp = ((tp % P) + P) % P;
  const fit = orbitAt(e, P, ecc, tp, undefined, true);
  fit.periodError = periodUncertainty(e, fit);
  return fit;
}

/** Best orbit with the period held fixed (used for the forced fit at ESA's period). */
export function fitFixedPeriod(e        , P        , jitter        )           {
  const eccGrid = [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9];
  const phases = 12;
  let best = { ecc: 0, tp: 0, v: Infinity };
  for (const ecc of eccGrid)
    for (let k = 0; k < (ecc === 0 ? 1 : phases); k++) {
      const tp = (k / phases) * P;
      const v = orbitAt(e, P, ecc, tp, jitter, false).chi2;
      if (v < best.v) best = { ecc, tp, v };
    }
  const toEcc = (u        ) => 0.97 / (1 + Math.exp(-u));
  const fromEcc = (ecc        ) => Math.log(Math.max(ecc, 1e-3) / (0.97 - Math.max(ecc, 1e-3)));
  const obj = (x          ) => orbitAt(e, P, toEcc(x[0]), x[1] * P, jitter, false).chi2;
  const r = nelderMead(obj, [fromEcc(best.ecc), best.tp / P], [0.5, 0.08], 300);
  const tp = (((r.x[1] * P) % P) + P) % P;
  return orbitAt(e, P, toEcc(r.x[0]), tp, undefined, true);
}

                               
                    
                           
                         
                 
                                                             
               
 

/** Full blind search: single-star fit, circular periodogram, Keplerian refinement of the top peaks. */
export function searchOrbit(e        , opts                                                                                      = {})               {
  const single = fitSingle(e);
  const minPeriod = opts.minPeriod ?? 5;
  const maxPeriod = opts.maxPeriod ?? 3 * baselineDays(e);
  const pgram = periodogram(e, { jitter: single.jitter, minPeriod, maxPeriod });
  const peaks = topPeaks(pgram.power, opts.peaks ?? 4).map((i) => pgram.periods[i]);
  const trial = [...peaks, ...(opts.extraPeriods ?? [])];
  const candidates = trial.map((P) => refineOrbit(e, P, single.jitter, { minPeriod, maxPeriod }));
  candidates.sort((a, b) => a.m2logl - b.m2logl);
  const best = candidates[0];
  const n = e.t.length;
  // single: 6 linear + jitter; orbit: 10 linear + P, e, tp + jitter.
  return { single, pgram, candidates, best, dBIC: deltaBIC(single, best, n) };
}

/**
 * BIC(single) - BIC(orbit). Single: 6 linear + jitter = 7 parameters; orbit: 10 linear + e, tp + jitter,
 * plus P when the period was searched for (14) rather than given (13).
 */
export function deltaBIC(single           , orbit           , n        , periodFree = true)         {
  return single.m2logl + 7 * Math.log(n) - (orbit.m2logl + (periodFree ? 14 : 13) * Math.log(n));
}

/** a0 / sigma(a0), propagating the Thiele-Innes covariance through campbell() numerically. */
export function a0Significance(fit          )         {
  const ti = [fit.x[6], fit.x[7], fit.x[8], fit.x[9]];
  const a = (v          ) => campbell(v[0], v[1], v[2], v[3]).a;
  const a0 = a(ti);
  const grad = ti.map((_, k) => {
    const h = 1e-6 * Math.max(1e-3, Math.abs(ti[k]));
    const up = [...ti], dn = [...ti];
    up[k] += h; dn[k] -= h;
    return (a(up) - a(dn)) / (2 * h);
  });
  let v = 0;
  const p = fit.x.length;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) v += grad[i] * grad[j] * fit.cov[(6 + i) * p + (6 + j)];
  return v > 0 ? a0 / Math.sqrt(v) : 0;
}

/** Observation baseline in days. */
export function baselineDays(e        )         {
  let lo = Infinity, hi = -Infinity;
  for (const t of e.t) { if (t < lo) lo = t; if (t > hi) hi = t; }
  return (hi - lo) * DAYS_PER_YEAR;
}

/** Model abscissa of the orbit part only, for plotting. */
export function orbitSignal(fit          , e        , i        )         {
  const [x, y] = orbitXY(e.t[i] * DAYS_PER_YEAR, fit.period, fit.ecc, fit.tp);
  const [A, B, F, G] = [fit.x[6], fit.x[7], fit.x[8], fit.x[9]];
  return e.sin[i] * (B * x + G * y) + e.cos[i] * (A * x + F * y);
}
