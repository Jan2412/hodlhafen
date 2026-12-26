/* Tool-Seiten: Kursrechner, Break-even, Sats-Rechner, Alle Tools. Rechenlogik in js/core/toolcalc.js (BN.toolcalc). */
(function (root) {
  var BN = root.BN = root.BN || {};
  var h = function () { return BN.ui.h.apply(null, arguments); };
  var F = function () { return BN.fmt; };
  var TC = function () { return BN.toolcalc; };
  function money(v, d) { return F().money(v, null, d); }
  function cur() { return BN.state.cur; }
  function deDate(iso) { return TC().deDate(iso); }
  function signPct(v, d) { return v == null || !isFinite(v) ? "–" : (v >= 0 ? "+" : "−") + F().num(Math.abs(v) * 100, d == null ? 1 : d) + "\u00a0%"; }
  function tone(v) { return v > 0 ? "good" : v < 0 ? "bad" : "neutral"; }
  function addYearsIso(iso, n) { var d = new Date(Date.parse(iso + "T00:00:00Z")); d.setUTCFullYear(d.getUTCFullYear() + n); return d.toISOString().slice(0, 10); }
  function esc(s) { return F().esc(s); }
  function mny(v) { return v == null || !isFinite(v) ? "–" : money(v, v < 100 ? TC().smartDec(v) : 0); }
  function kv(k, v) { var o = {}; o[k] = v; return o; }

  var CSS = [
    ".tl-two{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(320px,100%),1fr));gap:16px}",
    ".tl-form{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(190px,100%),1fr));gap:12px;margin:8px 0 6px}",
    ".tl-form label{display:block;font-size:14px;color:var(--mut);margin-bottom:4px}.tl-form input[type=date]{width:100%}",
    ".tl-res{font-size:18px;margin:12px 0 4px}.tl-res b{font-weight:600}",
    ".tl-src{font-size:13px;color:var(--mut)}",
    ".tl-when{list-style:none;padding:0;margin:10px 0}.tl-when li{display:flex;flex-wrap:wrap;justify-content:space-between;gap:6px 14px;padding:10px 0;border-bottom:1px solid var(--line)}",
    ".tl-when li span:last-child{font-weight:600;text-align:right}",
    ".tl-prog{height:10px;border-radius:99px;background:var(--bg2);overflow:hidden;margin:8px 0 4px}.tl-prog i{display:block;height:100%;background:var(--btc)}",
    ".tl-pos{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;padding:12px 0;border-bottom:1px solid var(--line)}.tl-pos>div{flex:1 1 150px;min-width:0}.tl-pos>button{flex:0 0 auto}",
    ".tl-pos label{display:block;font-size:13px;color:var(--mut);margin-bottom:3px}.tl-pos input[type=date]{width:100%}",
    ".tl-pos .tl-del{min-height:42px}",
    ".tl-ladder{margin:6px 0 0}.tl-ladder svg{max-width:100%;height:auto;display:block;margin:0 auto}",
    ".tl-ladder text{fill:var(--ink);font:14px Inter,system-ui,sans-serif}.tl-ladder text.m{fill:var(--mut)}.tl-ladder .ax{stroke:var(--line);stroke-width:2}",
    ".tl-sats{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(220px,100%),1fr));gap:12px;align-items:end}",
    ".tl-sats label{display:block;font-size:14px;color:var(--mut);margin-bottom:4px}.tl-sats input{width:100%;font-size:22px;font-variant-numeric:tabular-nums}",
    ".tl-sats .eq{display:none}",
    ".tl-items .tl-it{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr) minmax(0,1fr) auto;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid var(--line)}",
    ".tl-items .tl-it input{width:100%}.tl-items .tl-it .s{text-align:right;font-variant-numeric:tabular-nums}",
    "@media (max-width:560px){.tl-items .tl-it{grid-template-columns:1fr 1fr auto}.tl-items .tl-it .s{grid-column:1/3;text-align:left}}",
    ".tl-search{width:100%;max-width:420px}",
    ".tl-sats input.tl-bad{border-color:var(--bad);outline:2px solid var(--bad)}.tl-err{color:var(--bad);font-size:14px;margin:6px 0 0;min-height:1em}",
    ".tl-miss{color:var(--warn);font-size:13px;margin:4px 0 0;flex-basis:100%}"
  ].join("\n");
  function injectCss() { if (document.getElementById("tl-css")) return; var s = document.createElement("style"); s.id = "tl-css"; s.textContent = CSS; document.head.appendChild(s); }

  function head(crumb, title, lead, help) {
    return h("header", { class: "phead" }, [
      h("div", { class: "crumb" }, [crumb]), h("h1", {}, [title]), h("p", { class: "lead" }, [lead]),
      help ? h("details", { class: "help" }, [h("summary", {}, ["So wird gerechnet"]), h("div", { html: help })]) : null
    ]);
  }
  function disc() { return h("p", { class: "disc" }, ["Projektion, keine Prognose. Keine Anlage-, Steuer- oder Rechtsberatung."]); }
  function fxNote() {
    var c = cur(); if (c === "USD") return "Vergangene Kurse sind echte USD-Kurse.";
    return "Vergangene Kurse sind echte USD-Kurse, umgerechnet mit dem heutigen Wechselkurs (1 USD = " + F().num(BN.model.fx(c), 4) + " " + c + ") – nicht mit dem Wechselkurs von damals.";
  }
  function dateInput(val, min, max, onChange, label) {
    var e = h("input", { type: "date", value: val || "", min: min, max: max, "aria-label": label, onchange: function () {
      if (!e.value) return;
      var v = TC().clampDate(e.value, min, max, null);
      if (!v) { e.value = val || ""; return; }
      if (v !== e.value) { e.value = v; BN.ui.toast("Datum auf " + deDate(min) + " – " + deDate(max) + " begrenzt"); }
      onChange(v);
    } });
    return e;
  }
  function moneyField(id, label, obj, onChange, extra) { return BN.ui.input(Object.assign({ id: id, label: label, type: "money", min: 0 }, extra || {}), obj, onChange, false); }
  function chips(list) { return h("div", { class: "chips" }, list.map(function (c) { return h("button", { type: "button", class: "chip", onclick: c[1] }, [c[0]]); })); }

  /* ================= Kursrechner ================= */
  function kursrechner(el) {
    injectCss();
    var today = TC().todayIso(), first = TC().dateOf(Math.ceil(TC().firstDay())), MAXD = "2040-12-31";
    var S = Object.assign({ amount: 1000, from: "2020-01-01", to: today, fv: today, x: 100000 }, BN.store.get("kursrechner:in", {}));
    function save() { BN.store.set("kursrechner:in", S); }
    function clampD(d) { return d < first ? first : d > MAXD ? MAXD : d; }
    BN.onChange(function () { if (el.isConnected) draw(); });

    function draw() {
      BN.ui.clearCharts(); el.innerHTML = "";
      el.appendChild(head("Rechner / Kursrechner", "Kursrechner", "Was wäre dein Geld heute wert, wo liegt der Fair Value an einem Datum, und wann könnte ein Bitcoin einen bestimmten Preis kosten?",
        "<p><b>Vergangenheit:</b> echte Kurse aus der Historie (Werte etwa halbmonatlich, dazwischen log-linear verbunden), in USD; andere Währungen mit dem heutigen Wechselkurs.</p>" +
        "<p><b>Zukunft:</b> 4-Jahres-Zyklusmodell (Werte am 1. Januar, dazwischen log-linear verbunden; im laufenden Jahr ab heutigem Kurs).</p>" +
        "<p><b>Fair Value:</b> log10(P) = −16,180 + 5,592 · log10(Tage seit 1.1.2009); unteres Band " + BN.model.floorTxt() + ", oberes Band 4×.</p>" +
        "<p><b>Halving:</b> Blockhöhe geschätzt ab Block 840.000 am 20.04.2024 mit 144 Blöcken pro Tag (10 Minuten je Block).</p>"));
      el.appendChild(secValue());
      el.appendChild(secFair());
      el.appendChild(h("div", { class: "tl-two" }, [secWhen(), secHalving()]));
      el.appendChild(disc());
    }

    function secValue() {
      var box = h("section", { class: "card" }, [h("h2", {}, ["Was wäre mein Geld wert?"])]), out = h("div");
      function set(k, v) { S[k] = v; save(); calc(); }
      box.appendChild(h("div", { class: "tl-form" }, [
        h("div", {}, [h("label", { for: "f-tl-amount" }, ["Betrag"]), moneyField("tl-amount", "Betrag", { "tl-amount": S.amount }, function (k, v) { set("amount", v); })]),
        h("div", {}, [h("label", {}, ["Investiert am"]), dateInput(S.from, first, MAXD, function (v) { set("from", clampD(v)); }, "Investiert am")]),
        h("div", {}, [h("label", {}, ["Wert am"]), dateInput(S.to, first, MAXD, function (v) { set("to", clampD(v)); }, "Wert am")])
      ]));
      function quick(from, to) { if (from) S.from = from; if (to) S.to = to; save(); draw(); }
      box.appendChild(chips([
        ["Wert heute", function () { quick(null, today); }], ["Seit 2016", function () { quick("2016-01-01", today); }], ["Seit 2020", function () { quick("2020-01-01", today); }],
        ["Vor 1 Jahr", function () { quick(addYearsIso(today, -1), today); }], ["Bis 2030 (Modell)", function () { quick(today, "2030-01-01"); }]
      ]));
      box.appendChild(out);
      function calc() {
        out.innerHTML = "";
        var a = S.from, b = S.to, swapped = false;
        if (a > b) { var t = a; a = b; b = t; swapped = true; }
        var r = TC().investValue(S.amount || 0, a, b, cur(), S.fromToday);
        var srcTxt = function (s, ph) { return s === "hist" ? "echter Kurs" : s === "spot" ? "Kurs heute" : "Zyklusmodell" + (ph ? " (" + ph + ")" : ""); };
        out.appendChild(h("p", { class: "tl-res" }, [money(S.amount || 0) + " am " + deDate(a) + " wären am " + deDate(b) + " ", h("b", {}, [money(r.value)]), " wert" + (r.srcTo === "model" ? " (Modellrechnung)." : ".")]));
        if (swapped) out.appendChild(h("p", { class: "mut sm" }, ["Die Daten waren vertauscht – gerechnet wird vom früheren zum späteren Datum."]));
        out.appendChild(BN.ui.kpis([
          { label: "Gekauft", value: F().btc(r.btc, r.btc >= 1 ? 4 : 6), sub: "Kaufkurs " + money(r.priceFrom, r.priceFrom < 100 ? 2 : 0) + " · " + srcTxt(r.srcFrom) },
          { label: "Kurs am " + deDate(b), value: money(r.priceTo, r.priceTo < 100 ? 2 : 0), sub: srcTxt(r.srcTo, r.phaseTo) },
          { label: "Gewinn / Verlust", value: (r.gain >= 0 ? "+" : "−") + money(Math.abs(r.gain)), tone: tone(r.gain), sub: F().num(r.mult, r.mult < 10 ? 2 : 0) + "-fach" },
          { label: "Pro Jahr", value: r.cagr == null ? "–" : signPct(r.cagr), sub: r.cagr == null ? "erst ab 1 Jahr Haltedauer" : "über " + F().num(r.years, 1) + " Jahre" }
        ]));
        var notes = [];
        if (r.srcFrom === "hist" || r.srcTo === "hist") notes.push(fxNote());
        if (r.srcTo === "model" || r.srcFrom === "model") notes.push("Zukünftige Kurse stammen aus dem 4-Jahres-Zyklusmodell – ein Rechenwert, keine Prognose.");
        if (r.srcTo === "model" || r.srcFrom === "model") {
          var tf = BN.ui.fromTodayField(), I = { model: "cycle", fromToday: !!S.fromToday };
          out.appendChild(BN.ui.field(Object.assign({}, tf, { note: tf.note(I) }), BN.ui.input(tf, I, set)));
        }
        notes.forEach(function (n) { out.appendChild(h("p", { class: "tl-src" }, [n])); });
      }
      calc();
      return box;
    }

    function secFair() {
      var box = h("section", { class: "card" }, [h("h2", {}, ["Fair Value an einem Datum"])]), kp = h("div");
      S.fv = TC().clampDate(S.fv, first, MAXD, today);
      var di = dateInput(S.fv, first, MAXD, function (v) { pick(v, true); }, "Datum für Fair Value");
      box.appendChild(h("div", { class: "row" }, [h("label", {}, ["Datum "]), di]));
      box.appendChild(chips([["Heute", function () { pick(today, true); }], ["1.1.2028", function () { pick("2028-01-01", true); }], ["1.1.2030", function () { pick("2030-01-01", true); }], ["1.1.2035", function () { pick("2035-01-01", true); }]]));
      box.appendChild(kp);
      var m = BN.model, fx = m.fx(cur()), d0 = m.jan1(2012), d1 = m.jan1(2041), td = m.todayDay();
      var hist = BN.market.weekly().filter(function (r) { return r.day >= d0 && r.usd > 0; }).map(function (r) { return { x: r.day, y: r.usd * fx }; });
      var fs = TC().fairSeries(d0, d1, 30, cur());
      var marker = function (iso) { var f = TC().fairOn(iso, cur()); return [{ x: f.day, y: f.fair }]; };
      var chartRef = null;
      var cfg = {
        type: "line",
        data: { datasets: [
          { label: "Kurs", data: hist, borderColor: BN.ui.col("btc"), borderWidth: 1.6, pointRadius: 0 },
          { label: "Fair Value", data: fs.map(function (p) { return { x: p.day, y: p.fair }; }), borderColor: BN.ui.col("blue"), borderWidth: 1.6, pointRadius: 0 },
          { label: "Unteres Band", data: fs.map(function (p) { return { x: p.day, y: p.floor }; }), borderColor: BN.ui.col("good"), borderWidth: 1.2, borderDash: [5, 4], pointRadius: 0 },
          { label: "Oberes Band 4×", data: fs.map(function (p) { return { x: p.day, y: p.cap }; }), borderColor: BN.ui.col("bad"), borderWidth: 1.2, borderDash: [5, 4], pointRadius: 0 },
          { label: "Gewählt", data: marker(S.fv), type: "scatter", pointRadius: 7, pointHoverRadius: 8, backgroundColor: BN.ui.col("violet"), borderColor: "#fff", borderWidth: 2, showLine: false }
        ] },
        options: {
          parsing: true,
          interaction: { mode: "nearest", axis: "x", intersect: false },
          scales: {
            x: { type: "linear", min: d0, max: d1, ticks: { stepSize: 365.25 * 2, callback: function (v) { return String(new Date(Date.UTC(2009, 0, 1) + (v + 2) * 864e5).getUTCFullYear()); }, maxRotation: 0 } },
            y: { type: "logarithmic", ticks: { callback: function (v) { var l = Math.log10(v); return Math.abs(l - Math.round(l)) < 1e-6 ? F().short(v) : ""; } } }
          },
          plugins: {
            tooltip: { callbacks: { title: function (it) { return it.length ? deDate(TC().dateOf(it[0].parsed.x)) : ""; }, label: function (c) { return c.dataset.label + ": " + money(c.parsed.y, c.parsed.y < 100 ? 2 : 0); } } },
            legend: { labels: { filter: function (it) { return it.text !== "Gewählt"; } } }
          },
          onClick: function (evt, els, chart) {
            chartRef = chart;
            var x = chart.scales.x.getValueForPixel(evt.x); if (!isFinite(x)) return;
            pick(TC().clampDate(TC().dateOf(Math.max(d0, Math.min(d1 - 1, x))), first, MAXD, today), false, chart);
          }
        }
      };
      function pick(iso, fromInput, chart) {
        S.fv = iso; save(); di.value = iso; kpis();
        var c = chart || chartRef || findChart();
        if (c) { c.data.datasets[4].data = marker(iso); c.update("none"); }
      }
      var box2 = BN.ui.chart(cfg, 320);
      function findChart() { var cv = box2.querySelector("canvas"); return cv && root.Chart && root.Chart.getChart ? root.Chart.getChart(cv) : null; }
      function kpis() {
        kp.innerHTML = "";
        var f = TC().fairOn(S.fv, cur()), past = f.actual != null;
        kp.appendChild(BN.ui.kpis([
          { label: "Fair Value am " + deDate(S.fv), value: mny(f.fair) },
          { label: "Unteres Band (" + BN.model.floorTxt() + ")", value: mny(f.floor) },
          { label: "Oberes Band (4×)", value: mny(f.cap) },
          past ? { label: f.day >= td - 0.5 ? "Kurs heute" : "Kurs damals", value: mny(f.actual), sub: f.zone ? F().num(f.mult, 2) + "× Fair · " + f.zone : "kein Fair Value für dieses Datum", tone: f.mult < 0.8 ? "good" : f.mult < 1.5 ? "neutral" : "bad" }
            : { label: "Kurs damals", value: "–", sub: "liegt in der Zukunft" }
        ]));
        if (past && f.day < td - 0.5) kp.appendChild(h("p", { class: "tl-src" }, [fxNote()]));
      }
      kpis();
      box.appendChild(box2);
      box.appendChild(h("p", { class: "mut sm" }, ["Tipp: Klick ins Diagramm wählt das Datum. Logarithmische Preisachse."]));
      return box;
    }

    function secWhen() {
      var box = h("section", { class: "card" }, [h("h2", {}, ["Wann kostet ein Bitcoin …?"])]), out = h("div");
      var o = { "tl-x": S.x };
      box.appendChild(h("div", { class: "tl-form" }, [h("div", {}, [h("label", { for: "f-tl-x" }, ["Preis"]), moneyField("tl-x", "Preis", o, function (k, v) { S.x = v; save(); calc(); }, { min: 1 })])]));
      box.appendChild(chips([100000, 250000, 500000, 1000000].map(function (v) { return [F().short(v), function () { S.x = v; save(); draw(); }]; })));
      box.appendChild(out);
      function calc() {
        out.innerHTML = "";
        var r = TC().whenPrice(S.x || 1, cur());
        function txt(x, already) { if (!x) return already; var y = x.years; return deDate(x.date) + " · " + (y < 1 ? "in " + Math.max(1, Math.round(x.days / 30.44)) + " Monaten" : "in " + F().num(y, 1) + " Jahren"); }
        out.appendChild(h("ul", { class: "tl-when" }, [
          h("li", {}, [h("span", {}, ["Frühestens (oberes Band 4×)"]), h("span", {}, [txt(r.early, "Band liegt heute schon darüber")])]),
          h("li", {}, [h("span", {}, ["Am Fair Value"]), h("span", {}, [txt(r.fair, "Fair Value liegt heute schon darüber")])]),
          h("li", {}, [h("span", {}, ["Spätestens (unteres Band)"]), h("span", {}, [txt(r.late, "Boden liegt heute schon darüber")])])
        ]));
        if (r.reachedToday) out.appendChild(h("p", { class: "note" }, ["Der heutige Kurs (" + money(BN.model.spot(cur())) + ") liegt schon über diesem Preis."]));
        out.appendChild(h("p", { class: "tl-src" }, ["Die Tage, an denen die Power-Law-Kurven den Preis erreichen – nur wenn der Kurs im Korridor bleibt. Kein Versprechen."]));
      }
      calc();
      return box;
    }

    function secHalving() {
      var hv = TC().halving(), box = h("section", { class: "card" }, [h("h2", {}, ["Nächstes Halving"])]);
      var d = Math.max(0, hv.daysLeft);
      box.appendChild(BN.ui.kpis([
        { label: "Voraussichtlich", value: deDate(hv.next.date), sub: "Block " + F().num(hv.next.block) },
        { label: "Noch", value: F().num(Math.floor(d)) + " Tage", sub: "≈ " + F().num(d / 30.44, 0) + " Monate · " + F().num(hv.blocksLeft) + " Blöcke" }
      ]));
      box.appendChild(h("div", { class: "tl-prog", role: "img", "aria-label": "Fortschritt der Epoche " + F().pct(hv.progress, 0) }, [h("i", { style: "width:" + (hv.progress * 100).toFixed(1) + "%" })]));
      box.appendChild(h("p", { class: "mut sm" }, ["Blockhöhe heute geschätzt: " + F().num(hv.height) + " (" + F().pct(hv.progress, 0) + " der Epoche). Belohnung danach: " + F().num(hv.next.reward, 4) + " BTC je Block."]));
      var rows = hv.rows.map(function (r) {
        return h("tr", { class: r.current ? "on" : "" }, [h("td", {}, [(r.est ? "≈ " : "") + deDate(r.date)]), h("td", {}, [F().num(r.block)]), h("td", {}, [r.reward.toLocaleString("de-DE", { maximumFractionDigits: 8 }) + " BTC"]), h("td", {}, [F().num(r.perDay, r.perDay % 1 ? 1 : 0)]), h("td", {}, [r.current ? "jetzt" : ""])]);
      });
      box.appendChild(h("div", { class: "scroll" }, [h("table", { class: "data" }, [h("thead", {}, [h("tr", {}, ["Ab", "Block", "Belohnung", "BTC/Tag", ""].map(function (x) { return h("th", {}, [x]); }))]), h("tbody", {}, rows)])]));
      box.appendChild(h("p", { class: "tl-src" }, ["≈ = geschätzt mit 10 Minuten je Block. Echte Blockzeiten schwanken; das Datum kann sich um Wochen verschieben."]));
      return box;
    }
    draw();
  }

  /* ================= Break-even ================= */
  function breakeven(el) {
    injectCss();
    var L = BN.ledger;
    BN.onChange(function () { if (el.isConnected) draw(); });
    function positions() {
      var p = BN.store.get("breakeven:positions", null);
      if (!p) p = [{ id: "b1", date: "", btc: 0.05, price: 60000, fee: 15, cur: "EUR" }];
      return p;
    }
    function savePos(p) { BN.store.set("breakeven:positions", p); }
    function fxFrom(c) { return BN.model.fx(cur()) / BN.model.fx(c || "EUR"); }

    function draw() {
      el.innerHTML = "";
      var txs = L ? L.store.ownTxs() : [];
      var src = BN.store.get("breakeven:src", txs.length ? "ledger" : "own");
      el.appendChild(head("Rechner / Break-even", "Break-even", "Ab welchem Kurs bist du mit deinen Käufen im Plus – inklusive Gebühren?",
        "<p><b>Break-even</b> = Gesamtkosten ÷ Menge. Gesamtkosten = Σ (Menge × Kaufkurs) + Gebühren.</p><p><b>Bitcoin-Käufe:</b> Einstand der noch vorhandenen Posten nach FIFO; bezahlte Beträge enthalten dort schon die Gebühren. Verkäufe verringern Menge und Einstand.</p><p><b>Preisleiter:</b> logarithmische Skala – gleiche Abstände bedeuten gleiche prozentuale Sprünge.</p>"));
      el.appendChild(h("div", { class: "row" }, [BN.ui.tabs([{ id: "ledger", label: "Bitcoin-Käufe" }, { id: "own", label: "Eigene Positionen" }], function (v) { BN.store.set("breakeven:src", v); draw(); }, src)]));
      var spot = BN.model.spot(cur()), res;
      if (src === "ledger") {
        if (!txs.length) {
          el.appendChild(h("section", { class: "card" }, [h("h2", {}, ["Noch keine Buchungen"]), h("p", {}, ["Trage deine Käufe unter „Bitcoin-Käufe“ ein oder rechne hier mit eigenen Positionen."]),
            h("div", { class: "row" }, [h("a", { class: "btn pri", href: "#kaeufe" }, ["Zu den Bitcoin-Käufen"]), h("button", { class: "btn", onclick: function () { BN.store.set("breakeven:src", "own"); draw(); } }, ["Eigene Positionen"])])]));
          el.appendChild(disc()); return;
        }
        var comp = L.compute(txs, { cur: cur() });
        res = TC().breakevenFromLedger(comp, spot); res.ledger = true;
        el.appendChild(h("p", { class: "mut sm" }, [txs.length + " Buchungen aus „Bitcoin-Käufe“ · Bestand " + F().btc(comp.total, 6) + ". ", h("a", { href: "#kaeufe" }, ["Bearbeiten →"])]));
        if (comp.warnings && comp.warnings.length) el.appendChild(h("p", { class: "note" }, ["Einige Buchungen buchen mehr ab, als in der Wallet lag – der Einstand kann unvollständig sein."]));
      } else {
        var P = positions();
        el.appendChild(ownEditor(P));
        res = TC().breakeven(P.filter(function (p) { return p.price != null; }).map(function (p) { var k = fxFrom(p.cur); return { btc: p.btc, price: p.price * k, fee: (p.fee || 0) * k }; }), spot);
      }
      el.appendChild(results(res, spot));
      el.appendChild(disc());
    }

    // Kaufkurs-Feld: leer lassen = Kurs vom Datum übernehmen (ohne Datum: Position zählt nicht)
    function priceField(i, val, p, k, upd) {
      var w = BN.ui.input({ id: "price" + i, label: "Kaufkurs", type: "money", min: 0 }, kv("price" + i, val), function (kk, v) { upd("price", v); }, false);
      w.addEventListener("change", function (e) {
        var inp = e.target; if (!inp || inp.value.trim() !== "") return;
        e.stopPropagation();
        p.fee = (p.fee || 0) * k; p.cur = cur();
        p.price = p.date ? TC().priceOn(p.date, cur()).price : null;
        savePos(P_ref); draw();
      }, true);
      return w;
    }
    var P_ref = null;
    function ownEditor(P) {
      P_ref = P;
      var box = h("section", { class: "card" }, [h("h2", {}, ["Deine Positionen"]), h("p", { class: "mut sm" }, ["Datum ist freiwillig – trägst du es ein und lässt den Kaufkurs leer, wird der Kurs von damals übernommen. Gebühren als Gesamtbetrag je Position."])]);
      P.forEach(function (p, i) {
        var k = fxFrom(p.cur), o = { btc: p.btc, price: p.price != null ? p.price * k : null, fee: (p.fee || 0) * k };
        function upd(key, v) {
          if (key === "btc") p.btc = v; else { p[key] = v; }
          if (key === "price" || key === "fee") { // in aktueller Währung speichern
            var other = key === "price" ? "fee" : "price"; if (p[other] != null) p[other] = p[other] * k; p.cur = cur();
          }
          savePos(P); draw();
        }
        var di = dateInput(p.date, TC().dateOf(Math.ceil(TC().firstDay())), TC().todayIso(), function (v) {
          p.date = v; if (p.price == null || !p.price) { p.price = TC().priceOn(v, cur()).price; p.fee = (p.fee || 0) * k; p.cur = cur(); }
          savePos(P); draw();
        }, "Kaufdatum");
        box.appendChild(h("div", { class: "tl-pos" }, [
          h("div", {}, [h("label", {}, ["Datum (optional)"]), di]),
          h("div", {}, [h("label", { for: "f-btc" + i }, ["Menge"]), BN.ui.input({ id: "btc" + i, label: "Menge", type: "btc", dec: 8, min: 0 }, kv("btc" + i, o.btc), function (kk, v) { upd("btc", v); }, false)]),
          h("div", {}, [h("label", { for: "f-price" + i }, ["Kaufkurs je BTC"]), priceField(i, o.price, p, k, upd)]),
          h("div", {}, [h("label", { for: "f-fee" + i }, ["Gebühren"]), BN.ui.input({ id: "fee" + i, label: "Gebühren", type: "num", dec: 2, suffix: F().sym(), min: 0 }, kv("fee" + i, o.fee), function (kk, v) { upd("fee", v); }, false)]),
          h("button", { class: "btn ghost tl-del", "aria-label": "Position löschen", onclick: function () { P.splice(i, 1); savePos(P); draw(); } }, ["Löschen"]),
          p.price == null ? h("p", { class: "tl-miss" }, ["Kaufkurs fehlt – trag ihn ein oder wähle ein Datum. Diese Position zählt noch nicht mit."]) : null
        ]));
      });
      box.appendChild(h("div", { class: "row" }, [
        h("button", { class: "btn", onclick: function () { P.push({ id: "b" + Date.now().toString(36), date: "", btc: 0.01, price: Math.round(BN.model.spot(cur())), fee: 0, cur: cur() }); savePos(P); draw(); } }, ["+ Position"]),
        L && L.store.ownTxs().length ? h("button", { class: "btn ghost", onclick: function () {
          var comp = L.compute(L.store.ownTxs(), { cur: cur() });
          P.length = 0; comp.lots.forEach(function (l, i) { P.push({ id: "l" + i, date: l.acquired, btc: l.btc, price: l.btc > 0 ? l.cost / l.btc : 0, fee: 0, cur: cur() }); });
          savePos(P); draw();
        } }, ["Aus Bitcoin-Käufen übernehmen"]) : null
      ]));
      return box;
    }

    function results(r, spot) {
      var box = h("section", { class: "card" }, [h("h2", {}, ["Ergebnis"])]);
      if (!r.btc) { box.appendChild(h("p", { class: "mut" }, ["Trage mindestens eine Position mit Menge und Kaufkurs ein."])); return box; }
      var c = cur(), floor = BN.model.fairToday(c) * BN.model.PL.floor, fair = BN.model.fairToday(c);
      box.appendChild(h("p", { class: "tl-res" }, r.be <= spot ? ["Du bist im Plus: Dein Break-even liegt bei ", h("b", {}, [money(r.be)]), ", der Kurs heute liegt " + F().pct(spot / r.be - 1, 1) + " darüber."]
        : ["Ab ", h("b", {}, [money(r.be)]), " bist du im Plus – der Kurs müsste noch " + F().pct(r.toBe, 1) + " steigen."]));
      box.appendChild(BN.ui.kpis([
        { label: "Break-even", value: money(r.be), sub: "Gesamtkosten ÷ Menge" },
        { label: "Kurs heute", value: money(spot), sub: signPct(spot / r.be - 1) + " zum Break-even", tone: tone(spot - r.be) },
        { label: "Wert heute", value: money(r.value), sub: F().btc(r.btc, r.btc >= 1 ? 4 : 6) },
        { label: "Gewinn / Verlust", value: (r.pnl >= 0 ? "+" : "−") + money(Math.abs(r.pnl)), sub: signPct(r.pnlPct), tone: tone(r.pnl) },
        r.ledger ? { label: "Einstand", value: money(r.cost), sub: "noch vorhandene Posten (FIFO), inkl. Gebühren" } : { label: "Investiert", value: money(r.cost), sub: r.fees ? "davon Gebühren " + money(r.fees, 2) : "inkl. Gebühren" }
      ]));
      box.appendChild(h("h3", {}, ["Preisleiter"]));
      box.appendChild(ladderSvg(TC().ladder({ spot: spot, be: r.be, floor: floor, fair: fair })));
      box.appendChild(h("p", { class: "tl-src" }, ["Logarithmische Skala. Boden und Fair Value: Power Law für heute. Gewinn ×2 heißt: doppelter Break-even-Kurs. Prozent = Abstand zum heutigen Kurs."]));
      return box;
    }

    function ladderSvg(rungs) {
      var cw = el.clientWidth || 600, W = Math.max(300, Math.min(500, cw - 40)), H = Math.max(440, rungs.length * 44 + 60), top = 24, bot = H - 24, ax = W < 420 ? 66 : 130;
      var lo = Math.min.apply(null, rungs.map(function (r) { return r.price; })) * 0.8, hi = Math.max.apply(null, rungs.map(function (r) { return r.price; })) * 1.15;
      function y(p) { return bot - (Math.log(p) - Math.log(lo)) / (Math.log(hi) - Math.log(lo)) * (bot - top); }
      var ys = rungs.map(function (r) { return y(r.price); }), ly = TC().spreadLabels(ys, 38, top + 6, bot - 14);
      var COL = { spot: BN.ui.col("btc"), be: BN.ui.col("blue"), target: BN.ui.col("good"), model: BN.ui.col("grey") };
      var s = '<svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Preisleiter: ' + esc(rungs.map(function (r) { return r.label + " " + money(r.price); }).join(", ")) + '">';
      var be = rungs.filter(function (r) { return r.id === "be"; })[0], sp = rungs.filter(function (r) { return r.id === "spot"; })[0];
      if (be && sp) { var y1 = y(Math.max(be.price, sp.price)), y2 = y(Math.min(be.price, sp.price)); s += '<rect x="' + (ax - 7) + '" y="' + y1 + '" width="14" height="' + Math.max(1, y2 - y1) + '" rx="4" fill="' + (sp.price >= be.price ? COL.target : BN.ui.col("bad")) + '" opacity=".35"/>'; }
      // Hilfslinien bei Zehnerpotenzen und deren Hälften
      for (var e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e++) [1, 2, 5].forEach(function (k) { var v = k * Math.pow(10, e); if (v > lo && v < hi) s += '<line x1="' + (ax - 4) + '" x2="' + (ax + 4) + '" y1="' + y(v) + '" y2="' + y(v) + '" class="ax" stroke-width="1"/><text x="' + (ax - 12) + '" y="' + (y(v) + 4) + '" text-anchor="end" class="m" font-size="11">' + esc(F().short(v)) + "</text>"; });
      s += '<line x1="' + ax + '" x2="' + ax + '" y1="' + top + '" y2="' + bot + '" class="ax"/>';
      rungs.forEach(function (r, i) {
        var c = COL[r.kind] || COL.model, yy = ys[i], ll = ly[i];
        s += '<circle cx="' + ax + '" cy="' + yy + '" r="' + (r.kind === "spot" || r.kind === "be" ? 7 : 5) + '" fill="' + c + '"/>';
        s += '<path d="M' + (ax + 8) + " " + yy + " L" + (ax + 26) + " " + ll + " L" + (ax + 34) + " " + ll + '" stroke="' + c + '" fill="none" stroke-width="1.2"/>';
        s += '<text x="' + (ax + 40) + '" y="' + (ll - 1) + '" font-weight="600">' + esc(r.label) + '</text>';
        s += '<text x="' + (ax + 40) + '" y="' + (ll + 14) + '" class="m" font-size="12.5">' + esc(money(r.price) + (r.id === "spot" ? "" : " · " + signPct(r.vsSpot, 0) + (W < 420 ? "" : " zu heute"))) + "</text>";
      });
      s += "</svg>";
      return h("div", { class: "tl-ladder", html: s });
    }
    draw();
  }

  /* ================= Sats-Rechner ================= */
  var DEF_ITEMS = [{ name: "Kaffee", price: 3.5 }, { name: "Döner", price: 8 }, { name: "Pizza", price: 12 }, { name: "Kinoticket", price: 13 }, { name: "Tankfüllung (50 l)", price: 90 }, { name: "Monatsticket ÖPNV", price: 58 }];
  function sats(el) {
    injectCss();
    BN.onChange(function () { if (el.isConnected) draw(); });
    function items() { var it = BN.store.get("sats:items", null); return it || DEF_ITEMS.map(function (x) { return { name: x.name, price: x.price, cur: "EUR" }; }); }
    function saveItems(it) { BN.store.set("sats:items", it); }
    function fmtF(k, v) { return !isFinite(v) ? "" : k === "fiat" ? F().num(v, TC().smartDec(v)) : k === "sats" ? F().num(v, Math.abs(v) < 10 && v % 1 ? 2 : 0) : F().num(v, 8); }
    function satsTxt(v) { return F().num(v, v < 10 && v % 1 ? 2 : 0) + " Sats"; }

    function draw() {
      BN.ui.clearCharts(); el.innerHTML = "";
      var c = cur(), price = BN.model.spot(c), T = TC();
      el.appendChild(head("Rechner / Sats-Rechner", "Sats-Rechner", "Rechne zwischen " + c + ", Satoshis und Bitcoin um. 1 Bitcoin = 100.000.000 Sats.",
        "<p>Umrechnung mit dem Kurs heute (" + esc(money(price)) + " je BTC" + ", " + BN.priceStand() + "). Sats = BTC × 100.000.000.</p>"));
      var last = BN.store.get("sats:last", { from: "fiat", value: 100 });
      var box = h("section", { class: "card" }, [h("h2", {}, ["Umrechnen"])]);
      var F3 = { fiat: null, sats: null, btc: null }, bad = null, msg = h("p", { class: "tl-err", role: "alert", "aria-live": "assertive" });
      function invalid(k, text) {
        bad = k;
        Object.keys(F3).forEach(function (x) { F3[x].removeAttribute("aria-invalid"); F3[x].classList.remove("tl-bad"); if (k && x !== k) F3[x].value = ""; });
        if (k) { F3[k].setAttribute("aria-invalid", "true"); F3[k].classList.add("tl-bad"); }
        msg.textContent = k ? text : "";
      }
      function fill(from, v, skip) {
        var r = T.sats(from, v, price);
        Object.keys(F3).forEach(function (k) { if (k !== skip) F3[k].value = fmtF(k, r[k]); });
      }
      [["fiat", "Betrag in " + c, "money"], ["sats", "Sats", "num"], ["btc", "Bitcoin", "btc"]].forEach(function (d) {
        var inp = h("input", { id: "tl-s-" + d[0], inputmode: "decimal", autocomplete: "off", "aria-label": d[1],
          oninput: function () {
            var raw = inp.value.trim(), v = raw === "" ? 0 : BN.ui.parseNum(raw, d[2]);
            if (!isFinite(v) || v < 0 || (raw !== "" && !/^[\d.,\s]+$/.test(raw.replace(/[€$]|CHF|BTC|sats?/gi, "")))) { invalid(d[0], v < 0 ? "Bitte keine negativen Zahlen." : "Bitte nur eine Zahl eingeben, z. B. 1.000 oder 0,005."); return; }
            invalid(null); fill(d[0], v, d[0]); BN.store.set("sats:last", { from: d[0], value: v });
          },
          onblur: function () { if (bad) return; var l = BN.store.get("sats:last", last); fill(l.from, l.value, null); },
          onfocus: function () { inp.select(); },
          onkeydown: function (e) { if (e.key === "Enter") inp.blur(); } });
        F3[d[0]] = inp;
      });
      box.appendChild(h("div", { class: "tl-sats" }, [["fiat", "Betrag in " + c], ["sats", "Sats"], ["btc", "Bitcoin"]].map(function (d) {
        return h("div", {}, [h("label", { for: "tl-s-" + d[0] }, [d[1]]), F3[d[0]]]);
      })));
      box.appendChild(msg);
      fill(last.from, last.value, null);
      box.appendChild(chips([[money(10), function () { set("fiat", 10); }], [money(100), function () { set("fiat", 100); }], ["10.000 Sats", function () { set("sats", 1e4); }], ["1 Mio. Sats", function () { set("sats", 1e6); }], ["1 BTC", function () { set("btc", 1); }]]));
      function set(k, v) { invalid(null); BN.store.set("sats:last", { from: k, value: v }); fill(k, v, null); }
      box.appendChild(h("p", { class: "tl-src" }, ["Kurs heute " + money(price) + " je BTC · 1 " + c + " ≈ " + satsTxt(T.sats("fiat", 1, price).sats) + " · 1 Sat ≈ " + money(price / 1e8, 6) + ". Tippe in ein beliebiges Feld."]));
      el.appendChild(box);

      var two = h("div", { class: "tl-two" });
      var rowsA = [1, 10, 100, 1000, 10000].map(function (v) { var r = T.sats("fiat", v, price); return h("tr", {}, [h("td", {}, [money(v)]), h("td", {}, [satsTxt(r.sats)]), h("td", {}, [F().num(r.btc, 8)])]); });
      var rowsB = [1000, 10000, 100000, 1e6, 1e7, 1e8].map(function (v) { var r = T.sats("sats", v, price); return h("tr", {}, [h("td", {}, [F().num(v) + " Sats"]), h("td", {}, [money(r.fiat, r.fiat < 10 ? 2 : 0)]), h("td", {}, [F().num(r.btc, r.btc < 1 ? 5 : 0)])]); });
      function tbl(hd, rows) { return h("div", { class: "scroll" }, [h("table", { class: "data" }, [h("thead", {}, [h("tr", {}, hd.map(function (x) { return h("th", {}, [x]); }))]), h("tbody", {}, rows)])]); }
      two.appendChild(h("section", { class: "card" }, [h("h2", {}, ["Typische Beträge"]), tbl([c, "Sats", "BTC"], rowsA)]));
      two.appendChild(h("section", { class: "card" }, [h("h2", {}, ["Sats in " + c]), tbl(["Sats", c, "BTC"], rowsB)]));
      el.appendChild(two);
      el.appendChild(secItems(price));
      el.appendChild(h("p", { class: "disc" }, ["Umrechnung zum angezeigten Kurs. Keine Anlageberatung."]));
    }

    function secItems(price) {
      var IT = items(), c = cur();
      var box = h("section", { class: "card tl-items" }, [h("h2", {}, ["Wie viele Sats kostet …?"]), h("p", { class: "mut sm" }, ["Deine eigene Liste – Namen und Preise kannst du ändern, Einträge hinzufügen oder löschen."])]);
      IT.forEach(function (it, i) {
        var k = BN.model.fx(c) / BN.model.fx(it.cur || "EUR"), p = (it.price || 0) * k;
        var sOut = h("span", { class: "s" }, [satsTxt(TC().sats("fiat", p, price).sats)]);
        var name = h("input", { value: it.name, "aria-label": "Name", onchange: function () { it.name = name.value.trim() || "Ohne Namen"; saveItems(IT); } });
        box.appendChild(h("div", { class: "tl-it" }, [name,
          BN.ui.input({ id: "it" + i, label: "Preis " + (it.name || ""), type: "num", dec: 2, suffix: F().sym(), min: 0 }, kv("it" + i, p), function (kk, v) { it.price = v; it.cur = c; saveItems(IT); draw(); }, false),
          sOut,
          h("button", { class: "btn ghost", "aria-label": "Eintrag löschen", onclick: function () { IT.splice(i, 1); saveItems(IT); draw(); } }, ["×"])]));
      });
      box.appendChild(h("div", { class: "row" }, [
        h("button", { class: "btn", onclick: function () { IT.push({ name: "Neuer Eintrag", price: 10, cur: c }); saveItems(IT); draw(); } }, ["+ Eintrag"]),
        h("button", { class: "btn ghost", onclick: function () { BN.store.del("sats:items"); draw(); } }, ["Liste zurücksetzen"])
      ]));
      return box;
    }
    draw();
  }

  /* ================= Alle Tools ================= */
  var GROUPS = ["Mein Vermögen", "Rechner", "Analyse"];
  var ORDER = ["vermoegen", "anlageplan", "kaeufe", "plancheck", "steuer", "etfsteuer", "notfall", "assistent", "dca", "smartdca", "fire", "entnahme", "bbd", "haushalt", "vergleich", "kursrechner", "breakeven", "sats", "chart", "powerlaw", "indikatoren", "netzwerk", "news", "welt"];
  var OLD = { dca: "DCA-Plan", plancheck: "Plan-Check", assistent: "Plan-Assistent" };   // Namen bis 1.35, die Suche findet sie weiter
  var DESC = {
    assistent: "Ein paar Fragen – dann der passende Rechner, schon ausgefüllt.",
    dca: "Regelmäßig kaufen: Was wird aus deiner Sparrate?",
    fire: "Ab welchem Alter kannst du mit deinem Bitcoin aufhören zu arbeiten?",
    bbd: "Bitcoin beleihen statt verkaufen – mit LTV-Verlauf und Crash-Test.",
    entnahme: "Wie lange reicht dein Bitcoin, wenn du jedes Jahr entnimmst – nach Steuern?",
    haushalt: "Bitcoin, Renten, ETF, Miete und Partner in einem Ruhestandsplan.",
    kaeufe: "Alle Käufe, Verkäufe und Wallets an einem Ort – mit CSV-Import.",
    steuer: "Was ist schon steuerfrei, was kostet ein Verkauf heute?",
    anlageplan: "Wie viel jeden Monat in welchen Topf geht, dazu Aufgaben und Notizen.",
    plancheck: "Liegt dein Bitcoin-Bestand dort, wo dein gespeicherter Plan ihn vorsieht?",
    news: "Kursbewegung, Kontext und eine sachliche Einordnung.",
    chart: "Kursverlauf mit Power-Law-Korridor, Durchschnitten und Halvings.",
    powerlaw: "Das Power-Law-Modell: Korridor, Zonen, Zeitreise und 10.000 Pfade.",
    indikatoren: "Sieben Marktindikatoren und ein Gesamtsignal auf einen Blick.",
    profis: "Indikatoren im Detail: Rückblick, Heatmap und Rechenweg.",
    vergleich: "Bitcoin gegen ETF, Immobilie, Gold und staatliche Vorsorge.",
    welt: "Welcher Kurs ergäbe sich, wenn Bitcoin Teile des Weltvermögens aufnimmt?",
    kursrechner: "Wert früherer Käufe, Fair Value an einem Datum, Halving-Countdown.",
    breakeven: "Ab welchem Kurs du im Plus bist – inklusive Gebühren.",
    sats: "Zwischen Euro, Sats und Bitcoin umrechnen.",
    notfall: "Was Angehörige im Ernstfall wissen müssen, als PDF zum Ausdrucken.",
    smartdca: "Unter dem Fair Value mehr kaufen, darüber weniger: ein Rückblick.",
    etfsteuer: "Vorabpauschale, Teilfreistellung und Sparerpauschbetrag für deine ETF.",
    vermoegen: "Bitcoin, Konten, Depot, Immobilie und Kredite zusammen.",
    netzwerk: "Gebühren, Mempool und das nächste Halving."
  };
  function alleTools(el) {
    injectCss();
    var P = BN.pages || {}, q = BN.store.get("tools:q", "");
    el.appendChild(head("Stackwise", "Alle Seiten", "Alle Rechner und Seiten von Stackwise auf einen Blick."));
    var inp = h("input", { type: "search", class: "tl-search", placeholder: "Suchen, z. B. Steuer, Halving, Sats …", value: q, "aria-label": "Tools durchsuchen", oninput: function () { BN.store.set("tools:q", inp.value); list(); } });
    el.appendChild(inp);
    var wrap = h("div", { class: "lst-cols" }); el.appendChild(wrap);
    function list() {
      wrap.innerHTML = "";
      var term = inp.value.trim().toLowerCase(), groups = GROUPS.slice(), n = 0;
      Object.keys(P).forEach(function (id) { var g = P[id].group; if (g && groups.indexOf(g) < 0) groups.push(g); });
      groups.forEach(function (g) {
        var ids = Object.keys(P).filter(function (id) { var d = P[id]; return d.group === g && d.nav !== false && id !== "tools"; })
          .sort(function (a, b) { var x = ORDER.indexOf(a), y = ORDER.indexOf(b); return (x < 0 ? 99 : x) - (y < 0 ? 99 : y); })
          .filter(function (id) { var d = P[id], t = (d.title + " " + (DESC[id] || d.lead || "") + " " + g + " " + (OLD[id] || "")).toLowerCase(); return !term || t.indexOf(term) >= 0; });
        if (!ids.length) return;
        n += ids.length;
        wrap.appendChild(h("section", { class: "lst" }, [BN.ui.listHead(g)].concat(ids.map(function (id) {
          var d = P[id], lead = DESC[id] || (typeof d.lead === "string" ? d.lead : "") || "";
          return BN.ui.listRow({ href: "#" + id, title: d.title, sub: lead });
        }))));
      });
      if (!n) wrap.appendChild(h("p", { class: "mut" }, ["Nichts gefunden."]));
    }
    list();
  }

  BN.page("kursrechner", { title: "Kursrechner", group: "Rechner", render: kursrechner });
  BN.page("breakeven", { title: "Break-even", group: "Rechner", render: breakeven });
  BN.page("sats", { title: "Sats-Rechner", group: "Rechner", render: sats });
  BN.page("tools", { title: "Alle Seiten", group: "Rechner", render: alleTools });
})(typeof window !== "undefined" ? window : globalThis);
