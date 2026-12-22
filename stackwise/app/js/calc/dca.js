/* DCA-Plan (monatlicher Sparplan) – reine Rechenlogik (ohne DOM). */
(function (root) {
  var BN = root.BN = root.BN || {}; BN.calc = BN.calc || {};

  var DEFAULTS = {
    rate: 500, startMonth: 1, startYear: null, years: 10, startBtc: 0, startAmount: 0, increase: 0,
    goalBtc: 0,                      // Sparziel in BTC (0 = aus)
    spOn: true, spReturn: 10,        // Vergleich S&P 500 (Rendite % p. a.)
    model: "cycle", cur: "EUR",
    events: [],          // [{type:'pause'|'rate'|'buy', year, to, amount}]
    custom: null, crashes: null
  };
  var MONTHS = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

  /* Kurs für einen Monatsanfang: Vergangenheit = echter Kurs (Historie),
     Projektion = Modellkurs des Jahres am 1.1. für alle Monate dieses Jahres . Jahreswerte gecacht. */
  function monthPricer(opt, y0, y1, fx) {
    var m = BN.model, today = m.todayDay(), yp = [], n = y1 - y0 + 2;
    for (var i = 0; i < n; i++) yp.push(NaN);
    function py(y) { var k = y - y0; if (k < 0 || k >= n) return m.priceUSD(y, opt); if (yp[k] !== yp[k]) yp[k] = m.priceUSD(y, opt); return yp[k]; }
    var f = function (y, mo) { // mo 0..11
      if (mo >= 12) { y += Math.floor(mo / 12); mo = mo % 12; }
      var d = m.daysSince(Date.UTC(y, mo, 1));
      if (d <= today) return m.histUSD(d) * fx;
      return py(y) * fx;
    };
    f.year = function (y) { return py(y) * fx; };
    return f;
  }

  function run(inp, priceOverride) {
    var m = BN.model, I = Object.assign({}, DEFAULTS, inp);
    var cy = m.currentYear(), today = m.todayDay(), y0 = +(I.startYear || cy + 1), mo0 = Math.min(12, Math.max(1, +I.startMonth || 1)) - 1;
    var N = Math.max(1, Math.round(+I.years * 12)), fx = m.fx(I.cur);
    var endIdx = mo0 + N, yEndDate = y0 + Math.floor(endIdx / 12), moEnd = endIdx % 12;   // 1. des Monats nach dem letzten Kauf
    var endDay = m.daysSince(Date.UTC(yEndDate, moEnd, 1)), endInPast = endDay <= today;
    var opt = { model: I.model, custom: I.custom, crashes: I.crashes, override: priceOverride };
    var P = monthPricer(opt, y0, yEndDate, fx);
    var ev = I.events || [], inc = (+I.increase || 0) / 100;
    var spOn = !!I.spOn, spM = Math.pow(1 + (+I.spReturn || 0) / 100, 1 / 12), sp = 0;
    var goal = +I.goalBtc || 0, goalYear = null;
    var btc = +I.startBtc || 0, invested = 0, bought = 0, rows = [], row = null;
    var startPrice = P(y0, mo0), startValue = btc * startPrice;
    var minP = Infinity, maxP = 0;

    // Bewertungskurs eines Jahres: Projektion = Kurs dieses Jahres (1.1.); Vergangenheit = echter Kurs zum Jahresende (bzw. heute)
    function valuePrice(y, isEnd) {
      if (isEnd && endInPast) return P(yEndDate, moEnd);
      if (y > cy) return P.year(y);
      var d = m.jan1(y + 1);
      return d <= today ? m.histUSD(d) * fx : m.spot(I.cur);
    }
    function rateFor(t, y) { // Sparrate in Monat t (Kalenderjahr y)
      var base = +I.rate, from = -Infinity, k = Math.floor(t / 12);
      for (var j = 0; j < ev.length; j++) {
        var e = ev[j];
        if (e.type === "pause" && y >= +e.year && y <= +(e.to || e.year)) return 0;
        if (e.type === "rate" && y >= +e.year && +e.year >= from) { base = +e.amount; from = +e.year; k = Math.max(0, y - Math.max(+e.year, y0)); }
      }
      return base * Math.pow(1 + inc, k);
    }
    function closeRow(isEnd) {
      if (!row) return;
      var vp = valuePrice(row.year, isEnd);
      row.btc = btc; row.invested = invested; row.valuePrice = vp; row.value = btc * vp; row.sp = sp;
      row.avgPrice = row.boughtBtc > 0 ? row.deposit / row.boughtBtc : 0;
      row.multiple = (invested + startValue) > 0 ? row.value / (invested + startValue) : 0;
      if (goal > 0 && goalYear == null && btc >= goal - 1e-12) goalYear = row.year;
      rows.push(row);
    }
    for (var t = 0; t < N; t++) {
      var idx = mo0 + t, y = y0 + Math.floor(idx / 12), mo = idx % 12;
      if (!row || row.year !== y) {
        closeRow(false);
        row = { year: y, deposit: 0, boughtBtc: 0, oneOff: 0, paused: false, months: 0, phase: phaseLabel(I, y, cy) };
      }
      var p = P(y, mo), amt = rateFor(t, y);
      if (amt === 0) row.paused = true;
      if (t === 0 && +I.startAmount > 0) { amt += +I.startAmount; row.oneOff += +I.startAmount; }
      // Einmalkauf: im ersten Planmonat des Jahres
      if (t === 0 || mo === 0) for (var j = 0; j < ev.length; j++) if (ev[j].type === "buy" && +ev[j].year === y) { amt += +ev[j].amount; row.oneOff += +ev[j].amount; }
      if (spOn) sp = t === 0 ? startValue : sp * spM;    // S&P: startet mit dem Wert des Startbestands; dann je Monat erst Rendite, dann Einzahlung
      if (amt > 0) { var b = amt / p; btc += b; bought += b; invested += amt; row.deposit += amt; row.boughtBtc += b; if (spOn) sp += amt; }
      row.months++;
      if (p < minP) minP = p; if (p > maxP) maxP = p;
    }
    if (spOn) sp *= spM;                                 // letzter Monat bis zum Enddatum
    closeRow(true);
    var last = rows[rows.length - 1], endPrice = last.valuePrice, valueEnd = btc * endPrice, capital = invested + startValue;
    return {
      input: I, rows: rows, startYear: y0, endYear: last.year, startMonth: mo0 + 1,
      endDate: { year: yEndDate, month: moEnd + 1 }, endInPast: endInPast, startsInPast: m.daysSince(Date.UTC(y0, mo0, 1)) <= today,
      btc: btc, boughtBtc: bought, invested: invested, startValue: startValue, capital: capital,
      valueEnd: valueEnd, endPrice: endPrice, valueToday: btc * m.spot(I.cur),
      avgPrice: bought > 0 ? invested / bought : 0, multiple: capital > 0 ? valueEnd / capital : 0,
      gain: valueEnd - capital, minPrice: minP, maxPrice: maxP,
      goal: goal, goalYear: goalYear,
      sp: spOn ? { on: true, rate: +I.spReturn || 0, value: sp, diff: valueEnd - sp } : { on: false },
      ok: valueEnd > capital
    };
  }
  function phaseLabel(I, y, cy) {
    if (y <= cy) return "Historie";
    return I.model === "cycle" ? (y > cy + 1 ? BN.model.phase(y) : "Start") : I.model === "median" ? "Median" : "Unteres Band";
  }

  BN.calc.dca = { DEFAULTS: DEFAULTS, MONTHS: MONTHS, run: run, monthPricer: monthPricer };
})(typeof window !== "undefined" ? window : globalThis);
