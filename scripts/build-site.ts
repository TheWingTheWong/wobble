// Build the static explorer in site/:
//   - site/lib/*.js: the fitter from src/, type-stripped (the browser runs the same code as the pipeline)
//   - site/data/index.json: one compact row per star
//   - site/data/stars/<nn>.json: per-star detail, sharded by the last two digits of the source_id
//   node scripts/build-site.ts
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync, rmSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { parseCsv } from "./archive.ts";

mkdirSync("site/lib", { recursive: true });
for (const f of readdirSync("src").filter((f) => f.endsWith(".ts"))) {
  const js = stripTypeScriptTypes(readFileSync(`src/${f}`, "utf8")).replace(/(from\s+"\.\/[^"]+)\.ts"/g, '$1.js"');
  writeFileSync(`site/lib/${f.replace(/\.ts$/, ".js")}`, `// Generated from src/${f} by scripts/build-site.ts. Do not edit.\n${js}`);
}

const candidates = new Map(parseCsv(readFileSync("data/candidates.csv", "utf8")).map((r) => [r.source_id, r]));
const astro = new Map(parseCsv(readFileSync("data/esa_astrometry.csv", "utf8")).map((r) => [r.source_id, r]));
const ids = new Set(readFileSync("data/astro_ids.txt", "utf8").split(/\s+/).filter(Boolean));

/** Keep the maximum power in each of n bins evenly spaced in log period. */
function rebin(P: number[], power: number[], n: number) {
  const lo = Math.log(Math.min(...P)), hi = Math.log(Math.max(...P));
  const out = new Array(n).fill(0);
  P.forEach((p, i) => {
    const k = Math.min(n - 1, Math.floor(((Math.log(p) - lo) / (hi - lo)) * n));
    out[k] = Math.max(out[k], power[i]);
  });
  return { Pmin: +Math.exp(lo).toPrecision(5), Pmax: +Math.exp(hi).toPrecision(5), power: out.map((v) => +v.toPrecision(3)) };
}

const shards = new Map<string, Record<string, unknown>>();
const index: unknown[] = [];
for (const f of existsSync("data/cache") ? readdirSync("data/cache") : []) {
  const s = JSON.parse(readFileSync(`data/cache/${f}`, "utf8"));
  if (s.error || !ids.has(s.id)) continue;
  const c = candidates.get(s.id);
  const a = astro.get(s.id);
  const g = a ? +(+a.phot_g_mean_mag).toFixed(2) : null;
  const esaP = s.esa.map((x: { P: number }) => x.P).filter((p: number) => Number.isFinite(p));
  index.push([
    s.id, c?.gaia_candidate_id ?? "", c?.known_system ?? "", s.klass, s.alias, s.closed ? 1 : 0,
    esaP.length ? +esaP[0].toFixed(1) : null, +s.best.P.toFixed(1), +s.dBIC.toFixed(1), g,
    (c?.solution_type ?? "").split(";")[0], c?.origin ?? "",
  ]);
  // Slim the record for the browser: 200-bin periodogram, rounded normal points, no forced-fit vectors.
  const pg = rebin(s.pgram.P, s.pgram.power, 200);
  const slim = {
    ...s,
    pgram: pg,
    pts: s.pts.map((p: number[]) => [+p[0].toFixed(5), +p[1].toFixed(4), +p[2].toFixed(4), +p[3].toFixed(4), +p[4].toPrecision(3), +p[5].toFixed(3), +p[6].toPrecision(3)]),
    esa: s.esa.map((e: { forced: Record<string, unknown> | null }) => ({ ...e, forced: e.forced ? { dBIC: e.forced.dBIC, sig: e.forced.sig } : null })),
  };
  const key = s.id.slice(-6, -4); // the last digits of a source_id are not uniformly spread
  const shard = shards.get(key) ?? {};
  shard[s.id] = { ...slim, name: c?.known_system ?? "", cand: c?.gaia_candidate_id ?? "", origin: c?.origin ?? "", g, ra: a ? +a.ra : s.ra0, dec: a ? +a.dec : s.dec0 };
  shards.set(key, shard);
}
if (existsSync("site/data/stars")) rmSync("site/data/stars", { recursive: true });
mkdirSync("site/data/stars", { recursive: true });
for (const [k, v] of shards) writeFileSync(`site/data/stars/${k}.json`, JSON.stringify(v));
writeFileSync("site/data/index.json", JSON.stringify({
  columns: ["id", "cand", "name", "klass", "alias", "closed", "esaP", "P", "dBIC", "g", "type", "origin"],
  rows: index,
}));
for (const f of ["results/calibration.json", "results/summary.json"]) if (existsSync(f)) writeFileSync(`site/data/${f.split("/")[1]}`, readFileSync(f));
console.log(`site: ${index.length} stars in ${shards.size} shards`);
