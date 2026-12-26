/* Bitcoin vs. Welt (#welt): Wenn Geld aus anderen Anlageklassen in Bitcoin fließt – welcher Kurs ergäbe sich rechnerisch?
   Rechenlogik in BN.analysis.world (js/core/analysis.js). Größen der Anlageklassen sind gerundete Annahmen. */
(function (root) {
  var BN = root.BN = root.BN || {};
  if (!BN.page || typeof document === "undefined") return;

  var CSS = [
    ".wl-sl{display:grid;gap:4px}",
    ".wl-row{display:grid;grid-template-columns:minmax(120px,170px) minmax(0,1fr) 4.5em minmax(90px,9em);gap:10px;align-items:center;padding:6px 0;border-bottom:1px solid var(--line)}",
    ".wl-row input[type=range]{width:100%;accent-color:var(--btc);min-height:30px}",
    ".wl-row b{font-variant-numeric:tabular-nums;text-align:right}.wl-row small{color:var(--mut);text-align:right;font-variant-numeric:tabular-nums}",
    ".wl-row .nm{display:flex;flex-direction:column}.wl-row .nm small{text-align:left}",
    "@media(max-width:600px){.wl-row{grid-template-columns:minmax(0,1fr) auto auto}.wl-row input[type=range]{grid-column:1/-1;grid-row:2}}",
    ".wl-formula{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:14px;background:var(--bg2);padding:10px 14px;border-radius:8px;overflow-wrap:anywhere;line-height:1.6}",
    ".wl-h2{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px}.wl-h2 h2{margin:0}",
    ".wl-bub{width:100%;height:auto;display:block}.wl-bub text{font:13px Inter,sans-serif;fill:var(--ink)}.wl-bub text.s{fill:var(--mut);font-size:12px}",
    ".wl-tag{display:inline-block;font-size:12px;font-weight:600;border-radius:5px;padding:1px 7px;background:light-dark(#fff5d6,#2c2508);color:var(--warn)}"
  ].join("\n");
  function injectCss() { if (document.getElementById("wl-css")) return; var s = document.createElement("style"); s.id = "wl-css"; s.textContent = CSS; document.head.appendChild(s); }

  var h = function () { return BN.ui.h.apply(null, arguments); };
  var F = function () { return BN.fmt; };
  var A = function () { return BN.analysis; };
  var COLORS = { immo: "#0c8599", bonds: "#3b5bdb", stocks: "#7048e8", m2: "#2f9e44", gold: "#c9a227", art: "#d6336c", collect: "#e8590c", other: "#adb5bd", btc: "#f2a900", btcNew: "#f2a900" };
  var SVGNS = "http://www.w3.org/2000/svg";
  function svg(tag, attrs, kids) { var e = document.createElementNS(SVGNS, tag); Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); }); (kids || []).forEach(function (c) { e.appendChild(typeof c === "string" ? document.createTextNode(c) : c); }); return e; }

  function ledgerBtc() {
    try { var t = BN.ledger.store.ownTxs(); return t.length ? BN.ledger.compute(t).total : null; } catch (e) { return null; }
  }

  function render(el) {
    injectCss();
    var S = Object.assign({ shares: {}, effect: 1, myBtc: null, view: "bars" }, BN.store.get("welt:in", {}));
    function save() { BN.store.set("welt:in", S); }
    BN.onChange(function () { if (el.isConnected) draw(); });

    function bio(usd, d) { if (!usd) return F().sym() + " 0"; var v = usd * BN.model.fx(BN.state.cur) / 1e12; return F().sym() + " " + F().num(v, d != null ? d : v < 10 ? 2 : v < 100 ? 1 : 0) + " Bio."; }

    function draw() {
      BN.ui.clearCharts();
      el.innerHTML = "";
      var m = BN.model, cur = BN.state.cur, fx = m.fx(cur), W = A().world(S.shares, S.effect);
      var fromLedger = ledgerBtc(), my = S.myBtc != null ? S.myBtc : (fromLedger != null ? fromLedger : 0.1);
      el.appendChild(h("header", { class: "phead" }, [
        h("div", { class: "crumb" }, ["Analyse / Bitcoin vs. Welt"]),
        h("h1", {}, ["Bitcoin vs. Welt"]),
        h("p", { class: "lead" }, ["Gedankenspiel: Fließt ein Teil des Weltvermögens in Bitcoin – welcher Kurs ergäbe sich daraus rechnerisch?"]),
        h("details", { class: "help" }, [h("summary", {}, ["So wird gerechnet"]), h("div", { html:
          "<p>Für jede Anlageklasse stellst du ein, welcher Anteil in Bitcoin umgeschichtet wird. Die Summe dieser Beträge ist der Zufluss. Der <b>Marktwert-Effekt</b> berücksichtigt, dass ein Euro Zufluss den Marktwert meist um mehr als einen Euro hebt, weil nur ein kleiner Teil der Bitcoin tatsächlich gehandelt wird (1× = kein Hebel).</p>" +
          "<p>Der implizite Kurs teilt den neuen Marktwert durch die Zahl der Bitcoin im Umlauf (aus dem Ausgabeplan, heute ≈ " + F().num(W.supply / 1e6, 2) + " Mio. BTC). Es ist ein Rechenbeispiel ohne Zeitangabe, keine Prognose.</p>" +
          "<p>Die Größen der Anlageklassen sind gerundete Schätzungen aus öffentlich zugänglichen Studien, Stand 2025/26 – siehe Tabelle unten. In der Anzeige werden sie mit dem heutigen Wechselkurs umgerechnet.</p>" })])
      ]));
      el.appendChild(BN.ui.kpis([
        { label: "Impliziter Kurs", value: F().money(W.implied * fx), sub: F().num(W.multiple, W.multiple < 10 ? 1 : 0) + "-fach gegenüber heute (" + F().money(W.spotUSD * fx) + ")", tone: W.multiple > 1.0001 ? "good" : null },
        { label: "Anteil am Weltvermögen", value: F().pct(W.shareWorld, W.shareWorld < 0.01 ? 2 : 1), sub: "heute " + F().pct(W.shareWorldToday, 2) },
        { label: "Marktkapitalisierung", value: bio(W.capNew), sub: "heute " + bio(W.capToday) + " · Zufluss " + bio(W.inflow) + (W.effect > 1 ? " × " + W.effect : "") },
        { label: "Wert meines Bestands", value: F().money(my * W.implied * fx), sub: F().btc(my, my < 1 ? 4 : 2) + " · heute " + F().money(my * W.spotUSD * fx) }
      ]));
      el.appendChild(controls(my, fromLedger));
      el.appendChild(sliders(W));
      el.appendChild(chartCard(W));
      el.appendChild(sources(W));
      el.appendChild(h("p", { class: "disc" }, ["Gedankenspiel mit Annahmen, keine Prognose. Keine Anlage-, Steuer- oder Rechtsberatung."]));
    }

    function controls(my, fromLedger) {
      var myIn = BN.ui.input({ id: "wl-my", type: "btc", label: "Ich habe", dec: 4, min: 0 }, { "wl-my": my }, function (id, v) { S.myBtc = v; save(); draw(); });
      return h("section", { class: "card" }, [
        h("h2", {}, ["Szenario"]),
        h("div", { class: "chips", role: "group", "aria-label": "Vorlagen" }, A().PRESETS.map(function (p) {
          return h("button", { type: "button", class: "chip", onclick: function () { S.shares = Object.assign({}, p.shares); save(); draw(); } }, [p.label]);
        })),
        h("div", { class: "row" }, [h("span", { class: "mut sm" }, ["Marktwert-Effekt"]),
          h("div", { class: "seg small", role: "group", "aria-label": "Marktwert-Effekt" }, [1, 3, 5, 10].map(function (e) {
            return h("button", { type: "button", class: +S.effect === e ? "on" : "", onclick: function () { S.effect = e; save(); draw(); } }, [e + "×"]);
          }))]),
        h("div", { class: "row" }, [h("label", { for: "f-wl-my", class: "mut sm" }, ["Ich habe"]), myIn,
          fromLedger != null && S.myBtc != null && Math.abs(S.myBtc - fromLedger) > 1e-9 ? h("button", { class: "lnk", onclick: function () { S.myBtc = null; save(); draw(); } }, ["Bestand aus deinen Bitcoin-Käufen (" + F().btc(fromLedger, 4) + ")"]) :
            h("small", { class: "mut" }, [fromLedger != null && S.myBtc == null ? "aus deinen Bitcoin-Käufen" : fromLedger == null ? "Beispielwert – trag Käufe unter „Bitcoin-Käufe“ ein" : ""])])
      ]);
    }

    function sliders(W) {
      var box = h("div", { class: "wl-sl" });
      A().CLASSES.forEach(function (c, i) {
        var part = W.parts[i], val = h("b", {}, [F().num(part.share * 100, 0) + "\u00a0%"]), amt = h("small", {}, [bio(part.inflow)]);
        var r = h("input", { type: "range", min: 0, max: c.max, step: 1, value: Math.round(part.share * 100), "aria-label": "Anteil " + c.label + " in Prozent",
          oninput: function () { val.textContent = r.value + "\u00a0%"; amt.textContent = bio(+r.value / 100 * c.size * 1e12); },
          onchange: function () { S.shares = Object.assign({}, S.shares); S.shares[c.id] = +r.value; save(); draw(); } });
        box.appendChild(h("div", { class: "wl-row" }, [h("span", { class: "nm" }, [c.label, h("small", {}, [bio(c.size * 1e12) + " · max. " + c.max + "\u00a0%"])]), r, val, amt]));
      });
      return h("section", { class: "card" }, [h("h2", {}, ["Wie viel fließt in Bitcoin?"]), h("p", { class: "mut sm" }, ["Anteil der jeweiligen Anlageklasse, der in Bitcoin umgeschichtet wird. Rechts der Betrag."]), box]);
    }

    function chartCard(W) {
      var items = A().CLASSES.map(function (c) { return { id: c.id, label: c.label, v: c.size * 1e12 }; })
        .concat([{ id: "other", label: "Sonstiges", v: A().otherSize() * 1e12 }, { id: "btc", label: "Bitcoin heute", v: W.capToday }, { id: "btcNew", label: "Bitcoin im Szenario", v: W.capNew }]);
      var card = h("section", { class: "card" }, [h("div", { class: "wl-h2" }, [h("h2", {}, ["Größenvergleich"]),
        h("div", { class: "seg small", role: "group", "aria-label": "Darstellung" }, [["bars", "Säulen"], ["bubbles", "Blasen"]].map(function (o) {
          return h("button", { type: "button", class: S.view === o[0] ? "on" : "", onclick: function () { S.view = o[0]; save(); draw(); } }, [o[1]]);
        }))])]);
      if (S.view === "bubbles") { card.appendChild(bubbles(items)); card.appendChild(h("p", { class: "mut sm" }, ["Die Fläche jedes Kreises entspricht der Größe der Anlageklasse."])); }
      else {
        var fx = BN.model.fx(BN.state.cur);
        card.appendChild(BN.ui.chart({ type: "bar", data: { labels: items.map(function (x) { return x.label; }), datasets: [{ label: "Marktwert", data: items.map(function (x) { return x.v * fx / 1e12; }),
          backgroundColor: items.map(function (x) { return COLORS[x.id] + (x.id === "btc" ? "88" : ""); }), borderRadius: 4 }] }, options: {
          plugins: { legend: { display: false }, tooltip: { callbacks: { label: function (it) { return bio(items[it.dataIndex].v); } } } },
          scales: { y: { type: "logarithmic", title: { display: true, text: "Bio. " + F().sym() + " (logarithmisch)" }, ticks: { callback: function (v) { return /^[15]/.test(String(v)) ? F().num(v, v < 1 ? 1 : 0) : ""; } } },
            x: { ticks: { autoSkip: false, maxRotation: 50 } } }
        } }, window.innerWidth < 600 ? 320 : 360));
        card.appendChild(h("p", { class: "mut sm" }, ["Logarithmische Achse, damit auch kleine Klassen sichtbar bleiben."]));
      }
      return card;
    }

    // Blasen: Fläche ∝ Größe, einfache Reihen-Anordnung (größte zuerst)
    function bubbles(items) {
      var Wd = 720, maxV = Math.max.apply(null, items.map(function (x) { return x.v; })), Rmax = 95, gap = 14;
      var list = items.map(function (x) { return Object.assign({ r: Math.max(2, Rmax * Math.sqrt(x.v / maxV)) }, x); }).sort(function (a, b) { return b.v - a.v; });
      var rows = [], row = [], wUsed = 0;
      list.forEach(function (b) { var need = Math.max(2 * b.r, 92) + gap; if (row.length && wUsed + need > Wd) { rows.push(row); row = []; wUsed = 0; } row.push(b); wUsed += need; });
      if (row.length) rows.push(row);
      var y = 0, kids = [];
      rows.forEach(function (rw) {
        var hgt = Math.max.apply(null, rw.map(function (b) { return 2 * b.r; })), tot = rw.reduce(function (a, b) { return a + Math.max(2 * b.r, 92) + gap; }, 0) - gap, x = (Wd - tot) / 2;
        rw.forEach(function (b) {
          var cw = Math.max(2 * b.r, 92), cx = x + cw / 2, cy = y + hgt - b.r;
          kids.push(svg("circle", { cx: cx, cy: cy, r: b.r, fill: COLORS[b.id], "fill-opacity": b.id === "btc" ? 0.5 : 0.85, stroke: b.id === "btcNew" ? "#7a5600" : "none", "stroke-dasharray": b.id === "btcNew" ? "4 3" : "" }, [svg("title", {}, [b.label + ": " + bio(b.v)])]));
          kids.push(svg("text", { x: cx, y: y + hgt + 16, "text-anchor": "middle" }, [b.label]));
          kids.push(svg("text", { x: cx, y: y + hgt + 32, "text-anchor": "middle", class: "s" }, [bio(b.v)]));
          x += cw + gap;
        });
        y += hgt + 50;
      });
      var s = svg("svg", { viewBox: "0 0 " + Wd + " " + y, class: "wl-bub", role: "img", "aria-label": "Größenvergleich der Anlageklassen als Kreise" }, kids);
      return s;
    }

    function sources(W) {
      var rows = A().CLASSES.map(function (c) { return [c.label, bio(c.size * 1e12), c.src]; })
        .concat([["Sonstiges (Rest)", bio(A().otherSize() * 1e12), "Differenz zur Summe " + F().num(A().WORLD_TOTAL, 0) + " Bio. USD"], ["Bitcoin heute", bio(W.capToday), "Kurs × Umlauf (" + F().num(W.supply, 0) + " BTC)"]]);
      return h("section", { class: "card" }, [h("h2", {}, ["Formel und Annahmen ", h("span", { class: "wl-tag" }, ["Annahme"])]),
        h("p", { class: "wl-formula" }, ["neuer Marktwert = heutiger Marktwert + Effekt × Σ (Anteil × Größe der Klasse)", h("br"), "impliziter Kurs = neuer Marktwert ÷ Bitcoin im Umlauf", h("br"),
          "= (" + bio(W.capToday) + " + " + W.effect + " × " + bio(W.inflow) + ") ÷ " + F().num(W.supply, 0) + " = " + F().money(W.implied * BN.model.fx(BN.state.cur))]),
        h("p", { class: "mut sm" }, ["Weltvermögen: " + F().num(A().WORLD_TOTAL, 0) + " Bio. USD (Annahme) plus Bitcoin-Marktwert. Die Größen in der Tabelle sind Annahmen, Stand 2025/26. Anteil am Weltvermögen = Bitcoin-Marktwert ÷ (Weltvermögen + Bitcoin-Marktwert)."]),
        h("div", { class: "tblw" }, [h("div", { class: "scroll" }, [h("table", { class: "data" }, [
          h("thead", {}, [h("tr", {}, ["Anlageklasse", "Größe", "Quelle"].map(function (x, i) { return h("th", { style: i === 2 ? "text-align:left" : null }, [x]); }))]),
          h("tbody", {}, rows.map(function (r) { return h("tr", {}, [h("td", {}, [r[0]]), h("td", {}, [r[1]]), h("td", { style: "text-align:left;white-space:normal" }, [r[2]])]); }))])])])]);
    }

    draw();
  }

  BN.page("welt", { title: "Bitcoin vs. Welt", group: "Analyse", render: render });
})(typeof window !== "undefined" ? window : globalThis);
