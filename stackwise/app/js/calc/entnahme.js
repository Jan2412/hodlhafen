/* Entnahmeplan – reine Rechenlogik (ohne DOM).
   Jedes Jahr wird am 1.1. so viel Bitcoin verkauft, dass nach Steuern der Netto-Bedarf (plus ggf. Vermögenssteuer) übrig bleibt. */
(function (root) {
  var BN = root.BN = root.BN || {}; BN.calc = BN.calc || {};

  var COUNTRIES = {
    DE: { label: "Deutschland", rate: 26 },
    AT: { label: "Österreich", rate: 27.5 },
    CH: { label: "Schweiz (privat)", rate: 0 },
    US: { label: "USA (vereinfacht)", rate: 15 },
    other: { label: "anderes Land", rate: 25 }
  };
  var cy0 = BN.model && BN.model.D && BN.model.D.today ? BN.model.currentYear() + 4 : null;   // Standard: Start in 4 Jahren (2030)
  var DEFAULTS = {
    btc: 1, years: 20, startYear: cy0, need: 40000, model: "cycle", ownReturn: 8, fromToday: false, cur: "EUR",
    inflationOn: true, inflation: 2, realTerms: false,
    needBase: "today",                // Bedarf in Kaufkraft von heute oder ('start') des Startjahrs; ohne Inflation gleich
    country: "DE", taxRate: 26, hold: true, freigrenze: 1000,
    buyPrice: 0, buyYear: 0,          // optional: Einstandskurs + Kaufjahr des Gesamtbestands (0 = unbekannt)
    atAlt: false,                     // AT: Bestand vor 1.3.2021 gekauft (Altbestand, steuerfrei)
    tranchesOn: false, tranches: [],  // [{btc, kaufjahr, kaufkurs}] – FIFO
    wealthTax: false, wealthTaxRate: 1, wealthTaxFree: 0,
    events: [],                       // [{type:'teilzeit'|'ausgabe'|'bedarf', year, to, amount}]
    custom: null, crashes: null
  };

  /* Bis 1.33.0 galt der Bedarf in Kaufkraft des Startjahrs, die Inflation war ausgeschaltet. Gespeicherte Pläne rechnen so weiter (upgrade),
     laufende Eingaben wechseln auf heutige Kaufkraft mit Inflation (renew). Eingaben von damals erkennt man am fehlenden needBase. */
  function upgrade(inp) { return !inp || "needBase" in inp ? inp : Object.assign({ inflationOn: false }, inp, { needBase: "start" }); }
  function renew(inp) { return !inp || "needBase" in inp ? inp : Object.assign({}, inp, { needBase: "today", inflationOn: true }); }

  // Ist ein Posten im Verkaufsjahr y steuerfrei (Haltefrist / Altbestand / Land)?
  function exempt(country, lot, y) {
    if (country === "CH") return true;
    if (country === "DE") return y - lot.k >= 2;   // Verkauf am 1.1.: Kauf spätestens im vorletzten Jahr → über 1 Jahr gehalten
    if (country === "AT") return !!lot.alt;
    return false;
  }
  // Steuer auf den Jahresgewinn G (DE: Freigrenze – ab Erreichen ist der ganze Gewinn steuerpflichtig)
  function taxOf(G, t, thr) { return (thr > 0 ? G >= thr : G > 0) ? t * G : 0; }

  /* Kleinstes Brutto B (in Währung), sodass B − Steuer(B) ≥ N. Verkauf FIFO über die Posten.
     Gewinn G(B) ist stückweise linear (je Posten Steigung a = Gewinnanteil, 0 wenn steuerfrei).
     newTax(Kaufjahr) = Steuersatz ohne Haltefrist und Freigrenze für neuere Käufe, sonst 0 (BN.model.holdTax).
     Rückgabe: {gross, tax, gain, free (Brutto aus steuerfreien Posten), net, full (Bedarf gedeckt)} */
  function sellFor(N, lots, P, y, country, t, thr, newTax) {
    var nw = function (lot) { return newTax ? newTax(lot.k) : 0; }, up = function (lot) { return Math.max(0, P - lot.c) / P; };
    var total = 0, i, L = lots.length;
    for (i = 0; i < L; i++) total += lots[i].btc * P;
    var best = null;
    if (N <= 0) best = 0;
    else {
      var Bs = 0, Gs = 0, Ts = 0;   // Ts = bisher angefallene Steuer auf neuere Käufe
      for (i = 0; i < L && best == null; i++) {
        var lot = lots[i]; if (lot.btc <= 0) continue;
        var v = lot.btc * P, Be = Bs + v;
        var s = nw(lot) * up(lot), a = nw(lot) || exempt(country, lot, y) ? 0 : (P - lot.c) / P;
        var cand = Infinity;
        // a) steuerfreier Bereich (Gewinn unter der Grenze): Netto = Brutto
        var lo = Bs, hi = Be, freeAtStart = thr > 0 ? Gs < thr : Gs <= 0;
        if (a !== 0) {
          var Bc = Bs + (thr - Gs) / a;     // hier erreicht G die Grenze
          if (a > 0) hi = Math.min(hi, thr > 0 ? Bc - 1e-9 : Bc); else lo = Math.max(lo, Bc + 1e-9);
        } else if (!freeAtStart) hi = -1;
        var fb = Math.max(lo, (N + Ts - s * Bs) / (1 - s));
        if (fb <= hi && fb <= Be + 1e-9) cand = fb;
        // b) besteuerter Bereich: Netto = B − t·(Gs + a(B−Bs))
        if (t > 0 && t * a + s < 1) {
          var Bt = (N + Ts - s * Bs + t * (Gs - a * Bs)) / (1 - t * a - s);
          if (Bt >= Bs - 1e-7 && Bt <= Be + 1e-7) {
            var Gt = Gs + a * (Bt - Bs);
            if ((thr > 0 ? Gt >= thr - 1e-9 : Gt > 0) && Bt < cand) cand = Bt;
          }
        }
        if (cand < Infinity) best = Math.min(cand, Be);
        Bs = Be; Gs += a * v; Ts += s * v;
      }
    }
    var full = best != null;
    var B = full ? best : total;
    // Gewinn und steuerfreien Anteil für B exakt bestimmen
    var rest = B, G = 0, free = 0, Gn = 0, Tn = 0;
    for (i = 0; i < L && rest > 0; i++) {
      var lt = lots[i]; if (lt.btc <= 0) continue;
      var x = Math.min(rest, lt.btc * P);
      if (nw(lt)) { Gn += x * up(lt); Tn += x * up(lt) * nw(lt); } else if (exempt(country, lt, y)) free += x; else G += x * (P - lt.c) / P;
      rest -= x;
    }
    var tax = taxOf(G, t, thr) + Tn, net = B - tax;
    if (full && net < N - 1e-6) { // Rundungsschutz
      full = net >= N - 0.01;
    }
    return { gross: B, tax: tax, gain: G + Gn, free: free, net: net, full: full };
  }
  // BTC im Wert B FIFO aus den Posten entfernen; Rückgabe verkaufte BTC
  function consume(lots, B, P) {
    var q = B / P, sold = 0;
    for (var i = 0; i < lots.length && q > 1e-15; i++) {
      var x = Math.min(q, lots[i].btc);
      lots[i].btc -= x; q -= x; sold += x;
      if (lots[i].btc < 1e-12) lots[i].btc = 0;
    }
    return sold;
  }

  function buildLots(I, y0) {
    var lots = [];
    if (I.tranchesOn && I.tranches && I.tranches.length) {
      I.tranches.forEach(function (t) {
        var k = +t.kaufjahr || 2000;
        if (+t.btc > 0) lots.push({ btc: +t.btc, k: k, c: +t.kaufkurs || 0, alt: k <= 2020 });
      });
      lots.sort(function (a, b) { return a.k - b.k; });   // FIFO: älteste zuerst (stabil)
      return lots;
    }
    var hasBasis = I.buyPrice > 0 && I.buyYear > 0;
    if (I.country === "DE") lots.push(hasBasis ? { btc: I.btc, k: I.buyYear, c: I.buyPrice } : { btc: I.btc, k: Math.min(y0 - 5, BN.model.HOLD.until), c: 0 });   // Bestand von heute, auch bei spätem Start
    else lots.push({ btc: I.btc, k: I.buyYear > 0 ? I.buyYear : y0 - 5, c: I.buyPrice > 0 ? I.buyPrice : 0, alt: I.country === "AT" && (I.atAlt || (I.buyYear > 0 && I.buyYear <= 2020)) });
    return lots;
  }

  function run(inp, priceOverride) {
    var m = BN.model, I = Object.assign({}, DEFAULTS, inp);
    var cy = m.currentYear(), y0 = I.startYear || (cy + 1), cur = I.cur, fx = m.fx(cur);
    var opt = { model: I.model, own: I.ownReturn, fromToday: I.fromToday, custom: I.custom, crashes: I.crashes, override: priceOverride };
    var lots = buildLots(I, y0), btc0 = 0, k;
    for (k = 0; k < lots.length; k++) btc0 += lots[k].btc;
    var t = I.country === "CH" ? 0 : (I.taxRate || 0) / 100, thr = I.country === "DE" ? (I.freigrenze || 0) : 0;
    var inf = 1 + (I.inflationOn ? (I.inflation || 0) : 0) / 100, ev = I.events || [], EL = ev.length;
    var ago = I.needBase === "start" ? 0 : Math.max(0, y0 - cy);   // Jahre Inflation bis zum Start
    var rows = [], tot = { net: 0, netReal: 0, tax: 0, wealthTax: 0, gross: 0 }, cum = 0;
    var reachYear = null, failed = false, firstShort = null, years = Math.max(1, I.years | 0);
    for (var i = 0; i < years; i++) {
      var y = y0 + i, P = m.priceUSD(y, opt) * fx, defl = Math.pow(inf, ago + i);
      var base = I.need, extra = 0, inflow = 0, partTime = null;
      for (k = 0; k < EL; k++) {
        var e = ev[k];
        if (e.type === "bedarf" && y >= e.year) base = +e.amount;                       // geänderter Bedarf ab Jahr (Kaufkraft wie need)
        else if (e.type === "teilzeit" && y >= e.year && y <= (e.to || e.year)) partTime = +e.amount;
        else if (e.type === "ausgabe" && y === +e.year) extra += +e.amount;             // einmalig, nominal
        else if (e.type === "einnahme" && y === +e.year) inflow += +e.amount;           // einmalig, nominal (z. B. Erbschaft)
      }
      var need = Math.max(0, (partTime != null ? partTime : base) * defl + extra);
      // Einmalige Einnahme deckt zuerst den Bedarf des Jahres; was übrig bleibt, wird zum Jahreskurs in Bitcoin angelegt
      var fromInflow = Math.min(need, inflow), surplus = inflow - fromInflow;
      need -= fromInflow;
      if (surplus > 0 && P > 0) lots.push({ btc: surplus / P, k: y, c: P, alt: false });
      var btc = 0; for (k = 0; k < lots.length; k++) btc += lots[k].btc;
      var value = btc * P;
      var wt = I.wealthTax ? Math.max(0, value - (I.wealthTaxFree || 0)) * (I.wealthTaxRate || 0) / 100 : 0;
      var s = sellFor(need + wt, lots, P, y, I.country, t, thr, I.country === "DE" ? function (k) { return m.holdTax(I, k); } : null);
      var sold = consume(lots, s.gross, P);
      // Was übrig bleibt, geht zuerst an die Vermögenssteuer, der Rest an den Lebensbedarf
      var wtPaid = Math.min(wt, s.net), net = (s.full ? need : Math.max(0, s.net - wtPaid)) + fromInflow;
      need += fromInflow;
      var left = Math.max(0, btc - sold);
      var covered = s.full;
      if (!covered && !failed) { failed = true; firstShort = { year: y, share: need > 0 ? net / need : 0 }; }
      if (!failed) reachYear = y;
      cum += net;
      tot.net += net; tot.netReal += net / defl; tot.tax += s.tax; tot.wealthTax += wtPaid; tot.gross += s.gross;
      rows.push({
        year: y, phase: I.model === "cycle" && y > cy + 1 ? m.phase(y) : (I.model === "cycle" ? "Start" : BN.model.label(I.model).replace(" (Power Law)", "")),
        price: P, btcStart: btc, portfolio: value, need: need, gross: s.gross, tax: s.tax, gain: s.gain, net: net, cash: net / defl,
        sold: sold, taxFree: s.free, btc: left, valueLeft: left * P, wealthTax: wtPaid, cumNet: cum, shortfall: Math.max(0, need - net), covered: covered
      });
    }
    var last = rows[rows.length - 1];
    return {
      input: I, rows: rows, startYear: y0, endYear: last.year, btcStart: btc0, startDefl: Math.pow(inf, ago),
      totals: { net: tot.net, netReal: tot.netReal, tax: tot.tax, wealthTax: tot.wealthTax, gross: tot.gross, btcLeft: last.btc, valueLeft: last.valueLeft },
      reachYear: reachYear, firstShort: firstShort, missingYears: failed ? last.year - (reachYear == null ? y0 - 1 : reachYear) : 0,
      ok: !failed
    };
  }

  BN.calc.entnahme = { COUNTRIES: COUNTRIES, DEFAULTS: DEFAULTS, upgrade: upgrade, renew: renew, run: run, sellFor: sellFor, taxOf: taxOf, exempt: exempt };
})(typeof window !== "undefined" ? window : globalThis);
