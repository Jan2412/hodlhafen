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
    var n = { net: Math.round(s.net), btc: Math.round(s.btc), assets: Math.round(s.assets), debt: Math.round(s.debt) };
    if (o && o.net === n.net && o.btc === n.btc && o.assets === n.assets && o.debt === n.debt) return false;
    h[k] = n; return true;
  }
  // Gespeicherte Posten und Bitcoin-Bestand (aus „Meine Käufe“ oder von Hand)
  function toEur(cur) { var M = BN.model; return ({ EUR: 1, USD: 1, CHF: 1 })[cur] ? M.fx("EUR") / M.fx(cur) : NaN; }
  function data() { var d = BN.store.get("vermoegen", null); return d && d.items ? d : { items: [], target: null, btcManual: 0, history: {} }; }
  function btcInfo(d) {
    var L = BN.ledger, txs = L ? L.store.txs() : [];
    if (txs.length) { var r = L.compute(txs); return { btc: r.total, src: "ledger" }; }
    return { btc: +d.btcManual || 0, src: "manual" };
  }
  BN.vermoegen = { toEur: toEur, data: data, btcInfo: btcInfo, TYPES: TYPES, loan: loan, property: property, value: value, summary: summary, remember: remember };
})(typeof window !== "undefined" ? window : globalThis);
