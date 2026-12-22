/* Gesamtvermögen – Rechenlogik ohne DOM. Alle Beträge in EUR gespeichert.
   Posten: konto, etf, immobilie, kredit, sonstiges. Bitcoin kommt aus „Meine Käufe“ (oder von Hand). */
(function (root) {
  var BN = root.BN = root.BN || {};
  var TYPES = {
    konto: { label: "Konto / Bargeld", plural: "Konten", debt: false },
    etf: { label: "ETF / Depot", plural: "Depots", debt: false },
    immobilie: { label: "Immobilie", plural: "Immobilien", debt: false },
    sonstiges: { label: "Sonstiges", plural: "Sonstiges", debt: false },
    kredit: { label: "Kredit", plural: "Kredite", debt: true }
  };
  function ym(d) { return d.toISOString().slice(0, 7); }
  function monthsBetween(a, b) { return (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5, 7) - +a.slice(5, 7)); }

  // Kredit: Restschuld am Stichtag, dann monatlich Zins drauf, Rate runter (Annuität)
  function loan(it, today) {
    var bal = +it.balance || 0, r = (+it.rate || 0) / 100 / 12, pay = +it.payment || 0, from = (it.date || ym(today)).slice(0, 7), now = ym(today);
    var n = Math.max(0, monthsBetween(from, now));
    for (var i = 0; i < n && bal > 0; i++) bal = Math.max(0, bal * (1 + r) - pay);
    var end = null, b = bal, k = 0;
    if (b > 0 && pay > b * r) { while (b > 0 && k < 1200) { b = Math.max(0, b * (1 + r) - pay); k++; } var y = +now.slice(0, 4), m = +now.slice(5, 7) + k; y += Math.floor((m - 1) / 12); m = ((m - 1) % 12) + 1; end = y + "-" + (m < 10 ? "0" : "") + m; }
    return { now: bal, payoff: end, never: bal > 0 && !(pay > bal * r) };
  }
  // Immobilie: zuletzt eingetragener Marktwert, optional mit fester jährlicher Wertänderung fortgeschrieben
  function property(it, today) {
    // Basis: der zuletzt geschätzte Marktwert mit seinem Datum, sonst der Kaufpreis ab dem Kaufdatum
    var own = +it.value > 0, v = own ? +it.value : +it.buyPrice || 0, g = (+it.growth || 0) / 100, d = own ? it.date || it.buyDate : it.buyDate;
    if (!g || !d) return v;
    var yrs = (today - Date.parse(d.length === 7 ? d + "-01" : d)) / (365.25 * 864e5);
    return yrs > 0 ? v * Math.pow(1 + g, yrs) : v;
  }
  function value(it, today, fxToEur) {
    if (it.type === "kredit") return loan(it, today).now;
    if (it.type === "immobilie") return property(it, today);
    if (it.type === "etf" && +it.units > 0 && +it.lastPrice > 0) return +it.units * +it.lastPrice * (fxToEur ? fxToEur(it.lastCur || "EUR") : 1);
    return +it.value || 0;
  }
  /* Übersicht: btcEur = Bitcoin-Wert in EUR */
  function summary(data, btcEur, today, fxToEur) {
    today = today || new Date();
    var by = {}, assets = 0, debt = 0;
    (data.items || []).forEach(function (it) {
      var v = value(it, today, fxToEur); if (!TYPES[it.type]) return;
      by[it.type] = (by[it.type] || 0) + v;
      if (TYPES[it.type].debt) debt += v; else assets += v;
    });
    var gross = assets + (btcEur || 0), share = gross > 0 ? (btcEur || 0) / gross : 0, t = data.target != null && data.target !== "" ? +data.target / 100 : null;
    return { by: by, assets: assets, btc: btcEur || 0, gross: gross, debt: debt, net: gross - debt, share: share, target: t,
      // Betrag, um den der Bitcoin-Anteil vom Ziel abweicht (positiv = mehr Bitcoin als Ziel), bei gleichem Gesamtvermögen
      offTarget: t != null ? (btcEur || 0) - t * gross : null };
  }
  // Monatsstand für den Verlauf merken (pro Monat der letzte Stand)
  function remember(data, s, today) {
    var k = ym(today || new Date()), h = data.history || (data.history = {}), o = h[k];
    var n = { net: Math.round(s.net), btc: Math.round(s.btc), assets: Math.round(s.assets), debt: Math.round(s.debt),
      ids: (data.items || []).map(function (it) { return it.id; }) };   // welche Posten es damals schon gab
    if (o && JSON.stringify(o) === JSON.stringify(n)) return false;
    h[k] = n; return true;
  }
  /* Verlauf je Monat, auch rückwirkend. Berechnen lassen sich Bitcoin (Bestand × damaliger Kurs) und Immobilien mit ihren Krediten.
     Alles Übrige (Konten, Depots, …) steckt im Rest zwischen gespeichertem Monatsstand und Rechnung: zwischen zwei Ständen
     gleichmäßig verteilt, vor dem ersten Stand unverändert. Ein gespeicherter Monat ergibt so genau seinen Stand. */
  function monthAdd(m, n) { var t = +m.slice(0, 4) * 12 + +m.slice(5, 7) - 1 + n, y = Math.floor(t / 12), k = t % 12 + 1; return y + "-" + (k < 10 ? "0" : "") + k; }
  function monthEnd(m) { return new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)); }
  // Restschuld auch vor dem eingetragenen Stand (Tilgung zurückgerechnet)
  function loanAt(it, day, today) {
    var from = (it.date || ym(today)).slice(0, 7), n = monthsBetween(ym(day), from), bal = +it.balance || 0, r = (+it.rate || 0) / 100 / 12, pay = +it.payment || 0;
    if (n <= 0 || !(bal > 0)) return loan(Object.assign({}, it, { date: from }), day).now;
    for (var i = 0; i < n; i++) bal = (bal + pay) / (1 + r);
    return bal;
  }
  // Immobilienwert auch vor dem eingetragenen Marktwert: vom Kaufpreis gleichmäßig dorthin, ohne Kaufpreis mit der Wertänderung zurück
  function propertyAt(it, day) {
    var own = +it.value > 0, buy = +it.buyPrice || 0, ms = function (m) { return Date.parse(m.slice(0, 7) + "-01"); };
    if (!own || !it.date || +day >= ms(it.date)) return property(it, day);
    if (buy > 0 && it.buyDate && ms(it.buyDate) < ms(it.date)) return buy * Math.pow(+it.value / buy, Math.max(0, day - ms(it.buyDate)) / (ms(it.date) - ms(it.buyDate)));
    return +it.value * Math.pow(1 + (+it.growth || 0) / 100, (day - ms(it.date)) / (365.25 * 864e5));
  }
  // Immobilie minus zugehörige Kredite. Vor dem Kauf zählt das eingesetzte Eigenkapital, sonst entstünde beim Kauf ein Sprung.
  function equityAt(p, items, day, today) {
    var since = p.buyDate || p.date, d0 = since ? new Date(since.slice(0, 7) + "-01") : today, d = day < d0 ? d0 : day;
    var ls = items.filter(function (x) { return x.type === "kredit" && x.linkTo === p.id; });
    var sum = function (f) { return ls.reduce(function (a, x) { return a + f(x); }, 0); };
    var debt = sum(function (x) { return loanAt(x, d, today); }), cap = Math.max(+p.buyPrice || Infinity, sum(function (x) { return +x.balance || 0; }));   // mehr als den Kaufpreis nicht zurückrechnen
    return propertyAt(p, d) - Math.min(debt, cap);
  }
  /* opts: btcNow (Wert heute in EUR), price(datum) in EUR, txs (Buchungen) oder btcManual.
     Rückgabe: [{month, net, btc, saved}] vom ersten Kauf bzw. Stand bis heute; saved = gespeicherter Monatsstand */
  function series(data, opts, today) {
    today = today || new Date();
    var now = ym(today), items = data.items || [], hist = data.history || {}, txs = (opts.txs || []).filter(function (t) { return t && t.date; });
    var props = items.filter(function (x) { return x.type === "immobilie"; });
    var keys = Object.keys(hist).filter(function (k) { return k <= now && isFinite(hist[k].net); }).sort();
    if (!keys.length) return [];
    var starts = [keys[0]].concat(txs.map(function (t) { return t.date.slice(0, 7); }), props.map(function (p) { return (p.buyDate || now).slice(0, 7); })).filter(function (m) { return m <= now; }).sort();
    var own = {}; if (txs.length) BN.ledger.monthly(txs, starts[0], now).forEach(function (r) { own[r.month] = Math.max(0, r.btc); });
    var day = function (m) { return m === now ? today : monthEnd(m); };
    var calc = function (m, only) { return props.reduce(function (a, p) { return only && !only(p) ? a : a + equityAt(p, items, day(m), today); }, 0); };
    var rest = {};
    keys.forEach(function (k) {
      var o = hist[k], late = o.ids ? function (p) { return o.ids.indexOf(p.id) < 0; } : function () { return false; };   // später eingetragene Immobilien zählen auch damals schon
      rest[k] = o.net - (o.btc || 0) + calc(k, late) - calc(k);
    });
    var out = [], i = 0;
    for (var m = starts[0]; m <= now; m = monthAdd(m, 1)) {
      while (i < keys.length - 1 && keys[i + 1] <= m) i++;
      var a = keys[i], b = keys[i + 1], t = b && m > a ? monthsBetween(a, m) / monthsBetween(a, b) : 0;
      var btc = m === now ? opts.btcNow || 0 : txs.length ? own[m] * opts.price(day(m).toISOString().slice(0, 10)) : hist[m] ? hist[m].btc || 0 : (+opts.btcManual || 0) * opts.price(day(m).toISOString().slice(0, 10));
      out.push({ month: m, btc: btc, net: btc + calc(m) + rest[a] + (b ? (rest[b] - rest[a]) * t : 0), saved: !!hist[m] });
    }
    return out;
  }
  // Gespeicherte Posten und Bitcoin-Bestand (aus „Meine Käufe“ oder von Hand)
  function toEur(cur) { var M = BN.model; return ({ EUR: 1, USD: 1, CHF: 1 })[cur] ? M.fx("EUR") / M.fx(cur) : NaN; }
  function data() { var d = BN.store.get("vermoegen", null); return d && d.items ? d : { items: [], target: null, btcManual: 0, history: {} }; }
  function btcInfo(d) {
    var L = BN.ledger, txs = L ? L.store.txs() : [];
    if (txs.length) { var r = L.compute(txs); return { btc: r.total, src: "ledger" }; }
    return { btc: +d.btcManual || 0, src: "manual" };
  }
  BN.vermoegen = { toEur: toEur, data: data, btcInfo: btcInfo, TYPES: TYPES, loan: loan, property: property, value: value, summary: summary, remember: remember, series: series };
})(typeof window !== "undefined" ? window : globalThis);
