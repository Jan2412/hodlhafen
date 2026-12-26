/* Ausblick im Gesamtvermögen: den Verlauf Monat für Monat in die Zukunft rechnen. Rechenlogik ohne DOM, Beträge in EUR.
   Konten mit ihren Zinsen, Kredite mit Rate und Sondertilgung, Immobilien mit ihrer Wertänderung rechnet er wie vermoegen.js.
   ETF wachsen mit einer angenommenen Rendite, auf Wunsch je ETF mit einer eigenen (it.ret), laufende Sparpläne kommen monatlich dazu.
   Für Posten, die zu einem Topf in „Mein Plan“ gehören, gelten dessen Raten bis zum Ziel. Bezahlt der Topf Sondertilgungen, geht das Geld dort ab. Für Bitcoin gibt es vier Kursannahmen:
   flat = Kurs bleibt wie heute, own = eigene Rendite im Jahr, low = unteres Band des Kursmodells, mid = dessen Median (Fair Value). */
(function (root) {
  var BN = root.BN = root.BN || {};
  var DAY = 864e5, YEAR = 365.25 * DAY, MAX = 480;   // Ziel höchstens 40 Jahre weit suchen
  var GLIDE = 48;   // in so vielen Monaten läuft der heutige Kurs auf das Modell zu, sonst spränge er im ersten Monat
  var CASES = ["flat", "own", "low", "mid"];
  var DEFAULTS = { years: 0, goal: 0, etfReturn: 5, btcSave: 0, real: true, inflation: 2 };
  function V() { return BN.vermoegen; }
  function iso(d) { return d.toISOString().slice(0, 10); }
  function monthEnd(m) { return new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)); }

  // Bitcoin-Kurs in EUR nach k Monaten, am Tag day
  function price(kind, k, day, own) {
    var M = BN.model, spot = M.spot("EUR"); if (kind === "flat" || k <= 0) return spot;
    if (kind === "own") return spot * M.ownFactor(own, (day - M.D.today) / DAY);
    var fair = function (ms) { return M.fairUSD(M.daysSince(ms)) * M.fx("EUR"); };
    var aim = Math.log(kind === "low" ? M.PL.floor : 1), now = Math.log(spot / fair(M.D.today.getTime())), t = Math.min(1, k / GLIDE);
    return fair(day.getTime()) * Math.exp(now + (aim - now) * t);
  }

  // Jeder Posten als Funktion step(monat, tag) → Wert am Monatsende; die Monate müssen der Reihe nach kommen
  function stepper(it, today, fx, growth, plan, items, tax) {
    var now = iso(today).slice(0, 7), t = iso(today), v0 = V().value(it, today, fx);
    var A = BN.anlageplan, pot = A && plan ? A.potOf(plan, items, it) : null, pay = pot ? payer(A.loan(pot, items), today) : function () { return 0; };
    // Rate des Topfes, gekürzt auf das, was bis zum Ziel noch fehlt
    var put = function (m, have) { var a = A && (pot || it.type === "etf") ? A.itemRate(pot, it, m) : 0; return pot && +pot.goal > 0 ? Math.min(a, Math.max(0, +pot.goal - have)) : a; };
    if (it.type === "konto") {
      var acc = Object.assign({}, it, { date: V().standDay(it, today) }), n = V().savings(acc, today);   // ohne Stand gilt der heutige Tag
      // Einzahlungen aus dem Plan laufen als zweiter Betrag mit, damit angefangene Zinszeiträume stimmen
      var dep = 0, pend = 0, from = today.getTime(), r = (+it.rate || 0) / 100 * (1 - (+it.tax || 0) / 100), step = { quarter: 3, year: 12 }[it.credit] || 1;
      return function (m, day) {
        while (n.next && n.next.date <= iso(day)) { acc = Object.assign({}, acc, { value: n.now + n.next.amount, date: n.next.date }); n = V().savings(acc, new Date(acc.date + "T00:00:00Z")); }
        if (!pot) return n.now;
        pend += dep * r * (day.getTime() - from) / YEAR; from = day.getTime();
        if (+m.slice(5, 7) % step === 0) { dep += pend; pend = 0; }
        dep += put(m, n.now + dep); dep -= Math.min(Math.max(0, n.now + dep), pay(m));
        return n.now + dep;
      };
    }
    if (it.type === "kredit") {
      var s = V().loanStart(it, today);
      while (s.m < now && s.bal > 0) V().loanStep(s, it, t);
      if (s.m === now && s.m > s.from) s.bal = Math.max(0, s.bal - V().extraIn(it, now) + V().extraIn(it, now, t));   // in diesem Monat noch geplant
      return function (m) { while (s.m < m && s.bal > 0) V().loanStep(s, it); return s.bal; };
    }
    if (it.type === "immobilie") return function (m, day) { return V().property(it, day); };
    if (it.type !== "etf") return function () { return v0; };
    var v = isFinite(v0) ? v0 : +it.value || 0, last = today.getTime(), g = it.ret != null && it.ret !== "" ? Math.max(0, 1 + +it.ret / 100) : growth;
    var open = A.openNow(it, today);   // die Rate dieses Monats kommt noch, wenn ihr Tag bevorsteht
    var paid = v, add = function (a) { v += a; paid += a; };   // Einsatz: der heutige Wert und alles, was dazukommt
    return function (m, day) {
      v = v * Math.pow(g, (day.getTime() - last) / YEAR);
      if (open) add(put(now, v));
      add(put(m, v));
      var out = Math.min(v, pay(m));
      if (out > 0) {   // Verkauf für die Sondertilgung: auch die Steuer auf den Gewinnanteil kommt aus dem ETF
        var share = Math.max(0, 1 - paid / v), sell = Math.min(v, out / (1 - tax * share)); paid *= 1 - sell / v; v -= sell;
      }
      open = false; last = day.getTime(); return v - tax * Math.max(0, v - paid);
    };
  }

  // Sondertilgungen, die der Kredit im Monat m wirklich noch annimmt; beim ersten Aufruf samt dem, was in diesem Monat noch geplant ist
  function payer(l, today) {
    if (!l) return function () { return 0; };
    var s = V().loanStart(l, today), now = iso(today).slice(0, 7), t = iso(today), open = V().extraIn(l, now) - V().extraIn(l, now, t), none = Object.assign({}, l, { extras: [] }), have = V().loan(l, today).now;
    while (s.m < now && s.bal > 0) V().loanStep(s, l, t);
    if (s.m > s.from && s.m === now) { open = Math.min(open, have); s.bal = Math.max(0, have - open); } else open = 0;
    return function (m) {
      var out = open, x; open = 0;
      while (s.m < m && s.bal > 0) { x = V().loanStep(Object.assign({}, s), none); V().loanStep(s, l); out += x.bal - s.bal; }
      return out;
    };
  }

  /* o: { btc: Bestand, plan: Daten aus „Mein Plan“ oder null, months, etfReturn (% im Jahr), etfTax (% auf Gewinne ab heute, als würde dann verkauft), btcSave (EUR im Monat), btcReturn (eigene Rendite, % im Jahr), hold (false = Käufe ab 2027 ohne Haltefrist), fx }
     → [{ month, by: {konto, etf, …}, base (Nettovermögen ohne Bitcoin), btc: {flat, own, low, mid}, net: {…}, price: {…} }], erster Eintrag = heute */
  function run(data, o, today) {
    today = today || new Date();
    var now = iso(today).slice(0, 7), T = V().TYPES, save = Math.max(0, +o.btcSave || 0), units = {}, late = {}, paid = 0, out = [];
    var growth = Math.max(0, 1 + (+o.etfReturn || 0) / 100), n = Math.max(0, Math.min(MAX, Math.round(o.months)));
    var items = (data.items || []).filter(function (it) { return T[it.type]; }).map(function (it) {
      var v = V().value(it, today, o.fx); return { type: it.type, now: isFinite(v) ? v : +it.value || 0, step: stepper(it, today, o.fx, growth, o.plan, data.items, Math.max(0, +o.etfTax || 0) / 100) };
    });
    CASES.forEach(function (c) { units[c] = +o.btc || 0; late[c] = 0; });
    for (var k = 0; k <= n; k++) {
      var m = V().monthAdd(now, k), day = k ? monthEnd(m) : today, r = { month: m, by: {}, base: 0, btc: {}, net: {}, price: {} };
      items.forEach(function (x) { var v = k ? x.step(m, day) : x.now; r.by[x.type] = (r.by[x.type] || 0) + v; r.base += T[x.type].debt ? -v : v; });
      var nt = k ? BN.model.holdTax(o, +m.slice(0, 4)) : 0; if (nt) paid += save;
      CASES.forEach(function (c) {
        var p = r.price[c] = price(c, k, day, o.btcReturn); if (k && p > 0) { units[c] += save / p; if (nt) late[c] += save / p; }
        r.btc[c] = units[c] * p - nt * Math.max(0, late[c] * p - paid); r.net[c] = r.base + r.btc[c];
      });
      out.push(r);
    }
    return out;
  }
  /* Dieselben Einträge in heutiger Kaufkraft: Beträge um die Inflation (% im Jahr) gekürzt. Der Bitcoin-Kurs bleibt, wie er dann notiert.
     Ein Ziel, das man damit vergleicht, gilt ebenfalls in heutiger Kaufkraft. */
  function real(rows, inflation, today) {
    var t0 = (today || new Date()).getTime(), cut = function (o, f) { var x = {}; Object.keys(o).forEach(function (k) { x[k] = o[k] * f; }); return x; };
    return rows.map(function (r, k) {
      if (!k) return r;
      var f = Math.pow(1 + (+inflation || 0) / 100, -(monthEnd(r.month) - t0) / YEAR);
      return { month: r.month, by: cut(r.by, f), base: r.base * f, btc: cut(r.btc, f), net: cut(r.net, f), price: r.price };
    });
  }
  // Erster Monat je Kursannahme, in dem das Nettovermögen das Ziel erreicht; null = in der Zeit nicht
  function reach(rows, goal) {
    var out = {};
    CASES.forEach(function (c) { var r = rows.find(function (x) { return x.net[c] >= goal; }); out[c] = r ? r.month : null; });
    return out;
  }
  // Mittlere Veränderung des Kurses im Jahr in % zwischen heute und dem letzten Eintrag, auf Wunsch nach Abzug der Inflation (% im Jahr)
  function yearly(rows, c, today, inflation) {
    var a = rows[0], b = rows[rows.length - 1], yrs = (monthEnd(b.month) - (today || new Date())) / YEAR;
    return rows.length > 1 && yrs > 0 ? (Math.pow(b.price[c] / a.price[c], 1 / yrs) / (1 + (+inflation || 0) / 100) - 1) * 100 : 0;
  }
  // Bitcoin-Käufe der letzten zwölf Monate, Schnitt im Monat in EUR
  function avgBuy(txs, today) {
    var t = iso(today), from = String(+t.slice(0, 4) - 1) + t.slice(4), M = BN.model;
    return (txs || []).reduce(function (a, x) {
      return x && x.type === "buy" && x.date > from && x.date <= t && +x.fiat > 0 ? a + +x.fiat * (x.cur && x.cur !== "EUR" ? M.fx("EUR") / M.fx(x.cur) : 1) : a;
    }, 0) / 12;
  }
  BN.prognose = { DEFAULTS: DEFAULTS, CASES: CASES, MAX: MAX, GLIDE: GLIDE, price: price, run: run, real: real, reach: reach, yearly: yearly, avgBuy: avgBuy };
})(typeof window !== "undefined" ? window : globalThis);
