// Download the catalogue tables wobble compares against.
//   node scripts/fetch-tables.ts [orbits|multiple|astrometry|candidates|controls]
// Writes data/candidates.csv, data/esa_orbits.csv, data/esa_multiple.csv, data/esa_astrometry.csv
// and (when data/control_ids.txt exists) data/control_astrometry.csv.
import { writeFileSync, readFileSync, existsSync } from "node:fs";
import { adql } from "./archive.ts";

const ORBIT_COLS = [
  "source_id", "solution_type", "period", "period_error", "t_periastron", "t_periastron_error",
  "eccentricity", "eccentricity_error", "a_thiele_innes", "a_thiele_innes_error", "b_thiele_innes",
  "b_thiele_innes_error", "f_thiele_innes", "f_thiele_innes_error", "g_thiele_innes", "g_thiele_innes_error",
  "semi_major_axis", "semi_major_axis_error", "inclination", "arg_periastron", "pos_ascending_node",
  "parallax", "parallax_error", "pmra", "pmdec", "significance", "astrometric_jitter", "n_significant_periods", "highest_peaks_ratio", "bic", "efficiency", "goodness_of_fit", "bit_index", "flags",
].map((c) => (c === "goodness_of_fit" ? "gof" : c));

const ASTRO_COLS = [
  "source_id", "ra", "dec", "parallax", "parallax_error", "pmra", "pmra_error", "pmdec", "pmdec_error",
  "pseudocolour", "ruwe", "astrometric_excess_noise", "phot_g_mean_mag", "astrometric_params", "nu_eff_used_in_astrometry", "astrometric_n_good_obs_al",
  "ra_error", "dec_error", "pseudocolour_error", "astrometric_gof_al", "ref_epoch",
];

const tables: [string, string][] = [
  ["data/candidates.csv", "SELECT * FROM gaiadr4.gaia_exoplanet_candidates"],
  [
    "data/esa_orbits.csv",
    `SELECT ${ORBIT_COLS.map((c) => "o." + c).join(", ")} FROM gaiadr4.nss_two_body_orbit AS o ` +
      "JOIN gaiadr4.gaia_exoplanet_candidates AS c ON o.source_id = c.source_id",
  ],
  [
    // Stars ESA fitted with two companions (or an orbit plus a trend): period and period2.
    "data/esa_multiple.csv",
    "SELECT m.source_id, m.solution_type, m.period, m.period_error, m.eccentricity, m.semi_major_axis, m.significance, " +
      "m.period2, m.period2_error, m.eccentricity2, m.semi_major_axis2 FROM gaiadr4.nss_multiple_orbits AS m " +
      "JOIN gaiadr4.gaia_exoplanet_candidates AS c ON m.source_id = c.source_id",
  ],
  [
    "data/esa_astrometry.csv",
    `SELECT ${ASTRO_COLS.map((c) => "s." + c).join(", ")} FROM gaiadr4.gaia_source AS s ` +
      "JOIN gaiadr4.gaia_exoplanet_candidates AS c ON s.source_id = c.source_id",
  ],
];

// Control stars (written by fetch-controls.ts) are fetched in batches with an IN list.
if (existsSync("data/control_ids.txt") && (!process.argv[2] || process.argv[2] === "controls")) {
  const ids = readFileSync("data/control_ids.txt", "utf8").split(/\s+/).filter(Boolean);
  let body = "";
  for (let k = 0; k < ids.length; k += 200) {
    const csv = await adql(`SELECT ${ASTRO_COLS.join(", ")} FROM gaiadr4.gaia_source WHERE source_id IN (${ids.slice(k, k + 200).join(",")})`);
    body += k === 0 ? csv.trimEnd() : "\n" + csv.trimEnd().split("\n").slice(1).join("\n");
  }
  writeFileSync("data/control_astrometry.csv", body + "\n");
  console.log(`data/control_astrometry.csv: ${body.split("\n").length - 1} rows`);
}

const only = process.argv[2]; // optional substring filter, e.g. "orbits"
for (const [path, query] of tables) {
  if (only && (only === "controls" || !path.includes(only))) continue;
  const csv = await adql(query);
  writeFileSync(path, csv);
  console.log(`${path}: ${csv.trimEnd().split("\n").length - 1} rows`);
}
