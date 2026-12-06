// Resumable downloader for DR4 epoch astrometry.
//   node scripts/fetch-epochs.ts <ids.txt> [--jobs 4] [--out data/raw]
// Each source is stored gzipped as <out>/<source_id>.csv.gz; existing files are skipped,
// so the job can be killed and restarted at any point.
import { readFileSync, existsSync, mkdirSync, writeFileSync, renameSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { join } from "node:path";
import { epochAstrometry } from "./archive.ts";

const args = process.argv.slice(2);
const opt = (name: string, def: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : def;
};
const idsFile = args[0];
const jobs = Number(opt("--jobs", "4"));
const outDir = opt("--out", "data/raw");
mkdirSync(outDir, { recursive: true });

const ids = [...new Set(readFileSync(idsFile, "utf8").split(/\s+/).filter(Boolean))];
const todo = ids.filter((id) => !existsSync(join(outDir, `${id}.csv.gz`)) && !existsSync(join(outDir, `${id}.missing`)));
console.log(`${ids.length} ids, ${ids.length - todo.length} already done, ${todo.length} to fetch with ${jobs} jobs`);

let next = 0, done = 0, failed = 0;
const t0 = Date.now();
async function worker() {
  while (next < todo.length) {
    const id = todo[next++];
    try {
      const csv = await epochAstrometry(id);
      const tmp = join(outDir, `${id}.tmp`);
      writeFileSync(tmp, gzipSync(csv));
      renameSync(tmp, join(outDir, `${id}.csv.gz`));
      done++;
    } catch (err) {
      failed++;
      const msg = (err as Error).message;
      // A well-formed "no data" answer is permanent; anything else is retried on the next run.
      if (/no data|not found|No epoch/i.test(msg)) writeFileSync(join(outDir, `${id}.missing`), msg);
      console.error(`FAIL ${id}: ${msg.slice(0, 160)}`);
    }
    if ((done + failed) % 25 === 0) {
      const rate = (Date.now() - t0) / 1000 / (done + failed);
      console.log(`${new Date().toISOString().slice(11, 19)} done ${done} failed ${failed} of ${todo.length}, ${rate.toFixed(1)} s/source, eta ${(((todo.length - done - failed) * rate) / 3600).toFixed(1)} h`);
    }
  }
}
await Promise.all(Array.from({ length: jobs }, worker));
console.log(`finished: ${done} fetched, ${failed} failed`);
