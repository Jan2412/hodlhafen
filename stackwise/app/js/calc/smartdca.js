/* Sparplan nach Bewertung (Rückblick): fester Sparplan gegen einen Plan, der unter dem Power-Law-Fair-Value mehr
   und darüber weniger kauft. Beide bekommen jeden Monat denselben Betrag; was der Bewertungsplan nicht ausgibt,
   bleibt als Bargeld-Reserve (ohne Zinsen) und wird später nachgekauft. So gibt es keinen Blick in die Zukunft. */
(function (root) {
  var BN = root.BN = root.BN || {}; BN.calc = BN.calc || {};
  var STRENGTH = {
    sanft: { label: "Sanft", k: 1, cap: 2, txt: "Gewicht = Fair Value ÷ Kurs, höchstens 2×" },
    normal: { label: "Normal", k: 2, cap: 3, txt: "Gewicht = (Fair Value ÷ Kurs)², höchstens 3×" },
    stark: { label: "Stark", k: 3, cap: 5, txt: "Gewicht = (Fair Value ÷ Kurs)³, höchstens 5×" }
  };
  var DEFAULTS = { start: "2020-01", monthly: 100, strength: "normal" };
  var FIRST = "2013-01";

  function weight(mult, s) { var S = STRENGTH[s] || STRENGTH.normal; return Math.min(S.cap, Math.pow(1 / mult, S.k)); }

  function months(start, today) {
    var a = String(start || DEFAULTS.start).split("-"), y = +a[0], m = +a[1] || 1, out = [];
    if (!(y >= 2013)) { y = 2013; m = 1; }
    var ty = today.getUTCFullYear(), tm = today.getUTCMonth() + 1;
    while (y < ty || (y === ty && m <= tm)) { out.push([y, m]); m++; if (m > 12) { m = 1; y++; } }
    return out;
  }

  function run(inp) {
    var M = BN.model, I = Object.assign({}, DEFAULTS, inp), fx = M.fx(I.cur || "EUR"), amt = Math.max(0, +I.monthly || 0);
    var rows = [], fb = 0, sb = 0, cash = 0, inv = 0, spent = 0, maxCash = 0;
    months(I.start, M.D.today).forEach(function (ym) {
      var d = M.daysSince(Date.UTC(ym[0], ym[1] - 1, 1)), pu = M.histUSD(d), P = pu * fx, mult = pu / M.fairUSD(d);
      var w = weight(mult, I.strength);
      inv += amt; fb += amt / P;
      cash += amt; var buy = Math.min(cash, amt * w); cash -= buy; spent += buy; sb += buy / P;
      if (cash > maxCash) maxCash = cash;
      rows.push({ month: ym[0] + "-" + (ym[1] < 10 ? "0" : "") + ym[1], year: ym[0], price: P, mult: mult, weight: w, buy: buy, cash: cash, fixBtc: fb, smartBtc: sb, invested: inv });
    });
    var spot = M.spot(I.cur || "EUR");
    var fixed = { btc: fb, invested: inv, value: fb * spot, avg: fb > 0 ? inv / fb : 0 };
    var smart = { btc: sb, spent: spent, cash: cash, invested: inv, value: sb * spot + cash, avg: sb > 0 ? spent / sb : 0, maxCash: maxCash };
    return { input: I, rows: rows, fixed: fixed, smart: smart, spot: spot, moreBtc: fb > 0 ? sb / fb - 1 : 0, moreValue: fixed.value > 0 ? smart.value / fixed.value - 1 : 0 };
  }

  BN.calc.smartdca = { STRENGTH: STRENGTH, DEFAULTS: DEFAULTS, FIRST: FIRST, weight: weight, run: run };
})(typeof window !== "undefined" ? window : globalThis);
