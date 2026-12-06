// Generated from src/epoch.ts by scripts/build-site.ts. Do not edit.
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
                         
                   
              
               
                                                                
                  
                                                         
                    
                    
                                   
                    
                                                                          
                   
                                                         
                  
                                     
                    
                                                  
                      
     
                                                                                                        
                                                                                                         
                               
     
                 
 

function parseTuple(cell        )           {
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
function splitRow(line        )           {
  const out           = [];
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

                               
                                                        
                     
 

export function parseEpochCsv(text        , opts               = {})         {
  const agisOnly = opts.agisOnly ?? true;
  const lines = text.split("\n").filter((l) => l.length > 0 && !l.startsWith("#"));
  const head = splitRow(lines[0]);
  const col = (name        ) => {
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
  const t           = [], sn           = [], cs           = [], fal           = [], cf           = [];
  const w           = [], sig           = [], tr           = [];
  let sourceId = "", ra0 = NaN, dec0 = NaN;
  lines.slice(1).forEach((line, k) => {
    const r = splitRow(line);
    sourceId = r[c.sid];
    ra0 = Number(r[c.ra0]);
    dec0 = Number(r[c.dec0]);
    const time = parseTuple(r[c.time]);
    const n = time.length;
    const expand = (cell        ) => {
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

export function size(e        )         {
  return e.t.length;
}

/** Select a subset of observations by index. */
export function subset(e        , keep                   )         {
  const pick =                                      (a   )    => {
    const out = new (a.constructor                          )(keep.length);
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
export function normalPoints(e        , residualOf                        )         {
  const groups = new Map                  ();
  for (let i = 0; i < e.t.length; i++) {
    const g = groups.get(e.transit[i]);
    if (g) g.push(i);
    else groups.set(e.transit[i], [i]);
  }
  const out = {
    t: []            , sin: []            , cos: []            , fal: []            , cf: []            ,
    w: []            , sig: []            , transit: []            ,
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
