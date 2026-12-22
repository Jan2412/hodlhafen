/* Gesamtvermögen: Konten, ETF, Immobilien, Kredite und Bitcoin – Nettovermögen und Bitcoin-Anteil. */
(function (root) {
  var BN = root.BN = root.BN || {};
  if (!BN.page || typeof document === "undefined") return;
  var h = function () { return BN.ui.h.apply(null, arguments); };
  var F = function () { return BN.fmt; };
  var V = function () { return BN.vermoegen; };
  var COL = { btc: "btc", konto: "blue", etf: "teal", immobilie: "violet", sonstiges: "grey" };
  var CSS = [
    ".vm-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px 14px;margin-top:8px}",
    ".vm-grid label{display:block;font-size:13px;color:var(--mut);margin-bottom:3px}",
    ".vm-grid input[type=month],.vm-grid input:not([type]),.vm-grid select{width:100%;box-sizing:border-box;min-width:0}",
    ".vm-grid .fw{display:flex;align-items:center;gap:6px}.vm-grid .fw input{flex:1;min-width:0}",
    ".vm-add{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}"
  ].join("\n");
  function injectCss() { if (document.getElementById("vm-css")) return; var s = document.createElement("style"); s.id = "vm-css"; s.textContent = CSS; document.head.appendChild(s); }
  function uid() { return "v" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function thisMonth() { return new Date().toISOString().slice(0, 7); }
  function mTxt(m) { return m ? m.slice(5, 7) + "/" + m.slice(0, 4) : "–"; }
  // Beträge sind in EUR gespeichert; Anzeige in der gewählten Währung
  function show(eur, dec) { var c = BN.state.cur, M = BN.model; return F().money(eur * M.fx(c) / M.fx("EUR"), c, dec); }
  function toEur(cur) { return V().toEur(cur); }
  function data() { return V().data(); }
  function btcInfo(d) { return V().btcInfo(d); }

  function render(el) {
    injectCss();
    var D = data(), fetched = {}, range = 36;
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
        if (!el.isConnected) return;   // Seite inzwischen verlassen oder neu gezeichnet: dort nichts überschreiben
        if (q.error) throw new Error(q.error);
        it.lastPrice = q.price; it.lastCur = q.cur; it.lastDate = new Date(q.time * 1000).toISOString().slice(0, 10); it.symbol = q.symbol; if (!it.name || it.name === "ETF") it.name = q.name;
        it.quoteError = null; save();
      }).catch(function (e) { if (!el.isConnected) return; it.quoteError = "Kurs nicht abrufbar" + (e && e.message && e.message.indexOf("HTTP") < 0 ? ": " + e.message : ""); save(); if (!silent) BN.ui.toast(it.quoteError); });
    }

    function fields(it, v) {
      var g = [], note = null;
      g.push(h("div", {}, [h("label", { for: "f-" + it.id + "-name" }, ["Bezeichnung"]), BN.ui.input({ id: it.id + "-name", type: "text", label: "Bezeichnung" }, (function () { var o = {}; o[it.id + "-name"] = it.name; return o; })(), function (k, x) { it.name = x; save(); })]));
      if (it.type === "konto" || it.type === "sonstiges") { g.push(fld(it, "value", money("Betrag"))); g.push(monthFld(it, "date", "Stand")); }
      if (it.type === "etf") {
        g.push(fld(it, "isin", { type: "text", label: "ISIN (optional)" }));
        g.push(fld(it, "units", { type: "num", label: "Stück (optional)", dec: 4, min: 0 }));
        g.push(fld(it, "value", money(+it.units > 0 && it.lastPrice ? "Summe (nur ohne Kurs)" : "Summe"))); g.push(monthFld(it, "date", "Summe vom"));
        if (+it.units > 0 && it.lastPrice) note = "Wert aus " + (+it.units).toLocaleString("de-DE", { maximumFractionDigits: 4 }) + " Stück × " + F().num(it.lastPrice, 2) + " " + (it.lastCur || "EUR") + (it.symbol ? " (" + it.symbol + ")" : "") + " vom " + it.lastDate.split("-").reverse().join(".") + "." + (isNaN(toEur(it.lastCur)) ? " Diese Währung kann Hodlhafen nicht umrechnen, trag die Summe von Hand ein." : "");
        else if (it.isin && +it.units > 0) note = it.quoteError || (BN.server && BN.server.on ? "Kurs wird geholt …" : "Den Kurs holt nur das Home-Assistant-Add-on. Hier zählt die Summe.");
        else if (it.isin) note = (it.quoteError ? it.quoteError + ". " : "") + "Trag noch die Stückzahl ein, dann rechnet Hodlhafen mit dem aktuellen Kurs" + (it.lastPrice ? " (zuletzt " + F().num(it.lastPrice, 2) + " " + (it.lastCur || "EUR") + ")" : "") + ". Bis dahin zählt die Summe.";
        else note = "Mit ISIN und Stückzahl holt das Add-on den Kurs selbst. Ohne beides zählt die Summe.";
      }
      if (it.type === "immobilie") {
        g.push(fld(it, "buyPrice", money("Kaufpreis"))); g.push(monthFld(it, "buyDate", "Gekauft"));
        g.push(fld(it, "growth", { type: "pct", label: "Wertänderung pro Jahr", dec: 1, min: -20, max: 20 }));
        g.push(fld(it, "value", money("Marktwert (optional)"))); g.push(monthFld(it, "date", "Marktwert vom"));
        note = +it.value > 0 ? "Gerechnet ab deinem Marktwert" + (it.date ? " vom " + mTxt(it.date) : "") + " mit der Wertänderung pro Jahr. Ohne Marktwert rechnet Hodlhafen ab Kaufpreis und Kaufdatum." :
          "Gerechnet ab Kaufpreis" + (it.buyDate ? " und Kaufdatum" : " (ohne Kaufdatum ohne Wertänderung)") + " mit der Wertänderung pro Jahr. Kennst du einen aktuellen Marktwert, etwa aus einem Gutachten, trag ihn ein, dann rechnet Hodlhafen ab dort.";
      }
      if (it.type === "kredit") {
        g.push(fld(it, "balance", money("Restschuld"))); g.push(monthFld(it, "date", "Restschuld vom"));
        g.push(fld(it, "rate", { type: "pct", label: "Sollzins", dec: 2, min: 0, max: 30 })); g.push(fld(it, "payment", money("Monatsrate")));
        var props = D.items.filter(function (x) { return x.type === "immobilie"; });
        if (props.length) g.push(fld(it, "linkTo", { type: "select", label: "Gehört zu", options: [{ v: "", l: "keiner Immobilie" }].concat(props.map(function (p) { return { v: p.id, l: p.name || "Immobilie" }; })) }));
        var L = V().loan(it, new Date());
        note = L.never ? "Die Rate deckt nicht einmal die Zinsen, die Restschuld sinkt so nicht." : "Hodlhafen rechnet die Restschuld Monat für Monat mit Zins und Rate fort.";
      }
      return { g: g, note: note };
    }
    function subline(it, v) {
      if (it.type === "konto" || it.type === "sonstiges") return it.date ? "Stand " + mTxt(it.date) : "";
      if (it.type === "etf") return +it.units > 0 && it.lastPrice ? (+it.units).toLocaleString("de-DE", { maximumFractionDigits: 4 }) + " Stück × " + F().num(it.lastPrice, 2) + " " + (it.lastCur || "EUR") : it.quoteError ? "⚠ " + it.quoteError : "Summe" + (it.date ? ", Stand " + mTxt(it.date) : "");
      if (it.type === "immobilie") return +it.buyPrice > 0 ? "seit Kauf " + (v >= +it.buyPrice ? "+" : "−") + F().num(Math.abs(v / +it.buyPrice - 1) * 100, 1) + "\u00a0%" + (+it.growth ? " · " + F().num(+it.growth, 1) + " % im Jahr" : "") : "Kaufpreis fehlt";
      if (it.type === "kredit") { var L = V().loan(it, new Date()); return F().num(+it.rate || 0, 2) + " % · " + show(+it.payment || 0) + " im Monat · " + (L.never ? "sinkt nicht" : L.payoff ? "abbezahlt " + mTxt(L.payoff) : "abbezahlt"); }
      return "";
    }
    var confirmDel = null, openNew = null;
    function row(it, sub) {
      var T = V().TYPES[it.type], v = V().value(it, new Date(), toEur), f = fields(it, v);
      var del = confirmDel === it.id;
      var d = h("details", { class: "lst-row" + (sub ? " lst-sub" : ""), "data-k": "vm:" + it.id }, [
        h("summary", {}, [h("span", { class: "lst-dot", style: "background:" + BN.ui.col(COL[it.type] || "debt") }),
          h("span", { class: "lst-nm" }, [h("b", {}, [it.name || T.label]), h("small", {}, [subline(it, v)])]),
          h("span", { class: "lst-v" + (T.debt ? " neg" : "") }, [(T.debt ? "−" : "") + show(v)])]),
        h("div", { class: "lst-body" }, [h("div", { class: "vm-grid" }, f.g), f.note ? h("p", { class: "lst-note" }, [f.note]) : null,
          h("div", { class: "lst-act" }, [
            it.type === "etf" && it.isin && BN.server && BN.server.on ? h("button", { class: "lnk", onclick: function () { fetchQuote(it); } }, ["Kurs jetzt holen"]) : null,
            del ? h("button", { class: "lnk", onclick: function () { confirmDel = null; draw(); } }, ["Abbrechen"]) : null,
            h("button", { class: "lnk del", onclick: function () {
              if (!del) { confirmDel = it.id; draw(); return; }
              confirmDel = null; D.items = D.items.filter(function (x) { return x !== it; });
              D.items.forEach(function (x) { if (x.linkTo === it.id) x.linkTo = ""; }); save();
            } }, [del ? "Wirklich entfernen" : "Entfernen"])])])]);
      if (openNew === it.id) { d.setAttribute("open", ""); setTimeout(function () { var n = document.getElementById("f-" + it.id + "-name"); if (n) { n.focus(); n.select(); } }, 0); }
      return d;
    }
    function postenCard(s, b) {
      var list = h("div", { class: "lst" }), items = D.items;
      var add = function (title, total, neg) { list.appendChild(h("div", { class: "lst-gh" }, [h("span", {}, [title]), h("span", {}, [total == null ? "" : (neg ? "−" : "") + show(total)])])); };
      // Bitcoin
      add("Bitcoin", s.btc);
      var bt = [];
      if (b.src === "manual") bt.push(h("div", {}, [h("label", { for: "f-vm-btc" }, ["Bitcoin-Bestand"]), BN.ui.input({ id: "vm-btc", type: "btc", dec: 8, min: 0, label: "Bitcoin-Bestand" }, { "vm-btc": D.btcManual }, function (k, v) { D.btcManual = v; save(); })]));
      bt.push(h("div", {}, [h("label", { for: "f-vm-target" }, ["Ziel-Anteil am Vermögen (optional)"]), BN.ui.input({ id: "vm-target", type: "pct", dec: 0, min: 0, max: 100, label: "Ziel-Anteil" }, { "vm-target": D.target }, function (k, v) { D.target = v; save(); })]));
      list.appendChild(h("details", { class: "lst-row", "data-k": "vm:btc" }, [
        h("summary", {}, [h("span", { class: "lst-dot", style: "background:" + BN.ui.col("btc") }),
          h("span", { class: "lst-nm" }, [h("b", {}, ["Bitcoin"]), h("small", {}, [F().btc(b.btc, 4) + (b.src === "ledger" ? " aus Meine Käufe" : " von Hand") + (s.target != null ? " · Ziel " + F().num(s.target * 100, 0) + "\u00a0%" : "")])]),
          h("span", { class: "lst-v" }, [show(s.btc)])]),
        h("div", { class: "lst-body" }, [h("div", { class: "vm-grid" }, bt),
          h("p", { class: "lst-note" }, [b.src === "ledger" ? "Bestand aus „Meine Käufe“ zum aktuellen Kurs. " : "Noch keine Buchungen in „Meine Käufe“, trag deinen Bestand hier ein. ", h("a", { href: "#kaeufe" }, ["Meine Käufe →"])]),
          s.target != null ? h("div", { class: "lst-act" }, [h("button", { class: "lnk", onclick: function () { D.target = null; save(); } }, ["Ziel entfernen"])]) : null])]));
      var of = function (t) { return items.filter(function (x) { return x.type === t; }); }, val = function (x) { return V().value(x, new Date(), toEur); };
      var tot = function (arr) { return arr.reduce(function (a, x) { return a + val(x); }, 0); };
      [["konto", "Konten und Bargeld"], ["etf", "Depots"]].forEach(function (g) { var a = of(g[0]); if (a.length) { add(g[1], tot(a)); a.forEach(function (x) { list.appendChild(row(x)); }); } });
      var props = of("immobilie"), linked = {};
      if (props.length) {
        add("Immobilien", tot(props));
        props.forEach(function (p) {
          list.appendChild(row(p));
          var ls = items.filter(function (x) { return x.type === "kredit" && x.linkTo === p.id; });
          ls.forEach(function (l) { linked[l.id] = 1; list.appendChild(row(l, true)); });
          if (ls.length) list.appendChild(h("div", { class: "lst-eq" }, [h("span", {}, ["Eigenkapital in " + (p.name || "der Immobilie")]), h("span", {}, [show(val(p) - tot(ls))])]));
        });
      }
      var so = of("sonstiges"); if (so.length) { add("Sonstiges", tot(so)); so.forEach(function (x) { list.appendChild(row(x)); }); }
      var kr = items.filter(function (x) { return x.type === "kredit" && !linked[x.id]; }); if (kr.length) { add("Kredite", tot(kr), true); kr.forEach(function (x) { list.appendChild(row(x)); }); }
      list.appendChild(h("div", { class: "lst-total" }, [h("span", {}, ["Nettovermögen"]), h("span", {}, [show(s.net)])]));
      openNew = null;
      return h("section", { class: "card" }, [h("h2", {}, ["Deine Posten"]),
        h("p", { class: "mut sm" }, ["Tippe auf einen Posten, um ihn zu bearbeiten. Alle Beträge in Euro."]),
        list,
        h("div", { class: "vm-add" }, Object.keys(V().TYPES).map(function (k) {
          return h("button", { class: "btn", onclick: function () {
            var n = k === "immobilie" ? { id: uid(), type: k, name: "", growth: 0 } : { id: uid(), type: k, name: "", date: thisMonth(), value: 0 };
            if (k === "kredit") { var p = of("immobilie"); if (p.length === 1) n.linkTo = p[0].id; }
            D.items.push(n); openNew = n.id; save();
          } }, ["+ " + V().TYPES[k].label]);
        })),
        h("p", { class: "mut sm" }, ["Kredite rechnet Hodlhafen ab dem eingetragenen Stand mit Zins und Monatsrate fort, das Nettovermögen zeigt also von selbst die sinkende Restschuld. " + (BN.server && BN.server.on ? "Nettovermögen und Bitcoin-Anteil gibt es auch als Sensoren in Home Assistant." : "")])]);
    }

    /* Verlauf: gespeicherte Monate durchgezogen, zurückgerechnete gestrichelt */
    function historyCard(s, b) {
      var cur = BN.state.cur, k = BN.model.fx(cur) / BN.model.fx("EUR"), L = BN.ledger;
      var all = V().series(D, { btcNow: s.btc, txs: b.src === "ledger" ? L.store.txs() : [], btcManual: D.btcManual, price: function (d) { return L.priceAt(d, "EUR"); } }, new Date());
      var card = h("section", { class: "card" }, [h("h2", {}, ["Verlauf"])]);
      if (all.length < 2) {
        card.appendChild(h("p", { class: "mut sm" }, ["Hier entsteht dein Verlauf, Monat für Monat. Rückwirkend rechnet Hodlhafen ihn aus, sobald Buchungen in „Meine Käufe“ stehen oder eine Immobilie ein Kaufdatum hat."]));
        return card;
      }
      var opts = [[12, "1 Jahr"], [36, "3 Jahre"], [60, "5 Jahre"]].filter(function (r) { return all.length > r[0] + 1; });
      if (opts.length) {
        opts.push([0, "Alles"]);
        var on = opts.some(function (r) { return r[0] === range; }) ? range : 0;
        card.appendChild(BN.ui.input({ id: "vm-range", type: "seg", label: "Zeitraum", options: opts.map(function (r) { return { v: r[0], l: r[1] }; }) }, { "vm-range": on }, function (id, v) { range = v; draw(); }));
        if (on) all = all.slice(-on - 1);
      }
      var est = all.some(function (p) { return !p.saved; }), dots = all.map(function (p, i) { return p.saved && !(all[i - 1] && all[i - 1].saved) && !(all[i + 1] && all[i + 1].saved) ? 4 : 0; });   // einzelner Stand ohne Nachbarn wäre sonst unsichtbar
      var line = function (label, key, color, w) {
        return { label: label, data: all.map(function (p) { return p[key] * k; }), borderColor: BN.ui.col(color), backgroundColor: BN.ui.col(color), borderWidth: w, pointRadius: dots, pointHoverRadius: 5,
          segment: { borderDash: function (c) { return all[c.p0DataIndex].saved && all[c.p1DataIndex].saved ? undefined : [5, 4]; } } };
      };
      card.appendChild(BN.ui.chart({ type: "line", data: { labels: all.map(function (p) { return mTxt(p.month); }), datasets: [line("Nettovermögen", "net", "blue", 2.5), line("davon Bitcoin", "btc", "btc", 2)] },
        options: { scales: { y: { ticks: { callback: function (v) { return F().short(v, cur); } } } }, plugins: { tooltip: { callbacks: {
          title: function (t) { return t[0].label + (all[t[0].dataIndex].saved ? "" : " (zurückgerechnet)"); },
          label: function (c) { return c.dataset.label + ": " + F().money(c.parsed.y, cur); } } } } } }, 300));
      if (est) {
        var has = function (f) { return D.items.some(f); }, fix = [];
        if (has(function (x) { return x.type === "konto"; })) fix.push("Konten");
        if (has(function (x) { return x.type === "etf"; })) fix.push("Depots");
        if (has(function (x) { return x.type === "sonstiges"; })) fix.push("Sonstiges");
        if (has(function (x) { return x.type === "kredit" && !has(function (p) { return p.type === "immobilie" && p.id === x.linkTo; }); })) fix.push("Kredite ohne Immobilie");
        if (b.src === "manual" && b.btc > 0) fix.push("dein Bitcoin-Bestand");
        var calc = [b.src === "ledger" ? "Bitcoin aus deinen Käufen und dem damaligen Kurs" : null, has(function (x) { return x.type === "immobilie"; }) ? "Immobilien aus Kaufdatum, Wertänderung und Tilgung" : null].filter(Boolean);
        card.appendChild(h("p", { class: "mut sm" }, ["Gestrichelt ist zurückgerechnet" + (calc.length ? ": " + calc.join(", ") : "") + "." +
          (fix.length ? " Für " + fix.join(", ").replace(/, ([^,]*)$/, " und $1") + " gibt es keine früheren Werte, sie zählen dort mit dem ältesten bekannten Stand." : "") +
          " Ab jetzt merkt sich Hodlhafen jeden Monat, in dem du diese Seite öffnest."]));
      }
      return card;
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
          { label: "Bitcoin-Anteil", value: F().num(s.share * 100, 1) + "\u00a0%", sub: tgt != null ? "Ziel " + F().num(tgt * 100, 0) + "\u00a0%" : "kein Ziel gesetzt" }
        ])]));

      el.appendChild(postenCard(s, b));

      el.appendChild(historyCard(s, b));

      // Aufteilung
      var parts = [{ k: "btc", l: "Bitcoin", v: s.btc }].concat(["konto", "etf", "immobilie", "sonstiges"].map(function (k) { return { k: k, l: V().TYPES[k].plural, v: s.by[k] || 0 }; })).filter(function (p) { return p.v > 0; });
      if (parts.length) el.appendChild(h("section", { class: "card" }, [h("div", { class: "two" }, [h("div", {}, [h("h3", {}, ["Aufteilung"]), BN.ui.chart({ type: "doughnut", data: { labels: parts.map(function (p) { return p.l; }), datasets: [{ data: parts.map(function (p) { return p.v * BN.model.fx(cur) / BN.model.fx("EUR"); }), backgroundColor: parts.map(function (p) { return BN.ui.col(COL[p.k]); }), borderWidth: 0 }] },
        options: { scales: { x: { display: false }, y: { display: false } }, plugins: { tooltip: { callbacks: { label: function (c) { return c.label + ": " + F().money(c.parsed, cur) + " (" + F().num(c.parsed / (s.gross * BN.model.fx(cur) / BN.model.fx("EUR")) * 100, 1) + " %)"; } } } } } }, 260)])])]));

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
