import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { parseEpochCsv, normalPoints, type Epochs } from "../src/epoch.ts";
import { fitSingle, periodogram, topPeaks, searchOrbit, fitFixedPeriod, orbitSignal, baselineDays } from "../src/fit.ts";
import { eccentricAnomaly, orbitXY, campbell, thieleInnes } from "../src/kepler.ts";
import { Normal } from "../src/lsq.ts";
import { mulberry32, gaussian } from "../src/random.ts";
import { DAYS_PER_YEAR } from "../src/epoch.ts";

// A real DR4 control star (G = 12.7) and its published gaia_source solution.
const FIXTURE = "2150422337640527360";
const DR4 = { parallax: 0.7312604372648275, parallax_error: 0.014572703, pmra: -2.1259228259623555, pmra_error: 0.00939903, pmdec: -14.305931201779387, pmdec_error: 0.009651485 };
const fixture = (): Epochs => parseEpochCsv(gunzipSync(readFileSync(new URL(`./fixtures/${FIXTURE}.csv.gz`, import.meta.url))).toString());

test("Kepler solver satisfies M = E - e sin E across the eccentricity range", () => {
  const rand = mulberry32(1);
  for (let k = 0; k < 20000; k++) {
    const m = rand() * 4 * Math.PI - 2 * Math.PI;
    const e = Math.min(0.999, rand() ** 0.5);
    const E = eccentricAnomaly(m, e);
    let mm = (E - e * Math.sin(E)) % (2 * Math.PI);
    let target = m % (2 * Math.PI);
    if (mm < 0) mm += 2 * Math.PI;
    if (target < 0) target += 2 * Math.PI;
    const d = Math.abs(mm - target);
    assert.ok(Math.min(d, 2 * Math.PI - d) < 1e-10, `m=${m} e=${e}`);
  }
});

test("circular orbit coordinates are a unit circle", () => {
  for (let t = 0; t < 100; t += 7) {
    const [x, y] = orbitXY(t, 50, 0, 3);
    assert.ok(Math.abs(Math.hypot(x, y) - 1) < 1e-12);
  }
});

