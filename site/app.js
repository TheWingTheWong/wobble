// wobble explorer. Plain ES modules, no build step beyond scripts/build-site.ts,
// which copies the pipeline's own fitter into lib/.
import { fitFixedPeriod, searchOrbit, orbitSignal, a0Significance } from "./lib/fit.js";
import { skyPosition } from "./lib/sky.js";
import { DAYS_PER_YEAR } from "./lib/epoch.js";

const $ = (id) => document.getElementById(id);
const CLASS_LABEL = {
  agree: "same period, within errors", alias: "alias of ESA's period", ambiguous: "data can't decide", different: "different period",
  "no-orbit": "no significant orbit", "search-miss": "our search missed it", trend: "no ESA period",
};
const CLASS_COLOR = { agree: "#3987e5", alias: "#199e70", ambiguous: "#c98500", different: "#9085e9", "search-miss": "#d95926", "no-orbit": "#6e7681", trend: "#3d444d" };
const FEATURED = "1064120689236346496";

let index = null;
let star = null; // current star record
let model = null; // current displayed fit { x, P, e, tp, jitter, label }
// URL options: ?still (no animation), ?t=0..1 (freeze at that fraction of the 66 months),
// ?mode=full|loop|orbit, ?embed (only the sky canvas; used to render the README animation)
const params = new URLSearchParams(location.search);
const FIXED_T = params.has("t") ? +params.get("t") : null;
let mode = params.get("mode") || "orbit";
let playing = !params.has("still");
if (params.has("embed")) document.body.classList.add("embed");
let t0Anim = performance.now();

// ---------- data ----------
const shardCache = new Map();
async function loadStar(id) {
  const key = id.slice(-6, -4);
  if (!shardCache.has(key)) shardCache.set(key, fetch(`data/stars/${key}.json`).then((r) => r.json()));
  const shard = await shardCache.get(key);
  return shard[id];
}

function epochsOf(s) {
  const n = s.pts.length;
  // The stored best fit is from the plain-orbit family if ESA has any plain solution, else from the trend family.
  const degs = s.esa.map((e) => (/Jerk/.test(e.type) ? 2 : /Acceleration/.test(e.type) ? 1 : 0));
  const trend = !degs.length || degs.includes(0) ? 0 : Math.min(...degs);
  const col = (k) => Float64Array.from(s.pts, (p) => p[k]);
  return { sourceId: s.id, ra0: s.ra0, dec0: s.dec0, t: col(0), sin: col(1), cos: col(2), fal: col(3), cf: col(4), w: col(5), sig: col(6), transit: Int32Array.from({ length: n }, (_, i) => i), trend };
}

function modelFromBest(s) {
  const b = s.best;
  return { x: b.x, P: b.P, e: b.e, tp: b.tp, jitter: b.jitter, label: "wobble blind fit" };
}

// ---------- star view ----------
async function showStar(id) {
  const s = await loadStar(id);
  if (!s) { $("star-title").textContent = `No data for ${id}`; return; }
  star = s;
  star.ep = epochsOf(s);
  model = modelFromBest(s);
  $("star-title").textContent = s.name ? `${s.name}` : s.cand || `Gaia DR4 ${s.id}`;
  $("star-sub").innerHTML = `<a href="https://gea.esac.esa.int/archive/" title="look it up in the Gaia Archive">Gaia DR4 ${s.id}</a>${s.cand ? " · " + s.cand : ""} · G = ${s.g ?? "?"} · ${s.nTransits} transits (${s.nCcd} CCD measurements) · ESA origin: ${s.origin || "?"}`;
  const badge = $("star-class");
  badge.className = `badge k-${s.klass}`;
  badge.textContent = CLASS_LABEL[s.klass] + (s.alias ? ` (${s.alias})` : "") + (s.closed ? "" : " · open orbit");
  $("period").value = s.best.P.toFixed(2);
  $("live-out").textContent = "";
  renderTable();
  drawFold();
  drawPgram();
  t0Anim = performance.now();
}

