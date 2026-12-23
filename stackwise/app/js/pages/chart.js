/* Chart: Kursverlauf mit Zeiträumen (1T/1W im Add-on), lin/log, Abstand vom Hoch, Überlagerungen, Zoom durch Aufziehen,
   Rechtsklick-Menü, Von–bis messen, Frag den Chart (KI im Add-on), Kennzahlen, „Wann kostet ein Bitcoin X?“, Ereignisse. */
(function (root) {
  var BN = root.BN = root.BN || {};
  if (!BN.page || typeof document === "undefined") return;

  var CSS = [
    ".ch-bar{display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;margin:6px 0}",
    ".ch-ov{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:14px;margin:8px 0 4px}.ch-ov label{display:inline-flex;gap:6px;align-items:center;cursor:pointer;min-height:32px}.ch-ov input{width:18px;height:18px;min-height:0;margin:0;padding:0}",
    ".ch-lines summary{cursor:pointer;color:var(--acc);font-size:14px;padding:6px 0}",
    ".ch-ov i{display:inline-block;width:14px;height:3px;border-radius:2px}",
    ".ch-wrap{position:relative}.ch-wrap.measuring canvas{cursor:crosshair}",
    ".ch-hint{font-size:13px;color:var(--mut);margin:4px 0 0}",
    ".ch-meas{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(150px,100%),1fr));gap:10px;margin-top:10px}",
    ".ch-meas .kpi b{font-size:20px}",
    ".ch-dates{display:flex;flex-wrap:wrap;gap:10px;align-items:end}.ch-dates label{display:flex;flex-direction:column;font-size:13px;color:var(--mut);gap:3px}",
    ".ch-when{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(140px,100%),1fr));gap:10px;margin-top:10px}",
    ".ch-when div{background:var(--bg2);border-radius:10px;padding:12px 14px}.ch-when b{display:block;font:500 22px Spectral,serif}.ch-when small{color:var(--mut)}",
    ".ch-ev{list-style:none;padding:0;margin:0;columns:2 320px;column-gap:24px}.ch-ev li{break-inside:avoid;padding:6px 0;border-bottom:1px solid var(--line);font-size:15px}",
    ".ch-ev b{display:inline-block;min-width:22px;height:22px;line-height:22px;text-align:center;border-radius:50%;background:var(--bg2);font-size:12px;margin-right:6px}",
    ".ch-ev small{color:var(--mut);margin-right:6px}",
    ".ch-al{list-style:none;padding:0;margin:8px 0 0}.ch-al li{display:flex;justify-content:space-between;gap:8px;padding:7px 0;border-bottom:1px solid var(--line)}",
    ".ch-two{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(340px,100%),1fr));gap:16px}.ch-two .card{margin:0}",
    ".ch-ask{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.ch-ask input{flex:1 1 260px}",
    ".ch-out{white-space:pre-wrap;line-height:1.55;margin:10px 0 0;max-width:80ch}.ch-out.wait{color:var(--mut)}",
    ".ch-zoom{display:flex;flex-wrap:wrap;gap:10px;align-items:center;font-size:14px;margin:4px 0}",
    "@media(max-width:600px){.ch-bar .seg button{padding:5px 7px}.ch-when div:last-child:nth-child(odd){grid-column:1/-1}}"
  ].join("\n");
  function injectCss() { if (document.getElementById("ch-css")) return; var s = document.createElement("style"); s.id = "ch-css"; s.textContent = CSS; document.head.appendChild(s); }

  var h = function () { return BN.ui.h.apply(null, arguments); };
  var RANGES = [["1T", 1], ["1W", 7], ["1M", 31], ["3M", 92], ["1J", 366], ["2J", 731], ["5J", 1827], ["10J", 3653], ["Alles", 0]];
  var INTRA = { "1T": "24h", "1W": "7d", "1M": "30d" }, intra = {}, intraLoading = {};
  function addonLive() { return !!(BN.server && BN.server.on && BN.server.info && BN.server.info.live); }
  function addonAi() { return !!(BN.server && BN.server.on && BN.server.info && BN.server.info.news && BN.server.info.chartAsk); }
  function ranges() { return addonLive() ? RANGES : RANGES.slice(2); }
  var OVERLAYS = [
    { id: "pl", label: "Power-Law-Korridor", col: "teal" },
    { id: "w200", label: "200-Wochen-Schnitt", col: "violet" },
    { id: "d200", label: "200-Tage-Schnitt", col: "blue" },
    { id: "d50", label: "50-Tage-Schnitt", col: "warn" },
    { id: "pi", label: "Pi Cycle Top", col: "bad" },
    { id: "hl", label: "Hochs und Tiefs", col: "grey" },
    { id: "halv", label: "Halvings", col: "grey" },
    { id: "ath", label: "Allzeithochs", col: "good" },
    { id: "ev", label: "Ereignisse", col: "debt" },
    { id: "avg", label: "Mein Einstand", col: "accent", mine: true },
    { id: "buys", label: "Meine Käufe", col: "good", mine: true }
  ];
  // Eigene, sachliche Kurztexte
  var EVENTS = [{ date: "2014-02-28", title: "Mt. Gox", text: "Die damals größte Börse stoppt Auszahlungen und meldet Insolvenz an." }]
    .concat((BN.CHRONIK || []).filter(function (e) { return e.impact === "hoch"; }).map(function (e) { return { date: e.time.slice(0, 10), title: e.title, text: e.text }; }));
  EVENTS.forEach(function (e, i) { e.tag = String(i + 1); });
  function halvingEvents() {
    var dz = function (v) { return String(v).replace(".", ","); };
    return BN.market.HALVINGS.map(function (x, i) { return { date: x.date, title: (i + 1) + ". Halving", text: "Die Belohnung je Block sinkt von " + dz(x.reward * 2) + " auf " + dz(x.reward) + " BTC.", halving: true, tag: "H" + (i + 1) }; });
  }
  function dayTxt(d, withTime) {
    var t = new Date(Date.UTC(2009, 0, 1) + d * 864e5);
    return withTime ? t.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" }) + " " + t.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) : t.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
  }
  function fmtDate(iso) { return iso ? iso.slice(8, 10) + "." + iso.slice(5, 7) + "." + iso.slice(0, 4) : "–"; }
  function fngWord(v) { return v == null ? "–" : v <= 24 ? "Extreme Angst" : v <= 44 ? "Angst" : v <= 55 ? "Neutral" : v <= 74 ? "Gier" : "Extreme Gier"; }
  function pctS(v) { return (v > 0 ? "+" : "") + BN.fmt.pct(v, Math.abs(v) < 0.1 ? 1 : 0).replace("-", "−"); }

  function render(el) {
    injectCss();
    var M = BN.market, IND = BN.indicators;
    var S = Object.assign({ range: "5J", scale: "log", view: "kurs", ov: { pl: true, w200: true, d200: false, halv: true, ath: false, ev: false }, a: null, b: null, x: 250000 }, BN.store.get("chart:opt", {}));
    S.measuring = false; S.zoom = null; S.ask = null;
    function save() { BN.store.set("chart:opt", { range: S.range, scale: S.scale, view: S.view, ov: S.ov, a: S.a, b: S.b, x: S.x }); }
    BN.onChange(function () { if (el.isConnected) draw(); });

    function draw() {
      BN.ui.clearCharts();
      el.innerHTML = "";
      var cur = BN.state.cur, fx = BN.model.fx(cur), w = M.weekly(), td = BN.model.todayDay();
      var p = w.map(function (r) { return r.usd; }), ma200 = M.sma(p, 200), ma29 = M.sma(p, 29);
      var ath = 0, athDay = 0, athRun = p.map(function (v, i) { if (v > ath) { ath = v; athDay = w[i].day; } return ath; });
      var ma7 = M.sma(p, 7), ma16 = M.sma(p, 16), ma50 = M.sma(p, 50);
      var rows = w.map(function (r, i) { return { day: r.day, y: r.usd * fx, w200: ma200[i] && ma200[i] * fx, d200: ma29[i] && ma29[i] * fx, d50: ma7[i] && ma7[i] * fx,
        pi1: ma16[i] && ma16[i] * fx, pi2: ma50[i] && 2 * ma50[i] * fx, ath: athRun[i] * fx, dd: athRun[i] > 0 ? r.usd / athRun[i] - 1 : 0, fair: BN.model.fairUSD(r.day) * fx }; });
      if (!ranges().some(function (r) { return r[0] === S.range; })) S.range = "5J";
      // feine Kurse aus dem Add-on (Binance, Euro) für 1T/1W/1M
      var iKey = addonLive() && INTRA[S.range], iPts = iKey && intra[iKey];
      if (iKey && !iPts && !intraLoading[iKey]) {
        intraLoading[iKey] = fetch("api/prices?range=" + iKey).then(function (r) { return r.json(); }).then(function (j) { intra[iKey] = j.prices || []; }, function () { intra[iKey] = []; })
          .then(function () { intraLoading[iKey] = null; if (el.isConnected) draw(); });
      }
      var G = Date.UTC(2009, 0, 1), eurFx = fx / BN.model.fx("EUR");
      var fine = iPts && iPts.length > 5 ? iPts.map(function (q) { var d = (q[0] - G) / 864e5; return { day: d, y: q[1] * eurFx, ath: ath * fx, dd: q[1] * eurFx / Math.max(ath * fx, q[1] * eurFx) - 1, fair: BN.model.fairUSD(d) * fx }; }) : null;
      var t = IND ? IND.today() : null, spot = BN.model.spot(cur);

      el.appendChild(h("header", { class: "phead" }, [
        h("div", { class: "crumb" }, ["Analyse / Chart"]),
        h("h1", {}, ["Chart"]),
        h("p", { class: "lead" }, ["Der Bitcoin-Kurs seit 2010 – mit Power-Law-Korridor, gleitenden Schnitten, Halvings und einem Messwerkzeug für beliebige Zeiträume."])
      ]));

      // Kennzahlen
      var supply = M.supply(td);
      el.appendChild(BN.ui.kpis([
        { label: "Kurs heute", value: BN.fmt.money(spot), sub: BN.model.D.live ? "live" : "Stand " + BN.model.D.today.toLocaleDateString("de-DE") },
        { label: "Allzeithoch (Wochenwert)", value: BN.fmt.money(ath * fx), sub: fmtDate(M.dateOf(athDay)) + " · Abstand " + pctS(spot / (ath * fx) - 1), tone: "neutral" },
        { label: "Marktkapitalisierung", value: BN.fmt.short(spot * supply), sub: "≈ " + BN.fmt.num(supply / 1e6, 2) + " Mio. BTC im Umlauf" },
        { label: "Fear & Greed", value: t && t.v.fng != null ? String(t.v.fng) : "–", sub: t ? fngWord(t.v.fng) : "" },
        t && t.total != null ? { label: "Gesamtsignal", value: BN.fmt.num(t.total, 2) + " · " + t.level.label, sub: h("a", { href: "#indikatoren" }, ["zu den Indikatoren →"]), tone: t.level.tone } : null
      ].filter(Boolean)));

      // Steuerleiste
      var card = h("section", { class: "card" });
      card.appendChild(h("div", { class: "ch-bar" }, [
        h("div", { class: "seg small", role: "group", "aria-label": "Zeitraum" }, ranges().map(function (r) {
          return h("button", { type: "button", class: S.range === r[0] ? "on" : "", onclick: function () { S.range = r[0]; S.zoom = null; save(); draw(); } }, [r[0]]);
        })),
        h("div", { class: "seg small", role: "group", "aria-label": "Ansicht" }, [["kurs", "Kurs"], ["dd", "Abstand vom Hoch"]].map(function (r) {
          return h("button", { type: "button", class: S.view === r[0] ? "on" : "", onclick: function () { S.view = r[0]; save(); draw(); } }, [r[1]]);
        })),
        S.view === "kurs" ? h("div", { class: "seg small", role: "group", "aria-label": "Skala" }, [["lin", "Linear"], ["log", "Log"]].map(function (r) {
          return h("button", { type: "button", class: S.scale === r[0] ? "on" : "", onclick: function () { S.scale = r[0]; save(); draw(); } }, [r[1]]);
        })) : null
      ]));
      var led = BN.ledger && BN.ledger.store ? BN.ledger.store.ownTxs() : [], hasMine = led.length > 0;
      if (S.view === "kurs") card.appendChild(h("details", { class: "ch-lines", open: window.innerWidth > 700, "data-k": "linien" }, [h("summary", {}, ["Linien und Markierungen"]), h("div", { class: "ch-ov", role: "group", "aria-label": "Überlagerungen" }, OVERLAYS.filter(function (o) { return !o.mine || hasMine; }).map(function (o) {
        var cb = h("input", { type: "checkbox", checked: !!S.ov[o.id], onchange: function () { S.ov[o.id] = cb.checked; save(); draw(); } });
        return h("label", {}, [cb, h("i", { style: "background:" + BN.ui.col(o.col) }), o.label]);
      }))]));

      // Ausschnitt (Zoom geht vor Zeitraum)
      var span = (RANGES.find(function (r) { return r[0] === S.range; }) || RANGES[6])[1], tEnd = td;
      if (fine) { rows = fine; tEnd = fine[fine.length - 1].day; }
      var x0 = span ? tEnd - span : rows[0].day;
      if (S.zoom) { x0 = S.zoom[0]; tEnd = S.zoom[1]; span = tEnd - x0; }
      var i0 = 0, i1 = rows.length - 1;
      while (i0 < rows.length - 1 && rows[i0 + 1].day <= x0) i0++;
      while (i1 > i0 + 1 && rows[i1 - 1].day >= tEnd) i1--;
      var vis = rows.slice(span ? i0 : 0, i1 + 1);
      if (vis.length < 2) vis = rows.slice(-2);
      td = tEnd;
      var evs = (S.ov.halv ? halvingEvents() : []).concat(S.ov.ev ? EVENTS : []).map(function (e) { return Object.assign({ day: M.dayOf(e.date) }, e); })
        .filter(function (e) { return e.day >= x0 && e.day <= td; }).sort(function (a, b) { return a.day - b.day; });

      var DS = [], C = BN.ui.col, dd = S.view === "dd";
      function ds(label, key, color, extra) { DS.push(Object.assign({ label: label, data: vis.map(function (r) { return { x: r.day, y: r[key] == null ? null : r[key] }; }), borderColor: color, backgroundColor: color, borderWidth: 1.5, pointRadius: 0, tension: 0, spanGaps: false }, extra || {})); }
      if (dd) ds("Abstand vom Allzeithoch", "dd", C("bad"), { borderWidth: 1.8, fill: "origin", backgroundColor: "rgba(214,51,108,0.15)" });
      else ds("Kurs", "y", C("btc"), { borderWidth: 2.2, pointRadius: vis.length < 20 ? 3 : 0 });
      if (!dd && S.ov.pl) {
        ds("Fair Value", "fair", C("teal"), { borderDash: [5, 4] });
        DS.push({ label: "Unteres Band (" + BN.model.floorTxt() + ")", data: vis.map(function (r) { return { x: r.day, y: r.fair * BN.model.PL.floor }; }), borderColor: C("good"), borderWidth: 1.2, pointRadius: 0, borderDash: [2, 3] });
        DS.push({ label: "Oberes Band (4×)", data: vis.map(function (r) { return { x: r.day, y: r.fair * BN.model.PL.cap }; }), borderColor: C("bad"), borderWidth: 1.2, pointRadius: 0, borderDash: [2, 3] });
      }
      if (!dd && !fine) {
        if (S.ov.w200) ds("200-Wochen-Schnitt", "w200", C("violet"));
        if (S.ov.d200) ds("200-Tage-Schnitt", "d200", C("blue"));
        if (S.ov.d50) ds("50-Tage-Schnitt", "d50", C("warn"));
        if (S.ov.pi) { ds("Pi Cycle: 111-Tage-Schnitt", "pi1", C("bad"), { borderWidth: 1.3 }); ds("Pi Cycle: 2 × 350-Tage-Schnitt", "pi2", C("teal"), { borderWidth: 1.3, borderDash: [4, 3] }); }
      }
      if (!dd && S.ov.ath) ds("Allzeithoch bis dahin", "ath", C("good"), { stepped: true, borderWidth: 1.2, borderDash: [6, 3] });
      var mine = hasMine && !dd ? BN.ledger.compute(led, { cur: cur }) : null;
      if (mine && S.ov.avg && mine.avgPrice > 0) DS.push({ label: "Mein Einstand", data: [{ x: vis[0].day, y: mine.avgPrice }, { x: vis[vis.length - 1].day, y: mine.avgPrice }], borderColor: C("accent"), borderWidth: 1.6, borderDash: [8, 4], pointRadius: 0 });
      if (hasMine && !dd && S.ov.buys) {
        var bp = (BN.analysis && BN.analysis.purchasePoints ? BN.analysis.purchasePoints(led) : []).filter(function (b) { return b.day >= vis[0].day - 1 && b.day <= td + 1; });
        if (bp.length) DS.push({ label: "Meine Käufe", type: "scatter", data: bp.map(function (b) { return { x: b.day, y: b.usd * BN.model.fx(cur) / BN.model.fx("USD") }; }), backgroundColor: C("good"), borderColor: "#fff", borderWidth: 1, pointRadius: bp.map(function (b) { return Math.max(3, Math.min(9, 3 + Math.sqrt(b.btc * 50))); }) });
      }
      // Hochs und Tiefs: Wochenwerte, die ein Jahr vorher und nachher nicht übertroffen bzw. unterschritten wurden
      var ext = [];
      if (S.ov.hl && !dd && !fine) {
        var win = vis.length > 300 ? 52 : vis.length > 100 ? 26 : 8, R = rows;
        for (var k = i0; k <= i1; k++) {
          var v = R[k].y, isHi = true, isLo = true;
          for (var j = Math.max(0, k - win); j <= Math.min(R.length - 1, k + win) && (isHi || isLo); j++) { if (j === k) continue; if (R[j].y >= v) isHi = false; if (R[j].y <= v) isLo = false; }
          if ((isHi || isLo) && k < R.length - 1) ext.push({ day: R[k].day, y: v, hi: isHi });
        }
      }

      var longSpan = (td - vis[0].day) > 730;
      var marks = {
        id: "chMarks",
        afterDatasetsDraw: function (ch) {
          var c = ch.ctx, a = ch.chartArea, xs = ch.scales.x, ink = BN.ui.css("--mut");
          c.save();
          if (S.a != null) {
            var pa = xs.getPixelForValue(S.a), pb = S.b != null ? xs.getPixelForValue(S.b) : pa;
            c.fillStyle = "rgba(59,91,219,0.12)"; c.fillRect(Math.max(a.left, Math.min(pa, pb)), a.top, Math.max(2, Math.abs(pb - pa)), a.bottom - a.top);
            c.strokeStyle = C("blue"); c.lineWidth = 1.5; c.setLineDash([]);
            [pa, S.b != null ? pb : null].forEach(function (px) { if (px != null && px >= a.left && px <= a.right) { c.beginPath(); c.moveTo(px, a.top); c.lineTo(px, a.bottom); c.stroke(); } });
          }
          ext.forEach(function (x) {
            var px = xs.getPixelForValue(x.day), py = ch.scales.y.getPixelForValue(x.y); if (px < a.left || px > a.right) return;
            c.fillStyle = x.hi ? C("bad") : C("good"); c.beginPath();
            if (x.hi) { c.moveTo(px, py - 4); c.lineTo(px - 5, py - 12); c.lineTo(px + 5, py - 12); } else { c.moveTo(px, py + 4); c.lineTo(px - 5, py + 12); c.lineTo(px + 5, py + 12); }
            c.fill(); c.font = "600 11px Inter,system-ui,sans-serif"; c.textAlign = "center"; c.fillStyle = BN.ui.css("--ink");
            c.fillText(BN.fmt.short(x.y), px, x.hi ? py - 16 : py + 24);
          });
          var lastPx = -1e9, lane = 0;
          evs.forEach(function (e) {
            var px = xs.getPixelForValue(e.day); if (px < a.left || px > a.right) return;
            lane = px - lastPx < 22 ? lane + 1 : 0; lastPx = px; var ly = a.top + 10 + lane * 13;
            c.strokeStyle = e.halving ? ink : C("debt"); c.globalAlpha = 0.7; c.lineWidth = 1; c.setLineDash(e.halving ? [4, 4] : [1, 3]);
            c.beginPath(); c.moveTo(px, ly + 4); c.lineTo(px, a.bottom); c.stroke(); c.globalAlpha = 1; c.setLineDash([]);
            c.fillStyle = e.halving ? ink : C("debt"); c.font = "600 11px Inter,system-ui,sans-serif"; c.textAlign = "center";
            c.fillText(e.tag, px, ly);
          });
          c.restore();
        }
      };
      // y-Achse: im linearen Modus und bei kurzen Zeiträumen nur Kurs (+ Schnitte), Bänder dürfen abgeschnitten werden
      function yRange() {
        if (dd) return { max: 0, min: Math.min(-0.05, Math.floor(Math.min.apply(null, vis.map(function (r) { return r.dd; })) * 10) / 10) };
        if (S.scale === "log" && (!span || span > 366) && !S.zoom) return {};
        var lo = Infinity, hi = -Infinity;
        vis.forEach(function (r) { ["y", "w200", "d200", "ath"].forEach(function (k) { if (k !== "y" && !S.ov[k]) return; var v = r[k]; if (v != null && isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }); });
        if (!isFinite(lo)) return {};
        if (S.scale === "log") return { min: lo / 1.08, max: hi * 1.08 };
        var pad = (hi - lo) * 0.08 || hi * 0.05, st = nice((hi - lo + 2 * pad) / 5);
        return { min: Math.max(0, Math.floor((lo - pad) / st) * st), max: Math.ceil((hi + pad) / st) * st };
      }
      var wrap = h("div", { class: "ch-wrap" });
      var priceAtDay = function (d) { var best = vis[0]; vis.forEach(function (r) { if (Math.abs(r.day - d) < Math.abs(best.day - d)) best = r; }); return best; };
      var dz = BN.ui.dragZoom(function (d1, d2) { S.zoom = [Math.max(rows[0].day, d1), Math.min(fine ? rows[rows.length - 1].day : BN.model.todayDay(), d2)]; setTimeout(draw, 0); }, {
        off: function () { return S.measuring; },
        label: function (d1, d2) { var r1 = priceAtDay(d1), r2 = priceAtDay(d2); return pctS(r2.y / r1.y - 1) + " · " + dayTxt(d1, fine) + " – " + dayTxt(d2, fine); },
        menu: function (d, x, y) {
          d = Math.max(rows[0].day, Math.min(td, d));
          BN.ui.popMenu([
            addonAi() ? { label: "Was war an diesem Tag los?", run: function () { askDay(d); } } : null,
            { label: "Ab hier messen", run: function () { S.a = Math.round(d); S.b = null; S.measuring = true; save(); draw(); } },
            { label: "Hier hineinzoomen", run: function () { var half = Math.max(fine ? 0.1 : 10, (td - x0) / 8); S.zoom = [Math.max(rows[0].day, d - half), Math.min(fine ? rows[rows.length - 1].day : BN.model.todayDay(), d + half)]; draw(); } },
            S.zoom ? { label: "Zoom zurücksetzen", run: function () { S.zoom = null; draw(); } } : null
          ], x, y);
        }
      });
      var cfg = {
        type: "line", data: { datasets: DS }, plugins: [marks, dz],
        options: {
          parsing: true, normalized: true,
          interaction: { mode: "nearest", axis: "x", intersect: false },
          onClick: function (evt, els, ch) {
            if (!S.measuring || dz.justDragged()) return;
            var d = Math.round(ch.scales.x.getValueForPixel(evt.x));
            d = Math.max(rows[0].day, Math.min(td, d));
            if (S.a == null || S.b != null) { S.a = d; S.b = null; }
            else { S.b = d; if (S.b < S.a) { var z = S.a; S.a = S.b; S.b = z; } S.measuring = false; }
            save(); setTimeout(draw, 0);   // nicht im Klick-Handler des Charts zerstören
          },
          scales: {
            x: { type: "linear", min: span ? x0 : rows[0].day, max: td, afterBuildTicks: function (ax) { if (!fine || ax.max - ax.min > 40) ax.ticks = xTicks(ax.min, ax.max); },
              ticks: { autoSkip: !!fine, maxTicksLimit: 8, maxRotation: 0, callback: function (v) { if (fine && td - x0 < 40) return dayTxt(v, true); var s = M.dateOf(v); return longSpan ? s.slice(0, 4) : s.slice(8, 10) + "." + s.slice(5, 7) + "." + s.slice(2, 4); } } },
            y: Object.assign(yRange(), { type: S.scale === "log" && !dd ? "logarithmic" : "linear" }, { ticks: { maxTicksLimit: 8, callback: function (v) {
              if (dd) return BN.fmt.pct(v, 0).replace("-", "−");
              if (v === 0) return "0";
              if (S.scale === "log" && this.max / this.min <= 30) { var st = nice((this.max - this.min) / 6); if (Math.abs(v / st - Math.round(v / st)) > 1e-6) return ""; }
              else if (S.scale === "log") { var m = v / Math.pow(10, Math.floor(Math.log10(v) + 1e-9)); if (Math.abs(m - 1) > 1e-6 && Math.abs(m - 3) > 1e-6) return ""; }
              return v < 10 ? BN.fmt.money(v, null, v < 1 ? 2 : 0) : BN.fmt.short(v); } } })
          },
          plugins: {
            legend: { position: "bottom" },
            tooltip: { callbacks: { title: function (it) { return it.length ? dayTxt(it[0].parsed.x, fine) : ""; }, label: function (it) { return it.parsed.y == null ? null : it.dataset.label + ": " + (dd ? BN.fmt.pct(it.parsed.y, 1).replace("-", "−") : BN.fmt.money(it.parsed.y)); } } }
          }
        }
      };
      if (S.zoom) card.appendChild(h("div", { class: "ch-zoom" }, [h("span", {}, ["Ausschnitt " + dayTxt(x0, fine) + " bis " + dayTxt(td, fine) + " · " + pctS(priceAtDay(td).y / priceAtDay(x0).y - 1)]),
        h("button", { class: "btn ghost", type: "button", onclick: function () { S.zoom = null; draw(); } }, ["Zoom zurücksetzen"])]));
      if (iKey && !iPts) card.appendChild(h("p", { class: "ch-hint" }, ["Lade feine Kurse …"]));
      wrap.appendChild(BN.ui.chart(cfg, window.innerWidth < 600 ? 320 : 420));
      if (S.measuring) wrap.classList.add("measuring");
      card.appendChild(wrap);
      card.appendChild(h("p", { class: "ch-hint" }, [(fine ? "Feine Kurse von Binance (Euro, umgerechnet). " : span && span <= 92 ? "Wochenwerte – für 1M/3M zeigt der Snapshot nur wenige Punkte. " : "Wochenwerte (Schlusskurs der Woche). ") +
        "Bereich aufziehen zum Hineinzoomen, Rechtsklick (am Handy lange drücken) für das Menü. " +
        (dd ? "Abstand vom Hoch: wie weit der Kurs unter dem bis dahin höchsten Wochenwert lag. " : "") +
        (S.ov.pi && !dd ? "Pi Cycle Top: kreuzt der 111-Tage-Schnitt den doppelten 350-Tage-Schnitt von unten, war das bisher nahe am Zyklushoch (aus Wochenwerten genähert). " : "") +
        (S.ov.halv || S.ov.ev ? "Senkrechte Linien: H = Halving, Zahl = Ereignis (Liste unten)." : "")]));
      el.appendChild(card);
      if (addonAi()) el.appendChild(askCard());

      // Messen
      var mc = h("section", { class: "card" }, [h("h2", {}, ["Von–bis messen"])]);
      var inA = h("input", { type: "date", min: M.dateOf(rows[0].day), max: M.dateOf(td), value: S.a != null ? M.dateOf(S.a) : "" });
      var inB = h("input", { type: "date", min: M.dateOf(rows[0].day), max: M.dateOf(td), value: S.b != null ? M.dateOf(S.b) : "" });
      function fromInputs() {
        var a = inA.value ? M.dayOf(inA.value) : null, b = inB.value ? M.dayOf(inB.value) : null;
        if (a != null && b != null && b < a) { var z = a; a = b; b = z; }
        S.a = a; S.b = a != null ? b : null; save(); draw();
      }
      var fi = function () { BN.ui.deferChange(fromInputs); }; inA.addEventListener("change", fi); inB.addEventListener("change", fi);
      mc.appendChild(h("div", { class: "ch-dates" }, [
        h("button", { class: "btn" + (S.measuring ? " pri" : ""), onclick: function () { S.measuring = !S.measuring; if (S.measuring) { S.a = null; S.b = null; } draw(); } }, [S.measuring ? (S.a == null ? "Ersten Zeitpunkt im Chart klicken …" : "Zweiten Zeitpunkt klicken …") : "Im Chart wählen (zwei Klicks)"]),
        h("label", {}, ["Von", inA]), h("label", {}, ["Bis", inB]),
        S.a != null ? h("button", { class: "lnk", onclick: function () { S.a = null; S.b = null; S.measuring = false; save(); draw(); } }, ["Zurücksetzen"]) : null
      ]));
      if (S.a != null && S.b != null) {
        var m = measure(rows, S.a, S.b);
        mc.appendChild(h("div", { class: "ch-meas" }, [
          kpi("Veränderung", pctS(m.chg), BN.fmt.money(m.pa) + " → " + BN.fmt.money(m.pb), m.chg >= 0 ? "good" : "bad"),
          kpi("Zeitraum", BN.fmt.num(m.days) + " Tage", "≈ " + BN.fmt.num(m.days / 365.25, 1) + " Jahre"),
          kpi("Höchster Kurs", BN.fmt.money(m.hi), fmtDate(M.dateOf(m.hiDay))),
          kpi("Tiefster Kurs", BN.fmt.money(m.lo), fmtDate(M.dateOf(m.loDay))),
          m.days >= 365 ? kpi("Pro Jahr", pctS(m.cagr), "durchschnittlich") : null
        ]));
        mc.appendChild(h("p", { class: "ch-hint" }, ["Gerechnet mit dem jeweils nächstgelegenen Wochenwert; Höchst- und Tiefstwerte innerhalb der Woche sind nicht enthalten."]));
      } else mc.appendChild(h("p", { class: "mut sm" }, ["Wähle zwei Zeitpunkte – im Chart per Klick oder über die Datumsfelder. Du siehst dann Veränderung, Dauer sowie höchsten und tiefsten Kurs dazwischen."]));
      el.appendChild(mc);

      var two = h("div", { class: "ch-two" });
      two.appendChild(whenCard(cur, fx, spot));
      el.appendChild(two);

      // Ereignisse
      var allEv = halvingEvents().concat(EVENTS).sort(function (a, b) { return a.date < b.date ? -1 : 1; });
      var shown = {}; evs.forEach(function (e) { shown[e.date] = e; });
      el.appendChild(h("section", { class: "card" }, [h("h2", {}, ["Ereignisse"]),
        h("ul", { class: "ch-ev" }, allEv.map(function (e) {
          var s = shown[e.date];
          return h("li", {}, [h("b", { title: s ? "im Chart sichtbar" : "im gewählten Zeitraum/Filter nicht sichtbar", style: s ? "" : "opacity:.45" }, [e.tag]), h("small", {}, [fmtDate(e.date)]), h("strong", {}, [e.title + ": "]), e.text]);
        })),
        h("p", { class: "ch-hint" }, ["Im Chart sichtbar, wenn „Halvings“ bzw. „Ereignisse“ eingeschaltet sind und das Datum im Zeitraum liegt."])]));

      el.appendChild(h("p", { class: "disc" }, ["Historische Kurse und Modellwerte, keine Prognose. Keine Anlageberatung. Datenquelle: Wochenwerte (Snapshot vom " + BN.model.D.today.toLocaleDateString("de-DE") + ")."]));
    }

    function kpi(l, v, s, tone) { return h("div", { class: "kpi" + (tone ? " t-" + tone : "") }, [h("span", { class: "kl" }, [l]), h("b", {}, [v]), s ? h("small", {}, [s]) : null]); }

    function whenCard(cur, fx, spot) {
      var c = h("section", { class: "card" }, [h("h2", {}, ["Wann kostet ein Bitcoin X?"])]);
      var inp = h("input", { inputmode: "decimal", value: BN.fmt.num(S.x, 0), style: "max-width:12ch", "aria-label": "Zielkurs" });
      inp.addEventListener("change", function () { var n = BN.ui.parseNum(inp.value); if (isFinite(n) && n > 0) { S.x = n; save(); } BN.ui.deferChange(draw); });
      inp.addEventListener("keydown", function (e) { if (e.key === "Enter") inp.blur(); });
      c.appendChild(h("div", { class: "row" }, [h("label", {}, ["Zielkurs "]), h("span", { class: "fw" }, [inp, h("span", { class: "sx" }, [BN.fmt.sym(cur)])]),
        h("div", { class: "chips" }, [100000, 250000, 500000, 1000000].map(function (v) { return h("button", { class: "chip", onclick: function () { S.x = v; save(); draw(); } }, [BN.fmt.short(v)]); }))]));
      var r = BN.market.whenPrice(S.x / fx);
      function cell(key, label, note) {
        var d = r[key];
        return h("div", {}, [h("small", {}, [label]), h("b", {}, [d ? fmtDate(d) : "Band liegt heute schon darüber"]), h("small", {}, [d ? note + " · in ≈ " + BN.fmt.num((BN.market.dayOf(d) - BN.model.todayDay()) / 365.25, 1) + " Jahren" : note + " – dort wäre dieser Kurs schon heute erreichbar."])]);
      }
      c.appendChild(h("div", { class: "ch-when" }, [cell("early", "Frühestens", "am oberen Band (4×)"), cell("fair", "Am Fair Value", "Power-Law-Mitte"), cell("late", "Spätestens", "am unteren Band (" + BN.model.floorTxt() + ")")]));
      c.appendChild(h("p", { class: "ch-hint" }, [spot >= S.x ? "Der Kurs liegt heute schon über diesem Wert. " : "", "Abgeleitet aus dem Power-Law-Korridor – eine Modellrechnung, kein Versprechen. Umrechnung zum heutigen Wechselkurs."]));
      return c;
    }

    // Frag den Chart: Kurs als Monatswerte, Chronik und der gerade sichtbare Ausschnitt gehen als Kontext an die KI im Add-on
    function chartContext(extraDay) {
      var w = M.weekly(), byM = {}, lines = [];
      w.forEach(function (r) { if (r.day >= M.dayOf("2013-01-01")) byM[M.dateOf(r.day).slice(0, 7)] = r.usd; });
      Object.keys(byM).forEach(function (k) { lines.push(k + ": " + Math.round(byM[k])); });
      var ath = 0, athD = 0; w.forEach(function (r) { if (r.usd > ath) { ath = r.usd; athD = r.day; } });
      var ctx = "Bitcoin-Kurs in US-Dollar, Monatsende (Wochenwerte):\n" + lines.join(", ") +
        "\n\nAllzeithoch (Wochenwert): " + Math.round(ath) + " $ am " + M.dateOf(athD) + ". Heute (" + M.dateOf(BN.model.todayDay()) + "): " + Math.round(BN.model.spot("USD")) + " $." +
        "\n\nChronik großer Ereignisse:\n" + (BN.CHRONIK || []).map(function (e) { return "- " + e.time.slice(0, 10) + " | " + e.title + " | " + e.dir + ", Einfluss " + e.impact; }).join("\n");
      if (extraDay != null) {
        var near = w.filter(function (r) { return Math.abs(r.day - extraDay) <= 56; }).map(function (r) { return M.dateOf(r.day) + ": " + Math.round(r.usd); });
        ctx += "\n\nWochenkurse rund um den " + M.dateOf(extraDay) + " (USD): " + near.join(", ");
        var ch = (BN.CHRONIK || []).filter(function (e) { return Math.abs(M.dayOf(e.time.slice(0, 10)) - extraDay) <= 45; });
        if (ch.length) ctx += "\nEreignisse in der Nähe: " + ch.map(function (e) { return e.time.slice(0, 10) + " " + e.title + ": " + e.text; }).join(" | ");
      }
      return ctx;
    }
    function runAsk(q, day) {
      S.ask = { q: q, a: (BN.server.info.ai_name || "Die KI") + " denkt nach …", wait: true }; draw();
      var box = document.getElementById("ch-ask"); if (box) box.scrollIntoView({ behavior: "smooth", block: "center" });
      fetch("api/chart/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ q: q, ctx: chartContext(day), day: day != null ? M.dateOf(Math.floor(day)) : null }) })
        .then(function (r) { return r.json(); })
        .then(function (j) { S.ask = { q: q, a: j.error ? "Das hat nicht geklappt: " + j.error : (j.text || "Keine Antwort.") }; }, function () { S.ask = { q: q, a: "Das Add-on ist gerade nicht erreichbar." }; })
        .then(function () { if (el.isConnected) draw(); });
    }
    function askDay(d) { runAsk("Was war um den " + fmtDate(M.dateOf(Math.floor(d))) + " beim Bitcoin los? Warum hat sich der Kurs in diesen Tagen so bewegt?", d); }
    function askCard() {
      var q = h("input", { type: "text", placeholder: "z. B. Warum ist der Kurs 2022 so stark gefallen?", "aria-label": "Frage an den Chart", value: S.ask ? S.ask.q : "" });
      var go = function () { if (q.value.trim()) runAsk(q.value.trim(), null); };
      q.onkeydown = function (e) { if (e.key === "Enter") go(); };
      var PRE = [["Größte Abstürze", "Welche waren die größten Kursabstürze von Bitcoin und was hat sie ausgelöst?"], ["Corona-Crash", "Was ist beim Corona-Crash im März 2020 passiert?", "2020-03-12"],
        ["FTX-Pleite", "Was ist bei der FTX-Pleite im November 2022 passiert und wie hat der Kurs reagiert?", "2022-11-08"], ["Spot-ETF", "Was hat die Zulassung der Spot-ETFs im Januar 2024 bewirkt?", "2024-01-10"],
        ["Allzeithoch", "Wann war das Allzeithoch und was hat den Kurs dorthin getrieben?"], ["Halving 2024", "Wie hat sich der Kurs rund um das Halving im April 2024 entwickelt?", "2024-04-20"],
        ["Letzte Woche", "Was hat den Bitcoin-Kurs in der letzten Woche bewegt?", "today"]];
      return h("section", { class: "card", id: "ch-ask" }, [h("h2", {}, ["Frag den Chart"]),
        h("div", { class: "ch-ask" }, [q, h("button", { class: "btn pri", type: "button", disabled: !!(S.ask && S.ask.wait), onclick: go }, ["Fragen"])]),
        h("div", { class: "chips" }, PRE.map(function (p) { return h("button", { class: "chip", type: "button", onclick: function () { runAsk(p[1], p[2] === "today" ? BN.model.todayDay() - 3 : p[2] ? M.dayOf(p[2]) : null); } }, [p[0]]); })),
        S.ask ? h("p", { class: "ch-out" + (S.ask.wait ? " wait" : ""), "aria-live": "polite" }, [S.ask.a]) : null,
        h("p", { class: "ch-hint" }, ["Antwort von " + (BN.server.info.ai_name || "der KI") + " aus Kursverlauf, Chronik und gesammelten Meldungen. Tipp: Rechtsklick auf einen Tag im Chart fragt direkt, was an diesem Tag los war. Keine Prognose, keine Anlageberatung."])]);
    }

    draw();
  }

  // Achsenmarken: Jahresanfänge (lange Zeiträume) bzw. Monatsanfänge
  function xTicks(min, max) {
    var M = BN.market, a = M.dateOf(min), b = M.dateOf(max), out = [], y0 = +a.slice(0, 4), y1 = +b.slice(0, 4), yrs = (max - min) / 365.25;
    if (yrs > 2) { var st = yrs > 10 ? 2 : 1; for (var y = y0 + 1; y <= y1; y++) if (y % st === 0) out.push({ value: M.dayOf(y + "-01-01") }); }
    else {
      var stepM = yrs > 1 ? 3 : yrs > 0.4 ? 2 : 1, m0 = (y0 * 12 + (+a.slice(5, 7) - 1)) + 1;
      for (var k = m0; k <= y1 * 12 + (+b.slice(5, 7) - 1); k++) if (k % stepM === 0) { var yy = Math.floor(k / 12), mm = k % 12 + 1; out.push({ value: M.dayOf(yy + "-" + (mm < 10 ? "0" : "") + mm + "-01") }); }
      if (yrs < 0.15) { out = []; for (var d = Math.ceil(min / 7) * 7; d <= max; d += 7) out.push({ value: d }); }
    }
    return out.filter(function (t) { return t.value >= min && t.value <= max; });
  }

  function nice(x) { var e = Math.pow(10, Math.floor(Math.log10(x))), f = x / e; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * e; }

  function measure(rows, a, b) {
    function near(d) { var best = rows[0]; rows.forEach(function (r) { if (Math.abs(r.day - d) < Math.abs(best.day - d)) best = r; }); return best; }
    var ra = near(a), rb = near(b), hi = -Infinity, lo = Infinity, hiDay = ra.day, loDay = ra.day;
    rows.forEach(function (r) { if (r.day >= ra.day && r.day <= rb.day) { if (r.y > hi) { hi = r.y; hiDay = r.day; } if (r.y < lo) { lo = r.y; loDay = r.day; } } });
    var days = Math.round(b - a), chg = rb.y / ra.y - 1;
    return { pa: ra.y, pb: rb.y, chg: chg, days: days, hi: hi, lo: lo, hiDay: hiDay, loDay: loDay, cagr: days > 0 ? Math.pow(rb.y / ra.y, 365.25 / days) - 1 : 0 };
  }

  BN.page("chart", { title: "Chart", group: "Analyse", render: render });
})(typeof window !== "undefined" ? window : globalThis);
