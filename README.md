# wobble

**Gaia DR4 (2 December 2026) lists 8,218 stars whose tiny wobble on the sky is ESA's evidence for
an unseen planet or brown dwarf. ESA fitted those orbits with its own pipeline. wobble refits every
one from the DR4 epoch astrometry, the individual along-scan measurements released for the first
time, with independent code and a blind period search: same data, different code, no ESA prior.
⟨HEADLINE NUMBERS⟩**

![Gaia-ASOI-01490 as Gaia measured it: the full path, then with proper motion removed, then the orbit alone](assets/wobble.gif)

*Gaia-ASOI-01490 (G = 7.6): 174 transits over 66 months. Each line is one Gaia measurement. Gaia
measures a star's position only along its scan direction, so a measurement says "the star is
somewhere on this line". Remove the 50 mas of proper motion and the 5 mas parallax loop, and what
is left is a 0.58 mas orbit with a 1,409-day period that ESA and wobble agree on to 0.2 days.*

**[Explore all 8,218 stars](https://thewingthewong.github.io/wobble/)** · [results/fits.csv](results/fits.csv) ·
`node wobble.ts <any DR4 source_id>`

⟨RESULTS⟩

## What it does

For every star in ESA's `gaiadr4.gaia_exoplanet_candidates` table that has an astrometric orbit
(8,218 of the 9,595 rows; the rest are transit or spectroscopic candidates), wobble

1. downloads the star's DR4 epoch astrometry from the Gaia Archive (DataLink `EPOCH_ASTROMETRY`,
   one 50 to 400 KB CSV per star, no account needed) and keeps the along-scan measurements of the
   nine astrometric-field CCDs that ESA's own solution used;
2. fits the standard single-star model (position, parallax, proper motion, pseudocolour) plus
   an excess-noise term by maximum likelihood;
3. runs a **blind** orbit search over periods from 5 days to three times the observing baseline,
   with no knowledge of ESA's answer: a circular-orbit periodogram, then a full Keplerian fit
   started from each of the four best peaks;
4. separately fits an orbit **at each of ESA's published periods** (the forced fit), so a
   disagreement can be told apart from a failure of wobble's own search;
5. classifies the star with rules fixed in [`src/classify.ts`](src/classify.ts) before the catalogue
   run (below);
6. repeats steps 2 to 5 on ⟨N_INJ⟩ synthetic stars made by adding ESA's own fitted orbits to the
   real measurements of 1,000 ordinary single stars, each matched to a candidate in sky position
   (the same ~0.5° HEALPix pixel, so the same scan pattern) and brightness (within 0.25 mag). That
   gives the disagreement you would expect if every ESA orbit were exactly right.

