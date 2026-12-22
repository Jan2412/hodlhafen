/* Rendite je Anlagegruppe – Rechenlogik ohne DOM. Alle Beträge in EUR.

   TWROR: zeitgewichtete Rendite im Zeitraum, nicht aufs Jahr gerechnet. Zwischen zwei Ein- oder Auszahlungen zählt nur, wie sich der gehaltene
          Bestand entwickelt hat, samt Ausschüttungen. Zeitpunkt und Höhe deiner Käufe spielen keine Rolle.
   IZF:   interner Zinsfuß. Der Zins, mit dem deine Ein- und Auszahlungen auf den heutigen Wert kommen. Hier zählen Zeitpunkt und Höhe.
   Inflation: Verbraucherpreisindex für denselben Zeitraum. Realrendite = IZF − Inflation, wie bei Finanzfluss.
   IZF, Inflation und Realrendite gelten pro Jahr; ist der Zeitraum kürzer als ein Jahr, gelten sie für den Zeitraum (sonst würden wenige Wochen hochgerechnet).

   Baustein ist eine Anlage: { price(tag) → Kurs, ev: [{date, du, pay}], divs: [{date, fiat}] }
   du = Veränderung der Stückzahl, pay = eingezahlt (+) oder ausgezahlt (−). pay 0 mit du > 0 ist ein Ertrag (etwa Staking), mit du < 0 eine Gebühr. */
