/* Generische Rechner-Seite + Pro-Funktionen (Pläne, Vergleich, Stress-Test, Monte Carlo, Lebensereignisse, Bericht, eigene Kursannahmen).
   Ein Rechner wird nur per Konfiguration beschrieben, siehe README-Abschnitt in SPEC.md und js/pages/bbd.js als Referenz. */
(function (root) {
  var BN = root.BN = root.BN || {};
  var h = function () { return BN.ui.h.apply(null, arguments); };
  var F = function () { return BN.fmt; };

  // Gemeinsame Felder: Kursmodell + eigene Kursannahmen
  BN.modelFields = function () {
    return {
      label: "Kursmodell", sub: function (I) { return BN.model.MODELS.find(function (m) { return m.id === I.model; }).label + (I.custom ? " · eigene Annahmen" : ""); },
      items: [{ id: "model", label: "Kursmodell", type: "seg", options: BN.model.MODELS.map(function (m) { return { v: m.id, l: m.label }; }) }]
    };
  };

  BN.calcPage = function (cfg) {
    BN.page(cfg.id, {
      title: cfg.title, group: cfg.group || "Strategien", pro: cfg.pro, nav: cfg.nav,
      render: function (el) { render(el, cfg); }
    });
  };

  function load(cfg) {
    var I = Object.assign({}, cfg.calc.DEFAULTS, cfg.defaults || {}, BN.store.get("in:" + cfg.id, {}));
    var pre = BN.store.get("prefill:" + cfg.id, null);
    if (pre) { Object.assign(I, pre); BN.store.del("prefill:" + cfg.id); }
    if ("startYear" in I && I.startYear == null) I.startYear = BN.model.currentYear() + 1;
    return I;
  }

  function render(el, cfg) {
    var S = { I: load(cfg), mode: BN.store.get("mode:" + cfg.id, "simple"), view: BN.store.get("view:" + cfg.id, "chart"), chartTab: 0, whatif: {}, planId: BN.store.get("plan:" + cfg.id, null) };
    S.I.cur = BN.state.cur;

    function effective() {
      var I = Object.assign({}, S.I, { cur: BN.state.cur });
      (cfg.whatif || []).forEach(function (w) { if (S.whatif[w.id] && (!w.show || w.show(S.I))) I = w.apply(I); });
      return I;
    }
    function set(id, v) {
      S.I[id] = v;
      if (cfg.onInput) S.I = cfg.onInput(S.I, id) || S.I;
      BN.store.set("in:" + cfg.id, S.I); draw();
    }
    BN.onChange(function () { if (el.isConnected) draw(); });

    function draw() {
      BN.ui.clearCharts();
      var I = effective(), res = cfg.calc.run(I);
      S.res = res;
      el.innerHTML = "";
      el.appendChild(head());
      el.appendChild(planBar(I, res));
      var hero = cfg.hero(res, I);
      el.appendChild(h("section", { class: "result" }, [
        h("div", { class: "hero t-" + (hero.tone || "neutral") }, [
          h("div", { class: "hv" }, [hero.value]), h("div", { class: "hl" }, [hero.label]), hero.text ? h("p", {}, [hero.text]) : null
        ]),
        horizonNote(I, res),
        BN.ui.kpis(cfg.kpis(res, I))
      ]));
      el.appendChild(viewBlock(res, I));
      el.appendChild(inputsBlock(I));
      if (cfg.extra) { var x = cfg.extra(res, I, set); if (x) el.appendChild(x); }
      if (cfg.stress) el.appendChild(stressTeaser(I, res));
      el.appendChild(h("p", { class: "disc" }, ["Projektion, keine Prognose. Keine Anlage-, Steuer- oder Rechtsberatung. Alle Angaben dienen der Veranschaulichung."]));
    }

    function head() {
      return h("header", { class: "phead" }, [
        h("div", { class: "crumb" }, [(cfg.group || "Strategien") + " / " + cfg.title]),
        h("h1", {}, [cfg.title, cfg.pro ? null : null]),
        h("p", { class: "lead" }, [cfg.lead]),
        cfg.help ? h("details", { class: "help" }, [h("summary", {}, ["So funktioniert’s"]), h("div", { html: cfg.help })]) : null
      ]);
    }

    // Plan-Leiste: Plan wählen/speichern, Vergleichen, Stress-Test, Bericht
    function planBar(I, res) {
      var plans = BN.plans.list(cfg.id), cur = plans.find(function (p) { return p.id === S.planId; });
      var sel = h("select", { "aria-label": "Gespeicherter Plan", onchange: function () {
        var p = plans.find(function (x) { return x.id === sel.value; });
        if (p) { S.I = Object.assign({}, cfg.calc.DEFAULTS, p.inputs); S.planId = p.id; } else S.planId = null;
        BN.store.set("plan:" + cfg.id, S.planId); BN.store.set("in:" + cfg.id, S.I); draw();
      } }, [h("option", { value: "" }, [cur ? "– neuer Plan –" : "Noch nicht gespeichert"])].concat(plans.map(function (p) { return h("option", { value: p.id, selected: p.id === S.planId }, [p.name]); })));
      var b = [];
      if (cfg.compare !== false) b.push(h("button", { class: "btn", onclick: function () { openCompare(cfg, S); } }, ["Vergleichen"]));
      if (cfg.stress) b.push(h("button", { class: "btn", onclick: function () { openStress(cfg, S); } }, ["Stress-Test"]));
      (cfg.tools || []).forEach(function (t) { b.push(h("button", { class: "btn", onclick: function () { t.open(S, effective(), set); } }, [t.label])); });
      b.push(h("button", { class: "btn", onclick: function () { openReport(cfg, S, effective()); } }, ["Bericht"]));
      b.push(h("button", { class: "btn pri", onclick: function () { savePlan(); } }, [cur ? "Plan aktualisieren" : "Plan speichern"]));
      return h("div", { class: "planbar" }, [h("div", { class: "planpick" }, [h("span", { class: "kl" }, ["Dein Plan"]), sel]), h("div", { class: "pbtns" }, b)]);
    }
    function savePlan() {
      var cur = BN.plans.list(cfg.id).find(function (p) { return p.id === S.planId; });
      var inp = h("input", { value: cur ? cur.name : cfg.title + " " + new Date().toLocaleDateString("de-DE"), style: "width:100%" });
      var m = BN.ui.modal("Plan speichern", h("div", {}, [h("label", {}, ["Name"]), inp, h("p", { class: "mut" }, ["Gespeichert wird nur in diesem Browser. Sichere deine Pläne ab und zu unter „Meine Daten“."])]), {
        buttons: [h("button", { class: "btn pri", onclick: function () {
          var r = BN.plans.save(cfg.id, inp.value || cfg.title, S.I, S.planId);
          if (r.error) { BN.ui.toast(r.error); return; }
          S.planId = r.id; BN.store.set("plan:" + cfg.id, r.id); m.close(); BN.ui.toast("Plan gespeichert"); draw();
        } }, ["Speichern"])].concat(cur ? [h("button", { class: "btn ghost", onclick: function () { BN.plans.remove(cur.id); S.planId = null; BN.store.set("plan:" + cfg.id, null); m.close(); draw(); } }, ["Löschen"])] : [])
      });
      setTimeout(function () { inp.focus(); inp.select(); }, 0);
    }

    function horizonNote(I, res) {
      var span = res.endYear - BN.model.currentYear();
      if (span <= 15) return null;
      return h("p", { class: "note" }, ["Das Kursmodell rechnet " + span + " Jahre voraus, kennt aber erst rund 15 Jahre Bitcoin. Späte Werte sind nur Rechenwerte. ",
        h("button", { class: "lnk", onclick: function () { set("model", "floor"); } }, ["Vorsichtiger rechnen →"])]);
    }

    function viewBlock(res, I) {
      var box = h("section", { class: "card" });
      box.appendChild(BN.ui.tabs([{ id: "chart", label: "Diagramm" }, { id: "table", label: "Tabelle" }], function (v) { S.view = v; BN.store.set("view:" + cfg.id, v); draw(); }, S.view));
      if (S.view === "chart") {
        var cs = cfg.charts(res, I);
        if (cs.length > 1) box.appendChild(BN.ui.tabs(cs.map(function (c, i) { return { id: i, label: c.label }; }), function (i) { S.chartTab = i; draw(); }, S.chartTab));
        var c = cs[Math.min(S.chartTab, cs.length - 1)];
        box.appendChild(BN.ui.chart(c.config, c.height));
        if (c.note) box.appendChild(h("p", { class: "mut sm" }, [c.note]));
      } else {
        box.appendChild(BN.ui.table(cfg.id, cfg.columns(res, I, set), cfg.rows ? cfg.rows(res) : res.rows, { note: cfg.tableNote, rowClass: cfg.rowClass }));
      }
      return box;
    }

    function inputsBlock(I) {
      var box = h("section", { class: "card inputs" }, [h("div", { class: "ihead" }, [h("h2", {}, ["Deine Angaben"]),
        BN.ui.tabs([{ id: "simple", label: "Einfach" }, { id: "all", label: "Alle Angaben" }], function (v) { S.mode = v; BN.store.set("mode:" + cfg.id, v); draw(); }, S.mode),
        h("button", { class: "lnk", title: "Auf Standardwerte zurücksetzen", onclick: function () { S.I = Object.assign({}, cfg.calc.DEFAULTS, cfg.defaults || {}); BN.store.set("in:" + cfg.id, S.I); draw(); } }, ["Zurücksetzen"])])]);
      var fields = cfg.fields(S.I);
      if (S.mode === "simple") {
        box.appendChild(BN.ui.sentence(cfg.sentence(S.I), fields, S.I, set));
        box.appendChild(h("div", { class: "two" }, [
          BN.ui.form(fields.filter(function (g) { return g.inSimple; }), S.I, set),
          whatIf()
        ]));
      } else {
        box.appendChild(BN.ui.form(fields, S.I, set));
        box.appendChild(whatIf());
      }
      box.appendChild(customBlock());
      if (cfg.events) box.appendChild(eventsBlock());
      return box;
    }
    function whatIf() {
      if (!cfg.whatif) return h("div");
      return h("div", { class: "whatif" }, [h("h3", {}, ["Was wäre wenn"])].concat(cfg.whatif.filter(function (w) { return !w.show || w.show(S.I); }).map(function (w) {
        var c = h("input", { type: "checkbox", checked: !!S.whatif[w.id], onchange: function () { S.whatif[w.id] = c.checked; draw(); } });
        return h("label", { class: "chk" }, [c, " " + w.label(S.I)]);
      })));
    }

    // Eigene Kursannahmen (Pro)
    function customBlock() {
      var c = S.I.custom;
      var d = h("details", { class: "grp", open: !!c }, [h("summary", {}, [h("b", {}, ["Eigene Kursannahmen"]), null])]);
      var on = h("input", { type: "checkbox", checked: !!c, onchange: function () { set("custom", on.checked ? { factor: 1, peakAdj: 0, correction: "cycle", dropPct: 70, damping: 0 } : null); } });
      d.appendChild(h("label", { class: "chk" }, [on, " Eigene Annahmen statt reinem Modell verwenden"]));
      if (c) {
        var upd = function (k, v) { var n = Object.assign({}, S.I.custom); n[k] = v; set("custom", n); };
        d.appendChild(h("div", { class: "chips" }, [h("span", { class: "mut" }, ["Vorlage: "])].concat(Object.keys(BN.model.TEMPLATES).map(function (k) {
          var t = BN.model.TEMPLATES[k];
          return h("button", { class: "chip", onclick: function () { S.I.model = "cycle"; set("custom", Object.assign({ factor: 1, peakAdj: 0, correction: "cycle", dropPct: 70, damping: 0 }, t.custom)); } }, [t.label]);
        }))));
        var fl = [
          { id: "factor", label: "Faktor auf alle künftigen Kurse", type: "num", dec: 2, suffix: "×", min: 0.1, max: 3, help: "0,8 heißt: jeder künftige Kurs 20 % niedriger" },
          { id: "peakAdj", label: "Höhe der Zyklus-Spitzen", type: "pct", dec: 0, min: -90, max: 300, help: "+30 % heißt: jede Spitze 30 % höher" },
          { id: "correction", label: "Korrekturjahr (Bärenmarkt)", type: "select", options: [{ v: "cycle", l: "wie Zyklusmodell" }, { v: "floor", l: "bis zum unteren Band" }, { v: "drop", l: "eigener Absturz zum Vorjahr" }] },
          { id: "dropPct", label: "Absturz zum Vorjahr", type: "pct", dec: 0, min: 0, max: 95 },
          { id: "damping", label: "Wachstum dämpfen (Exponent minus)", type: "num", dec: 2, min: 0, max: 1.5, help: "0,3 heißt: Exponent 5,59 → 5,29" }
        ];
        var view = Object.assign({}, c, { peakAdj: (c.peakAdj || 0) * 100 });
        d.appendChild(h("div", { class: "grid" }, fl.filter(function (x) { return x.id !== "dropPct" || c.correction === "drop"; }).map(function (x) {
          return h("div", { class: "fld" }, [h("label", {}, [x.label]), BN.ui.input(x, view, function (k, v) { upd(k, k === "peakAdj" ? v / 100 : v); }), x.help ? h("small", {}, [x.help]) : null]);
        })));
        if (S.I.model !== "cycle") d.appendChild(h("p", { class: "mut sm" }, ["Spitzen und Korrekturjahr wirken nur im 4-Jahres-Zyklus."]));
      }
      return d;
    }

    // Lebensereignisse (Pro)
    function eventsBlock() {
      var ev = S.I.events || [];
      var d = h("details", { class: "grp", open: ev.length > 0 }, [h("summary", {}, [h("b", {}, ["Lebensereignisse"]), null, h("span", { class: "mut" }, [" " + ev.length + " geplant"])])]);
      var types = cfg.events;
      var list = h("div", { class: "evlist" });
      ev.forEach(function (e, i) {
        var t = types.find(function (x) { return x.type === e.type; }) || types[0];
        var upd = function (k, v) { var n = ev.slice(); n[i] = Object.assign({}, e); n[i][k] = v; set("events", n); };
        var row = h("div", { class: "evrow" }, [
          BN.ui.input({ id: "type", label: "Art", type: "select", options: types.map(function (x) { return { v: x.type, l: x.label }; }) }, e, upd, true),
          h("span", {}, [" ab "]), BN.ui.input({ id: "year", label: "Jahr", type: "year", min: 1990, max: 2200 }, e, upd, true)
        ]);
        if (t.range) { row.appendChild(h("span", {}, [" bis "])); row.appendChild(BN.ui.input({ id: "to", label: "bis Jahr", type: "year", min: 1990, max: 2200 }, e, upd, true)); }
        if (t.amount !== false) { row.appendChild(h("span", {}, [" " + (t.amountLabel || "Betrag") + " "])); row.appendChild(BN.ui.input({ id: "amount", label: "Betrag", type: t.amountType || "money" }, e, upd, true)); }
        row.appendChild(h("button", { class: "lnk", "aria-label": "Ereignis löschen", onclick: function () { var n = ev.slice(); n.splice(i, 1); set("events", n); } }, ["Entfernen"]));
        if (t.hint) row.appendChild(h("small", { class: "mut" }, [t.hint]));
        list.appendChild(row);
      });
      d.appendChild(h("p", { class: "mut sm" }, ["Plane Ausgaben, Einnahmen, Pausen oder einen anderen Bedarf ein. Der Plan rechnet sie Jahr für Jahr mit."]));
      d.appendChild(list);
      d.appendChild(h("button", { class: "btn", onclick: function () {
        var y = (S.res && S.res.startYear || BN.model.currentYear()) + 2;
        set("events", ev.concat([{ type: types[0].type, year: y, to: y + 1, amount: types[0].defAmount || 10000 }]));
      } }, ["+ Ereignis"]));
      return d;
    }

    function stressTeaser(I, res) {
      var st = BN.stress.overview(cfg, I);
      return h("section", { class: "card teaser" }, [h("h2", {}, ["Wie belastbar ist dein Plan?"]),
        h("p", {}, [st.held + " von " + st.list.length + " Szenarien halten deinen Plan. " + (st.limit <= 0 ? "Dein Plan hat keinen Puffer: schon ein kleiner zusätzlicher Absturz im ungünstigsten Jahr bringt ihn ins Wanken." : "Er verkraftet einen zusätzlichen Absturz von bis zu " + Math.round(st.limit * 100) + " % im ungünstigsten Jahr.")]),
        h("button", { class: "btn pri", onclick: function () { openStress(cfg, S); } }, ["Stress-Test öffnen"])]);
    }

    draw();
  }

  /* ---------- Stress-Test ---------- */
  BN.stress = {
    scenarios: function (cfg, I) {
      var m = BN.model, cy = m.currentYear(), res0 = cfg.calc.run(I), y1 = Math.max(cy + 1, res0.rows.length ? res0.rows[0].year : cy + 1), end = res0.endYear;
      var list = [{ id: "plan", label: "Plan wie gerechnet", desc: "Dein Kursmodell ohne Crash", I: I }];
      list.push({ id: "next", label: y1 === cy + 1 ? "Crash nächstes Jahr" : "Crash im ersten Planjahr", desc: "−75 % im Jahr " + y1 + ", Erholung in 4 Jahren", I: Object.assign({}, I, { crashes: (I.crashes || []).concat([{ year: y1 + 1, depth: 0.75, recovery: 4 }]) }) });
      // ungünstigster Zeitpunkt
      var worst = null;
      for (var y = y1; y < end; y++) {
        var J = Object.assign({}, I, { crashes: (I.crashes || []).concat([{ year: y + 1, depth: 0.75, recovery: 4 }]) });
        var r = cfg.calc.run(J), sc = cfg.stress.score(r);
        if (!worst || sc > worst.sc) worst = { y: y, I: J, sc: sc };
      }
      if (worst) list.push({ id: "worst", label: "Crash zum ungünstigsten Zeitpunkt", desc: "−75 % im Jahr " + worst.y + ", Erholung in 4 Jahren", I: worst.I, year: worst.y });
      var ovB = {}; for (y = y1; y < y1 + 3; y++) ovB[y] = m.fairUSD(m.jan1(y)) * m.PL.floor;
      list.push({ id: "bear", label: "Langer Bärenmarkt", desc: "3 Jahre am unteren Band ab " + y1, I: Object.assign({}, I), override: ovB });
      var ovD = {}; for (y = y1; y < y1 + 10; y++) ovD[y] = m.D.spot.USD;
      list.push({ id: "decade", label: "Verlorenes Jahrzehnt", desc: "10 Jahre seitwärts auf heutigem Kurs", I: Object.assign({}, I), override: ovD });
      list.forEach(function (s) { s.res = cfg.calc.run(s.I, s.override); s.ok = cfg.stress.success(s.res); s.metric = cfg.stress.metric(s.res); });
      return list;
    },
    // größter zusätzlicher Absturz im ungünstigsten Jahr, den der Plan übersteht
    limit: function (cfg, I) {
      var base = cfg.calc.run(I); if (!cfg.stress.success(base)) return { v: 0, year: null };
      var y1 = Math.max(BN.model.currentYear() + 1, base.rows.length ? base.rows[0].year : 0), worstY = y1, worstS = -Infinity;
      for (var y = y1; y < base.endYear; y++) { var r = cfg.calc.run(Object.assign({}, I, { crashes: (I.crashes || []).concat([{ year: y + 1, depth: 0.3, recovery: 4 }]) })); var s = cfg.stress.score(r); if (s > worstS) { worstS = s; worstY = y; } }
      var lo = 0, hi = 0.95;
      for (var k = 0; k < 14; k++) { var mid = (lo + hi) / 2; var rr = cfg.calc.run(Object.assign({}, I, { crashes: (I.crashes || []).concat([{ year: worstY + 1, depth: mid, recovery: 4 }]) })); if (cfg.stress.success(rr)) lo = mid; else hi = mid; }
      return { v: lo < 0.02 ? 0 : lo, year: worstY };
    },
    overview: function (cfg, I) {
      var list = BN.stress.scenarios(cfg, I), lim = BN.stress.limit(cfg, I);
      return { list: list, held: list.filter(function (s) { return s.ok; }).length, limit: lim.v, limitYear: lim.year };
    },
    monteCarlo: function (cfg, I) {
      var r0 = cfg.calc.run(I), H = r0.endYear - BN.model.currentYear();
      return BN.sim.run(H, function (ov) { var r = cfg.calc.run(I, ov); return { ok: cfg.stress.success(r), value: cfg.stress.value(r) }; });
    }
  };

  function openStress(cfg, S) {
    var tab = "overview", I = Object.assign({}, S.I, { cur: BN.state.cur }), mc = null, pick = "worst", myCrashes = (S.I.userCrashes || []).slice();
    var body = h("div");
    var plan = cfg.calc.run(I), years = plan.rows.map(function (r) { return r.year; });
    function lineCfg(series) {
      return { type: "line", data: { labels: years, datasets: series.map(function (s) { return { label: s.label, data: s.data, borderColor: BN.ui.col(s.color), backgroundColor: BN.ui.col(s.color), borderDash: s.dash, pointRadius: 0, tension: 0.25, fill: s.fill || false, borderWidth: 2 }; }) },
        options: { scales: { x: {}, y: { ticks: { callback: function (v) { return cfg.stress.axis ? cfg.stress.axis(v) : BN.fmt.short(v); } } } } } };
    }
    function draw() {
      BN.ui.clearCharts(); body.innerHTML = "";
      body.appendChild(BN.ui.tabs([{ id: "overview", label: "Überblick" }, { id: "own", label: "Eigener Crash" }, { id: "mc", label: "Monte Carlo" }], function (t) { tab = t; draw(); }, tab));
      body.appendChild(h("p", { class: "mut sm" }, ["Was passiert im Crash? Wo bricht mein Plan? Wie wahrscheinlich geht er auf? Gerechnet mit deinen Eingaben. " + cfg.stress.rule]));
      if (tab === "overview") {
        var ov = BN.stress.overview(cfg, I), sel = ov.list.find(function (s) { return s.id === pick; }) || ov.list[1];
        body.appendChild(BN.ui.kpis([
          { label: "Szenarien gehalten", value: ov.held + " von " + ov.list.length, sub: "feste Szenarien", tone: ov.held === ov.list.length ? "good" : ov.held >= 3 ? "warn" : "bad" },
          { label: "Belastungsgrenze", value: ov.limit <= 0 ? "kein Puffer" : "−" + Math.round(ov.limit * 100) + " %", sub: ov.limitYear ? "zusätzlicher Absturz im ungünstigsten Jahr (" + ov.limitYear + ")" : "", tone: ov.limit <= 0 ? "bad" : ov.limit < 0.5 ? "warn" : "good" },
          { label: "Monte Carlo", value: mc ? Math.round(mc.rate * 100) + " %" : "–", sub: mc ? "von 10.000 Verläufen gehen auf" : "noch nicht gerechnet" }
        ]));
        body.appendChild(h("h3", {}, ["Dein Plan gegen: " + sel.label]));
        body.appendChild(BN.ui.chart(lineCfg([{ label: "Plan", data: cfg.stress.value(plan), color: "grey" }, { label: sel.label, data: cfg.stress.value(sel.res), color: "bad" }]), 260));
        var lev = h("div", { class: "chips" }, [h("span", { class: "mut" }, ["Was deinen Plan sicherer macht: "])]);
        (cfg.stress.levers || []).forEach(function (l) {
          var J = l.apply(I), n = BN.stress.scenarios(cfg, J).filter(function (s) { return s.ok; }).length;
          lev.appendChild(h("button", { class: "chip", title: "In den Plan übernehmen", onclick: function () {
            if (!confirmInline(lev, "„" + l.label + "“ in deinen Plan übernehmen?", function () { Object.assign(S.I, l.apply(S.I)); BN.store.set("in:" + cfg.id, S.I); I = Object.assign({}, S.I, { cur: BN.state.cur }); draw(); })) return;
          } }, [l.label + " → " + n + " von 5"]));
        });
        body.appendChild(lev);
        body.appendChild(h("div", { class: "scen" }, ov.list.map(function (s) {
          return h("button", { class: "scrow " + (s.ok ? "ok" : "fail") + (s.id === sel.id ? " on" : ""), onclick: function () { pick = s.id; draw(); } }, [
            h("span", {}, [h("b", {}, [s.label]), h("small", {}, [s.desc])]), h("span", { class: "sv" }, [s.metric])
          ]);
        })));
        body.appendChild(h("p", { class: "mut sm" }, ["Grün: Dein Plan hält. Ein Absturz „im Jahr X“ zeigt sich im Kurs vom 1. Januar des Folgejahres, denn der Rechner nimmt einen Kurs pro Jahr. Annahmen, keine Prognosen."]));
      } else if (tab === "own") {
        var J = Object.assign({}, I, { crashes: (I.crashes || []).concat(myCrashes.map(function (c) { return { year: c.year + 1, depth: c.depth, recovery: c.recovery }; })) });
        var r2 = cfg.calc.run(J);
        body.appendChild(BN.ui.chart(lineCfg([{ label: "Plan", data: cfg.stress.value(plan), color: "grey" }, { label: "Mit deinen Crashs", data: cfg.stress.value(r2), color: "bad" }]), 260));
        var list = h("div", { class: "evlist" });
        myCrashes.forEach(function (c, i) {
          var view = { year: c.year, depth: c.depth * 100, recovery: c.recovery };
          var upd = function (k, v) { myCrashes[i] = Object.assign({}, c); myCrashes[i][k] = k === "depth" ? v / 100 : v; save(); draw(); };
          list.appendChild(h("div", { class: "evrow" }, ["Absturz im Jahr ", BN.ui.input({ id: "year", type: "year", label: "Jahr", min: BN.model.currentYear(), max: 2200 }, view, upd, true),
            " um ", BN.ui.input({ id: "depth", type: "pct", dec: 0, label: "Tiefe", min: 5, max: 95 }, view, upd, true),
            " , Erholung in ", BN.ui.input({ id: "recovery", type: "num", label: "Jahre", min: 1, max: 15, suffix: "Jahren" }, view, upd, true),
            h("button", { class: "lnk", onclick: function () { myCrashes.splice(i, 1); save(); draw(); } }, ["Entfernen"])]));
        });
        if (!myCrashes.length) list.appendChild(h("p", { class: "mut" }, ["Noch kein eigener Crash. Füge einen hinzu oder nimm eine Vorlage."]));
        body.appendChild(list);
        var y0 = BN.model.currentYear() + 1;
        var add = function (d, rec) { if (myCrashes.length >= 3) { BN.ui.toast("Höchstens 3 Crashs"); return; } myCrashes.push({ year: y0 + myCrashes.length * 2, depth: d, recovery: rec }); save(); draw(); };
        body.appendChild(h("div", { class: "chips" }, [h("button", { class: "btn", onclick: function () { add(0.5, 3); } }, ["+ Crash (bis 3)"]), h("span", { class: "mut" }, [" Vorlagen: "]),
          h("button", { class: "chip", onclick: function () { add(0.85, 3); } }, ["wie 2014/15"]), h("button", { class: "chip", onclick: function () { add(0.84, 3); } }, ["wie 2018"]), h("button", { class: "chip", onclick: function () { add(0.77, 2); } }, ["wie 2022"])]));
        body.appendChild(h("p", {}, [h("b", {}, ["Ergebnis: "]), cfg.stress.metric(r2) + (cfg.stress.success(r2) ? " – dein Plan hält." : " – dein Plan hält nicht.")]));
        function save() { S.I.userCrashes = myCrashes; BN.store.set("in:" + cfg.id, S.I); }
      } else {
        var go = h("button", { class: "btn pri", onclick: function () { go.textContent = "Rechne …"; go.disabled = true; setTimeout(function () { var t = Date.now(); mc = BN.stress.monteCarlo(cfg, I); mc.ms = Date.now() - t; draw(); }, 30); } }, [mc ? "Neu rechnen (10.000 Kursverläufe)" : "Monte Carlo starten (10.000 Kursverläufe)"]);
        body.appendChild(h("div", { class: "row" }, [go, mc ? h("span", { class: "mut sm" }, [" 10.000 Kursverläufe in " + (mc.ms / 1000).toLocaleString("de-DE", { maximumFractionDigits: 1 }) + " Sekunden gerechnet."]) : null]));
        if (mc) {
          body.appendChild(h("div", { class: "hero t-" + (mc.rate >= 0.8 ? "good" : mc.rate >= 0.5 ? "warn" : "bad") }, [h("div", { class: "hv" }, [Math.round(mc.rate * 100) + " %"]), h("div", { class: "hl" }, [cfg.stress.mcLabel])]));
          var q = mc.q;
          var bandCfg = { type: "line", data: { labels: years, datasets: [
            { label: "90 %", data: q[4], borderColor: "transparent", backgroundColor: "rgba(47,158,68,.18)", pointRadius: 0, fill: "+1" },
            { label: "10 bis 90 % der Verläufe", data: q[0], borderColor: "transparent", backgroundColor: "rgba(47,158,68,.18)", pointRadius: 0, fill: false },
            { label: "Mitte (Median)", data: q[2], borderColor: BN.ui.col("good"), pointRadius: 0, borderWidth: 2 },
            { label: "dein Plan (Kursmodell)", data: cfg.stress.value(plan), borderColor: BN.ui.col("btc"), pointRadius: 0, borderWidth: 2 },
            { label: "ein guter Verlauf", data: mc.good, borderColor: BN.ui.col("blue"), borderDash: [4, 4], pointRadius: 0, borderWidth: 1.5 },
            { label: "ein schlechter Verlauf", data: mc.bad, borderColor: BN.ui.col("bad"), borderDash: [4, 4], pointRadius: 0, borderWidth: 1.5 }
          ] }, options: { plugins: { legend: { labels: { filter: function (it) { return it.text !== "90 %"; } } } }, scales: { x: {}, y: { type: cfg.stress.logScale ? "logarithmic" : "linear", ticks: { callback: function (v) { return cfg.stress.axis ? cfg.stress.axis(v) : BN.fmt.short(v); } } } } } };
          body.appendChild(BN.ui.chart(bandCfg, 300));
          var fy = 0, ly = years.length - 1, fmtv = cfg.stress.fmt || function (v) { return BN.fmt.money(v); };
          body.appendChild(BN.ui.kpis([
            { label: "Wert " + years[fy] + ", schlechte 10 %", value: fmtv(q[0][fy]) }, { label: "Wert " + years[fy] + ", Mitte", value: fmtv(q[2][fy]) }, { label: "Wert " + years[fy] + ", gute 10 %", value: fmtv(q[4][fy]) },
            { label: "Wert " + years[ly] + ", schlechte 10 %", value: fmtv(q[0][ly]) }, { label: "Wert " + years[ly] + ", Mitte", value: fmtv(q[2][ly]) }, { label: "Wert " + years[ly] + ", gute 10 %", value: fmtv(q[4][ly]) }
          ]));
          body.appendChild(h("p", { class: "mut sm" }, ["Monte Carlo würfelt 10.000 Verläufe mit der bisherigen Schwankung von Bitcoin um das Power Law (seltene große Sprünge inklusive, Kurs bleibt zwischen unterem Band und 4× Fair Value) und zählt, wie oft dein Plan aufgeht. Jeder Klick rechnet dieselben Verläufe, so ist ein Vergleich fair."]));
        }
      }
    }
    draw();
    BN.ui.modal("Stress-Test: Wie belastbar ist dein Plan?", body, { wide: true });
  }
  function confirmInline(where, text, ok) {
    var box = h("div", { class: "confirm" }, [text + " ", h("button", { class: "btn pri", onclick: function () { box.remove(); ok(); } }, ["Übernehmen"]), h("button", { class: "btn ghost", onclick: function () { box.remove(); } }, ["Abbrechen"])]);
    where.appendChild(box); return false;
  }

  /* ---------- Szenarien vergleichen ---------- */
  function openCompare(cfg, S) {
    var saved = BN.store.get("cmp:" + cfg.id, null), V = [{ name: "Mein Plan", I: Object.assign({}, S.I) }].concat(saved && saved.length ? saved : [{ name: "Variante B", I: Object.assign({}, S.I) }]);
    var body = h("div"), active = 1, colors = ["btc", "blue", "teal", "violet"];
    function save() { BN.store.set("cmp:" + cfg.id, V.slice(1)); }
    function draw() {
      BN.ui.clearCharts(); body.innerHTML = "";
      var res = V.map(function (v) { return cfg.calc.run(Object.assign({}, v.I, { cur: BN.state.cur })); });
      var kp = res.map(function (r, i) { return cfg.compareKpis ? cfg.compareKpis(r, V[i].I) : cfg.kpis(r, V[i].I); });
      var t = h("table", { class: "data cmp" }, [
        h("thead", {}, [h("tr", {}, [h("th", {}, [""])].concat(V.map(function (v, i) { return h("th", { class: "c" + i }, [v.name]); })))]),
        h("tbody", {}, kp[0].map(function (k, j) { return h("tr", {}, [h("td", {}, [k.label])].concat(kp.map(function (kk) { return h("td", {}, [kk[j].value]); }))); }))
      ]);
      body.appendChild(h("div", { class: "scroll" }, [t]));
      var years = []; res.forEach(function (r) { r.rows.forEach(function (x) { if (years.indexOf(x.year) < 0) years.push(x.year); }); }); years.sort();
      body.appendChild(BN.ui.chart({ type: "line", data: { labels: years, datasets: res.map(function (r, i) {
        var map = {}; var vals = cfg.stress ? cfg.stress.value(r) : r.rows.map(function (x) { return x.value; });
        r.rows.forEach(function (x, k) { map[x.year] = vals[k]; });
        return { label: V[i].name, data: years.map(function (y) { return map[y] == null ? null : map[y]; }), borderColor: BN.ui.col(colors[i]), pointRadius: 0, borderWidth: 2, tension: 0.25 };
      }) }, options: { scales: { x: {}, y: { ticks: { callback: function (v) { return BN.fmt.short(v); } } } } } }, 260));
      body.appendChild(BN.ui.tabs(V.map(function (v, i) { return { id: i, label: v.name }; }), function (i) { active = i; draw(); }, active));
      var v = V[active];
      var nm = h("input", { value: v.name, onchange: function () { v.name = nm.value || v.name; save(); draw(); } });
      var setV = function (id, val) { v.I[id] = val; if (cfg.onInput) v.I = cfg.onInput(v.I, id) || v.I; if (active === 0) { S.I = v.I; BN.store.set("in:" + cfg.id, S.I); } save(); draw(); };
      body.appendChild(h("div", { class: "row" }, [h("label", {}, ["Name "]), nm,
        V.length < 4 ? h("button", { class: "btn", onclick: function () { V.push({ name: "Variante " + "ABCD"[V.length], I: Object.assign({}, v.I) }); active = V.length - 1; save(); draw(); } }, ["+ Variante (bis 4)"]) : null,
        active > 0 && V.length > 2 ? h("button", { class: "lnk", onclick: function () { V.splice(active, 1); active = 1; save(); draw(); } }, ["Variante entfernen"]) : null,
        active > 0 ? h("button", { class: "lnk", onclick: function () { S.I = Object.assign({}, v.I); BN.store.set("in:" + cfg.id, S.I); BN.ui.toast("Als Plan übernommen – schließe den Vergleich"); } }, ["Als meinen Plan übernehmen"]) : null]));
      body.appendChild(BN.ui.form(cfg.fields(v.I), v.I, setV));
    }
    draw();
    BN.ui.modal("Szenarien vergleichen", body, { wide: true, onClose: function () { location.hash = "#" + cfg.id; BN.route(true); } });
  }

  /* ---------- Bericht ---------- */
  function openReport(cfg, S, I) {
    var res = cfg.calc.run(I), body = h("div", { class: "report" });
    var fields = cfg.fields(I), lines = [];
    body.appendChild(h("p", { class: "mut" }, ["Erstellt am " + new Date().toLocaleDateString("de-DE") + " · Kurs heute " + BN.fmt.money(BN.model.spot(BN.state.cur)) + " · Modell: " + BN.model.MODELS.find(function (m) { return m.id === I.model; }).label + (I.custom ? " mit eigenen Annahmen" : "")]));
    var hero = cfg.hero(res, I);
    body.appendChild(h("h3", {}, [hero.label + ": " + hero.value]));
    lines.push(cfg.title, hero.label + ": " + hero.value);
    body.appendChild(h("h3", {}, ["Annahmen"]));
    var ul = h("ul");
    fields.forEach(function (g) { g.items.forEach(function (x) {
      if (x.show && !x.show(I)) return; var v = I[x.id]; if (v == null || typeof v === "object") return;
      var s = x.options ? (x.options.find(function (o) { return String(o.v) === String(v); }) || {}).l : x.type === "check" ? (v ? "ja" : "nein") : x.type === "money" ? BN.fmt.money(v) : x.type === "pct" ? BN.fmt.num(v, 1) + " %" : x.type === "btc" ? BN.fmt.btc(v, 4) : String(v) + (x.suffix ? " " + x.suffix : "");
      ul.appendChild(h("li", {}, [x.label + ": " + s])); lines.push(x.label + ": " + s);
    }); });
    body.appendChild(ul);
    body.appendChild(h("h3", {}, ["Ergebnis"]));
    var k = cfg.kpis(res, I); body.appendChild(BN.ui.kpis(k)); k.forEach(function (x) { lines.push(x.label + ": " + x.value); });
    if (cfg.stress) {
      var ov = BN.stress.overview(cfg, I);
      body.appendChild(h("h3", {}, ["Stress-Test"]));
      body.appendChild(h("ul", {}, ov.list.map(function (s) { lines.push(s.label + ": " + s.metric); return h("li", {}, [(s.ok ? "✓ " : "✗ ") + s.label + " (" + s.desc + "): " + s.metric]); })));
    }
    body.appendChild(h("h3", {}, ["Jahr für Jahr"]));
    var cols = cfg.columns(res, I, function () { }).filter(function (c) { return c.def !== false; });
    var rows = cfg.rows ? cfg.rows(res) : res.rows;
    body.appendChild(h("div", { class: "scroll" }, [h("table", { class: "data" }, [h("thead", {}, [h("tr", {}, cols.map(function (c) { return h("th", {}, [c.label]); }))]),
      h("tbody", {}, rows.map(function (r, i) { return h("tr", {}, cols.map(function (c) { return h("td", {}, [String(c.fmt(r, i))]); })); }))])]));
    lines.push("", cols.map(function (c) { return c.label; }).join("\t"));
    rows.forEach(function (r, i) { lines.push(cols.map(function (c) { return c.fmt(r, i); }).join("\t")); });
    body.appendChild(h("p", { class: "disc" }, ["Projektion, keine Prognose. Keine Anlage-, Steuer- oder Rechtsberatung."]));
    BN.ui.modal("Bericht: " + cfg.title, body, { wide: true, buttons: [
      h("button", { class: "btn", onclick: function () { BN.ui.copyText(lines.join("\n")); } }, ["Als Text kopieren"]),
      h("button", { class: "btn pri", onclick: function () { document.body.classList.add("printing"); try { window.print(); } catch (e) { BN.ui.toast("Drucken ist hier gesperrt – nutze „Als Text kopieren“ oder öffne die App auf dem Umbrel."); } setTimeout(function () { document.body.classList.remove("printing"); }, 500); } }, ["Drucken / PDF"])
    ] });
  }
})(typeof window !== "undefined" ? window : globalThis);
