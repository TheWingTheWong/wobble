"""Cross-check wobble's 6-parameter fit against ESA's own gaiasupdate package.

For every control star refit by bench/single.ts, run gaiasupdate (the DPAC
reference implementation of the DR4 source update) on the same epoch file and
compare parallax and proper motion with wobble's values, in units of the
published gaia_source uncertainties.

    pip install gaiasupdate   # numpy, scipy, pandas, astropy
    python bench/gaiasupdate_check.py
"""
import csv
import logging
import statistics
import warnings

import pandas as pd
from gaiasupdate.epoch_astrometry import GaiaSourceEpochAstrometryArchive

logging.disable(logging.WARNING)
warnings.simplefilter("ignore")

dr4 = {r["source_id"]: r for r in csv.DictReader(open("data/control_astrometry.csv"))}
ours = list(csv.DictReader(open("results/single.csv")))
rows, d_ours_gs, d_gs_dr4 = [], [[], [], []], [[], [], []]
for r in ours:
    sid = int(r["source_id"])
    df = pd.read_csv(f"data/raw/{sid}.csv.gz", comment="#")
    res = GaiaSourceEpochAstrometryArchive.from_dataframe(df, sid).compute_source_update(model="6p_constrained_colour")
    p = res["results"]["parameters"]
    s = dr4[r["source_id"]]
    sig = [float(s["parallax_error"]), float(s["pmra_error"]), float(s["pmdec_error"])]
    gs = [p[2], p[3], p[4]]
    wb = [float(r["plx"]), float(r["pmra"]), float(r["pmdec"])]
    pub = [float(s["parallax"]), float(s["pmra"]), float(s["pmdec"])]
    for k in range(3):
        d_ours_gs[k].append(abs(wb[k] - gs[k]) / sig[k])
        d_gs_dr4[k].append(abs(gs[k] - pub[k]) / sig[k])
    rows.append([r["source_id"], *[f"{x:.6f}" for x in gs]])

with open("results/gaiasupdate.csv", "w") as f:
    f.write("source_id,gs_parallax,gs_pmra,gs_pmdec\n" + "\n".join(",".join(r) for r in rows) + "\n")


def q(xs, p):
    xs = sorted(xs)
    return xs[min(len(xs) - 1, int(p * len(xs)))]


print(f"{len(rows)} control stars")
for name, d in (("wobble vs gaiasupdate", d_ours_gs), ("gaiasupdate vs gaia_source", d_gs_dr4)):
    print(name.ljust(28), "  ".join(f"{lab} median {q(x, .5):.3f}σ p95 {q(x, .95):.3f}σ" for lab, x in zip(("plx", "pmra", "pmdec"), d)))
