/* Monte Carlo: 10.000 Kurspfade (Jahreswerte am 1.1.) um das Power Law. Ohne DOM. */
(function (root) {
  var BN = root.BN = root.BN || {};
  var M = function () { return BN.model; };

  function rng(seed) { // mulberry32
    var a = seed >>> 0;
    return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function normal(r) { var u = 1 - r(), v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  function studentT(r, nu) { // skaliert auf Varianz 1
    var z = normal(r), c = 0; for (var i = 0; i < nu; i++) { var n = normal(r); c += n * n; }
    return z / Math.sqrt(c / nu) * Math.sqrt((nu - 2) / nu);
  }

  // AR(1)-Kalibrierung: monatliche Abweichungen x = ln(P/Fair) seit 2013, hochgerechnet auf Jahresschritte
  function calibrate() {
    var m = M(), xs = [], dEnd = m.todayDay();
    for (var d = m.jan1(2013); d <= dEnd; d += 30.44) xs.push(Math.log(m.histUSD(d) / m.fairUSD(d)));
    var n = xs.length - 1; if (n < 24) return { phi: 0.4, sigma: 0.6, mu: 0 };
    var mu = xs.reduce(function (a, b) { return a + b; }, 0) / xs.length, sxx = 0, sxy = 0;
    for (var i = 0; i < n; i++) { sxx += (xs[i] - mu) * (xs[i] - mu); sxy += (xs[i] - mu) * (xs[i + 1] - mu); }
    var pm = Math.min(0.99, Math.max(0.5, sxy / sxx)), ss = 0;
    for (i = 0; i < n; i++) { var e = (xs[i + 1] - mu) - pm * (xs[i] - mu); ss += e * e; }
    var sm = Math.sqrt(ss / (n - 1));
    var phi = Math.pow(pm, 12), sigma = sm * Math.sqrt((1 - Math.pow(pm, 24)) / (1 - pm * pm));
    if (!isFinite(sigma) || sigma <= 0) { phi = 0.4; sigma = 0.6; }
    // Jahres-Sigma leicht gedämpft (Kalibrierung gegen Referenzszenarien)
    sigma *= 0.80;
    return { phi: phi, sigma: sigma, mu: mu, monthlyPhi: pm, monthlySigma: sm };
  }

  var cache = null;
  /* Erzeugt N Pfade für Jahre cy..cy+H (Index 0 = aktuelles Jahr = Spot). Ergebnis gecacht (gleiche Pfade für alle Vergleiche). */
  function paths(H, N, seed) {
    N = N || 10000; H = Math.max(1, Math.min(80, H || 40)); seed = seed || 20261220;
    var m = M(), cy = m.currentYear();
    var key = [H, N, seed, cy, m.D.spot.USD].join("|");
    if (cache && cache.key === key) return cache;
    var cal = BN.sim.calibrate(), r = rng(seed), lo = Math.log(m.PL.floor), hi = Math.log(m.PL.cap);
    var W = H + 1, out = new Float32Array(N * W), fairY = [];
    for (var k = 0; k < W; k++) fairY.push(m.fairUSD(m.jan1(cy + k)));
    var x0 = Math.log(m.D.spot.USD / m.fairUSD(m.todayDay()));
    var frac = Math.max(1 / 365, Math.min(1, (m.jan1(cy + 1) - m.todayDay()) / 365.25)), pf = Math.pow(cal.phi, frac);
    var f1 = { phi: pf, sigma: cal.sigma * Math.sqrt((1 - pf * pf) / (1 - cal.phi * cal.phi)) };
    for (var p = 0; p < N; p++) {
      var x = x0, o = p * W; out[o] = m.D.spot.USD;
      for (k = 1; k < W; k++) {
        // Schritt 1 = heute → 1.1. nächstes Jahr: nur anteilige Zeit (Mean-Reversion und Streuung skaliert)
        var ph = k === 1 ? f1.phi : cal.phi, sg = k === 1 ? f1.sigma : cal.sigma;
        x = cal.mu + ph * (x - cal.mu) + sg * studentT(r, 4);
        if (x < lo) x = lo; else if (x > hi) x = hi;
        out[o + k] = fairY[k] * Math.exp(x);
      }
    }
    cache = { key: key, N: N, H: H, W: W, startYear: cy, usd: out, cal: cal };
    return cache;
  }
  // Pfad p als Funktion jahr -> USD (für Rechner: opt.override)
  function pathOverride(P, p) {
    var o = {}, base = p * P.W;
    for (var k = 0; k < P.W; k++) o[P.startYear + k] = P.usd[base + k];
    return o;
  }
  function percentiles(P, qs) {
    qs = qs || [0.1, 0.25, 0.5, 0.75, 0.9];
    var res = qs.map(function () { return []; }), col = new Float32Array(P.N);
    for (var k = 0; k < P.W; k++) {
      for (var p = 0; p < P.N; p++) col[p] = P.usd[p * P.W + k];
      col.sort();
      qs.forEach(function (q, i) { res[i].push(col[Math.min(P.N - 1, Math.floor(q * P.N))]); });
    }
    return { years: Array.from({ length: P.W }, function (_, k) { return P.startYear + k; }), q: qs, v: res };
  }
  /* Bewertet einen Plan auf allen Pfaden.
     evalFn(override) -> {ok:boolean, value:number[] (Wert je Jahr, optional)}
     Ergebnis: Quote, Perzentile der value-Reihen, Beispielpfade. */
  function run(H, evalFn, opts) {
    opts = opts || {};
    var P = paths(H, opts.N, opts.seed), ok = 0, vals = [], finals = [];
    for (var p = 0; p < P.N; p++) {
      var r = evalFn(pathOverride(P, p));
      if (r.ok) ok++;
      if (r.value) { vals.push(r.value); finals.push({ p: vals.length - 1, v: r.value[r.value.length - 1] }); }
    }
    var out = { rate: ok / P.N, N: P.N, cal: P.cal };
    if (vals.length) {
      var L = vals[0].length, q = [[], [], [], [], []], col = new Float64Array(vals.length);
      for (var k = 0; k < L; k++) {
        for (var i = 0; i < vals.length; i++) col[i] = vals[i][k];
        col.sort();
        [0.1, 0.25, 0.5, 0.75, 0.9].forEach(function (qq, j) { q[j].push(col[Math.floor(qq * (vals.length - 1))]); });
      }
      finals.sort(function (a, b) { return a.v - b.v; });
      out.q = q; out.good = vals[finals[Math.floor(0.9 * (finals.length - 1))].p]; out.bad = vals[finals[Math.floor(0.1 * (finals.length - 1))].p];
    }
    return out;
  }

  BN.sim = { rng: rng, calibrate: calibrate, paths: paths, pathOverride: pathOverride, percentiles: percentiles, run: run };
})(typeof window !== "undefined" ? window : globalThis);
