/* Buy. Borrow. Die. – Seitenkonfiguration (Referenz für alle Rechner) */
(function () {
  var F = BN.fmt, C = BN.calc.bbd;
  var yrs = function (n) { return n === 1 ? "1 Jahr" : n + " Jahre"; };

  // Begriffe, die auf der Seite antippbar sind; stehen auch als Liste unter „So funktioniert’s“
  var TERMS = [
    { w: ["LTV"], t: "LTV (Loan to Value, Beleihungsquote)", d: "Dein Kredit geteilt durch den Wert deiner hinterlegten Bitcoin. Beispiel: 30.000 € Kredit auf Bitcoin im Wert von 100.000 € sind 30 % LTV. Er steigt, wenn du mehr leihst, wenn Zinsen dazukommen oder wenn der Kurs fällt. Je niedriger, desto sicherer." },
    { w: ["Margin-Call-Schwelle", "Margin-Call-Zone", "Margin Call", "mehr Sicherheit"], t: "Margin Call (Nachschussforderung)", d: "Erreicht der LTV diese Schwelle, verlangt der Kreditgeber mehr Sicherheit. Du musst dann meist kurzfristig Bitcoin nachlegen oder einen Teil des Kredits zurückzahlen. Schaffst du das nicht und der Kurs fällt weiter, droht die Liquidation." },
    { w: ["Liquidationsgrenze", "Liquidation"], t: "Liquidation (Zwangsverkauf)", d: "Erreicht der LTV diese Grenze, verkauft der Kreditgeber deine Bitcoin, um den Kredit zu decken. Das passiert automatisch und meist zu einem schlechten Kurs. Die verkauften Bitcoin sind weg, und der Verkauf kann Steuern auslösen." },
    { w: ["unteres Band", "unteren Band", "untere Band"], t: "Unteres Band", d: "Ein sehr niedriger Kurs, wie er in früheren Bärenmärkten ungefähr am Tiefpunkt stand. Der Rechner nimmt dafür einen festen Teil des Fair Value, einstellbar unter „Weitere Angaben“ beim Kursmodell. So siehst du, ob dein Kredit einen Absturz aushält. Der Kurs kann auch tiefer fallen." },
    { w: ["Bitcoin-Sicherheit", "als Sicherheit"], t: "Sicherheit (Collateral)", d: "Die Bitcoin, die du beim Kreditgeber hinterlegst. Sie gehören weiter dir, du kannst aber nicht darüber verfügen, bis der Kredit zurückgezahlt ist. Geht der Anbieter pleite, können sie verloren sein." },
    { w: ["Zinsen"], t: "Zinsen", d: "Der Preis für den Kredit. Beim „Anschreiben“ zahlst du sie nicht, sie kommen zu den Schulden dazu und kosten im nächsten Jahr selbst Zinsen. Beim „jährlich Zahlen“ bleiben die Schulden kleiner, dafür gehen die Zinsen von deiner Auszahlung ab oder du zahlst sie aus anderem Einkommen. Bitcoin verkaufst du in keinem Fall." },
    { w: ["Zum Leben"], t: "Zum Leben", d: "Was von deiner jährlichen Auszahlung übrig bleibt, nachdem Zinsen (falls du sie daraus zahlst) und Reinvestition abgezogen sind." },
    { w: ["Schulden"], t: "Schulden", d: "Alles, was du dir bis dahin geliehen hast, plus angeschriebene Zinsen. Im Plan zahlst du nichts zurück, deshalb wachsen sie jedes Jahr." },
    { w: ["Nettovermögen"], t: "Nettovermögen", d: "Der Wert deiner Bitcoin minus Schulden. So viel bliebe übrig, wenn du am Ende alles verkaufst und den Kredit tilgst, vor Steuern." }
  ];
  function helpHtml(r, I) {
    var x = r.rows[0], b = F.btc(x.btc, 4), at = function (p) { return x.principal / (x.btc * p / 100); }, ex;
    ex = "<p>" + x.year + " liegt dein Kredit bei <b>" + F.money(x.principal) + "</b>. Deine " + b + " sind zum Modellkurs von " + F.money(x.price) + " zusammen <b>" + F.money(x.collateral) + "</b> wert. Der LTV ist also " + F.money(x.principal) + " ÷ " + F.money(x.collateral) + " = <b>" + F.pct(x.ltv) + "</b>.</p>";
    if (!(x.principal > 0)) ex = "<p>Im ersten Jahr leihst du dir noch nichts, der LTV ist 0 %.</p>";
    else if (x.ltv >= I.liq / 100) ex += "<p>Das liegt schon über deiner Liquidationsgrenze von " + F.num(I.liq, 0) + " %. So einen Kredit bekämst du nicht: Du brauchst mehr Bitcoin als Sicherheit oder musst weniger leihen.</p>";
    else if (x.ltv >= I.mc / 100) ex += "<p>Das liegt schon über deiner Margin-Call-Schwelle von " + F.num(I.mc, 0) + " %. Unter einem Kurs von " + F.money(at(I.liq)) + " würde der Kreditgeber verkaufen.</p>";
    else ex += "<ul><li>Fällt der Kurs auf " + F.money(at(I.mc)) + " (−" + F.pct(1 - at(I.mc) / x.price, 0) + "), sind es " + F.num(I.mc, 0) + " %: <b>Margin Call</b>, du musst nachlegen.</li><li>Fällt er auf " + F.money(at(I.liq)) + " (−" + F.pct(1 - at(I.liq) / x.price, 0) + "), sind es " + F.num(I.liq, 0) + " %: <b>Liquidation</b>, der Kreditgeber verkauft.</li></ul>";
    if (I.payMode === "pay" && x.interest > 0) {
      ex += I.interestFrom === "other"
        ? "<p>Die Zinsen von " + F.money(x.interest) + " zahlst du " + x.year + " aus anderem Einkommen. Bis " + r.endYear + " sind das zusammen " + F.money(r.totals.interest) + ", die du zusätzlich aufbringen musst.</p>"
        : "<p>" + x.year + " leihst du dir " + F.money(x.withdrawal) + ". Davon gehen " + F.money(Math.min(x.withdrawal, x.interest)) + " für Zinsen weg. Weil der Kredit jedes Jahr wächst, wird dieser Teil immer größer" + (r.shortfallYear ? ". Ab " + r.shortfallYear + " reicht die Auszahlung nicht mehr für die Zinsen" : "") + ".</p>";
    }
    return "<h3>Das Prinzip</h3><ol><li><b>Buy (kaufen):</b> Du kaufst Bitcoin und behältst sie.</li>" +
      "<li><b>Borrow (leihen):</b> Brauchst du Geld, verkaufst du nicht, sondern nimmst einen Kredit auf und hinterlegst Bitcoin als Sicherheit. Ein Kredit ist kein Verkauf, deshalb fällt darauf in der Regel keine Steuer an. Steigt der Kurs schneller als die Schulden, wächst dein Vermögen trotzdem.</li>" +
      "<li><b>Die (sterben):</b> Du zahlst den Kredit zu Lebzeiten nicht zurück. Er wird aus dem Nachlass getilgt, den Rest bekommen deine Erben.</li></ol>" +
      "<p>Die Idee stammt aus den USA und spart dort vor allem Steuern. In Deutschland ist dieser Vorteil kleiner, weil du privat gehaltene Bitcoin nach einem Jahr ohnehin steuerfrei verkaufen kannst. Es bleibt der Vorteil, dass du deine Bitcoin behältst, gegen Zinsen und das Risiko einer Liquidation.</p>" +
      "<h3>Mit deinen Zahlen</h3>" + ex +
      "<h3>Die Begriffe</h3><dl>" + TERMS.map(function (t) { return "<dt>" + t.t + "</dt><dd>" + t.d + "</dd>"; }).join("") + "</dl>" +
      "<h3>Was der Rechner vereinfacht</h3><p>Er nimmt einen Kurs pro Jahr (1. Januar). Echte Margin Calls passieren am Tiefpunkt, oft mitten im Jahr. Rechne deshalb mit Puffer. Außerdem unterstellt er, dass dir jedes Jahr jemand weiter Geld zu gleichen Zinsen leiht.</p>";
  }

  BN.calcPage({
    id: "bbd", title: "Buy. Borrow. Die.", group: "Rechner",
    lead: "Bitcoin beleihen statt verkaufen: Du lebst von Krediten, deine Bitcoin bleiben als Sicherheit liegen.",
    help: helpHtml, terms: TERMS,
    calc: C,
    onInput: function (I, id) {
      if (id === "lender" && I.lender !== "manuell") { var L = C.LENDERS[I.lender]; I.mc = L.mc; I.liq = L.liq; I.rate = L.rate; }
      if ((id === "mc" || id === "liq" || id === "rate") && I.lender !== "manuell") I.lender = "manuell";
      return I;
    },
    sentence: function (I) {
      return ["Ich habe ", { f: "btc" }, " und leihe mir ", { f: "years" }, " lang ab ", { f: "startYear" }, " jedes Jahr ", { f: "income" }, " zu ", { f: "rate" }, " Zinsen. Ab ", { f: "mc" }, " LTV will mein Kreditgeber mehr Sicherheit."];
    },
    fields: function (I) {
      var cy = BN.model.currentYear();
      return [
        { label: "Grunddaten", items: [
          { id: "btc", mine: true, label: "BTC als Sicherheit", type: "btc", dec: 4, min: 0.001, max: 10000 },
          { id: "income", label: "Jährliche Auszahlung (Entnahme)", type: "money", min: 0 },
          { id: "startYear", label: "Startjahr", type: "year", min: cy, max: cy + 40 },
          { id: "years", label: "Dauer", type: "num", suffix: "Jahre", min: 1, max: 60 }
        ] },
        Object.assign(BN.modelFields(), { inSimple: true }),
        { label: "Kreditgeber und Schwellen", inSimple: true, sub: function (I) { return C.LENDERS[I.lender].label + " · " + F.num(I.mc, 0) + " % · " + F.num(I.liq, 0) + "\u00a0%"; }, open: false, items: [
          { id: "lender", label: "Anbieter", type: "select", options: Object.keys(C.LENDERS).map(function (k) { return { v: k, l: C.LENDERS[k].label }; }), help: "Vorlagen mit typischen Schwellen – prüfe die aktuellen Bedingungen deines Anbieters." },
          { id: "mc", label: "Margin Call (% LTV)", type: "pct", dec: 1, min: 10, max: 99 },
          { id: "liq", label: "Liquidation (% LTV)", type: "pct", dec: 1, min: 10, max: 100, help: "Ab diesem LTV verkauft der Kreditgeber deine Bitcoin, um den Kredit zu decken." }
        ] },
        { label: "Zinsen", open: false, items: [
          { id: "rate", label: "Zinssatz p. a.", type: "pct", dec: 1, min: 0, max: 40 },
          { id: "payMode", label: "Zinsen", type: "seg", options: [{ v: "capitalize", l: "anschreiben (kapitalisiert)" }, { v: "pay", l: "jährlich zahlen" }], help: "Anschreiben: Zinsen kommen zu den Schulden dazu und werden selbst verzinst. Jährlich zahlen: Die Schulden wachsen nur um das, was du dir leihst. Dein Bitcoin-Bestand bleibt in beiden Fällen unangetastet." },
          { id: "interestFrom", label: "Zinsen zahlen aus", type: "seg", options: [{ v: "draw", l: "der Auszahlung" }, { v: "other", l: "anderem Einkommen" }], show: function (I) { return I.payMode === "pay"; }, help: "Aus der Auszahlung: Die Zinsen gehen von dem Geld ab, das du dir leihst. Reicht es nicht, siehst du den Fehlbetrag. Aus anderem Einkommen: Du zahlst sie zum Beispiel vom Gehalt, und die Auszahlung bleibt dir voll." }
        ] },
        { label: "Inflation", open: false, items: [
          { id: "inflation", label: "Auszahlung steigt jährlich um", type: "pct", dec: 1, min: 0, max: 20 },
          { id: "realTerms", label: "„Zum Leben“ in Kaufkraft des Startjahrs zeigen", type: "check", help: "Rechnet spätere Beträge auf Preise des Startjahrs herunter, damit du sie vergleichen kannst." }
        ] },
        { label: "Reinvestieren („Saylor-Modus“)", open: false, items: [
          { id: "reinvestMode", label: "Zurück in Bitcoin", type: "seg", options: [{ v: "off", l: "aus" }, { v: "amount", l: "fester Betrag" }, { v: "pct", l: "% der Entnahme" }], help: "Du kaufst von einem Teil deiner Auszahlung weitere Bitcoin. Die Schulden bleiben dadurch gleich, dir bleibt aber weniger zum Leben. Zahlst du die Zinsen aus der Auszahlung, gehen sie vor. Benannt nach Michael Saylor, der so für seine Firma Bitcoin auf Kredit kauft." },
          { id: "reinvestAmount", label: "Betrag pro Jahr", type: "money", min: 0, show: function (I) { return I.reinvestMode === "amount"; } },
          { id: "reinvestPct", label: "Anteil der Entnahme", type: "pct", dec: 0, min: 0, max: 100, show: function (I) { return I.reinvestMode === "pct"; } }
        ] },
        { label: "Vermögenssteuer", open: false, items: [
          { id: "wealthTax", label: "Vermögenssteuer einrechnen (wird mitgeliehen)", type: "check", help: "Manche Länder besteuern jedes Jahr dein Vermögen. Deutschland erhebt derzeit keine Vermögenssteuer." },
          { id: "wealthTaxRate", label: "Satz", type: "pct", dec: 2, min: 0, max: 10, show: function (I) { return I.wealthTax; }, help: "z. B. Spanien ca. 0,2–3,5 %, Niederlande ca. 1,82 %" },
          { id: "wealthTaxFree", label: "Freibetrag", type: "money", min: 0, show: function (I) { return I.wealthTax; } }
        ] }
      ];
    },
    hero: function (r, I) {
      var tone = { safe: "good", tight: "warn", mc: "bad", liq: "bad" }[r.status];
      var word = { safe: "Sicher", tight: "Knapp", mc: "Margin Call", liq: "Liquidation" }[r.status];
      // Im Modell sicher, aber nicht am unteren Band: nicht grün zeigen
      if (r.status === "safe" && r.maxLtvFloor.v >= I.mc / 100) {
        tone = "warn";
        word = (r.maxLtvFloor.v >= I.liq / 100 ? "Liquidation" : "Margin Call") + " im Bärenmarkt möglich";
      }
      var t = "Dein Kredit liegt höchstens bei " + F.pct(r.maxLtv.v) + " des Bitcoin-Werts (" + r.maxLtv.year + "). ";
      t += "Fällt der Kurs so tief wie in früheren Bärenmärkten (unteres Band), wären es " + F.pct(r.maxLtvFloor.v) + " (" + r.maxLtvFloor.year + ")" +
        (r.maxLtvFloor.v >= I.liq / 100 ? " – über der Liquidationsgrenze von " + F.num(I.liq, 0) + " %: dein Kreditgeber würde Bitcoin verkaufen." : r.maxLtvFloor.v >= I.mc / 100 ? " – über der Margin-Call-Schwelle." : ".");
      if (r.shortfallYear) {
        if (tone === "good") { tone = "warn"; word = "Zinsen nicht gedeckt"; }
        t += " Ab " + r.shortfallYear + " reicht deine Auszahlung nicht für die Zinsen. Bis " + r.endYear + " fehlen zusammen " + F.money(r.totals.shortfall) + ", die du aus anderem Geld zahlen musst.";
      } else if (I.payMode === "pay" && I.interestFrom === "other" && r.totals.interest > 0) t += " Die Zinsen von zusammen " + F.money(r.totals.interest) + " zahlst du aus anderem Einkommen.";
      if (r.reinvestCutYear) t += " Ab " + r.reinvestCutYear + " reicht die Auszahlung nicht für den vollen Betrag, den du reinvestieren willst.";
      return { value: F.pct(r.maxLtv.v), label: "höchster LTV · " + word, tone: tone, text: t };
    },
    kpis: function (r) {
      return [
        { label: "Zum Leben gesamt", value: F.money(r.totals.income) },
        { label: "Zinsen gesamt", value: F.money(r.totals.interest) },
        { label: "Schulden " + r.endYear, value: F.money(r.totals.debt) },
        { label: "Nettovermögen " + r.endYear, value: F.money(r.totals.net), sub: F.btc(r.rows[r.rows.length - 1].btc) + " als Sicherheit" }
      ].concat(r.totals.shortfall > 0.5 ? [{ label: "Fehlbetrag für Zinsen", value: F.money(r.totals.shortfall), sub: "ab " + r.shortfallYear + ", aus anderem Geld zu zahlen", tone: "bad" }] : []);
    },
    compareKpis: function (r) {
      return [
        { label: "höchster LTV", value: F.pct(r.maxLtv.v) + " (" + r.maxLtv.year + ")", n: r.maxLtv.v, better: -1 },
        { label: "LTV am unteren Band", value: F.pct(r.maxLtvFloor.v), n: r.maxLtvFloor.v, better: -1 },
        { label: "Zum Leben gesamt", value: F.money(r.totals.income), n: r.totals.income, better: 1 },
        { label: "Zinsen gesamt", value: F.money(r.totals.interest), n: r.totals.interest, better: -1 },
        { label: "Nettovermögen " + r.endYear, value: F.money(r.totals.net), n: r.totals.net, better: 1 },
        { label: "Fehlbetrag für Zinsen", value: F.money(r.totals.shortfall), n: r.totals.shortfall, better: -1 }
      ];
    },
    scenario: {
      headline: "Am meisten Vermögen", headlineIdx: 4,
      goals: [
        { id: "crash", label: "Sicherer im Crash", name: function (r) { return "LTV im Crash, Kurs am unteren Band (Margin Call " + r.input.mc + " %)"; }, get: function (r) { return Math.round(r.maxLtvFloor.v * 1000) / 10; }, fmt: function (v) { return F.num(v, 1) + "\u00a0%"; }, diff: function (v) { return F.num(v, 1) + " Punkte"; }, better: -1 },
        { id: "net", label: "Mehr Vermögen", name: function (r) { return "Nettovermögen " + r.endYear; }, get: function (r) { return r.totals.net; }, fmt: F.money, diff: F.money, better: 1 },
        { id: "interest", label: "Weniger Zinsen", name: function () { return "Zinsen gesamt"; }, get: function (r) { return r.totals.interest; }, fmt: F.money, diff: F.money, better: -1 },
        { id: "live", label: "Mehr zum Leben", name: function () { return "Zum Leben gesamt"; }, get: function (r) { return r.totals.income; }, fmt: F.money, diff: F.money, better: 1 }
      ],
      changes: function (I) {
        var y0 = I.startYear || BN.model.currentYear() + 1, n = function (v) { return F.num(v, 4).replace(/,?0+$/, ""); }, out = [
          { group: "Start", label: "2 Jahre später beginnen", I: { startYear: y0 + 2 } },
          { group: "Bitcoin-Bestand", label: n(I.btc * 1.5) + " statt " + n(I.btc) + " BTC", I: { btc: Math.round(I.btc * 1.5 * 1e8) / 1e8 } },
          { group: "Bitcoin-Bestand", label: n(I.btc * 0.75) + " statt " + n(I.btc) + " BTC", I: { btc: Math.round(I.btc * 0.75 * 1e8) / 1e8 } },
          { group: "Entnahme im Jahr", label: "Entnahme " + F.money(Math.round(I.income * 0.8)) + " statt " + F.money(I.income) + " im Jahr", I: { income: Math.round(I.income * 0.8) } },
          { group: "Entnahme im Jahr", label: "Entnahme " + F.money(Math.round(I.income * 1.2)) + " statt " + F.money(I.income) + " im Jahr", I: { income: Math.round(I.income * 1.2) } },
          { group: "Zins", label: "Zins " + F.num(Math.max(0, I.rate - 2), 1).replace(/,0$/, "") + " % statt " + F.num(+I.rate, 1).replace(/,0$/, "") + "\u00a0%", I: { rate: Math.max(0, I.rate - 2) } },
          { group: "Zins", label: "Zins " + F.num(+I.rate + 2, 1).replace(/,0$/, "") + " % statt " + F.num(+I.rate, 1).replace(/,0$/, "") + "\u00a0%", I: { rate: +I.rate + 2 } }
        ];
        out.splice(3, 0, I.payMode === "pay" ? { group: "Zinszahlung", label: "Zinsen anwachsen lassen statt jährlich zahlen", I: { payMode: "capitalize" } } : { group: "Zinszahlung", label: "Zinsen jährlich aus der Auszahlung zahlen statt anwachsen lassen", I: { payMode: "pay", interestFrom: "draw" } });
        return out;
      }
    },
    charts: function (r, I) {
      var years = r.rows.map(function (x) { return x.year; }), ui = BN.ui;
      var mcL = years.map(function () { return I.mc; }), liqL = years.map(function () { return I.liq; });
      var atFloor = r.rows.every(function (x) { return Math.abs(x.ltv - x.ltvFloor) < 1e-6; });   // Kursmodell ist schon das untere Band
      var top = Math.max(110, Math.min(300, Math.ceil(Math.max.apply(null, r.rows.map(function (x) { return x.ltvFloor * 100; })) / 10) * 10 + 10));
      return [
        { label: "LTV", note: "Gelb: Margin-Call-Zone, rot: Liquidation." + (atFloor ? (I.model === "own" ? " Mit deiner eigenen Rendite liegt der Kurs nie über dem unteren Band." : " " + (BN.model.fromTodayOn(I) ? "Im Plan liegt der Kurs nie über dem unteren Band." : "Der Plan rechnet schon mit dem unteren Band.")) : " Violett gepunktet: LTV, falls der Kurs auf das untere Band fällt."), config: {
          type: "line", data: { labels: years, datasets: [
            { label: "LTV", data: r.rows.map(function (x) { return x.ltv * 100; }), borderColor: "#228be6", backgroundColor: "#228be6", pointRadius: 2, borderWidth: 2.5, tension: 0.2 },
            { label: "LTV am unteren Band", data: r.rows.map(function (x) { return x.ltvFloor * 100; }), borderColor: ui.col("violet"), borderDash: [3, 4], pointRadius: 0, borderWidth: 2 },
            { label: "Margin Call", data: mcL, borderColor: ui.col("warn"), backgroundColor: "rgba(232,163,23,.12)", pointRadius: 0, borderWidth: 1, fill: { target: { value: top }, above: "rgba(232,163,23,.10)" } },
            { label: "Liquidation", data: liqL, borderColor: ui.col("bad"), backgroundColor: "rgba(214,51,108,.14)", pointRadius: 0, borderWidth: 1, fill: { target: { value: top }, above: "rgba(214,51,108,.14)" } }
          ].filter(function (d) { return !atFloor || d.label !== "LTV am unteren Band"; }) }, options: { scales: { x: {}, y: { min: 0, max: top, ticks: { callback: function (v) { return v + "\u00a0%"; } } } }, plugins: { tooltip: { callbacks: { label: function (c) { return c.dataset.label + ": " + F.num(c.parsed.y, 1) + "\u00a0%"; } } } } }
        } },
        { label: "Wert und Schulden", note: "Die Fläche zwischen Bitcoin-Wert und Schulden ist dein Nettovermögen." + (r.rows.some(function (x) { return x.debt > x.collateral; }) ? " Rot: Die Schulden sind höher als der Bitcoin-Wert, dir fehlt also Geld." : ""), config: {
          type: "line", data: { labels: years, datasets: [
            { label: "Bitcoin-Sicherheit", data: r.rows.map(function (x) { return x.collateral; }), borderColor: ui.col("btc"), backgroundColor: "rgba(242,169,0,.15)", fill: { target: "+1", above: "rgba(242,169,0,.15)", below: "rgba(214,51,108,.2)" }, pointRadius: 0, borderWidth: 2.5, tension: 0.2 },
            { label: "Schulden", data: r.rows.map(function (x) { return x.debt; }), borderColor: ui.col("debt"), pointRadius: 0, borderWidth: 2.5, tension: 0.2 }
          ] }, options: { scales: { x: {}, y: { ticks: { callback: function (v) { return F.short(v); } } } }, plugins: { tooltip: { callbacks: { label: function (c) { return c.dataset.label + ": " + F.money(c.parsed.y); } } } } }
        } }
      ];
    },
    tableNote: "Entnahme-Zellen lassen sich anklicken und für einzelne Jahre ändern (leer = zurücksetzen).",
    keep: ["ltv", "debt", "cash", "withdrawal", "ltvFloor", "collateral", "shortfall", "wealthReturn", "btcReturn", "price"],
    columns: function (r, I, set) {
      var ltvCls = function (v) { return v >= I.liq / 100 ? "c-bad" : v >= I.mc / 100 ? "c-warn" : v >= I.mc / 100 - 0.1 ? "c-tight" : "c-good"; };
      var parts = function (x) { return [[x.collateral, null], [-x.debt, +I.rate || 0]]; }; parts.note = "Bitcoin abzüglich Schulden, die Kreditzinsen sind abgezogen. Ein Strich steht auch da, wenn die Schulden höher sind als der Bitcoin-Wert";
      return [
        { id: "year", label: "Jahr", fmt: function (x) { return x.year + (I.model === "cycle" ? " · " + x.phase : ""); } },
        { id: "price", label: "BTC-Kurs", fmt: function (x) { return F.money(x.price); } },
        BN.returnColumn(I),
        BN.wealthColumn(I, r.rows, parts, function (p) { return [[(+I.btc || 0) * p, null]]; }),
        { id: "btc", label: "BTC", fmt: function (x) { return F.num(x.btc, 4); }, def: false },
        { id: "collateral", label: "Sicherheit", fmt: function (x) { return F.money(x.collateral); } },
        { id: "ltv", label: "LTV", fmt: function (x) { return F.pct(x.ltv); }, cls: function (x) { return ltvCls(x.ltv); } },
        { id: "ltvFloor", label: "LTV unteres Band", short: "LTV unt. Band", fmt: function (x) { return F.pct(x.ltvFloor); }, cls: function (x) { return ltvCls(x.ltvFloor); } },
        { id: "withdrawal", label: "Entnahme", fmt: function (x) { return F.money(x.withdrawal) + (I.overrides && I.overrides[x.year] != null ? " ✎" : ""); },
          editValue: function (x) { return x.withdrawal; },
          edit: function (x, v) { var o = Object.assign({}, I.overrides || {}); if (v == null) delete o[x.year]; else o[x.year] = v; set("overrides", o); } },
        { id: "principal", label: "Kredit", fmt: function (x) { return F.money(x.principal); } },
        { id: "interest", label: "Zinsen", fmt: function (x) { return F.money(x.interest); } },
        { id: "wealthTax", label: "Vermögenssteuer", short: "Verm.-Steuer", fmt: function (x) { return F.money(x.wealthTax); }, def: false },
        { id: "debt", label: "Schulden", fmt: function (x) { return F.money(x.debt); } },
        { id: "reinvest", label: "Reinvestiert", fmt: function (x) { return F.money(x.reinvest); }, def: false },
        { id: "cash", label: "Zum Leben", fmt: function (x) { return F.money(x.cash); } },
        { id: "shortfall", label: "Fehlbetrag", fmt: function (x) { return F.money(x.shortfall); }, cls: function (x) { return x.shortfall > 0.5 ? "c-bad" : ""; }, def: r.totals.shortfall > 0.5 },
        { id: "mcPrice", label: "Margin Call bei", short: "Margin Call", fmt: function (x) { return F.money(x.mcPrice); }, def: false },
        { id: "liqPrice", label: "Liquidation bei", short: "Liquidation", fmt: function (x) { return F.money(x.liqPrice); }, def: false },
        { id: "net", label: "Nettovermögen", fmt: function (x) { return F.money(x.net); }, def: false }
      ];
    },
    whatif: [
      { id: "floor", label: function (I) { return "Kurs fällt im Korrekturjahr (" + BN.model.nextCorrectionYear((I.startYear || BN.model.currentYear() + 1)) + ") aufs untere Band"; },
        apply: function (I) { var y = BN.model.nextCorrectionYear(I.startYear || BN.model.currentYear() + 1); return Object.assign({}, I, { crashes: (I.crashes || []).concat([BN.model.floorCrash(y, { model: I.model, own: I.ownReturn, fromToday: I.fromToday, custom: I.custom })]) }); } },
      { id: "rate2", label: function (I) { return "Zinsen 2 Punkte höher (" + F.num(I.rate + 2, 1) + " %)"; }, apply: function (I) { return Object.assign({}, I, { rate: I.rate + 2 }); } }
    ],
    events: [
      { type: "loan", label: "Zusätzlicher Kredit", range: false, amountLabel: "Betrag", hint: "z. B. Hauskauf, Auto" },
      { type: "withdrawal", label: "Andere Entnahme", range: true, amountLabel: "pro Jahr" },
      { type: "pause", label: "Pause (keine Entnahme)", range: true, amount: false }
    ],
    stress: {
      rule: "Grün heißt: Der LTV bleibt unter der Margin-Call-Schwelle. Ob deine Auszahlung für die Zinsen reicht, zählt dabei nicht mit.",
      success: function (r) { return r.ok; },
      score: function (r) { return r.maxLtv.v; },
      metric: function (r) { var I = r.input; return F.pct(r.maxLtv.v) + " (" + r.maxLtv.year + ")" + (r.maxLtv.v >= I.liq / 100 ? ", Liquidation" : r.maxLtv.v >= I.mc / 100 ? ", Margin Call" : "") + (r.shortfallYear ? ", Zinsen ab " + r.shortfallYear + " nicht gedeckt" : ""); },
      value: function (r) { return r.rows.map(function (x) { return Math.max(0, x.net); }); },
      mcLabel: "der Verläufe ohne Margin Call bis zum Ende",
      levers: [
        { label: "Entnahme −10 %", apply: function (I) { return Object.assign({}, I, { income: Math.round(I.income * 0.9) }); } },
        { label: "Entnahme −20 %", apply: function (I) { return Object.assign({}, I, { income: Math.round(I.income * 0.8) }); } },
        { label: "Start 2 Jahre später", apply: function (I) { return Object.assign({}, I, { startYear: (I.startYear || BN.model.currentYear() + 1) + 2 }); } }
      ]
    },
    toolsDisabled: [{ label: "LTV-Wächter", open: function (S, I) {
      var r = BN.calc.bbd.run(I), h = BN.ui.h, cur = BN.state.cur;
      var W = BN.store.get("watchers", []);
      var row = r.rows[0], buffer = 15;
      var warn = function () { return row.mcPrice * (1 + buffer / 100); };
      var out = h("div");
      var draw = function () {
        out.innerHTML = "";
        out.appendChild(h("p", {}, ["Der Wächter meldet sich, wenn der Kurs deinem Margin Call nahekommt. Gespeichert wird nur der Warnkurs, nicht dein Kredit."]));
        var bi = { buffer: buffer };
        out.appendChild(BN.ui.kpis([
          { label: "Margin Call " + row.year + " bei", value: F.money(row.mcPrice) },
          { label: "Liquidation " + row.year + " bei", value: F.money(row.liqPrice) },
          { label: "Warnkurs (+" + buffer + " % Puffer)", value: F.money(warn()), tone: "warn" }
        ]));
        out.appendChild(h("div", { class: "row" }, ["Puffer über dem Margin Call: ", BN.ui.input({ id: "buffer", type: "pct", dec: 0, label: "Puffer", min: 0, max: 200 }, bi, function (k, v) { buffer = v; draw(); }, true),
          h("button", { class: "btn pri", onclick: function () {
            if (W.length >= 5) { BN.ui.toast("Höchstens 5 Wächter"); return; }
            W.push({ id: "w" + Date.now().toString(36), kind: "ltv", cur: cur, warnPrice: Math.round(warn()), mcPrice: Math.round(row.mcPrice), created: new Date().toISOString() });
            BN.store.set("watchers", W); BN.ui.toast("Wächter gespeichert"); draw();
          } }, ["Wächter anlegen"])]));
        out.appendChild(h("h3", {}, ["Deine Wächter (" + W.length + " von 5)"]));
        out.appendChild(W.length ? h("ul", { class: "plist" }, W.map(function (w, i) {
          var now = BN.model.spot(w.cur), hit = now <= w.warnPrice;
          return h("li", { class: hit ? "c-bad" : "" }, ["Warnen unter " + F.money(w.warnPrice, w.cur) + (hit ? " – jetzt erreicht!" : " · heute " + F.money(now, w.cur)),
            h("button", { class: "lnk", onclick: function () { W.splice(i, 1); BN.store.set("watchers", W); draw(); } }, ["Löschen"])]);
        })) : h("p", { class: "mut" }, ["Noch kein Wächter."]));
        out.appendChild(h("p", { class: "note" }, [BN.pushNote("Der Wächter")]));
      };
      draw();
      BN.ui.modal("LTV-Wächter", out);
    } }]
  });
})();
