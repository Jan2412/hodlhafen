/* Altersvorsorge-Vergleich (#vergleich): Bitcoin-Sparplan gegen ETF, Immobilie, Gold und geförderte Produkte je Land.
   Rechenlogik in BN.analysis.compare (js/core/analysis.js). */
(function (root) {
  var BN = root.BN = root.BN || {};
  if (!BN.page || typeof document === "undefined") return;

  var CSS = [
    ".vg-in{display:grid;gap:14px}",
    ".vg-line{display:flex;flex-wrap:wrap;gap:10px 16px;align-items:center}",
    ".vg-line>label,.vg-line>span.l{font-size:14px;color:var(--mut)}",
    ".vg-chip.on{background:var(--acc);border-color:var(--acc);color:#fff}",
    ".vg-chip .pro{margin-left:6px}",
    ".vg-head{font:500 clamp(22px,3vw,30px)/1.25 Spectral,serif;margin:6px 0 4px}",
    ".vg-rank{display:grid;gap:8px;margin:8px 0}",
    ".vg-r{display:grid;grid-template-columns:minmax(110px,190px) minmax(0,1fr) 13em;gap:10px;align-items:center;font-size:15px}",
    ".vg-r .bar{height:18px;border-radius:5px;background:var(--line);overflow:hidden}.vg-r .bar i{display:block;height:100%;border-radius:5px}",
    ".vg-r b{font-variant-numeric:tabular-nums;white-space:nowrap;text-align:right}",
    "@media(max-width:600px){.vg-r{grid-template-columns:minmax(0,1fr) auto}.vg-r .bar{grid-column:1/-1;grid-row:2}}",
    ".vg-adv .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(190px,100%),1fr));gap:12px}",
    ".vg-notes{margin:6px 0 0;padding-left:18px;font-size:14px}.vg-notes li{margin:4px 0}",
    ".vg-h2{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px}.vg-h2 h2{margin:0}"
  ].join("\n");
  function injectCss() { if (document.getElementById("vg-css")) return; var s = document.createElement("style"); s.id = "vg-css"; s.textContent = CSS; document.head.appendChild(s); }

  var h = function () { return BN.ui.h.apply(null, arguments); };
  var F = function () { return BN.fmt; };
  var A = function () { return BN.analysis; };
  var COUNTRIES = [{ v: "DE", l: "Deutschland" }, { v: "AT", l: "Österreich" }, { v: "CH", l: "Schweiz" }, { v: "US", l: "USA" }, { v: "other", l: "anderes Land" }];

  function render(el) {
    injectCss();
    var I = Object.assign({}, A().VDEFAULTS, BN.store.get("vergleich:in", {}));
    I.ret = Object.assign({}, I.ret || {});
    var S = { scale: BN.store.get("vergleich:scale", "lin") };
    function set(id, v) { I[id] = v; BN.store.set("vergleich:in", I); draw(); }
    BN.onChange(function () { if (el.isConnected) draw(); });

    function fld(fd) { var o = {}; o[fd.id] = fd.get ? fd.get() : I[fd.id]; return BN.ui.input(fd, o, function (id, v) { if (fd.set) fd.set(v); else I[id] = v; BN.store.set("vergleich:in", I); draw(); }, !!fd.inline); }

    function draw() {
      BN.ui.clearCharts();
      el.innerHTML = "";
      var cur = BN.state.cur, R = A().compare(Object.assign({}, I, { cur: cur })), n = R.years, P = A().PRODUCTS;
      el.appendChild(h("header", { class: "phead" }, [
        h("div", { class: "crumb" }, ["Analyse / Altersvorsorge-Vergleich"]),
        h("h1", {}, ["Altersvorsorge-Vergleich"]),
        h("p", { class: "lead" }, ["Dieselbe Sparrate, verschiedene Wege: Was wird aus deinem Geld in Bitcoin, ETF, Immobilie, Gold oder einem geförderten Vorsorgeprodukt?"]),
        h("details", { class: "help" }, [h("summary", {}, ["So wird gerechnet"]), h("div", { html:
          "<p><b>Stichtag wie im DCA-Plan</b>: " + n + (n === 1 ? " Sparjahr" : " Sparjahre") + " = " + R.startYear + (n > 1 ? "–" + R.endYear : "") + ", je 12 Monatsraten. <b>Bitcoin</b>: Jeden Monat wird für die Sparrate gekauft, alle Käufe eines Jahres zum Modellkurs am 1.1. dieses Jahres. Bewertet wird jedes Jahr zum Kurs am 1.1. des Jahres, der Endwert also zum Kurs am 1.1." + R.endYear + " (letztes Sparjahr) – genau wie im DCA-Plan, damit gleiche Eingaben gleiche Zahlen ergeben.</p>" +
          "<p><b>Andere Pfade</b>: gleiche Zahl an Monatsraten. Einzahlung am Monatsanfang, danach ein Monat Rendite (Jahresrendite in Monatsschritte umgerechnet, Zinseszins). Zuschüsse und Steuerboni werden einmal im Jahr nach der 12. Rate gutgeschrieben und weiter verzinst. Höchstbeträge in fremder Währung werden mit dem heutigen Wechselkurs umgerechnet.</p>" +
          "<p><b>Höchstbeträge</b>: Bei bAV, Rürup und Altersvorsorgedepot ist der Höchstbetrag ein Förderdeckel – die ganze Rate fließt ins Produkt, gefördert wird nur der Teil bis zum Höchstbetrag. Bei Säule 3a, 401(k) und Roth IRA ist er eine gesetzliche Einzahlungsgrenze – ins Produkt geht nur der Höchstbetrag, der Überschuss wird im ETF angelegt (ausgewiesen als „+ Überschuss im ETF“).</p>" +
          "<p><b>Immobilie (Eigenkapital-Sicht)</b>: Zuerst wird die Sparrate angespart (Zins " + F().num(+I.immoSave || 0, 1) + " %, z. B. Tagesgeld). Gekauft wird im ersten Monat, in dem das Angesparte als Eigenkapital (" + F().num(100 - I.immoLtv, 0) + " %) reicht: Das Darlehen (" + F().num(I.immoRate, 1) + " % Zins) ist so groß, dass die Monatsrate gleich der Sparrate ist und es bis zum Ende genau getilgt wird; Kaufpreis = Angespartes + Darlehen. Bis zum Kauf ist der Wert das Angesparte, danach Objektwert (" + F().num(I.immoGrowth, 1) + " % Wertsteigerung p. a.) minus Restschuld. Vereinfacht: Miete bzw. gesparte Miete deckt Nebenkosten und Instandhaltung, keine Kaufnebenkosten, keine Steuern.</p>" +
          "<p>Steuern auf Erträge und Auszahlungen sind nicht berücksichtigt. „Real“ zinst alle Werte mit der Inflation auf heutige Kaufkraft ab.</p>" })])
      ]));
      el.appendChild(inputs(cur));
      if (!R.paths.length) { el.appendChild(h("p", { class: "note" }, ["Wähle mindestens einen Pfad aus."])); return; }
      el.appendChild(result(R, cur));
      el.appendChild(chartCard(R));
      el.appendChild(tableCard(R));
      el.appendChild(h("p", { class: "disc" }, ["Projektion, keine Prognose. Renditen und Förderregeln sind vereinfachte Annahmen (Stand 2025/26), keine Anlage-, Steuer- oder Rechtsberatung."]));
    }

    function inputs(cur) {
      var allowed = A().COUNTRY_PATHS[I.country] || A().COUNTRY_PATHS.other, P = A().PRODUCTS;
      var yrsPreset = [10, 20, 30].indexOf(+I.years) >= 0;
      var card = h("section", { class: "card vg-in" }, [
        h("p", { class: "sentence" }, ["Ich spare ", fld({ id: "rate", type: "money", label: "Sparrate pro Monat", min: 0, inline: true }), " im Monat für ",
          fld({ id: "years", type: "num", label: "Jahre", min: 1, max: 50, inline: true, suffix: "Jahre" }), "."]),
        h("div", { class: "vg-line" }, [h("span", { class: "l" }, ["Dauer"]),
          h("div", { class: "seg small", role: "group", "aria-label": "Dauer" }, [10, 20, 30].map(function (y) { return h("button", { type: "button", class: +I.years === y ? "on" : "", onclick: function () { set("years", y); } }, [y + " J"]); })
            .concat(yrsPreset ? [] : [h("button", { type: "button", class: "on" }, [I.years + " J"])])),
          h("label", { for: "f-country" }, ["Land"]), fld({ id: "country", type: "select", label: "Land", options: COUNTRIES })]),
        h("div", { class: "vg-line" }, [h("span", { class: "l" }, ["Kursmodell Bitcoin"]), fld({ id: "model", type: "seg", label: "Kursmodell", options: BN.model.MODELS.map(function (m) { return { v: m.id, l: m.label }; }) })]),
        h("div", { class: "vg-line" }, [fld({ id: "floorOnly", type: "check", text: "Bitcoin nur am unteren Band" }), fld({ id: "real", type: "check", text: "Real rechnen (Inflation " + F().num(+I.inflation, 1) + " %)" })]),
        h("div", { class: "chips", role: "group", "aria-label": "Pfade" }, allowed.map(function (id) {
          var on = I.paths.indexOf(id) >= 0;
          return h("button", { type: "button", class: "chip vg-chip" + (on ? " on" : ""), "aria-pressed": on ? "true" : "false", onclick: function () {
            set("paths", on ? I.paths.filter(function (x) { return x !== id; }) : I.paths.concat(id));
          } }, [P[id].label, P[id].pro ? null : null]);
        }))
      ]);
      var adv = [];
      allowed.forEach(function (id) {
        var p = P[id]; if (p.kind !== "rate") return;
        adv.push(fldBox(p.label + " Rendite", { id: "ret_" + id, type: "pct", label: p.label + " Rendite", min: -10, max: 30, get: function () { return I.ret[id] != null ? I.ret[id] : p.ret; }, set: function (v) { I.ret[id] = v; } }));
      });
      adv.push(fldBox("Immobilie: Finanzierung", { id: "immoLtv", type: "pct", label: "Finanzierung", min: 0, max: 100, dec: 0 }));
      adv.push(fldBox("Immobilie: Zins", { id: "immoRate", type: "pct", label: "Zins", min: 0, max: 15 }));
      adv.push(fldBox("Immobilie: Wertsteigerung", { id: "immoGrowth", type: "pct", label: "Wertsteigerung", min: -5, max: 15 }));
      adv.push(fldBox("Immobilie: Zins in der Ansparphase", { id: "immoSave", type: "pct", label: "Zins in der Ansparphase", min: 0, max: 15, get: function () { return +I.immoSave || 0; } }));
      adv.push(fldBox("Inflation (für „real“)", { id: "inflation", type: "pct", label: "Inflation", min: 0, max: 20 }));
      adv.push(fldBox("Mix: Anteil Bitcoin", { id: "mixShare", type: "pct", label: "Anteil Bitcoin im Mix", min: 0, max: 100, dec: 0 }));
      card.appendChild(h("details", { class: "grp vg-adv" }, [h("summary", {}, [h("b", {}, ["Erweitert"]), h("span", { class: "mut" }, [" Renditen und Annahmen ändern"])]), h("div", { class: "grid" }, adv)]));
      return card;
    }
    function fldBox(label, fd) { return h("div", { class: "fld" }, [h("label", { for: "f-" + fd.id }, [label]), fld(fd)]); }

    function result(R, cur) {
      var b = R.btc, n = R.years, top = R.ranking[0].final, box = h("section", { class: "card" });
      var real = I.real ? " (heutige Kaufkraft)" : "";
      if (b) box.appendChild(h("p", { class: "vg-head" }, ["Bitcoin nach " + n + (n === 1 ? " Jahr: " : " Jahren: ") + F().money(b.final) + real]));
      box.appendChild(h("p", { class: "mut" }, ["Eigene Einzahlungen " + F().money(R.deposits) + " · Bitcoin bewertet zum Kurs am 1.1." + R.endYear + " (wie DCA-Plan)" +
        (b ? " · Bitcoin " + F().num(b.multiple, 1) + "-fach, " + F().btc(b.rows[b.rows.length - 1].btc, 4) + (I.floorOnly ? " · nur unteres Band" : "") : " · Bitcoin ist nicht ausgewählt")]));
      box.appendChild(h("div", { class: "vg-rank" }, R.ranking.map(function (p) {
        var w = top > 0 ? Math.max(0.5, p.final / top * 100) : 0;
        return h("div", { class: "vg-r" }, [h("span", {}, [p.label]), h("div", { class: "bar" }, [h("i", { style: "width:" + w + "%;background:" + BN.ui.col(p.color) })]),
          h("b", {}, [F().money(p.final) + " · " + F().num(p.final / R.deposits, 1) + "×"])]);
      })));
      var notes = [];
      R.paths.forEach(function (p) {
        if (p.bonusText) notes.push(p.label + ": " + F().num(p.ret, p.ret % 1 ? 2 : 0) + " % p. a., " + p.bonusText + (p.bonus > 0 ? " – zusammen " + F().money(p.bonus) + " Förderung" : "") + ".");
        if (p.extra.overCap && p.extra.excessEtf) notes.push(p.label + ": Deine Jahreseinzahlung (" + F().money(+I.rate * 12) + ") liegt über der gesetzlichen Grenze von " + F().money(p.extra.capDisplay) + ". Ins Produkt fließen " + F().money(p.extra.inRate) + "/Monat, die übrigen " + F().money(p.extra.excessRate) + "/Monat in den ETF (" + F().num(I.ret.etf != null ? +I.ret.etf : A().PRODUCTS.etf.ret, 1) + " %).");
        else if (p.extra.overCap) notes.push(p.label + ": Deine Jahreseinzahlung (" + F().money(+I.rate * 12) + ") liegt über dem Förderdeckel von " + F().money(p.extra.capDisplay) + ". Alles fließt ins Produkt, gefördert wird aber nur der Teil bis dahin.");
        if (p.id === "immo") notes.push(p.extra.buyMonth ? "Immobilie: Kauf nach " + p.extra.buyMonth + " Monaten Ansparen (" + BN.calc.dca.MONTHS[(p.extra.buyMonth - 1) % 12] + " " + (R.startYear + Math.floor((p.extra.buyMonth - 1) / 12)) + "), Kaufpreis " + F().money(p.extra.price) + ", Eigenkapital " + F().money(p.extra.equity0) + " (" + F().pct(1 - p.extra.ltvActual, 0) + "), Darlehen " + F().money(p.extra.loan) + ", Rate = Sparrate " + F().money(+I.rate) + "/Monat."
          : "Immobilie: Das Eigenkapital reicht in dieser Laufzeit nicht für einen Kauf – der Wert ist das Angesparte.");
        if (p.id === "mix") notes.push("Mix: " + Math.round(p.extra.share * 100) + " % der Sparrate in Bitcoin, Rest in den ETF (" + F().num(I.ret.etf != null ? I.ret.etf : A().PRODUCTS.etf.ret, 1) + " %).");
      });
      if (notes.length) box.appendChild(h("ul", { class: "vg-notes mut" }, notes.map(function (t) { return h("li", {}, [t]); })));
      return box;
    }

    function chartCard(R) {
      var labels = R.paths[0].rows.map(function (r) { return String(r.year); });
      var ds = R.paths.map(function (p) { return { label: p.label, data: p.rows.map(function (r) { return r.shown; }), borderColor: BN.ui.col(p.color), borderWidth: p.id === "btc" ? 3 : 2, pointRadius: 0, fill: false }; });
      ds.push({ label: "Einzahlungen", data: R.paths[0].rows.map(function (r) { return +I.rate * 12 * r.k; }), borderColor: BN.ui.col("grey"), borderDash: [5, 4], borderWidth: 1.5, pointRadius: 0, fill: false });
      var log = S.scale === "log";
      return h("section", { class: "card" }, [
        h("div", { class: "vg-h2" }, [h("h2", {}, ["Verlauf" + (I.real ? " (real)" : "")]),
          h("div", { class: "seg small", role: "group", "aria-label": "Achse" }, [["lin", "linear"], ["log", "logarithmisch"]].map(function (o) {
            return h("button", { type: "button", class: S.scale === o[0] ? "on" : "", onclick: function () { S.scale = o[0]; BN.store.set("vergleich:scale", o[0]); draw(); } }, [o[1]]);
          }))]),
        h("p", { class: "mut sm" }, ["Bitcoin zum Kurs am 1.1. des Planjahres (wie DCA-Plan), andere Pfade nach den 12 Raten des Jahres."]),
        BN.ui.chart({ type: "line", data: { labels: labels, datasets: ds }, options: {
          plugins: { tooltip: { callbacks: { label: function (it) { return it.dataset.label + ": " + F().money(it.parsed.y); } } } },
          scales: { y: { type: log ? "logarithmic" : "linear", ticks: { callback: function (v) { return log && !/^[125]/.test(String(v)) ? "" : F().short(v); } } } }
        } }, window.innerWidth < 600 ? 300 : 380)
      ]);
    }

    function tableCard(R) {
      var ps = R.paths;
      var t = h("table", { class: "data" }, [
        h("thead", {}, [h("tr", {}, [h("th", {}, ["Planjahr"]), h("th", {}, ["Einzahlungen"])].concat(ps.map(function (p) { return h("th", {}, [p.label]); })))]),
        h("tbody", {}, ps[0].rows.map(function (r, i) {
          return h("tr", {}, [h("td", {}, [String(r.year)]), h("td", {}, [F().money(+I.rate * 12 * r.k)])].concat(ps.map(function (p) { return h("td", {}, [F().money(p.rows[i].shown)]); })));
        }))
      ]);
      return h("section", { class: "card" }, [h("h2", {}, ["Jahr für Jahr"]), h("p", { class: "mut sm" }, ["Zeile = Planjahr nach seinen 12 Raten; Bitcoin zum Kurs am 1.1. des Jahres" + (I.real ? ", Werte in heutiger Kaufkraft" : "") + "; Einzahlungen nominal."]), h("div", { class: "tblw" }, [h("div", { class: "scroll" }, [t])])]);
    }

    draw();
  }

  BN.page("vergleich", { title: "Altersvorsorge-Vergleich", group: "Analyse", render: render });
})(typeof window !== "undefined" ? window : globalThis);
