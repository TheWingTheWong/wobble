# wobble

**Gaia DR4 (2 December 2026) lists 8,218 stars whose tiny wobble on the sky is ESA's evidence for
an unseen planet or brown dwarf. ESA fitted those orbits with its own pipeline. wobble refits every
one from the DR4 epoch astrometry, the individual along-scan measurements released for the first
time, with independent code and a blind period search: same data, different code, no ESA prior.
For 89.9% of the 3,100 closed orbits wobble's blind search lands on ESA's period. That is what
correct orbits would give: ESA's own orbits injected into the real measurements of matched stars
come back at 88.5% ± 0.6%. The data prefer a clearly different period for 1.0% (31 stars), fewer
than noise alone produces (1.7%). The one soft spot is stars whose only solution ESA flagged
"OrbitalAlternative": 18.4% of those show no significant orbit, against 13.9% expected.**

![Gaia-ASOI-01490 as Gaia measured it: the full path, then with proper motion removed, then the orbit alone](assets/wobble.gif)

*Gaia-ASOI-01490 (G = 7.6): 174 transits over 66 months. Each line is one Gaia measurement. Gaia
measures a star's position only along its scan direction, so a measurement says "the star is
somewhere on this line". Remove the 50 mas of proper motion and the 5 mas parallax loop, and what
is left is a 0.58 mas orbit with a 1,409-day period that ESA and wobble agree on to 0.2 days.*

