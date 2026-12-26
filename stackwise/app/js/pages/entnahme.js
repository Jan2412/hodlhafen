/* Entnahmeplan – Seitenkonfiguration */
(function () {
  var F = BN.fmt, C = BN.calc.entnahme;
  var y0 = function (I) { return I.startYear || BN.model.currentYear() + 1; };
  var tranchesActive = function (I) { return !!(I.tranchesOn && I.tranches && I.tranches.length); };
  var totalBtc = function (I) { return tranchesActive(I) ? I.tranches.reduce(function (s, t) { return s + (+t.btc || 0); }, 0) : I.btc; };

  // Kaufkraft, in der Bedarf und „real“ gelten
  var base = function (I, y) { return I.needBase === "start" ? "Kaufkraft " + y : "heutiger Kaufkraft"; };

  // „Reicht bis“ als Zahl: reicht es über die ganze Laufzeit, zählt das Laufzeitende
  function reachN(r) { return r.reachYear == null ? r.startYear - 1 : r.reachYear; }

  BN.calcPage({
    id: "entnahme", title: "Entnahmeplan", group: "Rechner",
    lead: "Von Bitcoin leben: Jedes Jahr verkaufst du so viel, wie du nach Steuern brauchst. Wie lange reicht dein Bestand?",
    help: "<p>Am 1. Januar jedes Jahres verkauft der Plan so viel Bitcoin, dass nach Steuern genau dein Netto-Bedarf übrig bleibt. Den Bedarf gibst du in heutiger Kaufkraft an, er steigt jedes Jahr mit der Inflation. Unter „Inflation“ kannst du das ändern oder abschalten. Steigt der Kurs, reicht ein kleinerer Teil deines Bestands – fällt er, musst du mehr verkaufen.</p>" +
      "<p><b>Steuern (vereinfacht):</b> Deutschland – Gewinne aus Bitcoin, die du länger als ein Jahr hältst, sind steuerfrei. Bei kürzerer Haltedauer gilt die Freigrenze von 1.000 € Gewinn pro Jahr: Liegt der Gewinn darunter, ist er frei, erreicht er sie, wird der <i>ganze</i> Gewinn versteuert. Weil der Plan am 1.1. verkauft, gilt ein Kauf als über ein Jahr alt, wenn das Kaufjahr mindestens zwei Jahre vor dem Verkaufsjahr liegt. Ohne Angaben zum Kauf geht der Plan davon aus, dass dein Bestand schon länger als ein Jahr liegt. " +
      "Österreich – 27,5 % auf den Gewinn, Altbestand (gekauft vor dem 1.3.2021) frei. Schweiz – privat steuerfrei. USA – vereinfacht 15 % auf den Gewinn. Andere Länder – eigener Satz auf den Gewinn. Ohne Einstandskurs zählt außerhalb Deutschlands der ganze Erlös als Gewinn (vorsichtig gerechnet).</p>" +
      "<p>Mit Kaufposten (Tranchen) verkauft der Plan die ältesten zuerst (FIFO) und prüft für jeden Posten die Haltefrist.</p>",
    calc: C,
    onInput: function (I, id) {
      if (id === "country" && C.COUNTRIES[I.country]) I.taxRate = C.COUNTRIES[I.country].rate;
      if (id === "tranchesOn" && I.tranchesOn && (!I.tranches || !I.tranches.length)) {
        I.tranches = [{ btc: I.btc, kaufjahr: BN.model.currentYear() - 2, kaufkurs: Math.round(BN.model.spot(I.cur || BN.state.cur)) }];
      }
      return I;
    },
    sentence: function (I) {
      var s = tranchesActive(I) ? ["Ich habe " + F.btc(totalBtc(I), 4) + " in Kaufposten"] : ["Ich habe ", { f: "btc" }];
      return s.concat([" und brauche ab ", { f: "startYear" }, " jedes Jahr ", { f: "need" }, " netto zum Leben" + (I.inflationOn && I.needBase !== "start" ? " (heutige Kaufkraft), " : ", "), { f: "years" }, " lang" ].concat(I.inflationOn ? [". Mein Bedarf steigt jährlich um ", { f: "inflation" }] : [" (ohne Inflation)"]).concat([". Steuerland: ", { f: "country" }, "."]));
    },
    fields: function (I) {
      var cy = BN.model.currentYear();
      return [
        { label: "Grunddaten", items: [
          { id: "btc", mine: true, label: "Bitcoin-Bestand", type: "btc", dec: 4, min: 0, max: 10000, show: function (I) { return !tranchesActive(I); } },
          { id: "need", label: "Jahresbedarf netto", type: "money", min: 0, help: "Was du nach Steuern zum Leben brauchst. Kreditraten, Krankenversicherung und Rücklagen gehören dazu." },
          { id: "startYear", label: "Startjahr", type: "year", min: cy, max: cy + 40 },
          { id: "years", label: "Laufzeit", type: "num", suffix: "Jahre", min: 1, max: 60 }
        ] },
        Object.assign(BN.modelFields(), { inSimple: true }),
        { label: "Steuern", inSimple: true, open: false, sub: function (I) { return C.COUNTRIES[I.country].label + (I.country === "CH" ? "" : " · " + F.num(I.taxRate, 1) + "\u00a0%"); }, items: [
          { id: "country", label: "Land", type: "select", options: Object.keys(C.COUNTRIES).map(function (k) { return { v: k, l: C.COUNTRIES[k].label }; }) },
          { id: "taxRate", label: "Steuersatz auf Bitcoin-Gewinne", type: "pct", dec: 2, min: 0, max: 60, show: function (I) { return I.country !== "CH"; },
            help: "DE: Einkommensteuersatz inkl. Soli/Kirchensteuer, Standard 26 %. AT: 27,5 %. US vereinfacht 15 % (langfristig 0/15/20 %)." },
          { id: "freigrenze", label: "Freigrenze pro Jahr", type: "money", min: 0, show: function (I) { return I.country === "DE"; }, help: "Freigrenze, kein Freibetrag: Ab dieser Summe ist der ganze Gewinn steuerpflichtig. Zusammen veranlagt und der Bestand gehört beiden je zur Hälfte: 2.000 €." },
          { id: "buyPrice", label: "Einstandskurs (optional)", type: "money", min: 0, show: function (I) { return !tranchesActive(I) && I.country !== "CH"; }, help: "Durchschnittlicher Kaufkurs je BTC. 0 = unbekannt." },
          { id: "buyYear", label: "Kaufjahr (optional)", type: "num", min: 0, max: cy + 1, show: function (I) { return !tranchesActive(I) && (I.country === "DE" || I.country === "AT"); }, help: "0 = unbekannt. In Deutschland zählt der Kauf nur mit Kurs und Jahr, sonst gilt der Bestand als über ein Jahr alt." },
          { id: "atAlt", label: "Bestand vor dem 1.3.2021 gekauft (Altbestand, steuerfrei)", type: "check", show: function (I) { return I.country === "AT" && !tranchesActive(I); } }
        ] },
        { label: "Inflation", inSimple: true, open: false, sub: function (I) { return I.inflationOn ? F.num(I.inflation, 1) + " % pro Jahr" : "aus"; }, items: [
          { id: "inflationOn", label: "Inflation einrechnen (Bedarf steigt jedes Jahr)", type: "check" },
          { id: "inflation", label: "Bedarf steigt jährlich um", type: "pct", dec: 1, min: 0, max: 20, show: function (I) { return I.inflationOn; } },
          { id: "needBase", label: "Bedarf gilt in Kaufkraft", type: "seg", options: [{ v: "today", l: "von heute" }, { v: "start", l: "des Startjahrs" }], show: function (I) { return I.inflationOn; } },
          { id: "realTerms", label: "Netto in " + (I.needBase === "start" ? "Kaufkraft des Startjahrs" : "heutiger Kaufkraft") + " zeigen", type: "check", show: function (I) { return I.inflationOn; } }
        ] },
        { label: "Kaufposten (Tranchen)", pro: true, open: false, items: [
          { id: "tranchesOn", label: "Mit einzelnen Kaufposten rechnen (FIFO, Haltefrist je Posten)", type: "check", help: "Die Posten bearbeitest du unten im Abschnitt „Deine Kaufposten“." }
        ] },
        { label: "Vermögenssteuer", pro: true, open: false, items: [
          { id: "wealthTax", label: "Vermögenssteuer einrechnen (wird zusätzlich verkauft)", type: "check" },
          { id: "wealthTaxRate", label: "Satz", type: "pct", dec: 2, min: 0, max: 10, show: function (I) { return I.wealthTax; }, help: "z. B. Spanien ca. 0,2–3,5 %, Schweiz je nach Kanton" },
          { id: "wealthTaxFree", label: "Freibetrag", type: "money", min: 0, show: function (I) { return I.wealthTax; } }
        ] }
      ];
    },
    hero: function (r, I) {
      var n = r.rows.length, tone, value, label, t;
      if (r.reachYear == null) { tone = "bad"; value = "–"; label = "reicht nicht für das erste Jahr"; }
      else { value = "bis " + r.reachYear; label = r.ok ? "reicht dein Bitcoin – die ganze Laufzeit" : "reicht dein Bitcoin – " + (r.missingYears === 1 ? "1 Jahr fehlt" : r.missingYears + " Jahre fehlen"); tone = r.ok ? "good" : r.missingYears <= Math.max(1, Math.round(n * 0.2)) ? "warn" : "bad"; }
      if (r.ok) t = "Du verkaufst über " + n + " Jahre brutto " + F.money(r.totals.gross) + (r.totals.tax + r.totals.wealthTax > 0.5 ? ", davon gehen " + F.money(r.totals.tax + r.totals.wealthTax) + " an Steuern." : ", komplett steuerfrei.") + " Am Ende bleiben " + F.btc(r.totals.btcLeft) + " im Wert von " + F.money(r.totals.valueLeft) + ".";
      else t = "Ab " + r.firstShort.year + " fehlt Geld: Der Rest deckt in diesem Jahr noch " + F.pct(r.firstShort.share, 0) + " deines Bedarfs, danach ist dein Bestand aufgebraucht. Senke den Bedarf, verkürze die Laufzeit oder prüfe den Stress-Test.";
      return { value: value, label: label, tone: tone, text: t };
    },
    kpis: function (r, I) {
      var defl = I.inflationOn && I.inflation > 0;
      return [
        { label: "Netto gesamt", value: F.money(r.totals.net), sub: defl ? F.money(r.totals.netReal) + " in " + base(I, r.startYear) : null },
        { label: "Steuern gesamt", value: F.money(r.totals.tax + r.totals.wealthTax), sub: r.totals.wealthTax > 0 ? "davon Vermögenssteuer " + F.money(r.totals.wealthTax) : r.totals.gross > 0 ? F.pct(r.totals.tax / r.totals.gross) + " der Verkäufe" : null },
        { label: "Bitcoin " + r.endYear, value: F.btc(r.totals.btcLeft), sub: "Wert " + F.money(r.totals.valueLeft) },
        { label: "Reicht bis", value: r.reachYear == null ? "–" : String(r.reachYear), sub: r.ok ? "Laufzeitende" : "Laufzeit bis " + r.endYear, tone: r.ok ? "good" : "bad" }
      ];
    },
    compareKpis: function (r) {
      return [
        { label: "Reicht bis", value: r.reachYear == null ? "–" : r.reachYear + (r.ok ? " (ganz)" : ""), n: reachN(r), better: 1 },
        { label: "Netto gesamt", value: F.money(r.totals.net), n: r.totals.net, better: 1 },
        { label: "Steuern gesamt", value: F.money(r.totals.tax + r.totals.wealthTax), n: r.totals.tax + r.totals.wealthTax, better: -1 },
        { label: "Bitcoin " + r.endYear, value: F.btc(r.totals.btcLeft), n: r.totals.btcLeft, better: 1 },
        { label: "Restwert " + r.endYear, value: F.money(r.totals.valueLeft), n: r.totals.valueLeft, better: 1 }
      ];
    },
    scenario: {
      headline: "Reicht am längsten",
      sellOrBorrow: true,
      goals: [
        { id: "limit", label: "Mehr Puffer im Crash", heavy: true, name: function () { return "Belastungsgrenze"; }, get: function (r, I, X) { return Math.round(X.limit(I) * 100); }, fmt: function (v) { return v > 0 ? "bis −" + v + "\u00a0%" : "kein Puffer"; }, diff: function (v) { return v + " Punkte"; }, better: 1 },
        { id: "reach", label: "Geld reicht länger", name: function () { return "Geld reicht bis"; }, get: function (r) { return reachN(r); }, fmt: function (v) { return String(v); }, diff: function (v) { return v + (v === 1 ? " Jahr" : " Jahre"); }, better: 1 },
        { id: "end", label: "Mehr am Ende", name: function (r) { return "Restwert " + r.endYear; }, get: function (r) { return r.totals.valueLeft; }, fmt: F.money, diff: F.money, better: 1 }
      ],
      changes: function (I) {
        var y0 = I.startYear || BN.model.currentYear() + 1, n = function (v) { return F.num(v, 4).replace(/,?0+$/, ""); };
        return [
          { group: "Start", label: "2 Jahre später beginnen", I: { startYear: y0 + 2 } },
          { group: "Start", label: "2 Jahre früher beginnen", I: { startYear: Math.max(BN.model.currentYear(), y0 - 2) } },
          { group: "Laufzeit", label: (+I.years + 5) + " statt " + I.years + " Jahre Laufzeit", I: { years: +I.years + 5 } },
          { group: "Laufzeit", label: Math.max(1, I.years - 5) + " statt " + I.years + " Jahre Laufzeit", I: { years: Math.max(1, I.years - 5) } },
          { group: "Bitcoin-Bestand", label: n(I.btc * 1.25) + " statt " + n(I.btc) + " BTC", I: { btc: Math.round(I.btc * 1.25 * 1e8) / 1e8 } },
          { group: "Bitcoin-Bestand", label: n(I.btc * 0.75) + " statt " + n(I.btc) + " BTC", I: { btc: Math.round(I.btc * 0.75 * 1e8) / 1e8 } },
          { group: "Entnahme im Jahr", label: "Entnahme " + F.money(Math.round(I.need * 0.9)) + " statt " + F.money(I.need) + " im Jahr", I: { need: Math.round(I.need * 0.9) } },
          { group: "Entnahme im Jahr", label: "Entnahme " + F.money(Math.round(I.need * 1.1)) + " statt " + F.money(I.need) + " im Jahr", I: { need: Math.round(I.need * 1.1) } }
        ];
      }
    },
    charts: function (r, I) {
      var years = r.rows.map(function (x) { return x.year; }), ui = BN.ui;
      var money = function (c) { return c.dataset.label + ": " + F.money(c.parsed.y); };
      var bars = [
        { label: I.realTerms ? "Netto (in " + base(I, r.startYear) + ")" : "Netto", data: r.rows.map(function (x) { return I.realTerms ? x.cash : x.net; }), backgroundColor: ui.col("good"), stack: "s" },
        { label: "Steuer auf Gewinne", data: r.rows.map(function (x) { return x.tax; }), backgroundColor: ui.col("bad"), stack: "s" }
      ];
      if (I.wealthTax) bars.splice(1, 0, { label: "Vermögenssteuer", data: r.rows.map(function (x) { return x.wealthTax; }), backgroundColor: ui.col("violet"), stack: "s" });
      if (!r.ok) bars.push({ label: "fehlt", data: r.rows.map(function (x) { return x.shortfall; }), backgroundColor: "rgba(140,140,140,.35)", stack: "s" });
      return [
        { label: "Restwert und Entnahmen", note: "Fläche: Wert deiner restlichen Bitcoin nach dem Verkauf. Linie: alles, was du bis dahin netto entnommen hast.", config: {
          type: "line", data: { labels: years, datasets: [
            { label: "Restwert Bitcoin", data: r.rows.map(function (x) { return x.valueLeft; }), borderColor: ui.col("btc"), backgroundColor: "rgba(242,169,0,.18)", fill: "origin", pointRadius: 0, borderWidth: 2.5, tension: 0.2 },
            { label: "Netto entnommen (kumuliert)", data: r.rows.map(function (x) { return x.cumNet; }), borderColor: ui.col("blue"), pointRadius: 0, borderWidth: 2, tension: 0.2 }
          ] }, options: { scales: { x: {}, y: { ticks: { callback: function (v) { return F.short(v); } } } }, plugins: { tooltip: { callbacks: { label: money } } } }
        } },
        { label: "Netto und Steuer", note: "Was du jedes Jahr verkaufst: dein Netto plus die Steuern darauf." + (r.ok ? "" : " Grau: der Teil des Bedarfs, der nicht mehr gedeckt ist."), config: {
          type: "bar", data: { labels: years, datasets: bars },
          options: { scales: { x: { stacked: true }, y: { stacked: true, ticks: { callback: function (v) { return F.short(v); } } } }, plugins: { tooltip: { callbacks: { label: money } } } }
        } }
      ];
    },
    rowClass: function (x) { return x.shortfall > 0.5 ? "c-bad" : ""; },
    keep: ["portfolio", "net", "btc", "tax", "btcReturn", "price", "gross"],
    columns: function (r, I) {
      return [
        { id: "year", label: "Jahr", fmt: function (x) { return x.year + (I.model === "cycle" ? " · " + x.phase : ""); } },
        { id: "price", label: "BTC-Kurs", fmt: function (x) { return F.money(x.price); } },
        BN.returnColumn(I),
        { id: "portfolio", label: "Portfolio", fmt: function (x) { return F.money(x.portfolio); } },
        { id: "need", label: "Bedarf", fmt: function (x) { return F.money(x.need); }, def: false },
        { id: "gross", label: "Brutto", fmt: function (x) { return F.money(x.gross); } },
        { id: "tax", label: "Steuer", fmt: function (x) { return F.money(x.tax); } },
        { id: "net", label: "Netto", fmt: function (x) { return F.money(x.net); } },
        { id: "cash", label: "Netto (in " + base(I, r.startYear) + ")", fmt: function (x) { return F.money(x.cash); }, def: false },
        { id: "sold", label: "Verkauft", fmt: function (x) { return F.num(x.sold, 4) + " BTC"; } },
        { id: "taxFree", label: "davon steuerfrei", short: "steuerfrei", fmt: function (x) { return F.money(x.taxFree); } },
        { id: "btc", label: "Verbleibend", fmt: function (x) { return F.num(x.btc, 4) + " BTC"; } },
        { id: "valueLeft", label: "Restwert", fmt: function (x) { return F.money(x.valueLeft); }, def: false },
        { id: "wealthTax", label: "Vermögenssteuer", short: "Verm.-Steuer", fmt: function (x) { return F.money(x.wealthTax); }, def: !!I.wealthTax },
        { id: "shortfall", label: "Fehlt", fmt: function (x) { return x.shortfall > 0.5 ? F.money(x.shortfall) : "–"; }, def: false }
      ];
    },
    whatif: [
      { id: "floor", label: function (I) { return "Kurs fällt im Korrekturjahr (" + BN.model.nextCorrectionYear(y0(I)) + ") aufs untere Band"; },
        apply: function (I) { return Object.assign({}, I, { crashes: (I.crashes || []).concat([BN.model.floorCrash(BN.model.nextCorrectionYear(y0(I)), { model: I.model, own: I.ownReturn, fromToday: I.fromToday, custom: I.custom })]) }); } },
      { id: "need10", label: function (I) { return "Bedarf 10 % höher (" + F.money(I.need * 1.1) + ")"; }, apply: function (I) { return Object.assign({}, I, { need: I.need * 1.1 }); } }
    ],
    events: [
      { type: "teilzeit", label: "Teilzeit-Phase (geringerer Bedarf)", range: true, amountLabel: "Bedarf pro Jahr", hint: "Betrag in derselben Kaufkraft wie dein Bedarf – z. B. weil du nebenbei noch verdienst.", defAmount: 20000 },
      { type: "ausgabe", label: "Einmalige Ausgabe", range: false, amountLabel: "Betrag", hint: "z. B. Auto, Renovierung – wird zusätzlich netto entnommen." },
      { type: "einnahme", label: "Einmalige Einnahme", range: false, amountLabel: "Betrag", hint: "z. B. Erbschaft – deckt zuerst den Bedarf dieses Jahres, der Rest wird in Bitcoin angelegt." },
      { type: "bedarf", label: "Anderer Bedarf ab Jahr", range: false, amountLabel: "neuer Bedarf pro Jahr", hint: "Gilt ab diesem Jahr dauerhaft, in derselben Kaufkraft wie dein Bedarf." }
    ],
    stress: {
      rule: "Grün heißt: Dein Bitcoin reicht bis zum Ende der Laufzeit.",
      success: function (r) { return r.ok; },
      score: function (r) { return r.ok ? 1 / (1 + r.totals.valueLeft) : 1 + r.missingYears; },
      metric: function (r) { return r.reachYear == null ? "reicht nicht für das erste Jahr" : r.ok ? "reicht bis " + r.endYear + ", Rest " + F.money(r.totals.valueLeft) : "reicht bis " + r.reachYear + " (" + (r.missingYears === 1 ? "1 Jahr fehlt" : r.missingYears + " Jahre fehlen") + ")"; },
      value: function (r) { return r.rows.map(function (x) { return x.valueLeft; }); },
      mcLabel: "der Verläufe, in denen dein Bitcoin bis zum Ende reicht",
      levers: [
        { label: "Bedarf −10 %", apply: function (I) { return Object.assign({}, I, { need: Math.round(I.need * 0.9) }); } },
        { label: "Bedarf −20 %", apply: function (I) { return Object.assign({}, I, { need: Math.round(I.need * 0.8) }); } }
      ]
    },
    // Editor für die Kaufposten (nur wenn eingeschaltet)
    extra: function (r, I, set) {
      if (!I.tranchesOn) return null;
      var h = BN.ui.h, T = (I.tranches || []).slice(), cy = BN.model.currentYear();
      var box = h("section", { class: "card" }, [h("h2", {}, ["Deine Kaufposten", null]),
        h("p", { class: "mut sm" }, ["Verkauft wird FIFO: der älteste Posten zuerst. In Deutschland ist ein Posten steuerfrei, wenn das Kaufjahr mindestens zwei Jahre vor dem Verkaufsjahr liegt; in Österreich gelten Käufe bis 2020 als Altbestand. Kaufkurs in " + F.sym() + " je BTC."])]);
      var list = h("div", { class: "evlist" });
      T.forEach(function (t, i) {
        var upd = function (k, v) { var n = T.slice(); n[i] = Object.assign({}, t); n[i][k] = v; set("tranches", n); };
        list.appendChild(h("div", { class: "evrow" }, [
          BN.ui.input({ id: "btc", label: "BTC", type: "btc", dec: 4, min: 0, max: 10000 }, t, upd, true),
          h("span", {}, [" gekauft "]), BN.ui.input({ id: "kaufjahr", label: "Kaufjahr", type: "year", min: 2009, max: cy + 1 }, t, upd, true),
          h("span", {}, [" zu "]), BN.ui.input({ id: "kaufkurs", label: "Kaufkurs", type: "money", min: 0 }, t, upd, true),
          h("button", { class: "lnk", "aria-label": "Kaufposten löschen", onclick: function () { var n = T.slice(); n.splice(i, 1); set("tranches", n); } }, ["Entfernen"])
        ]));
      });
      if (!T.length) list.appendChild(h("p", { class: "mut" }, ["Noch kein Kaufposten – solange rechnet der Plan mit deinem Bestand oben."]));
      box.appendChild(list);
      box.appendChild(h("div", { class: "row" }, [
        h("button", { class: "btn", onclick: function () { set("tranches", T.concat([{ btc: 0.1, kaufjahr: cy, kaufkurs: Math.round(BN.model.spot(BN.state.cur)) }])); } }, ["+ Kaufposten"]),
        h("span", { class: "mut sm" }, [" Summe: " + F.btc(totalBtc(I), 4)])
      ]));
      return box;
    }
  });
})();
