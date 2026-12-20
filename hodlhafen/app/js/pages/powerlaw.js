/* Power Law (#powerlaw): Korridor log-log, Zonen, Zeitreise (Fit bis Stichtag), Exponent-Vergleich, Fächer aus Monte Carlo,
   Meine Käufe als Punkte; Pro: Zielkurs-Wahrscheinlichkeit, Zyklen übereinander. Rechenlogik in BN.analysis (js/core/analysis.js). */
(function (root) {
  var BN = root.BN = root.BN || {};
  if (!BN.page || typeof document === "undefined") return;

  var CSS = [
    ".pl-ctl{display:flex;flex-wrap:wrap;gap:10px 18px;align-items:center;margin:4px 0 10px}",
    ".pl-tt{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;flex:1 1 320px}.pl-tt input[type=range]{flex:1 1 180px;accent-color:var(--acc);min-height:30px}",
    ".pl-tt b{min-width:92px;font-variant-numeric:tabular-nums}",
    ".pl-legend{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:13px;color:var(--mut);margin:8px 0 0}.pl-legend i{display:inline-block;width:11px;height:11px;border-radius:3px;margin-right:5px;vertical-align:-1px}",
    ".pl-info{background:var(--bg2);border-radius:8px;padding:10px 14px;font-size:15px;margin:10px 0 0}",
    ".pl-formula{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:15px;background:var(--bg2);padding:10px 14px;border-radius:8px;overflow-wrap:anywhere}",
    ".pl-probs{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(150px,100%),1fr));gap:10px;margin:12px 0}",
    ".pl-prob{background:var(--bg2);border-radius:10px;padding:12px 14px}.pl-prob span{display:block;font-size:13px;color:var(--mut)}.pl-prob b{font-size:26px;font-variant-numeric:tabular-nums}",
    ".pl-bar{height:6px;border-radius:3px;background:var(--line);margin-top:6px;overflow:hidden}.pl-bar i{display:block;height:100%;background:var(--acc)}",
    ".pl-zt td:first-child i{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:6px}",
    ".pl-h2{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px}.pl-h2 h2{margin:0}",
    ".pl-inp{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.pl-inp input{width:9em}"
  ].join("\n");
  function injectCss() { if (document.getElementById("pl-css")) return; var s = document.createElement("style"); s.id = "pl-css"; s.textContent = CSS; document.head.appendChild(s); }

  var h = function () { return BN.ui.h.apply(null, arguments); };
  var F = function () { return BN.fmt; };
  var A = function () { return BN.analysis; };
  function fmtDate(iso) { return iso.slice(8, 10) + "." + iso.slice(5, 7) + "." + iso.slice(0, 4); }
  function dec(v, d) { return F().num(v, d); }
  // Kurzformat für Achsen (auch Cent-Beträge)
  function axisMoney(v) { var s = F().sym(); if (v < 1) return s + " " + dec(v, 2); if (v < 10) return s + " " + dec(v, 1); return F().short(v); }
  function lead1(v) { var l = Math.log10(v); return Math.abs(l - Math.round(l)) < 1e-6; }
  function alpha(hex, a) { return hex + a; }

  var DEF = { scale: "loglog", buys: true, cutoff: null, target: null, cyc: "halving" };

  function render(el) {
    injectCss();
    var S = Object.assign({}, DEF, BN.store.get("powerlaw:s", {}));
    function save() { BN.store.set("powerlaw:s", S); }
    BN.onChange(function () { if (el.isConnected) draw(); });

    function draw() {
      BN.ui.clearCharts();
      el.innerHTML = "";
      var m = BN.model, mk = BN.market, cur = BN.state.cur, fx = m.fx(cur), td = m.todayDay();
      var fairT = m.fairUSD(td), spotU = m.D.spot.USD, mult = spotU / fairT, zone = A().zoneOf(mult), pct = A().histPercentile(mult);
      el.appendChild(h("header", { class: "phead" }, [
        h("div", { class: "crumb" }, ["Analyse / Power Law"]),
        h("h1", {}, ["Power Law"]),
        h("p", { class: "lead" }, ["Wo steht der Kurs im langfristigen Korridor – und wie stabil ist die Kurve, wenn man nur ältere Daten kennt?"]),
        h("details", { class: "help" }, [h("summary", {}, ["So ist das Modell aufgebaut"]), h("div", { html:
          "<p>Das Power Law beschreibt den Bitcoin-Kurs als Potenzfunktion der Zeit: Trägt man Kurs und Tage seit dem 1.1.2009 beide logarithmisch auf, liegen die Wochenkurse grob um eine Gerade. Der <b>Fair Value</b> ist diese Gerade, das <b>untere Band</b> (Boden) liegt bei 0,35 × Fair Value, die Simulation deckelt bei 4 ×.</p>" +
          "<p>Die Zonen richten sich nach dem Vielfachen des Fair Value: Kaufzone unter 0,5 ×, Günstig 0,5–0,8 ×, Fair 0,8–1,5 ×, Teuer 1,5–2,5 ×, Überhitzt über 2,5 ×.</p>" +
          "<p>Das Modell ist eine Beschreibung der Vergangenheit (rund 15 Jahre Daten), kein Naturgesetz. Je weiter in die Zukunft, desto unsicherer.</p>" })])
      ]));
      el.appendChild(BN.ui.kpis([
        { label: "Kurs heute", value: F().money(spotU * fx), sub: m.D.live ? "live" : "Stand " + m.D.today.toLocaleDateString("de-DE") },
        { label: "Fair Value heute", value: F().money(fairT * fx), sub: "Power Law, Exponent 5,592" },
        { label: "Boden heute", value: F().money(fairT * m.PL.floor * fx), sub: "0,35 × Fair Value" },
        { label: "Oberes Band heute", value: F().money(fairT * m.PL.cap * fx), sub: "4 × Fair Value (Grenze der Simulation)" },
        { label: "Position im Korridor", value: dec(mult, 2) + " × Fair", sub: zone.id + " · teurer als in " + F().pct(pct, 0) + " aller Wochen", tone: mult < 0.8 ? "good" : mult < 1.5 ? "neutral" : "bad" }
      ]));
      mainCard(el, cur, fx, td);
      formulaCard(el, cur, fx, td);
      fanCard(el, cur, fx);
      buysCard(el, cur, fx);
      probCard(el, cur, fx);
      cycleCard(el);
      el.appendChild(h("p", { class: "disc" }, ["Projektion, keine Prognose. Keine Anlage-, Steuer- oder Rechtsberatung."]));
    }

    /* ---------- Hauptdiagramm ---------- */
    function mainCard(el, cur, fx, td) {
      var m = BN.model, mk = BN.market, An = A();
      var d0 = 560, d1 = An.jan1(m.currentYear() + 10), minCut = An.jan1(2012);
      var cut = S.cutoff != null ? Math.max(minCut, Math.min(td, S.cutoff)) : td, travel = cut < td - 3;
      var card = h("section", { class: "card" });
      card.appendChild(h("div", { class: "pl-h2" }, [h("h2", {}, ["Kurs im Power-Law-Korridor"]),
        h("div", { class: "seg small", role: "group", "aria-label": "Achsen" }, [["loglog", "log-log"], ["loglin", "log-lin"]].map(function (o) {
          return h("button", { type: "button", class: S.scale === o[0] ? "on" : "", onclick: function () { S.scale = o[0]; save(); draw(); } }, [o[1]]);
        }))]));
      // Zeitreise-Regler
      var lbl = h("b", {}, [fmtDate(mk.dateOf(Math.round(cut)))]);
      var rng = h("input", { type: "range", min: Math.round(minCut), max: Math.round(td), step: 7, value: Math.round(cut), "aria-label": "Stichtag der Zeitreise",
        oninput: function () { lbl.textContent = fmtDate(mk.dateOf(+rng.value)); },
        onchange: function () { S.cutoff = +rng.value >= td - 7 ? null : +rng.value; save(); draw(); } });
      var buys = BN.ledger ? An.purchasePoints(BN.ledger.store.txs()) : [];
      card.appendChild(h("div", { class: "pl-ctl" }, [
        h("div", { class: "pl-tt" }, [h("span", {}, ["Zeitreise: Daten bis"]), rng, lbl,
          travel ? h("button", { class: "btn ghost", onclick: function () { S.cutoff = null; save(); draw(); } }, ["Heute"]) : null]),
        buys.length ? BN.ui.input({ id: "pl-buys", type: "check", text: "Meine Käufe zeigen (" + buys.length + ")" }, { "pl-buys": S.buys }, function (id, v) { S.buys = v; save(); draw(); }) : null
      ]));
      var days = An.curveDays(d0, d1, 180), fit = travel ? mk.fit(cut) : null;
      function curve(f, b) { return days.map(function (d) { return { x: d, y: (b ? An.fairFrom(b, d) : m.fairUSD(d)) * f * fx }; }); }
      var Z = An.ZONES, ds = [];
      ds.push({ label: "Boden 0,35×", data: curve(0.35), borderColor: BN.ui.col("good"), borderWidth: 1.5, pointRadius: 0, fill: false });
      [[0.5, 0], [0.8, 1], [1.5, 2], [2.5, 3], [4, 4]].forEach(function (z) {
        ds.push({ label: z[0] === 4 ? "Oberes Band 4×" : "_z" + z[0], data: curve(z[0]), borderColor: z[0] === 4 ? BN.ui.col("bad") : alpha(Z[z[1]].color, "55"), borderWidth: z[0] === 4 ? 1.5 : 0.8,
          borderDash: z[0] === 4 ? [] : [3, 3], pointRadius: 0, fill: "-1", backgroundColor: alpha(Z[z[1]].color, "2a") });
      });
      ds.push({ label: "Fair Value (5,592)", data: curve(1), borderColor: BN.ui.col("grey"), borderWidth: 2, pointRadius: 0, fill: false });
      var w = An.plSeries();
      ds.push({ label: travel ? "Kurs bis Stichtag" : "Kurs (Wochenwerte)", data: w.filter(function (r) { return r.day <= cut; }).map(function (r) { return { x: r.day, y: r.usd * fx }; }), borderColor: BN.ui.col("btc"), borderWidth: 1.6, pointRadius: 0, fill: false });
      if (travel) {
        ds.push({ label: "Kurs danach", data: w.filter(function (r) { return r.day > cut; }).map(function (r) { return { x: r.day, y: r.usd * fx }; }), borderColor: alpha("#868e96", "aa"), borderWidth: 1.2, pointRadius: 0, fill: false });
        ds.push({ label: "Fit bis Stichtag", data: curve(1, fit), borderColor: BN.ui.col("violet"), borderWidth: 2, borderDash: [6, 4], pointRadius: 0, fill: false });
      }
      if (buys.length && S.buys) ds.push({ label: "Meine Käufe", data: buys.map(function (b) { return { x: b.day, y: b.usd * fx, z: b.zone, btc: b.btc }; }), showLine: false,
        pointRadius: 4.5, pointHoverRadius: 6, borderColor: "#fff", borderWidth: 1, pointBackgroundColor: buys.map(function (b) { return An.zoneOf(b.mult).color; }) });
      var halvs = mk.HALVINGS.map(function (x) { return mk.dayOf(x.date); }).concat([mk.nextHalving().day]);
      var marks = { id: "plMarks", afterDatasetsDraw: function (c) {
        var x = c.scales.x, a = c.chartArea, g = c.ctx; g.save(); g.setLineDash([2, 4]); g.lineWidth = 1; g.font = "11px Inter, sans-serif"; g.textAlign = "center";
        halvs.forEach(function (d, i) { var px = x.getPixelForValue(d); if (px < a.left || px > a.right) return; g.strokeStyle = "rgba(134,142,150,.7)"; g.beginPath(); g.moveTo(px, a.top); g.lineTo(px, a.bottom); g.stroke(); g.fillStyle = "rgba(134,142,150,1)"; g.fillText(i === halvs.length - 1 ? "H?" : "H", px, a.top + 10); });
        if (travel) { var pc = x.getPixelForValue(cut); g.setLineDash([]); g.strokeStyle = BN.ui.col("violet"); g.lineWidth = 1.5; g.beginPath(); g.moveTo(pc, a.top); g.lineTo(pc, a.bottom); g.stroke(); }
        g.restore();
      } };
      var log = S.scale === "loglog", small = window.innerWidth < 600;
      card.appendChild(BN.ui.chart({ type: "line", data: { datasets: ds }, plugins: [marks], options: {
        interaction: { mode: "nearest", axis: "x", intersect: false },
        plugins: {
          legend: { labels: { filter: function (it) { return it.text.charAt(0) !== "_"; } } },
          tooltip: { filter: function (it) { return it.dataset.label.charAt(0) !== "_"; }, callbacks: {
            title: function (it) { return it.length ? fmtDate(mk.dateOf(Math.round(it[0].parsed.x))) : ""; },
            label: function (it) { var r = it.raw, t = it.dataset.label + ": " + F().money(it.parsed.y, null, it.parsed.y < 10 ? 2 : 0); if (r && r.z) t += " · " + F().btc(r.btc, 6) + " · Zone " + r.z; return t; } } }
        },
        scales: {
          x: { type: log ? "logarithmic" : "linear", min: d0, max: d1,
            afterBuildTicks: function (ax) { ax.ticks = An.yearTicks(d0, d1, log).filter(function (d) { return !small || !log || [2011, 2013, 2016, 2020, 2025, 2030, 2035].indexOf(An.yearOfDay(d)) >= 0; }).map(function (v) { return { value: v }; }); },
            ticks: { autoSkip: true, maxRotation: 0, callback: function (v) { return String(An.yearOfDay(v)); } },
            title: { display: !small, text: log ? "Jahr (Tage seit 2009 logarithmisch)" : "Jahr" } },
          y: { type: "logarithmic", ticks: { callback: function (v) { return lead1(v) ? axisMoney(v) : ""; } } }
        }
      } }, small ? 340 : 460));
      card.appendChild(h("div", { class: "pl-legend" }, An.ZONES.map(function (z) { return h("span", {}, [h("i", { style: "background:" + z.color }), z.id + " " + (z.hi === Infinity ? "> " + dec(z.lo, 1) + "×" : (z.lo ? dec(z.lo, 1) + "–" : "< ") + dec(z.hi, 1) + "×")]); })
        .concat([h("span", {}, ["H = Halving"])])));
      if (travel) {
        var fd = m.fairUSD(td), ft = An.fairFrom(fit, td), y30 = An.jan1(2030);
        card.appendChild(h("div", { class: "pl-info" }, [
          h("b", {}, ["Zeitreise zum " + fmtDate(mk.dateOf(Math.round(cut))) + ": "]),
          "Mit " + fit.n + " Wochenwerten bis zu diesem Tag ergibt der Fit log10(P) = " + dec(fit.a, 3) + " + " + dec(fit.b, 3) + " · log10(d), R² " + dec(fit.r2, 3) + ". ",
          "Fair Value heute nach diesem Fit: " + F().money(ft * fx) + " statt " + F().money(fd * fx) + " (" + (ft >= fd ? "+" : "") + F().pct(ft / fd - 1, 0) + "). ",
          "Für den 1.1.2030 hätte er " + F().money(An.fairFrom(fit, y30) * fx) + " gezeigt (heutiges Modell: " + F().money(m.fairUSD(y30) * fx) + ")."
        ]));
      } else card.appendChild(h("p", { class: "mut sm" }, ["Schieb den Regler nach links: Die gestrichelte Kurve wird dann nur mit den Daten bis zu diesem Tag neu angepasst. So siehst du, wie sehr sich die Kurve über die Jahre verschoben hat."]));
      el.appendChild(card);
    }

    /* ---------- Formel und Exponent-Vergleich ---------- */
    function formulaCard(el, cur, fx, td) {
      var m = BN.model, mk = BN.market, An = A(), own = mk.fit(), y30 = An.jan1(2030), y35 = An.jan1(2035);
      var rows = [
        { l: "Modell dieser App", b: 5.592, a: m.PL.a, note: "Achsenabschnitt fest −16,180" },
        { l: "Exponent 5,69", b: 5.69, a: An.fitFixed(5.69).a, note: "Achsenabschnitt an die Daten angepasst" },
        { l: "Exponent 5,845", b: 5.845, a: An.fitFixed(5.845).a, note: "Achsenabschnitt an die Daten angepasst" },
        { l: "Eigener Fit (alle Wochen)", b: own.b, a: own.a, note: "R² " + dec(own.r2, 3) + ", " + own.n + " Wochen" }
      ];
      var t = h("table", { class: "data" }, [
        h("thead", {}, [h("tr", {}, ["Variante", "Exponent", "Achsenabschnitt", "Fair heute", "Fair 1.1.2030", "Fair 1.1.2035"].map(function (x) { return h("th", {}, [x]); }))]),
        h("tbody", {}, rows.map(function (r) {
          var f = { a: r.a, b: r.b };
          return h("tr", {}, [h("td", {}, [r.l, h("br"), h("small", { class: "mut" }, [r.note])]), h("td", {}, [dec(r.b, 3)]), h("td", {}, [dec(r.a, 3)]),
            h("td", {}, [F().money(An.fairFrom(f, td) * fx)]), h("td", {}, [F().money(An.fairFrom(f, y30) * fx)]), h("td", {}, [F().money(An.fairFrom(f, y35) * fx)])]);
        }))
      ]);
      el.appendChild(h("section", { class: "card" }, [h("h2", {}, ["Formel und Exponent-Vergleich"]),
        h("p", { class: "pl-formula" }, ["log10(Fair Value in USD) = −16,180 + 5,592 · log10(Tage seit 1.1.2009)"]),
        h("p", { class: "mut sm" }, ["Unterschiedliche Quellen nennen unterschiedliche Exponenten. Kleine Unterschiede im Exponenten wirken in zehn Jahren stark. Der eigene Fit ist eine einfache Regression über alle Wochenkurse seit Juli 2010 (log-log, kleinste Quadrate)."]),
        h("div", { class: "tblw" }, [h("div", { class: "scroll" }, [t])])]));
    }

    /* ---------- Fächer ---------- */
    function fanCard(el, cur, fx) {
      var m = BN.model, P = BN.sim.paths(11, 10000), f = A().fan(P, 2035), v = f.v.map(function (a) { return a.map(function (x) { return x * fx; }); });
      var fair = f.years.map(function (y, i) { return m.fairUSD(i === 0 ? m.todayDay() : A().jan1(y)) * fx; });
      var acc = BN.ui.col("btc");
      var ds = [
        { label: "_5", data: v[0], borderWidth: 0, pointRadius: 0, fill: false },
        { label: "5–95 %", data: v[4], borderWidth: 0, pointRadius: 0, fill: "-1", backgroundColor: alpha(acc, "26") },
        { label: "_25", data: v[1], borderWidth: 0, pointRadius: 0, fill: false },
        { label: "25–75 %", data: v[3], borderWidth: 0, pointRadius: 0, fill: "-1", backgroundColor: alpha(acc, "55") },
        { label: "Median", data: v[2], borderColor: acc, borderWidth: 2.5, pointRadius: 2, fill: false },
        { label: "Fair Value", data: fair, borderColor: BN.ui.col("grey"), borderDash: [5, 4], borderWidth: 1.5, pointRadius: 0, fill: false }
      ];
      var names = { _5: "5 %", "5–95 %": "95 %", _25: "25 %", "25–75 %": "75 %" };
      var last = f.years.length - 1;
      el.appendChild(h("section", { class: "card" }, [h("h2", {}, ["10.000 simulierte Kursverläufe bis 2035"]),
        h("p", { class: "mut sm" }, ["Jeder Pfad schwankt zufällig um den Fair Value. Erster Punkt = heutiger Kurs, danach Werte am 1. Januar ab " + (m.currentYear() + 1) + " (der erste Schritt umfasst nur die Tage bis dahin). Die Flächen zeigen, wo 90 % bzw. 50 % der Pfade liegen."]),
        BN.ui.chart({ type: "line", data: { labels: f.years.map(function (y, i) { return i === 0 ? "heute" : String(y); }), datasets: ds }, options: {
          plugins: { legend: { labels: { filter: function (it) { return it.text.charAt(0) !== "_"; } } },
            tooltip: { callbacks: { label: function (it) { return (names[it.dataset.label] || it.dataset.label) + ": " + F().money(it.parsed.y); } } } },
          scales: { y: { type: "logarithmic", ticks: { callback: function (x) { return lead1(x) || /^[25]/.test(String(x)) ? axisMoney(x) : ""; } } } }
        } }, window.innerWidth < 600 ? 300 : 360),
        BN.ui.kpis([
          { label: "1.1.2035 – schlechteste 5 %", value: F().money(v[0][last]) },
          { label: "1.1.2035 – Median", value: F().money(v[2][last]), sub: "Fair Value " + F().money(fair[last]) },
          { label: "1.1.2035 – beste 5 %", value: F().money(v[4][last]) }
        ])]));
    }

    /* ---------- Meine Käufe nach Zone ---------- */
    function buysCard(el, cur, fx) {
      var buys = BN.ledger ? A().purchasePoints(BN.ledger.store.txs()) : [];
      if (!buys.length) { el.appendChild(h("section", { class: "card" }, [h("h2", {}, ["Meine Käufe im Korridor"]), h("p", { class: "mut" }, ["Noch keine Käufe eingetragen. Trägst du sie unter ", h("a", { href: "#kaeufe" }, ["Meine Käufe"]), " ein, erscheinen sie als Punkte im Diagramm – gefärbt nach der Zone am Kaufdatum."])])); return; }
      var tot = buys.reduce(function (a, b) { return a + b.btc; }, 0), by = {};
      buys.forEach(function (b) { var x = by[b.zone] || (by[b.zone] = { n: 0, btc: 0, cost: 0 }); x.n++; x.btc += b.btc; x.cost += b.usd * b.btc; });
      var avgMult = buys.reduce(function (a, b) { return a + b.mult * b.btc; }, 0) / tot;
      el.appendChild(h("section", { class: "card" }, [h("h2", {}, ["Meine Käufe im Korridor"]),
        h("p", {}, ["Du hast im Mittel (nach Menge gewichtet) bei " + dec(avgMult, 2) + " × Fair Value gekauft – Zone „" + A().zoneOf(avgMult).id + "“. Maßgeblich ist der Marktkurs am Kaufdatum."]),
        h("div", { class: "tblw" }, [h("div", { class: "scroll" }, [h("table", { class: "data pl-zt" }, [
          h("thead", {}, [h("tr", {}, ["Zone", "Käufe", "Menge", "Anteil", "Ø Kaufkurs"].map(function (x) { return h("th", {}, [x]); }))]),
          h("tbody", {}, A().ZONES.filter(function (z) { return by[z.id]; }).map(function (z) {
            var x = by[z.id]; return h("tr", {}, [h("td", {}, [h("i", { style: "background:" + z.color }), z.id]), h("td", {}, [String(x.n)]), h("td", {}, [F().btc(x.btc, 6)]), h("td", {}, [F().pct(x.btc / tot, 0)]), h("td", {}, [F().money(x.cost / x.btc * fx)])]);
          }))])])])]));
    }

    /* ---------- Pro: Zielkurs-Wahrscheinlichkeit ---------- */
    function probCard(el, cur, fx) {
      var m = BN.model, P = BN.sim.paths(11, 10000), An = A();
      var target = S.target != null && S.target > 0 ? S.target : Math.round(m.spot(cur) * 5 / 50000) * 50000;
      var res = An.targetProb(P, target / fx, [1, 2, 5, 10]), when = BN.market.whenPrice(target / fx);
      var inp = BN.ui.input({ id: "pl-target", type: "money", label: "Zielkurs", min: 1 }, { "pl-target": target }, function (id, v) { S.target = v; save(); draw(); });
      el.appendChild(h("section", { class: "card" }, [h("h2", {}, ["Zielkurs-Wahrscheinlichkeit ", null]),
        h("div", { class: "pl-inp" }, [h("label", { for: "f-pl-target" }, ["Wie wahrscheinlich erreicht Bitcoin"]), inp, h("span", {}, ["?"])]),
        h("div", { class: "pl-probs" }, res.map(function (r) {
          return h("div", { class: "pl-prob" }, [h("span", {}, ["bis 1.1." + r.year + " (≈ " + F().num(r.span, Math.round(r.span * 10) % 10 ? 1 : 0) + (Math.abs(r.span - 1) < 0.05 ? " Jahr" : " Jahre") + " ab heute)"]), h("b", {}, [F().pct(r.prob, 0)]),
            h("div", { class: "pl-bar" }, [h("i", { style: "width:" + Math.round(r.prob * 100) + "%" })])]);
        })),
        h("p", { class: "sm" }, [when.fair ? "Der Fair Value erreicht diesen Kurs am " + fmtDate(when.fair) + (when.early ? ", das obere Band (4×) frühestens am " + fmtDate(when.early) : " (das obere Band 4× liegt schon heute darüber)") + (when.late ? ", der Boden spätestens am " + fmtDate(when.late) : "") + "." : "Dieser Kurs liegt schon heute unter dem Fair Value."]),
        h("p", { class: "mut sm" }, ["Gezählt wird der Anteil der 10.000 Pfade, die den Zielkurs an mindestens einem 1. Januar bis zum genannten Stichtag erreicht haben. Als Stichtag gilt der erste 1. Januar, der mindestens 1, 2, 5 bzw. 10 Jahre ab heute liegt. Weil die Simulation nur einen Wert pro Jahr kennt, fehlen Spitzen zwischen zwei Stichtagen – die echte Chance, den Kurs irgendwann kurz zu sehen, ist deshalb eher höher. Zufallszahlen fest, jeder Aufruf zeigt dieselben Pfade."])]));
    }

    /* ---------- Pro: Zyklen übereinander ---------- */
    function cycleCard(el) {
      var cs = A().cycles(S.cyc, 1500), pal = ["blue", "teal", "violet", "grey", "good"];
      var ds = cs.map(function (c, i) {
        return { label: c.label + (c.current ? " (läuft)" : ""), data: c.pts, borderColor: c.current ? BN.ui.col("btc") : BN.ui.col(pal[i % pal.length]), borderWidth: c.current ? 3 : 1.6, pointRadius: 0, fill: false };
      });
      var best = cs.filter(function (c) { return !c.current; }).map(function (c) { var mx = c.pts.reduce(function (a, p) { return p.y > a.y ? p : a; }, { y: 0, x: 0 }); return c.label + ": höchstens " + dec(mx.y, 1) + "× nach " + mx.x + " Tagen"; });
      var curC = cs[cs.length - 1], lastP = curC && curC.pts[curC.pts.length - 1];
      el.appendChild(h("section", { class: "card" }, [
        h("div", { class: "pl-h2" }, [h("h2", {}, ["Zyklen übereinander ", null]),
          h("div", { class: "seg small", role: "group", "aria-label": "Startpunkt der Zyklen" }, [["halving", "ab Halving"], ["low", "ab Zyklustief"]].map(function (o) {
            return h("button", { type: "button", class: S.cyc === o[0] ? "on" : "", onclick: function () { S.cyc = o[0]; save(); draw(); } }, [o[1]]);
          }))]),
        h("p", { class: "mut sm" }, [S.cyc === "low" ? "Start am tiefsten Wochenkurs zwischen Zyklushoch und Halving. " : "Start am Tag des Halvings. ", "Waagrecht: Tage seit Start, senkrecht: Vielfaches des Startkurses (logarithmisch)."]),
        BN.ui.chart({ type: "line", data: { datasets: ds }, options: {
          interaction: { mode: "nearest", axis: "x", intersect: false },
          plugins: { tooltip: { callbacks: { title: function (it) { return it.length ? "Tag " + it[0].parsed.x : ""; }, label: function (it) { return it.dataset.label + ": " + dec(it.parsed.y, 2) + "×"; } } } },
          scales: { x: { type: "linear", min: 0, max: 1500, ticks: { stepSize: 250, callback: function (v) { return v + " T"; } }, title: { display: true, text: "Tage seit Start" } },
            y: { type: "logarithmic", ticks: { callback: function (v) { return lead1(v) || /^[25]$|^[25]0+$/.test(String(v)) ? dec(v, v < 1 ? 1 : 0) + "×" : ""; } }, title: { display: true, text: "Vielfaches des Startkurses" } } }
        } }, window.innerWidth < 600 ? 300 : 380),
        h("p", { class: "sm" }, [best.join(" · ") + (lastP ? " · Aktueller Zyklus nach " + lastP.x + " Tagen: " + dec(lastP.y, 2) + "×." : "")])
      ]));
    }

    draw();
  }

  BN.page("powerlaw", { title: "Power Law", group: "Analyse", render: render });
})(typeof window !== "undefined" ? window : globalThis);