**[Explore all 8,218 stars](https://thewingthewong.github.io/wobble/)** · [results/fits.csv](results/fits.csv) ·
`node wobble.ts <any DR4 source_id>`

## Results

Coverage: 6,590 of the 8,218 stars (80.2%). The Gaia Archive stopped serving requests (HTTP 503 on
every endpoint) on the evening of 6 December with 1,628 stars still to download; the run resumes when it
comes back, and these numbers will be updated. Every number below is printed by `node bench/audit.ts` and
`node bench/calibration.ts` from the committed [`results/`](results/) files, and CI re-runs both.

![Closed orbits: observed classes vs the classes ESA's own orbits produce when injected into matched stars](assets/classes.svg)

**Closed orbits** (every ESA period shorter than 0.8 of the star's ~2,000-day baseline), 3,100 stars:

| class | observed | expected if ESA's orbits were exact (injection, n = 2,684) |
|---|---:|---:|
| same period as ESA | 89.9% | 88.5% ± 0.6% |
| alias of ESA's period | 0.5% | 0.3% ± 0.1% |
| wobble's search missed ESA's better period | 0.0% | 0.3% ± 0.1% |
| data can't decide between the two | 2.1% | 2.3% ± 0.3% |
| data prefer a different period | 1.0% | 1.7% ± 0.2% |
| no significant orbit | 6.4% | 7.0% ± 0.5% |

The "expected" column is the honest yardstick, not 100%. A real orbit, analysed by independent code
with a simpler noise model, is lost or confused at these rates through noise and sampling alone.
Taken as a whole, the catalogue sits on that yardstick.

**By ESA solution type** the picture splits. Injections are grouped by the solution types of the
candidate each injected orbit came from:

| best ESA solution type | stars | same period | no significant orbit | expected same / no orbit |
|---|---:|---:|---:|---:|
| `Orbital` | 2,359 | 94.3% | 3.5% | 89.8% / 5.9% |
| `OrbitalAlternative` only | 537 | 75.4% | 18.4% | 80.1% / 13.9% (± 1.7%) |

Stars with a plain `Orbital` solution do better than the injections. That is the expected direction:
a candidate passed ESA's cut partly because its own noise helped, and refitting the same data keeps
that luck, while an injection into a different star does not. Stars whose only solution is
`OrbitalAlternative` (ESA's flag for a solution it did not choose as primary) do worse even than
their own injections, by 4.6 percentage points, roughly 25 stars. With both sampling errors counted
that is a 1.9σ excess: suggestive, not conclusive, and in the direction ESA's own flag warns about.

**Open orbits** (an ESA period at or beyond 0.8 of the baseline), 2,925 stars: 89.3% same period,
5.2% alias (almost all `2P`: wobble prefers twice ESA's period, which with less than one orbit
observed is a statement about curvature), 3.7% can't decide, 0.9% different, 0.4% no orbit. The
injection expectation for open orbits is 86.3% / 3.6% / 4.3% / 0.9% / 2.7% (and 2.2% search misses,
against 0.6% observed).

**No ESA period** (acceleration-only solutions, or no astrometric orbit), 565 stars: reported in
`results/fits.csv` and the explorer, not compared.

![wobble's blind period against ESA's for every star with a detected orbit](assets/alias-map.svg)

**False alarms.** On the 1,000 control stars with nothing injected, wobble's blind search reports an
orbit at ΔBIC ≥ 10 for 4.8%, at ≥ 25 for 2.3%, at ≥ 50 for 0.7% and at ≥ 100 for 0.1%. These are
single stars by every catalogue criterion (RUWE < 1.1, no NSS solution), but at ΔBIC ≥ 10 a few
percent of them will be real binaries Gaia did not flag, so these are upper limits on the noise rate.

**Known planets come back.** Among the named systems in ESA's list: GJ 876 (ESA 60.76 d, wobble
60.81 d), Gaia-4 (581.3 / 578.9 d), HD 217786 (1,303.3 / 1,300.2 d), GJ 3021 (134.1 / 134.1 d),
HD 180314 (396.1 / 398.5 d), DENIS-P J082303 (248.3 / 248.1 d), PDS 70 (852.2 / 859.8 d).

## Ten stars, read by hand

Screenshots from the explorer; click through to see each one move. `node bench/cases.ts <class>`
lists every star in a class with the diagnostics used below.

**[GJ 876](https://thewingthewong.github.io/wobble/#2603090003484152064)**: same period.
The nearby M dwarf with the 61-day giant planet known from radial velocities since 1998. ESA
60.76 ± 0.13 d, e = 0.25, a0 = 0.276 mas; wobble 60.81 ± 0.09 d, e = 0.28, a0 = 0.274 mas, ΔBIC 99.
![GJ 876](assets/cases/2603090003484152064.jpg)

**[Gaia-4](https://thewingthewong.github.io/wobble/#1457486023639239296)**: same period. 581.3 d
(ESA) against 578.9 ± 3.4 d, a0 0.264 vs 0.253 mas, 33σ.
![Gaia-4](assets/cases/1457486023639239296.jpg)

**[TOI-1416](https://thewingthewong.github.io/wobble/#1491634483976350720)**: different period.
ESA's orbit is 12.50 d with a0 = 0.065 mas. wobble's fit at exactly that period is worse than no orbit
at all (ΔBIC −5.4), while the blind best is a weak (3σ) long-period trend at the e = 0.97 search
bound. Read: the data do not support a 12.5-day astrometric orbit, and wobble has no good alternative
either.
![TOI-1416](assets/cases/1491634483976350720.jpg)

**[Gaia-ASOI-00015](https://thewingthewong.github.io/wobble/#2074815898041643520)**: different
period. ESA fits two companions (75.7 d and 96.5 d, `OrbitalAlternativeMultiple`). wobble's single
orbit at 358.5 d, a0 = 0.98 mas, is the strongest peak by far (ΔBIC 291 against 146 at 75.7 d). A
period this close to one year deserves suspicion: a chromatic or calibration effect that follows the
Earth's orbit can mimic it. This is the kind of star the explorer exists for.
![Gaia-ASOI-00015](assets/cases/2074815898041643520.jpg)

**[Gaia DR4 5570043722116588928](https://thewingthewong.github.io/wobble/#5570043722116588928)**:
different period. ESA: 1,049 ± 34 d plus acceleration terms. wobble with the same acceleration terms:
1,237 ± 46 d, a0 = 1.74 mas, ΔBIC 77 against 48 at ESA's period. Both are within the baseline; the
data prefer the longer one by Δ(−2 ln L) ≈ 29.
![5570043722116588928](assets/cases/5570043722116588928.jpg)

**[HD 65216](https://thewingthewong.github.io/wobble/#5287961677550103424)**: data can't decide.
A known two-planet system. ESA's astrometric solution is 616 d with acceleration; wobble's best peak
is 50.7 d at the eccentricity bound. The two fit equally well (Δ(−2 ln L) = 1.2), so the measurements
cannot choose.
![HD 65216](assets/cases/5287961677550103424.jpg)

**[TOI-3693](https://thewingthewong.github.io/wobble/#404433018447476096)**: no significant orbit.
wobble's blind search finds ESA's period (684 vs 708 d), but the orbit (a0 ≈ 0.05 mas) does not pay
for its seven extra parameters (ΔBIC −11). ESA reported a0/σ ≈ 5 with its own noise model; under
wobble's this signal is below the line.
![TOI-3693](assets/cases/404433018447476096.jpg)

**[Gaia DR4 1679889531988564096](https://thewingthewong.github.io/wobble/#1679889531988564096)**:
alias (2P), open orbit. ESA 1,788 d; wobble 3,261 d at e = 0.97 with a0 = 6.7 mas. Less than one
orbit is covered, so "period" here means the curvature of an arc, and two very different ellipses fit
it.
![1679889531988564096](assets/cases/1679889531988564096.jpg)

**[Gaia DR4 2994823009799571584](https://thewingthewong.github.io/wobble/#2994823009799571584)**:
wobble's search failed. Its blind best is 2,048 d, but the forced fit at ESA's 1,671 d is better by
Δ(−2 ln L) = 6.1. The classifier counts this against wobble, not ESA. These are 0.6% of open orbits
and 1 star among the closed ones.
![2994823009799571584](assets/cases/2994823009799571584.jpg)

**[Gaia DR4 2603848632147718784](https://thewingthewong.github.io/wobble/#2603848632147718784)**:
alias (2P), after a fix. ESA fits 934 d plus jerk terms. In an earlier run wobble's search put a
5,587-day orbit with a 45-arcsecond "semi-major axis" on this star: a period longer than the data,
fitted alongside a cubic, is degenerate with the cubic. With acceleration or jerk terms in the model
the search now stops at the baseline (1,873 d, the alias of 934 d).
![2603848632147718784](assets/cases/2603848632147718784.jpg)

**What most disagreements look like.** 77% of the "different period" stars and two thirds of the
"can't decide" ones have wobble's eccentricity at the 0.97 bound. That is a fit chasing a few outlying
transits or an orbit that does not close, not a new planet.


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
6. repeats steps 2 to 5 on 5,000 synthetic stars made by adding ESA's own fitted orbits to the
   real measurements of 1,000 ordinary single stars, each matched to a candidate in sky position
   (the same ~0.5° HEALPix pixel, so the same scan pattern) and brightness (within 0.25 mag). That
   gives the disagreement you would expect if every ESA orbit were exactly right.

The analysis code is about 1,100 lines of dependency-free TypeScript. The same files run in Node for the
catalogue and in the browser for the [explorer](https://thewingthewong.github.io/wobble/), where you
can refit any star at any period you choose.

## Quickstart

Node 24 or newer runs the TypeScript directly; there is nothing to install.

```console
$ node wobble.ts 1064120689236346496        # shipped in examples/; any other id is fetched from the archive
Gaia DR4 1064120689236346496: 1521 along-scan CCD measurements in 174 transits over 1859 days
single star  parallax 8.6946 mas  pm (-20.055, -22.485) mas/yr  excess noise 0.336 mas
peaks        1409.4 d, 56.1 d, 32.3 d, 71.8 d
best orbit   P = 1409.38 ± 18.27 d  e = 0.59  a0 = 0.5792 mas (71.5σ)  i = 158.7°  ΔBIC = 590.0
ESA #1       OrbitalAlternative: P = 1409.60 ± 25.32 d  e = 0.59  a0 = 0.5807 mas  | our fit at that period: ΔBIC 595.1, -2lnL -0.0 vs our best
ESA #2       Orbital: P = 1409.71 ± 27.00 d  e = 0.59  a0 = 0.5807 mas  | our fit at that period: ΔBIC 595.2, -2lnL -0.0 vs our best
verdict      agree  (832 ms)
$ node --test test/*.test.ts                  # 18 tests, ~5 s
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


## Validation

**Is the data model right?** The 1,000 control stars are ordinary single stars, so their DR4
`gaia_source` parallax and proper motion are exactly what a correct reading of the epoch data must
reproduce. `node bench/single.ts` refits them from the CCD-level measurements:

| G magnitude | stars | parallax: median / 95th pct of \|Δ\|/σ | pmra | pmdec |
|---|---:|---:|---:|---:|
| all | 1,000 | 0.006 / 0.070 | 0.006 / 0.072 | 0.007 / 0.070 |
| < 10 | 29 | 0.028 / 0.103 | 0.021 / 0.075 | 0.028 / 0.094 |
| 10 to 13 | 546 | 0.013 / 0.086 | 0.013 / 0.083 | 0.014 / 0.089 |
| 13 to 16 | 339 | 0.002 / 0.024 | 0.002 / 0.019 | 0.002 / 0.023 |
| > 16 | 86 | 0.002 / 0.033 | 0.003 / 0.031 | 0.002 / 0.023 |

σ is the published `gaia_source` uncertainty, so a median of 0.006σ means wobble's reading of the
epoch files reproduces ESA's astrometric solution to a few hundredths of the error bar.

For comparison, ESA's own `gaiasupdate` package (`compute_source_update`, model
`6p_constrained_colour`) run on the same files lands at a median of 0.14σ (95th percentile 0.54σ) from `gaia_source`
(`bench/gaiasupdate_check.py`). That call evidently does not use the exact DR4 configuration;
the point of the check is that two independent readings of the same files agree with each other and
with the catalogue.

**Does the search find orbits that are there?** The unit tests inject orbits into the real scan
pattern of a test star: noise-free, the blind search recovers P, e and a0 to 10⁻⁵; with realistic
noise the periodogram peaks within 2% of the true period; a pure single star gives ΔBIC < 10; and an
orbit on top of an acceleration is recovered only when the model carries acceleration terms. At
catalogue scale, the injection run above is the test: injected orbits come back with the same period 88.5% of the
time for closed orbits and 86.3% for open ones.

**False alarms.** The control stars without injection produce a blind "orbit" with ΔBIC ≥ 10 in
4.8% of cases, ≥ 25 in 2.3%, ≥ 50 in 0.7% (`results/false_alarm.csv`).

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


