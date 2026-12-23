/* Kredite: Tilgungsverlauf, Ende der Zinsbindung, „Sondertilgen oder anlegen“ – Rechenlogik ohne DOM. Beträge in EUR.
   Die Monatsschritte stehen in vermoegen.js, damit Nettovermögen und Verlauf dieselben Zahlen zeigen. */
(function (root) {
  var BN = root.BN = root.BN || {};
  var MAX = 600, FREE = 0.30;   // höchstens 50 Jahre; Teilfreistellung eines Aktienfonds
  function V() { return BN.vermoegen; }
  function ym(d) { return d.toISOString().slice(0, 7); }
  function plain(it) { return Object.assign({}, it, { extras: [] }); }
  function run(it, today, end) {   // Restschuld je Monat ab dem Stand, bis abbezahlt oder bis end
    var s = V().loanStart(it, today), out = [{ m: s.m, bal: s.bal }];
    while (s.bal > 0 && out.length <= MAX && (!end || s.m < end)) { V().loanStep(s, it); out.push({ m: s.m, bal: s.bal }); }
    return { rows: out, bal: s.bal, r: s.r, pay: s.pay, interest: s.interest, payoff: s.bal > 0 ? null : s.m };
  }
  /* → { rows: [{m, bal, base}], payoff, basePayoff, saved (gesparte Zinsen, null wenn einer der Verläufe nie endet), has, fix, over }; base = ohne Sondertilgung
     fix = { m, bal, base, rate, old, pays: [{rate, pay}] }, nur solange die Zinsbindung läuft
     over = { year, sum }: erstes Jahr ab heute, in dem mehr sondergetilgt wird, als der Vertrag erlaubt */
  function plan(it, today) {
    today = today || new Date();
    var a = run(it, today), from = a.rows[0].m, has = (it.extras || []).some(function (x) { return +x.amount > 0 && (x.date.slice(0, 7) > from || (x.yearly && (!x.until || x.until > from))); });
    var b = has ? run(plain(it), today) : a, rows = b.rows.map(function (x, i) { return { m: x.m, bal: a.rows[i] ? a.rows[i].bal : 0, base: x.bal }; });
    var out = { rows: rows, has: has, payoff: a.payoff, basePayoff: b.payoff, saved: a.payoff && b.payoff ? b.interest - a.interest : null, fix: null, over: null };
    if (it.fixEnd && it.fixEnd > from && it.fixEnd >= ym(today)) {
      var f = run(it, today, it.fixEnd), g = has ? run(plain(it), today, it.fixEnd) : f, set = it.nextRate != null && it.nextRate !== "", mid = set ? +it.nextRate : +it.rate || 0;
      out.fix = { m: it.fixEnd, bal: f.bal, base: g.bal, rate: mid, set: set, old: f.pay, pays: [mid - 1, mid, mid + 1].filter(function (x) { return x >= 0; }).map(function (x) { return { rate: x, pay: V().nextPay(f.bal, f.r, f.pay, x / 1200) }; }) };
    }
    out.over = over(it, today, 0);
    return out;
  }
  // add = zusätzlicher Betrag in diesem Jahr
  function over(it, today, add) {
    if (!(+it.extraMax > 0)) return null;
    var y = today.getUTCFullYear(), last = it.fixEnd ? +it.fixEnd.slice(0, 4) : y + 50;
    for (var i = y; i <= last; i++) {
      var sum = i === y ? add || 0 : 0;
      for (var k = 1; k <= 12; k++) { var m = i + "-" + (k < 10 ? "0" : "") + k; if (!it.fixEnd || m <= it.fixEnd) sum += V().extraIn(it, m); }
      if (sum > +it.extraMax + 0.005) return { year: i, sum: sum };
    }
    return null;
  }
  /* Einmaliger Betrag heute: sondertilgen, in einen Aktien-ETF oder in Bitcoin. Verglichen wird am Ende der Zinsbindung, ohne sie nach 10 Jahren,
     höchstens bis der Kredit mit der Sondertilgung abbezahlt ist. Sondertilgung = um so viel ist die Restschuld dann kleiner.
     etf = angenommene Rendite in % pro Jahr, tax = Steuersatz auf Kapitalerträge. Vereinfacht: Steuer erst beim Verkauf, ohne Pauschbetrag und Vorabpauschale.
     need… = Rendite pro Jahr, ab der Anlegen mehr bringt. Bitcoin ist nach mehr als einem Jahr steuerfrei; darunter bleibt needBtc leer. */
  function compare(it, amount, etf, tax, today) {
    today = today || new Date();
    var now = ym(today), L = V().loan(it, today), A = Math.max(0, +amount || 0), M = BN.model;
    if (!(A > 0) || !(L.now > 0)) return null;
    if (A >= L.now) return { full: true, now: L.now };
    var end = it.fixEnd && it.fixEnd > now ? it.fixEnd : V().monthAdd(now, 120);
    var x = V().loanStart(it, today), t = today.toISOString().slice(0, 10);
    while (x.m < now) V().loanStep(x, it, t);
    var y = Object.assign({}, x, { bal: x.bal - A }), n = 0, D = A;
    while (x.m < end) { V().loanStep(x, it); V().loanStep(y, it); if (!(y.bal > 0)) break; n++; D = x.bal - y.bal; }
    if (!n) return { full: true, now: L.now };
    var to = V().monthAdd(now, n), k = tax * (1 - FREE), yrs = n / 12, E = A * Math.pow(1 + (+etf || 0) / 100, yrs);
    var day = today.getTime() + yrs * 365.25 * 864e5, fair = M.fairUSD(M.daysSince(day)) * M.fx("EUR"), units = A / M.spot("EUR");
    var per = function (v) { return (Math.pow(v / A, 1 / yrs) - 1) * 100; };
    return { to: to, months: n, atFix: to === it.fixEnd, repay: D, etf: E - Math.max(0, E - A) * k, mid: units * fair, low: units * fair * M.PL.floor, needEtf: per((D - k * A) / (1 - k)), needBtc: n > 12 ? per(D) : null, over: over(it, today, A) };
  }
  BN.kredit = { plan: plan, compare: compare, over: over };
})(typeof window !== "undefined" ? window : globalThis);
