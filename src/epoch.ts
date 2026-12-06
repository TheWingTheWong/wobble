// Gaia DR4 epoch astrometry: parsing the DataLink CSV into per-CCD along-scan
// observations, and averaging them into per-transit "normal points".
//
// Each row of the archive product is one field-of-view transit. Array-valued
// columns hold one value per CCD: index 0 is the sky mapper (SM), 1..9 are the
// astrometric field CCDs AF1..AF9. Following the DR4 documentation we use only
// the along-scan AF measurements that AGIS itself used.

/** Years from 2010.0 (TCB) to the DR4 reference epoch J2017.5. */
export const DR4_EPOCH_OFFSET_YR = 7.5;
const NS_PER_JULIAN_YEAR = 365.25 * 86400 * 1e9;
export const DAYS_PER_YEAR = 365.25;

/** Along-scan observations of one source. Times are barycentric years from J2017.5. */
export interface Epochs {
  sourceId: string;
  ra0: number;
  dec0: number;
  /** time, years from J2017.5 (TCB + barycentric correction) */
  t: Float64Array;
  /** sine and cosine of the scan position angle theta */
  sin: Float64Array;
  cos: Float64Array;
  /** along-scan parallax factor */
  fal: Float64Array;
  /** along-scan colour factor (design coefficient of the pseudocolour) */
  cf: Float64Array;
  /** along-scan abscissa relative to (ra0, dec0), mas */
  w: Float64Array;
  /** formal uncertainty of w, mas */
  sig: Float64Array;
  /** transit index each observation belongs to */
  transit: Int32Array;
  /**
   * Extra polynomial motion in every model: 0 none, 1 acceleration (t^2/2 terms), 2 acceleration + jerk
   * (t^3/6 terms). Used when ESA's solution for the star includes such terms, so that both sides compare
   * the same family of models.
   */
  trend?: number;
}

function parseTuple(cell: string): number[] {
  const s = cell.trim();
  if (s === "" || s === "null") return [];
  const inner = s.startsWith("(") || s.startsWith("[") ? s.slice(1, -1) : s;
  return inner.split(",").map((x) => {
    const v = x.trim();
    if (v === "true") return 1;
    if (v === "false") return 0;
    return v === "NaN" || v === "null" || v === "" ? NaN : Number(v);
  });
}

