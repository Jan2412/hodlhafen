/* Indikatoren (#indikatoren) und Indikatoren für Profis (#profis). Rechenlogik: js/core/indicators.js (BN.indicators). */
(function (root) {
  var BN = root.BN = root.BN || {};
  if (!BN.page || typeof document === "undefined") return;

  var CSS = [
    ".in-top{display:grid;grid-template-columns:minmax(0,300px) minmax(0,1fr);gap:24px;align-items:center}",
    "@media(max-width:760px){.in-top{grid-template-columns:minmax(0,1fr);gap:8px}}",
    ".in-gauge svg{width:100%;height:auto;display:block}.in-gauge text{font-family:Inter,system-ui,sans-serif}",
    ".in-sent{font:400 clamp(18px,2vw,22px)/1.55 Spectral,serif;margin:0 0 10px}",
    ".in-grp{margin:22px 0 8px}.in-grp h2{margin:0 0 4px}.in-grp>p{margin:0 0 10px;color:var(--mut);font-size:15px}",
    ".in-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(280px,100%),1fr));gap:12px}",
    ".in-card{background:var(--card);border:1px solid var(--line);border-radius:var(--r);padding:14px 16px;display:flex;flex-direction:column;gap:6px}",
    ".in-card.nc{border-style:dashed}",
    ".in-ch{display:flex;justify-content:space-between;align-items:center;gap:8px}.in-ch span{font-size:14px;color:var(--mut)}",
    ".in-val{font:500 30px Spectral,serif;line-height:1.1}.in-val small{font:400 14px Inter,system-ui,sans-serif;color:var(--mut);margin-left:6px}",
    ".in-dot{display:inline-block;width:12px;height:12px;border-radius:50%;margin-right:6px;vertical-align:-1px}",
    ".in-badge{display:inline-flex;align-items:center;font-size:13px;font-weight:600;border-radius:6px;padding:2px 8px;background:var(--bg2)}",
    ".in-steps{display:flex;gap:3px}.in-steps i{flex:1;height:6px;border-radius:3px;background:var(--line)}",
    ".in-card p{margin:0;font-size:14px;color:var(--mut);line-height:1.45}",
    ".in-extra{font-size:13px;color:var(--mut)}",
    ".in-tbl td,.in-tbl th{text-align:center;white-space:nowrap}.in-tbl td:first-child,.in-tbl th:first-child{text-align:left}",
    ".in-tbl .hit{outline:2px solid var(--ink);outline-offset:-2px;font-weight:600}",
    /* Profis */
    ".pr-scale{margin:6px 0 40px}.pr-sh{display:flex;justify-content:space-between;gap:8px;font-size:15px;margin-bottom:22px}.pr-sh b{font-weight:600}",
    ".pr-track{position:relative;height:14px;border-radius:7px;overflow:visible;display:flex}.pr-track>span{height:100%}",
    ".pr-track>span:first-child{border-radius:7px 0 0 7px}.pr-track>span:last-of-type{border-radius:0 7px 7px 0}",
    ".pr-mk{position:absolute;top:-4px;width:2px;height:22px;background:var(--ink);transform:translateX(-1px)}",
    ".pr-mk em{position:absolute;left:50%;transform:translateX(-50%);font-style:normal;font-size:11px;white-space:nowrap;color:var(--mut)}",
    ".pr-mk.lo em{top:23px}.pr-mk.hi em{bottom:23px}.pr-mk.lo{background:var(--good)}.pr-mk.hi{background:var(--bad)}",
    ".pr-now{position:absolute;top:-7px;width:14px;height:28px;border-radius:7px;background:var(--btc);border:2px solid var(--card);transform:translateX(-7px);box-shadow:0 0 0 1px var(--ink)}",
    ".pr-bars{display:flex;flex-direction:column;gap:10px}.pr-bar{display:grid;grid-template-columns:170px minmax(0,1fr);gap:10px;align-items:center;font-size:14px}",
    ".pr-bar .tr{background:var(--bg2);border-radius:6px;height:26px;position:relative;overflow:hidden}.pr-bar .tr span{position:absolute;inset:0 auto 0 0;border-radius:6px}",
    ".pr-bar .tr b{position:absolute;left:8px;top:3px;font-weight:600;font-size:13px;color:var(--ink);white-space:nowrap}",
    "@media(max-width:600px){.pr-sh{margin-bottom:50px}.pr-scale{margin-bottom:58px}}",
    "@media(max-width:600px){.pr-bar{grid-template-columns:minmax(0,1fr);gap:3px}}",
    ".pr-two{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(320px,100%),1fr));gap:16px}.pr-two .card{margin:0}",
    ".pr-clock svg{width:100%;max-width:280px;height:auto;display:block;margin:0 auto}.pr-clock text{font-family:Inter,system-ui,sans-serif}",
    ".pr-heat{display:grid;grid-template-columns:44px repeat(12,minmax(0,1fr));gap:2px;font-size:11px}",
    ".pr-heat span{display:flex;align-items:center;justify-content:center;min-height:24px;border-radius:3px;color:#111}",
    ".pr-heat .yl,.pr-heat .ml{color:var(--mut);background:none!important}",
    "@media(max-width:600px){.pr-heat{grid-template-columns:34px repeat(12,minmax(0,1fr));gap:1px}.pr-heat span.c{font-size:0}}",
    ".pr-leg{display:flex;flex-wrap:wrap;gap:12px;font-size:13px;color:var(--mut);margin-top:8px}.pr-leg i{display:inline-block;width:12px;height:12px;border-radius:3px;margin-right:5px;vertical-align:-1px}",
    ".pr-al{display:flex;flex-wrap:wrap;gap:10px;align-items:center}"
  ].join("\n");
  function injectCss() { if (document.getElementById("in-css")) return; var s = document.createElement("style"); s.id = "in-css"; s.textContent = CSS; document.head.appendChild(s); }

  var h = function () { return BN.ui.h.apply(null, arguments); };
  function I() { return BN.indicators; }
  // Farben je Punktzahl (5 = günstig … 1 = überhitzt)
  var PCOL = { 5: "#2f9e44", 4: "#94d82d", 3: "#adb5bd", 2: "#f59f00", 1: "#e03131" };
  function svgEl(tag, attrs, kids) {
    var e = document.createElementNS("http://www.w3.org/2000/svg", tag);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    (kids || []).forEach(function (c) { e.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return e;
  }
  function pctS(v, d) { return v == null ? "–" : (v > 0 ? "+" : "") + BN.fmt.pct(v, d == null ? 0 : d).replace("-", "−"); }
  function fmtVal(id, v) {
    var D = I().DEFS[id]; if (v == null) return "–";
    if (id === "funding") return BN.fmt.num(v, 4) + " %";
    return BN.fmt.num(v, D.dec) + (D.unit === "×" ? "×" : "");
  }
  function monthName(m) { return ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"][m - 1]; }

  var TEXT = {
    w200: "Der Schnitt über 200 Wochen – knapp vier Jahre – glättet einen ganzen Halving-Zyklus. Unter dieser Linie war Bitcoin bisher nur in tiefen Bärenmärkten.",
    d200: "Der Schnitt über rund 200 Tage zeigt den mittelfristigen Trend. Liegt der Kurs deutlich darunter, ist der Markt stark gefallen und oft ausverkauft.",
    mvrv: "Marktwert geteilt durch den realisierten Wert (jede Münze zum Kurs ihrer letzten Bewegung). Unter 1 liegen die Halter im Schnitt im Minus.",
    fng: "Stimmungsindex von 0 bis 100 aus Schwankung, Volumen, sozialen Medien und Umfragen. Phasen großer Angst waren rückblickend oft gute Kaufzeitpunkte.",
    rsi: "Vergleicht die Auf- und Abwärtsbewegungen der letzten 14 Wochen. Werte unter 35 gelten als überverkauft, über 70 als überkauft.",
    funding: "Ausgleichszahlung zwischen Long- und Short-Positionen bei Dauer-Terminkontrakten (je 8 Stunden). Positiv heißt: mehr Wetten auf steigende Kurse.",
    miner: "Näherung für die Lage der Miner: Kurs im Verhältnis zum Schnitt der letzten 365 Tage (≈ Einnahmen heute vs. Jahresschnitt) plus Hashrate-Trend. Niedrig und fallend heißt: Miner stehen unter Druck."
  };
  var GROUPS = [
    { id: "Bewertung", text: "Wie teuer ist Bitcoin gemessen an seiner eigenen Geschichte?", ids: ["w200", "d200", "mvrv"] },
    { id: "Stimmung", text: "Wie aufgeheizt oder verängstigt ist der Markt?", ids: ["fng", "rsi", "funding"] },
    { id: "Miner", text: "Wie geht es denen, die das Netzwerk sichern?", ids: ["miner"] }
  ];

  /* ---------- Bausteine ---------- */
  function gauge(total, lv) {
    var cx = 130, cy = 128, R = 104, sw = 22;
    function ang(v) { return Math.PI * (1 - (Math.max(1, Math.min(5, v)) - 1) / 4); }
    function pt(v, r) { var a = ang(v); return [cx + r * Math.cos(a), cy - r * Math.sin(a)]; }
    function arc(v0, v1) { var p0 = pt(v0, R), p1 = pt(v1, R); return "M" + p0[0].toFixed(1) + " " + p0[1].toFixed(1) + " A" + R + " " + R + " 0 0 1 " + p1[0].toFixed(1) + " " + p1[1].toFixed(1); }
    var segs = [[1, 1.5, 1], [1.5, 2.5, 2], [2.5, 3.5, 3], [3.5, 4.5, 4], [4.5, 5, 5]];
    var s = svgEl("svg", { viewBox: "0 0 260 170", role: "img", "aria-label": "Gesamtsignal " + BN.fmt.num(total, 2) + " von 5: " + lv.label });
    segs.forEach(function (g) { s.appendChild(svgEl("path", { d: arc(g[0] + 0.02, g[1] - 0.02), stroke: PCOL[g[2]], "stroke-width": sw, fill: "none" })); });
    [["Überhitzt", cx - R], ["Kaufzone", cx + R]].forEach(function (l) { s.appendChild(svgEl("text", { x: l[1], y: cy + 26, "text-anchor": "middle", "font-size": 11, fill: BN.ui.css("--mut") }, [l[0]])); });
    var tip = pt(total, R - 18), ink = BN.ui.css("--ink");
    s.appendChild(svgEl("line", { x1: cx, y1: cy, x2: tip[0].toFixed(1), y2: tip[1].toFixed(1), stroke: ink, "stroke-width": 4, "stroke-linecap": "round" }));
    s.appendChild(svgEl("circle", { cx: cx, cy: cy, r: 8, fill: ink }));
    s.appendChild(svgEl("text", { x: cx, y: cy + 34, "text-anchor": "middle", "font-size": 26, "font-weight": 600, fill: ink }, [BN.fmt.num(total, 2)]));
    s.appendChild(svgEl("text", { x: cx, y: cy - 34, "text-anchor": "middle", "font-size": 15, "font-weight": 600, fill: PCOL[Math.round(Math.max(1, Math.min(5, total)))] === "#adb5bd" ? ink : PCOL[total >= 4.5 ? 5 : total >= 3.5 ? 4 : total >= 2.5 ? 3 : total >= 1.5 ? 2 : 1] }, [lv.label]));
    return h("div", { class: "in-gauge" }, [s]);
  }
  function steps(p) { return h("div", { class: "in-steps", "aria-hidden": "true" }, [1, 2, 3, 4, 5].map(function (k) { return h("i", { style: k <= p ? "background:" + PCOL[p] : "" }); })); }
  function fundingWord(f) { return f == null ? "–" : f < 0 ? "negativ – Shorts zahlen" : f <= 0.01 ? "neutral bis leicht positiv" : f <= 0.03 ? "erhöht" : "hoch – viel Hebel auf steigende Kurse"; }

  function card(id, t, cur) {
    var D = I().DEFS[id], fx = BN.model.fx(cur);
    if (id === "funding") {
      return h("div", { class: "in-card nc" }, [
        h("div", { class: "in-ch" }, [h("b", {}, [D.label]), h("span", { class: "in-badge" }, ["zählt nicht mit"])]),
        h("div", { class: "in-val" }, [t.funding != null ? fmtVal("funding", t.funding) : "–", h("small", {}, ["je 8 h, Mittel"])]),
        h("div", { class: "in-extra" }, [fundingWord(t.funding) + (t.fundingLast != null ? " · letzte Zahlung " + fmtVal("funding", t.fundingLast) : "")]),
        h("p", {}, [TEXT.funding + " Es gibt nur den aktuellen Wert, keine Historie – deshalb fließt er nicht ins Gesamtsignal ein."])
      ]);
    }
    var p = t.pts[id], v = t.v[id], extra = "";
    if (id === "w200" && t.ma200) extra = "Schnitt: " + BN.fmt.money(t.ma200 * fx) + " · Kurs " + pctS(v - 1) + " dazu";
    if (id === "d200" && t.ma29) extra = "Schnitt: " + BN.fmt.money(t.ma29 * fx) + " · Kurs " + pctS(v - 1) + " dazu";
    if (id === "miner") extra = "Hashrate-Trend (4 vs. 9 Wochen): " + pctS(t.hashTrend, 1);
    if (id === "fng") extra = v <= 24 ? "Extreme Angst" : v <= 44 ? "Angst" : v <= 55 ? "Neutral" : v <= 74 ? "Gier" : "Extreme Gier";
    return h("div", { class: "in-card" }, [
      h("div", { class: "in-ch" }, [h("b", {}, [D.label]), h("span", { class: "in-badge" }, [h("i", { class: "in-dot", style: "background:" + (PCOL[p] || "#ccc") }), I().stageLabel(p)])]),
      h("div", { class: "in-val" }, [fmtVal(id, v), h("small", {}, [p != null ? p + " von 5 Punkten" : "keine Daten"])]),
      p != null ? steps(p) : null,
      extra ? h("div", { class: "in-extra" }, [extra]) : null,
      h("p", {}, [TEXT[id]])
    ]);
  }

  function sentence(t) {
    var parts = ["Das Gesamtsignal steht bei " + BN.fmt.num(t.total, 2) + " von 5 – " + t.level.label + ". " + t.favorable + " von 6 Indikatoren stehen günstig. "];
    var v = t.v;
    if (v.w200 != null) parts.push("Der Kurs liegt " + BN.fmt.pct(Math.abs(v.w200 - 1), 0) + (v.w200 < 1 ? " unter" : " über") + " dem 200-Wochen-Schnitt");
    if (v.fng != null) parts.push(", die Stimmung zeigt " + (v.fng <= 24 ? "extreme Angst" : v.fng <= 44 ? "Angst" : v.fng <= 55 ? "keine klare Richtung" : v.fng <= 74 ? "Gier" : "extreme Gier") + " (" + v.fng + ")");
    parts.push(". ");
    parts.push(t.total >= 3.5 ? "Historisch waren solche Phasen eher günstige Zeitpunkte – eine Garantie ist das nicht." : t.total >= 2.5 ? "Die Zeichen sind gemischt." : "Viele Zeichen deuten auf einen heißgelaufenen Markt.");
    return h("p", { class: "in-sent" }, [parts.join("")]);
  }

  // Punktetabelle (Rechenweg)
  function stageTable(t) {
    var S = I().STAGES, rows = [], cmp = function (id, i) { var s = S[id], b = s.b, f = function (x) { return BN.fmt.num(x, x % 1 ? 2 : 0); }, op = s.op === "lt" ? "<" : "≤";
      if (i === 0) return op + " " + f(b[0]); if (i === 4) return (s.op === "lt" ? "≥ " : "> ") + f(b[3]); return f(b[i - 1]) + (s.op === "lt" ? " – < " : " – ≤ ") + f(b[i]); };
    I().IDS.forEach(function (id) {
      var p = t ? I().stagePoints(id, t.v[id]) : null;
      rows.push(h("tr", {}, [h("td", {}, [I().DEFS[id].label + (id === "miner" ? " (Verhältnis)" : "")])].concat([0, 1, 2, 3, 4].map(function (i) { return h("td", { class: p === 5 - i ? "hit" : "" }, [cmp(id, i)]); }))
        .concat([h("td", {}, [t ? fmtVal(id, t.v[id]) : ""])])));
    });
    return h("div", { class: "scroll" }, [h("table", { class: "data in-tbl" }, [
      h("thead", {}, [h("tr", {}, ["Indikator", "5 Kaufzone", "4 Günstig", "3 Neutral", "2 Teuer", "1 Überhitzt", "Heute"].map(function (x) { return h("th", {}, [x]); }))]),
      h("tbody", {}, rows)])]);
  }
  function howto(t) {
    return h("div", {}, [
      stageTable(t),
      h("p", { class: "sm" }, ["Umrandet: die Stufe, in der der Indikator heute liegt. ", h("b", {}, ["Miner: "]), "Steht das Verhältnis in Stufe 5 oder 4, die Hashrate fällt aber noch (4-Wochen- unter 9-Wochen-Schnitt), gibt es einen Punkt weniger – die Kapitulation der Miner läuft dann noch."]),
      h("p", { class: "sm" }, [h("b", {}, ["Gesamtsignal "]), "= Mittelwert der sechs Punktzahlen (Funding Rate zählt nicht mit). Ab 4,5 Kaufzone, ab 3,5 Bullisch, ab 2,5 Neutral, ab 1,5 Vorsicht, darunter Überhitzt. Fehlen Werte (Fear & Greed gibt es erst ab Februar 2018), wird über die vorhandenen gemittelt – mindestens vier."]),
      h("p", { class: "sm" }, [h("b", {}, ["Daten: "]), "Wochenwerte seit 2010 (Kurs, MVRV und Hashrate von Coin Metrics, Fear & Greed von alternative.me). Der 200-Tage-Schnitt wird aus 29 Wochenwerten gebildet, der Wochen-RSI nach Wilder über 14 Wochen. Das Miner-Verhältnis ist eine Näherung: Statt der echten Miner-Einnahmen (Belohnung + Gebühren) nehmen wir Kurs / 52-Wochen-Schnitt – solange die Blockbelohnung gleich bleibt, bewegen sich beide fast gleich. Die Zwischenstufen sind so gewählt, dass die Treffer im Rückblick seit 2015 nah an bekannten Auswertungen liegen."])
    ]);
  }

  /* ====================== Seite Indikatoren ====================== */
  function renderMain(el) {
    injectCss();
    BN.onChange(function () { if (el.isConnected) draw(); });
    function draw() {
      BN.ui.clearCharts(); el.innerHTML = "";
      var t = I().today(), cur = BN.state.cur;
      el.appendChild(h("header", { class: "phead" }, [
        h("div", { class: "crumb" }, ["Analyse / Indikatoren"]),
        h("h1", {}, ["Indikatoren"]),
        h("p", { class: "lead" }, ["Sieben Messgrößen auf einen Blick: Ist Bitcoin gerade eher günstig oder heißgelaufen?"]),
        h("details", { class: "help" }, [h("summary", {}, ["So wird gerechnet"]), howto(t)])
      ]));
      el.appendChild(h("section", { class: "card in-top" }, [
        gauge(t.total, t.level),
        h("div", {}, [sentence(t),
          BN.ui.kpis([
            { label: "Gesamtsignal", value: BN.fmt.num(t.total, 2) + " / 5", sub: t.level.label, tone: t.level.tone },
            { label: "Günstig", value: t.favorable + " von 6", sub: "Indikatoren mit 4–5 Punkten" },
            { label: "Stand", value: BN.model.D.today.toLocaleDateString("de-DE"), sub: BN.model.D.live ? "Kurs live, Rest Snapshot" : "Snapshot" }
          ]),
          h("p", {}, [h("a", { class: "btn", href: "#profis" }, ["Indikatoren für Profis →"])])])
      ]));
      GROUPS.forEach(function (g) {
        el.appendChild(h("section", { class: "in-grp" }, [h("h2", {}, [g.id]), h("p", {}, [g.text]), h("div", { class: "in-cards" }, g.ids.map(function (id) { return card(id, t, cur); }))]));
      });
      el.appendChild(h("p", { class: "disc" }, ["Indikatoren beschreiben die Vergangenheit und die Gegenwart, sie sagen keine Kurse voraus. Keine Anlageberatung."]));
    }
    draw();
  }

  /* ====================== Seite Profis ====================== */
  var SCALE = { w200: [0.4, 16, true], d200: [0.4, 4, true], mvrv: [0.4, 5, false], fng: [0, 100, false], rsi: [10, 100, false], miner: [0.3, 6, true] };
  function pos(id, v) { var s = SCALE[id], x = Math.max(s[0], Math.min(s[1], v)); return s[2] ? (Math.log(x) - Math.log(s[0])) / (Math.log(s[1]) - Math.log(s[0])) : (x - s[0]) / (s[1] - s[0]); }

  function scaleRow(id, t, ex) {
    var st = I().STAGES[id].b, s = SCALE[id], bounds = [s[0]].concat(st.filter(function (b) { return b > s[0] && b < s[1]; })).concat([s[1]]);
    var track = h("div", { class: "pr-track" });
    for (var i = 0; i < bounds.length - 1; i++) {
      var mid = (bounds[i] + bounds[i + 1]) / 2, p = I().stagePoints(id === "miner" ? "miner" : id, mid);
      track.appendChild(h("span", { style: "width:" + ((pos(id, bounds[i + 1]) - pos(id, bounds[i])) * 100).toFixed(2) + "%;background:" + PCOL[p] + ";opacity:.55", title: I().stageLabel(p) }));
    }
    var placed = { low: [], high: [] };
    ex.slice().sort(function (a, b) { return (a.row.v[id] || 0) - (b.row.v[id] || 0); }).forEach(function (e) {
      var v = e.row.v[id]; if (v == null) return;
      var x = pos(id, v), lane = placed[e.kind].filter(function (q) { return Math.abs(q - x) < (window.innerWidth < 600 ? 0.1 : 0.045); }).length; placed[e.kind].push(x);
      var off = lane ? (e.kind === "low" ? "top:" : "bottom:") + (23 + lane * 13) + "px" : "";
      track.appendChild(h("i", { class: "pr-mk " + (e.kind === "low" ? "lo" : "hi"), style: "left:" + (x * 100).toFixed(2) + "%", title: (e.kind === "low" ? "Tief " : "Hoch ") + e.year + ": " + fmtVal(id, v) }, [h("em", { style: off }, [(e.kind === "low" ? "▼" : "▲") + String(e.year).slice(2)])]));
    });
    if (t.v[id] != null) track.appendChild(h("i", { class: "pr-now", style: "left:" + (pos(id, t.v[id]) * 100).toFixed(2) + "%", title: "Heute: " + fmtVal(id, t.v[id]) }));
    return h("div", { class: "pr-scale" }, [
      h("div", { class: "pr-sh" }, [h("b", {}, [I().DEFS[id].label]), h("span", {}, ["heute " + fmtVal(id, t.v[id]) + " · " + I().stageLabel(t.pts[id])])]),
      track
    ]);
  }

  function clock(c) {
    var cx = 130, cy = 130, R = 100, ink = BN.ui.css("--ink"), mut = BN.ui.css("--mut"), line = BN.ui.css("--line");
    var s = svgEl("svg", { viewBox: "0 0 260 260", role: "img", "aria-label": "Zyklusuhr: " + Math.round(c.frac * 100) + " % seit dem letzten Halving" });
    var Q = [["Nach dem Halving", "#94d82d"], ["Typische Hochphase", "#f59f00"], ["Typische Korrektur", "#e03131"], ["Vor dem Halving", "#2f9e44"]];
    function p(f, r) { var a = f * 2 * Math.PI - Math.PI / 2; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; }
    Q.forEach(function (q, i) {
      var a = p(i / 4 + 0.004, R), b = p((i + 1) / 4 - 0.004, R);
      s.appendChild(svgEl("path", { d: "M" + a[0].toFixed(1) + " " + a[1].toFixed(1) + " A" + R + " " + R + " 0 0 1 " + b[0].toFixed(1) + " " + b[1].toFixed(1), stroke: q[1], "stroke-width": 16, fill: "none", opacity: 0.6 }));
    });
    var done = p(c.frac, R);
    s.appendChild(svgEl("path", { d: "M" + cx + " " + (cy - R) + " A" + R + " " + R + " 0 " + (c.frac > 0.5 ? 1 : 0) + " 1 " + done[0].toFixed(1) + " " + done[1].toFixed(1), stroke: ink, "stroke-width": 3, fill: "none" }));
    var tip = p(c.frac, R - 26);
    s.appendChild(svgEl("line", { x1: cx, y1: cy, x2: tip[0].toFixed(1), y2: tip[1].toFixed(1), stroke: ink, "stroke-width": 4, "stroke-linecap": "round" }));
    s.appendChild(svgEl("circle", { cx: cx, cy: cy, r: 6, fill: ink }));
    s.appendChild(svgEl("circle", { cx: done[0].toFixed(1), cy: done[1].toFixed(1), r: 7, fill: "#f2a900", stroke: line, "stroke-width": 2 }));
    s.appendChild(svgEl("text", { x: cx, y: 14, "text-anchor": "middle", "font-size": 11, fill: mut }, ["Halving"]));
    s.appendChild(svgEl("text", { x: cx, y: cy + 40, "text-anchor": "middle", "font-size": 18, "font-weight": 600, fill: ink }, [Math.round(c.frac * 100) + " %"]));
    return h("div", { class: "pr-clock" }, [s]);
  }

  function heatColor(total) { if (total == null) return "transparent"; var p = total >= 4.5 ? 5 : total >= 3.5 ? 4 : total >= 2.5 ? 3 : total >= 1.5 ? 2 : 1; return PCOL[p]; }

  function renderPro(el) {
    injectCss();
    BN.onChange(function () { if (el.isConnected) draw(); });
    function draw() {
      BN.ui.clearCharts(); el.innerHTML = "";
      var t = I().today(), R = I().review(2015), ex = I().extremes(), cyc = I().cycle(), cur = BN.state.cur, fx = BN.model.fx(cur);
      el.appendChild(h("header", { class: "phead" }, [
        h("div", { class: "crumb" }, [h("a", { href: "#indikatoren" }, ["← Indikatoren"]), " / für Profis"]),
        h("h1", {}, ["Indikatoren für Profis"]),
        h("p", { class: "lead" }, ["Wo stehen die Indikatoren im Vergleich zu früheren Hochs und Tiefs – und was geschah, nachdem sie günstig standen?"])
      ]));
      el.appendChild(BN.ui.kpis([
        { label: "Gesamtsignal heute", value: BN.fmt.num(t.total, 2) + " · " + t.level.label, sub: t.favorable + " von 6 günstig", tone: t.level.tone },
        { label: "Günstiges Signal seit 2015", value: R.signal.hits + " von " + R.signal.n, sub: "Monate, nach 12 Monaten höher (" + BN.fmt.pct(R.signal.hits / R.signal.n, 0) + ")", tone: "good" },
        { label: "Median 12 Monate später", value: pctS(R.signal.median), sub: "schlechtester Fall " + pctS(R.signal.worst) },
        { label: "Zum Vergleich: alle Monate", value: R.all.hits + " von " + R.all.n, sub: BN.fmt.pct(R.all.hits / R.all.n, 0) + " höher · Median " + pctS(R.all.median) }
      ]));

      // Skalen
      el.appendChild(h("section", { class: "card" }, [h("h2", {}, ["Skalen mit früheren Tiefs und Hochs"]),
        h("p", { class: "mut sm" }, ["Orange: heute. ▼ grün: Wert in der Woche des tiefsten Kurses eines Bärenjahres (2015, 2018, 2022), ▲ rot: in der Woche des höchsten Kurses (2017, 2021, 2025). Farbflächen = Punktestufen. 200W, 200T und Miner auf log. Skala; Werte außerhalb am Rand."])]
        .concat(I().IDS.map(function (id) { return scaleRow(id, t, ex); }))));

      // Rückblick-Chart
      var ms = R.months, pts = ms.map(function (m) { return { x: m.day, y: m.usd * fx }; });
      var fav = ms.filter(function (m) { return m.total != null && m.total >= I().FAVOR_TOTAL; });
      var C = BN.ui.col;
      var rc = h("section", { class: "card" }, [h("h2", {}, ["Was danach geschah"]),
        h("p", { class: "mut sm" }, ["Monatswerte seit Januar 2015 (Kurs log). Grüne Punkte: Monate mit günstigem Gesamtsignal (ab 3,5). Zum Vergleich der Kurs 12 Monate später – für Monate ab " + monthName(+R.lastKnown.slice(5, 7) % 12 + 1) + " " + (+R.lastKnown.slice(0, 4) + (R.lastKnown.slice(5, 7) === "12" ? 1 : 0)) + " steht das Ergebnis noch aus."])]);
      rc.appendChild(BN.ui.chart({
        type: "line",
        data: { datasets: [
          { label: "Kurs", data: pts, borderColor: C("btc"), backgroundColor: C("btc"), borderWidth: 2, pointRadius: 0 },
          { label: "Günstiges Signal", type: "scatter", data: fav.map(function (m) { return { x: m.day, y: m.usd * fx, m: m }; }), backgroundColor: C("good"), borderColor: C("good"), pointRadius: 4, pointHoverRadius: 6 }
        ] },
        options: {
          interaction: { mode: "nearest", intersect: false },
          scales: {
            x: { type: "linear", min: ms[0].day, max: ms[ms.length - 1].day, afterBuildTicks: function (ax) { var o = []; for (var y = 2015; y <= 2027; y += (window.innerWidth < 600 ? 2 : 1)) { var d = BN.market.dayOf(y + "-01-01"); if (d >= ax.min && d <= ax.max) o.push({ value: d }); } ax.ticks = o; }, ticks: { autoSkip: false, maxRotation: 0, callback: function (v) { return BN.market.dateOf(v).slice(0, 4); } } },
            y: { type: "logarithmic", ticks: { callback: function (v) { var m = v / Math.pow(10, Math.floor(Math.log10(v) + 1e-9)); return Math.abs(m - 1) < 1e-6 || Math.abs(m - 3) < 1e-6 ? BN.fmt.short(v) : ""; } } }
          },
          plugins: { legend: { position: "bottom" }, tooltip: { callbacks: {
            title: function (it) { var d = BN.market.dateOf(it[0].parsed.x); return monthName(+d.slice(5, 7)) + " " + d.slice(0, 4); },
            label: function (it) { var m = it.raw && it.raw.m; return m ? "Signal " + BN.fmt.num(m.total, 2) + " · nach 12 Monaten " + (m.chg12 == null ? "offen" : pctS(m.chg12)) : "Kurs " + BN.fmt.money(it.parsed.y); }
          } } }
        }
      }, window.innerWidth < 600 ? 280 : 340));
      el.appendChild(rc);

      // Wer hatte recht
      var bars = [{ l: "Gesamtsignal", s: R.signal, c: C("btc") }].concat(I().IDS.map(function (id) { return { l: I().DEFS[id].label, s: R.per[id], c: PCOL[5] }; })).concat([{ l: "Alle Monate", s: R.all, c: "#adb5bd" }]);
      el.appendChild(h("section", { class: "card" }, [h("h2", {}, ["Wer hatte bisher recht?"]),
        h("p", { class: "mut sm" }, ["Monate seit 2015, in denen ein Indikator günstig stand (4 oder 5 Punkte): Wie oft lag der Kurs 12 Monate später höher? Unten zum Vergleich alle Monate."]),
        h("div", { class: "pr-bars" }, bars.map(function (b) {
          var q = b.s.n ? b.s.hits / b.s.n : 0;
          return h("div", { class: "pr-bar" }, [h("span", {}, [b.l]), h("div", { class: "tr" }, [h("span", { style: "width:" + (q * 100).toFixed(1) + "%;background:" + b.c + ";opacity:.55" }),
            h("b", {}, [b.s.n ? b.s.hits + " von " + b.s.n + " (" + BN.fmt.pct(q, 0) + ") · Median " + pctS(b.s.median) : "keine Monate"])])]);
        })),
        h("p", { class: "mut sm" }, ["Viele Monate überlappen sich (ein Bärenmarkt zählt mehrfach). Die Zahlen zeigen Tendenzen, keine unabhängigen Treffer."])]));

      // Zyklusuhr + Alarm
      var two = h("div", { class: "pr-two" });
      two.appendChild(h("section", { class: "card" }, [h("h2", {}, ["Zyklusuhr"]), clock(cyc),
        h("p", {}, [BN.fmt.num(cyc.days) + " Tage seit dem Halving vom " + BN.market.dateOf(BN.market.dayOf(cyc.last.date)).split("-").reverse().join(".") + ", noch etwa " + BN.fmt.num(cyc.toNext) + " Tage bis zum nächsten (≈ " + cyc.next.date.split("-").reverse().join(".") + "). Phase: ", h("b", {}, [cyc.phase]), "."]),
        h("p", { class: "mut sm" }, ["Die Viertel zeigen das grobe Muster der bisherigen Zyklen (Hoch meist 12–18 Monate nach dem Halving, danach Korrektur). Drei Zyklen sind eine kleine Stichprobe."])]));
      el.appendChild(two);

      // Heatmap
      var hm = h("div", { class: "pr-heat", role: "table", "aria-label": "Gesamtsignal je Monat" }, [h("span", { class: "yl" }, [""])].concat([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(function (m) { return h("span", { class: "ml" }, [monthName(m).slice(0, window.innerWidth < 600 ? 1 : 3)]); })));
      var byY = {}; ms.forEach(function (m) { (byY[m.y] = byY[m.y] || {})[m.m] = m; });
      Object.keys(byY).forEach(function (y) {
        hm.appendChild(h("span", { class: "yl" }, [y]));
        for (var mm = 1; mm <= 12; mm++) {
          var m = byY[y][mm];
          hm.appendChild(h("span", { class: "c", style: "background:" + heatColor(m && m.total), title: m ? monthName(mm) + " " + y + ": " + BN.fmt.num(m.total, 2) + " (" + I().level(m.total).label + ")" + (m.chg12 != null ? " · 12 Monate später " + pctS(m.chg12) : "") : "" }, [m && m.total != null ? BN.fmt.num(m.total, 1) : ""]));
        }
      });
      el.appendChild(h("section", { class: "card" }, [h("h2", {}, ["Heatmap: Gesamtsignal je Monat seit 2015"]), hm,
        h("div", { class: "pr-leg" }, I().LEVELS.map(function (l, i) { return h("span", {}, [h("i", { style: "background:" + PCOL[5 - i] }), l.label + (l.min > 0 ? " (ab " + BN.fmt.num(l.min, 1) + ")" : "")]); }))]));

      // Rechenweg
      el.appendChild(h("section", { class: "card" }, [h("h2", {}, ["Rechenweg"]), howto(t),
        h("p", { class: "sm" }, ["Heute: " + I().IDS.map(function (id) { return I().DEFS[id].short + " " + t.pts[id]; }).join(" + ") + " = " + t.sum + " Punkte ÷ " + t.n + " = " + BN.fmt.num(t.total, 2) + " → " + t.level.label + "."]),
        h("p", { class: "sm" }, ["Rückblick: ein Wert je Monat (Wochenwert am oder vor dem Monatsersten) von " + monthName(1) + " 2015 bis heute; „höher“ heißt: Kurs am selben Monatsersten ein Jahr später über dem Ausgangskurs."])]));
      el.appendChild(h("p", { class: "disc" }, ["Rückblicke zeigen, was war – nicht, was kommt. Keine Anlageberatung."]));
    }

    function alarmCard(t) {
      var all = BN.store.get("alarms", []), al = all.filter(function (a) { return a.kind === "stage"; })[0];
      var c = h("section", { class: "card" }, [h("h2", {}, ["Alarm bei Stufenwechsel ", null]),
        h("p", {}, ["Merkt sich die heutige Stufe (" + t.level.label + ") und meldet, sobald das Gesamtsignal in eine andere Stufe wechselt – optional auch, wenn ein einzelner Indikator die Stufe wechselt."])]);
      if (al) {
        var changed = al.level !== t.level.label;
        c.appendChild(h("p", { class: "note" }, ["Aktiv seit " + new Date(al.created).toLocaleDateString("de-DE") + ". Gemerkte Stufe: " + al.level + (al.each ? " (auch einzelne Indikatoren)" : "") + ". " + (changed ? "Seitdem gewechselt zu " + t.level.label + "." : "Bisher kein Wechsel.")]));
        c.appendChild(h("div", { class: "pr-al" }, [h("button", { class: "btn", onclick: function () { BN.store.set("alarms", BN.store.get("alarms", []).filter(function (a) { return a.kind !== "stage"; })); BN.ui.toast("Alarm entfernt"); draw(); } }, ["Alarm entfernen"])]));
      } else {
        var cb = h("input", { type: "checkbox" });
        c.appendChild(h("div", { class: "pr-al" }, [
          h("button", { class: "btn pri", onclick: function () {
            var list = BN.store.get("alarms", []).filter(function (a) { return a.kind !== "stage"; });
            list.push({ id: "s" + Date.now().toString(36), kind: "stage", level: t.level.label, total: t.total, points: t.pts, each: cb.checked, created: new Date().toISOString() });
            BN.store.set("alarms", list); BN.ui.toast("Alarm gespeichert"); draw();
          } }, ["Alarm speichern"]),
          h("label", { class: "chk" }, [cb, " auch einzelne Indikatoren"])]));
      }
      c.appendChild(h("p", { class: "mut sm" }, [BN.pushNote("Der Alarm")]));
      return c;
    }
    draw();
  }

  BN.page("indikatoren", { title: "Indikatoren", group: "Analyse", render: renderMain });
  BN.page("profis", { title: "Indikatoren für Profis", group: "Analyse", nav: false, render: renderPro });
})(typeof window !== "undefined" ? window : globalThis);
