/* Live-News: Kursbewegung und Kontext aus den Daten, Schlagzeilen und eine sachliche KI-Einordnung.
   Im Claude-Artifact über die Fähigkeit „sample“ (window.claude.use("sample")).
   Im Home-Assistant-Add-on: Schlagzeilen über api/headlines (offene RSS-Feeds, ohne Schlüssel),
   KI-Einordnung über api/news mit dem in den Add-on-Einstellungen gewählten Anbieter (Gemini, Groq oder Claude).
   Rechenlogik in js/core/toolcalc.js (newsContext, newsPrompt). */
(function (root) {
  var BN = root.BN = root.BN || {};
  var h = function () { return BN.ui.h.apply(null, arguments); };
  var F = function () { return BN.fmt; };
  var TC = function () { return BN.toolcalc; };
  function deDate(iso) { return TC().deDate(iso); }
  function signPct(v, d) { return v == null || !isFinite(v) ? "–" : (v >= 0 ? "+" : "−") + F().num(Math.abs(v) * 100, d == null ? 1 : d) + "\u00a0%"; }

  var CSS = [
    ".nw-ai{border-left:4px solid var(--acc)}",
    ".nw-out{font-size:17px;line-height:1.65;max-width:72ch;white-space:pre-wrap;margin:10px 0}",
    ".nw-out.wait{color:var(--mut)}",
    ".nw-bar{position:relative;height:12px;border-radius:99px;margin:10px 0 4px;background:linear-gradient(90deg,var(--good),var(--warn) 55%,var(--bad))}",
    ".nw-bar i{position:absolute;top:-5px;width:4px;height:22px;border-radius:2px;background:var(--ink);transform:translateX(-2px)}",
    ".nw-ticks{display:flex;justify-content:space-between;font-size:12px;color:var(--mut)}",
    ".nw-ctx{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(260px,100%),1fr));gap:16px}",
    ".nw-ctx>div{background:var(--bg2);border-radius:10px;padding:14px}.nw-ctx h3{margin:0 0 4px;font-size:15px;color:var(--mut);font-weight:600}",
    ".nw-ctx .big{font:500 26px Spectral,serif}",
    ".nw-hl{list-style:none;margin:8px 0 0;padding:0}.nw-hl li{padding:9px 0;border-top:1px solid var(--line)}.nw-hl li:first-child{border-top:0}",
    ".nw-hl a{color:var(--ink);text-decoration:none;font-weight:500}.nw-hl a:hover{text-decoration:underline}.nw-hl small{display:block;color:var(--mut);margin-top:2px}",
    ".lv-lage.t-bad{border-left:4px solid var(--bad)}.lv-lage.t-good{border-left:4px solid var(--good)}.lv-lage.t-neutral{border-left:4px solid var(--mut)}",
    ".lv-chip{display:inline-block;font-weight:600;font-size:14px;border-radius:999px;padding:2px 10px;margin-top:8px;background:var(--bg2)}.lv-chip.bad{color:var(--bad)}.lv-chip.good{color:var(--good)}",
    ".lv-sum{font-size:17px;line-height:1.6;max-width:75ch;margin:0}",
    ".lv-tl{list-style:none;margin:0;padding:0}.lv-tl>li{display:grid;grid-template-columns:120px minmax(0,1fr);gap:14px;padding:12px 0;border-top:1px solid var(--line);transition:background .4s}",
    ".lv-tl>li.none{display:block}.lv-tl>li:first-child{border-top:0}.lv-tl>li.hl{background:var(--acc2)}.lv-tl p{margin:4px 0;max-width:75ch}.lv-tl li.small p{font-size:14.5px;color:var(--mut)}",
    ".lv-time{font-size:13px;color:var(--mut);padding-top:3px}.lv-head{display:flex;flex-wrap:wrap;align-items:center;gap:8px}",
    ".lv-n{display:inline-grid;place-items:center;min-width:24px;height:24px;border-radius:50%;font-size:12px;font-weight:700;color:#fff;background:var(--mut)}.lv-n.bad{background:var(--bad)}.lv-n.good{background:var(--good)}",
    ".lv-n.ring{background:transparent;color:var(--ink);border:2px solid var(--mut)}.lv-n.ring.bad{border-color:var(--bad)}.lv-n.ring.good{border-color:var(--good)}",
    ".lv-tag{font-size:12px;color:var(--mut);border:1px solid var(--line);border-radius:6px;padding:0 6px}",
    ".lv-meta{display:flex;flex-wrap:wrap;gap:6px 12px;font-size:13px;color:var(--mut);margin-top:4px}.lv-meta a{color:var(--acc)}",
    ".lv-dir{font-weight:600}.lv-dir.bad{color:var(--bad)}.lv-dir.good{color:var(--good)}",
    "@media(max-width:640px){.lv-tl>li{grid-template-columns:minmax(0,1fr);gap:2px}}",
    ".nw-prompt pre{white-space:pre-wrap;font-size:13px;background:var(--bg2);padding:10px;border-radius:8px;max-height:320px;overflow:auto}"
  ].join("\n");
  function injectCss() { if (document.getElementById("nw-css")) return; var s = document.createElement("style"); s.id = "nw-css"; s.textContent = CSS; document.head.appendChild(s); }

  // Fähigkeit „sample“ einmal anfragen (memoisiert). null = hier nicht verfügbar.
  var samplePromise = null, sampleState = "unknown", backoffUntil = 0, lastAnswer = null;
  function addonNews() { return !!(BN.server && BN.server.on && BN.server.info && BN.server.info.news); }
  function addonOn() { return !!(BN.server && BN.server.on); }
  // Name der KI für Texte: im Add-on der gewählte Anbieter, sonst Claude
  function aiName() { return addonNews() && BN.server.info.ai_name ? BN.server.info.ai_name : "Claude"; }

  // Schlagzeilen (nur Add-on): einmal laden, 5 Minuten im Speicher halten
  var heads = null, headsAt = 0, headsPromise = null;
  function loadHeadlines(force) {
    if (!addonOn() || !(BN.server.info && BN.server.info.headlines)) return Promise.resolve(null);
    if (!force && heads && Date.now() - headsAt < 300000) return Promise.resolve(heads);
    if (!force && headsPromise) return headsPromise;
    headsPromise = fetch("api/headlines" + (force ? "?force=1" : "")).then(function (r) { return r.json(); })
      .then(function (j) { heads = j && j.items ? j : { items: [], errors: [] }; headsAt = Date.now(); return heads; },
        function () { return heads || { items: [], errors: ["Add-on"] }; })
      .then(function (x) { headsPromise = null; return x; });
    return headsPromise;
  }
  function timeAgo(iso) {
    if (!iso) return "";
    var min = Math.round((Date.now() - Date.parse(iso)) / 60000);
    if (!isFinite(min)) return "";
    if (min < 1) return "gerade eben"; if (min < 60) return "vor " + min + " Min.";
    var hh = Math.round(min / 60); if (hh < 24) return "vor " + hh + " Std.";
    var d = Math.round(hh / 24); return d === 1 ? "gestern" : "vor " + d + " Tagen";
  }
  // Anfrage an die KI: Zahlen aus der App, im Add-on zusätzlich die Überschriften
  function fullPrompt(X) {
    var p = TC().newsPrompt(X), it = heads && heads.items ? heads.items.slice(0, 15) : [];
    if (!it.length) return p;
    return p + "\n\nAktuelle Schlagzeilen aus Bitcoin-Nachrichtenseiten (nur Überschriften, neueste zuerst):\n" +
      it.map(function (x) { return "- " + x.title + " (" + x.source + (x.date ? ", " + x.date.slice(0, 10) : "") + ")"; }).join("\n") +
      "\n\nSchreib nach der Einordnung der Zahlen einen kurzen Absatz, welche Themen die Schlagzeilen gerade bestimmen. " +
      "Nutze nur, was in den Überschriften steht, erfinde keine Details und behaupte keinen Zusammenhang mit dem Kurs, der sich daraus nicht ergibt.";
  }
  function hasClaude() { if (addonNews()) return true; try { return !!(root.claude && typeof root.claude.use === "function"); } catch (e) { return false; } }
  // Im Home-Assistant-Add-on: dieselbe Schnittstelle wie „sample“, aber über den eigenen API-Schlüssel im Add-on
  function addonSample(prompt, opts) {
    return fetch("api/news", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt: prompt }), signal: opts && opts.signal })
      .then(function (r) { return r.json(); }).then(function (j) { if (j.error) { var e = new Error(j.error); if (j.code) e.code = j.code; throw e; } return j; });
  }
  function getSample() {
    if (addonNews()) { sampleState = "ok"; return Promise.resolve(addonSample); }
    if (!hasClaude()) { sampleState = "none"; return Promise.resolve(null); }
    if (!samplePromise) samplePromise = Promise.resolve().then(function () { return root.claude.use("sample"); })
      .then(function (s) { sampleState = s ? "ok" : "none"; return s || null; }, function () { sampleState = "none"; return null; });
    return samplePromise;
  }

  /* ---------- Live-Analyse (nur im Add-on): Lage, Kurs mit Ereignissen, Kräfteverhältnis, Zeitleiste, Frag den Chart ---------- */
  var LV = { range: null, data: {}, loading: {}, poll: null, filter: null, sort: null, ask: null, archive: null };
  function liveOn() { return addonOn() && BN.server.info && BN.server.info.live; }
  var IMPACT = { hoch: 3, mittel: 2, niedrig: 1 };
  var RANGE_LBL = { "24h": "24 Stunden", "7d": "7 Tage", "30d": "30 Tage" };
  function eurTo() { return BN.model.fx(BN.state.cur) / BN.model.fx("EUR"); }
  function whenTxt(iso) {
    var d = new Date(iso); if (!isFinite(d)) return "";
    return d.toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit" }) + " " + d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  }
  function dirTone(d) { return d === "belastend" ? "bad" : d === "stützend" ? "good" : "grey"; }
  function lageTone(l) { return /schwächer/.test(l || "") ? "bad" : /fester/.test(l || "") ? "good" : "neutral"; }
  function force(evs) {
    var b = 0, s = 0; evs.forEach(function (e) { var w = IMPACT[e.impact] || 1; if (e.dir === "belastend") b += w; else if (e.dir === "stützend") s += w; });
    return b + s ? { bad: b / (b + s), good: s / (b + s) } : null;
  }
  function loadLive(rng, force_) {
    if (LV.loading[rng] && !force_) return LV.loading[rng];
    LV.loading[rng] = fetch("api/live?range=" + rng + (force_ ? "&force=1" : "")).then(function (r) { return r.json(); })
      .then(function (j) { LV.data[rng] = j; return j; }, function () { return LV.data[rng] || null; })
      .then(function (j) { LV.loading[rng] = null; return j; });
    return LV.loading[rng];
  }

  // Chronik + Live-Archiv: Mehrjahres-Chart (Wochenkurse, logarithmisch) mit Markern und Liste nach Jahren
  function archiveEvents(live) {
    var all = (BN.CHRONIK || []).map(function (e) { return Object.assign({}, e, { src: "chronik" }); })
      .concat((live || []).map(function (e) { return Object.assign({}, e, { src: "live" }); }));
    all.sort(function (x, y) { return x.time < y.time ? -1 : x.time > y.time ? 1 : 0; });
    all.forEach(function (e, i) { e.n = i + 1; e.day = BN.market.dayOf(e.time.slice(0, 10)); });
    return all;
  }
  function archiveView(live, redraw) {
    var M = BN.market, w = M.weekly(), fx = BN.model.fx(BN.state.cur) / BN.model.fx("USD"), all = archiveEvents(live);
    var years = []; all.forEach(function (e) { var y = e.time.slice(0, 4); if (years.indexOf(y) < 0) years.push(y); });
    var yr = BN.store.get("live:arcYear", "all"); if (yr !== "all" && years.indexOf(yr) < 0) yr = "all";
    var imp = BN.store.get("live:arcImp", "all"), topics = [];
    all.forEach(function (e) { var t = e.topic || "Sonstiges"; if (topics.indexOf(t) < 0) topics.push(t); });
    topics.sort(function (a, b) { return a === "Sonstiges" ? 1 : b === "Sonstiges" ? -1 : a.localeCompare(b, "de"); });
    var top = BN.store.get("live:arcTopic", "all"); if (top !== "all" && topics.indexOf(top) < 0) top = "all";
    var qs = (LV.arcQ || "").trim().toLowerCase();
    var sel = all.filter(function (e) {
      return (yr === "all" || e.time.slice(0, 4) === yr) && (imp === "all" || e.impact === "hoch") && (top === "all" || (e.topic || "Sonstiges") === top) &&
        (!qs || (e.title + " " + (e.text || "") + " " + (e.topic || "") + " " + (e.sources || []).map(function (x) { return x.source + " " + x.title; }).join(" ")).toLowerCase().indexOf(qs) >= 0);
    });
    var box = h("div", {});
    var search = h("input", { type: "search", id: "arc-q", placeholder: "Suchen, z. B. ETF, Halving, Fed", "aria-label": "Archiv durchsuchen", value: LV.arcQ || "", style: "flex:1 1 220px;max-width:340px" });
    var tmr; search.oninput = function () { clearTimeout(tmr); tmr = setTimeout(function () { LV.arcQ = search.value; redraw(); var n = document.getElementById("arc-q"); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 250); };
    box.appendChild(h("div", { class: "row", style: "margin:6px 0 8px" }, [
      BN.ui.tabs([{ id: "all", label: "Alle Jahre" }].concat(years.map(function (y) { return { id: y, label: y }; })), function (v) { BN.store.set("live:arcYear", v); redraw(); }, yr),
      BN.ui.tabs([{ id: "all", label: "Alle" }, { id: "hoch", label: "Nur hoher Einfluss" }], function (v) { BN.store.set("live:arcImp", v); redraw(); }, imp)]));
    box.appendChild(h("div", { class: "row", style: "margin:0 0 8px" }, [
      h("div", { class: "chips", role: "group", "aria-label": "Thema" }, [{ id: "all", label: "Alle Themen" }].concat(topics.map(function (t) { return { id: t, label: t }; })).map(function (t) {
        return h("button", { type: "button", class: "chip" + (top === t.id ? " on" : ""), "aria-pressed": String(top === t.id), onclick: function () { BN.store.set("live:arcTopic", t.id); redraw(); } }, [t.label]); })),
      search,
      h("span", { class: "mut sm" }, [sel.length + " von " + all.length + " Ereignissen"])]));
    var d0 = yr === "all" ? M.dayOf("2020-01-01") : M.dayOf(yr + "-01-01"), d1 = yr === "all" ? Infinity : M.dayOf((+yr + 1) + "-01-01") + 14;
    var pts = w.filter(function (r) { return r.day >= d0 - 7 && r.day <= d1; });
    if (pts.length > 2) {
      var marks = sel.map(function (e) { var p = M.priceAt(e.day, w); return p ? { x: e.day, y: p * fx, e: e } : null; }).filter(Boolean);
      var numbers = { id: "arcnums", afterDatasetsDraw: function (ch) {
        if (marks.length > 40) return;
        var meta = ch.getDatasetMeta(1), ctx = ch.ctx; if (!meta || meta.hidden) return;
        ctx.save(); ctx.font = "600 10px Inter, system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = "#fff";
        meta.data.forEach(function (p, i) { if (marks[i]) ctx.fillText(String(marks[i].e.n), p.x, p.y); }); ctx.restore();
      } };
      var big = marks.length <= 40;
      box.appendChild(BN.ui.chart({
        type: "line",
        data: { datasets: [
          { label: "Kurs", data: pts.map(function (r) { return { x: r.day, y: r.usd * fx }; }), borderColor: BN.ui.col("btc"), borderWidth: 2, pointRadius: 0, fill: false, tension: 0.1 },
          { label: "Ereignisse", type: "scatter", data: marks, pointRadius: marks.map(function (m) { return big ? (m.e.impact === "hoch" ? 10 : 8.5) : (m.e.impact === "hoch" ? 5 : 3.5); }), pointHoverRadius: big ? 12 : 7,
            backgroundColor: marks.map(function (m) { return BN.ui.col(dirTone(m.e.dir)); }), borderColor: marks.map(function (m) { return BN.ui.col(dirTone(m.e.dir)); }), borderWidth: 1 }
        ] },
        plugins: [numbers],
        options: { parsing: false, interaction: { mode: "nearest", intersect: false },
          onClick: function (ev, els) { var el2 = els && els.find(function (x) { return x.datasetIndex === 1; }); if (!el2) return; var li = document.getElementById("arc-ev-" + marks[el2.index].e.n); if (li) { li.scrollIntoView({ behavior: "smooth", block: "center" }); li.classList.add("hl"); setTimeout(function () { li.classList.remove("hl"); }, 1600); } },
          plugins: { legend: { display: false }, tooltip: { callbacks: {
            title: function (it) { var x = it[0]; return x.datasetIndex === 1 ? marks[x.dataIndex].e.n + " · " + dateTxt(marks[x.dataIndex].e) : new Date(M.dateOf(x.parsed.x) + "T00:00:00Z").toLocaleDateString("de-DE"); },
            label: function (c) { return c.datasetIndex === 1 ? marks[c.dataIndex].e.title : "Kurs: " + F().money(c.parsed.y); } } } },
          scales: { x: { type: "linear", min: pts[0].day, max: pts[pts.length - 1].day, ticks: { maxTicksLimit: 8, maxRotation: 0, callback: function (v) { var dd = new Date(M.dateOf(v) + "T00:00:00Z"); return yr === "all" ? dd.toLocaleDateString("de-DE", { month: "short", year: "numeric" }) : dd.toLocaleDateString("de-DE", { month: "short" }); } } },
            y: yr === "all" ? { type: "logarithmic", ticks: { callback: function (v) { return /^[125]/.test(String(v)) ? F().short(v) : ""; } } } : { ticks: { callback: function (v) { return F().short(v); } } } } }
      }, 320));
      box.appendChild(h("p", { class: "mut sm" }, [(yr === "all" ? "Wochenkurse, logarithmisch. " : "Wochenkurse. ") + "Auf einen Punkt tippen, um zum Ereignis zu springen. Rot belastend, grün stützend, grau neutral" + (big ? "." : "; größere Punkte: hoher Einfluss.")]));
    }
    var groups = {}; sel.slice().reverse().forEach(function (e) { var k = e.time.slice(0, 7); (groups[k] = groups[k] || []).push(e); });
    if (!sel.length) box.appendChild(h("p", { class: "mut" }, ["Keine Ereignisse in dieser Auswahl."]));
    Object.keys(groups).sort().reverse().forEach(function (k) {
      box.appendChild(h("h3", {}, [new Date(k + "-01T00:00:00Z").toLocaleDateString("de-DE", { month: "long", year: "numeric" })]));
      var ol = h("ol", { class: "lv-tl" });
      groups[k].forEach(function (e) {
        var rx = e.src === "chronik" ? M.reaction(e.day, 7, w) : null, rl = e.src === "live" && e.reaction ? signPct(e.reaction.pct) + " in " + e.reaction.hours + " Std." : rx == null ? "" : signPct(rx) + " in der Woche danach";
        ol.appendChild(h("li", { id: "arc-ev-" + e.n, class: dirTone(e.dir) }, [
          h("div", { class: "lv-time" }, [dateTxt(e)]),
          h("div", {}, [
            h("div", { class: "lv-head" }, [h("span", { class: "lv-n " + dirTone(e.dir) }, [String(e.n)]), h("span", { class: "lv-tag" }, [e.topic || "Ereignis"]), h("b", {}, [e.title])]),
            e.text ? h("p", {}, [e.text]) : null,
            h("div", { class: "lv-meta" }, [h("span", { class: "lv-dir " + dirTone(e.dir) }, [e.dir]), h("span", {}, ["Einfluss " + e.impact]), rl ? h("span", {}, [rl]) : null, h("span", { class: "mut" }, [e.src === "chronik" ? "Chronik" : "Live-Analyse"])].filter(Boolean)
              .concat((e.sources || []).map(function (s) { return h("a", { href: s.link, target: "_blank", rel: "noopener noreferrer", title: s.title }, [s.source + " ↗"]); })))
          ])]));
      });
      box.appendChild(ol);
    });
    box.appendChild(h("p", { class: "mut sm" }, ["Chronik: von Hand zusammengestellte große Ereignisse seit 2020, Stand Dezember 2026. Die Kursreaktion rechnet die App aus den Wochenkursen (Veränderung in den sieben Tagen nach dem Ereignis, daher nur ungefähr). Ereignisse der Live-Analyse sammelt das Add-on ab der Installation dazu."]));
    return box;
  }
  function dateTxt(e) { return e.src === "chronik" ? new Date(e.time).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }) : whenTxt(e.time); }

  function liveSection(redraw) {
    if (!LV.range) LV.range = BN.store.get("live:range", "7d");
    if (!LV.filter) LV.filter = BN.store.get("live:filter", "all");
    if (!LV.sort) LV.sort = BN.store.get("live:sort", "time");
    var rng = LV.range, d = LV.data[rng], wrap = h("div", { class: "lv" });
    if (!d) {
      wrap.appendChild(h("section", { class: "card" }, [h("p", { class: "mut" }, ["Lade Live-Analyse …"])]));
      loadLive(rng).then(function () { if (wrap.isConnected) redraw(); });
      return wrap;
    }
    // laufende Analyse: alle 8 Sekunden nachsehen
    if (d.running && !LV.poll) LV.poll = setTimeout(function () { LV.poll = null; if (!wrap.isConnected) return; loadLive(rng, false).then(function () { if (wrap.isConnected) redraw(); }); }, 8000);
    var a = d.analysis, evs = d.events || [], fx = eurTo(), allPts = d.prices || [];
    var zm = LV.zoom && LV.zoom.rng === rng ? LV.zoom : null;
    var pts = zm ? allPts.filter(function (p, i) { return (p[0] >= zm.a && p[0] <= zm.b) || (allPts[i + 1] && allPts[i + 1][0] >= zm.a && p[0] < zm.a); }) : allPts;
    if (zm && pts.length < 2) { LV.zoom = null; zm = null; pts = allPts; }
    var inZoom = function (e) { var t = Date.parse(e.time); return !zm || (t >= zm.a && t <= zm.b); };
    // Nummern wie im Diagramm: älteste = 1
    var byTime = evs.slice().sort(function (x, y) { return x.time < y.time ? -1 : 1; }); byTime.forEach(function (e, i) { e.n = i + 1; });

    // Lage
    var lage = h("section", { class: "card lv-lage t-" + (a ? lageTone(a.lage) : "neutral") });
    lage.appendChild(h("div", { class: "row", style: "justify-content:space-between;margin:0" }, [
      h("span", { class: "mut sm" }, [a ? "Warum bewegt sich der Kurs gerade? · aktualisiert " + timeAgo(a.time) : "Warum bewegt sich der Kurs gerade?"]),
      d.ai ? h("button", { class: "btn ghost", type: "button", disabled: d.running, onclick: function () { loadLive(rng, true).then(function () { redraw(); }); } }, [d.running ? "Analyse läuft …" : "Neu analysieren"]) : null]));
    if (a) {
      lage.appendChild(h("div", { class: "lv-chip " + lageTone(a.lage) }, [a.lage]));
      lage.appendChild(h("h2", { style: "margin:6px 0 6px" }, [a.title || "Lage"]));
      if (a.summary) lage.appendChild(h("p", { class: "lv-sum" }, [a.summary]));
    } else lage.appendChild(h("p", {}, [d.running ? "Die KI liest gerade die Meldungen der letzten Tage und bündelt sie zu Ereignissen. Das dauert etwa eine Minute." :
      d.ai ? "Noch keine Analyse vorhanden." : "Für die Analyse brauchst du einen KI-Anbieter mit Schlüssel in den Add-on-Einstellungen (Gemini und Groq haben ein kostenloses Kontingent). Kurs und Schlagzeilen siehst du trotzdem."]));
    if (d.error && !d.running) lage.appendChild(h("p", { class: "note" }, ["Letzte Analyse hat nicht geklappt: " + d.error + (/[.!?]$/.test(d.error) ? "" : ".") + " Der nächste Versuch startet frühestens nach einer halben Stunde oder mit „Neu analysieren“."]));
    wrap.appendChild(lage);

    // Diagramm mit Ereignissen
    var cardC = h("section", { class: "card" });
    cardC.appendChild(h("div", { class: "row", style: "justify-content:space-between;margin:0 0 6px" }, [h("h2", { style: "margin:0" }, ["Kurs mit den Ereignissen"]),
      BN.ui.tabs(["24h", "7d", "30d"].map(function (k) { return { id: k, label: RANGE_LBL[k] }; }), function (k) { LV.range = k; LV.zoom = null; BN.store.set("live:range", k); redraw(); }, rng)]));
    if (zm) cardC.appendChild(h("div", { class: "row lv-zoom", style: "margin:0 0 6px" }, [
      h("span", {}, ["Ausschnitt " + whenTxt(new Date(zm.a).toISOString()) + " bis " + whenTxt(new Date(zm.b).toISOString())]),
      h("button", { class: "btn ghost", type: "button", onclick: function () { LV.zoom = null; redraw(); } }, ["Zoom zurücksetzen"])]));
    if (pts.length > 2) {
      var ys = function (t) { var best = pts[0][1]; for (var i = 0; i < pts.length; i++) { if (pts[i][0] <= t) best = pts[i][1]; else break; } return best * fx; };
      var marks = byTime.filter(function (e) { return Date.parse(e.time) >= pts[0][0] && Date.parse(e.time) <= pts[pts.length - 1][0] + 36e5; }).map(function (e) { return { x: Date.parse(e.time), y: ys(Date.parse(e.time)), e: e }; });
      var span = pts[pts.length - 1][0] - pts[0][0];
      var tick = function (v) { var dd = new Date(v); return span <= 2 * 864e5 ? dd.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) : dd.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" }); };
      var numbers = { id: "lvnums", afterDatasetsDraw: function (ch) {
        var meta = ch.getDatasetMeta(1), ctx = ch.ctx; if (!meta || meta.hidden) return;
        ctx.save(); ctx.font = "600 11px Inter, system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        meta.data.forEach(function (p, i) { var m = marks[i]; if (!m) return; ctx.fillStyle = m.e.kind === "randnotiz" ? getComputedStyle(document.documentElement).getPropertyValue("--ink").trim() || "#888" : "#fff"; ctx.fillText(String(m.e.n), p.x, p.y); });
        ctx.restore();
      } };
      var dz = BN.ui.dragZoom(function (x1, x2) { LV.zoom = { rng: rng, a: x1, b: x2 }; setTimeout(redraw, 0); },
        { label: function (x1, x2) { var p1 = ys(x1), p2 = ys(x2); return p1 ? signPct(p2 / p1 - 1) + " · " + tick(x1) + " – " + tick(x2) : ""; } });
      var tipFor = function (tt) {
        var it = (tt.dataPoints || [])[0]; if (!it) return null;
        if (it.datasetIndex !== 1) { // Punkt eines Ereignisses in Fingernähe hat Vorrang vor der Kurslinie
          var best = null, bd = 18; (tt.chart.getDatasetMeta(1).data || []).forEach(function (pt, i) { var dd = Math.hypot(pt.x - tt.caretX, pt.y - tt.caretY); if (dd < bd) { bd = dd; best = i; } });
          if (best != null) it = { datasetIndex: 1, dataIndex: best };
        }
        if (it.datasetIndex !== 1) return h("div", {}, [h("small", {}, [whenTxt(new Date(it.parsed.x).toISOString())]), h("b", {}, ["Kurs: " + F().money(it.parsed.y)])]);
        var e = marks[it.dataIndex].e, img = (e.sources || []).map(function (x) { return x.img; }).filter(Boolean)[0];
        return h("div", {}, [img ? h("img", { src: img, alt: "", loading: "lazy", referrerpolicy: "no-referrer", onerror: function () { this.remove(); } }) : null,
          h("small", {}, [e.n + " · " + whenTxt(e.time) + " · " + (e.topic || "Ereignis")]), h("b", {}, [e.title]),
          h("small", { class: "lv-dir " + dirTone(e.dir) }, [e.dir + ", Einfluss " + e.impact]),
          e.text ? h("p", {}, [e.text.length > 200 ? e.text.slice(0, 197) + " …" : e.text]) : null]);
      };
      cardC.appendChild(BN.ui.chart({
        type: "line",
        data: { datasets: [
          { label: "Kurs", data: pts.map(function (p) { return { x: p[0], y: p[1] * fx }; }), borderColor: BN.ui.col("btc"), borderWidth: 2, pointRadius: 0, fill: false, tension: 0.15 },
          { label: "Ereignisse", type: "scatter", data: marks, pointRadius: marks.map(function (m) { return m.e.kind === "randnotiz" ? 9.5 : 11; }), pointHoverRadius: marks.map(function (m) { return m.e.kind === "randnotiz" ? 10 : 13; }),
            backgroundColor: marks.map(function (m) { return m.e.kind === "randnotiz" ? "transparent" : BN.ui.col(dirTone(m.e.dir)); }), borderColor: marks.map(function (m) { return BN.ui.col(dirTone(m.e.dir)); }), borderWidth: 2 }
        ] },
        plugins: [numbers, dz],
        options: { parsing: false, interaction: { mode: "nearest", intersect: false },
          onClick: function (ev, els) { if (dz.justDragged()) return; var el2 = els && els.find(function (x) { return x.datasetIndex === 1; }); if (!el2) return; var m = marks[el2.index]; var li = document.getElementById("lv-ev-" + m.e.n); if (li) { li.scrollIntoView({ behavior: "smooth", block: "center" }); li.classList.add("hl"); setTimeout(function () { li.classList.remove("hl"); }, 1600); } },
          plugins: { legend: { display: false }, tooltip: { enabled: false, external: BN.ui.htmlTip(tipFor) } },
          scales: { x: { type: "linear", min: zm ? Math.max(zm.a, pts[0][0]) : pts[0][0], max: zm ? Math.min(zm.b, pts[pts.length - 1][0]) : pts[pts.length - 1][0], ticks: { callback: tick, maxTicksLimit: 8, maxRotation: 0 } }, y: { ticks: { callback: function (v) { return this.max - this.min < 12000 ? F().money(v) : F().short(v); } } } } }
      }, 300));
      cardC.appendChild(h("p", { class: "mut sm" }, ["Bereich im Diagramm aufziehen, um hineinzuzoomen; darunter stehen dann nur die Ereignisse aus diesem Zeitraum. Auf eine Nummer tippen, um zum Ereignis zu springen. Gefüllt: Ereignis, Ring: Randnotiz. Rot belastend, grün stützend, grau neutral."]));
    } else cardC.appendChild(h("p", { class: "mut" }, ["Kursverlauf gerade nicht abrufbar."]));
    wrap.appendChild(cardC);

    // Kennzahlen
    var f = force(evs.filter(function (e) { return pts.length && Date.parse(e.time) >= pts[0][0] && inZoom(e); })), X = TC().newsContext(BN.state.cur);
    var chg = pts.length > 1 ? pts[pts.length - 1][1] / pts[0][1] - 1 : null;
    wrap.appendChild(BN.ui.kpis([
      { label: "Kurs", value: pts.length ? F().money(pts[pts.length - 1][1] * fx) : "–", sub: "Binance, " + (pts.length ? timeAgo(new Date(pts[pts.length - 1][0]).toISOString()) : "") },
      { label: "Veränderung " + (zm ? "im Ausschnitt" : RANGE_LBL[rng]), value: signPct(chg), sub: pts.length ? "von " + F().money(pts[0][1] * fx) : "", tone: chg > 0 ? "good" : chg < 0 ? "bad" : null },
      { label: "Stimmung", value: X.fng == null ? "–" : X.fng + " · " + X.fngLabel, sub: "Fear & Greed" },
      { label: "Kräfteverhältnis", value: f ? F().num(Math.round(Math.max(f.bad, f.good) * 100)) + " % " + (f.bad >= f.good ? "belastend" : "stützend") : "–", sub: f ? "gewichtet nach Einfluss der Ereignisse" : "noch keine Ereignisse", tone: f ? (f.bad > f.good ? "bad" : f.good > f.bad ? "good" : null) : null }
    ]));

    // Frag den Chart
    if (d.ai) {
      var q = h("input", { type: "text", placeholder: "z. B. Warum ist der Kurs am Dienstag gefallen?", "aria-label": "Frage an den Chart", style: "flex:1 1 280px", value: LV.ask && LV.ask.q || "" });
      var out = h("p", { class: "nw-out", "aria-live": "polite" }, [LV.ask && LV.ask.a || ""]);
      var go = h("button", { class: "btn pri", type: "button" }, ["Fragen"]);
      var ask = function (txt) {
        if (!txt.trim()) return; go.disabled = true; out.className = "nw-out wait"; out.textContent = aiName() + " denkt nach …";
        fetch("api/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ q: txt, range: rng }) }).then(function (r) { return r.json(); })
          .then(function (j) { out.className = "nw-out"; out.textContent = j.error ? "Das hat nicht geklappt: " + j.error : (j.text || "Keine Antwort."); LV.ask = { q: txt, a: out.textContent }; },
            function () { out.className = "nw-out"; out.textContent = "Das Add-on ist gerade nicht erreichbar."; })
          .then(function () { go.disabled = false; });
      };
      go.onclick = function () { ask(q.value); };
      q.onkeydown = function (e) { if (e.key === "Enter") ask(q.value); };
      wrap.appendChild(h("section", { class: "card nw-ai" }, [h("h2", {}, ["Frag den Chart"]),
        h("div", { class: "row", style: "margin:0" }, [q, go]),
        h("div", { class: "chips", style: "margin-top:8px" }, ["Warum hat sich der Kurs so bewegt?", "Was war das wichtigste Ereignis?", "Was belastet gerade am meisten?"].map(function (s) {
          return h("button", { class: "chip", type: "button", onclick: function () { q.value = s; ask(s); } }, [s]); })),
        out, h("p", { class: "mut sm" }, ["Antwort von " + aiName() + " nur aus Kurs und Ereignissen des gewählten Zeitraums. Keine Prognose, keine Anlageberatung."])]));
    }

    // Zeitleiste
    var tl = h("section", { class: "card" }, [h("h2", {}, ["Was den Kurs bewegt hat"])]);
    tl.appendChild(h("div", { class: "row", style: "margin:0 0 8px" }, [
      BN.ui.tabs([{ id: "all", label: "Alle" }, { id: "important", label: "Nur wichtige" }], function (v) { LV.filter = v; BN.store.set("live:filter", v); redraw(); }, LV.filter),
      BN.ui.tabs([{ id: "time", label: "Nach Uhrzeit" }, { id: "impact", label: "Nach Einfluss" }], function (v) { LV.sort = v; BN.store.set("live:sort", v); redraw(); }, LV.sort)]));
    if (a) {
      var nE = evs.filter(function (e) { return e.kind !== "randnotiz"; }).length;
      tl.appendChild(h("p", { class: "mut sm" }, ["Die KI hat bei der letzten Analyse " + a.read + " Meldungen aus " + a.sources + " Quellen gelesen. Im Zeitraum stehen " + nE + " Ereignisse und " + (evs.length - nE) + " Randnotizen; Unwichtiges und Doppeltes lässt sie weg."]));
    }
    var list = evs.filter(inZoom).filter(function (e) { return LV.filter !== "important" || (e.kind !== "randnotiz" && e.impact !== "niedrig"); }).slice();
    if (LV.sort === "impact") list.sort(function (x, y) { return (IMPACT[y.impact] || 0) - (IMPACT[x.impact] || 0) || (x.time < y.time ? 1 : -1); });
    var ul = h("ol", { class: "lv-tl" });
    if (pts.length && LV.sort === "time") ul.appendChild(h("li", { class: "now" }, [h("div", { class: "lv-time" }, [zm ? "Ausschnitt" : "Jetzt"]), h("div", {}, [h("b", {}, [F().money(pts[pts.length - 1][1] * fx) + ", " + signPct(chg) + (zm ? " im Ausschnitt" : " in " + RANGE_LBL[rng])]), a && a.summary ? h("p", {}, [a.summary]) : null])]));
    list.forEach(function (e) {
      var r = e.reaction, rx = r ? (Math.abs(r.pct) < 0.003 ? "Ohne messbare Kursreaktion" : signPct(r.pct) + " in " + r.hours + " Std.") : "";
      ul.appendChild(h("li", { id: "lv-ev-" + e.n, class: (e.kind === "randnotiz" ? "small " : "") + dirTone(e.dir) }, [
        h("div", { class: "lv-time" }, [whenTxt(e.time)]),
        h("div", {}, [
          h("div", { class: "lv-head" }, [h("span", { class: "lv-n " + dirTone(e.dir) + (e.kind === "randnotiz" ? " ring" : "") }, [String(e.n)]), e.kind === "randnotiz" ? h("span", { class: "lv-tag" }, ["Randnotiz"]) : h("span", { class: "lv-tag" }, [e.topic || "Ereignis"]), h("b", {}, [e.title])]),
          e.text ? h("p", {}, [e.text]) : null,
          h("div", { class: "lv-meta" }, [h("span", { class: "lv-dir " + dirTone(e.dir) }, [e.dir]), "Einfluss " + e.impact, rx ? rx : null].filter(Boolean).map(function (x) { return typeof x === "string" ? h("span", {}, [x]) : x; })
            .concat((e.sources || []).map(function (s) { return h("a", { href: s.link, target: "_blank", rel: "noopener noreferrer", title: s.title }, [s.source + " ↗"]); })))
        ])]));
    });
    if (!list.length) ul.appendChild(h("li", { class: "none" }, [h("div", {}, [h("p", { class: "mut" }, [d.running ? "Ereignisse erscheinen, sobald die Analyse fertig ist." : "Keine Ereignisse in diesem Zeitraum. Das Archiv wächst ab der Installation: Ältere Zeiträume füllen sich mit der Zeit."])])]));
    tl.appendChild(ul);
    wrap.appendChild(tl);

    // Archiv: Chronik seit 2020 + gesammelte Ereignisse der Live-Analyse
    var arcBox = h("details", { class: "card" }, [h("summary", { style: "cursor:pointer" }, [h("b", {}, ["Archiv seit 2020"]),
      h("span", { class: "mut" }, [" " + (BN.CHRONIK || []).length + " große Ereignisse der Chronik" + (d.archive ? " und " + d.archive + " Ereignisse der Live-Analyse" : "")])])]);
    arcBox.addEventListener("toggle", function () {
      if (!arcBox.open || arcBox.dataset.done) return; arcBox.dataset.done = "1";
      var body = h("div", {}, [h("p", { class: "mut" }, ["Lade …"])]); arcBox.appendChild(body);
      var done = function (live) { var re = function () { var y = window.scrollY; body.innerHTML = ""; body.appendChild(archiveView(live, re)); window.scrollTo(0, y); }; re(); };
      fetch("api/live/archive").then(function (r) { return r.json(); }).then(function (j) { done(j.events || []); }, function () { done([]); });
    });
    wrap.appendChild(arcBox);
    return wrap;
  }

  function render(el) {
    injectCss();
    BN.onChange(function () { if (el.isConnected) draw(); });
    var ctl = null;
    function draw() {
      BN.ui.clearCharts(); el.innerHTML = "";
      var c = BN.state.cur, X = TC().newsContext(c), m = BN.model, fx = X.fx;
      el.appendChild(h("header", { class: "phead" }, [
        h("div", { class: "crumb" }, ["Analyse / Live-News"]), h("h1", {}, ["Live-News"]),
        h("p", { class: "lead" }, ["Wie hat sich der Kurs zuletzt bewegt, wo steht er im Vergleich – und was heißt das? Eine nüchterne Einordnung ohne Prognose."]),
        h("details", { class: "help" }, [h("summary", {}, ["Woher kommen die Zahlen?"]), h("div", { html:
          "<p>Kursbewegung aus der Wochenreihe der App (letzter Punkt = Kurs heute). Jeder Zeitraum vergleicht mit dem Datenpunkt, der dem Zieltag am nächsten liegt; das tatsächliche Vergleichsdatum steht darunter.</p>" +
          "<p>Allzeithoch aus Wochen- und Halbmonatswerten – das Tageshoch kann etwas höher gewesen sein. Power-Law-Korridor: unteres Band " + BN.model.floorTxt() + ", oberes Band 4× Fair Value. Fear &amp; Greed: Wochenwert (alternative.me).</p>" +
          "<p>Die KI-Einordnung entsteht ausschließlich aus diesen Zahlen" + (addonOn() ? " und den Überschriften der Schlagzeilen" : "") + ". Sie enthält keine Prognose und keine Empfehlung.</p>" +
          (addonOn() ? "<p>Schlagzeilen: offene RSS-Feeds von Bitcoin Magazine, Cointelegraph, BTC-ECHO, Decrypt, CoinDesk, The Block, Blockworks, CryptoSlate und Bitcoinist (bei den allgemeinen Seiten nur Meldungen mit Bitcoin-Bezug). Das Add-on holt sie höchstens alle 15 Minuten neu.</p><p>Live-Analyse: Höchstens einmal pro Stunde liest die KI die Meldungen der letzten sieben Tage und bündelt sie zu Ereignissen mit Richtung (belastend, stützend, neutral) und Einfluss. Die Kursreaktion ist die Veränderung in den 12 Stunden nach dem Ereignis (Binance, Euro). Das Kräfteverhältnis gewichtet hohen Einfluss dreifach, mittleren doppelt. Ereignisse landen dauerhaft im Archiv.</p>" : "") }) ])
      ]));
      el.appendChild(h("p", { class: "mut sm" }, [(X.live ? "Live-Kurs, " : "Snapshot vom ") + deDate(X.date) + " · Kurs " + F().money(X.spot)]));
      if (liveOn()) { el.appendChild(liveSection(draw)); el.appendChild(h("h2", { style: "margin-top:28px" }, ["Einordnung in Zahlen und Schlagzeilen"])); }

      // Kursbewegung
      var mv = X.moves, list = TC().SPANS.map(function (s) { return mv[s.id]; }).filter(Boolean);
      el.appendChild(BN.ui.kpis(list.map(function (x) {
        var sub = "seit " + deDate(x.fromDate) + " (" + F().num(x.spanDays) + (x.spanDays === 1 ? " Tag)" : " Tage)");
        if (!x.exact) sub += " – nur Wochenwert, kein echter " + x.label + "-Wert";
        return { label: x.label, value: signPct(x.pct), sub: sub, tone: x.pct > 0 ? "good" : x.pct < 0 ? "bad" : "neutral" };
      })));
      if (!X.live && mv.d1) el.appendChild(h("p", { class: "mut sm" }, ["Snapshot: Die Datenreihe besteht aus Wochenwerten. Der 24-h-Wert vergleicht mit dem letzten Punkt davor (" + deDate(mv.d1.fromDate) + ", " +
        (mv.d1.exact ? "hier zufällig nur einen Tag zurück) – trotzdem kein exakter Tagesvergleich." : F().num(mv.d1.spanDays) + " Tage zurück) – das ist in Wahrheit die Veränderung zur Vorwoche.") + " Genaue Tageswerte kommen mit dem Live-Modus."]));

      // Kontext
      var k = X.corridor, a = X.ath, pos = Math.max(0, Math.min(1, k.band));
      el.appendChild(h("section", { class: "card" }, [h("h2", {}, ["Einordnung in Zahlen"]), h("div", { class: "nw-ctx" }, [
        h("div", {}, [h("h3", {}, ["Abstand zum Allzeithoch"]), h("div", { class: "big" }, [signPct(a.drawdown)]),
          h("p", { class: "mut sm" }, ["Hoch: " + F().money(a.usd * fx) + " am " + deDate(a.date) + " (" + F().num(a.daysSince) + " Tage her)" + (c !== "USD" ? "; in " + c + " zum heutigen Wechselkurs." : ".")])]),
        h("div", {}, [h("h3", {}, ["Power-Law-Korridor"]), h("div", { class: "big" }, [F().num(k.mult, 2) + "× Fair Value"]),
          h("div", { class: "nw-bar", role: "img", "aria-label": "Position im Korridor: " + F().num(k.mult, 2) + "-fach Fair Value" }, [h("i", { style: "left:" + (pos * 100).toFixed(1) + "%" })]),
          h("div", { class: "nw-ticks" }, [h("span", {}, ["Boden " + m.floorTxt()]), h("span", {}, ["Fair 1×"]), h("span", {}, ["4×"])]),
          h("p", { class: "mut sm" }, ["Zone „" + k.zone + "“ · Fair heute " + F().money(k.fairUSD * fx) + (k.mult < m.PL.floor ? " · Kurs liegt unter dem unteren Band (" + F().money(k.floorUSD * fx) + ")" : "") +
            (k.percentile == null ? "" : k.percentile === 0 ? " · relativ zum Fair Value lag er seit 2011 in keiner Woche tiefer" : " · relativ zum Fair Value lag er in " + F().num(k.percentile * 100) + " % der Wochen seit 2011 tiefer")])]),
        h("div", {}, [h("h3", {}, ["Fear & Greed"]), h("div", { class: "big" }, [X.fng == null ? "–" : X.fng + " · " + X.fngLabel]),
          X.fng == null ? null : h("div", { class: "nw-bar", role: "img", "aria-label": "Fear and Greed " + X.fng + " von 100", style: "background:linear-gradient(90deg,var(--bad),var(--warn) 50%,var(--good))" }, [h("i", { style: "left:" + X.fng + "%" })]),
          h("div", { class: "nw-ticks" }, [h("span", {}, ["0 Angst"]), h("span", {}, ["100 Gier"])])])
      ])]));

      // Kursverlauf 12 Monate
      var w = BN.market.weekly(), td = m.todayDay(), pts = w.filter(function (r) { return r.day >= td - 372; });
      if (pts.length > 2) el.appendChild(h("section", { class: "card" }, [h("h2", {}, ["Letzte 12 Monate"]), BN.ui.chart({
        type: "line",
        data: { labels: pts.map(function (r) { return deDate(TC().dateOf(r.day)); }), datasets: [
          { label: "Kurs", data: pts.map(function (r) { return r.usd * fx; }), borderColor: BN.ui.col("btc"), borderWidth: 2, pointRadius: 0, fill: false },
          { label: "Fair Value", data: pts.map(function (r) { return m.fairUSD(r.day) * fx; }), borderColor: BN.ui.col("blue"), borderWidth: 1.4, borderDash: [5, 4], pointRadius: 0 },
          { label: "Unteres Band", data: pts.map(function (r) { return m.fairUSD(r.day) * m.PL.floor * fx; }), borderColor: BN.ui.col("good"), borderWidth: 1.2, borderDash: [3, 3], pointRadius: 0 }
        ] },
        options: { scales: { x: { ticks: { maxTicksLimit: 6, maxRotation: 0 } }, y: { ticks: { callback: function (v) { return F().short(v); } } } },
          plugins: { tooltip: { callbacks: { label: function (cc) { return cc.dataset.label + ": " + F().money(cc.parsed.y); } } } } }
      }, 240)]));

      if (addonOn()) el.appendChild(headCard());
      el.appendChild(aiCard(X));
      el.appendChild(h("p", { class: "disc" }, ["Einordnung, keine Prognose. Keine Anlage-, Steuer- oder Rechtsberatung."]));
    }

    function headCard() {
      var box = h("section", { class: "card" }, [h("h2", {}, ["Schlagzeilen"])]);
      var list = h("ul", { class: "nw-hl" }), info = h("p", { class: "mut sm" }, ["Lade Schlagzeilen …"]);
      var more = h("button", { class: "btn ghost", type: "button", style: "display:none" }, ["Mehr anzeigen"]);
      var reload = h("button", { class: "btn ghost", type: "button" }, ["Neu laden"]);
      var limit = 8;
      box.appendChild(info); box.appendChild(list); box.appendChild(h("div", { class: "row" }, [more, reload]));
      function show(d) {
        list.innerHTML = "";
        var it = d && d.items ? d.items : [];
        it.slice(0, limit).forEach(function (x) {
          list.appendChild(h("li", {}, [h("a", { href: x.link, target: "_blank", rel: "noopener noreferrer" }, [x.title]),
            h("small", {}, [x.source + (x.date ? " · " + timeAgo(x.date) : "")])]));
        });
        more.style.display = it.length > limit ? "" : "none";
        var err = d && d.errors && d.errors.length ? " Gerade nicht erreichbar: " + d.errors.join(", ") + "." : "";
        info.textContent = it.length ? "Überschriften aus offenen Feeds, neueste zuerst. Links öffnen die Originalseite." + err
          : "Gerade keine Schlagzeilen abrufbar." + err;
      }
      more.onclick = function () { limit += 12; show(heads); };
      reload.onclick = function () { reload.disabled = true; info.textContent = "Lade Schlagzeilen …"; loadHeadlines(true).then(function (d) { show(d); reload.disabled = false; }); };
      loadHeadlines(false).then(function (d) { if (box.isConnected) show(d); });
      return box;
    }

    function aiCard(X) {
      var prompt = fullPrompt(X);
      var box = h("section", { class: "card nw-ai" }, [h("h2", {}, ["Einordnung"])]);
      var out = h("p", { class: "nw-out", "aria-live": "polite" }), status = h("p", { class: "mut sm" });
      var btn = h("button", { class: "btn pri", type: "button", onclick: run }, ["Einordnung schreiben lassen"]);
      var stop = h("button", { class: "btn ghost", type: "button", style: "display:none", onclick: function () { if (ctl) ctl.abort(); } }, ["Abbrechen"]);
      var copy = h("button", { class: "btn ghost", type: "button", onclick: function () { BN.ui.copyText(prompt); } }, ["Anfrage kopieren"]);
      var row = h("div", { class: "row" }, [btn, stop]);
      box.appendChild(row); box.appendChild(out); box.appendChild(status);
      var pre = h("pre", {}, [prompt]);
      box.appendChild(h("details", { class: "nw-prompt" }, [h("summary", {}, ["Was an " + aiName() + " geht"]), pre, copy]));
      if (addonOn()) loadHeadlines(false).then(function () { prompt = fullPrompt(X); pre.textContent = prompt; });

      function fallback(reason) {
        btn.style.display = "none"; stop.style.display = "none";
        out.className = "nw-out"; out.textContent = "";
        status.textContent = "";
        box.insertBefore(h("div", { class: "note" }, [
          h("p", { style: "margin:0 0 6px" }, [reason || "Die KI-Einordnung gibt es hier noch nicht."]),
          h("p", { style: "margin:0" }, [reason ? "Lade die Seite neu, wenn du den Zugriff doch erlauben möchtest. Alle Zahlen oben gelten trotzdem; mit „Anfrage kopieren“ kannst du sie auch selbst in einen Chat mit Claude einfügen."
            : (addonOn() ? "Im Home-Assistant-Add-on: wähle in den Add-on-Einstellungen einen KI-Anbieter (Gemini und Groq haben ein kostenloses Kontingent) und trag den Schlüssel ein, dann entsteht die Einordnung hier." : "Sie funktioniert, wenn du Stackwise als Claude-Artifact öffnest oder im Home-Assistant-Add-on einen eigenen API-Schlüssel hinterlegst.") + " Alle Zahlen oben gelten trotzdem; mit „Anfrage kopieren“ kannst du sie auch selbst in einen KI-Chat einfügen."])
        ]), row);
      }
      if (lastAnswer && lastAnswer.prompt === prompt) { out.textContent = lastAnswer.text; status.textContent = "Von " + aiName() + " aus den " + (heads && heads.items && heads.items.length ? "Zahlen und Schlagzeilen" : "Zahlen") + " oben geschrieben – keine Prognose, keine Anlageberatung."; btn.textContent = "Neu schreiben lassen"; }
      if (!hasClaude()) { fallback(); return box; }
      // im Hintergrund prüfen, ob „sample“ hier läuft (kann dauern)
      getSample().then(function (s) { if (!s && box.isConnected) fallback(); });
      if (sampleState === "denied") fallback("Du hast den Zugriff auf Claude für diese Seite nicht erlaubt.");

      function restore(e) { out.textContent = e && e.text ? e.text : lastAnswer && lastAnswer.prompt === prompt ? lastAnswer.text : ""; }
      function run() {
        if (Date.now() < backoffUntil) { status.textContent = "Gerade zu viele Anfragen – bitte in einer Minute noch einmal."; return; }
        btn.disabled = true; out.className = "nw-out wait"; out.textContent = "Verbinde mit " + aiName() + " …"; status.textContent = "";
        getSample().then(function (sample) {
          if (!sample) { btn.disabled = false; fallback(); return; }
          ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
          stop.style.display = "";
          var opts = { modelTier: "default", onText: function (e) { if (!box.isConnected) { if (ctl) ctl.abort(); return; } var t = e && e.text ? e.text : ""; if (!t) return; out.className = /^Thinking/.test(t) ? "nw-out wait" : "nw-out"; out.textContent = /^Thinking/.test(t) ? aiName() + " denkt nach …" : t; } };
          if (ctl) opts.signal = ctl.signal;
          return Promise.resolve().then(function () { return sample(prompt, opts); }).then(function (r) {
            var text = (r && r.text ? r.text : out.textContent || "").trim();
            out.className = "nw-out"; out.textContent = text || aiName() + " hat keinen Text geliefert.";
            if (text) lastAnswer = { prompt: prompt, text: text };
            status.textContent = "Von " + aiName() + " aus den " + (heads && heads.items && heads.items.length ? "Zahlen und Schlagzeilen" : "Zahlen") + " oben geschrieben – keine Prognose, keine Anlageberatung." + (r && r.truncated ? " (Antwort gekürzt)" : "");
            btn.textContent = "Neu schreiben lassen";
          });
        }).catch(function (e) {
          var code = e && e.code, aborted = e && (e.name === "AbortError" || code === "aborted");
          if (code === "not_granted") { sampleState = "denied"; if (box.isConnected) fallback("Du hast den Zugriff auf Claude für diese Seite nicht erlaubt."); return; }
          out.className = "nw-out";
          if (aborted) { restore(e); status.textContent = "Abgebrochen."; }
          else if (code === "rate_limited") { backoffUntil = Date.now() + 60000; restore(e); status.textContent = "Gerade zu viele Anfragen – bitte in einer Minute noch einmal."; }
          else { restore(e); status.textContent = "Die Einordnung hat nicht geklappt" + (e && e.message ? " (" + e.message + ")" : "") + ". Die Zahlen oben gelten trotzdem."; }
        }).then(function () { btn.disabled = false; stop.style.display = "none"; ctl = null; });
      }
      return box;
    }
    draw();
  }

  BN.page("news", { title: "Live-News", group: "Analyse", render: render });
})(typeof window !== "undefined" ? window : globalThis);
