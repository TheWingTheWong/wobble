import { test } from "node:test";
import assert from "node:assert/strict";
import { classify, aliasOf, isClosed, RULES, type EsaSolution, type Ours } from "../src/classify.ts";

const ours = (period: number, extra: Partial<Ours> = {}): Ours => ({ period, periodError: 5, m2logl: 100, dBIC: 50, ...extra });
const esa = (period: number, extra: Partial<EsaSolution> = {}): EsaSolution => ({ period, periodError: 5, forcedM2logL: 100, forcedDBIC: 50, ...extra });

test("agree within 3 sigma or 5 percent", () => {
  assert.equal(classify(ours(500), [esa(510)]).klass, "agree");
  assert.equal(classify(ours(500, { periodError: 0.1 }), [esa(524, { periodError: 0.1 })]).klass, "agree"); // 5% floor
  assert.equal(classify(ours(1000, { periodError: 1 }), [esa(1100, { periodError: 1, forcedM2logL: 200 })]).klass, "different");
});

test("no orbit when neither the blind nor the forced fit is detected", () => {
  assert.equal(classify(ours(300, { dBIC: 3 }), [esa(800, { forcedDBIC: 4 })]).klass, "no-orbit");
  // detected only at ESA's period, and our blind search missed it
  assert.equal(classify(ours(300, { dBIC: 3, m2logl: 120 }), [esa(800, { forcedDBIC: 30, forcedM2logL: 100 })]).klass, "search-miss");
});

test("alias families", () => {
  assert.equal(aliasOf(1000, 1, 500, 1), "2P");
  assert.equal(aliasOf(250, 1, 500, 1), "P/2");
  const f = 1 / 500 + 1 / 365.25;
  assert.equal(aliasOf(1 / f, 1, 500, 1), "+1yr");
  const g = 1 / 300 - 1 / 365.25;
  assert.equal(aliasOf(1 / g, 10, 300, 1), "-1yr");
  const h = 1 / 900 + 1 / 62.97;
  assert.equal(aliasOf(1 / h, 0.1, 900, 2), "+precession");
  assert.equal(aliasOf(777, 1, 500, 1), undefined);
  assert.equal(classify(ours(1000, { periodError: 1 }), [esa(500, { periodError: 1 })]).klass, "alias");
});

test("search-miss, ambiguous and different are decided by the forced fit", () => {
  // ESA's period fits better than our best by more than the margin: our search failed
  assert.equal(classify(ours(400, { periodError: 1, m2logl: 100 }), [esa(900, { periodError: 1, forcedM2logL: 90 })]).klass, "search-miss");
  // within 10 of each other: the data cannot separate them
  assert.equal(classify(ours(400, { periodError: 1, m2logl: 100 }), [esa(900, { periodError: 1, forcedM2logL: 105 })]).klass, "ambiguous");
  assert.equal(classify(ours(400, { periodError: 1, m2logl: 100 }), [esa(900, { periodError: 1, forcedM2logL: 100 + RULES.ambiguousMargin })]).klass, "different");
});

test("best class over several ESA solutions wins; no period means trend", () => {
  const c = classify(ours(400, { periodError: 1 }), [esa(900, { periodError: 1, forcedM2logL: 300 }), esa(402, { periodError: 1 })]);
  assert.equal(c.klass, "agree");
  assert.equal(c.solution, 1);
  assert.equal(classify(ours(400), []).klass, "trend");
  assert.equal(classify(ours(400), [esa(NaN)]).klass, "trend");
});

test("closed means every ESA period below 0.8 of the baseline", () => {
  assert.equal(isClosed([500, 1500], 2000), true);
  assert.equal(isClosed([500, 1700], 2000), false);
  assert.equal(isClosed([], 2000), false);
});

test("an infinite or missing period error never widens the match", () => {
  assert.equal(classify(ours(5606, { periodError: Infinity, m2logl: 100 }), [esa(1322, { periodError: 50, forcedM2logL: 130 })]).klass, "different");
  assert.equal(classify(ours(5606, { periodError: NaN, m2logl: 100 }), [esa(1322, { periodError: NaN, forcedM2logL: 130 })]).klass, "different");
  assert.equal(classify(ours(1330, { periodError: Infinity }), [esa(1322, { periodError: 50 })]).klass, "agree");
});
