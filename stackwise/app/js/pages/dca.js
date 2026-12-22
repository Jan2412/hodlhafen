/* DCA-Plan – Seitenkonfiguration */
(function () {
  var F = BN.fmt, C = BN.calc.dca;
  var mName = function (mo) { return C.MONTHS[(mo - 1) % 12]; };
  var dateTxt = function (d) { return mName(d.month) + " " + d.year; };
  var lastTxt = function (r) { var mo = r.endDate.month - 1, y = r.endDate.year; if (mo < 1) { mo = 12; y--; } return mName(mo) + " " + y; };
  var y0Of = function (I) { return +(I.startYear || BN.model.currentYear() + 1); };

  BN.calcPage({
    id: "dca", title: "DCA-Plan", group: "Strategien",
    lead: "Jeden Monat einen festen Betrag in Bitcoin – sieh, wie viel du am Ende hättest.",
    help: "<p>Beim Sparplan (Dollar-Cost-Averaging) kaufst du jeden Monat für denselben Betrag. Ist der Kurs niedrig, bekommst du mehr Bitcoin, ist er hoch, weniger. So glättest du den Einstiegskurs.</p>" +
      "<p>Liegt der Start in der Vergangenheit, rechnet der Plan mit echten historischen Kursen (Monatsanfang). Für die Zukunft gilt für alle Käufe eines Jahres der Modellkurs dieses Jahres (1. Januar); der Wert am Ende ist dein Bestand mal Kurs des letzten Planjahres. Ein Startbestand in BTC zählt mit seinem Wert zum Start als Einsatz, ein Einmalbetrag wird im ersten Monat gekauft.</p>" +
      "<p>Zum Vergleich rechnet der Plan dieselben Einzahlungen in einen S&amp;P-500-Fonds mit fester Rendite (Standard 10 % p. a., monatlich verzinst, ohne Kosten und Steuern).</p>",
    calc: C,
    defaults: { startYear: BN.model.currentYear() + 1 },
    sentence: function () {
      return ["Ich spare ab ", { f: "startMonth" }, " ", { f: "startYear" }, " jeden Monat ", { f: "rate" }, " in Bitcoin, ", { f: "years" }, " lang, und erhöhe die Rate jedes Jahr um ", { f: "increase" }, "."];
    },
    fields: function () {
      var cy = BN.model.currentYear();
      return [
        { label: "Sparplan", items: [
          { id: "rate", label: "Sparrate pro Monat", type: "money", min: 0, max: 1e7 },
          { id: "startMonth", label: "Startmonat", type: "select", options: C.MONTHS.map(function (n, i) { return { v: i + 1, l: n }; }) },
          { id: "startYear", label: "Startjahr", type: "year", min: 2012, max: cy + 40, help: "Liegt der Start in der Vergangenheit, zählen echte Kurse." },
          { id: "years", label: "Dauer", type: "num", suffix: "Jahre", min: 1, max: 50 },
          { id: "increase", label: "Sparrate steigt jährlich um", type: "pct", dec: 1, min: 0, max: 50 },
          { id: "startBtc", mine: true, label: "Bitcoin, die du schon hast", type: "btc", dec: 4, min: 0, max: 10000 },
          { id: "startAmount", label: "Einmalbetrag zum Start", type: "money", min: 0, help: "wird im ersten Monat zusätzlich gekauft" },
          { id: "goalBtc", label: "Sparziel (optional)", type: "btc", dec: 4, min: 0, max: 10000, help: "0 = kein Ziel" }
        ] },
        { label: "Vergleich mit dem S&P 500", open: false, sub: function (I) { return I.spOn ? F.num(I.spReturn, 1) + " % p. a." : "aus"; }, items: [
          { id: "spOn", label: "Dieselben Einzahlungen im S&P 500 zeigen", type: "check", help: "Bitcoin, die du schon hast, zählen auf beiden Seiten mit ihrem Wert zu Beginn." },
          { id: "spReturn", label: "Rendite S&P 500", type: "pct", dec: 1, min: -20, max: 30, show: function (I) { return I.spOn; }, help: "langjähriger Schnitt rund 10 % p. a. (nominal, Dividenden reinvestiert)" }
        ] },
        Object.assign(BN.modelFields(), { inSimple: true })
      ];
    },
    hero: function (r) {
      var tone = r.multiple >= 1.5 ? "good" : r.multiple >= 1 ? "warn" : "bad";
      var t = "Du zahlst von " + mName(r.startMonth) + " " + r.startYear + " bis " + lastTxt(r) + " insgesamt " + F.money(r.invested) + " ein und kaufst dafür " + F.btc(r.boughtBtc) +
        " zum Durchschnittskurs von " + F.money(r.avgPrice) + ". " + (r.endInPast ? "Wert am Ende (" + dateTxt(r.endDate) + ", echter Kurs): " : "Wert am Ende laut Kursmodell (Kurs " + r.endYear + "): ") + F.money(r.valueEnd) +
        (r.multiple >= 1 ? " – das " + F.num(r.multiple, 1) + "-Fache deines Einsatzes." : " – weniger, als du eingezahlt hast.");
      if (r.endInPast) t += " Heute wären die " + F.btc(r.btc) + " " + F.money(r.valueToday) + " wert.";
      if (r.goal > 0) t += r.goalYear ? " Dein Sparziel von " + F.btc(r.goal) + " erreichst du " + r.goalYear + "." : " Dein Sparziel von " + F.btc(r.goal) + " erreichst du in dieser Zeit nicht.";
      return { value: F.btc(r.btc), label: "BTC am Ende (" + lastTxt(r) + ")", tone: tone, text: t };
    },
    kpis: function (r) {
      return [
        { label: "Investiert gesamt", value: F.money(r.invested), sub: r.startValue > 0 ? "plus Startbestand im Wert von " + F.money(r.startValue) : r.rows.length + (r.rows.length === 1 ? " Kalenderjahr" : " Kalenderjahre") },
        { label: "Wert am Ende", value: F.money(r.valueEnd), sub: "Kurs " + F.money(r.endPrice) },
        { label: "Durchschnittskaufkurs", value: F.money(r.avgPrice), sub: "Spanne " + F.short(r.minPrice) + " bis " + F.short(r.maxPrice) },
        { label: "Vervielfachung", value: F.num(r.multiple, 2) + "×", sub: (r.gain >= 0 ? "Gewinn " : "Verlust ") + F.money(Math.abs(r.gain)), tone: r.multiple >= 1 ? "good" : "bad" }
      ].concat(r.sp.on ? [{ label: "Bitcoin vs. S&P 500", value: F.money(Math.abs(r.sp.diff)) + (r.sp.diff >= 0 ? " besser" : " schlechter"), sub: "S&P 500 bei " + F.num(r.sp.rate, 1) + " % p. a.: " + F.money(r.sp.value), tone: r.sp.diff >= 0 ? "good" : "bad" }] : [])
        .concat(r.goal > 0 ? [{ label: "Sparziel " + F.btc(r.goal), value: r.goalYear ? "erreicht " + r.goalYear : "nicht erreicht", sub: r.goalYear ? "" : "am Ende " + F.btc(r.btc), tone: r.goalYear ? "good" : "warn" }] : []);
    },
    compareKpis: function (r) {
      return [
        { label: "Wert am Ende (" + r.endYear + ")", value: F.money(r.valueEnd), n: r.valueEnd, better: 1 },
        { label: "Bitcoin am Ende", value: F.btc(r.btc), n: r.btc, better: 1 },
        { label: "Eingezahlt", value: F.money(r.invested), n: r.invested, better: 0 },
        { label: "Durchschnittskaufkurs", value: F.money(r.avgPrice), n: r.avgPrice, better: -1 },
        { label: "Vervielfachung", value: F.num(r.multiple, 2) + "×", n: r.multiple, better: 1 },
        { label: "Bitcoin vs. S&P 500", value: r.sp.on ? (r.sp.diff >= 0 ? "+" : "−") + F.money(Math.abs(r.sp.diff)) : "–" },
        { label: "Sparziel erreicht", value: r.goal > 0 ? (r.goalYear || "nein") + "" : "–" }
      ];
    },
    scenario: {
      headline: "Am meisten Vermögen", headlineIdx: 0,
      goals: [
        { id: "value", label: "Mehr Wert am Ende", name: function (r) { return "Wert am Ende (" + r.endYear + ")"; }, get: function (r) { return r.valueEnd; }, fmt: F.money, diff: F.money, better: 1 },
        { id: "btc", label: "Mehr Bitcoin", name: function () { return "Bitcoin am Ende"; }, get: function (r) { return r.btc; }, fmt: function (v) { return F.btc(v); }, diff: function (v) { return F.btc(v); }, better: 1 }
      ],
      changes: function (I) {
        var r10 = function (v) { return Math.max(10, Math.round(v / 10) * 10); }, sb = +I.startBtc || 0, sb2 = sb > 0 ? Math.round(sb * 1.25 * 1e4) / 1e4 : 0.1;
        return [
          { group: "Dauer", label: (+I.years + 5) + " statt " + I.years + " Jahre", I: { years: +I.years + 5 } },
          { group: "Dauer", label: Math.max(1, +I.years - 5) + " statt " + I.years + " Jahre", I: { years: Math.max(1, +I.years - 5) } },
          { group: "Startbestand", label: F.num(sb2, 4).replace(/,?0+$/, "") + " statt " + F.num(sb, 4).replace(/,?0+$/, "").replace(/^$/, "0") + " BTC zu Beginn", I: { startBtc: sb2 } },
          { group: "Sparrate", label: "Sparrate " + F.money(r10(I.rate * 1.25)) + " statt " + F.money(I.rate), I: { rate: r10(I.rate * 1.25) } },
          { group: "Sparrate", label: "Sparrate " + F.money(r10(I.rate * 0.75)) + " statt " + F.money(I.rate), I: { rate: r10(I.rate * 0.75) } }
        ];
      }
    },
    charts: function (r) {
      var years = r.rows.map(function (x) { return x.year; }), ui = BN.ui;
      var tip = function (c) { return c.dataset.label + ": " + F.money(c.parsed.y); };
      return [
        { label: "Wert vs. Einzahlungen", note: "Projektionsjahre: Bestand am Jahresende × Kurs des Jahres (1. Januar), vergangene Jahre mit echtem Kurs zum Jahresende. Die Fläche zwischen Bitcoin und Einzahlungen ist dein Gewinn oder Verlust." + (r.sp.on ? " Blau: dieselben Einzahlungen im S&P 500" + (r.startValue > 0 ? ", dazu der Wert deines Startbestands zu Beginn." : ".") : ""), config: {
          type: "line", data: { labels: years, datasets: [
            { label: "Wert deiner Bitcoin", data: r.rows.map(function (x) { return x.value; }), borderColor: ui.col("btc"), backgroundColor: "rgba(242,169,0,.15)", fill: "+1", pointRadius: 2, borderWidth: 2.5, tension: 0.2 },
            { label: "Eingezahlt (inkl. Startbestand)", data: r.rows.map(function (x) { return x.invested + r.startValue; }), borderColor: ui.col("grey"), borderDash: [5, 4], pointRadius: 0, borderWidth: 2, stepped: false }
          ].concat(r.sp.on ? [{ label: "S&P 500 (" + F.num(r.sp.rate, 1) + " % p. a.)", data: r.rows.map(function (x, i) { return i === r.rows.length - 1 ? r.sp.value : x.sp; }), borderColor: ui.col("blue"), pointRadius: 0, borderWidth: 2, tension: 0.2 }] : []) }, options: { scales: { x: {}, y: { ticks: { callback: function (v) { return F.short(v); } } } }, plugins: { tooltip: { callbacks: { label: tip } } } }
        } },
        { label: "BTC-Bestand", note: "Balken: in diesem Jahr gekauft. Linie: Bestand zum Jahresende.", config: {
          type: "bar", data: { labels: years, datasets: [
            { type: "line", label: "Bestand", data: r.rows.map(function (x) { return x.btc; }), borderColor: ui.col("btc"), backgroundColor: ui.col("btc"), pointRadius: 2, borderWidth: 2.5, tension: 0.2, yAxisID: "y" },
            { type: "bar", label: "Gekauft im Jahr", data: r.rows.map(function (x) { return x.boughtBtc; }), backgroundColor: "rgba(77,124,254,.45)", yAxisID: "y" }
          ] }, options: { scales: { x: {}, y: { beginAtZero: true, ticks: { callback: function (v) { return F.num(v, v < 1 ? 3 : 2); } } } },
            plugins: { tooltip: { callbacks: { label: function (c) { return c.dataset.label + ": " + F.btc(c.parsed.y, 5); } } } } }
        } }
      ];
    },
    columns: function (r, I) {
      return [
        { id: "year", label: "Jahr", fmt: function (x) { return x.year + " · " + x.phase; } },
        { id: "deposit", label: "Eingezahlt", fmt: function (x) { return F.money(x.deposit) + (x.oneOff ? " (inkl. Einmalkauf)" : "") + (x.paused ? " · Pause" : ""); } },
        { id: "avgPrice", label: "Ø Kaufkurs", fmt: function (x) { return x.boughtBtc > 0 ? F.money(x.avgPrice) : "–"; } },
        { id: "boughtBtc", label: "Gekauft", fmt: function (x) { return F.num(x.boughtBtc, 5); } },
        { id: "btc", label: "BTC gesamt", fmt: function (x) { return F.num(x.btc, 5); } },
        { id: "invested", label: "Eingezahlt gesamt", fmt: function (x) { return F.money(x.invested); } },
        { id: "valuePrice", label: "Kurs Jahresende", fmt: function (x) { return F.money(x.valuePrice); }, def: false },
        { id: "value", label: "Wert", fmt: function (x) { return F.money(x.value); } },
        { id: "sp", label: "S&P 500", fmt: function (x) { return F.money(x.sp); }, def: false },
        { id: "multiple", label: "Faktor", fmt: function (x) { return F.num(x.multiple, 2) + "×"; } }
      ];
    },
    whatif: [
      { id: "floor", show: function (I) { return !C.run(I).endInPast; }, label: function () { return "Kurs nur am unteren Band"; }, apply: function (I) { return Object.assign({}, I, { model: "floor" }); } },
      { id: "endcrash", show: function (I) { return C.run(I).endYear > BN.model.currentYear(); }, label: function (I) { var r = C.run(I); return "Kurs halbiert sich im letzten Planjahr (" + r.endYear + ")"; },
        apply: function (I) { var r = C.run(I); return Object.assign({}, I, { crashes: (I.crashes || []).concat([{ year: r.endYear, depth: 0.5, recovery: 1 }]) }); } }
    ],
    events: [
      { type: "pause", label: "Sparpause", range: true, amount: false, hint: "keine Käufe in diesen Jahren" },
      { type: "rate", label: "Andere Sparrate", range: false, amountLabel: "pro Monat", defAmount: 400, hint: "gilt ab diesem Jahr" },
      { type: "buy", label: "Einmalkauf", range: false, amountLabel: "Betrag", defAmount: 5000, hint: "z. B. Bonus, Erbe" }
    ],
    stress: {
      rule: "Grün heißt: Am Ende ist dein Bitcoin mehr wert, als du eingezahlt hast.",
      success: function (r) { return r.ok; },
      score: function (r) { return r.valueEnd > 0 ? r.capital / r.valueEnd : 1e9; },
      metric: function (r) { return F.money(r.valueEnd) + " bei " + F.money(r.capital) + " Einsatz (" + F.num(r.multiple, 2) + "×)"; },
      value: function (r) { return r.rows.map(function (x) { return x.value; }); },
      mcLabel: "der Verläufe enden mit mehr Wert als eingezahlt",
      levers: [
        { label: "Sparrate +20 %", apply: function (I) { return Object.assign({}, I, { rate: Math.round(I.rate * 1.2) }); } },
        { label: "3 Jahre länger", apply: function (I) { return Object.assign({}, I, { years: (+I.years || 0) + 3 }); } }
      ]
    }
  });
})();