function renderTable() {
  const s = star, b = s.best;
  const fmt = (v, d = 2) => (v === null || v === undefined || !Number.isFinite(v) ? "–" : v.toFixed(d));
  // Enough decimals that the error is never shown as 0.0.
  const pm = (v, e, d = 1) => {
    if (!Number.isFinite(v)) return "–";
    const dd = Number.isFinite(e) && e > 0 ? Math.max(d, Math.min(4, 1 - Math.floor(Math.log10(e)))) : d;
    return `${fmt(v, dd)}${Number.isFinite(e) ? " ± " + fmt(e, dd) : ""}`;
  };
  const rows = [["", "wobble (blind)", ...s.esa.map((e, i) => `ESA ${e.type}${s.esa.length > 1 ? " #" + (i + 1) : ""}`)]];
  rows.push(["period (d)", pm(b.P, b.Perr), ...s.esa.map((e) => pm(e.P, e.Perr))]);
  rows.push(["eccentricity", fmt(b.e), ...s.esa.map((e) => fmt(e.e))]);
  rows.push(["a0 (mas)", fmt(b.a0, 3), ...s.esa.map((e) => fmt(e.a0, 3))]);
  rows.push(["ΔBIC vs single star (ESA columns: our fit at ESA's period)", fmt(s.dBIC, 1), ...s.esa.map((e) => (e.forced ? fmt(e.forced.dBIC, 1) : "–"))]);
  if (model.label !== "wobble blind fit") rows.push(["shown", model.label, ...s.esa.map(() => "")]);
  $("compare").innerHTML = rows.map((r, i) => `<tr>${r.map((c) => (i === 0 ? `<th>${c}</th>` : `<td>${c}</td>`)).join("")}</tr>`).join("");
}

// ---------- sky animation ----------
function skyModel() {
  const x = model.x;
  return { ra: star.ra, dec: star.dec, astro: [x[0], x[1], x[2], x[3], x[4]], orbit: { P: model.P, e: model.e, tp: model.tp, A: x[6], B: x[7], F: x[8], G: x[9] } };
}

function posFor(parts) {
  if (mode === "full") return [parts.linear[0] + parts.parallax[0] + parts.orbit[0], parts.linear[1] + parts.parallax[1] + parts.orbit[1]];
  if (mode === "loop") return [parts.parallax[0] + parts.orbit[0], parts.parallax[1] + parts.orbit[1]];
  return parts.orbit;
}

/** Along-scan contribution of acceleration/jerk terms (x[10..13]) when the fit has them. */
function trendAlong(i) {
  const e = star.ep, x = model.x, t = e.t[i];
  let v = 0;
  if (x.length > 10) v += 0.5 * t * t * (e.sin[i] * x[10] + e.cos[i] * x[11]);
  if (x.length > 12) v += (t * t * t / 6) * (e.sin[i] * x[12] + e.cos[i] * x[13]);
  return v;
}

/** Along-scan value of measurement i in the current frame (trend terms are always removed). */
function measuredAlong(i) {
  const e = star.ep, x = model.x;
  let v = e.w[i] - e.cf[i] * x[5] - trendAlong(i);
  if (mode !== "full") v -= e.sin[i] * (x[0] + x[3] * e.t[i]) + e.cos[i] * (x[1] + x[4] * e.t[i]);
  if (mode === "orbit") v -= x[2] * e.fal[i];
  return v;
}

let pathCache = null;
function computePath() {
  const e = star.ep, m = skyModel();
  const tmin = Math.min(...e.t), tmax = Math.max(...e.t);
  const pts = [];
  for (let k = 0; k <= 1500; k++) {
    const t = tmin + ((tmax - tmin) * k) / 1500;
    pts.push([t, ...posFor(skyPosition(m, t))]);
  }
  const xs = pts.map((p) => p[1]), ys = pts.map((p) => p[2]);
  let span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  // Measurements scatter around the path; make room for most of them.
  const along = Array.from(e.t, (_, i) => {
    const p = posFor(skyPosition(m, e.t[i]));
    return Math.abs(measuredAlong(i) - (e.sin[i] * p[0] + e.cos[i] * p[1]));
  }).sort((a, b) => a - b);
  span = Math.max(span, 2.5 * along[Math.floor(0.8 * along.length)] || 0.01, 1e-3);
  return { pts, tmin, tmax, cx: (Math.max(...xs) + Math.min(...xs)) / 2, cy: (Math.max(...ys) + Math.min(...ys)) / 2, span, key: `${star.id}|${mode}|${model.P}|${model.x[6]}` };
}

