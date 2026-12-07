# wobble

[![Launch video](assets/launch.png)](assets/launch.mp4)

Gaia DR4 (2 December 2026) names 8,218 stars whose wobble on the sky is ESA's evidence for an unseen
planet or brown dwarf, and for the first time publishes the individual measurements behind them.
wobble refits those stars from the measurements with independent code and a blind period search,
then asks how often it gets ESA's orbit back.

**On 3,735 stars with a full orbit inside the data, wobble's blind search lands within 5% of ESA's
period for 78.9%. ESA's own orbits, injected into the real measurements of matched single stars,
come back at 76.6% to 82.4%: the agreement is as good as correct orbits would give. The data prefer a
different period for 1.0% of stars, against 1.0% to 1.7% for correct orbits. The one group that may do worse is the 652 stars ESA could only
fit with an "OrbitalAlternative" solution: 18.1% of them show no significant orbit, against 3.9% to
13.9% for correct orbits.**

![Gaia-ASOI-01490 as Gaia measured it: the full path, then with proper motion removed, then the orbit alone](assets/wobble.gif)

*Gaia-ASOI-01490 (G = 7.6), 174 transits over 66 months. Each line is one Gaia measurement. Gaia
measures position only along its scan direction, so a measurement says "the star is somewhere on this
line". Remove the 50 mas of proper motion and the 5 mas parallax loop, and a 0.58 mas orbit is left:
ESA says 1,409.7 days, wobble 1,409.4.*

**[Explore the stars](https://thewingthewong.github.io/wobble/)** (refit any of them at any period, in
the browser) · [results/fits.csv](results/fits.csv) · `node wobble.ts <DR4 source_id>`

