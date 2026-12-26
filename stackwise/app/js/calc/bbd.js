/* Buy. Borrow. Die. – reine Rechenlogik (ohne DOM). */
(function (root) {
  var BN = root.BN = root.BN || {}; BN.calc = BN.calc || {};

  var LENDERS = {
    manuell: { label: "Manuell", mc: 70, liq: 80, rate: 10 },
    firefish: { label: "Firefish", mc: 75, liq: 90, rate: 9 },
    nexo: { label: "Nexo", mc: 71.4, liq: 83.3, rate: 13.9 },
    ledn: { label: "Ledn", mc: 70, liq: 80, rate: 12.4 },
    sygnum: { label: "Sygnum (CH)", mc: 60, liq: 75, rate: 7 }
  };
  var DEFAULTS = {
    btc: 2, income: 50000, startYear: null, years: 20, model: "cycle", ownReturn: 8, fromToday: false, cur: "EUR",
    lender: "manuell", mc: 70, liq: 80, rate: 10, payMode: "capitalize",   // 'capitalize' | 'pay' (Zinsen jährlich zahlen, ohne Verkauf)
    interestFrom: "draw",                                                   // bei 'pay': 'draw' (geht von der Auszahlung ab) | 'other' (aus anderem Einkommen)
    inflation: 0, realTerms: false,
    reinvestMode: "off", reinvestAmount: 0, reinvestPct: 0,                 // 'off' | 'amount' | 'pct' (kommt aus der Auszahlung)
    wealthTax: false, wealthTaxRate: 1, wealthTaxFree: 0,
    overrides: {},       // {jahr: entnahme}
    events: [],          // [{type:'loan'|'withdrawal'|'pause', year, to, amount}]
    custom: null, crashes: null
  };

  /* Es wird nie Bitcoin verkauft. Was von der Auszahlung (w) zum Leben bleibt: Auszahlung − gezahlte Zinsen − Reinvestition.
     Die Zinsen gehen vor; reicht die Auszahlung dafür nicht, ist der Rest ein Fehlbetrag aus anderem Geld und erhöht die Schulden nicht. */
  function run(inp, priceOverride) {
    var m = BN.model, I = Object.assign({}, DEFAULTS, inp);
    I.years = Math.max(1, I.years | 0);
    var y0 = I.startYear || (m.currentYear() + 1), cur = I.cur, fx = m.fx(cur);
    var opt = { model: I.model, own: I.ownReturn, fromToday: I.fromToday, custom: I.custom, crashes: I.crashes, override: priceOverride };
    var btc = I.btc, debt = 0, rows = [], tot = { income: 0, interest: 0, tax: 0, reinvest: 0, shortfall: 0 };
    var maxLtv = { v: 0, year: y0 }, maxFloor = { v: 0, year: y0 }, mcYear = null, liqYear = null, shortYear = null, reinvCutYear = null;
    var r = I.rate / 100;
    for (var i = 0; i < I.years; i++) {
      var y = y0 + i, P = m.priceUSD(y, opt) * fx, floorP = m.floorPrice(y, cur);
      if (I.model === "own" || m.fromTodayOn(I)) floorP = Math.min(floorP, P);   // so gerechnet kann der Kurs auch unter dem Band liegen, der Absturz darf dann nicht besser aussehen
      var w = I.overrides && I.overrides[y] != null ? +I.overrides[y] : I.income * Math.pow(1 + I.inflation / 100, i);
      var extraLoan = 0;
      (I.events || []).forEach(function (e) {
        var inRange = y >= e.year && y <= (e.to || e.year);
        if (!inRange) return;
        if (e.type === "pause") w = 0;
        else if (e.type === "withdrawal") w = +e.amount;
        else if (e.type === "loan") extraLoan += +e.amount;
      });
      var value = btc * P;
      var wtax = I.wealthTax ? Math.max(0, (value - debt) - I.wealthTaxFree) * I.wealthTaxRate / 100 : 0;
      var base = debt + w + wtax + extraLoan, interest = base * r, pay = I.payMode === "pay";
      var due = pay && I.interestFrom !== "other" ? interest : 0, fromDraw = Math.min(w, due), missing = due - fromDraw;
      var want = I.reinvestMode === "amount" ? I.reinvestAmount : I.reinvestMode === "pct" ? w * I.reinvestPct / 100 : 0;
      var reinv = Math.min(want, w - fromDraw), cash = w - fromDraw - reinv;
      if (reinv > 0) btc += reinv / P;
      debt = pay ? base : base + interest;
      if (missing > 0.5 && shortYear == null) shortYear = y;
      if (want - reinv > 0.5 && reinvCutYear == null) reinvCutYear = y;
      value = btc * P;
      // LTV: Schuldenstand vor den Zinsen dieses Jahres (Kapital) / Sicherheit
      var ltv = value > 0 ? base / value : Infinity, ltvFloor = btc > 0 ? base / (btc * floorP) : Infinity;
      if (ltv > maxLtv.v) maxLtv = { v: ltv, year: y };
      if (ltvFloor > maxFloor.v) maxFloor = { v: ltvFloor, year: y };
      if (mcYear == null && ltv >= I.mc / 100) mcYear = y;
      if (liqYear == null && ltv >= I.liq / 100) liqYear = y;
      var defl = I.realTerms ? Math.pow(1 + I.inflation / 100, i) : 1;
      tot.income += cash / defl; tot.shortfall += missing / defl; tot.interest += interest; tot.tax += wtax; tot.reinvest += reinv;
      rows.push({
        year: y, phase: I.model === "cycle" && y > m.currentYear() + 1 ? m.phase(y) : (I.model === "cycle" ? "Start" : BN.model.label(I.model).replace(" (Power Law)", "")),
        price: P, btc: btc, collateral: value, ltv: ltv, ltvFloor: ltvFloor, withdrawal: w, cash: cash / defl, shortfall: missing / defl,
        principal: base, interest: interest, wealthTax: wtax, debt: debt, reinvest: reinv,
        net: value - debt, mcPrice: btc > 0 ? debt / (btc * I.mc / 100) : 0, liqPrice: btc > 0 ? debt / (btc * I.liq / 100) : 0
      });
    }
    var last = rows[rows.length - 1];
    var status = maxLtv.v >= I.liq / 100 ? "liq" : maxLtv.v >= I.mc / 100 ? "mc" : maxLtv.v >= I.mc / 100 - 0.1 ? "tight" : "safe";
    return {
      input: I, rows: rows, startYear: y0, endYear: last.year,
      totals: { income: tot.income, interest: tot.interest, wealthTax: tot.tax, reinvest: tot.reinvest, shortfall: tot.shortfall, debt: last.debt, net: last.net },
      maxLtv: maxLtv, maxLtvFloor: maxFloor, marginCallYear: mcYear, liquidationYear: liqYear, shortfallYear: shortYear, reinvestCutYear: reinvCutYear, status: status,
      ok: mcYear == null
    };
  }

  BN.calc.bbd = { LENDERS: LENDERS, DEFAULTS: DEFAULTS, run: run };
})(typeof window !== "undefined" ? window : globalThis);
