// Generated from src/kepler.ts by scripts/build-site.ts. Do not edit.
// Kepler's equation and the elliptical rectangular coordinates used by the
// Thiele-Innes parametrisation of an astrometric orbit.

const TWO_PI = 2 * Math.PI;

/** Solve M = E - e sin E for E (radians). Robust for 0 <= e < 1. */
export function eccentricAnomaly(m        , e        )         {
  m = m % TWO_PI;
  if (m < 0) m += TWO_PI;
  if (e === 0) return m;
  // Starting guess from Danby; Newton with a halley-style correction converges in a few steps.
  let E = m + 0.85 * e * Math.sign(Math.sin(m) || 1);
  for (let k = 0; k < 50; k++) {
    const s = Math.sin(E), c = Math.cos(E);
    const f = E - e * s - m;
    const f1 = 1 - e * c;
    const f2 = e * s;
    const d = -f / (f1 - (0.5 * f * f2) / f1);
    E += d;
    if (Math.abs(d) < 1e-13) break;
  }
  return E;
}

/**
 * Elliptical rectangular coordinates X = cos E - e, Y = sqrt(1-e^2) sin E at
 * time t (days) for period P (days) and periastron time tp (days).
 */
export function orbitXY(t        , period        , e        , tp        )                   {
  const m = (TWO_PI * (t - tp)) / period;
  const E = eccentricAnomaly(m, e);
  return [Math.cos(E) - e, Math.sqrt(1 - e * e) * Math.sin(E)];
}

/**
 * Convert Thiele-Innes constants (A, B, F, G) to Campbell elements.
 * Returns semi-major axis a (same unit), inclination i, argument of periastron
 * omega and longitude of the ascending node Omega (radians), following
 * Halbwachs et al. (2023, A&A 674, A9) with Gaia's convention
 * dRA* = B X + G Y, dDec = A X + F Y.
 */
export function campbell(A        , B        , F        , G        ) {
  const u = (A * A + B * B + F * F + G * G) / 2;
  const v = A * G - B * F;
  const a = Math.sqrt(u + Math.sqrt(Math.max(0, (u + v) * (u - v))));
  const wPlusO = Math.atan2(B - F, A + G);
  const wMinusO = Math.atan2(-B - F, A - G);
  let omega = (wPlusO + wMinusO) / 2;
  let node = (wPlusO - wMinusO) / 2;
  if (node < 0) { node += Math.PI; omega += Math.PI; }
  if (node >= Math.PI) { node -= Math.PI; omega -= Math.PI; }
  omega = ((omega % TWO_PI) + TWO_PI) % TWO_PI;
  // A G - B F = a^2 cos i (direct from the definitions below).
  const cosi = v / (a * a);
  const inc = Math.acos(Math.max(-1, Math.min(1, cosi)));
  return { a, inc, omega, node };
}

/** Campbell elements (a, i, omega, Omega; radians) to Thiele-Innes constants (A, B, F, G). */
export function thieleInnes(a        , inc        , omega        , node        )                                   {
  const cw = Math.cos(omega), sw = Math.sin(omega), cO = Math.cos(node), sO = Math.sin(node), ci = Math.cos(inc);
  return [
    a * (cw * cO - sw * sO * ci),
    a * (cw * sO + sw * cO * ci),
    a * (-sw * cO - cw * sO * ci),
    a * (-sw * sO + cw * cO * ci),
  ];
}