function niceScale(v) {
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

function drawSky(now) {
  const cv = $("sky"), g = cv.getContext("2d");
  const W = cv.width, H = cv.height;
  g.clearRect(0, 0, W, H);
  if (!star) return;
  const key = `${star.id}|${mode}|${model.P}|${model.x[6]}`;
  if (!pathCache || pathCache.key !== key) pathCache = computePath();
  const P = pathCache, e = star.ep;
  const scale = (0.78 * Math.min(W, H)) / P.span;
  const X = (x) => W / 2 - (x - P.cx) * scale; // east to the left
  const Y = (y) => H / 2 - (y - P.cy) * scale;
  const dur = 14000;
  const frac = FIXED_T !== null ? FIXED_T : playing ? ((now - t0Anim) % dur) / dur : 1;
  const tNow = P.tmin + frac * (P.tmax - P.tmin);

  // measurement lines: each is the set of sky positions consistent with one along-scan measurement,
  // drawn as a short segment centred on the point nearest to the model position at that time
  const half = 0.12 * P.span;
  const m = skyModel();
  for (let i = 0; i < e.t.length; i++) {
    if (e.t[i] > tNow) continue;
    const v = measuredAlong(i);
    const s = e.sin[i], c = e.cos[i];
    const p = posFor(skyPosition(m, e.t[i]));
    const off = v - (s * p[0] + c * p[1]);
    const mx = p[0] + off * s, my = p[1] + off * c; // in (east, north)
    const age = (tNow - e.t[i]) * 365.25;
    const alpha = playing ? Math.max(0.16, 1 - age / 60) : 0.35;
    g.strokeStyle = `rgba(210,168,255,${alpha})`;
    g.lineWidth = age < 20 && playing ? 2 : 1;
    g.beginPath();
    g.moveTo(X(mx - half * c), Y(my + half * s));
    g.lineTo(X(mx + half * c), Y(my - half * s));
    g.stroke();
  }
  // full model path, faint
  g.strokeStyle = "rgba(88,166,255,0.25)";
  g.lineWidth = 1.5;
  g.beginPath();
  P.pts.forEach((p, k) => (k ? g.lineTo(X(p[1]), Y(p[2])) : g.moveTo(X(p[1]), Y(p[2]))));
  g.stroke();
  // path so far, bright
  g.strokeStyle = "#58a6ff";
  g.lineWidth = 2.5;
  g.beginPath();
  let last = P.pts[0];
  for (const p of P.pts) {
    if (p[0] > tNow) break;
    p === P.pts[0] ? g.moveTo(X(p[1]), Y(p[2])) : g.lineTo(X(p[1]), Y(p[2]));
    last = p;
  }
  g.stroke();
  const cur = posFor(skyPosition(skyModel(), tNow));
  g.fillStyle = "#fff";
  g.beginPath();
  g.arc(X(cur[0]), Y(cur[1]), 6, 0, 2 * Math.PI);
  g.fill();
  // scale bar, compass, clock
  const bar = niceScale(P.span / 5);
  g.fillStyle = g.strokeStyle = "#c9d1d9";
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(20, H - 22); g.lineTo(20 + bar * scale, H - 22); g.stroke();
  g.font = "12px ui-monospace, Menlo, monospace";
  g.fillText(bar >= 1 ? `${bar} mas` : `${(bar * 1000).toFixed(0)} µas`, 20, H - 30);
  g.fillText("N", W - 30, 22); g.fillText("E", W - 58, 48);
  g.beginPath(); g.moveTo(W - 26, 48); g.lineTo(W - 26, 28); g.moveTo(W - 26, 48); g.lineTo(W - 46, 48); g.stroke();
  const date = 2017.5 + tNow;
  if (document.body.classList.contains("embed")) {
    const what = mode === "orbit" ? "the orbit alone" : mode === "loop" ? "proper motion removed: parallax + orbit" : "the star's full path on the sky";
    g.fillStyle = "#e6edf3";
    g.font = "600 15px ui-sans-serif, -apple-system, Helvetica, sans-serif";
    g.fillText(what, 18, 28);
    g.font = "12px ui-monospace, Menlo, monospace";
    g.fillStyle = "#8b949e";
    g.fillText(`${star.cand || "Gaia DR4 " + star.id} · ${date.toFixed(2)} · lines: Gaia's 1-D measurements`, 18, 48);
  }
  $("clock").textContent = `${date.toFixed(2)} · ${mode === "orbit" ? "orbit only" : mode === "loop" ? "parallax + orbit" : "full motion"} · P = ${model.P.toFixed(1)} d`;
  void last;
}

function frame(now) {
  drawSky(now);
  requestAnimationFrame(frame);
}

// ---------- folded residuals ----------
function drawFold() {
  const cv = $("fold"), g = cv.getContext("2d");
  const W = cv.width, H = cv.height, pad = 34;
  g.clearRect(0, 0, W, H);
  const e = star.ep, x = model.x;
  const fit = { period: model.P, ecc: model.e, tp: model.tp, x };
  const rows = Array.from(e.t, (_, i) => {
    const single = e.sin[i] * (x[0] + x[3] * e.t[i]) + e.cos[i] * (x[1] + x[4] * e.t[i]) + x[2] * e.fal[i] + e.cf[i] * x[5] + trendAlong(i);
    let ph = ((e.t[i] * DAYS_PER_YEAR - model.tp) / model.P) % 1;
    if (ph < 0) ph += 1;
    return { ph, y: e.w[i] - single, m: orbitSignal(fit, e, i), s: Math.hypot(e.sig[i], model.jitter) };
  });
  const ys = rows.map((r) => r.y).sort((a, b) => a - b);
  const lo = Math.min(ys[Math.floor(0.03 * ys.length)], ...rows.map((r) => r.m)), hi = Math.max(ys[Math.floor(0.97 * ys.length)], ...rows.map((r) => r.m));
  const span = (hi - lo) * 1.3 || 1, mid = (hi + lo) / 2;
  const X = (p) => pad + p * (W - pad - 10);
  const Y = (v) => H / 2 - ((v - mid) / span) * (H - 30);
  g.strokeStyle = "#2a313c"; g.beginPath(); g.moveTo(pad, Y(0)); g.lineTo(W - 10, Y(0)); g.stroke();
  for (const r of rows) {
    g.strokeStyle = "rgba(210,168,255,0.35)";
    g.beginPath(); g.moveTo(X(r.ph), Y(r.y - r.s)); g.lineTo(X(r.ph), Y(r.y + r.s)); g.stroke();
    g.fillStyle = "#d2a8ff"; g.beginPath(); g.arc(X(r.ph), Y(r.y), 2.5, 0, 2 * Math.PI); g.fill();
    g.strokeStyle = "#58a6ff"; g.beginPath(); g.arc(X(r.ph), Y(r.m), 3.5, 0, 2 * Math.PI); g.stroke();
  }
  g.fillStyle = "#8b949e"; g.font = "11px ui-monospace, Menlo, monospace";
  g.fillText(`${(mid + span / 2).toFixed(2)} mas`, 2, 12);
  g.fillText(`${(mid - span / 2).toFixed(2)}`, 2, H - 4);
  g.fillText("orbital phase →", W - 110, H - 4);
}

// ---------- periodogram ----------
let pgGeom = null;
function drawPgram() {
  const cv = $("pgram"), g = cv.getContext("2d");
  const W = cv.width, H = cv.height, pad = 12;
  g.clearRect(0, 0, W, H);
  const { Pmin, Pmax, power } = star.pgram;
  const P = power.map((_, k) => Math.exp(Math.log(Pmin) + ((k + 0.5) / power.length) * (Math.log(Pmax) - Math.log(Pmin))));
  const lmin = Math.log10(Math.min(...P)), lmax = Math.log10(Math.max(...P));
  const pmax = Math.max(...power, 1);
  const X = (p) => pad + ((Math.log10(p) - lmin) / (lmax - lmin)) * (W - 2 * pad);
  const Y = (v) => H - 22 - (Math.max(0, v) / pmax) * (H - 40);
  pgGeom = { lmin, lmax, pad, W };
  g.strokeStyle = "#8b949e"; g.lineWidth = 1; g.beginPath();
  P.forEach((p, k) => (k ? g.lineTo(X(p), Y(power[k])) : g.moveTo(X(p), Y(power[k]))));
  g.stroke();
  g.fillStyle = "#8b949e"; g.font = "11px ui-monospace, Menlo, monospace";
  for (const tick of [10, 30, 100, 300, 1000, 3000]) {
    if (Math.log10(tick) < lmin || Math.log10(tick) > lmax) continue;
    g.fillText(`${tick}`, X(tick) - 8, H - 6);
  }
  const tri = (x, y, up, color) => { g.fillStyle = color; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 6, y + (up ? 10 : -10)); g.lineTo(x + 6, y + (up ? 10 : -10)); g.fill(); };
  for (const e of star.esa) if (Number.isFinite(e.P) && e.P > 0) tri(X(Math.min(Math.max(e.P, 10 ** lmin), 10 ** lmax)), 14, false, "#f78166");
  tri(X(model.P), H - 34, true, "#58a6ff");
}

