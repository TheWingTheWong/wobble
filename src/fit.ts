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

import type { Epochs } from "./epoch.ts";
import { DAYS_PER_YEAR } from "./epoch.ts";
import { Normal } from "./lsq.ts";
import { orbitXY, campbell } from "./kepler.ts";

export const SINGLE_PARAMS = ["ra_offset", "dec_offset", "parallax", "pmra", "pmdec", "pseudocolour"] as const;
export const ORBIT_PARAMS = [...SINGLE_PARAMS, "A", "B", "F", "G"] as const;

/** Fill the 6 single-star design coefficients of observation i. */
function singleRow(e: Epochs, i: number, row: Float64Array): void {
  const s = e.sin[i], c = e.cos[i], t = e.t[i];
  row[0] = s; row[1] = c; row[2] = e.fal[i]; row[3] = s * t; row[4] = c * t; row[5] = e.cf[i];
}

function weights(e: Epochs, jitter: number): Float64Array {
  const w = new Float64Array(e.t.length);
  for (let i = 0; i < w.length; i++) w[i] = 1 / (e.sig[i] * e.sig[i] + jitter * jitter);
  return w;
}

/** -2 ln L for Gaussian errors with the given weights and chi2 (constant dropped). */
function minus2LogL(chi2: number, wt: Float64Array): number {
  let s = chi2;
  for (let i = 0; i < wt.length; i++) s -= Math.log(wt[i]);
  return s;
}

export interface LinearFit {
  x: Float64Array;
  cov: Float64Array;
  chi2: number;
  /** -2 ln L at the fitted jitter */
  m2logl: number;
  jitter: number;
  ok: boolean;
}

