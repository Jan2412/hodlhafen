/* Netzwerk: Gebühren, Blockhöhe, Mempool, Difficulty und Halving-Countdown.
   Im Add-on über den Dienst (api/market → net), sonst direkt von mempool.space. */
(function (root) {
  var BN = root.BN = root.BN || {};
  if (!BN.page || typeof document === "undefined") return;
  var h = function () { return BN.ui.h.apply(null, arguments); };
  var F = function () { return BN.fmt; };
  var TX_VB = 141;   // typische Überweisung: 1 Eingang, 2 Ausgänge (SegWit)
  var cache = null;

  function direct() {   // ohne Add-on: gleiche Felder wie der Dienst
    var g = function (u) { return fetch("https://mempool.space/api/" + u).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }); };
    return Promise.all([g("v1/fees/recommended"), g("blocks/tip/height"), g("mempool").catch(function () { return null; }), g("v1/difficulty-adjustment").catch(function () { return null; })]).then(function (a) {
      var f = a[0], d = a[3], avg = d && d.timeAvg ? d.timeAvg / 1000 : 600, ht = +a[1], nx = (Math.floor(ht / 210000) + 1) * 210000;
      return { t: Date.now() / 1000, source: "mempool.space", height: ht, fees: { fast: f.fastestFee, half: f.halfHourFee, hour: f.hourFee, eco: f.economyFee, min: f.minimumFee },
        mempool: a[2] ? { count: a[2].count, vsize: a[2].vsize } : null,
        diff: d ? { progress: d.progressPercent, change: d.difficultyChange, remaining: d.remainingBlocks, date: d.estimatedRetargetDate ? d.estimatedRetargetDate / 1000 : null } : null, avgBlock: avg,
        halving: { height: nx, blocks: nx - ht, eta: Date.now() / 1000 + (nx - ht) * avg, subsidy: 50 / Math.pow(2, Math.floor(ht / 210000)), progress: (ht % 210000) / 2100 } };
    });
  }
  function load() {
    if (BN.server && BN.server.on) return BN.server.req("GET", "api/market").then(function (m) { if (!m.net) throw new Error("Noch keine Netzwerkdaten – das Add-on holt sie alle paar Minuten."); return m.net; });
    return direct();
  }

  function render(el) {
    function draw(net, err) {
      el.innerHTML = "";
      el.appendChild(h("header", { class: "phead" }, [h("div", { class: "crumb" }, ["Analyse / Netzwerk"]), h("h1", {}, ["Netzwerk"]),
        h("p", { class: "lead" }, ["Was kostet eine Überweisung gerade, und wann kommt das nächste Halving?"])]));
      if (!net) { el.appendChild(h("section", { class: "card" }, [h("p", { class: err ? "" : "mut" }, [err ? "Netzwerkdaten nicht abrufbar: " + err : "Lade Netzwerkdaten …"])])); return; }
      var cur = BN.state.cur, spot = BN.model.spot(cur), fe = net.fees;
      var cost = function (r) { return F().money(r * TX_VB / 1e8 * spot, cur, 2); };
      var low = fe.eco <= 3, tone = fe.fast <= 5 ? "good" : fe.fast <= 20 ? "warn" : "bad";
      el.appendChild(h("section", { class: "result" }, [
        h("div", { class: "hero t-" + tone }, [h("div", { class: "hv" }, [fe.fast + " sat/vB"]), h("div", { class: "hl" }, ["Gebühr für den nächsten Block"]),
          h("p", {}, ["Eine typische Überweisung kostet damit etwa " + cost(fe.fast) + ", wer eine Stunde warten kann " + cost(fe.hour) + ". " +
            (low ? "Die Gebühren sind niedrig: eine gute Zeit, um Bitcoin auf die Hardware-Wallet zu schieben oder kleine Beträge zusammenzulegen." : fe.fast > 20 ? "Das Netz ist gerade voll. Wer nicht eilt, wartet besser." : "")])]),
        BN.ui.kpis([
          { label: "Schnell", value: fe.fast + " sat/vB", sub: "nächster Block · " + cost(fe.fast) },
          { label: "In 30 Minuten", value: fe.half + " sat/vB", sub: cost(fe.half) },
          { label: "In 1 Stunde", value: fe.hour + " sat/vB", sub: cost(fe.hour) },
          { label: "Sparsam", value: fe.eco + " sat/vB", sub: "kann dauern · " + cost(fe.eco) }
        ])]));
      var hv = net.halving, d = net.diff, eta = new Date(hv.eta * 1000), days = Math.round((hv.eta * 1000 - Date.now()) / 864e5);
      var bar = h("div", { style: "height:10px;border-radius:6px;background:var(--bg2);overflow:hidden;margin:10px 0" }, [h("div", { style: "height:100%;width:" + Math.min(100, hv.progress).toFixed(1) + "%;background:var(--btc,#f2a900)" })]);
      el.appendChild(h("section", { class: "card" }, [h("h2", {}, ["Nächstes Halving"]),
        BN.ui.kpis([
          { label: "Noch", value: F().num(hv.blocks, 0) + " Blöcke", sub: "bis Block " + F().num(hv.height, 0) },
          { label: "Voraussichtlich", value: eta.toLocaleDateString("de-DE", { month: "long", year: "numeric" }), sub: "in etwa " + F().num(days, 0) + " Tagen" },
          { label: "Belohnung je Block", value: F().num(hv.subsidy, 3) + " → " + F().num(hv.subsidy / 2, 4) + " BTC" }
        ]), bar,
        h("p", { class: "mut sm" }, [F().num(hv.progress, 1) + " % der laufenden Epoche geschafft. Die Schätzung rechnet mit " + F().num((net.avgBlock || 600) / 60, 1) + " Minuten je Block (Durchschnitt der laufenden Difficulty-Periode)."])]));
      el.appendChild(h("section", { class: "card" }, [h("h2", {}, ["Blockchain und Mempool"]),
        BN.ui.kpis([
          { label: "Blockhöhe", value: F().num(net.height, 0) },
          net.mempool ? { label: "Unbestätigt", value: F().num(net.mempool.count, 0) + " Tx", sub: F().num((net.mempool.vsize || 0) / 1e6, 1) + " MvB ≈ " + F().num((net.mempool.vsize || 0) / 1e6, 0) + " Blöcke" } : null,
          d ? { label: "Nächste Difficulty-Anpassung", value: (d.change >= 0 ? "+" : "−") + F().num(Math.abs(d.change), 2) + "\u00a0%", sub: "in " + F().num(d.remaining, 0) + " Blöcken" + (d.date ? ", etwa " + new Date(d.date * 1000).toLocaleDateString("de-DE") : "") } : null
        ].filter(Boolean)),
        h("p", { class: "mut sm" }, ["Quelle: " + net.source + ", Stand " + new Date(net.t * 1000).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) + " Uhr. Kosten in " + cur + " für eine typische Überweisung mit " + TX_VB + " vB. " + (BN.server && BN.server.on ? "Die Werte gibt es auch als Sensoren in Home Assistant." : "")]),
        h("button", { class: "btn", onclick: function () { cache = null; go(); } }, ["Aktualisieren"])]));
      el.appendChild(h("p", { class: "disc" }, ["Gebühren ändern sich schnell. Prüfe sie vor dem Senden in deiner Wallet."]));
    }
    function go() {
      if (cache && Date.now() - cache.at < 60000) return draw(cache.net);
      draw(null);
      load().then(function (net) { cache = { net: net, at: Date.now() }; if (el.isConnected) draw(net); }).catch(function (e) { if (el.isConnected) draw(null, e.message); });
    }
    BN.onChange(function () { if (el.isConnected && cache) draw(cache.net); });
    go();
  }

  BN.page("netzwerk", { title: "Netzwerk", group: "Analyse", render: render });
})(typeof window !== "undefined" ? window : globalThis);
