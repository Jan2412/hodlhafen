/* Indikatoren (ohne DOM, in Node testbar): Werte je Woche, Punkte 1–5, Gesamtsignal, Rückblick.
   Quelle: BN.market.weekly() (Kurs, MVRV, Hashrate) und BN.market.fngAt (Fear & Greed). */
(function (root) {
  var BN = root.BN = root.BN || {};

  /* Punktestufen. "lt": Wert < Grenze ergibt die Punkte (5, 4, 3, 2; sonst 1). "le": Wert ≤ Grenze.
     Kaufzone (5) laut Referenz; Zwischenstufen so gewählt, dass der Rückblick seit 2015 plausibel bleibt. */
  var STAGES = {
    w200: { op: "lt", b: [1, 1.5, 2.5, 4] },
    d200: { op: "lt", b: [0.85, 1, 1.25, 1.6] },
    mvrv: { op: "lt", b: [1, 2, 2.8, 3.6] },
    fng: { op: "le", b: [24, 44, 55, 74] },
    rsi: { op: "lt", b: [35, 45, 60, 75] },
    // Miner: Einnahmen-Verhältnis (Kurs / 365-Tage-Schnitt) und Hashrate-Trend (4-Wochen- vs. 9-Wochen-Schnitt)
    miner: { op: "lt", b: [0.7, 0.85, 1.2, 2] }
  };
  var IDS = ["w200", "d200", "mvrv", "fng", "rsi", "miner"];
  var DEFS = {
    w200: { label: "200-Wochen-Schnitt", short: "200W-MA", group: "Bewertung", unit: "×", dec: 2 },
    d200: { label: "200-Tage-Schnitt", short: "200T-MA", group: "Bewertung", unit: "×", dec: 2 },
    mvrv: { label: "MVRV", short: "MVRV", group: "Bewertung", unit: "", dec: 2 },
    fng: { label: "Fear & Greed", short: "F&G", group: "Stimmung", unit: "", dec: 0 },
    rsi: { label: "Wochen-RSI (14)", short: "RSI", group: "Stimmung", unit: "", dec: 1 },
    funding: { label: "Funding Rate", short: "Funding", group: "Stimmung", unit: " %", dec: 4, noCount: true },
    miner: { label: "Miner", short: "Miner", group: "Miner", unit: "", dec: 2 }
  };
  var LEVELS = [
    { min: 4.5, label: "Kaufzone", tone: "good" },
    { min: 3.5, label: "Bullisch", tone: "good" },
    { min: 2.5, label: "Neutral", tone: "neutral" },
    { min: 1.5, label: "Vorsicht", tone: "warn" },
    { min: -1, label: "Überhitzt", tone: "bad" }
  ];
  var FAVOR = 4;          // ab 4 Punkten gilt ein Indikator als „günstig“
  var FAVOR_TOTAL = 3.5;  // Gesamtsignal „günstig“ = Bullisch oder Kaufzone
  var MIN_COUNT = 4;      // so viele Indikatoren müssen vorliegen (F&G erst ab 2018)

  function stagePoints(id, v) {
    var s = STAGES[id]; if (v == null || !isFinite(v)) return null;
    for (var i = 0; i < 4; i++) if (s.op === "lt" ? v < s.b[i] : v <= s.b[i]) return 5 - i;
    return 1;
  }
  // Miner: Hashrate fällt (Kapitulation läuft noch) → eine Stufe weniger in den beiden günstigen Stufen
  function minerPoints(ratio, trend) {
    var p = stagePoints("miner", ratio); if (p == null) return null;
    if (p >= 4 && trend != null && trend < 0) p -= 1;
    return p;
  }
  function points(id, v, trend) { return id === "miner" ? minerPoints(v, trend) : stagePoints(id, v); }
  function level(total) { if (total == null || !isFinite(total)) return null; for (var i = 0; i < LEVELS.length; i++) if (total >= LEVELS[i].min) return LEVELS[i]; return LEVELS[LEVELS.length - 1]; }
  function stageLabel(p) { return ["", "Überhitzt", "Teuer", "Neutral", "Günstig", "Kaufzone"][p] || "–"; }
  function tone(p) { return p >= 4 ? "good" : p === 3 ? "neutral" : p === 2 ? "warn" : "bad"; }
  function median(a) { if (!a.length) return null; var s = a.slice().sort(function (x, y) { return x - y; }), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }

  /* Wochenreihe mit allen Indikatoren */
  var cache = null;
  function series() {
    var M = BN.market, w = M.weekly(), key = w.length + ":" + (w.length ? w[w.length - 1].usd + ":" + w[w.length - 1].day : "");
    if (cache && cache.key === key) return cache.rows;
    var p = w.map(function (r) { return r.usd; }), hs = w.map(function (r) { return r.hash; });
    var ma200 = M.sma(p, 200), ma29 = M.sma(p, 29), ma52 = M.sma(p, 52), rsi = M.rsi(p, 14), h4 = M.sma(hs, 4), h9 = M.sma(hs, 9);
    var rows = w.map(function (r, i) {
      var v = {
        w200: ma200[i] ? r.usd / ma200[i] : null,
        d200: ma29[i] ? r.usd / ma29[i] : null,
        mvrv: r.mvrv != null ? r.mvrv : null,
        fng: M.fngAt(r.day),
        rsi: rsi[i],
        miner: ma52[i] ? r.usd / ma52[i] : null
      };
      var trend = h4[i] && h9[i] ? h4[i] / h9[i] - 1 : null, pts = {}, sum = 0, n = 0;
      IDS.forEach(function (id) { var q = points(id, v[id], trend); pts[id] = q; if (q != null) { sum += q; n++; } });
      var total = n >= MIN_COUNT ? sum / n : null;
      return { day: r.day, usd: r.usd, v: v, pts: pts, hashTrend: trend, ma200: ma200[i], ma29: ma29[i], ma52: ma52[i], n: n, sum: sum, total: total };
    });
    cache = { key: key, rows: rows };
    return rows;
  }

  /* Heute: letzte Zeile + Funding Rate (zählt nicht mit) */
  function today() {
    var rows = series(), r = rows[rows.length - 1], now = BN.market.now || {};
    var fav = IDS.filter(function (id) { return r.pts[id] != null && r.pts[id] >= FAVOR; }).length;
    return Object.assign({}, r, { level: level(r.total), favorable: fav, funding: now.funding != null ? now.funding : null, fundingLast: now.fundingLast != null ? now.fundingLast : null });
  }

  /* Ein Wert je Monat (Wochenwert am oder vor dem 1.) ab Jahr y0, mit Kurs 12 Monate später (wenn schon bekannt) */
  function idxAt(rows, day) { var lo = 0, hi = rows.length - 1; if (day < rows[0].day) return -1; while (hi - lo > 1) { var m = (lo + hi) >> 1; if (rows[m].day <= day) lo = m; else hi = m; } return rows[hi].day <= day ? hi : lo; }
  function months(y0) {
    var M = BN.market, rows = series(), out = [], last = rows[rows.length - 1].day;
    y0 = y0 || 2015;
    for (var y = y0; ; y++) {
      for (var m = 1; m <= 12; m++) {
        var iso = y + "-" + (m < 10 ? "0" : "") + m + "-01", d = M.dayOf(iso);
        if (d > last) return out;
        var i = idxAt(rows, d), d12 = M.dayOf((y + 1) + "-" + (m < 10 ? "0" : "") + m + "-01"), r = rows[i];
        var later = d12 <= last ? rows[idxAt(rows, d12)] : null;
        out.push({ y: y, m: m, iso: iso, day: d, row: r, usd: r.usd, total: r.total, pts: r.pts, v: r.v, usd12: later ? later.usd : null, chg12: later ? later.usd / r.usd - 1 : null });
      }
    }
  }
  function stats(list) {
    var ch = list.filter(function (x) { return x.chg12 != null; }).map(function (x) { return x.chg12; });
    return { n: ch.length, hits: ch.filter(function (c) { return c > 0; }).length, median: median(ch), worst: ch.length ? Math.min.apply(null, ch) : null, best: ch.length ? Math.max.apply(null, ch) : null };
  }
  /* Rückblick: Was geschah 12 Monate nach Monaten mit günstigem Signal? */
  function review(y0) {
    var ms = months(y0 || 2015), per = {};
    IDS.forEach(function (id) { per[id] = stats(ms.filter(function (x) { return x.pts[id] != null && x.pts[id] >= FAVOR; })); });
    return {
      months: ms,
      signal: stats(ms.filter(function (x) { return x.total != null && x.total >= FAVOR_TOTAL; })),
      all: stats(ms),
      per: per,
      first: ms.length ? ms[0].iso : null,
      lastKnown: (ms.filter(function (x) { return x.chg12 != null; }).pop() || {}).iso || null
    };
  }

  /* Frühere Tiefs/Hochs: Indikatorwert in der Woche des tiefsten bzw. höchsten Kurses des Jahres */
  var MARKS = [[2015, "low"], [2017, "high"], [2018, "low"], [2021, "high"], [2022, "low"], [2025, "high"]];
  function extremes() {
    var rows = series(), M = BN.market;
    return MARKS.map(function (mk) {
      var a = M.dayOf(mk[0] + "-01-01"), b = M.dayOf((mk[0] + 1) + "-01-01"), best = null;
      rows.forEach(function (r) { if (r.day >= a && r.day < b && (!best || (mk[1] === "low" ? r.usd < best.usd : r.usd > best.usd))) best = r; });
      return { year: mk[0], kind: mk[1], row: best };
    }).filter(function (x) { return x.row; });
  }

  /* Zyklusuhr: Anteil seit letztem Halving bis zum nächsten */
  function cycle(day) {
    var M = BN.market, H = M.HALVINGS, d = day != null ? day : BN.model.todayDay(), last = null;
    H.forEach(function (h) { if (M.dayOf(h.date) <= d) last = h; });
    var next = M.nextHalving(), start = last ? M.dayOf(last.date) : 0, end = next.day;
    var frac = Math.max(0, Math.min(1, (d - start) / (end - start)));
    var ph = frac < 0.25 ? "Nach dem Halving" : frac < 0.5 ? "Typische Hochphase" : frac < 0.75 ? "Typische Korrektur" : "Vor dem Halving";
    return { last: last, next: next, days: Math.round(d - start), toNext: Math.round(end - d), frac: frac, phase: ph };
  }

  BN.indicators = {
    STAGES: STAGES, IDS: IDS, DEFS: DEFS, LEVELS: LEVELS, FAVOR: FAVOR, FAVOR_TOTAL: FAVOR_TOTAL, MIN_COUNT: MIN_COUNT, MARKS: MARKS,
    points: points, stagePoints: stagePoints, minerPoints: minerPoints, level: level, stageLabel: stageLabel, tone: tone, median: median,
    series: series, today: today, months: months, review: review, stats: stats, extremes: extremes, cycle: cycle,
    reset: function () { cache = null; }
  };
})(typeof window !== "undefined" ? window : globalThis);