/** Split one CSV line where array cells are double-quoted "(a, b, c)". */
function splitRow(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    else if (ch === "," && !quoted) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

export interface ParseOptions {
  /** keep only observations AGIS used (default true) */
  agisOnly?: boolean;
}

export function parseEpochCsv(text: string, opts: ParseOptions = {}): Epochs {
  const agisOnly = opts.agisOnly ?? true;
  const lines = text.split("\n").filter((l) => l.length > 0 && !l.startsWith("#"));
  const head = splitRow(lines[0]);
  const col = (name: string) => {
    const i = head.indexOf(name);
    if (i < 0) throw new Error(`epoch CSV lacks column ${name}`);
    return i;
  };
  const c = {
    sid: col("source_id"), ra0: col("ra0"), dec0: col("dec0"), time: col("obs_time_tcb"),
    bary: col("obs_time_bary_corr"), theta: col("scan_pos_angle"), fal: col("parallax_factor_al"),
    cf: col("colour_factor_al"), w: col("centroid_pos_al"), sig: col("centroid_pos_error_al"),
    used: col("used_by_agis_al"),
  };
  const t: number[] = [], sn: number[] = [], cs: number[] = [], fal: number[] = [], cf: number[] = [];
  const w: number[] = [], sig: number[] = [], tr: number[] = [];
  let sourceId = "", ra0 = NaN, dec0 = NaN;
  lines.slice(1).forEach((line, k) => {
    const r = splitRow(line);
    sourceId = r[c.sid];
    ra0 = Number(r[c.ra0]);
    dec0 = Number(r[c.dec0]);
    const time = parseTuple(r[c.time]);
    const n = time.length;
    const expand = (cell: string) => {
      const v = parseTuple(cell);
      return v.length === 1 ? new Array(n).fill(v[0]) : v;
    };
    const bary = expand(r[c.bary]);
    const theta = expand(r[c.theta]);
    const pf = expand(r[c.fal]);
    const cfa = expand(r[c.cf]);
    const wa = expand(r[c.w]);
    const sa = expand(r[c.sig]);
    const ua = expand(r[c.used]);
    for (let j = 1; j < n; j++) {
      // j = 0 is the sky mapper, which the DR4 documentation says to ignore.
      if (!Number.isFinite(wa[j]) || !Number.isFinite(sa[j]) || !(sa[j] > 0)) continue;
      if (agisOnly && ua[j] !== 1) continue;
      t.push((time[j] + bary[j]) / NS_PER_JULIAN_YEAR - DR4_EPOCH_OFFSET_YR);
      const th = (theta[j] * Math.PI) / 180;
      sn.push(Math.sin(th));
      cs.push(Math.cos(th));
      fal.push(pf[j]);
      cf.push(Number.isFinite(cfa[j]) ? cfa[j] : 0);
      w.push(wa[j]);
      sig.push(sa[j]);
      tr.push(k);
    }
  });
  return {
    sourceId, ra0, dec0,
    t: Float64Array.from(t), sin: Float64Array.from(sn), cos: Float64Array.from(cs),
    fal: Float64Array.from(fal), cf: Float64Array.from(cf), w: Float64Array.from(w),
    sig: Float64Array.from(sig), transit: Int32Array.from(tr),
  };
}

export function size(e: Epochs): number {
  return e.t.length;
}

/** Select a subset of observations by index. */
export function subset(e: Epochs, keep: ArrayLike<number>): Epochs {
  const pick = <T extends Float64Array | Int32Array>(a: T): T => {
    const out = new (a.constructor as { new (n: number): T })(keep.length);
    for (let i = 0; i < keep.length; i++) out[i] = a[keep[i]];
    return out;
  };
  return {
    sourceId: e.sourceId, ra0: e.ra0, dec0: e.dec0, trend: e.trend,
    t: pick(e.t), sin: pick(e.sin), cos: pick(e.cos), fal: pick(e.fal), cf: pick(e.cf),
    w: pick(e.w), sig: pick(e.sig), transit: pick(e.transit),
  };
}

/**
 * Average the CCD observations of each transit into one normal point.
 * Within a transit (~40 s) the scan angle and parallax factor are constant to
 * far better than the measurement noise, and no orbit in the catalogue is short
 * enough to move the star measurably, so the weighted mean is a sufficient
 * statistic for every model wobble fits. The uncertainty of the normal point is
 * the larger of the propagated formal error and the observed CCD scatter.
 */
export function normalPoints(e: Epochs, residualOf?: (i: number) => number): Epochs {
  const groups = new Map<number, number[]>();
  for (let i = 0; i < e.t.length; i++) {
    const g = groups.get(e.transit[i]);
    if (g) g.push(i);
    else groups.set(e.transit[i], [i]);
  }
  const out = {
    t: [] as number[], sin: [] as number[], cos: [] as number[], fal: [] as number[], cf: [] as number[],
    w: [] as number[], sig: [] as number[], transit: [] as number[],
  };
  for (const [tr, idx] of groups) {
    let sw = 0, st = 0, ss = 0, sc = 0, sf = 0, scf = 0, swv = 0;
    for (const i of idx) {
      const wt = 1 / (e.sig[i] * e.sig[i]);
      sw += wt;
      st += wt * e.t[i]; ss += wt * e.sin[i]; sc += wt * e.cos[i];
      sf += wt * e.fal[i]; scf += wt * e.cf[i]; swv += wt * e.w[i];
    }
    const mean = swv / sw;
    let formal = Math.sqrt(1 / sw);
    if (idx.length >= 3) {
      // Scatter about the mean, using residuals if the caller removed a model first.
      let chi = 0;
      for (const i of idx) {
        const r = (residualOf ? residualOf(i) : e.w[i]) - (residualOf ? 0 : mean);
        chi += (r * r) / (e.sig[i] * e.sig[i]);
      }
      const red = chi / (idx.length - 1);
      if (red > 1) formal *= Math.sqrt(red);
    }
    out.t.push(st / sw); out.sin.push(ss / sw); out.cos.push(sc / sw);
    out.fal.push(sf / sw); out.cf.push(scf / sw); out.w.push(mean); out.sig.push(formal); out.transit.push(tr);
  }
  return {
    sourceId: e.sourceId, ra0: e.ra0, dec0: e.dec0, trend: e.trend,
    t: Float64Array.from(out.t), sin: Float64Array.from(out.sin), cos: Float64Array.from(out.cos),
    fal: Float64Array.from(out.fal), cf: Float64Array.from(out.cf), w: Float64Array.from(out.w),
    sig: Float64Array.from(out.sig), transit: Int32Array.from(out.transit),
  };
}