test("Thiele-Innes <-> Campbell round trip", () => {
  const rand = mulberry32(2);
  for (let k = 0; k < 5000; k++) {
    const a = 0.01 + rand() * 5, inc = 0.01 + rand() * (Math.PI - 0.02);
    const omega = rand() * 2 * Math.PI, node = rand() * Math.PI;
    const [A, B, F, G] = thieleInnes(a, inc, omega, node);
    const c = campbell(A, B, F, G);
    assert.ok(Math.abs(c.a - a) < 1e-9 * a, "a");
    assert.ok(Math.abs(c.inc - inc) < 1e-6, "inc");
    const dw = Math.abs(((c.omega - omega + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
    assert.ok(dw < 1e-6, `omega ${c.omega} vs ${omega}`);
    assert.ok(Math.abs(c.node - node) < 1e-6, "node");
  }
});

test("weighted least squares matches a brute-force Gaussian elimination", () => {
  const rand = mulberry32(3);
  const p = 7, n = 60;
  const X = Array.from({ length: n }, () => Array.from({ length: p }, () => rand() * 2 - 1));
  const y = X.map(() => rand() * 10);
  const w = X.map(() => 0.1 + rand());
  const ne = new Normal(p);
  X.forEach((row, i) => ne.add(row, y[i], w[i]));
  const r = ne.solve(true);
  // Brute force: build N and b explicitly, solve by Gauss-Jordan.
  const N = Array.from({ length: p }, (_, i) => Array.from({ length: p + 1 }, (_, j) =>
    j < p ? X.reduce((s, row, k) => s + w[k] * row[i] * row[j], 0) : X.reduce((s, row, k) => s + w[k] * row[i] * y[k], 0)));
  for (let c = 0; c < p; c++) {
    const piv = N[c][c];
    for (let j = c; j <= p; j++) N[c][j] /= piv;
    for (let i = 0; i < p; i++) if (i !== c) { const f = N[i][c]; for (let j = c; j <= p; j++) N[i][j] -= f * N[c][j]; }
  }
  for (let i = 0; i < p; i++) assert.ok(Math.abs(r.x[i] - N[i][p]) < 1e-9 * (1 + Math.abs(N[i][p])));
  const chi2 = X.reduce((s, row, k) => { const m = row.reduce((a, v, j) => a + v * r.x[j], 0); return s + w[k] * (y[k] - m) ** 2; }, 0);
  assert.ok(Math.abs(r.chi2 - chi2) < 1e-6 * chi2);
});

test("parser reads the real fixture: AF CCDs only, times inside DR4's 66 months", () => {
  const e = fixture();
  assert.equal(e.sourceId, FIXTURE);
  assert.ok(e.t.length > 300);
  const span = baselineDays(e);
  assert.ok(span > 1800 && span < 2050, `span ${span}`);
  // DR4 covers 2014-07-25 .. 2020-01-20, i.e. about -2.94 .. +2.55 years from J2017.5.
  for (const t of e.t) assert.ok(t > -3.0 && t < 2.6);
  for (const s of e.sig) assert.ok(s > 0 && s < 50);
});

test("6-parameter fit reproduces the published DR4 astrometry of the fixture star", () => {
  const f = fitSingle(fixture());
  assert.ok(Math.abs(f.x[2] - DR4.parallax) < 0.1 * DR4.parallax_error, `plx ${f.x[2]}`);
  assert.ok(Math.abs(f.x[3] - DR4.pmra) < 0.1 * DR4.pmra_error, `pmra ${f.x[3]}`);
  assert.ok(Math.abs(f.x[4] - DR4.pmdec) < 0.1 * DR4.pmdec_error, `pmdec ${f.x[4]}`);
});

/** Replace the abscissae of e with single-star motion plus an orbit, optionally with noise. */
function inject(e: Epochs, orbit: { P: number; ecc: number; tp: number; ti: [number, number, number, number] }, noise = 0, seed = 5): Epochs {
  const g = gaussian(mulberry32(seed));
  const w = new Float64Array(e.t.length);
  const [A, B, F, G] = orbit.ti;
  for (let i = 0; i < w.length; i++) {
    const [x, y] = orbitXY(e.t[i] * DAYS_PER_YEAR, orbit.P, orbit.ecc, orbit.tp);
    const s = e.sin[i], c = e.cos[i], t = e.t[i];
    const single = 0.3 * s - 0.2 * c + 2.5 * e.fal[i] + 4 * s * t - 7 * c * t;
    w[i] = single + s * (B * x + G * y) + c * (A * x + F * y) + noise * e.sig[i] * g();
  }
  return { ...e, w };
}

test("noise-free injected orbit on a real scan pattern is recovered exactly", () => {
  const np = normalPoints(fixture());
  const truth = { P: 412.7, ecc: 0.37, tp: 120, ti: thieleInnes(0.8, 1.0, 2.0, 0.7) };
  const r = searchOrbit(inject(np, truth));
  assert.ok(Math.abs(r.best.period / truth.P - 1) < 1e-5, `P ${r.best.period}`);
  assert.ok(Math.abs(r.best.ecc - truth.ecc) < 1e-4, `e ${r.best.ecc}`);
  assert.ok(Math.abs(r.best.a0 - 0.8) < 1e-4, `a0 ${r.best.a0}`);
  assert.ok(Math.abs(r.best.x[2] - 2.5) < 1e-5, "parallax");
});

test("periodogram peaks at the injected period with realistic noise", () => {
  const np = normalPoints(fixture());
  const truth = { P: 233.0, ecc: 0.1, tp: 40, ti: thieleInnes(0.25, 0.6, 1.0, 2.0) };
  const e = inject(np, truth, 1, 9);
  const pg = periodogram(e);
  const top = pg.periods[topPeaks(pg.power, 1)[0]];
  assert.ok(Math.abs(top / truth.P - 1) < 0.02, `top peak ${top}`);
  const r = searchOrbit(e);
  assert.ok(Math.abs(r.best.period - truth.P) < 3 * r.best.periodError + 1, `P ${r.best.period} ± ${r.best.periodError}`);
  assert.ok(r.dBIC > 25);
  // Forced fit at the true period is as good as the blind best.
  const forced = fitFixedPeriod(e, truth.P, r.single.jitter);
  assert.ok(forced.m2logl - r.best.m2logl < 2);
  // orbitSignal reproduces the injected orbit at the fitted solution.
  let maxDiff = 0;
  for (let i = 0; i < e.t.length; i++) {
    const [x, y] = orbitXY(e.t[i] * DAYS_PER_YEAR, truth.P, truth.ecc, truth.tp);
    const [A, B, F, G] = truth.ti;
    const want = e.sin[i] * (B * x + G * y) + e.cos[i] * (A * x + F * y);
    maxDiff = Math.max(maxDiff, Math.abs(orbitSignal(r.best, e, i) - want));
  }
  assert.ok(maxDiff < 0.1, `orbit signal mismatch ${maxDiff}`);
});

test("a pure single star does not produce a significant orbit", () => {
  const np = normalPoints(fixture());
  const e = inject(np, { P: 100, ecc: 0, tp: 0, ti: [0, 0, 0, 0] }, 1, 11);
  assert.ok(searchOrbit(e).dBIC < 10);
});

test("analytic parallax factors reproduce the along-scan factors Gaia ships", async () => {
  const { parallaxFactors } = await import("../src/sky.ts");
  const e = fixture();
  let worst = 0;
  for (let i = 0; i < e.t.length; i++) {
    const [fa, fd] = parallaxFactors(e.t[i], e.ra0, e.dec0);
    worst = Math.max(worst, Math.abs(fa * e.sin[i] + fd * e.cos[i] - e.fal[i]));
  }
  assert.ok(worst < 0.02, `worst along-scan parallax factor error ${worst}`);
});

test("acceleration terms: an orbit on top of a quadratic trend is recovered only when the model has them", () => {
  const np = normalPoints(fixture());
  const truth = { P: 300, ecc: 0.2, tp: 50, ti: thieleInnes(0.4, 0.8, 1.0, 2.0) };
  const base = inject(np, truth, 1, 21);
  // add an acceleration of (0.6, -0.9) mas/yr^2
  const w = Float64Array.from(base.w, (v, i) => v + 0.5 * base.t[i] ** 2 * (0.6 * base.sin[i] - 0.9 * base.cos[i]));
  const withTrend = searchOrbit({ ...base, w, trend: 1 });
  assert.ok(Math.abs(withTrend.best.period - truth.P) < 3 * withTrend.best.periodError + 3, `P ${withTrend.best.period}`);
  assert.ok(Math.abs(withTrend.best.x[10] - 0.6) < 0.1 && Math.abs(withTrend.best.x[11] + 0.9) < 0.1, "acceleration recovered");
  const forced = fitFixedPeriod({ ...base, w, trend: 1 }, truth.P, withTrend.single.jitter);
  assert.ok(forced.m2logl - withTrend.best.m2logl < 2);
});

test("analyseStar compares each ESA solution within its own model family", async () => {
  const { analyseStar } = await import("../src/star.ts");
  const ccd = fixture();
  // Inject a clear 700-day orbit at CCD level.
  const [A, B, F, G] = thieleInnes(0.6, 1.1, 0.4, 1.3);
  const w = Float64Array.from(ccd.w, (v, i) => {
    const [x, y] = orbitXY(ccd.t[i] * DAYS_PER_YEAR, 700, 0.3, 100);
    return v + ccd.sin[i] * (B * x + G * y) + ccd.cos[i] * (A * x + F * y);
  });
  const r = analyseStar({ ...ccd, w }, [
    { solutionType: "Orbital", period: 700, periodError: 10 },
    { solutionType: "OrbitalAlternativeJerk", period: 1500, periodError: 100 },
  ]);
  assert.equal(r.klass.klass, "agree");
  assert.equal(r.klass.solution, 0);
  // The jerk terms must not leak into the plain-orbit forced fit.
  assert.ok(r.forcedDBIC[0] > 50, `forced ΔBIC at the true period ${r.forcedDBIC[0]}`);
  assert.equal(r.search.best.x.length, 10);
});