// ---------- live fitting ----------
function setModel(fit, label) {
  model = { x: Array.from(fit.x), P: fit.period, e: fit.ecc, tp: fit.tp, jitter: fit.jitter, label };
  renderTable(); drawFold(); drawPgram();
}

function fitAt(P) {
  if (!(P >= 5)) return;
  const t = performance.now();
  const f = fitFixedPeriod(star.ep, P, star.single.jitter);
  const ms = performance.now() - t;
  const d = f.m2logl - star.best.m2logl;
  $("live-out").textContent = `P = ${P.toFixed(2)} d: e = ${f.ecc.toFixed(2)}, a0 = ${f.a0.toFixed(3)} mas (${a0Significance(f).toFixed(1)}σ), -2lnL ${d >= 0 ? "+" : ""}${d.toFixed(1)} vs the blind best · ${ms.toFixed(0)} ms in your browser`;
  setModel(f, `your fit at ${P.toFixed(1)} d`);
}

$("fitp").onclick = () => fitAt(+$("period").value);
$("period").onkeydown = (ev) => { if (ev.key === "Enter") fitAt(+$("period").value); };
$("blind").onclick = () => {
  $("live-out").textContent = "searching…";
  setTimeout(() => {
    const t = performance.now();
    const r = searchOrbit(star.ep);
    $("live-out").textContent = `blind search in your browser: P = ${r.best.period.toFixed(2)} ± ${r.best.periodError.toFixed(2)} d, e = ${r.best.ecc.toFixed(2)}, ΔBIC = ${r.dBIC.toFixed(1)} · ${(performance.now() - t).toFixed(0)} ms`;
    $("period").value = r.best.period.toFixed(2);
    setModel(r.best, "browser blind search");
  }, 20);
};
$("pgram").onclick = (ev) => {
  if (!pgGeom) return;
  const rect = ev.target.getBoundingClientRect();
  const x = ((ev.clientX - rect.left) * ev.target.width) / rect.width;
  const P = 10 ** (pgGeom.lmin + ((x - pgGeom.pad) / (pgGeom.W - 2 * pgGeom.pad)) * (pgGeom.lmax - pgGeom.lmin));
  $("period").value = P.toFixed(2);
  fitAt(P);
};
document.querySelectorAll(".seg button").forEach((b) => (b.onclick = () => {
  mode = b.dataset.mode;
  document.querySelectorAll(".seg button").forEach((o) => o.classList.toggle("on", o === b));
}));
document.querySelectorAll(".seg button").forEach((o) => o.classList.toggle("on", o.dataset.mode === mode));
$("play").onclick = () => { playing = !playing; $("play").textContent = playing ? "Pause" : "Play"; t0Anim = performance.now(); };

