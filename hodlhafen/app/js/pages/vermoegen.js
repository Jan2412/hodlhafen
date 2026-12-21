/* Gesamtvermögen: Konten, ETF, Immobilien, Kredite und Bitcoin – Nettovermögen und Bitcoin-Anteil. */
(function (root) {
  var BN = root.BN = root.BN || {};
  if (!BN.page || typeof document === "undefined") return;
  var h = function () { return BN.ui.h.apply(null, arguments); };
  var F = function () { return BN.fmt; };
  var V = function () { return BN.vermoegen; };
  var COL = { btc: "btc", konto: "blue", etf: "teal", immobilie: "violet", sonstiges: "grey" };
  var CSS = [
    ".vm-items{display:grid;gap:12px}",
    ".vm-item{border:1px solid var(--line);border-radius:var(--r);padding:12px 14px}",
    ".vm-item .vm-top{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}",
    ".vm-item .vm-top b{font-size:18px}",
    ".vm-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px 14px;margin-top:10px}",
    ".vm-grid label{display:block;font-size:13px;color:var(--mut);margin-bottom:3px}",
    ".vm-grid input[type=month]{width:100%}",
    ".vm-add{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}",
    ".vm-note{font-size:13px;color:var(--mut);margin-top:8px}"
  ].join("\n");
  function injectCss() { if (document.getElementById("vm-css")) return; var s = document.createElement("style"); s.id = "vm-css"; s.textContent = CSS; document.head.appendChild(s); }
  function uid() { return "v" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function thisMonth() { return new Date().toISOString().slice(0, 7); }
  function mTxt(m) { return m ? m.slice(5, 7) + "/" + m.slice(0, 4) : "–"; }
  // Beträge sind in EUR gespeichert; Anzeige in der gewählten Währung
  function show(eur, dec) { var c = BN.state.cur, M = BN.model; return F().money(eur * M.fx(c) / M.fx("EUR"), c, dec); }
  function toEur(cur) { var M = BN.model; return ({ EUR: 1, USD: 1, CHF: 1 })[cur] ? M.fx("EUR") / M.fx(cur) : NaN; }

  function data() { var d = BN.store.get("vermoegen", null); return d && d.items ? d : { items: [], target: null, btcManual: 0, history: {} }; }
  function btcInfo(d) {
    var L = BN.ledger, txs = L ? L.store.txs() : [];
    if (txs.length) { var r = L.compute(txs); return { btc: r.total, src: "ledger" }; }
    return { btc: +d.btcManual || 0, src: "manual" };
  }

  function render(el) {
    injectCss();
    var D = data(), fetched = {};
    function save(redraw) {
      BN.store.set("vermoegen", D);
      if (BN.server && BN.server.on) {
        var s = sum();
        BN.store.set("ha:vermoegen", { assets: Math.round(s.assets * 100) / 100, debt: Math.round(s.debt * 100) / 100, btcManual: btcInfo(D).src === "manual" ? +D.btcManual || 0 : null, target: D.target, updated: new Date().toISOString().slice(0, 10) });
      }
      if (redraw !== false) draw();
    }
    function sum() { var b = btcInfo(D); return V().summary(D, b.btc * BN.model.spot("EUR"), new Date(), toEur); }

    function fld(it, key, def) {
      var id = it.id + "-" + key, o = {}; o[id] = it[key];
      return h("div", {}, [h("label", { for: "f-" + id }, [def.label]), BN.ui.input(Object.assign({}, def, { id: id }), o, function (k, v) {
        it[key] = v;
        if (key === "isin") { it.isin = String(v || "").replace(/\s+/g, "").toUpperCase(); it.lastPrice = null; it.lastDate = null; it.quoteError = null; fetched[it.id] = false; }
        save();
      })]);
    }
    function monthFld(it, key, label) {
      var inp = h("input", { type: "month", id: "f-" + it.id + "-" + key, value: (it[key] || "").slice(0, 7), onchange: function () { it[key] = inp.value || null; save(); } });
      return h("div", {}, [h("label", { for: inp.id }, [label]), inp]);
    }
    var money = function (label) { return { type: "money", label: label, suffix: "€", min: 0 }; };

    function fetchQuote(it, silent) {
      if (!it.isin || !BN.server || !BN.server.on) return;
      fetched[it.id] = true;
      BN.server.req("GET", "api/quote?q=" + encodeURIComponent(it.isin)).then(function (q) {
        if (q.error) throw new Error(q.error);
        it.lastPrice = q.price; it.lastCur = q.cur; it.lastDate = new Date(q.time * 1000).toISOString().slice(0, 10); it.symbol = q.symbol; if (!it.name || it.name === "ETF") it.name = q.name;
        it.quoteError = null; save();
      }).catch(function (e) { it.quoteError = "Kurs nicht abrufbar" + (e && e.message && e.message.indexOf("HTTP") < 0 ? ": " + e.message : ""); save(); if (!silent) BN.ui.toast(it.quoteError); });
    }

    function itemCard(it) {
      var T = V().TYPES[it.type], v = V().value(it, new Date(), toEur), g = [], note = null;
      g.push(h("div", {}, [h("label", { for: "f-" + it.id + "-name" }, ["Bezeichnung"]), BN.ui.input({ id: it.id + "-name", type: "text", label: "Bezeichnung" }, (function () { var o = {}; o[it.id + "-name"] = it.name; return o; })(), function (k, x) { it.name = x; save(); })]));
      if (it.type === "konto" || it.type === "sonstiges") { g.push(fld(it, "value", money("Betrag"))); g.push(monthFld(it, "date", "Stand")); }
      if (it.type === "etf") {
        g.push(fld(it, "value", money("Summe (ohne Kursabruf)"))); g.push(monthFld(it, "date", "Stand"));
        g.push(fld(it, "isin", { type: "text", label: "ISIN (optional)" }));
        if (it.isin && it.isin !== it.isin.replace(/\s+/g, "").toUpperCase()) it.isin = it.isin.replace(/\s+/g, "").toUpperCase(); g.push(fld(it, "units", { type: "num", label: "Stück (optional)", dec: 4, min: 0 }));
        if (+it.units > 0 && it.lastPrice) note = "Wert aus " + (+it.units).toLocaleString("de-DE", { maximumFractionDigits: 4 }) + " Stück × " + F().num(it.lastPrice, 2) + " " + (it.lastCur || "EUR") + (it.symbol ? " (" + it.symbol + ")" : "") + " vom " + it.lastDate.split("-").reverse().join(".") + "." + (isNaN(toEur(it.lastCur)) ? " Diese Währung kann Hodlhafen nicht umrechnen, trag die Summe von Hand ein." : "");
        else if (it.isin && +it.units > 0) note = it.quoteError || (BN.server && BN.server.on ? "Kurs wird geholt …" : "Den Kurs holt nur das Home-Assistant-Add-on. Hier zählt die Summe.");
        else if (it.isin && !(+it.units > 0)) note = "Trag noch die Stückzahl ein, dann rechnet Hodlhafen mit dem aktuellen Kurs" + (it.lastPrice ? " (zuletzt " + F().num(it.lastPrice, 2) + " " + (it.lastCur || "EUR") + ")" : "") + ". Bis dahin zählt die Summe.";
        else note = "Mit ISIN und Stückzahl holt das Add-on den Kurs selbst. Ohne beides zählt die Summe.";
      }
      if (it.type === "immobilie") {
        g.push(fld(it, "buyPrice", money("Kaufpreis"))); g.push(monthFld(it, "buyDate", "Gekauft"));
        g.push(fld(it, "value", money("Marktwert (optional)"))); g.push(monthFld(it, "date", "Marktwert vom"));
        g.push(fld(it, "growth", { type: "pct", label: "Wertänderung pro Jahr", dec: 1, min: -20, max: 20 }));
        note = (+it.value > 0 ? "Gerechnet ab deinem Marktwert" + (it.date ? " vom " + mTxt(it.date) : "") + ", fortgeschrieben mit der Wertänderung pro Jahr. Ohne Marktwert rechnet Hodlhafen ab Kaufpreis und Kaufdatum." :
          "Gerechnet ab Kaufpreis" + (it.buyDate ? " und Kaufdatum " + mTxt(it.buyDate) : " (ohne Kaufdatum ohne Wertänderung)") + ", fortgeschrieben mit der Wertänderung pro Jahr. Kennst du einen aktuellen Marktwert, etwa aus Vergleichsangeboten oder einem Gutachten, trag ihn ein, dann rechnet Hodlhafen ab dort.") + (+it.buyPrice > 0 ? " Seit dem Kauf: " + (v >= +it.buyPrice ? "+" : "−") + F().num(Math.abs(v / +it.buyPrice - 1) * 100, 1) + " %." : "");
      }
      if (it.type === "kredit") {
        g.push(fld(it, "balance", money("Restschuld"))); g.push(monthFld(it, "date", "Restschuld vom"));
        g.push(fld(it, "rate", { type: "pct", label: "Sollzins", dec: 2, min: 0, max: 30 })); g.push(fld(it, "payment", money("Monatsrate")));
        var props = D.items.filter(function (x) { return x.type === "immobilie"; });
        if (props.length) g.push(fld(it, "linkTo", { type: "select", label: "Gehört zu", options: [{ v: "", l: "–" }].concat(props.map(function (p) { return { v: p.id, l: p.name || "Immobilie" }; })) }));
        var L = V().loan(it, new Date());
        note = L.never ? "Die Rate deckt nicht einmal die Zinsen, die Restschuld sinkt so nicht." : L.payoff ? "Hodlhafen rechnet die Restschuld Monat für Monat mit Zins und Rate fort. Abbezahlt voraussichtlich " + mTxt(L.payoff) + "." : "Abbezahlt.";
      }
      return h("div", { class: "vm-item" }, [
        h("div", { class: "vm-top" }, [h("span", {}, [h("span", { class: "mut sm" }, [T.label + " · "]), h("b", {}, [(T.debt ? "−" : "") + show(v)])]),
          h("span", {}, [it.type === "etf" && it.isin && BN.server && BN.server.on ? h("button", { class: "lnk", onclick: function () { fetchQuote(it); } }, ["Kurs holen"]) : null, " ",
            h("button", { class: "lnk", onclick: function () { D.items = D.items.filter(function (x) { return x !== it; }); save(); } }, ["Entfernen"])])]),
        h("div", { class: "vm-grid" }, g), note ? h("p", { class: "vm-note" }, [note]) : null]);
    }

    function draw() {
      BN.ui.clearCharts();
      var s = sum(), b = btcInfo(D), cur = BN.state.cur;
      if (V().remember(D, s, new Date())) BN.store.set("vermoegen", D);
      el.innerHTML = "";
      el.appendChild(h("header", { class: "phead" }, [h("div", { class: "crumb" }, ["Mein Bitcoin / Gesamtvermögen"]), h("h1", {}, ["Gesamtvermögen"]),
        h("p", { class: "lead" }, ["Bitcoin, Konten, Depot, Immobilie und Kredite zusammen: Was gehört dir unterm Strich, und wie groß ist der Bitcoin-Anteil?"])]));
      var tgt = s.target, off = s.offTarget, dev = tgt != null ? s.share - tgt : null;
      el.appendChild(h("section", { class: "result" }, [
        h("div", { class: "hero t-" + (s.net >= 0 ? "neutral" : "bad") }, [h("div", { class: "hv" }, [show(s.net)]), h("div", { class: "hl" }, ["Nettovermögen"]),
          h("p", {}, ["Bitcoin macht " + F().num(s.share * 100, 1) + " % deines Vermögens aus" + (tgt != null ? " (Ziel " + F().num(tgt * 100, 0) + " %)." : ".") +
            (dev != null && Math.abs(dev) >= 0.05 ? " Das sind " + F().num(Math.abs(dev) * 100, 1) + " Prozentpunkte " + (dev > 0 ? "über" : "unter") + " deinem Ziel, gleich " + show(Math.abs(off)) + " in Bitcoin." : dev != null ? " Das liegt nah an deinem Ziel." : "")])]),
        BN.ui.kpis([
          { label: "Bitcoin", value: show(s.btc), sub: F().btc(b.btc, 4) + (b.src === "ledger" ? " aus Meine Käufe" : " (von Hand)") },
          { label: "Übriges Vermögen", value: show(s.assets) },
          { label: "Schulden", value: s.debt ? "−" + show(s.debt) : show(0), tone: s.debt ? "warn" : null },
          { label: "Bitcoin-Anteil", value: F().num(s.share * 100, 1) + " %", sub: tgt != null ? "Ziel " + F().num(tgt * 100, 0) + " %" : "kein Ziel gesetzt" }
        ])]));

      // Aufteilung und Verlauf
      var parts = [{ k: "btc", l: "Bitcoin", v: s.btc }].concat(["konto", "etf", "immobilie", "sonstiges"].map(function (k) { return { k: k, l: V().TYPES[k].plural, v: s.by[k] || 0 }; })).filter(function (p) { return p.v > 0; });
      var hist = Object.keys(D.history || {}).sort(), charts = [];
      if (parts.length) charts.push(h("div", {}, [h("h3", {}, ["Aufteilung"]), BN.ui.chart({ type: "doughnut", data: { labels: parts.map(function (p) { return p.l; }), datasets: [{ data: parts.map(function (p) { return p.v * BN.model.fx(cur) / BN.model.fx("EUR"); }), backgroundColor: parts.map(function (p) { return BN.ui.col(COL[p.k]); }), borderWidth: 0 }] },
        options: { scales: { x: { display: false }, y: { display: false } }, plugins: { tooltip: { callbacks: { label: function (c) { return c.label + ": " + F().money(c.parsed, cur) + " (" + F().num(c.parsed / (s.gross * BN.model.fx(cur) / BN.model.fx("EUR")) * 100, 1) + " %)"; } } } } } }, 260)]));
      if (hist.length >= 2) charts.push(h("div", {}, [h("h3", {}, ["Verlauf"]), BN.ui.chart({ type: "line", data: { labels: hist.map(mTxt), datasets: [
        { label: "Nettovermögen", data: hist.map(function (k) { return D.history[k].net * BN.model.fx(cur) / BN.model.fx("EUR"); }), borderColor: BN.ui.col("blue"), pointRadius: 2, borderWidth: 2.5 },
        { label: "davon Bitcoin", data: hist.map(function (k) { return D.history[k].btc * BN.model.fx(cur) / BN.model.fx("EUR"); }), borderColor: BN.ui.col("btc"), pointRadius: 2, borderWidth: 2 }] },
        options: { interaction: { mode: "index", intersect: false }, scales: { y: { ticks: { callback: function (v) { return F().money(v, cur, "short"); } } } }, plugins: { tooltip: { callbacks: { label: function (c) { return c.dataset.label + ": " + F().money(c.parsed.y, cur); } } } } } }, 260)]));
      if (charts.length) el.appendChild(h("section", { class: "card" }, [h("div", { class: "two" }, charts),
        hist.length < 2 ? h("p", { class: "mut sm" }, ["Den Verlauf merkt sich Hodlhafen ab jetzt jeden Monat, sobald du diese Seite öffnest."]) : null]));

      // Bitcoin und Ziel
      var bt = [];
      if (b.src === "manual") bt.push(h("div", {}, [h("label", { for: "f-vm-btc" }, ["Bitcoin-Bestand"]), BN.ui.input({ id: "vm-btc", type: "btc", dec: 8, min: 0, label: "Bitcoin-Bestand" }, { "vm-btc": D.btcManual }, function (k, v) { D.btcManual = v; save(); })]));
      bt.push(h("div", {}, [h("label", { for: "f-vm-target" }, ["Ziel-Anteil Bitcoin (optional)"]), BN.ui.input({ id: "vm-target", type: "pct", dec: 0, min: 0, max: 100, label: "Ziel-Anteil" }, { "vm-target": D.target }, function (k, v) { D.target = v; save(); })]));
      el.appendChild(h("section", { class: "card" }, [h("h2", {}, ["Bitcoin"]),
        h("p", { class: "mut sm" }, [b.src === "ledger" ? "Bestand und Wert kommen aus „Meine Käufe“ zum aktuellen Kurs. " : "Noch keine Buchungen in „Meine Käufe“, trag deinen Bestand hier ein. ", h("a", { href: "#kaeufe" }, ["Meine Käufe →"])]),
        h("div", { class: "vm-grid" }, bt),
        tgt != null ? h("button", { class: "lnk", onclick: function () { D.target = null; save(); } }, ["Ziel entfernen"]) : null]));

      // Posten
      var box = h("div", { class: "vm-items" }, D.items.map(itemCard));
      el.appendChild(h("section", { class: "card" }, [h("h2", {}, ["Deine Posten"]),
        D.items.length ? box : h("p", { class: "mut" }, ["Noch nichts eingetragen. Leg los mit einem Konto, deinem Depot, einer Immobilie oder einem Kredit."]),
        h("div", { class: "vm-add" }, Object.keys(V().TYPES).map(function (k) {
          return h("button", { class: "btn", onclick: function () { D.items.push(k === "immobilie" ? { id: uid(), type: k, name: V().TYPES[k].label, growth: 0 } : { id: uid(), type: k, name: V().TYPES[k].label, date: thisMonth(), value: 0 }); save(); } }, ["+ " + V().TYPES[k].label]);
        })),
        h("p", { class: "mut sm" }, ["Alle Beträge in Euro. Kredite werden ab dem eingetragenen Stand mit Zins und Monatsrate fortgerechnet, das Nettovermögen zeigt also von selbst die sinkende Restschuld. " + (BN.server && BN.server.on ? "Nettovermögen und Bitcoin-Anteil gibt es auch als Sensoren in Home Assistant." : "")])]));
      el.appendChild(h("p", { class: "disc" }, ["Deine eigene Aufstellung, keine Bewertung durch Dritte. Keine Anlageberatung."]));

      // ETF-Kurse einmal am Tag automatisch holen
      var today = new Date().toISOString().slice(0, 10);
      D.items.forEach(function (it) { if (it.type === "etf" && it.isin && it.lastDate !== today && !fetched[it.id]) fetchQuote(it, true); });
    }
    BN.onChange(function () { if (el.isConnected) draw(); });
    draw();
  }

  BN.page("vermoegen", { title: "Gesamtvermögen", group: "Mein Bitcoin", render: render });
})(typeof window !== "undefined" ? window : globalThis);
