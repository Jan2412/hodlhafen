/* App-Gerüst: Seitenregister, Navigation, Routing, Startseite, Meine Daten */
(function (root) {
  var BN = root.BN = root.BN || {};
  var pages = {}, order = [];
  BN.page = function (id, def) { pages[id] = def; order.push(id); };
  BN.pages = pages;

  var GROUPS = ["Strategien", "Mein Bitcoin", "Analyse", "Tools"];
  var PREF = ["dca", "fire", "bbd", "entnahme", "haushalt", "smartdca", "assistent", "kaeufe", "steuer", "plancheck", "vermoegen", "chart", "powerlaw", "indikatoren", "netzwerk", "news", "vergleich", "welt", "kursrechner", "breakeven", "sats"];
  var HIDE = { tools: 1 };   // „Alle Tools“ steht unten als Link, nicht in der Gruppe
  var ICONS = {   // schlichte Linien-Symbole je Gruppe
    "Strategien": "M4 19V9m6 10V5m6 14v-7m4 7H2",
    "Mein Bitcoin": "M3 7h15a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7zm0 0 2-3h11v3M16 13h1",
    "Analyse": "M3 17l5-6 4 3 7-9M15 5h4v4",
    "Tools": "M5 4h14v16H5zM8 8h8M8 12h3m2 0h3M8 16h3m2 0h3"
  };
  function icon(g) { var s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", "0 0 22 22"); s.setAttribute("aria-hidden", "true"); s.setAttribute("class", "ngi"); var p = document.createElementNS("http://www.w3.org/2000/svg", "path"); p.setAttribute("d", ICONS[g] || ""); s.appendChild(p); return s; }

  function h() { return BN.ui.h.apply(null, arguments); }

  function nav() {
    var cur = (location.hash || "#start").slice(1), curGroup = pages[cur] && pages[cur].group;
    if (cur === "profis") curGroup = "Analyse";
    var openState = BN.store.get("nav:open", {});
    var n = document.getElementById("nav"); n.innerHTML = "";
    n.appendChild(h("a", { href: "#start", class: "brand" }, [h("span", { class: "logo", "aria-hidden": "true" }, ["₿"]), h("span", {}, ["Hodlhafen"])]));
    GROUPS.forEach(function (g) {
      var items = order.filter(function (id) { return pages[id].group === g && pages[id].nav !== false && !HIDE[id]; })
        .sort(function (a, b) { var x = PREF.indexOf(a), y = PREF.indexOf(b); return (x < 0 ? 99 : x) - (y < 0 ? 99 : y); });
      if (!items.length) return;
      var open = g === curGroup || (openState[g] != null ? openState[g] : g === "Strategien");
      var list = h("div", { class: "ngitems", id: "ng-" + g.replace(/\W/g, "") }, items.map(function (id) {
        return h("a", { href: "#" + id, class: id === cur || (id === "indikatoren" && cur === "profis") ? "on" : "" }, [pages[id].title]);
      }));
      var head = h("button", { type: "button", class: "nghead", "aria-expanded": open ? "true" : "false", "aria-controls": list.id, onclick: function () {
        var st = BN.store.get("nav:open", {}); st[g] = !(head.getAttribute("aria-expanded") === "true"); BN.store.set("nav:open", st);
        head.setAttribute("aria-expanded", st[g] ? "true" : "false"); grp.classList.toggle("open", st[g]);
      } }, [icon(g), h("span", {}, [g]), h("span", { class: "chev", "aria-hidden": "true" }, ["›"])]);
      var grp = h("div", { class: "ng" + (open ? " open" : "") }, [head, list]);
      n.appendChild(grp);
    });
    n.appendChild(h("div", { class: "navfoot" }, [
      h("a", { href: "#tools", class: cur === "tools" ? "on" : "" }, ["Alle Seiten"]),
      h("a", { href: "#daten", class: cur === "daten" ? "on" : "" }, ["Meine Daten"])
    ]));
  }
  function topbar() {
    var t = document.getElementById("top"); t.innerHTML = "";
    var D = BN.model.D, c = BN.state.cur;
    t.appendChild(h("div", { class: "spot" }, [h("span", { class: "dot " + (D.live ? "live" : "") }), "BTC ", h("b", {}, [BN.fmt.money(BN.model.spot(c))]),
      h("small", { class: "mut" }, [D.live ? (BN.server.on ? " live · Add-on" : " live") : " Stand " + D.today.toLocaleDateString("de-DE")])]));
    t.appendChild(h("div", { class: "seg small", role: "group", "aria-label": "Währung" }, ["EUR", "USD", "CHF"].map(function (k) {
      return h("button", { type: "button", class: k === c ? "on" : "", onclick: function () { BN.setCur(k); } }, [k]);
    })));
    t.appendChild(h("button", { class: "btn ghost menu", "aria-label": "Menü", onclick: function () { document.body.classList.toggle("navopen"); } }, ["Menü"]));
  }

  /* Zwischenspeicher auf den Stand des Add-ons bringen, wenn die App wieder in den Vordergrund kommt (Handy und PC im Wechsel) */
  function applyStored() {
    BN.state.cur = BN.store.get("cur", "EUR");
    BN.model.setFloor(BN.store.get("pl:floor", null) || BN.model.FLOOR_DEFAULT);   // eigener Faktor fürs untere Band
  }
  function watchDevices() {
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "hidden") { BN.server.flush(true); return; }
      BN.server.refresh().then(function (keys) {
        if (!keys.some(BN.store.isData)) return;
        applyStored();
        if (document.querySelector(".modalbg")) return;   // offener Dialog: nicht wegzeichnen, Speichern liest den neuen Stand
        var y = window.scrollY; BN.route(true); window.scrollTo(0, y);
      });
    });
    window.addEventListener("pagehide", function () { BN.server.flush(true); });
  }

  var lastRoute = null;
  BN.route = function (force) {
    var id = (location.hash || "#start").slice(1);
    if (!pages[id]) id = "start";
    if (!force && id === lastRoute) return;
    var moved = id !== lastRoute;
    lastRoute = id;
    document.body.classList.remove("navopen");
    BN.ui.clearCharts();
    if (moved) document.querySelectorAll(".modalbg").forEach(function (m) { m.remove(); });   // offene Dialoge gehören zur alten Seite
    var main = document.getElementById("main"); main.innerHTML = "";
    BN.state.listeners = [];
    nav(); topbar();
    var el = h("div", { class: "page p-" + id }); main.appendChild(el);
    try { pages[id].render(el); } catch (e) { el.appendChild(h("pre", { class: "err" }, ["Fehler: " + e.message])); console.error(e); }
    document.title = pages[id].title + " · Hodlhafen";
    main.focus({ preventScroll: true }); window.scrollTo(0, 0);
  };

  // Startseite
  BN.page("start", {
    title: "Übersicht", group: "", nav: false,
    render: function (el) {
      var m = BN.model, c = BN.state.cur, fair = m.fairToday(c), spot = m.spot(c), pos = spot / fair;
      var zone = pos < 0.5 ? "Kaufzone" : pos < 0.8 ? "Günstig" : pos < 1.5 ? "Fair" : pos < 2.5 ? "Teuer" : "Überhitzt";
      el.appendChild(h("header", { class: "phead hero-home" }, [
        h("h1", {}, ["Wie lange trägt dich dein Bitcoin?"]),
        h("p", { class: "lead" }, ["Plane Sparen, Entnehmen und Beleihen mit dem Power Law, prüfe deinen Plan gegen Crashs und 10.000 simulierte Kursverläufe."])
      ]));
      el.appendChild(BN.ui.kpis([
        { label: "Kurs heute", value: BN.fmt.money(spot), sub: m.D.live ? "live" : "Snapshot " + m.D.today.toLocaleDateString("de-DE") },
        { label: "Fair Value (Power Law)", value: BN.fmt.money(fair), sub: "Kurs = " + BN.fmt.num(pos, 2) + "× Fair Value" },
        { label: "Unteres Band", value: BN.fmt.money(fair * m.PL.floor), sub: BN.model.floorTxt() + " Fair Value" },
        { label: "Zone", value: zone, tone: pos < 0.8 ? "good" : pos < 1.5 ? "neutral" : "bad" }
      ]));
      var cards = [
        ["assistent", "Plan-Assistent", "Ein paar Fragen, dann der passende Rechner."],
        ["dca", "DCA-Plan", "Regelmäßig kaufen: Was wird aus deiner Sparrate?"],
        ["fire", "FIRE-Rechner", "Ab wann kannst du aufhören zu arbeiten?"],
        ["bbd", "Buy. Borrow. Die.", "Beleihen statt verkaufen – mit LTV-Risiko im Crash."],
        ["entnahme", "Entnahmeplan", "Wie lange reicht dein Bitcoin bei Entnahmen?"],
        ["haushalt", "Haushaltsplan", "Bitcoin, Rente, ETF und Partner zusammen."]
      ];
      el.appendChild(h("div", { class: "cards" }, cards.map(function (x) {
        var ok = !!pages[x[0]];
        return h(ok ? "a" : "div", { href: ok ? "#" + x[0] : null, class: "tile" + (ok ? "" : " off") }, [h("b", {}, [x[1]]), h("span", {}, [x[2]]), ok ? null : h("small", { class: "mut" }, ["in Arbeit"])]);
      })));
      var halv = [2028, 2032, 2036].map(function (y) { return y; });
      el.appendChild(h("p", { class: "mut sm" }, ["Nächstes Halving voraussichtlich im Frühjahr " + halv[0] + ". Fair Value: log10(P) = −16,180 + 5,592 · log10(Tage seit 1.1.2009)."]));
    }
  });

  // Meine Daten: Sicherung, Import
  // Gemeinsame Annahmen aller Rechner (BN.shared aus calcpage.js)
  function sharedCard() {
    var SH = BN.shared, g = SH.get(), v = g.v || {}, F = BN.fmt;
    var show = {
      model: function (x) { var m = BN.model.MODELS.find(function (m) { return m.id === x; }); return m ? m.label : x; },
      custom: function (x) { return x ? "an (Faktor " + F.num(x.factor || 1, 2) + ")" : "aus"; },
      inflation: function (x) { return F.num(+x, 1) + " % im Jahr"; },
      taxCountry: function (x) { var t = BN.calc.fire.TAX[x]; return t ? t.label : x; },
      taxRate: function (x) { return F.num(+x, 1) + " %"; }
    };
    var on = h("input", { type: "checkbox", id: "shared-on", checked: SH.on(), onchange: function () { SH.setOn(on.checked); BN.route(true); } });
    var rows = Object.keys(SH.FIELDS).map(function (k) {
      return h("tr", {}, [h("td", {}, [SH.FIELDS[k].label]), h("td", {}, [k in v ? show[k](v[k]) : h("span", { class: "mut" }, ["noch nicht festgelegt, jeder Rechner nutzt seinen Wert"])])]);
    });
    return h("section", { class: "card", id: "gemeinsam" }, [h("h2", {}, ["Gemeinsame Annahmen"]),
      h("p", { class: "mut sm" }, ["Kursmodell, eigene Kursannahmen, Inflation und Steuer gelten in allen Rechnern gleich. Änderst du einen Wert in einem Rechner, übernehmen ihn die anderen beim nächsten Öffnen. Der Faktor fürs untere Band gilt ohnehin überall."]),
      h("label", { class: "chk" }, [on, " Annahmen in allen Rechnern gemeinsam verwenden"]),
      SH.on() ? h("div", { class: "tblw" }, [h("div", { class: "scroll" }, [h("table", { class: "data" }, [h("tbody", {}, rows)])])]) : null,
      SH.on() ? h("button", { class: "lnk", onclick: function () { SH.reset(); BN.route(true); } }, ["Gemeinsame Werte vergessen"]) : null]);
  }

  BN.page("daten", {
    title: "Meine Daten", group: "", nav: false,
    render: function (el) {
      var plans = BN.plans.all();
      el.appendChild(h("header", { class: "phead" }, [h("h1", {}, ["Meine Daten"]), h("p", { class: "lead" }, [BN.server.on ? "Deine Daten liegen im Home-Assistant-Add-on. Eine zusätzliche Sicherung als Datei schadet nie." : "Alles liegt nur in diesem Browser. Sichere es ab und zu als Datei."])]));
      el.appendChild(h("section", { class: "card" }, [h("h2", {}, [plans.length + " gespeicherte Pläne (max. " + BN.plans.MAX + ")"]),
        plans.length ? h("ul", { class: "plist" }, plans.map(function (p) {
          return h("li", {}, [h("a", { href: "#" + p.type, onclick: function () { BN.store.set("in:" + p.type, p.inputs); BN.store.set("plan:" + p.type, p.id); } }, [p.name]),
            h("small", { class: "mut" }, [" " + ((pages[p.type] || {}).title || p.type) + " · " + new Date(p.updated).toLocaleDateString("de-DE")]),
            h("button", { class: "lnk", onclick: function () { BN.plans.remove(p.id); BN.route(true); } }, ["Löschen"])]);
        })) : h("p", { class: "mut" }, ["Noch keine Pläne gespeichert."])]));
      el.appendChild(sharedCard());
      var S = BN.server;
      if (S.on) el.appendChild(h("section", { class: "card" }, [h("h2", {}, ["Home-Assistant-Add-on"]),
        h("p", {}, ["Deine Daten liegen im Add-on (Version " + S.info.version + ") und sind Teil der Home-Assistant-Backups. Kurse kommen live. KI-Einordnung in Live-News: " + (S.info.news ? "an" : "aus (kein API-Schlüssel)") + "."])]));
      if (S.on && S.info.haSensors) {
        var sl = h("div", {}, [h("p", { class: "mut" }, ["Lade Sensoren …"])]);
        el.appendChild(h("section", { class: "card", id: "ha-sensoren" }, [h("h2", {}, ["Sensoren in Home Assistant"]),
          h("p", { class: "mut sm" }, ["Das Add-on meldet diese Werte alle paar Minuten an Home Assistant. Du findest sie unter Einstellungen → Entitäten und kannst sie in Dashboards und eigenen Automationen nutzen. Bestand, Gewinn und Steuerfrei-Termine kommen aus „Meine Käufe“ und werden aktualisiert, sobald du dort etwas änderst."]), sl]));
        BN.server.req("GET", "api/ha").then(function (r) {
          sl.innerHTML = "";
          if (r.error) sl.appendChild(h("p", { class: "sm" }, ["⚠ Letzte Meldung fehlgeschlagen: " + r.error]));
          sl.appendChild(r.states.length ? h("div", { class: "tblw" }, [h("div", { class: "scroll" }, [h("table", { class: "data" }, [h("tbody", {}, r.states.map(function (x) {
            var v = typeof x.state === "number" ? x.state.toLocaleString("de-DE", { maximumFractionDigits: x.unit === "BTC" ? 8 : x.unit === "×" ? 3 : 2 }) : /^\d{4}-\d\d-\d\d$/.test(x.state) ? x.state.split("-").reverse().join(".") : x.state;
            return h("tr", {}, [h("td", {}, [x.name]), h("td", {}, [v + (x.unit ? " " + x.unit : "")]), h("td", {}, [h("code", {}, [x.id])])]);
          }))])])]) : h("p", { class: "mut" }, ["Noch keine Werte (der Kurs fehlt noch)."]));
          if (r.last) sl.appendChild(h("p", { class: "mut sm" }, ["Zuletzt gemeldet: " + new Date(r.last * 1000).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) + " Uhr"]));
        }).catch(function () { sl.innerHTML = ""; sl.appendChild(h("p", { class: "mut" }, ["Sensoren nicht abrufbar."])); });
      }
      if (S.on && S.info.backups) {
        var bl = h("div", {}, [h("p", { class: "mut" }, ["Lade Sicherungen …"])]);
        el.appendChild(h("section", { class: "card" }, [h("h2", {}, ["Tagessicherungen"]),
          h("p", { class: "mut sm" }, ["Das Add-on sichert deinen Datenstand einmal am Tag, bevor er zum ersten Mal geändert wird, und behält die letzten 14 Tage. Beim Zurückspielen wird der aktuelle Stand vorher ebenfalls gesichert, du kannst also jederzeit zurück."]), bl]));
        S.req("GET", "api/backups").then(function (list) {
          bl.innerHTML = "";
          if (!list.length) { bl.appendChild(h("p", { class: "mut" }, ["Noch keine Sicherung vorhanden. Die erste entsteht, sobald du heute etwas änderst."])); return; }
          bl.appendChild(h("ul", { class: "plist" }, list.map(function (b) {
            var when = b.before_restore ? new Date(b.time * 1000).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" }) + " (vor dem Zurückspielen)" : new Date(b.date + "T12:00:00").toLocaleDateString("de-DE", { weekday: "short", day: "numeric", month: "long", year: "numeric" });
            return h("li", {}, [h("b", {}, [when]),
              h("small", { class: "mut" }, [" " + b.purchases + " Buchungen · " + b.wallets + " Wallets · " + b.plans + " Pläne"]),
              h("button", { class: "lnk", onclick: function (ev) {
                var btn = ev.currentTarget; if (btn.dataset.sure !== "1") { btn.dataset.sure = "1"; btn.textContent = "Wirklich zurückspielen? Nochmal klicken"; return; }
                btn.disabled = true;
                S.req("POST", "api/backups/restore", { name: b.name }).then(function () {
                  BN.store.clearLocal(); BN.ui.toast("Sicherung zurückgespielt – lade neu …"); setTimeout(function () { location.reload(); }, 600);
                }).catch(function (e) { btn.disabled = false; BN.ui.toast("Zurückspielen fehlgeschlagen: " + e.message); });
              } }, ["Zurückspielen"])]);
          })));
        }).catch(function () { bl.innerHTML = ""; bl.appendChild(h("p", { class: "mut" }, ["Sicherungen konnten nicht geladen werden."])); });
      }
      var ta = h("textarea", { rows: 6, placeholder: "Sicherung hier einfügen …", style: "width:100%" });
      var file = h("input", { type: "file", accept: ".json,application/json", onchange: function () { var fr = new FileReader(); fr.onload = function () { ta.value = fr.result; }; if (file.files[0]) fr.readAsText(file.files[0]); } });
      el.appendChild(h("section", { class: "card" }, [h("h2", {}, ["Sichern und wiederherstellen"]),
        h("div", { class: "row" }, [
          h("button", { class: "btn pri", onclick: function () { BN.ui.download("hodlhafen-sicherung-" + new Date().toISOString().slice(0, 10) + ".json", BN.plans.exportAll()); } }, ["Als Datei sichern"]),
          h("button", { class: "btn", onclick: function () { BN.ui.copyText(BN.plans.exportAll()); } }, ["Sicherung kopieren"])]),
        h("p", { class: "mut sm" }, ["Wiederherstellen: Datei wählen oder Text einfügen. „Ergänzen“ behält alles Vorhandene und fügt nur Neues hinzu. „Ersetzen“ überschreibt Käufe, Wallets, Steuerregeln, Monatseinträge und Gesamtvermögen mit der Sicherung; Pläne werden ergänzt."]), file, ta,
        h("div", { class: "row" }, [
          h("button", { class: "btn", onclick: function () { try { var n = BN.plans.importAll(ta.value, "merge"); BN.ui.toast("Ergänzt – " + n + " Pläne vorhanden"); BN.route(true); } catch (e) { BN.ui.toast(e.message); } } }, ["Ergänzen"]),
          h("button", { class: "btn ghost", onclick: function (ev) {
            var b = ev.currentTarget; if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Wirklich ersetzen? Nochmal klicken"; return; }
            try { var n = BN.plans.importAll(ta.value, "replace"); BN.ui.toast("Ersetzt – " + n + " Pläne vorhanden"); BN.route(true); } catch (e) { BN.ui.toast(e.message); } } }, ["Ersetzen …"])])]));
    }
  });

  /* Im Home-Assistant-Add-on (Ingress, gleiche Herkunft) Hell/Dunkel und die Grundfarben des aktiven HA-Themes übernehmen */
  var HA_VARS = { "--bg": "--primary-background-color", "--card": "--card-background-color", "--nav": "--sidebar-background-color",
    "--bg2": "--secondary-background-color", "--ink": "--primary-text-color", "--mut": "--secondary-text-color", "--line": "--divider-color" };
  BN.syncHaTheme = function () {
    try {
      if (window.parent === window) return false;
      var pd = window.parent.document, ha = pd.querySelector("home-assistant"), root = document.documentElement;
      var dark = ha && ha.hass && ha.hass.themes ? !!ha.hass.themes.darkMode : null;
      var before = root.dataset.theme + "|" + root.getAttribute("style");
      if (dark != null) root.dataset.theme = dark ? "dark" : "light";
      var cs = window.parent.getComputedStyle(pd.documentElement);
      Object.keys(HA_VARS).forEach(function (k) { var v = cs.getPropertyValue(HA_VARS[k]).trim(); if (v) root.style.setProperty(k, v); else root.style.removeProperty(k); });
      return before !== root.dataset.theme + "|" + root.getAttribute("style");
    } catch (e) { return false; }  // nicht eingebettet oder fremde Herkunft: eigene Farben nach Systemeinstellung
  };

  BN.start = function () {
    BN.syncHaTheme();
    try {
      if (window.parent !== window) {
        var resync = function () { if (BN.syncHaTheme()) BN.route(true); };   // Diagramme lesen die Farben beim Zeichnen
        new window.parent.MutationObserver(resync).observe(window.parent.document.documentElement, { attributes: true, attributeFilter: ["style", "class"] });
        document.addEventListener("visibilitychange", resync);
      }
    } catch (e) { }
    window.addEventListener("hashchange", function () { BN.route(); });
    watchDevices();
    BN.server.init(function () {
      applyStored();
      BN.route(true);
      if (!BN.server.on) BN.live(function () { BN.route(true); });
      else { if (BN.server.info && BN.server.info.haSensors) BN.haSensor.sync(); setInterval(function () { BN.server.req("GET", "api/market").then(function (m) { BN.applyMarket(m); topbar(); }).catch(function () { }); }, 5 * 60000); }
    });
  };
})(typeof window !== "undefined" ? window : globalThis);