(function (root) {
  var BN = root.BN = root.BN || {};
  var DAY = 864e5, EPS = 1e-9;
  /* Verbraucherpreisindex Deutschland, 2020 = 100, Statistisches Bundesamt (Tabelle 61111-0002), je Jahr Januar bis Dezember.
     Bis 2014 nur der Jahresdurchschnitt. Neue Monate hinten anhängen; fehlende schreibt cpi() mit der Teuerung der letzten zwölf Monate fort. */
  var CPI_YEAR = { 2009: 87.2, 2010: 88.1, 2011: 90.0, 2012: 91.7, 2013: 93.1, 2014: 94.0 };
  var CPI = {
    2015: [93.1, 93.8, 94.3, 94.7, 94.9, 94.9, 95.1, 95.0, 94.9, 94.9, 94.3, 94.3],
    2016: [93.6, 93.9, 94.5, 94.6, 95.1, 95.2, 95.5, 95.4, 95.5, 95.6, 95.0, 95.6],
    2017: [95.1, 95.6, 95.8, 96.2, 96.2, 96.5, 96.9, 97.0, 97.0, 96.9, 96.5, 96.9],
    2018: [96.4, 96.7, 97.2, 97.5, 98.2, 98.3, 98.7, 98.8, 99.0, 99.1, 98.5, 98.5],
    2019: [97.7, 98.1, 98.5, 99.4, 99.6, 99.9, 100.3, 100.2, 100.2, 100.2, 99.5, 100.0],
    2020: [99.8, 100.1, 100.3, 100.4, 100.4, 100.5, 99.7, 99.7, 99.7, 99.9, 99.7, 99.8],
    2021: [101.0, 101.6, 102.1, 102.4, 102.6, 102.9, 103.4, 103.5, 103.8, 104.3, 104.5, 104.7],
    2022: [105.2, 106.0, 108.1, 108.8, 109.8, 109.8, 110.3, 110.7, 112.7, 113.5, 113.7, 113.2],
    2023: [114.3, 115.2, 116.1, 116.6, 116.5, 116.8, 117.1, 117.5, 117.8, 117.8, 117.3, 117.4],
    2024: [117.6, 118.1, 118.6, 119.2, 119.3, 119.4, 119.8, 119.7, 119.7, 120.2, 119.9, 120.5],
    2025: [120.3, 120.8, 121.2, 121.7, 121.8, 121.8, 122.2, 122.3, 122.6, 123.0, 122.7, 122.7],
    2026: [122.8, 123.1, 124.5, 125.2, 125.0, 124.6, 125.6, 125.8, 126.6, 126.5, 125.9]
  };
  var LAST = (function () { var y = Math.max.apply(null, Object.keys(CPI)); return y * 12 + CPI[y].length - 1; })();   // letzter veröffentlichter Monat, gezählt
  function raw(n) { var y = Math.floor(n / 12), r = CPI[y]; return r ? r[n % 12] : CPI_YEAR[Math.max(2009, y)]; }
  function monthNo(date) { return +date.slice(0, 4) * 12 + +date.slice(5, 7) - 1; }
  function cpi(date) { var n = monthNo(date); return n <= LAST ? raw(n) : raw(LAST) * Math.pow(raw(LAST) / raw(LAST - 12), (n - LAST) / 12); }
  function cpiMonth() { return Math.floor(LAST / 12) + "-" + String(LAST % 12 + 1).padStart(2, "0"); }

  function iso(d) { return d.toISOString().slice(0, 10); }
  function days(a, b) { return (Date.parse(b) - Date.parse(a)) / DAY; }
  function sum(arr, f) { return arr.reduce(function (a, x) { return a + f(x); }, 0); }

  // Zinsfuß je Jahr zu Zahlungen [{date, v}] (+ = an dich), null ohne Vorzeichenwechsel
  function irr(cf, end) {
    cf = cf.map(function (c) { return { v: c.v, t: days(c.date, end) / 365 }; });
    var f = function (r) { return sum(cf, function (c) { return c.v * Math.pow(1 + r, c.t); }); };
    if (!cf.some(function (c) { return c.v > EPS; }) || !cf.some(function (c) { return c.v < -EPS; })) return null;
    var lo = -0.9999, hi = 1; while (f(hi) > 0 && hi < 1e9) hi *= 4;   // bei hohem Zins überwiegen die Einzahlungen
    if (!(f(lo) > 0) || !(f(hi) < 0)) return null;
    for (var i = 0; i < 200; i++) { var m = (lo + hi) / 2; if (f(m) > 0) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }

  /* Kennzahlen einer Gruppe. from = Beginn des Zeitraums oder null für alles.
     → { value, start, end, short, gain, twror, izf, inflation, real } oder null, wenn im Zeitraum nichts gehalten wurde */
  function measure(assets, from, today) {
    var end = iso(today), evs = [].concat.apply([], assets.map(function (a) { return a.ev; })).filter(function (e) { return e.date <= end; });
    if (!evs.length) return null;
    var units = function (a, day) { return Math.max(0, sum(a.ev, function (e) { return e.date <= day ? e.du : 0; })); };
    var worth = function (day) { return sum(assets, function (a) { var u = units(a, day); return u > EPS ? u * a.price(day) : 0; }); };
    var held = function (day) { return assets.some(function (a) { return units(a, day) * a.price(day) > 0.01; }); };
    var first = evs.reduce(function (m, e) { return e.date < m ? e.date : m; }, end), start = from && from > first ? from : first, v0 = start > first ? worth(start) : 0;
    if (start > first && !held(start)) {   // zu Beginn nichts gehalten: erst ab dem nächsten Kauf messen
      var next = evs.filter(function (e) { return e.date > start && e.du > 0; }).map(function (e) { return e.date; }).sort()[0];
      if (!next) return null; start = next; v0 = 0;
    }
    var inWin = function (d) { return d <= end && (v0 > 0 ? d > start : d >= start); };
    var ds = {}; assets.forEach(function (a) { a.ev.concat(a.divs || []).forEach(function (e) { if (e.date > start && e.date <= end) ds[e.date] = 1; }); });
    var pts = [start].concat(Object.keys(ds).sort()), last = end;
    if (!held(end)) { last = pts[pts.length - 1]; } else if (last !== pts[pts.length - 1]) pts.push(last);   // alles verkauft: bis zum letzten Verkauf
    var tw = 1;
    for (var i = 1; i < pts.length; i++) {
      var a = pts[i - 1], b = pts[i], base = 0, after = 0;
      assets.forEach(function (x) {
        var u = units(x, a); if (!(u > EPS)) return;
        var p = x.price(b); base += u * x.price(a); after += u * p;
        after += sum(x.divs || [], function (d) { return d.date === b ? d.fiat : 0; }) + sum(x.ev, function (e) { return e.date === b && !e.pay ? e.du * p : 0; });
      });
      if (base > 0.01) tw *= Math.max(0, after / base);
    }
    var cf = v0 > 0 ? [{ date: start, v: -v0 }] : [], paid = 0, v1 = worth(end);
    assets.forEach(function (x) {
      x.ev.forEach(function (e) { if (inWin(e.date) && e.pay) { cf.push({ date: e.date, v: -e.pay }); paid += e.pay; } });
      (x.divs || []).forEach(function (d) { if (inWin(d.date)) { cf.push({ date: d.date, v: d.fiat }); paid -= d.fiat; } });
    });
    cf.push({ date: last, v: v1 });
    var yrs = days(start, last) / 365, short = yrs < 0.995, n = monthNo(last) - monthNo(start), r = irr(cf, last), q = cpi(last) / cpi(start);   // 0,995: ein Jahr mit Schalttag oder Wochenende gilt als volles Jahr
    var izf = r == null || !(yrs > 0) ? null : short ? Math.pow(1 + r, yrs) - 1 : r, inf = short ? q - 1 : Math.pow(q, 12 / n) - 1;
    return { value: v1, start: start, end: last, short: short, gain: v1 - v0 - paid, twror: pts.length > 1 ? tw - 1 : null, izf: izf, inflation: inf, real: izf == null ? null : izf - inf };
  }

  // Bitcoin aus „Bitcoin-Käufe“. price(tag) in EUR, fx(währung) → EUR
  function btcAsset(txs, price, fx) {
    var ev = [];
    (txs || []).forEach(function (t) {
      var b = Math.abs(+t.btc || 0), k = t.cur && t.cur !== "EUR" ? fx(t.cur) : 1, paid = t.fiat != null && t.fiat !== "" ? +t.fiat * k : null;
      if (!t.date || (!(b > 0) && !(+t.feeBtc > 0))) return;
      if (t.type === "buy" || t.type === "receive" || t.type === "start") ev.push({ date: t.date, du: b, pay: paid != null ? paid : b * price(t.date) });
      else if (t.type === "sell" || t.type === "spend") ev.push({ date: t.date, du: -b, pay: -(paid != null ? paid : b * price(t.date)) });
      else if (t.type === "income") ev.push({ date: t.date, du: b, pay: 0 });
      else if (t.type === "fee") ev.push({ date: t.date, du: -b, pay: 0 });
      else if (t.type === "transfer" && +t.feeBtc > 0) ev.push({ date: t.date, du: -t.feeBtc, pay: 0 });
    });
    return ev.length ? { price: price, ev: ev, divs: [] } : null;
  }

  /* ETF mit Buchungen. Bestand ohne Buchung zählt ab Kaufdatum und Kaufpreis (Angaben aus der ETF-Steuer), sonst ab der ersten Buchung zum
     damaligen Kurs; was davor war, ist unbekannt (noCost). → null, wenn sich die Währung nicht umrechnen lässt oder kein Kurs da ist */
  function etfAsset(it, today, fxToEur) {
    var V = BN.vermoegen, t = iso(today), fx = fxToEur ? fxToEur((+it.lastPrice > 0 && it.lastCur) || "EUR") : 1;
    if (!V.hasTx(it) || !(fx > 0)) return null;
    var c = V.etfCurve(it, today, fx), base = V.etfAt(it, t, today, fxToEur).base, noCost = false;
    if (!c) return null;
    var ev = it.txs.filter(function (x) { return x && x.date && x.date <= t && +x.units > 0; }).map(function (x) { var s = x.type === "sell" ? -1 : 1; return { date: x.date, du: s * x.units, pay: s * (+x.fiat || 0) || s * x.units * c.at(x.date) }; });
    if (base > EPS) {
      var known = it.baseDate && it.baseDate <= t && +it.basePrice > 0, d = known ? it.baseDate : ev.reduce(function (m, e) { return e.date < m ? e.date : m; }, t);
      ev.push({ date: d, du: base, pay: base * (known ? +it.basePrice : c.at(d)) }); noCost = !known;
    }
    // Ausschüttungen wie in der ETF-Steuer: von Hand eingetragene ersetzen die automatischen des Jahres
    var hand = (it.dists || []).filter(function (x) { return x && x.date && x.date <= t && +x.fiat > 0; }), years = {}, divs = hand.map(function (x) { years[x.date.slice(0, 4)] = 1; return { date: x.date, fiat: +x.fiat }; });
    var auto = (it.hist && it.hist.d) || {};
    Object.keys(auto).forEach(function (d) {
      if (years[d.slice(0, 4)] || d > t) return;
      var u = sum(ev, function (e) { return e.date < d ? e.du : 0; }); if (u > EPS) divs.push({ date: d, fiat: u * auto[d] * fx });
    });
    return { price: c.at, ev: ev, divs: divs, est: c.est, noCost: noCost };
  }
  // Immobilie: nur der Objektwert, ohne Kredit und Miete
  function houseAsset(it, today) {
    if (!(+it.buyPrice > 0) || !it.buyDate) return null;
    var d = it.buyDate + "-01-01".slice(it.buyDate.length === 4 ? 0 : it.buyDate.length === 7 ? 3 : 6);   // auch nur Jahr oder Monat
    if (d > iso(today)) return null;
    return { price: function (day) { return BN.vermoegen.propertyAt(it, new Date(day + "T00:00:00Z")); }, ev: [{ date: d, du: 1, pay: +it.buyPrice }], divs: [] };
  }

  // Beginn eines Zeitraums: "ytd", Anzahl Jahre oder 0 für alles
  function since(range, today) {
    if (!range) return null;
    if (range === "ytd") return today.getUTCFullYear() - 1 + "-12-31";
    var d = new Date(Date.UTC(today.getUTCFullYear() - range, today.getUTCMonth() + 1, 0)); d.setUTCDate(Math.min(d.getUTCDate(), today.getUTCDate())); return iso(d);
  }

  /* Alle Gruppen. o: {txs, price, fx} wie bei vermoegen.series. all = Bitcoin und ETFs zusammen, ohne Immobilien: Deren Wert ist geschätzt
     und würde alles andere überdecken. → { rows: [{k, r}], all, out: [Posten ohne Rendite], est, noCost }
     r = Kennzahlen oder null (im Zeitraum nichts gehalten) */
  function groups(data, o, range, today) {
    today = today || new Date();
    var from = since(range, today), out = [], g = { btc: [], etf: [], immobilie: [] };
    var b = btcAsset(o.txs, o.price, o.fx || function () { return 1; }); if (b) g.btc.push(b);
    (data.items || []).forEach(function (it) {
      if (it.type !== "etf" && it.type !== "immobilie") return;
      var a = it.type === "etf" ? etfAsset(it, today, o.fx) : houseAsset(it, today);
      if (a) g[it.type].push(a); else out.push(it);
    });
    var rows = Object.keys(g).filter(function (k) { return g[k].length; }).map(function (k) { return { k: k, r: measure(g[k], from, today) }; }), every = g.btc.concat(g.etf);
    return { rows: rows, all: g.btc.length && g.etf.length ? measure(every, from, today) : null, out: out, est: g.etf.some(function (a) { return a.est; }), noCost: g.etf.some(function (a) { return a.noCost; }) };
  }
  BN.rendite = { cpi: cpi, cpiMonth: cpiMonth, irr: irr, measure: measure, btcAsset: btcAsset, etfAsset: etfAsset, houseAsset: houseAsset, since: since, groups: groups };
})(typeof window !== "undefined" ? window : globalThis);