// ---------- summary and catalogue ----------
// Verdict colours: validated categorical order (blue, aqua, yellow, violet, orange) with a lighter tint of
// the same hue for the "weaker" half of a split, and neutral gray for no orbit.
const VERDICT_COLOR = {
  same5: "#3987e5", sameErr: "#8fb9ef", unconstrained: "#c6dcf6", alias: "#199e70", ambiguous: "#c98500",
  differentGood: "#9085e9", unsupported: "#c4bdf4", miss: "#d95926", none: "#6e7681",
};

function renderSummary() {
  const c = window.calibration;
  if (!c) { $("bars").textContent = "calibration.json missing"; return; }
  const labels = Object.fromEntries(c.verdicts);
  const bar = (label, fr, n) => `<div class="row"><div>${label} <span class="sub">n = ${n.toLocaleString()}</span></div><div class="bar">${c.verdicts
    .filter(([k]) => fr[k] > 0)
    .map(([k]) => `<span title="${labels[k]}: ${(100 * fr[k]).toFixed(1)}%" style="width:${100 * fr[k]}%;background:${VERDICT_COLOR[k]}">${fr[k] > 0.08 ? `${(100 * fr[k]).toFixed(0)}%` : ""}</span>`)
    .join("")}</div></div>`;
  let html = "<h3>Closed orbits (every ESA period shorter than 0.8 of the baseline)</h3>";
  html += bar("Gaia DR4 candidates, refit by wobble", c.closed.observed, c.closed.n);
  html += bar("ESA's own orbits injected into matched stars", c.closed.expectedAll, c.closed.nAll);
  html += bar("…only injections wobble sees at a0/σ &gt; 5", c.closed.expectedSelected, c.closed.nSelected);
  html += "<h3>Open orbits</h3>";
  html += bar("Gaia DR4 candidates, refit by wobble", c.open.observed, c.open.n);
  html += bar("ESA's own orbits injected into matched stars", c.open.expectedAll, c.open.nAll);
  html += `<div class="legend">${c.verdicts.map(([k, l]) => `<span><i style="background:${VERDICT_COLOR[k]}"></i>${l}</span>`).join("")}</div>`;
  $("bars").innerHTML = html;
  $("summary-note").textContent = `${index.rows.length.toLocaleString()} stars refit. The two injection rows bracket what correct orbits would give: all injections, and only those strong enough for wobble to see (a proxy for ESA's significance cut that favours detection). Open orbits cover less than one period, so "period" there mostly measures curvature.`;
}

