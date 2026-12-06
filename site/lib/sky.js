// Generated from src/sky.ts by scripts/build-site.ts. Do not edit.
// Geometry for drawing a star's path on the sky from a fitted model.
//
// The epoch data only carry the along-scan parallax factor, so for a smooth
// animated track we compute the full 2-D parallax factors from a low-precision
// solar ephemeris (Meeus ch. 25 style, ~0.01 deg). Gaia orbits L2, about 1%
// further from the Sun than the Earth; at this precision that is a 1% change
// in parallax amplitude, invisible in a plot.

import { orbitXY } from "./kepler.js";
import { DAYS_PER_YEAR } from "./epoch.js";

const DEG = Math.PI / 180;
/** Julian date of J2017.5 (TCB), the DR4 reference epoch. */
export const JD_J2017_5 = 2457936.875;

/** Barycentric position of the Earth-ish observer in AU (equatorial ICRS), for years since J2017.5. */
export function observerPosition(tYr        )                           {
  const jd = JD_J2017_5 + tYr * DAYS_PER_YEAR;
  const n = jd - 2451545.0;
  const L = (280.46 + 0.9856474 * n) * DEG;
  const g = (357.528 + 0.9856003 * n) * DEG;
  const lambda = L + (1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * DEG;
  const r = (1.00014 - 0.01671 * Math.cos(g) - 0.00014 * Math.cos(2 * g)) * 1.01; // L2 is ~1% further out
  const eps = (23.439 - 0.0000004 * n) * DEG;
  // Sun's geocentric position; the observer is at minus that.
  const xs = r * Math.cos(lambda), ys = r * Math.cos(eps) * Math.sin(lambda), zs = r * Math.sin(eps) * Math.sin(lambda);
  return [-xs, -ys, -zs];
}

/** Parallax factors (f_ra*, f_dec) at time t for a star at (ra, dec) in degrees. */
export function parallaxFactors(tYr        , ra        , dec        )                   {
  const [x, y, z] = observerPosition(tYr);
  const a = ra * DEG, d = dec * DEG;
  // Displacement = -(observer projected on the tangent plane) * parallax.
  const fa = x * Math.sin(a) - y * Math.cos(a);
  const fd = x * Math.cos(a) * Math.sin(d) + y * Math.sin(a) * Math.sin(d) - z * Math.cos(d);
  return [fa, fd];
}

                           
             
              
                                                           
                  
                                                                                           
 

                           
                                        
                           
                             
                          
 

/** Model position components at time t (years from J2017.5), mas relative to the reference position. */
export function skyPosition(m          , tYr        )           {
  const [fa, fd] = parallaxFactors(tYr, m.ra, m.dec);
  const [da, dd, plx, pma, pmd] = m.astro;
  let orbit                   = [0, 0];
  if (m.orbit) {
    const [x, y] = orbitXY(tYr * DAYS_PER_YEAR, m.orbit.P, m.orbit.e, m.orbit.tp);
    orbit = [m.orbit.B * x + m.orbit.G * y, m.orbit.A * x + m.orbit.F * y];
  }
  return { linear: [da + pma * tYr, dd + pmd * tYr], parallax: [plx * fa, plx * fd], orbit };
}
