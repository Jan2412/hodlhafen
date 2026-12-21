/* Format, Speicher, Live-Daten */
(function (root) {
  var BN = root.BN = root.BN || {};
  var SYM = { EUR: "€", USD: "$", CHF: "CHF" };

  BN.fmt = {
    money: function (v, cur, dec) {
      cur = cur || BN.state.cur; if (v == null || !isFinite(v)) return "–";
      var s = Math.abs(v) >= 1e6 && dec === "short" ? (v / 1e6).toLocaleString("de-DE", { maximumFractionDigits: 2 }) + " Mio." :
        v.toLocaleString("de-DE", { maximumFractionDigits: typeof dec === "number" ? dec : 0, minimumFractionDigits: typeof dec === "number" ? dec : 0 });
      return SYM[cur] === "CHF" ? "CHF " + s : SYM[cur] + " " + s;
    },
    short: function (v, cur) {
      cur = cur || BN.state.cur; if (v == null || !isFinite(v)) return "–";
      var a = Math.abs(v), s;
      if (a >= 1e9) s = (v / 1e9).toLocaleString("de-DE", { maximumFractionDigits: 1 }) + " Mrd.";
      else if (a >= 1e6) s = (v / 1e6).toLocaleString("de-DE", { maximumFractionDigits: 1 }) + " Mio.";
      else if (a >= 1e4) s = Math.round(v / 1e3).toLocaleString("de-DE") + "k";
      else s = Math.round(v).toLocaleString("de-DE");
      return (SYM[cur] === "CHF" ? "CHF " : SYM[cur] + " ") + s;
    },
    num: function (v, d) { return v == null || !isFinite(v) ? "–" : v.toLocaleString("de-DE", { maximumFractionDigits: d == null ? 0 : d, minimumFractionDigits: d == null ? 0 : d }); },
    btc: function (v, d) { return BN.fmt.num(v, d == null ? 4 : d) + " BTC"; },
    pct: function (v, d) { return v == null || !isFinite(v) ? "∞" : (v * 100).toLocaleString("de-DE", { maximumFractionDigits: d == null ? 1 : d, minimumFractionDigits: d == null ? 1 : d }) + " %"; },
    esc: function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); },
    sym: function (cur) { return SYM[cur || BN.state.cur]; }
  };

  // Speicher: Browser (localStorage) als Zwischenspeicher; im Home-Assistant-Add-on zusätzlich im Add-on-Ordner (BN.server)
  var mem = {};
  BN.store = {
    get: function (k, def) {
      try { var v = localStorage.getItem("stapel:" + k); if (v != null) return JSON.parse(v); } catch (e) { if (k in mem) return JSON.parse(mem[k]); }
      return k in mem ? JSON.parse(mem[k]) : def;
    },
    set: function (k, v) { var s = JSON.stringify(v); mem[k] = s; try { localStorage.setItem("stapel:" + k, s); } catch (e) { } if (BN.server && BN.server.on) BN.server.put(k, v); if (BN.haSensor && BN.haSensor.KEYS[k]) BN.haSensor.later(); },
    del: function (k) { delete mem[k]; try { localStorage.removeItem("stapel:" + k); } catch (e) { } if (BN.server && BN.server.on) BN.server.put(k, null); },
    // Browser-Zwischenspeicher leeren (nach dem Zurückspielen einer Sicherung im Add-on)
    clearLocal: function () { mem = {}; try { localKeys().forEach(function (lk) { localStorage.removeItem(lk); }); } catch (e) { } }
  };
  function localKeys() { var out = []; for (var i = 0; i < localStorage.length; i++) { var lk = localStorage.key(i); if (lk && lk.indexOf("stapel:") === 0) out.push(lk); } return out; }

  /* Home-Assistant-Add-on: Dienst unter relativer Adresse api/… (Ingress). Ohne Add-on schlägt api/info fehl → normaler Modus. */
  BN.server = {
    on: false, info: null, timers: {},
    req: function (method, url, body) {
      var o = { method: method, headers: { "Content-Type": "application/json" }, credentials: "same-origin" };
      if (body !== undefined) o.body = JSON.stringify(body);
      return fetch(url, o).then(function (r) { if (!r.ok) return r.json().catch(function () { return {}; }).then(function (j) { throw new Error(j && j.error ? j.error : "HTTP " + r.status); }); return r.json(); });
    },
    put: function (k, v) { // pro Schlüssel kurz bündeln
      var S = BN.server; clearTimeout(S.timers[k]);
      S.timers[k] = setTimeout(function () {
        (v === null ? S.req("DELETE", "api/store/" + encodeURIComponent(k)) : S.req("PUT", "api/store/" + encodeURIComponent(k), v))
          .catch(function () { BN.ui && BN.ui.toast && BN.ui.toast("Speichern im Add-on fehlgeschlagen – bleibt im Browser"); });
      }, 300);
    },
    /* Start: Add-on fragen. Im Home-Assistant-Panel (Ingress) wird geduldig gewartet, bis das Add-on antwortet –
       etwa während es nach einem Update neu startet –, statt mit leerem Browser-Speicher loszulegen. */
    init: function (done) {
      var S = BN.server, finished = false, end = function () { if (!finished) { finished = true; done(); } };
      if (typeof fetch !== "function" || location.protocol === "file:") return end();
      var ingress = /\/api\/hassio_ingress\//.test(location.pathname), tries = 0, t = ingress ? null : setTimeout(end, 2500);
      var msg = function (txt) { var m = document.getElementById("main"); if (m && !finished) m.innerHTML = '<div class="page"><p class="mut">' + txt + "</p></div>"; };
      function apply(res) {
        var store = res[0] || {}, keys = Object.keys(store);
        if (keys.length) {
          // Das Add-on ist maßgeblich: im Browser liegengebliebene Schlüssel (z. B. auf einem anderen Gerät gelöscht) entfernen
          try { localKeys().forEach(function (lk) { if (!(lk.slice(7) in store)) localStorage.removeItem(lk); }); } catch (e) { }
          mem = {};
          keys.forEach(function (k) { var s = JSON.stringify(store[k]); mem[k] = s; try { localStorage.setItem("stapel:" + k, s); } catch (e) { } });
        }
        else { // erstes Öffnen: vorhandene Browserdaten ins Add-on übernehmen
          try { for (var i = 0; i < localStorage.length; i++) { var lk = localStorage.key(i); if (lk && lk.indexOf("stapel:") === 0) S.req("PUT", "api/store/" + encodeURIComponent(lk.slice(7)), JSON.parse(localStorage.getItem(lk))).catch(function () { }); } } catch (e) { }
        }
        if (res[1]) BN.applyMarket(res[1]);
      }
      function attempt() {
        tries++;
        S.req("GET", "api/info").then(function (info) {
          if (!info || !info.addon) throw new Error("kein Add-on");
          return Promise.all([S.req("GET", "api/store"), S.req("GET", "api/market").catch(function () { return null; })]).then(function (res) { S.info = info; apply(res); S.on = true; });
        }).then(function () {
          clearTimeout(t); var late = finished; end(); S.offline(false);
          if (late && BN.route) BN.route(true);   // Antwort kam nach dem Start ohne Add-on: mit den Daten des Add-ons neu zeichnen
        }, function () {
          S.on = false;
          if (ingress && tries < 45) { msg("Das Add-on startet gerade (zum Beispiel nach einem Update). Hodlhafen wartet darauf …"); setTimeout(attempt, 2000); return; }
          clearTimeout(t); end(); if (ingress) S.offline(true);
        });
      }
      attempt();
    },
    // Hinweis, wenn das Add-on im Panel nicht erreichbar ist: Daten fehlen dann, Eingaben bleiben nur im Browser
    offline: function (on) {
      var b = document.getElementById("offline-banner");
      if (!on) { if (b) b.remove(); return; }
      if (b) return;
      b = document.createElement("div"); b.id = "offline-banner"; b.setAttribute("role", "alert");
      b.innerHTML = "Das Add-on antwortet nicht. Deine gespeicherten Käufe und Pläne werden deshalb gerade nicht angezeigt; trag bitte nichts ein. <button type='button'>Neu laden</button>";
      b.querySelector("button").onclick = function () { location.reload(); };
      document.body.appendChild(b);
    }
  };
  BN.pushNote = function (what) { return what + " wird gespeichert."; };
  // Live-Marktdaten aus dem Add-on übernehmen
  BN.applyMarket = function (m) {
    var D = BN.model.D;
    if (m.spot && m.spot.USD) { D.spot = { USD: m.spot.USD, EUR: m.spot.EUR, CHF: m.spot.CHF }; D.live = true; var n = new Date(); D.today = new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate())); }
    if (m.history && m.history.length > 100) D.history = m.history;
    var MK = root.BN_MARKET;
    if (MK) {
      if (m.weekly && m.weekly.length > 100) MK.weekly = m.weekly;
      if (m.fng && m.fng.length) MK.fng = m.fng;
      if (m.now) { MK.now = Object.assign({}, MK.now, m.now); if (BN.market) BN.market.now = MK.now; }
      MK.asOf = new Date().toISOString().slice(0, 10);
    }
  };

  // Gespeicherte Pläne (max. 20)
  BN.plans = {
    MAX: 20,
    all: function () { return BN.store.get("plans", []); },
    list: function (type) { return BN.plans.all().filter(function (p) { return !type || p.type === type; }); },
    save: function (type, name, inputs, id) {
      var all = BN.plans.all(), now = new Date().toISOString();
      var ex = id && all.find(function (p) { return p.id === id; });
      if (ex) { ex.name = name; ex.inputs = inputs; ex.updated = now; }
      else {
        if (all.length >= BN.plans.MAX) return { error: "Maximal " + BN.plans.MAX + " Pläne. Lösche zuerst einen." };
        ex = { id: "p" + Date.now().toString(36), type: type, name: name, inputs: inputs, created: now, updated: now };
        all.push(ex);
      }
      BN.store.set("plans", all); return ex;
    },
    remove: function (id) { BN.store.set("plans", BN.plans.all().filter(function (p) { return p.id !== id; })); },
    exportAll: function () { return JSON.stringify({ app: "hodlhafen", version: 1, exported: new Date().toISOString(), plans: BN.plans.all(), purchases: BN.store.get("purchases", []), wallets: BN.store.get("wallets", []), taxRules: BN.store.get("taxRules", null), plancheckEntries: BN.store.get("plancheck:entries", []) }, null, 2); },
    importAll: function (text, mode) {   // mode: 'merge' (Standard: Buchungen ergänzen) | 'replace'
      var j = JSON.parse(text);
      if (!j || (!Array.isArray(j.plans) && !Array.isArray(j.purchases) && !Array.isArray(j.txs))) throw new Error("Keine gültige Sicherungsdatei");
      if (!j.plans) j.plans = [];
      if (!j.purchases && Array.isArray(j.txs)) j.purchases = j.txs;
      var all = BN.plans.all(), ids = {}; all.forEach(function (p) { ids[p.id] = 1; });
      j.plans.forEach(function (p) { if (!ids[p.id] && all.length < BN.plans.MAX) all.push(p); });
      BN.store.set("plans", all);
      if (Array.isArray(j.purchases) && j.purchases.length) {
        if (mode === "replace") BN.store.set("purchases", j.purchases);
        else { var cur = BN.store.get("purchases", []), seen = {}; cur.forEach(function (t) { seen[t.id] = 1; }); BN.store.set("purchases", cur.concat(j.purchases.filter(function (t) { return !seen[t.id]; }))); }
      }
      if (Array.isArray(j.wallets) && j.wallets.length) {
        if (mode === "replace") BN.store.set("wallets", j.wallets);
        else { var cw = BN.store.get("wallets", []), sw = {}; cw.forEach(function (w) { sw[w.id] = 1; }); BN.store.set("wallets", cw.concat(j.wallets.filter(function (w) { return !sw[w.id]; }))); }
      }
      if (j.taxRules) BN.store.set("taxRules", j.taxRules);
      if (Array.isArray(j.plancheckEntries) && j.plancheckEntries.length) BN.store.set("plancheck:entries", j.plancheckEntries);
      return all.length;
    }
  };

  BN.state = { cur: BN.store.get("cur", "EUR"), listeners: [] };
  BN.setCur = function (c) {
    BN.state.cur = c; BN.store.set("cur", c);
    // ganze Seite neu aufbauen, damit wirklich jede Anzeige die neue Währung nimmt; Scroll-Position bleibt
    if (BN.route) { var y = window.scrollY; BN.route(true); window.scrollTo(0, y); return; }
    BN.state.listeners.forEach(function (f) { f(); });
  };
  BN.onChange = function (f) { BN.state.listeners.push(f); };

  // Live-Kurse (nur wo fetch zu fremden Hosts erlaubt ist, z. B. auf dem Umbrel). Fehler werden still ignoriert.
  BN.live = function (done) {
    if (typeof fetch !== "function") return;
    var ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var t = setTimeout(function () { ctl && ctl.abort(); }, 6000);
    fetch("https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd,eur,chf", ctl ? { signal: ctl.signal } : {})
      .then(function (r) { return r.json(); })
      .then(function (j) {
        clearTimeout(t);
        var b = j && j.bitcoin; if (!b || !b.usd) return;
        var D = BN.model.D; D.spot = { USD: b.usd, EUR: b.eur, CHF: b.chf }; D.live = true;
        var now = new Date(); D.today = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
        var d = Math.round(BN.model.todayDay()), h = D.history;
        if (h.length && h[h.length - 1][0] < d) h.push([d, b.usd]);
        done && done();
      }).catch(function () { clearTimeout(t); });
  };
})(typeof window !== "undefined" ? window : globalThis);