function renderList() {
  const q = $("q").value.trim().toLowerCase(), fc = $("fclass").value, fo = $("fclosed").value;
  const sel = [...index.rows].sort((a, b) => b[8] - a[8]).filter((r) => (!q || r[0].includes(q) || r[1].toLowerCase().includes(q) || r[2].toLowerCase().includes(q)) && (!fc || r[3] === fc) && (fo === "" || String(r[5]) === fo));
  $("count").textContent = `${sel.length.toLocaleString()} stars${sel.length > 300 ? ", first 300 shown" : ""}`;
  $("list").querySelector("thead").innerHTML = "<tr><th>star</th><th>G</th><th>ESA P (d)</th><th>wobble P (d)</th><th>ΔBIC</th><th>class</th></tr>";
  $("list").querySelector("tbody").innerHTML = sel.slice(0, 300).map((r) =>
    `<tr data-id="${r[0]}"><td>${r[2] || r[1] || r[0]}<div class="sub mono">${r[0]}</div></td><td>${r[9] ?? ""}</td><td>${r[6] ?? "–"}</td><td>${r[7]}</td><td>${r[8]}</td><td class="k"><span class="badge k-${r[3]}">${CLASS_LABEL[r[3]]}</span></td></tr>`).join("");
}

async function init() {
  index = await (await fetch("data/index.json")).json();
  try { window.calibration = await (await fetch("data/calibration.json")).json(); } catch { window.calibration = null; }
  for (const k of Object.keys(CLASS_LABEL)) $("fclass").insertAdjacentHTML("beforeend", `<option value="${k}">${CLASS_LABEL[k]}</option>`);
  $("q").oninput = $("fclass").onchange = $("fclosed").onchange = renderList;
  $("list").onclick = (ev) => {
    const tr = ev.target.closest("tr[data-id]");
    if (tr) { location.hash = tr.dataset.id; window.scrollTo({ top: 0, behavior: "smooth" }); }
  };
  $("random").onclick = () => {
    const r = index.rows[Math.floor(Math.random() * index.rows.length)];
    location.hash = r[0];
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  renderSummary();
  renderList();
  const fromHash = () => showStar(location.hash.slice(1) || (index.rows.some((r) => r[0] === FEATURED) ? FEATURED : index.rows[0][0]));
  window.onhashchange = fromHash;
  await fromHash();
  requestAnimationFrame(frame);
}
init();