[![The explorer: one star's orbit drawn from Gaia's measurements, its periodogram and the ESA comparison](assets/explorer.jpg)](https://thewingthewong.github.io/wobble/)

## Results

Coverage: 7,939 of the 8,218 stars (96.6%). The Gaia Archive was down (HTTP 503 on every endpoint)
from the evening of 6 December to the morning of 7 December; the run was frozen once coverage passed
95%, and the last 279 stars are not in it. Every number in this section is printed by `node bench/audit.ts` or
`node bench/calibration.ts` from the committed [`results/`](results/) files, and CI re-runs both.

![Closed orbits: verdicts on the real candidates vs on ESA's orbits injected into matched stars](assets/classes.svg)

**The yardstick.** A correct orbit, refit by different code with a simpler noise model, still comes
back wrong or not at all some of the time. To measure how often, wobble adds ESA's own fitted orbits to
the real measurements of 1,000 ordinary single stars and runs the identical pipeline. Each control is
matched to one candidate in sky position (the same 0.5° pixel, so the same scan pattern) and brightness
(within 0.25 mag) and gets that candidate's orbit; it also gets four more ESA orbits drawn at random
from candidates within 0.5 mag, for 4,973 injections in all. The ± figures are binomial and somewhat
too small, since the five injections into one control share its noise. Two versions of that expectation bracket the truth: all
injections, and only those wobble's own fit sees at a0/σ > 5, a stand-in for ESA's significance cut
that is biased towards detection.

**Closed orbits** (every ESA period shorter than 0.8 of the star's ~2,000-day baseline):

| verdict | observed (3,735) | expected: all injections (2,684) | expected: a0/σ > 5 (2,451) |
|---|---:|---:|---:|
| same period, within 5% | 78.9% | 76.6% | 82.4% |
| same period within errors, more than 5% off | 9.1% | 11.1% | 11.5% |
| same, but wobble's period unconstrained (σ > P/3) | 1.8% | 0.8% | 0.7% |
| alias of ESA's period | 0.4% | 0.3% | 0.2% |
| data can't decide | 2.2% | 2.3% | 2.0% |
| a different, well-constrained period | 0.1% | 0.1% | 0.1% |
| ESA's period not supported, no good alternative | 0.9% | 1.6% | 0.9% |
| wobble's search missed ESA's better period | 0.1% | 0.3% | 0.3% |
| no significant orbit | 6.5% | 7.0% | 1.9% |

The verdicts are the classes of [`src/classify.ts`](src/classify.ts) (written before the catalogue run,
the same morning) with splits added for reading. "Same period" is split three ways: within 5% of ESA;
within the combined error but further off; and matches only because wobble's own period is unconstrained
(σ > P/3). "Different period" is split by whether wobble's alternative is a well-constrained orbit
(e < 0.9, a period between 10 days and the baseline, ΔBIC ≥ 50, which only 0.7% of null controls reach)
or a weak fit that simply does not support ESA's period. Every row sits inside or near its bracket, except that slightly more real
stars (1.8% against 0.7% to 0.8%) match ESA only because wobble's own period is unconstrained.

**By ESA solution type** (closed orbits; injections grouped by the solution types of the candidate
each injected orbit came from). This split was made after seeing the overall numbers; treat it as a
finding to check, not a test fixed in advance.

| best ESA solution | stars | within 5% | no significant orbit | expected within 5% | expected no orbit |
|---|---:|---:|---:|---:|---:|
| `Orbital` | 2,845 | 84.0% | 3.7% | 78.2% to 83.2% | 1.6% to 5.9% |
| `OrbitalAlternative` only | 652 | 65.6% | 18.1% | 67.5% to 77.3% | 3.9% to 13.9% |

Stars with a plain `Orbital` solution sit at or above the top of their bracket. That is the expected
direction: a candidate passed ESA's cut partly because its own noise helped, and refitting the same
data keeps that luck, which an injection into another star does not. Stars ESA could only fit with
`OrbitalAlternative` (its flag for a solution it did not pick as primary) lose their orbit somewhat more
often than even the pessimistic yardstick: 118 stars against about 91 expected, an excess of roughly
27 stars. With both sampling errors that is about a 2σ effect in a subgroup chosen after looking, so it
is a pointer for follow-up, not a result.

**By ESA origin flag** (closed orbits; within 5% / no significant orbit): ExoProba 76.8% / 7.0%
(2,203 stars), ExoProba+PDark 84.5% / 2.5% (489), LowmassProba 81.0% / 8.2% (826), PDark 75.0% / 7.7%
(104), M2Upper 75.0% / 0.0% (36, where 3 stars have a different period). Full table in
`node bench/audit.ts`.

**Open orbits** (an ESA period at or beyond 0.8 of the baseline), 3,518 stars: within 5% for 28.1%
against 33.6% to 34.3% expected, within errors but further off 36.0% (35.9% to 36.9%), matching only
because wobble's period is unconstrained 24.2% (16.7% to 17.2%), alias 5.9% (3.6%, almost all `2P`),
can't decide 3.8% (4.4%). With less than one orbit observed, a period is mostly
a statement about the curvature of an arc, and two very different ellipses fit the same arc; wobble
and ESA disagree on the exact period more often here than the injections predict, which suggests the
long ESA periods are less certain than their error bars imply.

**No ESA period** (acceleration-only solutions, or no astrometric orbit): 686 stars, in
`results/fits.csv` and the explorer, not compared. ESA's purely spectroscopic and eclipsing solutions
(SB1, SB2) are left out of the comparison: a 3-day spectroscopic orbit makes no claim the astrometry
can test.

![wobble's blind period against ESA's for every star with a detected orbit](assets/alias-map.svg)

**False alarms.** On the 1,000 control stars with nothing injected, the blind search reports an orbit
at ΔBIC ≥ 10 for 4.8%, ≥ 25 for 2.3%, ≥ 50 for 0.7%, ≥ 100 for 0.1%. Some controls will be binaries
Gaia did not flag, so these are upper limits on the noise rate.

**Known planets come back.** GJ 876 (ESA 60.76 d, wobble 60.81 d), Gaia-4 (581.3 / 578.9 d),
HD 217786 (1,303.3 / 1,300.2 d), GJ 3021 (134.1 / 134.1 d), HD 180314 (396.1 / 398.5 d), DENIS-P
J082303 (248.3 / 248.1 d).

## Twelve stars, read by hand

Screenshots from the explorer, where each one moves. `node bench/cases.ts <class>` lists every star in
a class with the diagnostics used here.

**[GJ 876](https://thewingthewong.github.io/wobble/#2603090003484152064)**, same period. The nearby
M dwarf with the 61-day giant planet known from radial velocities since 1998. ESA 60.76 ± 0.13 d,
e = 0.25, a0 = 0.276 mas; wobble 60.81 ± 0.09 d, e = 0.28, a0 = 0.274 mas.
![GJ 876](assets/cases/2603090003484152064.jpg)

**[Gaia-4](https://thewingthewong.github.io/wobble/#1457486023639239296)**, same period: 581.3 d
against 578.9 ± 3.4 d, a0 0.264 vs 0.253 mas.
![Gaia-4](assets/cases/1457486023639239296.jpg)

**[Gaia DR4 2393145198827246592](https://thewingthewong.github.io/wobble/#2393145198827246592)**,
a different, well-constrained period. ESA: `Orbital`, 1,159 ± 35 d. wobble: 1,387 ± 50 d, e = 0.47,
a0 = 0.14 mas at 14σ, and the data prefer it over ESA's period by Δ(−2 ln L) = 41. One of the three
closed-orbit stars that pass the "well-constrained" test (e < 0.9, a period between 10 days and the
baseline, ΔBIC ≥ 50, a level only 0.7% of the null controls reach).
![2393145198827246592](assets/cases/2393145198827246592.jpg)

**[Gaia DR4 5570043722116588928](https://thewingthewong.github.io/wobble/#5570043722116588928)**,
different period. ESA: 1,049 ± 34 d plus acceleration terms. wobble with the same terms: 1,237 ± 46 d,
a0 = 1.74 mas, ΔBIC 77 against 48 at ESA's period.
![5570043722116588928](assets/cases/5570043722116588928.jpg)

**[Gaia-ASOI-00015](https://thewingthewong.github.io/wobble/#2074815898041643520)**, different
period. ESA fits two companions (75.7 d and 96.5 d). wobble's single orbit at 358.5 d, a0 = 0.98 mas,
is the strongest signal by far (ΔBIC 291 against 146 at 75.7 d). A period this close to one year
deserves suspicion: a chromatic or calibration effect that follows the Earth's orbit can mimic it.
![Gaia-ASOI-00015](assets/cases/2074815898041643520.jpg)

**[Gaia DR4 1461376714253411584](https://thewingthewong.github.io/wobble/#1461376714253411584)**,
ESA's period not supported. ESA: 473 d with acceleration. wobble's fit at 473 d, with the same acceleration terms,
is worth nothing (ΔBIC 0.4); its blind best is a 1,707-day orbit at e = 0.95. Read: ESA's 473-day orbit
is not in the data.
![1461376714253411584](assets/cases/1461376714253411584.jpg)

**[TOI-1416](https://thewingthewong.github.io/wobble/#1491634483976350720)**, ESA's period not
supported. ESA: 12.50 d, a0 = 0.065 mas. wobble's fit at exactly that period is worse than no orbit
(ΔBIC −5.4); its blind best is a weak (3σ) long-period trend at the eccentricity bound.
![TOI-1416](assets/cases/1491634483976350720.jpg)

**[HD 65216](https://thewingthewong.github.io/wobble/#5287961677550103424)**, data can't decide.
A known two-planet system. ESA's astrometric solution is 616 d with acceleration; wobble's best peak is
50.9 d at the e = 0.97 bound, a weak fit. The two fit equally well (Δ(−2 ln L) = 1.2).
![HD 65216](assets/cases/5287961677550103424.jpg)

**[TOI-3693](https://thewingthewong.github.io/wobble/#404433018447476096)**, no significant orbit.
wobble's blind search finds ESA's period (684 vs 708 d), but an orbit of a0 ≈ 0.05 mas does not pay for
its seven extra parameters (ΔBIC −11). ESA's noise model put it at a0/σ ≈ 5; under wobble's it is below
the line.
![TOI-3693](assets/cases/404433018447476096.jpg)

**[Gaia DR4 1679889531988564096](https://thewingthewong.github.io/wobble/#1679889531988564096)**,
alias (2P), open orbit. ESA 1,788 d; wobble 3,261 d. Less than one orbit is covered, so both ellipses
fit the same arc.
![1679889531988564096](assets/cases/1679889531988564096.jpg)

**[Gaia DR4 2994823009799571584](https://thewingthewong.github.io/wobble/#2994823009799571584)**,
wobble's search failed. Its blind best is 2,048 d, but the forced fit at ESA's 1,671 d is better by
Δ(−2 ln L) = 6.1. The classifier counts this against wobble, not ESA.
![2994823009799571584](assets/cases/2994823009799571584.jpg)

**[Gaia DR4 2603848632147718784](https://thewingthewong.github.io/wobble/#2603848632147718784)**,
alias (2P), after a fix. ESA fits 934 d plus jerk terms. An earlier wobble run put a 5,587-day orbit
with a 45-arcsecond "semi-major axis" here: a period longer than the data, fitted next to a cubic, is
degenerate with the cubic. With acceleration or jerk terms in the model the search now stops at the
baseline, and that is where it lands (1,873 d), which happens to be within tolerance of 2 × 934 d. The
"alias" label here is the boundary, not a measurement.
![2603848632147718784](assets/cases/2603848632147718784.jpg)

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
6. repeats steps 2 to 5 on 4,973 injected copies of ESA's own orbits in matched single stars.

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
$ node --test test/*.test.ts                  # 19 tests, ~5 s
$ node bench/audit.ts                         # the headline table, from results/fits.csv
$ node bench/calibration.ts                   # observed vs injected verdicts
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
| same period | \|P_wobble − P_ESA\| ≤ max(3σ combined, 5% of P_ESA); an infinite or undefined σ counts as 0 |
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

σ is the published `gaia_source` uncertainty. This test is easier than it looks: the abscissae are
given relative to the AGIS solution, so a correct reading should get it back almost exactly. What it
proves is that the parsing, time scale, scan angles, parallax and colour factors are right, which a
wrong sign or unit anywhere would break by many σ.

ESA's own `gaiasupdate` package run on the same files (`compute_source_update`, model
`6p_constrained_colour`, `bench/gaiasupdate_check.py`) lands at a median of 0.14σ from `gaia_source`.
Its source update re-weights outliers and re-estimates noise in its own way rather than replaying the
catalogue's final weights, so it does not reproduce the catalogue as tightly; both readings agree with
it far inside the error bars.

**Does the search find orbits that are there?** The unit tests inject orbits into the real scan
pattern of a test star: noise-free, the blind search recovers P, e and a0 to 10⁻⁵; with realistic
noise the periodogram peaks within 2% of the true period; a pure single star gives ΔBIC < 10; and an
orbit on top of an acceleration is recovered only when the model carries acceleration terms. At
catalogue scale the injection run is the test: injected closed orbits come back within 5% of their
period 76.6% of the time (82.4% for those wobble sees at a0/σ > 5).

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
  or an orbit that does not close in 66 months. Those are reported as "ESA's period not supported",
  not as a different period.
- **Several chances to agree.** A star with several ESA solutions keeps its best class, while each
  injection has one solution. This matters for about 20 closed-orbit stars.
- **Built in a day, partly after looking.** The classifier was written before the catalogue run, the
  same morning. Its only later change is a bug fix: a star whose period error came out infinite (a flat
  likelihood) matched any ESA period; it now gets only the 5% tolerance. The fitter changed twice after first results (acceleration terms for ESA's
  orbit-plus-trend solutions; dropping SB1/SB2 from the comparison), and the split by solution type
  and the two "for reading" splits above were added after seeing the data. Each is in the commit
  history.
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


