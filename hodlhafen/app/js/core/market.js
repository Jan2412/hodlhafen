/* Marktdaten-Helfer für Analyse-Seiten (ohne DOM). Quelle: BN_MARKET (data/market.js), BN.model. */
(function (root) {
  var BN = root.BN = root.BN || {};
  var M = root.BN_MARKET || { weekly: [], fng: [], now: {} };
  var HALVINGS = [{ date: "2012-11-28", block: 210000, reward: 25 }, { date: "2016-07-09", block: 420000, reward: 12.5 }, { date: "2020-05-11", block: 630000, reward: 6.25 }, { date: "2024-04-20", block: 840000, reward: 3.125 }];
  var DAY = 864e5, G = Date.UTC(2009, 0, 1);
  function dayOf(iso) { return (Date.parse(iso + "T00:00:00Z") - G) / DAY; }
  function dateOf(day) { return new Date(G + day * DAY).toISOString().slice(0, 10); }

  // Wochenreihe; letzte Woche wird auf den aktuellen Spot gesetzt (Snapshot oder live)
  function weekly() {
    var w = M.weekly.map(function (r) { return { day: r[0], usd: r[1], mvrv: r[2], hash: r[3] }; });
    var m = BN.model, td = m.todayDay();
    if (w.length && td - w[w.length - 1].day >= 1) w.push({ day: td, usd: m.D.spot.USD, mvrv: w[w.length - 1].mvrv == null ? null : w[w.length - 1].mvrv * m.D.spot.USD / w[w.length - 1].usd, hash: w[w.length - 1].hash });
    else if (w.length) w[w.length - 1].usd = m.D.spot.USD;
    return w;
  }
  function sma(arr, n) { var out = [], s = 0; for (var i = 0; i < arr.length; i++) { s += arr[i]; if (i >= n) s -= arr[i - n]; out.push(i >= n - 1 ? s / n : null); } return out; }
  function rsi(arr, n) { // Wilder
    n = n || 14; var out = [], g = 0, l = 0;
    for (var i = 0; i < arr.length; i++) {
      if (i === 0) { out.push(null); continue; }
      var d = arr[i] - arr[i - 1], up = Math.max(0, d), dn = Math.max(0, -d);
      if (i <= n) { g += up; l += dn; out.push(i === n ? (l === 0 ? 100 : 100 - 100 / (1 + g / l)) : null); if (i === n) { g /= n; l /= n; } continue; }
      g = (g * (n - 1) + up) / n; l = (l * (n - 1) + dn) / n; out.push(l === 0 ? 100 : 100 - 100 / (1 + g / l));
    }
    return out;
  }
  // Umlauf (BTC) an Tag d aus Ausgabeplan
  function supply(day) {
    var blocks = Math.max(0, (day - dayOf("2009-01-03")) * 144 * 0.985), s = 0, sub = 210000, rew = 50;
    // Kalibrierung über bekannte Halvingtermine
    var pts = [[dayOf("2009-01-03"), 0]].concat(HALVINGS.map(function (h) { return [dayOf(h.date), h.block]; }));
    var last = pts[pts.length - 1];
    if (day >= last[0]) blocks = last[1] + (day - last[0]) * 144;
    else for (var i = 1; i < pts.length; i++) if (day < pts[i][0]) { var a = pts[i - 1], b = pts[i]; blocks = a[1] + (b[1] - a[1]) * (day - a[0]) / (b[0] - a[0]); break; }
    while (blocks > 0) { var t = Math.min(blocks, sub); s += t * rew; blocks -= t; rew /= 2; }
    return Math.min(21e6, s);
  }
  function nextHalving() { var last = HALVINGS[HALVINGS.length - 1], d = dayOf(last.date) + 210000 / 144; return { block: last.block + 210000, day: d, date: dateOf(d), reward: last.reward / 2 }; }
  function zone(mult) { return mult < 0.5 ? "Kaufzone" : mult < 0.8 ? "Günstig" : mult < 1.5 ? "Fair" : mult < 2.5 ? "Teuer" : "Überhitzt"; }
  function fngAt(day) { var f = M.fng; if (!f.length || day < f[0][0]) return null; var lo = 0, hi = f.length - 1; while (hi - lo > 1) { var m = (lo + hi) >> 1; if (f[m][0] <= day) lo = m; else hi = m; } return f[day >= f[hi][0] ? hi : lo][1]; }
  // Jahre bis Kurs X: frühestens am 4×-Band, am Fair Value, spätestens am Boden (Tag, an dem Kurve X erreicht)
  function whenPrice(usd) {
    var m = BN.model, a = m.PL.a, b = m.PL.b, res = {};
    [["early", m.PL.cap], ["fair", 1], ["late", m.PL.floor]].forEach(function (p) { var d = Math.pow(10, (Math.log10(usd / p[1]) - a) / b); res[p[0]] = d <= m.todayDay() ? null : dateOf(d); });
    return res;
  }
  // Power-Law-Fit (log10 P = a + b log10 d) über Wochenwerte bis Tag maxDay, ab 2010-07
  function fit(maxDay) {
    var xs = [], ys = [];
    weekly().forEach(function (r) { if (r.day <= (maxDay || 1e9) && r.usd > 0) { xs.push(Math.log10(r.day)); ys.push(Math.log10(r.usd)); } });
    var n = xs.length, mx = 0, my = 0; xs.forEach(function (x, i) { mx += x; my += ys[i]; }); mx /= n; my /= n;
    var sxx = 0, sxy = 0, syy = 0; xs.forEach(function (x, i) { sxx += (x - mx) * (x - mx); sxy += (x - mx) * (ys[i] - my); syy += (ys[i] - my) * (ys[i] - my); });
    var b = sxy / sxx, a = my - b * mx, r2 = sxy * sxy / (sxx * syy);
    return { a: a, b: b, r2: r2, n: n };
  }
  // Kurs an Tag d, log-linear zwischen den Wochenwerten (null außerhalb der Reihe)
  function priceAt(day, w) {
    w = w || weekly(); if (!w.length || day < w[0].day || day > w[w.length - 1].day) return null;
    var lo = 0, hi = w.length - 1; while (hi - lo > 1) { var m = (lo + hi) >> 1; if (w[m].day <= day) lo = m; else hi = m; }
    var a = w[lo], b = w[hi]; if (b.day === a.day) return a.usd;
    var t = Math.max(0, Math.min(1, (day - a.day) / (b.day - a.day))); return Math.exp(Math.log(a.usd) + t * (Math.log(b.usd) - Math.log(a.usd)));
  }
  // Kursreaktion: Veränderung von Tag d bis d + days (null, wenn noch nicht so viel Zeit vergangen ist)
  function reaction(day, days, w) { var p0 = priceAt(day, w), p1 = priceAt(day + days, w); return p0 && p1 ? p1 / p0 - 1 : null; }
  BN.market = { raw: M, priceAt: priceAt, reaction: reaction, HALVINGS: HALVINGS, dayOf: dayOf, dateOf: dateOf, weekly: weekly, sma: sma, rsi: rsi, supply: supply, nextHalving: nextHalving, zone: zone, fngAt: fngAt, whenPrice: whenPrice, fit: fit, now: M.now || {} };
})(typeof window !== "undefined" ? window : globalThis);
