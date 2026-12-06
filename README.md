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

⟨METHOD DETAILS, VALIDATION, LIMITATIONS, REFERENCES⟩

