/* Soll-Ist-Vergleich: Liegt dein Bitcoin-Bestand im Plan? Soll aus gespeichertem Plan (BN.plantarget), Ist aus Bitcoin-Käufe oder Monatseinträgen. */
(function (root) {
  var BN = root.BN = root.BN || {};
  if (!BN.page || typeof document === "undefined") return;

  var CSS = [
    ".pc-pick{display:flex;flex-wrap:wrap;gap:14px;align-items:end;background:var(--bg2);border-radius:var(--r);padding:12px 14px;margin:4px 0 8px}",
    ".pc-pick .fld{min-width:min(240px,100%)}.pc-pick select,.pc-pick input{min-width:0;width:100%}",
    ".pc-demo{background:light-dark(#fff5d6,#2c2508);border-left:4px solid var(--btc);padding:10px 14px;border-radius:8px;margin:8px 0}",
    ".pc-demo b{display:block;margin-bottom:2px}.pc-demo .chips{margin:8px 0 0}",
    ".pc-top{display:grid;grid-template-columns:minmax(220px,300px) minmax(0,1fr);gap:18px;align-items:center}",
    "@media(max-width:760px){.pc-top{grid-template-columns:minmax(0,1fr)}}",
    ".pc-gauge{text-align:center}.pc-gauge svg{width:100%;max-width:280px;height:auto;display:block;margin:0 auto}",
    ".pc-gauge .pc-gv{font:500 34px/1 Spectral,serif;margin-top:-4px}.pc-gauge .pc-gl{font-weight:600;margin-top:4px}",
    ".pc-why{font-size:16px;max-width:75ch;line-height:1.55}.pc-why li{margin:4px 0}",
    ".pc-entries{list-style:none;padding:0;margin:8px 0}.pc-entries li{display:flex;gap:10px;align-items:center;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--line)}",
    ".pc-add{display:flex;flex-wrap:wrap;gap:8px;align-items:end}.pc-add .fld{max-width:200px}",
    "table.data.pc-rep td{white-space:normal}table.data.pc-rep td:last-child{text-align:right}",
    ".pc-ok{color:var(--good);font-weight:600}.pc-no{color:var(--bad);font-weight:600}"
  ].join("\n");
  function injectCss() { if (document.getElementById("pc-css")) return; var s = document.createElement("style"); s.id = "pc-css"; s.textContent = CSS; document.head.appendChild(s); }

  var h = function () { return BN.ui.h.apply(null, arguments); };
  var F = function () { return BN.fmt; };
  var P = function () { return BN.plantarget; };
  var MON = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];
  var MONL = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
  function mShort(k) { return MON[+k.slice(5, 7) - 1] + " " + k.slice(2, 4); }
  function mLong(k) { return MONL[+k.slice(5, 7) - 1] + " " + k.slice(0, 4); }
  function fmtDate(d) { return d.slice(8, 10) + "." + d.slice(5, 7) + "." + d.slice(0, 4); }
  function btcF(v) { return F().btc(v, Math.abs(v) >= 1 ? 4 : 6); }
  function sbtc(v) { return (v > 0 ? "+" : v < 0 ? "−" : "±") + F().num(Math.abs(v), Math.abs(v) >= 1 ? 4 : 6) + " BTC"; }
  function spct(v) { return (v > 0 ? "+" : v < 0 ? "−" : "±") + F().num(Math.abs(v) * 100, 1) + "\u00a0%"; }
  var STAT = {
    ahead: { t: "Vor dem Plan", tone: "good" }, ontrack: { t: "Im Plan", tone: "good" }, behind: { t: "Etwas hinter dem Plan", tone: "warn" }, far: { t: "Deutlich hinter dem Plan", tone: "bad" }, none: { t: "Noch keine Daten", tone: "neutral" }
  };

  /* Tacho −20 % … +20 % (SVG) */
  function gauge(pct, st) {
    var cx = 110, cy = 114, r = 86, NS = "http://www.w3.org/2000/svg";
    var pt = function (p, rr) { var a = Math.PI * (1 - (Math.max(-0.2, Math.min(0.2, p)) + 0.2) / 0.4); return [cx + rr * Math.cos(a), cy - rr * Math.sin(a)]; };
    var arc = function (a, b, color) { var s = pt(a, r), e = pt(b, r); return '<path d="M' + s[0].toFixed(1) + " " + s[1].toFixed(1) + " A" + r + " " + r + " 0 0 1 " + e[0].toFixed(1) + " " + e[1].toFixed(1) + '" stroke="' + color + '" stroke-width="16" fill="none"/>'; };
    var ang = P().gaugeAngle(pct), tip = pt(pct, r - 20);
    var ink = BN.ui.css("--ink"), mut = BN.ui.css("--mut");
    var svg = '<svg xmlns="' + NS + '" viewBox="0 0 220 136" role="img" aria-label="Abweichung ' + spct(pct) + ' (Skala −20 % bis +20 %)">' +
      arc(-0.2, -0.1, BN.ui.col("bad")) + arc(-0.1, -0.03, BN.ui.col("warn")) + arc(-0.03, 0.2, BN.ui.col("good")) +
      '<line x1="' + cx + '" y1="' + cy + '" x2="' + tip[0].toFixed(1) + '" y2="' + tip[1].toFixed(1) + '" stroke="' + ink + '" stroke-width="4" stroke-linecap="round"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="7" fill="' + ink + '"/>' +
      '<text x="18" y="133" font-size="11" fill="' + mut + '" text-anchor="middle">−20 %</text><text x="' + cx + '" y="12" font-size="11" fill="' + mut + '" text-anchor="middle">0</text><text x="202" y="133" font-size="11" fill="' + mut + '" text-anchor="middle">+20 %</text></svg>';
    return h("div", { class: "pc-gauge", "data-angle": String(Math.round(ang)) }, [h("div", { html: svg }), h("div", { class: "pc-gv c-" + STAT[st].tone }, [spct(pct)]), h("div", { class: "pc-gl" }, [STAT[st].t])]);
  }

  function render(el) {
    injectCss();
    BN.onChange(function () { if (el.isConnected) draw(); });

    function allPlans() { return ["dca", "fire", "haushalt", "entnahme", "bbd"].reduce(function (a, t) { return a.concat(BN.plans.list(t)); }, []); }

    function draw() {
      BN.ui.clearCharts();
      el.innerHTML = "";
      el.appendChild(head());
      var plans = allPlans(), example = !plans.length;
      var pid = BN.store.get("plancheck:plan", null), plan = example ? P().demo.plan() : (plans.find(function (p) { return p.id === pid; }) || plans[0]);
      var source = example ? "ledger" : BN.store.get("plancheck:source", "ledger");
      var startKey = "plancheck:start:" + plan.id, startOv = example ? null : BN.store.get(startKey, null);
      var txs = BN.ledger.store.txs(), inventedIst = false;
      if (example && !txs.length) { txs = P().demo.txs(); inventedIst = true; }

      if (example) el.appendChild(h("div", { class: "pc-demo", role: "note" }, [h("b", {}, ["Beispiel mit erfundenen Werten"]),
        "Du hast noch keinen Plan gespeichert. Hier siehst du einen ausgedachten Sparplan (150 € im Monat ab Januar 2023, 0,05 BTC Startbestand)" + (inventedIst ? " und erfundene Käufe." : " im Vergleich mit deinen Buchungen.") + " Speichere in einem Rechner deinen eigenen Plan, dann prüft der Soll-Ist-Vergleich ihn hier.",
        h("div", { class: "chips" }, [h("a", { class: "chip", href: "#dca" }, ["Sparplan anlegen"]), h("a", { class: "chip", href: "#fire" }, ["FIRE-Rechner"]), h("a", { class: "chip", href: "#haushalt" }, ["Haushaltsplan"])])]));

      // Auswahl
      var T = P().target(plan, { start: startOv || undefined });
      var pick = h("div", { class: "pc-pick" });
      if (!example) {
        // Zur Wahl stehen nur Pläne des gewählten Rechners. Die Rechner erscheinen, sobald es Pläne aus mehreren gibt
        var ofType = function (t) { return plans.filter(function (p) { return p.type === t; }); };
        var types = Object.keys(P().TYPES).filter(function (t) { return ofType(t).length; });
        if (types.length > 1) {
          var ts = h("select", { id: "pc-type", onchange: function () {   // zuletzt gespeicherter Plan des Rechners
            BN.store.set("plancheck:plan", ofType(ts.value).reduce(function (a, p) { return p.updated > a.updated ? p : a; }).id); draw();
          } }, types.map(function (t) { return h("option", { value: t, selected: t === plan.type }, [P().TYPES[t]]); }));
          pick.appendChild(h("div", { class: "fld" }, [h("label", { for: "pc-type" }, ["Rechner"]), ts]));
        }
        var sel = h("select", { id: "pc-plan", onchange: function () { BN.store.set("plancheck:plan", sel.value); draw(); } }, ofType(plan.type).map(function (p) {
          return h("option", { value: p.id, selected: p.id === plan.id }, [types.length > 1 ? p.name : p.name + " · " + P().TYPES[p.type]]);
        }));
        pick.appendChild(h("div", { class: "fld" }, [h("label", { for: "pc-plan" }, ["Plan"]), sel]));
        var mi = h("input", { type: "month", id: "pc-start", value: T.start, max: P().todayKey(), onchange: function () { if (/^\d{4}-\d{2}$/.test(mi.value)) { BN.store.set(startKey, mi.value); draw(); } } });
        pick.appendChild(h("div", { class: "fld" }, [h("label", { for: "pc-start" }, ["Plan gilt ab"]), mi, startOv ? h("button", { class: "lnk", style: "align-self:start;padding:2px 0", onclick: function () { BN.store.del(startKey); draw(); } }, ["Start aus dem Plan nehmen"]) : null]));
        pick.appendChild(h("div", { class: "fld" }, [h("label", {}, ["Ist-Bestand aus"]), BN.ui.input({ id: "src", type: "seg", label: "Quelle", options: [{ v: "ledger", l: "Bitcoin-Käufe" }, { v: "manual", l: "Monatlich eingetragen" }] }, { src: source }, function (k, v) { BN.store.set("plancheck:source", v); draw(); })]));
        el.appendChild(pick);
        var defStart = P().defaultStart(plan);
        if (!startOv && plan.type === "dca") {
          var I = plan.inputs || {}, own = P().ym(+(I.startYear || BN.model.currentYear() + 1), (+I.startMonth || 1) - 1);
          if (own > P().todayKey()) el.appendChild(h("p", { class: "note" }, ["Dein Plan beginnt erst im " + mLong(own) + ". Damit du ihn schon prüfen kannst, rechnet der Soll-Ist-Vergleich ab " + mLong(defStart) + " (Monat der Speicherung). Den Start kannst du oben ändern."]));
        } else if (!startOv && P().WITHDRAW[plan.type]) el.appendChild(h("p", { class: "mut sm" }, ["Entnahme- und BBD-Pläne rechnen mit ihrem eigenen Bestand (" + btcF(T.startBtc) + "). Der Soll-Ist-Vergleich startet im Monat der Speicherung (" + mLong(defStart) + ") mit diesem Bestand und rechnet deine Käufe und Verkäufe seit dann dazu. So siehst du, ob du mehr entnimmst als geplant."]));
        else if (!startOv && plan.type !== "dca") el.appendChild(h("p", { class: "mut sm" }, ["FIRE- und Haushaltspläne rechnen ab heute. Der Soll-Ist-Vergleich setzt den Start deshalb auf den Monat, in dem du den Plan gespeichert hast (" + mLong(defStart) + "), mit dem Bestand aus dem Plan als Ausgangspunkt."]));
      }
      if (T.warn) el.appendChild(h("p", { class: "note" }, [T.warn]));
      if (T.note) { el.appendChild(h("p", { class: "note" }, [T.note])); el.appendChild(disc()); return; }

      // Ist-Reihe
      var actual;
      if (source === "manual") actual = P().actualFromEntries(BN.store.get("plancheck:entries", []));
      else {
        if (!txs.length) {
          el.appendChild(h("section", { class: "card" }, [h("h2", {}, ["Noch keine Buchungen"]), h("p", {}, ["Für den Ist-Bestand braucht der Soll-Ist-Vergleich deine Käufe aus „Bitcoin-Käufe“ – oder du trägst einmal im Monat deinen Bestand ein."]),
            h("div", { class: "row" }, [h("a", { class: "btn pri", href: "#kaeufe" }, ["Zu den Bitcoin-Käufen"]),
              h("button", { class: "btn", onclick: function () { BN.store.set("plancheck:source", "manual"); draw(); } }, ["Monatlich eintragen"]),
              h("button", { class: "btn", onclick: function () { P().demo.load(); BN.ui.toast("Beispieldaten geladen"); draw(); } }, ["Beispieldaten laden"])])]));
          el.appendChild(disc()); return;
        }
        actual = P().actualFromTxs(txs, P().addMonths(T.start, -1), null, T.cur);
      }
      if (T.anchor) actual = P().anchorActual(T, actual);
      if (source === "ledger" && !inventedIst && P().demo.has()) el.appendChild(h("div", { class: "pc-demo", role: "note" }, [h("b", {}, ["Beispieldaten aktiv"]), "Deine Buchungsliste enthält erfundene Beispielbuchungen. ",
        h("button", { class: "lnk", onclick: function () { P().demo.remove(); BN.ui.toast("Beispieldaten entfernt"); draw(); } }, ["Entfernen"])]));

      var C = P().compare(T, actual);
      var ctx = { plan: plan, T: T, C: C, actual: actual, source: source, example: example, cur: T.cur };
      if (!C.points.length) {
        el.appendChild(h("section", { class: "card" }, [h("h2", {}, ["Noch nichts zu vergleichen"]),
          h("p", {}, [source === "manual" ? "Trage deinen Bestand für mindestens einen Monat ab " + mLong(T.start) + " ein." : T.start > P().todayKey() ? "Der Plan beginnt erst im " + mLong(T.start) + "." : "Für den Zeitraum ab " + mLong(T.start) + " gibt es noch keine Werte."])]));
      } else {
        el.appendChild(result(ctx));
        var gc = goalCard(ctx); if (gc) el.appendChild(gc);
        el.appendChild(chartCard(ctx));
        el.appendChild(monthTable(ctx));
      }
      if (source === "manual") el.appendChild(entriesCard(ctx));
      el.appendChild(h("p", { class: "mut sm" }, ["Tipp: Schau einmal im Monat nach dem Sparplan-Kauf hier vorbei."]));
      el.appendChild(disc());
    }

    function head() {
      return h("header", { class: "phead" }, [
        h("div", { class: "crumb" }, ["Mein Vermögen / Soll-Ist-Vergleich"]),
        h("h1", {}, ["Soll-Ist-Vergleich", null]),
        h("p", { class: "lead" }, ["Hältst du deinen Plan ein? Vergleiche deinen echten Bestand Monat für Monat mit dem, was dein gespeicherter Plan vorsieht."]),
        h("details", { class: "help" }, [h("summary", {}, ["So rechnet der Soll-Ist-Vergleich"]), h("div", { html:
          "<p><b>Soll:</b> Startbestand des Plans plus jeden Monat Sparrate geteilt durch den Kurs. Beim Sparplan rechnet der Soll-Ist-Vergleich genau wie der Sparplan-Rechner (vergangene Monate mit echtem Kurs am Monatsanfang, künftige mit dem Modellkurs des Jahres). Bei FIRE- und Haushaltsplänen zählt die Bitcoin-Ansparphase bis zum Ausstieg bzw. Ruhestand, mit der Sparrate aus dem Plan und denselben Kursen.</p>" +
          "<p><b>Ist:</b> dein Bestand am Monatsende aus deinen <a href=\"#kaeufe\">Bitcoin-Käufen</a> – oder Werte, die du selbst einträgst.</p>" +
          "<p><b>Sparrate eingehalten:</b> Ein Monat zählt, wenn du mindestens 95 % der geplanten Rate investiert hast (bei Einträgen ohne Betrag: mindestens 90 % der geplanten Bitcoin-Menge).</p>" })])
      ]);
    }
    function disc() { return h("p", { class: "disc" }, ["Rechenhilfe, keine Anlage- oder Steuerberatung. Der Plan ist eine Projektion, keine Prognose."]); }
    // gerechnet wird in der Währung des Plans, angezeigt in der gewählten Währung
    function money(v, ctx) { var c = BN.state.cur; return F().money(v == null ? v : v * BN.model.fx(c) / BN.model.fx(ctx.cur), c); }

    function baselineIst(ctx) {
      var k = P().addMonths(ctx.T.start, -1), b = null;
      ctx.actual.forEach(function (a) { if (a.month <= k) b = a; });
      return b;
    }
    function reasons(ctx, month) {
      if (month && month !== ctx.C.last.month) ctx = Object.assign({}, ctx, { C: P().compare(ctx.T, ctx.actual, { upTo: month }) });   // Stand des gewählten Monats
      var C = ctx.C, T = ctx.T, out = [];
      var base = baselineIst(ctx);
      if (base && Math.abs(base.btc - T.startBtc) > Math.max(1e-6, 0.01 * T.startBtc)) out.push("Zum Start (" + mLong(T.start) + ") hattest du " + btcF(base.btc) + ", der Plan geht von " + btcF(T.startBtc) + " aus (" + sbtc(base.btc - T.startBtc) + ").");
      if (C.soldTotal > 0) {
        var b = C.biggestSale;
        out.push("Seit Planstart hast du " + btcF(C.soldTotal) + " verkauft oder ausgegeben. Der größte Abgang war am " + fmtDate(b.date) + " mit " + btcF(b.btc) + (b.fiat != null ? " (" + money(b.fiat, ctx) + ")" : "") + ".");
      }
      if (C.skipped.length) out.push("In " + C.skipped.length + (C.skipped.length === 1 ? " Monat" : " Monaten") + " hast du nichts gekauft: " + C.skipped.slice(0, 8).map(mLong).join(", ") + (C.skipped.length > 8 ? " …" : "") + ".");
      if (T.withdraw) {
        var over = C.spans.filter(function (s) { return !s.ok; });
        if (over.length) out.push("In " + over.length + (over.length === 1 ? " Monat" : " Monaten") + " hast du mehr entnommen als geplant.");
        if (!out.length) out.push("Du entnimmst so, wie es der Plan vorsieht.");
        return out;
      }
      var lessMonths = C.spans.filter(function (s) { return !s.ok && C.skipped.indexOf(s.to) < 0; });
      if (lessMonths.length) out.push("In " + lessMonths.length + (lessMonths.length === 1 ? " Monat" : " Monaten") + " lag dein Kauf unter der geplanten Rate.");
      var extra = C.spans.filter(function (s) { return s.how === "fiat" && s.invested > 1.2 * s.planDep; });
      if (extra.length && C.diffPct > 0) out.push("In " + extra.length + (extra.length === 1 ? " Monat" : " Monaten") + " hast du deutlich mehr investiert als geplant.");
      if (!out.length) out.push(C.status === "ontrack" || C.status === "ahead" ? "Du kaufst so, wie es der Plan vorsieht." : "Kleine Abweichungen entstehen z. B. durch Gebühren oder Kaufzeitpunkte innerhalb des Monats.");
      return out;
    }
    function summaryText(ctx) {
      var C = ctx.C;
      return "Stand " + mLong(C.last.month) + ": " + STAT[C.status].t + ". Plan " + btcF(C.soll) + ", tatsächlich " + btcF(C.ist) + " (" + sbtc(C.diffBtc) + ", " + spct(C.diffPct) + ")." +
        (C.total ? " Sparrate eingehalten in " + C.kept + " von " + C.total + " Monaten." : "");
    }

    function result(ctx) {
      var C = ctx.C;
      var box = h("section", { class: "card" }, [h("h2", {}, ["Stand " + mLong(C.last.month) + (ctx.example ? " (Beispiel)" : "")])]);
      box.appendChild(h("div", { class: "pc-top" }, [gauge(C.diffPct, C.status), h("div", {}, [
        h("p", { class: "pc-why" }, [h("b", {}, [STAT[C.status].t + ". "]), "Laut Plan solltest du jetzt " + btcF(C.soll) + " haben, tatsächlich sind es " + btcF(C.ist) + "."]),
        h("ul", { class: "pc-why" }, reasons(ctx).map(function (t) { return h("li", {}, [t]); }))
      ])]));
      box.appendChild(BN.ui.kpis([
        { label: "Soll laut Plan", value: btcF(C.soll), sub: ctx.plan.name },
        { label: "Ist", value: btcF(C.ist), sub: ctx.source === "manual" ? "eingetragen" : "aus deinen Bitcoin-Käufen" },
        { label: "Abweichung", value: sbtc(C.diffBtc), sub: spct(C.diffPct) + " · Wert heute " + money(C.diffBtc * BN.model.spot(ctx.cur), ctx), tone: STAT[C.status].tone },
        { label: ctx.T.withdraw ? "Entnahme im Rahmen" : "Sparrate eingehalten", value: C.total ? C.kept + " von " + C.total : "–", sub: C.total ? "Monaten seit " + mLong(ctx.T.start) : "noch kein Monat auswertbar", tone: C.total && C.kept / C.total >= 0.9 ? "good" : C.total ? "warn" : null }
      ]));
      var spot = BN.model.spot(ctx.cur), fl = flows(ctx);
      box.appendChild(BN.ui.kpis([
        { label: "Wert heute", value: money(C.ist * spot, ctx), sub: "Plan: " + money(C.soll * spot, ctx) },
        ctx.T.withdraw ? { label: "Entnommen", value: money(fl.withdrawn, ctx), sub: "Plan: " + money(fl.planWd, ctx) } : { label: "Eingezahlt", value: money(fl.invested, ctx), sub: "Plan: " + money(fl.planDep, ctx) },
        { label: "Durchschnittlicher Kaufkurs", value: fl.avg > 0 ? money(fl.avg, ctx) : "–", sub: "Kurs heute " + money(spot, ctx) }
      ]));
      box.appendChild(h("div", { class: "row" }, [h("button", { class: "btn pri", onclick: function () { openReport(ctx, C.last.month); } }, ["Monatsbericht"]),
        ctx.source === "manual" ? h("button", { class: "btn", onclick: function () { var c = document.getElementById("pc-entries"); if (c) c.scrollIntoView({ behavior: "smooth", block: "start" }); } }, ["Monat eintragen"]) : h("a", { class: "btn", href: "#kaeufe" }, ["Käufe bearbeiten"])]));
      return box;
    }

    // Summen seit Planstart bis zum letzten Vergleichsmonat
    function flows(ctx) {
      var last = ctx.C.last.month, o = { invested: 0, planDep: 0, withdrawn: 0, planWd: 0, avg: 0 };
      ctx.actual.forEach(function (a) { if (a.month >= ctx.T.start && a.month <= last) { o.invested += a.invested || 0; o.withdrawn += a.soldFiat || 0; } });
      ctx.T.months.forEach(function (x) { if (x.month <= last) { o.planDep += x.deposit || 0; o.planWd += x.withdraw || 0; } });
      if (ctx.source !== "manual") { var r = BN.ledger.compute(BN.ledger.store.txs().length ? BN.ledger.store.txs() : (ctx.example ? P().demo.txs() : []), { cur: ctx.cur }); o.avg = r.avgPrice; }
      return o;
    }

    function goalCard(ctx) {
      var G = P().goal(ctx.plan, ctx.T, ctx.C); if (!G) return null;
      var txt, tone;
      if (G.kind === "accumulate") {
        if (!G.reach) { txt = "Mit der Rate aus dem Plan erreichst du " + btcF(G.target) + " in den nächsten 50 Jahren nicht."; tone = "bad"; }
        else if (G.delay <= 0) { txt = "Du erreichst " + btcF(G.target) + (G.delay < 0 ? " schon im " + mLong(G.reach) + ", " + (-G.delay) + (G.delay === -1 ? " Monat" : " Monate") + " früher als geplant (" + mLong(G.planMonth) + ")." : " wie geplant im " + mLong(G.planMonth) + "."); tone = "good"; }
        else { txt = "Du erreichst " + btcF(G.target) + " erst im " + mLong(G.reach) + " statt im " + mLong(G.planMonth) + ", also " + G.delay + (G.delay === 1 ? " Monat" : " Monate") + " später, wenn du ab jetzt wie geplant weiter kaufst."; tone = "warn"; }
      } else if (G.kind === "reach") {
        var pl = G.planOk ? "über " + G.endYear + " hinaus" : "bis " + (G.planReach || "–");
        var is = G.ok ? "über " + G.endYear + " hinaus" : "bis " + (G.reach || "–");
        txt = "Mit deinem Ist-Bestand reicht das Geld " + is + ". Laut Plan: " + pl + "."; tone = G.ok ? "good" : G.delayYears < 0 ? "warn" : "good";
      } else {
        txt = "Mit deinem Ist-Bestand liegt der höchste LTV bei " + F().num(G.maxLtv.v * 100, 1) + " % (" + G.maxLtv.year + "), laut Plan bei " + F().num(G.planMaxLtv.v * 100, 1) + " %." + (G.mc ? " Margin Call droht " + G.mc + "." : " Kein Margin Call in der Laufzeit."); tone = G.ok ? "good" : "bad";
      }
      return h("section", { class: "card" }, [h("h2", {}, ["Was heißt das für mein Ziel?"]), h("p", { class: "pc-why c-" + tone }, [txt]),
        h("p", { class: "mut sm" }, ["Gerechnet ab deinem Stand " + mLong(ctx.C.last.month) + " mit dem Kursmodell deines Plans. Projektion, keine Prognose."])]);
    }

    function chartCard(ctx) {
      var T = ctx.T, C = ctx.C, now = P().todayKey();
      var lastAct = ctx.actual.length ? ctx.actual[ctx.actual.length - 1].month : T.start;
      var end = T.end < P().addMonths(now, 12) ? T.end : P().addMonths(now, 12);
      if (lastAct > end) end = lastAct;
      var labels = []; for (var k = T.start; k <= end; k = P().addMonths(k, 1)) labels.push(k);
      var tm = {}; T.months.forEach(function (x) { tm[x.month] = x.btc; });
      var am = {}; ctx.actual.forEach(function (a) { am[a.month] = a; });
      var plan = labels.map(function (k) { return tm[k] != null ? tm[k] : null; });
      var ist = labels.map(function (k) { return am[k] && k <= now ? am[k].btc : null; });
      var buys = labels.map(function (k) { return am[k] && am[k].bought > 0 && k <= now ? am[k].btc : null; });
      var sells = labels.map(function (k) { return am[k] && am[k].sold > 0 && am[k].sales && am[k].sales.length ? am[k].btc : null; });
      var sets = [
        { label: "Plan", data: plan, borderColor: BN.ui.col("grey"), borderDash: [6, 5], pointRadius: 0, borderWidth: 2, tension: 0 },
        { label: "Wirklichkeit", data: ist, borderColor: BN.ui.col("btc"), backgroundColor: BN.ui.col("btc"), pointRadius: ctx.source === "manual" ? 3 : 0, borderWidth: 2.5, spanGaps: true, tension: 0 }
      ];
      if (ctx.source !== "manual") {
        sets.push({ label: "Kauf", data: buys, showLine: false, pointStyle: "triangle", pointRadius: 4, borderColor: BN.ui.col("good"), backgroundColor: BN.ui.col("good") });
        if (sells.some(function (v) { return v != null; })) sets.push({ label: "Verkauf", data: sells, showLine: false, pointStyle: "triangle", rotation: 180, pointRadius: 7, borderColor: BN.ui.col("bad"), backgroundColor: BN.ui.col("bad") });
      }
      var cfg = { type: "line", data: { labels: labels.map(mShort), datasets: sets }, options: {
        plugins: { tooltip: { callbacks: { label: function (c) { return c.parsed.y == null ? null : c.dataset.label + ": " + F().num(c.parsed.y, 6) + " BTC"; } } } },
        scales: { x: { ticks: { maxTicksLimit: 10, autoSkip: true } }, y: { ticks: { callback: function (v, i, ts) { return F().num(v, BN.kaeufe.tickDec(ts)); } }, title: { display: true, text: "BTC" } } } } };
      return h("section", { class: "card" }, [h("h2", {}, ["Plan und Wirklichkeit"]), BN.ui.chart(cfg, 300),
        h("p", { class: "mut sm" }, ["Gestrichelt: Soll-Bestand laut Plan" + (T.end > now ? " (weiter bis " + mLong(end) + " gezeigt)" : "") + ". Durchgezogen: dein Bestand am Monatsende." + (ctx.source !== "manual" ? " Dreiecke markieren Monate mit Käufen (grün) und Verkäufen (rot)." : "")])]);
    }

    function monthTable(ctx) {
      var C = ctx.C, T = ctx.T, tm = {}, sp = {}, am = {};
      T.months.forEach(function (x) { tm[x.month] = x; }); C.spans.forEach(function (s) { sp[s.to] = s; }); ctx.actual.forEach(function (a) { am[a.month] = a; });
      var rows = C.points.slice().reverse();
      var cols = [
        { id: "m", label: "Monat", fmt: function (r) { return mLong(r.month); } },
        { id: "soll", label: "Soll", fmt: function (r) { return btcF(r.soll); } },
        { id: "ist", label: "Ist", fmt: function (r) { return btcF(r.ist); } },
        { id: "d", label: "Abweichung", fmt: function (r) { return sbtc(r.diff); }, cls: function (r) { return r.diff >= 0 ? "c-good" : "c-bad"; } },
        { id: "p", label: "in %", fmt: function (r) { return spct(r.pct); } },
        { id: "plan", label: "Plan-Kauf", fmt: function (r) { var t = tm[r.month]; return t ? money(t.deposit, ctx) : "–"; } },
        { id: "inv", label: "Gekauft", fmt: function (r) { var a = am[r.month]; return a && a.dense ? (a.invested > 0 ? money(a.invested, ctx) : a.bought > 0 ? btcF(a.bought) : "–") : "–"; } },
        { id: "ok", label: "Rate eingehalten", fmt: function (r) { var s = sp[r.month]; return s ? h("span", { class: s.ok ? "pc-ok" : "pc-no" }, [s.ok ? "ja" : "nein"]) : "–"; } }
      ];
      var d = h("details", { class: "card" }, [h("summary", { style: "cursor:pointer" }, [h("b", {}, ["Monat für Monat"]), h("span", { class: "mut" }, [" " + rows.length + " Monate"])])]);
      d.appendChild(BN.ui.table("plancheck", cols, rows, { keep: ["ist", "d", "soll", "ok"] }));
      return d;
    }

    function entriesCard(ctx) {
      var list = BN.store.get("plancheck:entries", []).slice().sort(function (a, b) { return a.month < b.month ? 1 : -1; });
      var save = function (l) { BN.store.set("plancheck:entries", l); draw(); };
      var now = P().todayKey(), mi = h("input", { type: "month", id: "pc-em", value: now, max: now }), v = { btc: list.length ? list[0].btc : ctx.T.startBtc };
      var bin = BN.ui.input({ id: "btc", type: "btc", dec: 6, label: "Bestand", min: 0 }, v, function (k, x) { v.btc = x; });
      var box = h("section", { class: "card", id: "pc-entries" }, [h("h2", {}, ["Monat eintragen"]), h("p", { class: "mut sm" }, ["Trage einmal im Monat deinen Gesamtbestand ein (alle Wallets zusammen, Stand Monatsende). Gespeichert " + (BN.server.on ? "im Add-on." : "nur in diesem Browser.")]),
        h("div", { class: "pc-add" }, [h("div", { class: "fld" }, [h("label", { for: "pc-em" }, ["Monat"]), mi]), h("div", { class: "fld" }, [h("label", { for: "f-btc" }, ["Bestand"]), bin]),
          h("button", { class: "btn pri", onclick: function () {
            var inp = box.querySelector("#f-btc"), n = inp ? BN.ui.parseNum(inp.value) : v.btc;
            if (!/^\d{4}-\d{2}$/.test(mi.value) || !isFinite(n) || n < 0) { BN.ui.toast("Bitte Monat und Bestand angeben"); return; }
            save(BN.store.get("plancheck:entries", []).filter(function (e) { return e.month !== mi.value; }).concat([{ month: mi.value, btc: n }]));
            BN.ui.toast("Eingetragen");
          } }, ["Speichern"])])]);
      if (list.length) box.appendChild(h("ul", { class: "pc-entries" }, list.map(function (e) {
        return h("li", {}, [h("span", {}, [h("b", {}, [mLong(e.month)]), " · " + btcF(e.btc)]), h("button", { class: "lnk", "aria-label": "Eintrag " + mLong(e.month) + " löschen", onclick: function () { save(BN.store.get("plancheck:entries", []).filter(function (x) { return x.month !== e.month; })); } }, ["Löschen"])]);
      })));
      else box.appendChild(h("p", { class: "mut" }, ["Noch keine Einträge."]));
      return box;
    }

    function openReport(ctx, month) {
      var body = h("div", { class: "report" });
      var months = ctx.C.points.map(function (p) { return p.month; }).reverse();
      function fill() {
        body.innerHTML = "";
        var C = ctx.C, pt = C.points.find(function (p) { return p.month === month; }) || C.last;
        var t = ctx.T.months.find(function (x) { return x.month === pt.month; }), a = ctx.actual.find(function (x) { return x.month === pt.month; }), s = C.spans.find(function (x) { return x.to === pt.month; });
        var upTo = C.spans.filter(function (x) { return x.to <= pt.month; }), kept = upTo.filter(function (x) { return x.ok; }).reduce(function (n, x) { return n + x.months; }, 0), tot = upTo.reduce(function (n, x) { return n + x.months; }, 0);
        var st = P().status(pt.pct, true);
        var sel = h("select", { "aria-label": "Monat", onchange: function () { month = sel.value; fill(); } }, months.map(function (m) { return h("option", { value: m, selected: m === pt.month }, [mLong(m)]); }));
        body.appendChild(h("div", { class: "row" }, [h("span", { class: "kl" }, ["Monat"]), sel, h("span", { class: "mut sm" }, ["Plan: " + ctx.plan.name])]));
        var lines = [
          ["Stand", STAT[st].t],
          ["Soll laut Plan", btcF(pt.soll)], ["Ist", btcF(pt.ist)], ["Abweichung", sbtc(pt.diff) + " (" + spct(pt.pct) + ")"],
          ["Geplanter Kauf im Monat", t ? money(t.deposit, ctx) + " ≈ " + btcF(t.bought) : "–"],
          ["Tatsächlich gekauft", a && a.dense ? (a.invested > 0 ? money(a.invested, ctx) + " · " : "") + btcF(a.bought) : s ? btcF(s.bought) + " seit letztem Eintrag" : "–"],
          ["Verkauft / ausgegeben", a && a.dense && a.sold > 0 ? btcF(a.sold) : "–"],
          ["Sparrate im Monat eingehalten", s ? (s.ok ? "ja" : "nein") : "–"],
          ["Sparrate seit Planstart", tot ? kept + " von " + tot + " Monaten" : "–"]
        ];
        body.appendChild(h("div", { class: "scroll" }, [h("table", { class: "data pc-rep" }, [h("tbody", {}, lines.map(function (l) { return h("tr", {}, [h("td", {}, [l[0]]), h("td", {}, [l[1]])]); }))])]));
        body.appendChild(h("h3", {}, ["Einordnung (Stand " + mLong(pt.month) + ")"]));
        var rs = reasons(ctx, pt.month);
        body.appendChild(h("ul", {}, rs.map(function (r) { return h("li", {}, [r]); })));
        body.appendChild(h("p", { class: "disc" }, ["Rechenhilfe, keine Anlageberatung. Erstellt am " + new Date().toLocaleDateString("de-DE") + "."]));
        body._text = ["Soll-Ist-Vergleich – Monatsbericht " + mLong(pt.month), "Plan: " + ctx.plan.name + (ctx.example ? " (Beispiel)" : "")].concat(lines.map(function (l) { return l[0] + ": " + l[1]; })).concat(["", "Einordnung:"]).concat(rs.map(function (r) { return "- " + r; })).join("\n");
      }
      fill();
      BN.ui.modal("Monatsbericht", body, { wide: true, buttons: [
        h("button", { class: "btn", onclick: function () { BN.ui.copyText(body._text); } }, ["Als Text kopieren"]),
        h("button", { class: "btn pri", onclick: function () { document.body.classList.add("printing"); try { window.print(); } catch (e) { BN.ui.toast("Drucken ist hier gesperrt – nutze „Als Text kopieren“."); } setTimeout(function () { document.body.classList.remove("printing"); }, 500); } }, ["Drucken / PDF"])
      ] });
    }

    draw();
  }

  BN.page("plancheck", { title: "Soll-Ist-Vergleich", group: "Mein Vermögen", pro: true, render: render });
})(typeof window !== "undefined" ? window : globalThis);
