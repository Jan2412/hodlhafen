/* Sparplan nach Bewertung – Rückblick: fester Sparplan gegen Kaufen nach Abstand zum Power-Law-Fair-Value. */
(function (root) {
  var BN = root.BN = root.BN || {};
  if (!BN.page || typeof document === "undefined") return;
  var h = function () { return BN.ui.h.apply(null, arguments); };
  var F = function () { return BN.fmt; };
  var C = function () { return BN.calc.smartdca; };
  var MON = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

  function render(el) {
    BN.onChange(function () { if (el.isConnected) draw(); });
    function inputs() { return Object.assign({}, C().DEFAULTS, BN.store.get("in:smartdca", {}), { cur: BN.state.cur }); }
    function set(k, v) { var I = BN.store.get("in:smartdca", {}); I[k] = v; BN.store.set("in:smartdca", I); draw(); }

    function draw() {
      BN.ui.clearCharts();
      var I = inputs(), r = C().run(I), cur = I.cur, cy = BN.model.currentYear();
      var sy = +I.start.slice(0, 4), sm = +I.start.slice(5, 7);
      el.innerHTML = "";
      el.appendChild(h("header", { class: "phead" }, [h("div", { class: "crumb" }, ["Rechner / Sparplan nach Bewertung"]), h("h1", {}, ["Sparplan nach Bewertung"]),
        h("p", { class: "lead" }, ["Hätte es sich gelohnt, unter dem Fair Value mehr zu kaufen und darüber weniger? Ein Rückblick mit echten Kursen."]),
        h("details", { class: "help" }, [h("summary", {}, ["So wird gerechnet"]), h("div", { html:
          "<p>Beide Pläne bekommen jeden Monat denselben Betrag. Der <b>feste Sparplan</b> kauft immer für den ganzen Betrag. Der <b>Bewertungsplan</b> kauft am Monatsersten für Betrag × Gewicht. Das Gewicht hängt vom Kurs im Verhältnis zum Power-Law-Fair-Value ab: Unter dem Fair Value ist es größer als 1, darüber kleiner.</p>" +
          "<p>Was der Bewertungsplan nicht ausgibt, bleibt als Bargeld-Reserve liegen (ohne Zinsen). Aus ihr kauft er später nach, aber nie mehr, als in der Reserve liegt. So weiß der Plan nie, was danach passiert. Am Ende zählt die Reserve zum Wert dazu.</p>" +
          "<p>Kurse: echte Monatsanfangskurse in USD, umgerechnet zum heutigen Wechselkurs. Gebühren sind nicht eingerechnet.</p>" })])]));

      var years = []; for (var y = 2013; y <= cy; y++) years.push({ v: y, l: String(y) });
      var box = h("section", { class: "card inputs" }, [h("h2", {}, ["Deine Angaben"]),
        h("p", { class: "sentence" }, ["Ab ",
          BN.ui.input({ id: "sm", type: "select", label: "Startmonat", options: MON.map(function (m, i) { return { v: i + 1, l: m }; }) }, { sm: sm }, function (k, v) { set("start", sy + "-" + ("0" + v).slice(-2)); }, true), " ",
          BN.ui.input({ id: "sy", type: "select", label: "Startjahr", options: years }, { sy: sy }, function (k, v) { set("start", v + "-" + ("0" + sm).slice(-2)); }, true),
          " jeden Monat ", BN.ui.input({ id: "monthly", type: "money", label: "Monatsbetrag", min: 1, max: 1e6 }, I, set, true), " sparen."]),
        h("div", { class: "row" }, [h("span", { class: "mut sm" }, ["Stärke der Gewichtung: "]),
          BN.ui.input({ id: "strength", type: "seg", label: "Stärke", options: Object.keys(C().STRENGTH).map(function (k) { return { v: k, l: C().STRENGTH[k].label }; }) }, I, set)]),
        h("p", { class: "mut sm" }, [C().STRENGTH[I.strength].txt + ". Bei Kurs = Fair Value: 1×."]),
        h("div", { class: "chips" }, [2015, 2018, 2020, 2022, 2024].map(function (y) {
          return h("button", { class: "chip" + (I.start === y + "-01" ? " on" : ""), onclick: function () { set("start", y + "-01"); } }, ["ab " + y]);
        }))]);
      el.appendChild(box);

      var fx = r.fixed, s = r.smart, better = r.moreValue >= 0;
      el.appendChild(h("section", { class: "result" }, [
        h("div", { class: "hero t-" + (better ? "good" : "bad") }, [h("div", { class: "hv" }, [(r.moreValue >= 0 ? "+" : "−") + F().num(Math.abs(r.moreValue) * 100, 1) + "\u00a0%"]),
          h("div", { class: "hl" }, ["Bewertungsplan gegen festen Sparplan"]),
          h("p", {}, ["Mit " + F().money(fx.invested, cur) + " Einsatz seit " + MON[sm - 1] + " " + sy + " hätte der Bewertungsplan heute " + F().money(s.value, cur) + " statt " + F().money(fx.value, cur) + (s.cash > 1 ? " (davon " + F().money(s.cash, cur) + " Reserve)" : "") + "."])]),
        BN.ui.kpis([
          { label: "Fester Sparplan", value: F().btc(fx.btc, 4), sub: "Ø Kaufkurs " + F().money(fx.avg, cur) },
          { label: "Bewertungsplan", value: F().btc(s.btc, 4), sub: "Ø Kaufkurs " + F().money(s.avg, cur), tone: r.moreBtc >= 0 ? "good" : "bad" },
          { label: "Mehr Bitcoin", value: (r.moreBtc >= 0 ? "+" : "−") + F().num(Math.abs(r.moreBtc) * 100, 1) + "\u00a0%", sub: F().btc(s.btc - fx.btc, 4) },
          { label: "Größte Reserve", value: F().money(s.maxCash, cur), sub: "zwischendurch nicht investiert" }
        ])]));

      var lab = r.rows.map(function (x) { return x.month.slice(5) + "/" + x.month.slice(2, 4); });
      el.appendChild(h("section", { class: "card" }, [h("h2", {}, ["Bestand im Verlauf"]),
        BN.ui.chart({ type: "line", data: { labels: lab, datasets: [
          { label: "Bewertungsplan", data: r.rows.map(function (x) { return x.smartBtc; }), borderColor: BN.ui.col("btc"), pointRadius: 0, borderWidth: 2.5 },
          { label: "Fester Sparplan", data: r.rows.map(function (x) { return x.fixBtc; }), borderColor: BN.ui.col("grey"), borderDash: [6, 4], pointRadius: 0, borderWidth: 2 }] },
          options: { interaction: { mode: "index", intersect: false }, plugins: { tooltip: { callbacks: { label: function (c) { return c.dataset.label + ": " + F().btc(c.parsed.y, 4); } } } } } }, 300)]));
      el.appendChild(h("section", { class: "card" }, [h("h2", {}, ["Monatlicher Kauf"]),
        BN.ui.chart({ data: { labels: lab, datasets: [
          { type: "bar", label: "Kauf Bewertungsplan", data: r.rows.map(function (x) { return x.buy; }), backgroundColor: BN.ui.col("btc"), yAxisID: "y" },
          { type: "line", label: "Fester Betrag", data: r.rows.map(function () { return +I.monthly; }), borderColor: BN.ui.col("grey"), borderDash: [6, 4], pointRadius: 0, borderWidth: 1.5, yAxisID: "y" },
          { type: "line", label: "Kurs ÷ Fair Value", data: r.rows.map(function (x) { return x.mult; }), borderColor: BN.ui.col("debt"), pointRadius: 0, borderWidth: 1.5, yAxisID: "m" }] },
          options: { interaction: { mode: "index", intersect: false }, scales: { y: { position: "left", ticks: { callback: function (v) { return F().money(v, cur); } } }, m: { position: "right", grid: { drawOnChartArea: false }, ticks: { callback: function (v) { return F().num(v, 1) + "×"; } } } },
            plugins: { tooltip: { callbacks: { label: function (c) { return c.dataset.label + ": " + (c.dataset.yAxisID === "m" ? F().num(c.parsed.y, 2) + "×" : F().money(c.parsed.y, cur)); } } } } } }, 300),
        h("p", { class: "mut sm" }, ["Balken: Kauf des Bewertungsplans im Monat. Rote Linie: Kurs im Verhältnis zum Fair Value (rechte Achse)."])]));

      var by = {}; r.rows.forEach(function (x) { var b = by[x.year] || (by[x.year] = { year: x.year, inv: 0, fb: 0, sp: 0, sb: 0, m: 0, n: 0, cash: 0 }); b.inv += +I.monthly; b.fb += +I.monthly / x.price; b.sp += x.buy; b.sb += x.buy / x.price; b.m += x.mult; b.n++; b.cash = x.cash; });
      var rowsY = Object.keys(by).map(function (k) { return by[k]; });
      el.appendChild(h("section", { class: "card" }, [h("h2", {}, ["Jahr für Jahr"]), h("div", { class: "tblw" }, [h("div", { class: "scroll" }, [h("table", { class: "data", "data-even": "" }, [
        h("thead", {}, [h("tr", {}, ["Jahr", "Ø Kurs ÷ Fair Value", "Einzahlung", "Kauf Bewertungsplan", "BTC fest", "BTC Bewertung", "Reserve Ende"].map(function (t) { return h("th", {}, [t]); }))]),
        h("tbody", {}, rowsY.map(function (b) { return h("tr", {}, [String(b.year), F().num(b.m / b.n, 2) + "×", F().money(b.inv, cur), F().money(b.sp, cur), F().num(b.fb, 5), F().num(b.sb, 5), F().money(b.cash, cur)].map(function (t) { return h("td", {}, [t]); })); }))])])])]));
      el.appendChild(h("p", { class: "disc" }, ["Rückblick mit echten Kursen, keine Prognose. Keine Anlageberatung."]));
    }
    draw();
  }

  BN.page("smartdca", { title: "Sparplan nach Bewertung", group: "Rechner", render: render });
})(typeof window !== "undefined" ? window : globalThis);
