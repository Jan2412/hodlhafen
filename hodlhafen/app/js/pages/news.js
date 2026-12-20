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
  function signPct(v, d) { return v == null || !isFinite(v) ? "–" : (v >= 0 ? "+" : "−") + F().num(Math.abs(v) * 100, d == null ? 1 : d) + " %"; }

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
          "<p>Allzeithoch aus Wochen- und Halbmonatswerten – das Tageshoch kann etwas höher gewesen sein. Power-Law-Korridor: unteres Band 0,35×, oberes Band 4× Fair Value. Fear &amp; Greed: Wochenwert (alternative.me).</p>" +
          "<p>Die KI-Einordnung entsteht ausschließlich aus diesen Zahlen" + (addonOn() ? " und den Überschriften der Schlagzeilen" : "") + ". Sie enthält keine Prognose und keine Empfehlung.</p>" +
          (addonOn() ? "<p>Schlagzeilen: offene RSS-Feeds von Bitcoin Magazine, Cointelegraph, BTC-ECHO und Decrypt (bei den allgemeinen Seiten nur Meldungen mit Bitcoin-Bezug). Das Add-on holt sie höchstens alle 15 Minuten neu.</p>" : "") }) ])
      ]));
      el.appendChild(h("p", { class: "mut sm" }, [(X.live ? "Live-Kurs, " : "Snapshot vom ") + deDate(X.date) + " · Kurs " + F().money(X.spot)]));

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
          h("div", { class: "nw-ticks" }, [h("span", {}, ["Boden 0,35×"]), h("span", {}, ["Fair 1×"]), h("span", {}, ["4×"])]),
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
            : (addonOn() ? "Im Home-Assistant-Add-on: wähle in den Add-on-Einstellungen einen KI-Anbieter (Gemini und Groq haben ein kostenloses Kontingent) und trag den Schlüssel ein, dann entsteht die Einordnung hier." : "Sie funktioniert, wenn du Hodlhafen als Claude-Artifact öffnest oder im Home-Assistant-Add-on einen eigenen API-Schlüssel hinterlegst.") + " Alle Zahlen oben gelten trotzdem; mit „Anfrage kopieren“ kannst du sie auch selbst in einen KI-Chat einfügen."])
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