The fitter is about 600 lines of dependency-free TypeScript. The same files run in Node for the
catalogue and in the browser for the [explorer](https://thewingthewong.github.io/wobble/), where you
can refit any star at any period you choose.

## Quickstart

Node 24 or newer runs the TypeScript directly; there is nothing to install.

```console
$ node wobble.ts 1064120689236346496        # fetches the star from the Gaia Archive
⟨CLI OUTPUT⟩
$ node --test test/*.test.ts                  # 16 tests, ~3 s
$ node bench/audit.ts                         # the headline table, from results/fits.csv
$ node bench/calibration.ts                   # observed vs injected class fractions
```

The full pipeline, from nothing:

```console
$ node scripts/fetch-tables.ts                        # candidate list, ESA orbits, gaia_source rows
$ node scripts/fetch-epochs.ts data/astro_ids.txt     # ~8 h at the archive's pace; resumable
$ node scripts/fetch-controls.ts 1000 && node scripts/fetch-tables.ts controls
$ node scripts/fetch-epochs.ts data/control_ids.txt
$ node scripts/refit.ts --jobs 3                      # ~30 min on an M2
$ node bench/audit.ts && node bench/injection.ts && node bench/calibration.ts
$ node bench/single.ts                                # data-model validation on the controls
$ node scripts/build-site.ts                          # explorer data in site/
```

## How it works

**The measurements.** Gaia scans the sky with two telescopes and measures each star's position
along the scan direction to tens of micro-arcseconds, and across it only coarsely. The DR4 epoch
astrometry gives, for every CCD crossing, the along-scan abscissa `w` relative to a reference
position, its formal error, the scan angle θ, the along-scan parallax factor and a colour factor.
wobble keeps the nine astrometric-field CCDs (the sky mapper is ignored, as the DR4 documentation
advises) and only the measurements AGIS itself used. Each transit's CCDs are then averaged into one
normal point; within a 40-second transit the geometry is constant and no catalogue orbit moves the
star measurably. The normal point's error is the larger of the propagated formal error and the
observed CCD-to-CCD scatter.

**The model.** For a single star,

    w = sinθ·Δα* + cosθ·Δδ + f_AL·ϖ + t·sinθ·μα* + t·cosθ·μδ + c_AL·ν

with t in years from J2017.5. A companion adds the photocentre orbit, which in Thiele-Innes form is
linear in four constants once period P, eccentricity e and periastron time T are fixed:

    w_orbit = sinθ·(B·X + G·Y) + cosθ·(A·X + F·Y),   X = cos E − e,   Y = √(1−e²)·sin E

So every fit is weighted linear least squares (Cholesky on equilibrated normal equations) inside a
search over at most three nonlinear parameters, plus an excess-noise term found by maximising the
likelihood (golden-section search; the likelihood is unimodal in it for a fixed linear model).

**The search.** A circular-orbit periodogram over 5 days to 3× the baseline with 10× oversampling
(each trial period is one 10-parameter solve that reuses the shared 6×6 block), then for each of
the four highest peaks a grid over e and T followed by Nelder-Mead over (ln P, e, T) with the
linear parameters profiled out. The period error comes from the curvature of −2 ln L in
(ln P, e, mean anomaly at J2017.5), marginal over the other two. Model choice uses BIC: single
star 7 parameters, orbit 14 (13 when the period is given).

**The classifier** ([`src/classify.ts`](src/classify.ts), fixed before the catalogue run and covered
by tests). For each star, against every ESA solution it has (two-body orbits and both periods of
two-companion solutions), the first rule that fires wins, and the star keeps the best class any of
its ESA solutions earns:

| class | rule |
|---|---|
| no orbit | neither the blind fit nor the forced fit at ESA's period reaches ΔBIC ≥ 10 |
| same period | \|P_wobble − P_ESA\| ≤ max(3σ combined, 5% of P_ESA) |
| alias | P_wobble matches 2P, P/2, or the ±1-year or ±62.97-day (Gaia precession) frequency alias of P_ESA |
| search miss | the forced fit at ESA's period beats wobble's blind best by Δ(−2 ln L) > 2 (wobble's failure) |
| data can't decide | ESA's period is within Δ(−2 ln L) < 10 of wobble's best |
| different period | the data prefer wobble's period by Δ(−2 ln L) ≥ 10 |

A star's orbit is **closed** if every ESA period is shorter than 0.8 of its observing baseline
(about 2,000 days); otherwise the data do not cover a full orbit and the period is mostly a
statement about curvature. The headline uses closed orbits.

**Conventions checked against ESA.** The Thiele-Innes ↔ Campbell conversion and the periastron
epoch were checked on the 2,732 ESA solutions that publish both forms (all match to 10⁻³), and
the analytic parallax factors used for drawing reproduce Gaia's along-scan factors to 0.011.

⟨CASE STUDIES⟩

## Validation

**Is the data model right?** The 1,000 control stars are ordinary single stars, so their DR4
`gaia_source` parallax and proper motion are exactly what a correct reading of the epoch data must
reproduce. `node bench/single.ts` refits them from the CCD-level measurements:

⟨SINGLE TABLE⟩

For comparison, ESA's own `gaiasupdate` package (`compute_source_update`, model
`6p_constrained_colour`) run on the same files lands ⟨GS⟩ from `gaia_source`
(`bench/gaiasupdate_check.py`). The residual difference is AGIS's outlier down-weighting, which
wobble does not copy.

**Does the search find orbits that are there?** The unit tests inject orbits into the real scan
pattern of a test star: noise-free, the blind search recovers P, e and a0 to 10⁻⁵; with realistic
noise the periodogram peaks within 2% of the true period; a pure single star gives ΔBIC < 10; and an
orbit on top of an acceleration is recovered only when the model carries acceleration terms. At
catalogue scale, the injection run above is the test: ⟨INJ SUMMARY⟩.

**False alarms.** The control stars without injection produce a blind "orbit" with ΔBIC ≥ 10 in
⟨FA10⟩ of cases, ≥ 25 in ⟨FA25⟩, ≥ 50 in ⟨FA50⟩ (`results/false_alarm.csv`).

## Limitations

- **Same data, independent code, not independent data.** wobble checks ESA's fits, not Gaia's
  measurements. Anything wrong upstream (calibration, attitude, the AGIS reference solution the
  abscissae are relative to) is shared.
- **Simpler noise model than ESA's.** One excess-noise term per star, CCDs averaged per transit, no
  outlier down-weighting. That makes wobble somewhat less sensitive to weak orbits; the injection run
  measures by how much, which is why the headline compares against it instead of against 100%.
- **One companion at a time.** For ESA's two-companion solutions wobble fits one orbit and counts a
  match to either period. Orbit-plus-trend solutions get the same acceleration (and jerk) terms in
  wobble's model; an early run without them produced spurious disagreements and was corrected
  before the final run.
- **The selection proxy is a proxy.** ESA kept solutions that passed its significance, efficiency
  and ExoProba-type filters; the injection run imitates only the significance cut (forced
  a0/σ > 5).
- **Eccentricities at the 0.97 search bound** usually mean the fit is chasing a few outlying transits
  or a large orbit that does not close in 66 months. Most of the "different period" class looks like
  that (`node bench/cases.ts different`); read those as "the data do not support ESA's period", not
  "wobble found a new planet".
- **Open orbits** (period ≥ 0.8 × baseline) are reported but not used for the headline.

## References

- Gaia Collaboration, *Gaia Data Release 4: Content and properties*, arXiv:2612.06191 (December 2026).
- *Gaia Data Release 4: The astrometric solution*, arXiv:2612.03167.
- *Gaia Data Release 4: Astrometric orbit determination for exoplanet discovery*, arXiv:2612.02820.
- ESA, [`gaiasupdate`](https://github.com/esa/gaia-supdate): the DPAC reference source update from
  epoch astrometry.
- Halbwachs et al. 2023, *Gaia DR3: Astrometric orbit determination with Markov chain Monte Carlo and
  genetic algorithms*, A&A 674, A9 (Thiele-Innes conventions).
- Lindegren et al. 2021, *Gaia EDR3: The astrometric solution*, A&A 649, A2.
- Per-star fitters for the same data: orbitize! v4 (arXiv:2611.31357), ExoPlanetLab (arXiv:2611.13770),
  octofitter.

Data: ESA/Gaia/DPAC, Gaia Data Release 4. This work has made use of data from the European Space
Agency (ESA) mission Gaia, processed by the Gaia Data Processing and Analysis Consortium (DPAC).
Funding for the DPAC has been provided by national institutions, in particular the institutions
participating in the Gaia Multilateral Agreement. wobble is not affiliated with ESA.

MIT licence (code). The data files under `data/` and `site/data/` are derived from Gaia DR4.


