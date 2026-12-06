import { readFileSync, readdirSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { parseEpochCsv, normalPoints } from "../src/epoch.ts";
import { searchOrbit, fitSingle } from "../src/fit.ts";
import { parseCsv } from "../scripts/archive.ts";
const orbits = parseCsv(readFileSync("data/esa_orbits.csv", "utf8"));
const byId = new Map<string, Record<string,string>[]>();
for (const o of orbits) { const l = byId.get(o.source_id) ?? []; l.push(o); byId.set(o.source_id, l); }
const files = readdirSync("data/raw").filter(f => f.endsWith(".csv.gz")).slice(0, Number(process.argv[2] ?? 15));
for (const f of files) {
  const id = f.replace(".csv.gz", "");
  const esa = (byId.get(id) ?? []).filter(o => o.solution_type === "Orbital");
  if (!esa.length) continue;
  const raw = parseEpochCsv(gunzipSync(readFileSync(`data/raw/${f}`)).toString());
  const np = normalPoints(raw);
  const t0 = performance.now();
  const r = searchOrbit(np);
  const ms = performance.now() - t0;
  const o = esa[0];
  console.log(id, `n=${raw.t.length}/${np.t.length}`, `ESA P=${(+o.period).toFixed(1)}±${(+o.period_error).toFixed(1)} e=${(+o.eccentricity).toFixed(2)} sig=${(+o.significance).toFixed(1)} plx=${(+o.parallax).toFixed(3)}`,
    `| ours P=${r.best.period.toFixed(1)} e=${r.best.ecc.toFixed(2)} a0=${r.best.a0.toFixed(3)} plx=${r.best.x[2].toFixed(3)} jit=${r.best.jitter.toFixed(3)} dBIC=${r.dBIC.toFixed(1)}`, `${ms.toFixed(0)}ms`);
}
