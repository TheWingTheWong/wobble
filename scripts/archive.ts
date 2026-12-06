// Minimal client for the ESA Gaia Archive: synchronous ADQL queries and
// DataLink epoch-astrometry retrieval, with retries for the 503s the archive
// returns when its queues are full.

const TAP = "https://gea.esac.esa.int/tap-server/tap/sync";
const DATALINK = "https://gea.esac.esa.int/data-server/data";

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Errors the archive will repeat no matter how often we ask (bad ADQL, unknown ids). */
export class PermanentError extends Error {}

async function withRetry<T>(what: string, fn: () => Promise<T>, tries = 8): Promise<T> {
  let delay = 5_000;
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (err) {
      if (i >= tries || err instanceof PermanentError) throw err;
      console.error(`${what}: attempt ${i} failed (${(err as Error).message}); retrying in ${delay / 1000}s`);
      await sleep(delay + Math.random() * 1000);
      delay = Math.min(delay * 2, 300_000);
    }
  }
}

function looksLikeError(body: string): boolean {
  return body.startsWith("<html") || body.startsWith("<?xml") || body.includes("SERVICE ERROR");
}

/** Run an ADQL query and return the CSV body. */
export async function adql(query: string, timeoutMs = 600_000): Promise<string> {
  return withRetry("adql", async () => {
    const body = new URLSearchParams({ REQUEST: "doQuery", LANG: "ADQL", FORMAT: "csv", QUERY: query });
    const res = await fetch(TAP, { method: "POST", body, signal: AbortSignal.timeout(timeoutMs) });
    const text = await res.text();
    if (!res.ok || looksLikeError(text)) throw httpError(res.status, text);
    return text;
  });
}

function httpError(status: number, body: string): Error {
  const msg = `HTTP ${status}: ${body.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(-200)}`;
  return status === 400 || status === 404 ? new PermanentError(msg) : new Error(msg);
}

/** Fetch the DR4 epoch astrometry CSV for one source. */
export async function epochAstrometry(sourceId: string, timeoutMs = 180_000, tries = 6): Promise<string> {
  return withRetry(`epoch ${sourceId}`, async () => {
    const q = new URLSearchParams({
      RETRIEVAL_TYPE: "EPOCH_ASTROMETRY",
      ID: sourceId,
      RELEASE: "Gaia DR4",
      FORMAT: "csv",
      DATA_STRUCTURE: "DATAMODEL_STANDARD",
    });
    const res = await fetch(`${DATALINK}?${q}`, { signal: AbortSignal.timeout(timeoutMs) });
    const text = await res.text();
    if (!res.ok || looksLikeError(text)) throw httpError(res.status, text);
    if (!text.startsWith("solution_id")) throw new Error(`unexpected body: ${text.slice(0, 80)}`);
    // A response cut off mid-stream sometimes ends in an HTML error page; never keep a partial file.
    if (text.includes("<html") || text.includes("</html>")) throw new Error("truncated response with an HTML error tail");
    return text;
  }, tries);
}

/** Parse a simple CSV (quoted fields allowed, no embedded newlines). */
export function parseCsv(text: string): Record<string, string>[] {
  const lines = text.split("\n").filter((l) => l.length > 0 && !l.startsWith("#"));
  const header = splitCsvLine(lines[0]);
  return lines.slice(1).map((line) => {
    const cells = splitCsvLine(line);
    const row: Record<string, string> = {};
    header.forEach((h, i) => (row[h] = cells[i] ?? ""));
    return row;
  });
}

export function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; } else quoted = false;
      } else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { out.push(cur); cur = ""; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}
