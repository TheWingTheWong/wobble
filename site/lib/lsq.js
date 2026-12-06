// Generated from src/lsq.ts by scripts/build-site.ts. Do not edit.
// Weighted linear least squares via normal equations and Cholesky.
// Problems here are tiny (at most ~12 parameters), so normal equations in
// float64 are accurate enough once the columns are well scaled, and they let
// us accumulate the matrix in a single pass without allocating a design matrix.

                            
                  
                                                               
                    
               
              
 

/** In-place Cholesky of a row-major p*p SPD matrix; returns false if not positive definite. */
export function cholesky(a              , p        )          {
  for (let j = 0; j < p; j++) {
    let d = a[j * p + j];
    for (let k = 0; k < j; k++) d -= a[j * p + k] * a[j * p + k];
    if (!(d > 0)) return false;
    d = Math.sqrt(d);
    a[j * p + j] = d;
    for (let i = j + 1; i < p; i++) {
      let s = a[i * p + j];
      for (let k = 0; k < j; k++) s -= a[i * p + k] * a[j * p + k];
      a[i * p + j] = s / d;
    }
    for (let i = 0; i < j; i++) a[i * p + j] = 0;
  }
  return true;
}

/** Solve L L^T x = b given the Cholesky factor L (lower triangle of l). */
export function cholSolve(l              , p        , b              )               {
  const y = new Float64Array(p);
  for (let i = 0; i < p; i++) {
    let s = b[i];
    for (let k = 0; k < i; k++) s -= l[i * p + k] * y[k];
    y[i] = s / l[i * p + i];
  }
  const x = new Float64Array(p);
  for (let i = p - 1; i >= 0; i--) {
    let s = y[i];
    for (let k = i + 1; k < p; k++) s -= l[k * p + i] * x[k];
    x[i] = s / l[i * p + i];
  }
  return x;
}

/**
 * Accumulates normal equations for weighted least squares. Call add() once
 * per observation with its design row, value and weight, then solve().
 */
export class Normal {
           p        ;
           n              ;
           b              ;
  yy = 0;
  constructor(p        ) {
    this.p = p;
    this.n = new Float64Array(p * p);
    this.b = new Float64Array(p);
  }
  add(row                   , y        , wt        )       {
    const p = this.p, n = this.n, b = this.b;
    for (let i = 0; i < p; i++) {
      const ri = row[i] * wt;
      b[i] += ri * y;
      for (let j = 0; j <= i; j++) n[i * p + j] += ri * row[j];
    }
    this.yy += wt * y * y;
  }
  /** Solve; chi2 is computed from the normal equations (yy - b.x). */
  solve(wantCov = false)            {
    const p = this.p;
    const a = new Float64Array(p * p);
    // Symmetrise and equilibrate (scale columns to unit diagonal) for conditioning.
    const s = new Float64Array(p);
    for (let i = 0; i < p; i++) s[i] = this.n[i * p + i] > 0 ? 1 / Math.sqrt(this.n[i * p + i]) : 1;
    for (let i = 0; i < p; i++)
      for (let j = 0; j <= i; j++) {
        const v = this.n[i * p + j] * s[i] * s[j];
        a[i * p + j] = v;
        a[j * p + i] = v;
      }
    const bs = new Float64Array(p);
    for (let i = 0; i < p; i++) bs[i] = this.b[i] * s[i];
    const ok = cholesky(a, p);
    if (!ok) return { x: new Float64Array(p), cov: new Float64Array(p * p), chi2: Infinity, ok };
    const xs = cholSolve(a, p, bs);
    const x = new Float64Array(p);
    let bx = 0;
    for (let i = 0; i < p; i++) {
      x[i] = xs[i] * s[i];
      bx += this.b[i] * x[i];
    }
    const cov = new Float64Array(p * p);
    if (wantCov) {
      const e = new Float64Array(p);
      for (let j = 0; j < p; j++) {
        e.fill(0);
        e[j] = 1;
        const col = cholSolve(a, p, e);
        for (let i = 0; i < p; i++) cov[i * p + j] = col[i] * s[i] * s[j];
      }
    }
    return { x, cov, chi2: Math.max(0, this.yy - bx), ok };
  }
}
