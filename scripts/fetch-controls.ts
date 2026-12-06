// Pick matched control stars: for a random sample of candidates, one ordinary
// single star in the same HEALPix level-7 pixel (~0.46 deg, so a near-identical
// scan pattern), within 0.25 mag in G, with RUWE < 1.1 and a plain single-star
// astrometric solution.
//   node scripts/fetch-controls.ts [count=1000]
// Writes data/controls.csv (control -> candidate it is matched to) and data/control_ids.txt.
import { readFileSync, writeFileSync } from "node:fs";
import { adql, parseCsv } from "./archive.ts";
import { mulberry32 } from "../src/random.ts";

const want = Number(process.argv[2] ?? 1000);
const astro = parseCsv(readFileSync("data/esa_astrometry.csv", "utf8"));
const astroIds = new Set(readFileSync("data/astro_ids.txt", "utf8").split(/\s+/).filter(Boolean));
const allCandidates = new Set(parseCsv(readFileSync("data/candidates.csv", "utf8")).map((r) => r.source_id));
const pool = astro.filter((r) => astroIds.has(r.source_id) && r.phot_g_mean_mag !== "");

// Deterministic shuffle so the control sample is reproducible.
const rand = mulberry32(20261206);
for (let i = pool.length - 1; i > 0; i--) {
  const j = Math.floor(rand() * (i + 1));
  [pool[i], pool[j]] = [pool[j], pool[i]];
}

const SHIFT = 35n + 10n; // source_id >> 35 is the HEALPix level-12 index; >> 10 more gives level 7
const out: string[] = ["control_id,cand_id,phot_g_mean_mag,cand_g,ruwe,astrometry_origin"];
const used = new Set<string>();
const BATCH = 20;
let picked = 0;
for (let k = 0; k < pool.length && picked < want; k += BATCH) {
  const batch = pool.slice(k, k + BATCH);
  const cond = batch.map((c) => {
    const lo = (BigInt(c.source_id) >> SHIFT) << SHIFT;
    const hi = lo + (1n << SHIFT) - 1n;
    const g = Number(c.phot_g_mean_mag);
    return `(source_id BETWEEN ${lo} AND ${hi} AND phot_g_mean_mag BETWEEN ${(g - 0.25).toFixed(3)} AND ${(g + 0.25).toFixed(3)})`;
  });
  const csv = await adql(
    `SELECT source_id, phot_g_mean_mag, ruwe, astrometry_origin FROM gaiadr4.gaia_source WHERE ruwe < 1.1 AND (${cond.join(" OR ")})`,
  );
  const rows = parseCsv(csv).filter((r) => !allCandidates.has(r.source_id) && !used.has(r.source_id));
  for (const c of batch) {
    if (picked >= want) break;
    const lo = (BigInt(c.source_id) >> SHIFT) << SHIFT;
    const g = Number(c.phot_g_mean_mag);
    const match = rows
      .filter((r) => ((BigInt(r.source_id) >> SHIFT) << SHIFT) === lo && Math.abs(Number(r.phot_g_mean_mag) - g) < 0.25)
      .sort((a, b) => Math.abs(Number(a.phot_g_mean_mag) - g) - Math.abs(Number(b.phot_g_mean_mag) - g))[0];
    if (!match) continue;
    used.add(match.source_id);
    out.push([match.source_id, c.source_id, match.phot_g_mean_mag, c.phot_g_mean_mag, match.ruwe, match.astrometry_origin].join(","));
    picked++;
  }
  console.log(`${k + batch.length} candidates scanned, ${picked} controls`);
}
writeFileSync("data/controls.csv", out.join("\n") + "\n");
writeFileSync("data/control_ids.txt", out.slice(1).map((l) => l.split(",")[0]).join("\n") + "\n");