/** Solve the linear model whose design row is produced by fill(), at fixed jitter. */
function solveLinear(e: Epochs, p: number, fill: (i: number, row: Float64Array) => void, jitter: number, wantCov: boolean): LinearFit {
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
function solveWithJitter(e: Epochs, p: number, fill: (i: number, row: Float64Array) => void, wantCov: boolean, fixedJitter?: number): LinearFit {
  if (fixedJitter !== undefined) return solveLinear(e, p, fill, fixedJitter, wantCov);
  const at = (lj: number) => solveLinear(e, p, fill, lj < -9 ? 0 : Math.exp(lj), false);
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

export interface SingleFit extends LinearFit {
  kind: "single";
  residuals: Float64Array;
}

export function fitSingle(e: Epochs, opts: { jitter?: number } = {}): SingleFit {
  const fill = (i: number, row: Float64Array) => singleRow(e, i, row);
  const f = solveWithJitter(e, 6, fill, true, opts.jitter);
  const residuals = new Float64Array(e.t.length);
  const row = new Float64Array(6);
  for (let i = 0; i < e.t.length; i++) {
    fill(i, row);
    let m = 0;
    for (let k = 0; k < 6; k++) m += row[k] * f.x[k];
    residuals[i] = e.w[i] - m;
  }
  return { ...f, kind: "single", residuals };
}

/** Design row of the full orbit model at fixed (P, e, tp); times in days. */
function orbitFill(ep: Epochs, period: number, ecc: number, tp: number) {
  const n = ep.t.length;
  const X = new Float64Array(n), Y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const [x, y] = orbitXY(ep.t[i] * DAYS_PER_YEAR, period, ecc, tp);
    X[i] = x; Y[i] = y;
  }
  return (i: number, row: Float64Array) => {
    singleRow(ep, i, row);
    const s = ep.sin[i], c = ep.cos[i];
    row[6] = c * X[i]; // A
    row[7] = s * X[i]; // B
    row[8] = c * Y[i]; // F
    row[9] = s * Y[i]; // G
  };
}

export interface PeriodogramResult {
  periods: Float64Array;
  /** chi2 reduction relative to the single-star model at fixed noise */
  power: Float64Array;
  chi2Single: number;
}

/**
 * Circular-orbit periodogram. With e = 0 the orbit is a pure sinusoid and the
 * periastron phase is absorbed into the four linear amplitudes, so each trial
 * period is one 10-parameter linear solve. Noise is held at the single-star
 * jitter so powers are comparable across periods.
 */
export function periodogram(e: Epochs, opts: { minPeriod?: number; maxPeriod?: number; oversample?: number; jitter?: number } = {}): PeriodogramResult {
  const tDays = Array.from(e.t, (x) => x * DAYS_PER_YEAR);
  const span = Math.max(...tDays) - Math.min(...tDays);
  const minP = opts.minPeriod ?? 10;
  const maxP = opts.maxPeriod ?? 3 * span;
  const over = opts.oversample ?? 10;
  const df = 1 / (over * span);
  const jitter = opts.jitter ?? fitSingle(e).jitter;
  const wt = weights(e, jitter);
  // The 6x6 single-star block and its right-hand side are the same at every period.
  const base = new Normal(6);
  const row6 = new Float64Array(6);
  for (let i = 0; i < e.t.length; i++) {
    singleRow(e, i, row6);
    base.add(row6, e.w[i], wt[i]);
  }
  const chi2Single = base.solve().chi2;
  const freqs: number[] = [];
  for (let f = 1 / maxP; f <= 1 / minP; f += df) freqs.push(f);
  const periods = new Float64Array(freqs.length);
  const power = new Float64Array(freqs.length);
  const row = new Float64Array(10);
  freqs.forEach((f, k) => {
    const ne = new Normal(10);
    // Seed with the shared block, then add the orbit columns.
    for (let a = 0; a < 6; a++) for (let b = 0; b <= a; b++) ne.n[a * 10 + b] = base.n[a * 6 + b];
    for (let a = 0; a < 6; a++) ne.b[a] = base.b[a];
    ne.yy = base.yy;
    const w = 2 * Math.PI * f;
    for (let i = 0; i < e.t.length; i++) {
      singleRow(e, i, row);
      const cw = Math.cos(w * tDays[i]), sw = Math.sin(w * tDays[i]);
      const s = e.sin[i], c = e.cos[i];
      row[6] = c * cw; row[7] = s * cw; row[8] = c * sw; row[9] = s * sw;
      const wi = wt[i], yi = e.w[i];
      for (let a = 6; a < 10; a++) {
        const ra = row[a] * wi;
        ne.b[a] += ra * yi;
        for (let b = 0; b <= a; b++) ne.n[a * 10 + b] += ra * row[b];
      }
    }
    periods[k] = 1 / f;
    power[k] = chi2Single - ne.solve().chi2;
  });
  return { periods, power, chi2Single };
}

/** Indices of the highest local maxima, at least minSep apart in frequency index. */
export function topPeaks(power: Float64Array, count: number, minSep = 3): number[] {
  const idx: number[] = [];
  for (let i = 0; i < power.length; i++) {
    const l = i > 0 ? power[i - 1] : -Infinity, r = i < power.length - 1 ? power[i + 1] : -Infinity;
    if (power[i] >= l && power[i] >= r) idx.push(i);
  }
  idx.sort((a, b) => power[b] - power[a]);
  const out: number[] = [];
  for (const i of idx) {
    if (out.every((j) => Math.abs(i - j) >= minSep)) out.push(i);
    if (out.length >= count) break;
  }
  return out;
}

export interface OrbitFit extends LinearFit {
  kind: "orbit";
  period: number;
  ecc: number;
  tp: number;
  /** Campbell elements derived from the Thiele-Innes constants (mas, radians) */
  a0: number;
  inc: number;
  omega: number;
  node: number;
}

function orbitAt(e: Epochs, P: number, ecc: number, tp: number, jitter: number | undefined, wantCov: boolean): OrbitFit {
  const f = solveWithJitter(e, 10, orbitFill(e, P, ecc, tp), wantCov, jitter);
  const [A, B, F, G] = [f.x[6], f.x[7], f.x[8], f.x[9]];
  const c = campbell(A, B, F, G);
  return { ...f, kind: "orbit", period: P, ecc, tp, a0: c.a, inc: c.inc, omega: c.omega, node: c.node };
}

/** Nelder-Mead minimiser for small dimension. */
export function nelderMead(f: (x: number[]) => number, x0: number[], step: number[], iters = 300, tol = 1e-9): { x: number[]; fx: number } {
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
    const lerp = (a: number[], b: number[], t: number) => a.map((v, j) => v + t * (b[j] - v));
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
export function refineOrbit(e: Epochs, P0: number, jitter: number, opts: { eccGrid?: number[]; phases?: number } = {}): OrbitFit {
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
  const toEcc = (u: number) => 0.97 / (1 + Math.exp(-u));
  const fromEcc = (ecc: number) => Math.log(Math.max(ecc, 1e-3) / (0.97 - Math.max(ecc, 1e-3)));
  const obj = (x: number[]) => orbitAt(e, Math.exp(x[0]), toEcc(x[1]), x[2] * Math.exp(x[0]), jitter, false).chi2;
  const x0 = [Math.log(best.P), fromEcc(best.ecc), best.tp / best.P];
  const r = nelderMead(obj, x0, [0.02, 0.5, 0.08], 400);
  const r2 = nelderMead(obj, r.x, [0.005, 0.2, 0.02], 300);
  const P = Math.exp(r2.x[0]);
  const ecc = toEcc(r2.x[1]);
  let tp = r2.x[2] * P;
  tp = ((tp % P) + P) % P;
  return orbitAt(e, P, ecc, tp, undefined, true);
}

export interface SearchResult {
  single: SingleFit;
  pgram: PeriodogramResult;
  candidates: OrbitFit[];
  best: OrbitFit;
  /** BIC(single) - BIC(orbit); positive favours the orbit */
  dBIC: number;
}

/** Full blind search: single-star fit, circular periodogram, Keplerian refinement of the top peaks. */
export function searchOrbit(e: Epochs, opts: { peaks?: number; minPeriod?: number; maxPeriod?: number; extraPeriods?: number[] } = {}): SearchResult {
  const single = fitSingle(e);
  const pgram = periodogram(e, { jitter: single.jitter, minPeriod: opts.minPeriod, maxPeriod: opts.maxPeriod });
  const peaks = topPeaks(pgram.power, opts.peaks ?? 4).map((i) => pgram.periods[i]);
  const trial = [...peaks, ...(opts.extraPeriods ?? [])];
  const candidates = trial.map((P) => refineOrbit(e, P, single.jitter));
  candidates.sort((a, b) => a.m2logl - b.m2logl);
  const best = candidates[0];
  const n = e.t.length;
  // single: 6 linear + jitter; orbit: 10 linear + P, e, tp + jitter.
  const bicSingle = single.m2logl + 7 * Math.log(n);
  const bicOrbit = best.m2logl + 14 * Math.log(n);
  return { single, pgram, candidates, best, dBIC: bicSingle - bicOrbit };
}

/** Model abscissa of the orbit part only, for plotting. */
export function orbitSignal(fit: OrbitFit, e: Epochs, i: number): number {
  const [x, y] = orbitXY(e.t[i] * DAYS_PER_YEAR, fit.period, fit.ecc, fit.tp);
  const [A, B, F, G] = [fit.x[6], fit.x[7], fit.x[8], fit.x[9]];
  return e.sin[i] * (B * x + G * y) + e.cos[i] * (A * x + F * y);
}
