/* Bitcoin-Käufe (#kaeufe): Buchungsliste, Wallets, Sparplan, Startbestand, CSV-Import, Abgleich, Herkunft, Export.
   Rechenlogik kommt aus BN.ledger (js/core/ledger.js), CSV aus BN.csvimport. Reine Hilfsfunktionen liegen in BN.kaeufe (Node-testbar). */
(function (root) {
  var BN = root.BN = root.BN || {};
  var K = BN.kaeufe = {};
  var OUT = { sell: 1, spend: 1, fee: 1, transfer: 1 };

  /* ================= Reine Hilfsfunktionen ================= */
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  K.addMonths = function (date, n, day) {
    var y = +date.slice(0, 4), m = +date.slice(5, 7) - 1 + n, d = day || +date.slice(8, 10);
    y += Math.floor(m / 12); m = ((m % 12) + 12) % 12;
    var last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return y + "-" + pad(m + 1) + "-" + pad(Math.min(d, last));
  };
  K.r8 = function (x) { return Math.round(x * 1e8) / 1e8; };
  K.walletName = function (ws, id) { var w = (ws || []).find(function (x) { return x.id === id; }); return w ? w.name : (id ? "unbekannte Wallet" : "–"); };
  K.dupKey = function (tx) { return tx.date + "|" + K.r8(Math.abs(+tx.btc || 0)).toFixed(8) + "|" + (tx.wallet || ""); };

  /* Sparplan → Käufe. p: {amount, cur, start:'YYYY-MM', months, day, wallet, feePct}. priceAt(date, cur) → Kurs je BTC */
  K.planTxs = function (p, today, priceAt, existing) {
    var out = [], future = 0, dup = 0, keys = {};
    (existing || []).forEach(function (t) { keys[K.dupKey(t)] = 1; });
    var day = Math.max(1, Math.min(28, +p.day || 1)), n = Math.max(0, Math.min(600, Math.round(+p.months || 0)));
    for (var i = 0; i < n; i++) {
      var date = K.addMonths(p.start + "-01", i, day);
      if (date > today) { future++; continue; }
      var price = priceAt(date, p.cur);
      if (!(price > 0)) continue;
      var tx = { id: (BN.ledger ? BN.ledger.uid("p") : "p" + i), type: "buy", date: date, wallet: p.wallet, btc: K.r8(p.amount * (1 - (+p.feePct || 0) / 100) / price), fiat: Math.round(p.amount * 100) / 100, cur: p.cur, source: "plan", note: "Sparplan" };
      if (keys[K.dupKey(tx)]) { dup++; continue; }
      out.push(tx);
    }
    return { txs: out, future: future, dup: dup };
  };

  /* Prüfen einer Buchung vor dem Speichern */
  K.validate = function (tx, txs, wallets, today) {
    var e = [], w = [], T = BN.ledger.TYPES, ids = {};
    (wallets || []).forEach(function (x) { ids[x.id] = x; });
    if (!T[tx.type]) e.push("Wähle eine Art der Buchung.");
    var dOk = /^\d{4}-\d{2}-\d{2}$/.test(tx.date || "") && !isNaN(Date.parse(tx.date + "T00:00:00Z"));
    if (!dOk) e.push("Das Datum fehlt oder ist ungültig.");
    else if (tx.date > today) e.push("Das Datum liegt in der Zukunft. Trag nur Buchungen ein, die schon passiert sind.");
    else if (tx.date < "2009-01-03") e.push("Vor dem 3. Januar 2009 gab es noch keine Bitcoin.");
    if (!tx.wallet || !ids[tx.wallet]) e.push("Wähle eine Wallet.");
    if (!(tx.btc > 0)) e.push("Gib eine Menge größer als 0 BTC ein.");
    else if (tx.btc > 21e6) e.push("Mehr als 21 Millionen BTC gibt es nicht.");
    if (tx.fiat != null && !(tx.fiat >= 0)) e.push("Der Betrag darf nicht negativ sein.");
    if (tx.type === "buy" && (tx.fiat == null || !(tx.fiat > 0))) e.push("Trag ein, was du bezahlt hast – oder übernimm den Kurs vom Tag.");
    if (tx.type === "transfer") {
      if (!tx.toWallet || !ids[tx.toWallet]) e.push("Wähle die Ziel-Wallet der Umbuchung.");
      else if (tx.toWallet === tx.wallet) e.push("Start- und Ziel-Wallet sind gleich.");
      if (tx.feeBtc != null && !(tx.feeBtc >= 0)) e.push("Die Netzwerkgebühr darf nicht negativ sein.");
      else if (tx.feeBtc > 0 && tx.btc > 0 && tx.feeBtc >= tx.btc) w.push("Die Netzwerkgebühr ist größer als die umgebuchte Menge – Tippfehler?");
    }
    if (e.length) return { errors: e, warnings: w };
    var others = (txs || []).filter(function (t) { return t.id !== tx.id; });
    if (OUT[tx.type]) {
      var upto = others.filter(function (t) { return t.date <= tx.date; });
      var bal = BN.ledger.compute(upto).balances[tx.wallet] || 0, need = tx.btc + (tx.type === "transfer" ? (+tx.feeBtc || 0) : 0);
      if (need > bal + 1e-8) w.push("In „" + K.walletName(wallets, tx.wallet) + "“ liegen am " + fd(tx.date) + " laut Liste nur " + fb(bal) + " BTC – du buchst " + fb(need) + " BTC ab. Speichern geht trotzdem; vermutlich fehlt ein Kauf oder eine Umbuchung.");
    }
    if (tx.fiat > 0 && tx.btc > 0 && BN.model && BN.model.D && BN.model.D.history.length && (tx.type === "buy" || tx.type === "sell")) {
      var mkt = BN.ledger.priceAt(tx.date, tx.cur || "EUR"), mine = tx.fiat / tx.btc;
      if (mkt > 0 && (mine / mkt > 1.6 || mine / mkt < 0.6)) w.push("Dein Preis je BTC (" + BN.fmt.money(mine, tx.cur) + ") weicht stark vom Kurs an dem Tag ab (etwa " + BN.fmt.money(mkt, tx.cur) + "). Tippfehler bei Menge oder Betrag?");
    }
    if (others.some(function (t) { return K.dupKey(t) === K.dupKey(tx); })) w.push("Es gibt schon eine Buchung mit gleichem Datum, gleicher Menge und gleicher Wallet.");
    return { errors: e, warnings: w };
  };

  /* Zusätzliche Prüfungen für die Warnliste */
  K.checks = function (txs, wallets, today) {
    var ids = {}, out = []; (wallets || []).forEach(function (w) { ids[w.id] = 1; });
    txs.forEach(function (t) {
      if (t.date > today) out.push({ tx: t.id, date: t.date, text: "Buchung liegt in der Zukunft." });
      if (!ids[t.wallet]) out.push({ tx: t.id, date: t.date, text: "Die Wallet dieser Buchung gibt es nicht mehr." });
      if (t.type === "transfer" && (!t.toWallet || !ids[t.toWallet])) out.push({ tx: t.id, date: t.date, text: "Umbuchung ohne gültige Ziel-Wallet." });
      if (t.type === "buy" && !(t.fiat > 0)) out.push({ tx: t.id, date: t.date, text: "Kauf ohne Betrag – der Einstand wird mit 0 gerechnet." });
      if (t.estimated) out.push({ tx: t.id, date: t.date, text: "Betrag wurde beim Import aus dem Tageskurs geschätzt – bitte mit deinem Beleg prüfen.", soft: true });
    });
    return out;
  };

  /* Kennzahlen */
  K.summary = function (txs, wallets, cur, rules, today) {
    var L = BN.ledger, res = L.compute(txs, { cur: cur }), spot = BN.model.spot(cur), value = res.total * spot;
    var hold = L.holdings(res, rules, today, spot), next = null, nextBtc = 0, freeBtc = 0, noRule = true;
    hold.forEach(function (l) {
      if (l.freeFrom != null) noRule = false;
      if (l.free) { freeBtc += l.btc; return; }
      if (l.freeFrom && (!next || l.freeFrom < next)) { next = l.freeFrom; nextBtc = 0; }
      if (l.freeFrom && l.freeFrom === next) nextBtc += l.btc;
    });
    var byWallet = (wallets || []).map(function (w) {
      var lots = res.lots.filter(function (l) { return l.wallet === w.id; });
      var btc = res.balances[w.id] || 0, cost = lots.reduce(function (a, l) { return a + l.cost; }, 0);
      return { id: w.id, name: w.name, kind: w.kind, btc: btc, value: btc * spot, cost: cost, n: txs.filter(function (t) { return t.wallet === w.id || t.toWallet === w.id; }).length };
    });
    // Nächste Freiwerdung: Datum nach Ablauf (Haltefrist „mehr als“ → Tag danach)
    var nextDay = next ? K.addDays(next, 1) : null;
    return { res: res, total: res.total, spot: spot, value: value, cost: res.costBasis, gain: value - res.costBasis, avg: res.avgPrice,
      next: nextDay, nextBtc: nextBtc, freeBtc: freeBtc, noRule: noRule && !hold.some(function (l) { return l.free; }), byWallet: byWallet, holdings: hold };
  };
  // Nachkommastellen für Achsenbeschriftung aus dem Tick-Abstand (keine doppelten Labels)
  K.tickDec = function (ticks) {
    var st = Infinity;
    for (var i = 1; i < (ticks || []).length; i++) { var d = Math.abs(ticks[i].value - ticks[i - 1].value); if (d > 0 && d < st) st = d; }
    if (!isFinite(st)) return 2;
    for (var d = 0; d < 8; d++) { var x = st * Math.pow(10, d); if (Math.abs(x - Math.round(x)) < 1e-6 * Math.max(1, x)) return d; }
    return 8;
  };
  K.addDays = function (d, n) { var t = new Date(Date.parse(d + "T00:00:00Z") + n * 864e5); return t.toISOString().slice(0, 10); };

  /* Verlauf je Monat: Bestand, eingezahlt (umgerechnet), Kurswert */
  K.series = function (txs, cur, today) {
    var L = BN.ledger, m = BN.model, mo = L.monthly(txs, null, today.slice(0, 7));
    var sorted = txs.slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; }), i = 0, inv = 0;
    return mo.map(function (x) {
      while (i < sorted.length && sorted[i].date.slice(0, 7) <= x.month) {
        var t = sorted[i++];
        if ((t.type === "buy" || t.type === "start") && t.fiat > 0) inv += +t.fiat * (t.cur && t.cur !== cur ? m.fx(cur) / m.fx(t.cur) : 1);
      }
      var end = K.addMonths(x.month + "-01", 1); end = K.addDays(end, -1);
      var price = end >= today ? m.spot(cur) : L.priceAt(end, cur);
      return { month: x.month, btc: Math.max(0, x.btc), invested: inv, value: Math.max(0, x.btc) * price };
    });
  };

  /* CSV-Export (deutsches Format, Semikolon) – wieder importierbar über die Vorlage „Stackwise“ */
  K.toCSV = function (txs, wallets) {
    var T = BN.ledger.TYPES;
    var num = function (v, d) { return v == null || v === "" || !isFinite(v) ? "" : (+v).toFixed(d).replace(".", ","); };
    var q = function (s) { s = String(s == null ? "" : s); return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    var lines = ["Datum;Art;Wallet;Ziel-Wallet;Menge BTC;Betrag;Währung;Netzwerkgebühr BTC;Konto;Transaktions-ID;Adresse;Notiz"];
    txs.slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; }).forEach(function (t) {
      var p = t.proof || {};
      lines.push([t.date, (T[t.type] || {}).label || t.type, q(K.walletName(wallets, t.wallet)), t.type === "transfer" ? q(K.walletName(wallets, t.toWallet)) : "",
        num(t.btc, 8), num(t.fiat, 2), t.cur || "", t.type === "transfer" ? num(t.feeBtc, 8) : "", q(p.account), q(p.txid), q(p.address), q(t.note)].join(";"));
    });
    return lines.join("\r\n") + "\r\n";
  };

  /* Beispieldaten (klar markiert: source 'demo', Wallets demo:true) */
  K.example = function (today, priceAt) {
    var ex = "demo-ex", hw = "demo-hw", txs = [], bal = 0, n = 0, cur = "EUR";
    var id = function () { return "demo-k" + (++n); };
    var startMonth = (+today.slice(0, 4) - 5) + "-01";
    for (var i = 0; ; i++) {
      var d = K.addMonths(startMonth + "-01", i, 3); if (d > today) break;
      var p = priceAt(d, cur), b = K.r8(150 / p); bal += b;
      txs.push({ id: id(), type: "buy", date: d, wallet: ex, btc: b, fiat: 150, cur: cur, source: "demo", note: "Beispiel-Sparplan", proof: { account: "Beispielbörse", txid: "BSP-" + d.replace(/-/g, "") } });
      var mm = +d.slice(5, 7);
      if ((mm === 6 || mm === 12) && bal > 0.001) {
        var amt = K.r8(bal - 0.0002), td = K.addDays(d, 5); if (td > today) continue;
        txs.push({ id: id(), type: "transfer", date: td, wallet: ex, toWallet: hw, btc: amt, feeBtc: 0.00005, cur: cur, source: "demo", note: "Beispiel: auf Hardware-Wallet",
          proof: { txid: "beispiel" + td.replace(/-/g, "") + "a1b2c3", address: "bc1q-beispieladresse" } });
        bal -= amt + 0.00005;
      }
    }
    var y = +today.slice(0, 4);
    txs.push({ id: id(), type: "receive", date: (y - 4) + "-04-12", wallet: hw, btc: 0.002, cur: cur, source: "demo", note: "Beispiel: Geschenk" });
    var sd = (y - 2) + "-03-20";
    txs.push({ id: id(), type: "sell", date: sd, wallet: hw, btc: 0.004, fiat: Math.round(0.004 * priceAt(sd, cur) * 100) / 100, cur: cur, source: "demo", note: "Beispiel: Teilverkauf", proof: { account: "Beispielbörse" } });
    var pd = (y - 1) + "-11-05";
    txs.push({ id: id(), type: "spend", date: pd, wallet: hw, btc: 0.0005, fiat: Math.round(0.0005 * priceAt(pd, cur) * 100) / 100, cur: cur, source: "demo", note: "Beispiel: mit Bitcoin bezahlt" });
    var res = BN.ledger.compute(txs);
    var wallets = [
      { id: ex, name: "Börse (Beispiel)", kind: "exchange", demo: true, checks: [{ date: today, btc: K.r8(res.balances[ex] || 0) }] },
      { id: hw, name: "Hardware-Wallet (Beispiel)", kind: "hardware", demo: true, checks: [{ date: today, btc: K.r8((res.balances[hw] || 0) + 0.0004) }] }
    ];
    return { txs: txs, wallets: wallets };
  };
  /* Beispieldaten – EINZIGE Quelle für alle Seiten (Bitcoin-Käufe, Steuerplaner, Soll-Ist-Vergleich).
     Erkennung: ID beginnt mit "demo-" (Buchungen und Wallets); ältere Stände zusätzlich source:'demo' bzw. demo:true. */
  K.isDemo = function (x) { return !!x && (String(x.id).indexOf("demo-") === 0 || x.source === "demo" || x.demo === true); };
  K.stripDemo = function (txs, wallets) {
    var t = (txs || []).filter(function (x) { return !K.isDemo(x); });
    var w = (wallets || []).filter(function (x) { return !K.isDemo(x) || t.some(function (y) { return y.wallet === x.id || y.toWallet === x.id; }); });
    return { txs: t, wallets: w };
  };
  K.removeExample = K.stripDemo; // alter Name
  K.hasDemo = function () { return BN.ledger.store.txs().some(K.isDemo); };
  K.loadDemo = function () {
    var S = BN.ledger.store, saved = BN.store.get("wallets", null), today = BN.ledger.today();
    var own = S.txs().filter(function (x) { return !K.isDemo(x); });
    var base = saved && saved.length ? saved : (own.length ? S.wallets() : []);
    var st = K.stripDemo(own, base), ex = K.example(today, function (d, c) { return BN.ledger.priceAt(d, c); });
    var ids = {}; st.wallets.forEach(function (w) { ids[w.id] = 1; });
    S.saveWallets(st.wallets.concat(ex.wallets.filter(function (w) { return !ids[w.id]; })));
    S.saveTxs(st.txs.concat(ex.txs));
    return { txs: ex.txs.length, wallets: ex.wallets.length };
  };
  K.removeDemo = function () {
    var S = BN.ledger.store, r = K.stripDemo(S.txs(), BN.store.get("wallets", null) || []);
    S.saveTxs(r.txs); S.saveWallets(r.wallets);
    return r;
  };

  /* Sicherung mergen: ohne Duplikate (gleiche ID oder gleicher Schlüssel) */
  K.merge = function (have, add) {
    var ids = {}, keys = {}, out = have.slice(), n = 0;
    have.forEach(function (t) { ids[t.id] = 1; keys[K.dupKey(t) + "|" + t.type] = 1; });
    add.forEach(function (t) { if (ids[t.id] || keys[K.dupKey(t) + "|" + t.type]) return; out.push(t); n++; });
    return { txs: out, added: n };
  };

  function fd(d) { return d ? d.slice(8, 10) + "." + d.slice(5, 7) + "." + d.slice(0, 4) : "–"; }
  function fb(v) { return v == null || !isFinite(v) ? "–" : (+v).toLocaleString("de-DE", { minimumFractionDigits: 8, maximumFractionDigits: 8 }); }
  K.fd = fd; K.fb = fb;

  if (typeof document === "undefined" || !BN.page) return;

  /* ================= Seite ================= */
  var h = function () { return BN.ui.h.apply(null, arguments); };
  var L = function () { return BN.ledger; };
  var F = function () { return BN.fmt; };
  var MENU = [
    ["Ansehen", [["overview", "Überblick"], ["all", "Alle Buchungen"], ["wallet", "Nach Wallet"]]],
    ["Prüfen", [["reconcile", "Kontostände abgleichen"], ["warnings", "Warnungen"], ["prov", "Herkunft und Nachweis"]]],
    ["Verwalten", [["wallets", "Wallets und Börsen"], ["import", "Importieren"]]],
    ["Ausgeben", [["backup", "Als Datei sichern"], ["csv", "CSV-Export"], ["report", "Bericht"]]]
  ];
  var CSS = ".kf-actions{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}" +
    ".kf-sentence{font:400 clamp(19px,2.2vw,24px)/1.5 Spectral,serif;max-width:62ch;margin:16px 0 4px}.kf-sentence b{font-weight:600}" +
    ".kf-demo{display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;background:light-dark(#fff5d6,#2c2508);border:1px dashed var(--warn);border-radius:10px;padding:10px 14px;margin:10px 0}" +
    ".kf-layout{display:grid;grid-template-columns:230px minmax(0,1fr);gap:22px;align-items:start;margin-top:8px}" +
    ".kf-menu{position:sticky;top:72px;display:flex;flex-direction:column;gap:2px;background:var(--bg2);border-radius:12px;padding:10px}" +
    ".kf-mg{font-size:12px;color:var(--mut);margin:10px 10px 2px;letter-spacing:.04em;text-transform:uppercase}.kf-mg:first-child{margin-top:2px}" +
    ".kf-menu button{font:inherit;font-size:15px;text-align:left;border:0;background:none;color:var(--ink);padding:7px 10px;border-radius:8px;cursor:pointer;display:flex;justify-content:space-between;gap:8px;align-items:center;min-height:36px}" +
    ".kf-menu button:hover{background:var(--acc2)}.kf-menu button.on{background:var(--acc);color:var(--on-acc)}" +
    ".kf-cnt{font-size:12px;background:var(--bad);color:#fff;border-radius:999px;padding:0 7px}" +
    "@media(max-width:760px){.kf-layout{grid-template-columns:minmax(0,1fr);gap:10px}.kf-menu{position:static;flex-direction:row;overflow-x:auto;padding:6px;gap:6px;scrollbar-width:thin}.kf-mg{display:none}.kf-menu button{flex:0 0 auto;white-space:nowrap;border:1px solid var(--line);border-radius:999px;background:var(--card)}}" +
    ".kf-two{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);gap:16px;align-items:start}@media(max-width:860px){.kf-two{grid-template-columns:minmax(0,1fr)}}" +
    ".kf-list{list-style:none;margin:0;padding:0}.kf-list li{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:center;justify-content:space-between;padding:9px 0;border-bottom:1px solid var(--line)}" +
    ".kf-list .kf-l1{display:flex;flex-direction:column}.kf-list small{color:var(--mut)}" +
    ".kf-tag{display:inline-block;font-size:12px;font-weight:600;border-radius:6px;padding:1px 7px;background:var(--bg2);color:var(--ink);white-space:nowrap}" +
    ".kf-tag.buy,.kf-tag.receive,.kf-tag.income,.kf-tag.start{background:light-dark(#e6f6ea,#10291a);color:var(--good)}.kf-tag.sell,.kf-tag.spend,.kf-tag.fee{background:light-dark(#fde8ef,#32121f);color:var(--bad)}.kf-tag.transfer{background:var(--acc2);color:var(--acc)}" +
    ".kf-b{display:inline-block;font-size:12px;font-weight:600;border-radius:999px;padding:1px 8px;white-space:nowrap}.kf-b.ok,.kf-b.gut{background:light-dark(#e6f6ea,#10291a);color:var(--good)}.kf-b.dup,.kf-b.skip,.kf-b.merged,.kf-b.mittel,.kf-b.open{background:var(--bg2);color:var(--mut)}.kf-b.nonbtc{background:var(--acc2);color:var(--acc)}.kf-b.error,.kf-b.schwach,.kf-b.diff{background:light-dark(#fde8ef,#32121f);color:var(--bad)}.kf-b.mittel{background:light-dark(#fff5d6,#2c2508);color:var(--warn)}" +
    ".kf-pos{color:var(--good)}.kf-neg{color:var(--bad)}" +
    ".kf-bars{display:flex;flex-direction:column;gap:8px}.kf-bar{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 10px;font-size:14px}.kf-bar i{grid-column:1/-1;display:block;height:8px;border-radius:4px;background:var(--bg2);overflow:hidden}.kf-bar i span{display:block;height:100%;background:var(--btc)}" +
    ".kf-filter{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 10px}.kf-filter input[type=search]{flex:1 1 200px}" +
    ".kf-bulk{display:flex;flex-wrap:wrap;gap:8px;align-items:center;background:var(--acc2);border-radius:9px;padding:8px 12px;margin:0 0 10px}" +
    "table.kf-t td.kf-act{white-space:nowrap}table.kf-t td.kf-act .lnk{padding:4px 6px}table.kf-t tr.kf-sel td{background:var(--acc2)}table.kf-t input[type=checkbox]{width:18px;height:18px;min-height:0}" +
    "table.kf-t td.kf-wrap{white-space:normal;text-align:left;min-width:160px}table.kf-t th.kf-l,table.kf-t td.kf-l{text-align:left}" +
    ".kf-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.kf-form .fld.wide{grid-column:1/-1}@media(max-width:560px){.kf-form{grid-template-columns:minmax(0,1fr)}}" +
    ".kf-form input,.kf-form select,.kf-form textarea{width:100%}.kf-inl{display:flex;gap:6px}.kf-inl>*{flex:1}.kf-inl>select.kf-cur{flex:0 0 92px}" +
    ".kf-msg{margin:12px 0 0;display:flex;flex-direction:column;gap:6px}.kf-msg p{margin:0;padding:8px 12px;border-radius:8px;font-size:14px}.kf-msg .e{background:light-dark(#fde8ef,#32121f);color:var(--bad)}.kf-msg .w{background:light-dark(#fff5d6,#2c2508)}.kf-msg .i{background:var(--bg2);color:var(--mut)}" +
    ".kf-foot{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;margin-top:16px}.kf-foot .lft{margin-right:auto}" +
    ".kf-ways{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(220px,100%),1fr));gap:10px;margin:14px 0}" +
    ".kf-way{font:inherit;text-align:left;display:flex;flex-direction:column;gap:4px;padding:16px;border-radius:12px;border:1px solid var(--line);background:var(--bg2);color:var(--ink);cursor:pointer}.kf-way:hover{border-color:var(--acc)}.kf-way b{font:500 20px Spectral,serif}.kf-way span{color:var(--mut);font-size:14px}" +
    ".kf-map{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(200px,100%),1fr));gap:10px;margin:10px 0}.kf-map select{width:100%}" +
    ".kf-chips{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0}" +
    ".kf-rec{display:grid;grid-template-columns:minmax(150px,1fr) minmax(320px,1.4fr) minmax(0,1.5fr);gap:12px;align-items:center;padding:12px 0;border-bottom:1px solid var(--line)}@media(max-width:1100px){.kf-rec{grid-template-columns:minmax(0,1fr)}}" +
    ".kf-rec .kf-inl{flex-wrap:wrap}.kf-rec .kf-inl input{flex:1 1 140px;min-width:130px}.kf-rec .kf-inl input[type=date]{flex:1 1 160px;min-width:160px}.kf-rec .kf-inl .btn{flex:0 0 auto}.kf-chain{border-left:3px solid var(--line);margin:8px 0 8px 6px;padding-left:12px}.kf-chain li{padding:8px 0}" +
    ".kf-wcard{border:1px solid var(--line);border-radius:12px;padding:14px;margin:12px 0}.kf-wcard h3{margin:0 0 4px}" +
    ".kf-pre{white-space:pre-wrap;font:13px/1.5 ui-monospace,Menlo,monospace;background:var(--bg2);border-radius:8px;padding:10px;max-height:280px;overflow:auto}" +
    ".kf-rep table{margin:8px 0 16px}.kf-rep h3{margin-top:14px}" +
    "@media(max-width:600px){.kf-list li{align-items:flex-start}}";
  function injectCSS() { if (document.getElementById("kf-css")) return; var s = document.createElement("style"); s.id = "kf-css"; s.textContent = CSS; document.head.appendChild(s); }

  function cur() { return BN.state.cur; }
  function today() { return L().today(); }
  function money(v, c, dec) { return F().money(v, c || cur(), dec); }
  function signed(v, c) { return (v > 0 ? "+" : "") + money(v, c); }
  function pnum(v, style) { var n = BN.csvimport ? BN.csvimport.parseNumber(v, style || "auto") : BN.ui.parseNum(v); return isFinite(n) ? n : null; }
  function typeLabel(t) { return (L().TYPES[t] || {}).label || t; }
  function tag(t) { return h("span", { class: "kf-tag " + t }, [typeLabel(t)]); }
  function curSel(v, onch) {
    var s = h("select", { class: "kf-cur", "aria-label": "Währung", onchange: function () { onch(s.value); } }, ["EUR", "USD", "CHF"].map(function (c) { return h("option", { value: c, selected: c === v }, [c]); }));
    return s;
  }
  function priceAt(date, c) { return L().priceAt(date, c || cur()); }
  function store() { return L().store; }
  function confirmBox(title, text, okLabel, onOk) {
    var m = BN.ui.modal(title, h("div", {}, [h("p", {}, [text]), h("div", { class: "kf-foot" }, [
      h("button", { class: "btn", onclick: function () { m.close(); } }, ["Abbrechen"]),
      h("button", { class: "btn pri", onclick: function () { m.close(); onOk(); } }, [okLabel])])]));
    return m;
  }

  function render(el) {
    injectCSS();
    var S = { view: BN.store.get("kf:view", "simple"), sec: BN.store.get("kf:sec", "overview"), q: "", ftype: "", fwallet: "", fyear: "", asc: false, sel: {}, chart: "verlauf", prov: null, imp: null };
    BN.onChange(function () { if (el.isConnected) draw(); });
    var D;

    function load() {
      var txs = store().txs(), ws = store().wallets();
      D = { txs: txs, ws: ws, rules: store().taxRules(), sum: K.summary(txs, ws, cur(), store().taxRules(), today()) };
      D.warn = D.sum.res.warnings.map(function (w) { return { tx: w.tx, date: w.date, text: w.text }; }).concat(K.checks(txs, ws, today()));
      return D;
    }
    function saveTxs(t) { store().saveTxs(t); draw(); }
    function saveWs(w) { store().saveWallets(w); }
    function go(view, sec) { if (view) { S.view = view; BN.store.set("kf:view", view); } if (sec) { S.sec = sec; BN.store.set("kf:sec", sec); } draw(); window.scrollTo(0, 0); }
    function addWallet(name, kind) {
      var ws = store().wallets(), w = { id: L().uid("w"), name: name, kind: kind || "other", checks: [] };
      // Standard-Wallet (noch nicht gespeichert) mit übernehmen
      ws = ws.concat([w]); saveWs(ws); return w;
    }

    function draw() {
      BN.ui.clearCharts();
      el.innerHTML = "";
      load();
      var has = D.txs.length > 0;
      el.appendChild(h("header", { class: "phead" }, [
        h("div", { class: "crumb" }, ["Mein Vermögen / Bitcoin-Käufe"]),
        h("h1", {}, ["Bitcoin-Käufe", null]),
        h("p", { class: "lead" }, ["Alle Käufe, Verkäufe und Umbuchungen an einem Ort – daraus rechnen auch Steuerplaner und Soll-Ist-Vergleich."])
      ]));
      if (!has) { el.appendChild(empty()); el.appendChild(privacy()); return; }
      el.appendChild(h("div", { class: "ihead" }, [
        BN.ui.tabs([{ id: "simple", label: "Einfach" }, { id: "detail", label: "Ausführlich" }], function (v) { go(v); }, S.view),
        h("div", { class: "kf-actions", style: "margin:0" }, [
          h("button", { class: "btn pri", onclick: function () { openTx(null); } }, ["+ Buchung eintragen"]),
          h("button", { class: "btn", onclick: openPlan }, ["Sparplan"]),
          h("button", { class: "btn", onclick: openStart }, ["Startbestand"]),
          h("button", { class: "btn", onclick: function () { openImport(); } }, ["CSV importieren"])
        ])
      ]));
      if (D.txs.some(K.isDemo)) el.appendChild(h("div", { class: "kf-demo" }, [
        h("span", {}, [h("b", {}, ["Beispieldaten"]), " – das sind erfundene Buchungen zum Ausprobieren, nicht deine."]),
        h("button", { class: "btn", onclick: removeDemo }, ["Beispieldaten entfernen"])]));
      if (S.view === "simple") simple(); else detail();
      el.appendChild(privacy());
    }

    function privacy() {
      return h("p", { class: "disc" }, [(BN.server.on ? "Deine Buchungen liegen im Add-on auf deinem Home Assistant. " : "Deine Buchungen bleiben nur in diesem Browser – nichts wird hochgeladen. ") + "Sichere sie regelmäßig als Datei (Ausführlich → Als Datei sichern). Rechenhilfe, keine Steuer- oder Anlageberatung."]);
    }

    /* ---------- Leerer Zustand ---------- */
    function empty() {
      return h("section", { class: "card" }, [
        h("h2", {}, ["Noch keine Buchungen"]),
        h("p", { class: "mut", style: "max-width:68ch" }, ["Trag ein, wann du wie viel Bitcoin gekauft hast. Dann siehst du Bestand, Einstand und Gewinn auf dem Papier, kannst deine Wallets abgleichen und der Steuerplaner weiß, wann etwas steuerfrei wird."]),
        h("div", { class: "kf-ways" }, [
          way("Einen Kauf eintragen", "Datum, Wallet, Menge und was du bezahlt hast.", function () { openTx(null); }),
          way("Sparplan nachtragen", "Fester Betrag pro Monat – die Mengen rechnen wir aus dem damaligen Kurs.", openPlan),
          way("Startbestand", "Du weißt nur, wie viel du hast? Menge und ungefähres Datum reichen.", openStart),
          way("CSV der Börse", "Export von Bitvavo, Bitpanda, Kraken, Coinbase, Relai, Pocket – oder Umzug aus CoinTracking, Blockpit, Koinly.", function () { openImport(); })
        ]),
        h("div", { class: "row" }, [h("button", { class: "btn", onclick: loadDemo }, ["Beispieldaten laden"]), h("small", { class: "mut" }, ["Erfundene Buchungen zum Ausprobieren – mit einem Klick wieder weg."])]),
        restoreBox()
      ]);
    }
    function restoreBox() {
      var ta = h("textarea", { rows: 4, style: "width:100%", placeholder: "Sicherung (JSON) hier einfügen …", "aria-label": "Sicherung einfügen" });
      var file = h("input", { type: "file", accept: ".json,application/json", "aria-label": "Sicherungsdatei wählen", onchange: function () { var fr = new FileReader(); fr.onload = function () { ta.value = fr.result; }; if (file.files[0]) fr.readAsText(file.files[0]); } });
      var mode = h("select", { "aria-label": "Art der Wiederherstellung" }, [h("option", { value: "merge" }, ["Ergänzen"]), h("option", { value: "replace" }, ["Ersetzen"])]);
      return h("details", { class: "grp" }, [h("summary", {}, [h("b", {}, ["Sicherung wiederherstellen"]), h("span", { class: "mut" }, [" – aus „Als Datei sichern“ oder „Meine Daten“"])]),
        h("div", { class: "row" }, [file]), ta,
        h("div", { class: "row" }, [mode, h("button", { class: "btn pri", onclick: function () {
          if (!ta.value.trim()) { BN.ui.toast("Wähle eine Datei oder füge die Sicherung ein."); return; }
          try { BN.plans.importAll(ta.value, mode.value); } catch (e) { BN.ui.toast(e && e.message ? e.message : "Das ist keine gültige Sicherung."); return; }
          var n = store().txs().length; BN.ui.toast(n ? (n === 1 ? "1 Buchung" : n + " Buchungen") + " vorhanden" : "Sicherung enthielt keine Buchungen"); draw();
        } }, ["Wiederherstellen"])])]);
    }
    function way(t, s, fn) { return h("button", { class: "kf-way", onclick: fn }, [h("b", {}, [t]), h("span", {}, [s])]); }
    function loadDemo() { K.loadDemo(); BN.ui.toast("Beispieldaten geladen"); draw(); }
    function removeDemo() {
      confirmBox("Beispieldaten entfernen?", "Alle Beispiel-Buchungen und Beispiel-Wallets werden gelöscht. Deine eigenen Einträge bleiben.", "Entfernen", function () {
        K.removeDemo(); S.sel = {}; BN.ui.toast("Beispieldaten entfernt"); draw();
      });
    }

    /* ---------- Einfach ---------- */
    function sentence() {
      var s = D.sum, nW = s.byWallet.filter(function (w) { return w.btc > 1e-10; }).length, pct = s.cost > 0 ? s.gain / s.cost : null;
      return h("p", { class: "kf-sentence" }, [
        "Du hast ", h("b", {}, [fb(s.total) + " BTC"]), nW > 1 ? " in " + nW + " Wallets" : "", ". Heute sind sie ", h("b", {}, [money(s.value)]), " wert",
        s.cost > 0 ? ", eingekauft für " : "", s.cost > 0 ? h("b", {}, [money(s.cost)]) : "", ". ",
        s.cost > 0 ? "Auf dem Papier liegst du " : "", s.cost > 0 ? h("b", { class: s.gain >= 0 ? "kf-pos" : "kf-neg" }, [money(Math.abs(s.gain)) + (pct != null ? " (" + F().pct(Math.abs(pct), 0) + ")" : "")]) : "",
        s.cost > 0 ? (s.gain >= 0 ? " im Plus." : " im Minus.") : ""
      ]);
    }
    function kpis() {
      var s = D.sum, pct = s.cost > 0 ? s.gain / s.cost : null;
      var free = s.noRule ? { value: "–", sub: "Nach deinen Steuerregeln gibt es keine Haltefrist" } :
        s.next ? { value: fd(s.next), sub: fb(s.nextBtc) + " BTC werden steuerfrei", tone: "good" } :
          { value: s.total > 0 ? "alles frei" : "–", sub: s.total > 0 ? "Haltefrist überall abgelaufen" : "", tone: s.total > 0 ? "good" : null };
      return BN.ui.kpis([
        { label: "Bestand", value: fb(s.total) + " BTC", sub: (s.total * 1e8).toLocaleString("de-DE", { maximumFractionDigits: 0 }) + " sats" },
        { label: "Wert heute", value: money(s.value), sub: "zum Kurs " + money(s.spot) },
        { label: "Einstand gesamt", value: money(s.cost), sub: "was die heutigen BTC gekostet haben" },
        { label: "Durchschnittskurs", value: s.total > 0 ? money(s.avg) : "–", sub: "je BTC" },
        { label: "Gewinn auf dem Papier", value: signed(s.gain), sub: pct != null ? (pct >= 0 ? "+" : "−") + F().pct(Math.abs(pct), 1) : "", tone: s.gain >= 0 ? "good" : "bad" },
        Object.assign({ label: "Bald steuerfrei" }, free)
      ]);
    }
    function charts() {
      var box = h("section", { class: "card" });
      box.appendChild(BN.ui.tabs([{ id: "verlauf", label: "Verlauf" }, { id: "verteilung", label: "Verteilung nach Wallet" }], function (v) { S.chart = v; draw(); }, S.chart));
      if (S.chart === "verlauf") {
        var ser = K.series(D.txs, cur(), today());
        if (ser.length > 240) ser = ser.filter(function (x, i) { return i % 3 === 0 || i === ser.length - 1; });
        box.appendChild(BN.ui.chart({ type: "line", data: { labels: ser.map(function (x) { return x.month.slice(5) + "/" + x.month.slice(0, 4); }), datasets: [
          { label: "Kurswert", data: ser.map(function (x) { return x.value; }), borderColor: BN.ui.col("btc"), backgroundColor: "rgba(242,169,0,.15)", fill: true, pointRadius: 0, borderWidth: 2, tension: 0.2, yAxisID: "y" },
          { label: "Eingezahlt", data: ser.map(function (x) { return x.invested; }), borderColor: BN.ui.col("grey"), backgroundColor: BN.ui.col("grey"), pointRadius: 0, borderWidth: 2, yAxisID: "y" },
          { label: "Bestand (BTC)", data: ser.map(function (x) { return x.btc; }), borderColor: BN.ui.col("blue"), backgroundColor: BN.ui.col("blue"), borderDash: [5, 4], pointRadius: 0, borderWidth: 2, yAxisID: "y1" }
        ] }, options: { plugins: { tooltip: { callbacks: { label: function (c) { return c.dataset.label + ": " + (c.dataset.yAxisID === "y1" ? fb(c.parsed.y) + " BTC" : money(c.parsed.y)); } } } },
          scales: { x: { ticks: { maxTicksLimit: 8 } }, y: { position: "left", ticks: { callback: function (v) { return F().short(v); } } }, y1: { position: "right", grid: { drawOnChartArea: false }, ticks: { callback: function (v, i, ts) { return F().num(v, K.tickDec(ts)); } } } } } }, 300));
        box.appendChild(h("p", { class: "mut sm" }, ["Kurswert = Bestand × Kurs am Monatsende. Eingezahlt = Summe deiner Käufe und Startbestände (ohne Abzug von Verkäufen). Bestand auf der rechten Achse. Der letzte Punkt ist der heutige Stand."]));
      } else {
        var bw = D.sum.byWallet.filter(function (w) { return w.btc > 1e-10; });
        box.appendChild(BN.ui.chart({ type: "bar", data: { labels: bw.map(function (w) { return w.name; }), datasets: [{ label: "BTC", data: bw.map(function (w) { return w.btc; }), backgroundColor: BN.ui.col("btc"), borderRadius: 4 }] },
          options: { indexAxis: "y", plugins: { legend: { display: false }, tooltip: { callbacks: { label: function (c) { var w = bw[c.dataIndex]; return fb(w.btc) + " BTC · " + money(w.value) + " · " + F().pct(D.sum.total ? w.btc / D.sum.total : 0, 0); } } } },
            scales: { x: { ticks: { callback: function (v, i, ts) { return F().num(v, K.tickDec(ts)); } } }, y: { ticks: { callback: function (v) { var n = bw[v].name, max = window.innerWidth < 600 ? 16 : 32; return n.length > max ? n.slice(0, max - 1) + "…" : n; } } } } } }, Math.max(160, 60 + bw.length * 46)));
      }
      return box;
    }
    function walletBars() {
      var t = D.sum.total || 1;
      return h("div", { class: "kf-bars" }, D.sum.byWallet.map(function (w) {
        return h("div", { class: "kf-bar" }, [h("span", {}, [w.name, h("small", { class: "mut" }, [" · " + (L().KINDS[w.kind] || "Sonstiges")])]), h("b", {}, [fb(w.btc) + " BTC"]),
          h("i", {}, [h("span", { style: "width:" + Math.max(0, Math.min(100, w.btc / t * 100)).toFixed(1) + "%" })]), h("small", { class: "mut" }, [money(w.value)])]);
      }));
    }
    function simple() {
      el.appendChild(sentence());
      el.appendChild(kpis());
      if (D.warn.filter(function (w) { return !w.soft; }).length) el.appendChild(h("p", { class: "note" }, [D.warn.filter(function (w) { return !w.soft; }).length + " Hinweis(e) zu deiner Liste. ", h("button", { class: "lnk", onclick: function () { go("detail", "warnings"); } }, ["Ansehen"])]));
      el.appendChild(charts());
      var recent = D.txs.slice().sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; }).slice(0, 6);
      el.appendChild(h("div", { class: "kf-two" }, [
        h("section", { class: "card" }, [h("h2", {}, ["Letzte Buchungen"]), h("div", { class: "lst" }, recent.map(function (t) { return txItem(t); })),
          h("button", { class: "lnk", onclick: function () { go("detail", "all"); } }, ["Alle " + D.txs.length + " Buchungen ansehen"])]),
        h("section", { class: "card" }, [h("h2", {}, ["Wallets"]), walletBars(), h("button", { class: "lnk", onclick: function () { go("detail", "wallets"); } }, ["Wallets verwalten"])])
      ]));
    }
    function txLine(t) {
      var w = K.walletName(D.ws, t.wallet) + (t.type === "transfer" ? " → " + K.walletName(D.ws, t.toWallet) : "");
      return fd(t.date) + " · " + w + (t.fiat != null && t.type !== "transfer" ? " · " + money(t.fiat, t.cur || cur(), 2) : "");
    }
    function txItem(t, extra) {
      var sg = (L().TYPES[t.type] || {}).sign, c = t.cur || cur(), paid = t.fiat != null && t.type !== "transfer";
      var info = [paid && t.fiat > 0 && t.btc > 0 ? "Preis je BTC " + money(t.fiat / t.btc, c) : "", t.type === "transfer" && t.feeBtc ? "Gebühr " + fb(t.feeBtc) + " BTC" : "", t.estimated ? "Betrag aus dem Tageskurs geschätzt" : "", t.note || ""].filter(Boolean).join(" · ");
      return BN.ui.listRow({ key: "tx:" + t.id, color: sg > 0 ? "good" : sg < 0 ? "bad" : "accent", title: fd(t.date),
        sub: typeLabel(t.type) + " · " + K.walletName(D.ws, t.wallet) + (t.type === "transfer" ? " → " + K.walletName(D.ws, t.toWallet) : ""), note: paid ? money(t.fiat, c, 2) + (t.estimated ? " *" : "") : "",
        value: (sg > 0 ? "+" : sg < 0 ? "−" : "") + fb(t.btc) + " BTC", tone: sg > 0 ? "pos" : sg < 0 ? "neg" : "",
        body: [info ? h("p", { class: "lst-note" }, [info]) : null, extra || null, h("div", { class: "lst-act" }, [rowActions(t)])] });
    }
    function rowActions(t) {
      return h("span", { class: "kf-act" }, [
        h("button", { class: "lnk", onclick: function () { openTx(t); } }, ["Ändern"]),
        h("button", { class: "lnk", onclick: function () { var c = Object.assign({}, t, { proof: Object.assign({}, t.proof || {}) }); delete c.id; c.source = "manual"; openTx(c, true); } }, ["Duplizieren"]),
        h("button", { class: "lnk", onclick: function () { askDelete([t.id]); } }, ["Löschen"])
      ]);
    }
    function askDelete(ids) {
      var list = D.txs.filter(function (t) { return ids.indexOf(t.id) >= 0; });
      var body = h("div", {}, [h("p", {}, [list.length === 1 ? "Diese Buchung wird gelöscht:" : list.length + " Buchungen werden gelöscht:"]),
        h("ul", { class: "kf-list" }, list.slice(0, 8).map(function (t) { return h("li", {}, [h("span", {}, [tag(t.type), " " + fb(t.btc) + " BTC"]), h("small", { class: "mut" }, [txLine(t)])]); })),
        list.length > 8 ? h("p", { class: "mut sm" }, ["… und " + (list.length - 8) + " weitere."]) : null,
        h("p", { class: "mut sm" }, ["Das lässt sich nicht rückgängig machen – außer du hast eine Sicherung."]),
        h("div", { class: "kf-foot" }, [h("button", { class: "btn", onclick: function () { m.close(); } }, ["Abbrechen"]),
          h("button", { class: "btn pri", onclick: function () {
            m.close(); ids.forEach(function (id) { delete S.sel[id]; });
            saveTxs(store().txs().filter(function (t) { return ids.indexOf(t.id) < 0; })); BN.ui.toast(list.length === 1 ? "Buchung gelöscht" : list.length + " Buchungen gelöscht");
          } }, [list.length === 1 ? "Löschen" : list.length + " löschen"])])]);
      var m = BN.ui.modal("Löschen bestätigen", body);
    }

    /* ---------- Ausführlich ---------- */
    function detail() {
      var menu = h("nav", { class: "kf-menu", "aria-label": "Bereiche" });
      MENU.forEach(function (g) {
        menu.appendChild(h("div", { class: "kf-mg" }, [g[0]]));
        g[1].forEach(function (it) {
          var cnt = it[0] === "warnings" ? D.warn.filter(function (w) { return !w.soft; }).length : 0;
          menu.appendChild(h("button", { type: "button", class: S.sec === it[0] ? "on" : "", "aria-current": S.sec === it[0] ? "page" : null, onclick: function () { go(null, it[0]); } },
            [it[1], cnt ? h("span", { class: "kf-cnt" }, [String(cnt)]) : null]));
        });
      });
      var body = h("div", { class: "kf-body" });
      el.appendChild(h("div", { class: "kf-layout" }, [menu, body]));
      var fn = { overview: secOverview, all: secAll, wallet: secByWallet, reconcile: secReconcile, warnings: secWarnings, prov: secProv, wallets: secWallets, import: secImport, backup: secBackup, csv: secCsv, report: secReport }[S.sec] || secOverview;
      fn(body);
    }
    function secOverview(b) {
      b.appendChild(sentence()); b.appendChild(kpis()); b.appendChild(charts());
      if (D.warn.length) b.appendChild(h("p", { class: "note" }, [D.warn.length + " Hinweis(e). ", h("button", { class: "lnk", onclick: function () { go(null, "warnings"); } }, ["Zu den Warnungen"])]));
    }

    function filtered() {
      var q = S.q.trim().toLowerCase();
      return D.txs.filter(function (t) {
        if (S.ftype && t.type !== S.ftype) return false;
        if (S.fwallet && t.wallet !== S.fwallet && t.toWallet !== S.fwallet) return false;
        if (S.fyear && t.date.slice(0, 4) !== S.fyear) return false;
        if (!q) return true;
        var p = t.proof || {};
        return [t.date, fd(t.date), typeLabel(t.type), K.walletName(D.ws, t.wallet), K.walletName(D.ws, t.toWallet), t.note, p.account, p.txid, p.address, String(t.btc).replace(".", ","), t.fiat].join(" ").toLowerCase().indexOf(q) >= 0;
      }).sort(function (a, b) { var r = a.date < b.date ? -1 : a.date > b.date ? 1 : 0; return S.asc ? r : -r; });
    }
    function secAll(b) {
      b.appendChild(h("h2", {}, ["Alle Buchungen"]));
      var years = {}; D.txs.forEach(function (t) { years[t.date.slice(0, 4)] = 1; });
      var search = h("input", { type: "search", placeholder: "Suchen (Notiz, Konto, Transaktions-ID, Betrag …)", value: S.q, "aria-label": "Suchen", oninput: function () { S.q = search.value; redrawTable(); } });
      var sel = function (label, val, opts, key) {
        var s = h("select", { "aria-label": label, onchange: function () { S[key] = s.value; redrawTable(); } }, [h("option", { value: "" }, [label])].concat(opts.map(function (o) { return h("option", { value: o[0], selected: o[0] === val }, [o[1]]); })));
        return s;
      };
      b.appendChild(h("div", { class: "kf-filter" }, [search,
        sel("Alle Arten", S.ftype, Object.keys(L().TYPES).map(function (k) { return [k, L().TYPES[k].label]; }), "ftype"),
        sel("Alle Wallets", S.fwallet, D.ws.map(function (w) { return [w.id, w.name]; }), "fwallet"),
        sel("Alle Jahre", S.fyear, Object.keys(years).sort().reverse().map(function (y) { return [y, y]; }), "fyear"),
        h("button", { class: "btn", onclick: function () { S.asc = !S.asc; redrawTable(); } }, [S.asc ? "Älteste zuerst" : "Neueste zuerst"])]));
      var holder = h("div"); b.appendChild(holder);
      function redrawTable() {
        holder.innerHTML = "";
        var rows = filtered(), selIds = Object.keys(S.sel).filter(function (id) { return S.sel[id]; });
        if (selIds.length) holder.appendChild(h("div", { class: "kf-bulk" }, [h("b", {}, [selIds.length + " ausgewählt"]),
          h("button", { class: "btn", onclick: function () { askDelete(selIds); } }, ["Ausgewählte löschen"]),
          h("button", { class: "lnk", onclick: function () { S.sel = {}; redrawTable(); } }, ["Auswahl aufheben"])]));
        var all = h("input", { type: "checkbox", "aria-label": "Alle sichtbaren auswählen", checked: rows.length > 0 && rows.every(function (t) { return S.sel[t.id]; }), onchange: function () { rows.forEach(function (t) { S.sel[t.id] = all.checked; }); redrawTable(); } });
        var foot = h("p", { class: "mut sm" }, [rows.length + " von " + D.txs.length + " Buchungen. Mit * markierte Beträge wurden beim Import aus dem Tageskurs geschätzt."]);
        if (window.innerWidth <= 760) {   // Handy: Liste zum Aufklappen statt einer breiten Tabelle
          holder.appendChild(h("label", { class: "chk" }, [all, " Alle sichtbaren auswählen"]));
          holder.appendChild(h("div", { class: "lst" }, rows.map(function (t) {
            var cb = h("input", { type: "checkbox", checked: !!S.sel[t.id], onchange: function () { S.sel[t.id] = cb.checked; redrawTable(); } });
            return txItem(t, h("label", { class: "chk" }, [cb, " Auswählen"]));
          })));
          holder.appendChild(foot); return;
        }
        var tb = h("tbody", {}, rows.map(function (t) {
          var cb = h("input", { type: "checkbox", "aria-label": "Auswählen", checked: !!S.sel[t.id], onchange: function () { S.sel[t.id] = cb.checked; redrawTable(); } });
          var sg = (L().TYPES[t.type] || {}).sign, p = t.proof || {};
          return h("tr", { class: S.sel[t.id] ? "kf-sel" : "" }, [
            h("td", {}, [cb]), h("td", { class: "kf-l" }, [fd(t.date)]), h("td", { class: "kf-l" }, [tag(t.type)]),
            h("td", { class: "kf-l" }, [K.walletName(D.ws, t.wallet) + (t.type === "transfer" ? " → " + K.walletName(D.ws, t.toWallet) : "")]),
            h("td", { class: sg > 0 ? "kf-pos" : sg < 0 ? "kf-neg" : "" }, [(sg > 0 ? "+" : sg < 0 ? "−" : "") + fb(t.btc) + (t.type === "transfer" && t.feeBtc ? " (Gebühr " + fb(t.feeBtc) + ")" : "")]),
            h("td", {}, [t.fiat != null && t.type !== "transfer" ? money(t.fiat, t.cur || cur(), 2) + (t.estimated ? " *" : "") : "–"]),
            h("td", {}, [t.fiat > 0 && t.btc > 0 && t.type !== "transfer" ? money(t.fiat / t.btc, t.cur || cur()) : "–"]),
            h("td", { class: "kf-l" }, [[p.account ? "Konto" : "", p.txid ? "TxID" : "", p.address ? "Adresse" : ""].filter(Boolean).join(", ") || "–"]),
            h("td", { class: "kf-wrap" }, [t.note || ""]),
            h("td", { class: "kf-act" }, [rowActions(t)])
          ]);
        }));
        holder.appendChild(h("div", { class: "scroll" }, [h("table", { class: "data kf-t", "data-keep": "1,2,4,5,9,3" }, [h("thead", {}, [h("tr", {}, [h("th", {}, [all])].concat(["Datum", "Art", "Wallet", "Menge BTC", "Betrag", "Preis je BTC", "Nachweis", "Notiz", ""].map(function (x, i) { return h("th", { class: i < 3 || i === 6 || i === 7 ? "kf-l" : "" }, [x]); })))]), tb])]));
        holder.appendChild(foot);
      }
      redrawTable();
    }

    function secByWallet(b) {
      b.appendChild(h("h2", {}, ["Nach Wallet"]));
      D.sum.byWallet.forEach(function (w) {
        var ws = D.ws.find(function (x) { return x.id === w.id; }) || {}, ch = (ws.checks || []).slice().sort(function (a, c) { return a.date < c.date ? -1 : 1; }).pop();
        var txs = D.txs.filter(function (t) { return t.wallet === w.id || t.toWallet === w.id; }).sort(function (a, c) { return a.date < c.date ? 1 : -1; });
        b.appendChild(h("div", { class: "kf-wcard" }, [
          h("h3", {}, [w.name]), h("p", { class: "mut sm", style: "margin:0" }, [(L().KINDS[w.kind] || "Sonstiges") + " · " + txs.length + " Buchungen" + (ch ? " · zuletzt abgeglichen am " + fd(ch.date) : " · noch nicht abgeglichen")]),
          BN.ui.kpis([{ label: "Bestand", value: fb(w.btc) + " BTC" }, { label: "Wert heute", value: money(w.value) }, { label: "Einstand", value: money(w.cost) }, { label: "Durchschnittskurs", value: w.btc > 0 ? money(w.cost / w.btc) : "–" }]),
          txs.length ? h("div", { class: "lst" }, txs.slice(0, 5).map(function (t) { return txItem(t); })) : h("p", { class: "mut" }, ["Noch keine Buchungen in dieser Wallet."]),
          txs.length > 5 ? h("button", { class: "lnk", onclick: function () { S.fwallet = w.id; go(null, "all"); } }, ["Alle " + txs.length + " in der Liste zeigen"]) : null
        ]));
      });
    }

    function secReconcile(b) {
      b.appendChild(h("h2", {}, ["Kontostände abgleichen"]));
      b.appendChild(h("p", { class: "mut", style: "max-width:70ch" }, ["Schau in deine Wallet oder bei der Börse nach und trag den echten Stand mit Datum ein. Wir vergleichen ihn mit dem, was laut deiner Liste an diesem Tag dort liegen müsste."]));
      var rec = L().reconcile(D.txs, D.ws);
      D.ws.forEach(function (w, i) {
        var r = rec[i], amt = h("input", { inputmode: "decimal", placeholder: "Stand in BTC", "aria-label": "Echter Stand " + w.name }), dt = h("input", { type: "date", value: today(), max: today(), "aria-label": "Datum" });
        var res;
        if (r.status === "open") res = h("span", {}, [h("span", { class: "kf-b open" }, ["noch nicht geprüft"])]);
        else if (r.status === "ok") res = h("span", {}, [h("span", { class: "kf-b ok" }, ["stimmt"]), h("small", { class: "mut" }, [" am " + fd(r.date) + ": " + fb(r.real) + " BTC"])]);
        else res = h("span", {}, [h("span", { class: "kf-b diff" }, [r.diff > 0 ? fb(r.diff) + " BTC fehlen in der Liste" : "Liste zeigt " + fb(-r.diff) + " BTC zu viel"]),
          h("small", { class: "mut" }, [" am " + fd(r.date) + ": echt " + fb(r.real) + ", Liste " + fb(r.list) + ". " + (r.diff > 0 ? "Fehlt ein Kauf, ein Eingang oder eine Umbuchung hierher?" : "Fehlt ein Verkauf, eine Gebühr oder eine Umbuchung weg von hier?")]), " ",
          h("button", { class: "lnk", onclick: function () { openTx({ type: r.diff > 0 ? "receive" : "fee", date: r.date, wallet: w.id, btc: Math.abs(r.diff), cur: cur(), note: "Aus Kontostand-Abgleich" }, true); } }, ["Differenz als Buchung eintragen"])]);
        b.appendChild(h("div", { class: "kf-rec" }, [
          h("div", {}, [h("b", {}, [w.name]), h("br"), h("small", { class: "mut" }, ["laut Liste heute " + fb(D.sum.res.balances[w.id] || 0) + " BTC"])]),
          h("div", { class: "kf-inl" }, [amt, dt, h("button", { class: "btn", onclick: function () {
            var v = pnum(amt.value); if (v == null || v < 0) { BN.ui.toast("Gib den Stand in BTC ein, z. B. 0,0125"); amt.focus(); return; }
            if (!dt.value || dt.value > today()) { BN.ui.toast("Das Datum darf nicht in der Zukunft liegen"); return; }
            var all = store().wallets().map(function (x) { return x.id === w.id ? Object.assign({}, x, { checks: (x.checks || []).concat([{ date: dt.value, btc: K.r8(v) }]) }) : x; });
            saveWs(all); draw();
          } }, ["Prüfen"])]),
          h("div", {}, [res, (w.checks || []).length ? h("details", {}, [h("summary", { class: "mut sm" }, [(w.checks.length) + " Prüfung(en)"]), h("ul", { class: "kf-list" }, w.checks.map(function (c, j) {
            return h("li", {}, [h("small", {}, [fd(c.date) + ": " + fb(c.btc) + " BTC"]), h("button", { class: "lnk", onclick: function () {
              var all = store().wallets().map(function (x) { return x.id === w.id ? Object.assign({}, x, { checks: x.checks.filter(function (_, k) { return k !== j; }) }) : x; }); saveWs(all); draw();
            } }, ["Entfernen"])]);
          }))]) : null])
        ]));
      });
    }

    function secWarnings(b) {
      b.appendChild(h("h2", {}, ["Warnungen"]));
      if (!D.warn.length) { b.appendChild(h("p", { class: "note" }, ["Keine Auffälligkeiten – deine Liste ist in sich stimmig."])); return; }
      b.appendChild(h("p", { class: "mut" }, ["Diese Punkte solltest du dir ansehen. Gerechnet wird trotzdem – aber Bestand, Einstand oder Steuer können dann falsch sein."]));
      var byId = {}; D.txs.forEach(function (t) { byId[t.id] = t; });
      b.appendChild(h("ul", { class: "kf-list" }, D.warn.slice().sort(function (a, c) { return a.date < c.date ? 1 : -1; }).map(function (w) {
        var t = byId[w.tx];
        return h("li", {}, [h("span", { class: "kf-l1" }, [h("span", {}, [h("span", { class: "kf-b " + (w.soft ? "mittel" : "error") }, [w.soft ? "Hinweis" : "Warnung"]), " " + w.text]),
          t ? h("small", {}, [typeLabel(t.type) + " · " + fb(t.btc) + " BTC · " + txLine(t)]) : null]), t ? h("button", { class: "lnk", onclick: function () { openTx(t); } }, ["Buchung öffnen"]) : null]);
      })));
    }

    function secProv(b) {
      b.appendChild(h("h2", {}, ["Herkunft und Nachweis"]));
      b.appendChild(h("p", { class: "mut", style: "max-width:72ch" }, ["Für jeden Verkauf, jede Ausgabe und Umbuchung zeigen wir, aus welchen Käufen die Bitcoin stammen (nach FIFO, älteste zuerst). Die Belegstärke sagt, wie gut du das belegen kannst: Kauf mit Betrag, Konto, Transaktions-ID und Adresse ist „gut“."]));
      var outs = D.txs.filter(function (t) { return t.type === "sell" || t.type === "spend" || t.type === "transfer"; }).sort(function (a, c) { return a.date < c.date ? 1 : -1; });
      if (!outs.length) { b.appendChild(h("p", { class: "note" }, ["Noch keine Verkäufe, Ausgaben oder Umbuchungen – es gibt nichts zurückzuverfolgen."])); return; }
      if (!S.prov || !outs.some(function (t) { return t.id === S.prov; })) S.prov = outs[0].id;
      var sel = h("select", { "aria-label": "Buchung wählen", onchange: function () { S.prov = sel.value; draw(); } }, outs.map(function (t) {
        return h("option", { value: t.id, selected: t.id === S.prov }, [fd(t.date) + " · " + typeLabel(t.type) + " · " + fb(t.btc) + " BTC · " + K.walletName(D.ws, t.wallet) + (t.type === "transfer" ? " → " + K.walletName(D.ws, t.toWallet) : "")]);
      }));
      b.appendChild(h("div", { class: "row" }, [h("label", {}, ["Buchung: "]), sel]));
      var chain = L().provenance(D.txs, S.prov) || [];
      var cnt = { gut: 0, mittel: 0, schwach: 0 }; chain.forEach(function (c) { cnt[c.strength] += c.btc; });
      var tot = chain.reduce(function (a, c) { return a + c.btc; }, 0), me = D.txs.find(function (t) { return t.id === S.prov; });
      if (!chain.length) b.appendChild(h("p", { class: "note" }, ["Für diese Buchung lässt sich keine Herkunft finden – vermutlich lag zu dem Zeitpunkt laut Liste nichts in der Wallet. Schau unter „Warnungen“."]));
      else {
        b.appendChild(BN.ui.kpis([{ label: "Belegt gut", value: fb(cnt.gut) + " BTC", tone: "good" }, { label: "mittel", value: fb(cnt.mittel) + " BTC", tone: "warn" }, { label: "schwach", value: fb(cnt.schwach) + " BTC", tone: cnt.schwach > 0 ? "bad" : null }]));
        if (me && tot + 1e-8 < me.btc) b.appendChild(h("p", { class: "note" }, ["Nur " + fb(tot) + " von " + fb(me.btc) + " BTC lassen sich einem Zugang zuordnen. Der Rest fehlt in der Liste."]));
        b.appendChild(h("ol", { class: "kf-list kf-chain" }, chain.map(function (c) {
          var o = c.origin || {}, p = o.proof || {}, miss = [];
          if (o.type && o.type !== "buy") miss.push(o.type === "start" ? "Startbestand ohne Kaufbeleg" : typeLabel(o.type) + " statt Kauf");
          if (o.fiat == null) miss.push("Betrag"); if (!p.account) miss.push("Konto"); if (!p.txid) miss.push("Transaktions-ID"); if (!p.address) miss.push("Adresse");
          return h("li", {}, [h("span", { class: "kf-l1" }, [
            h("span", {}, [h("b", {}, [fb(c.btc) + " BTC"]), " aus ", o.type ? tag(o.type) : "unbekannt", " vom " + fd(c.acquired), " ", h("span", { class: "kf-b " + c.strength }, ["Beleg " + c.strength])]),
            h("small", {}, [o.id ? K.walletName(D.ws, o.wallet) + (o.fiat != null ? " · " + money(o.fiat, o.cur || cur(), 2) + " für " + fb(o.btc) + " BTC" : "") + (miss.length ? " · fehlt: " + miss.join(", ") : " · vollständig") : "Ursprung nicht gefunden"])]),
            o.id ? h("button", { class: "lnk", onclick: function () { openTx(o); } }, [miss.length ? "Nachweis ergänzen" : "Ansehen"]) : null]);
        })));
      }
      // Übersicht über alle Abgänge
      var summary = outs.map(function (t) { var ch = L().provenance(D.txs, t.id) || []; return ch.length && ch.every(function (c) { return c.strength === "gut"; }); });
      b.appendChild(h("p", { class: "mut sm" }, [summary.filter(Boolean).length + " von " + outs.length + " Abgängen sind vollständig gut belegt."]));
    }

    function secWallets(b) {
      b.appendChild(h("h2", {}, ["Wallets und Börsen"]));
      var ws = store().wallets();
      b.appendChild(h("ul", { class: "kf-list" }, ws.map(function (w) {
        var n = D.txs.filter(function (t) { return t.wallet === w.id || t.toWallet === w.id; }).length, bal = D.sum.res.balances[w.id] || 0;
        var name = h("input", { value: w.name, "aria-label": "Name der Wallet", onchange: function () {
          var v = name.value.trim(); if (!v) { name.value = w.name; return; }
          saveWs(store().wallets().map(function (x) { return x.id === w.id ? Object.assign({}, x, { name: v }) : x; })); BN.ui.toast("Umbenannt"); draw();
        } });
        var kind = h("select", { "aria-label": "Art der Wallet", onchange: function () { saveWs(store().wallets().map(function (x) { return x.id === w.id ? Object.assign({}, x, { kind: kind.value }) : x; })); draw(); } },
          Object.keys(L().KINDS).map(function (k) { return h("option", { value: k, selected: k === w.kind }, [L().KINDS[k]]); }));
        return h("li", {}, [h("span", { class: "kf-inl", style: "flex:1 1 320px" }, [name, kind]),
          h("small", { class: "mut" }, [fb(bal) + " BTC · " + n + " Buchungen"]),
          h("button", { class: "lnk", onclick: function () {
            if (n > 0) { BN.ui.toast("„" + w.name + "“ ist nicht leer: " + n + " Buchungen. Lösche oder verschiebe sie zuerst."); return; }
            if (ws.length <= 1) { BN.ui.toast("Mindestens eine Wallet muss bleiben."); return; }
            confirmBox("Wallet löschen?", "„" + w.name + "“ hat keine Buchungen und wird gelöscht.", "Löschen", function () { saveWs(store().wallets().filter(function (x) { return x.id !== w.id; })); draw(); });
          }, title: n > 0 ? "Nur leere Wallets lassen sich löschen" : "Wallet löschen" }, ["Löschen"])]);
      })));
      var nm = h("input", { placeholder: "Name, z. B. Kraken oder BitBox", "aria-label": "Name der neuen Wallet" });
      var kd = h("select", { "aria-label": "Art" }, Object.keys(L().KINDS).map(function (k) { return h("option", { value: k }, [L().KINDS[k]]); }));
      b.appendChild(h("h3", {}, ["Neue Wallet"]));
      b.appendChild(h("div", { class: "kf-inl", style: "max-width:640px" }, [nm, kd, h("button", { class: "btn pri", onclick: function () {
        var v = nm.value.trim(); if (!v) { nm.focus(); BN.ui.toast("Gib einen Namen ein"); return; } addWallet(v, kd.value); BN.ui.toast("Wallet angelegt"); draw();
      } }, ["Anlegen"])]));
      b.appendChild(h("p", { class: "mut sm" }, ["Nur Wallets ohne Buchungen lassen sich löschen – so bleibt jede Buchung einer Wallet zugeordnet."]));
    }

    function secImport(b) {
      b.appendChild(h("h2", {}, ["Importieren"]));
      b.appendChild(h("div", { class: "kf-actions" }, [h("button", { class: "btn", onclick: openPlan }, ["Sparplan nachtragen"]), h("button", { class: "btn", onclick: openStart }, ["Startbestand eintragen"])]));
      b.appendChild(h("p", { class: "mut sm" }, ["Fotos oder PDFs von Kaufbelegen automatisch erkennen lassen kommt in einer späteren Ausbaustufe."]));
      var box = h("div", { class: "card" }); b.appendChild(box);
      importUI(box, function () { draw(); });
    }

    function backupJSON() { return JSON.stringify({ app: "stackwise", kind: "meine-kaeufe", version: 1, exported: new Date().toISOString(), purchases: store().txs(), wallets: store().wallets(), taxRules: store().taxRules() }, null, 2); }
    function secBackup(b) {
      b.appendChild(h("h2", {}, ["Als Datei sichern"]));
      b.appendChild(h("p", { class: "mut" }, ["Deine Buchungen und Wallets liegen " + (BN.server.on ? "im Add-on auf deinem Home Assistant" : "nur in diesem Browser") + ". Lädst du eine Sicherung herunter, kannst du sie auf einem anderen Gerät wiederherstellen."]));
      b.appendChild(h("div", { class: "kf-actions" }, [
        h("button", { class: "btn pri", onclick: function () { BN.ui.download("stackwise-kaeufe-" + today() + ".json", backupJSON()); } }, ["Sicherung herunterladen"]),
        h("button", { class: "btn", onclick: function () { BN.ui.copyText(backupJSON()); } }, ["Sicherung kopieren"])]));
      b.appendChild(h("h3", {}, ["Wiederherstellen"]));
      var ta = h("textarea", { rows: 5, style: "width:100%", placeholder: "Sicherung (JSON) hier einfügen …", "aria-label": "Sicherung einfügen" });
      var file = h("input", { type: "file", accept: ".json,application/json", "aria-label": "Sicherungsdatei wählen", onchange: function () { var fr = new FileReader(); fr.onload = function () { ta.value = fr.result; }; if (file.files[0]) fr.readAsText(file.files[0]); } });
      var mode = h("select", { "aria-label": "Art der Wiederherstellung" }, [h("option", { value: "merge" }, ["Ergänzen (ohne Duplikate)"]), h("option", { value: "replace" }, ["Ersetzen (alles Bisherige weg)"])]);
      b.appendChild(h("div", { class: "row" }, [file]));
      b.appendChild(ta);
      b.appendChild(h("div", { class: "row" }, [mode, h("button", { class: "btn", onclick: function () {
        var j; try { j = JSON.parse(ta.value); } catch (e) { BN.ui.toast("Das ist keine gültige Sicherung (JSON)."); return; }
        if (!j || !Array.isArray(j.purchases)) { BN.ui.toast("In der Sicherung fehlen die Buchungen."); return; }
        var apply = function () {
          if (mode.value === "replace") { store().saveTxs(j.purchases); if (Array.isArray(j.wallets) && j.wallets.length) store().saveWallets(j.wallets); BN.ui.toast(j.purchases.length + " Buchungen wiederhergestellt"); }
          else {
            var ws = store().wallets(), ids = {}; ws.forEach(function (w) { ids[w.id] = 1; });
            (j.wallets || []).forEach(function (w) { if (!ids[w.id]) ws.push(w); }); store().saveWallets(ws);
            var r = K.merge(store().txs(), j.purchases); store().saveTxs(r.txs); BN.ui.toast(r.added + " Buchungen ergänzt");
          }
          if (j.taxRules) store().saveTaxRules(j.taxRules);
          draw();
        };
        if (mode.value === "replace") confirmBox("Alles ersetzen?", "Deine " + D.txs.length + " Buchungen werden durch die " + j.purchases.length + " aus der Sicherung ersetzt.", "Ersetzen", apply); else apply();
      } }, ["Wiederherstellen"])]));
    }
    function secCsv(b) {
      b.appendChild(h("h2", {}, ["CSV-Export"]));
      b.appendChild(h("p", { class: "mut" }, ["Alle Buchungen als Tabelle (Semikolon, deutsche Zahlen) – für Excel, Numbers, die Steuerberatung oder zum späteren Wieder-Import über die Vorlage „Stackwise“."]));
      var csv = K.toCSV(D.txs, D.ws);
      b.appendChild(h("div", { class: "kf-actions" }, [h("button", { class: "btn pri", onclick: function () { BN.ui.download("stackwise-buchungen-" + today() + ".csv", "\uFEFF" + csv, "text/csv;charset=utf-8"); } }, ["CSV herunterladen"]),
        h("button", { class: "btn", onclick: function () { BN.ui.copyText(csv); } }, ["Kopieren"])]));
      b.appendChild(h("pre", { class: "kf-pre" }, [csv.split("\r\n").slice(0, 12).join("\n") + (D.txs.length > 11 ? "\n…" : "")]));
    }

    function reportText() {
      var s = D.sum, lines = ["Bitcoin-Käufe – Stand " + fd(today()), "", "Bestand: " + fb(s.total) + " BTC", "Wert heute: " + money(s.value) + " (Kurs " + money(s.spot) + ")", "Einstand: " + money(s.cost), "Durchschnittskurs: " + (s.total > 0 ? money(s.avg) : "–"), "Gewinn auf dem Papier: " + signed(s.gain), "", "Wallets:"];
      s.byWallet.forEach(function (w) { lines.push("  " + w.name + ": " + fb(w.btc) + " BTC (" + money(w.value) + ")"); });
      lines.push("", "Buchungen (" + D.txs.length + "):");
      D.txs.slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; }).forEach(function (t) { lines.push("  " + fd(t.date) + "  " + typeLabel(t.type) + "  " + fb(t.btc) + " BTC  " + K.walletName(D.ws, t.wallet) + (t.type === "transfer" ? " → " + K.walletName(D.ws, t.toWallet) : "") + (t.fiat != null && t.type !== "transfer" ? "  " + money(t.fiat, t.cur || cur(), 2) : "")); });
      lines.push("", "Rechenhilfe, keine Steuer- oder Anlageberatung.");
      return lines.join("\n");
    }
    function reportBody() {
      var s = D.sum, rows = D.txs.slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; });
      return h("div", { class: "kf-rep" }, [
        h("p", { class: "mut" }, ["Stand " + fd(today()) + " · Werte in " + cur()]),
        kpis(),
        h("h3", {}, ["Wallets"]),
        h("table", { class: "data" }, [h("thead", {}, [h("tr", {}, ["Wallet", "BTC", "Wert", "Einstand"].map(function (x) { return h("th", {}, [x]); }))]),
          h("tbody", {}, s.byWallet.map(function (w) { return h("tr", {}, [h("td", {}, [w.name]), h("td", {}, [fb(w.btc)]), h("td", {}, [money(w.value)]), h("td", {}, [money(w.cost)])]); }))]),
        h("h3", {}, ["Buchungen"]),
        h("div", { class: "scroll" }, [h("table", { class: "data" }, [h("thead", {}, [h("tr", {}, ["Datum", "Art", "Wallet", "BTC", "Betrag"].map(function (x) { return h("th", {}, [x]); }))]),
          h("tbody", {}, rows.map(function (t) { return h("tr", {}, [h("td", {}, [fd(t.date)]), h("td", {}, [typeLabel(t.type)]), h("td", {}, [K.walletName(D.ws, t.wallet) + (t.type === "transfer" ? " → " + K.walletName(D.ws, t.toWallet) : "")]), h("td", {}, [fb(t.btc)]), h("td", {}, [t.fiat != null && t.type !== "transfer" ? money(t.fiat, t.cur || cur(), 2) : "–"])]); }))])]),
        h("p", { class: "disc" }, ["Rechenhilfe, keine Steuer- oder Anlageberatung."])
      ]);
    }
    function openReport() {
      BN.ui.modal("Bericht: Bitcoin-Käufe", reportBody(), { wide: true, buttons: [
        h("button", { class: "btn", onclick: function () { BN.ui.copyText(reportText()); } }, ["Als Text kopieren"]),
        h("button", { class: "btn pri", onclick: function () { document.body.classList.add("printing"); try { window.print(); } catch (e) { BN.ui.toast("Drucken ist hier gesperrt – nutze „Als Text kopieren“."); } setTimeout(function () { document.body.classList.remove("printing"); }, 500); } }, ["Drucken / PDF"])] });
    }
    function secReport(b) {
      b.appendChild(h("h2", {}, ["Bericht"]));
      b.appendChild(h("p", { class: "mut" }, ["Übersicht mit Kennzahlen, Wallets und allen Buchungen – zum Drucken, als PDF oder als Text."]));
      b.appendChild(h("div", { class: "kf-actions" }, [h("button", { class: "btn pri", onclick: openReport }, ["Bericht öffnen"]), h("button", { class: "btn", onclick: function () { BN.ui.copyText(reportText()); } }, ["Als Text kopieren"])]));
      b.appendChild(h("pre", { class: "kf-pre" }, [reportText().split("\n").slice(0, 16).join("\n") + "\n…"]));
    }

    /* ---------- Wallet-Auswahl mit „+ neue Wallet“ ---------- */
    function walletPicker(value, onPick, label, exclude) {
      var wrap = h("div", {});
      function build(v) {
        wrap.innerHTML = "";
        var ws = store().wallets().filter(function (w) { return w.id !== exclude; });
        var s = h("select", { "aria-label": label || "Wallet", onchange: function () {
          if (s.value === "__new") {
            var inp = h("input", { placeholder: "Name der neuen Wallet", "aria-label": "Name der neuen Wallet" });
            var row = h("div", { class: "kf-inl", style: "margin-top:6px" }, [inp, h("button", { type: "button", class: "btn", onclick: function () {
              var nm = inp.value.trim(); if (!nm) { inp.focus(); return; }
              var w = addWallet(nm, "other"); build(w.id); onPick(w.id); BN.ui.toast("Wallet „" + nm + "“ angelegt");
            } }, ["Anlegen"])]);
            wrap.appendChild(row); setTimeout(function () { inp.focus(); }, 0);
          } else { onPick(s.value); var r = wrap.querySelector(".kf-inl"); if (r) r.remove(); }
        } }, [!v ? h("option", { value: "" }, ["– wählen –"]) : null].concat(ws.map(function (w) { return h("option", { value: w.id, selected: w.id === v }, [w.name]); })).concat([h("option", { value: "__new" }, ["+ neue Wallet"])]));
        wrap.appendChild(s);
      }
      build(value);
      return wrap;
    }

    /* ---------- Buchung eintragen / ändern ---------- */
    function openTx(tx, asNew) {
      var editing = !!(tx && tx.id && !asNew);
      var ws = store().wallets(), last = BN.store.get("kf:lastWallet", null);
      var defW = ws.some(function (w) { return w.id === last; }) ? last : ws[0].id;
      var F0 = Object.assign({ type: "buy", date: today(), wallet: defW, btc: null, fiat: null, cur: cur(), toWallet: "", feeBtc: null, note: "", proof: {} }, tx || {});
      F0.proof = Object.assign({}, F0.proof || {});
      var body = h("div"), msg, m;
      function moreOpen() { return !!(F0.note || F0.proof.account || F0.proof.txid || F0.proof.address); }
      var detOpen = moreOpen();
      function txFromForm() {
        var t = { id: editing ? tx.id : null, type: F0.type, date: F0.date, wallet: F0.wallet, btc: F0.btc != null ? K.r8(F0.btc) : null, cur: F0.cur };
        if (F0.type !== "transfer" && F0.type !== "fee" && F0.fiat != null && F0.fiat !== "") t.fiat = Math.round(F0.fiat * 100) / 100;
        if (F0.type === "transfer") { t.toWallet = F0.toWallet; if (F0.feeBtc) t.feeBtc = K.r8(F0.feeBtc); }
        var p = {}; ["account", "txid", "address"].forEach(function (k) { if (F0.proof[k] && String(F0.proof[k]).trim()) p[k] = String(F0.proof[k]).trim(); });
        if (Object.keys(p).length) t.proof = p;
        if (F0.note && F0.note.trim()) t.note = F0.note.trim();
        t.source = editing ? (tx.source || "manual") : (F0.source && F0.source !== "demo" ? F0.source : "manual");
        if (!editing && String(t.id || "").indexOf("demo-") === 0) t.id = null;
        if (editing && tx.estimated && t.fiat === tx.fiat) t.estimated = true;
        return t;
      }
      function check(showErrors) {
        var t = txFromForm(), v = K.validate(Object.assign({}, t, { id: t.id || "_new" }), store().txs(), store().wallets(), today());
        msg.innerHTML = "";
        if (showErrors) v.errors.forEach(function (e) { msg.appendChild(h("p", { class: "e", role: "alert" }, [e])); });
        v.warnings.forEach(function (w) { msg.appendChild(h("p", { class: "w" }, [w])); });
        if (t.btc > 0 && t.date && t.date <= today() && t.date >= "2010-07-18" && t.type !== "transfer" && t.type !== "fee") {
          var p = priceAt(t.date, t.cur);
          msg.appendChild(h("p", { class: "i" }, ["Kurs am " + fd(t.date) + ": etwa " + money(p, t.cur) + " je BTC → " + fb(t.btc) + " BTC ≈ " + money(t.btc * p, t.cur, 2) + (t.fiat > 0 ? " · dein Preis: " + money(t.fiat / t.btc, t.cur) + " je BTC" : "")]));
        }
        return v;
      }
      function fld(label, ctl, wide, help) { return h("div", { class: "fld" + (wide ? " wide" : "") }, [h("label", {}, [label]), ctl, help ? h("small", {}, [help]) : null]); }
      function numIn(key, style, ph, obj) {
        obj = obj || F0;
        var v = obj[key], i = h("input", { inputmode: "decimal", placeholder: ph || "", value: v == null || v === "" ? "" : (style === "btc" ? fb(v).replace(/0+$/, "").replace(/,$/, "") : (+v).toLocaleString("de-DE", { maximumFractionDigits: 2 })),
          oninput: function () { var n = i.value.trim() === "" ? null : pnum(i.value, style === "btc" ? "auto" : "de"); obj[key] = n; check(false); } });
        return i;
      }
      function draw2() {
        body.innerHTML = "";
        var T = F0.type, more = ["receive", "income", "spend", "fee", "start"];
        var moreSel = h("select", { "aria-label": "Weitere Arten", onchange: function () { if (moreSel.value) { F0.type = moreSel.value; draw2(); } } },
          [h("option", { value: "" }, ["Weitere Arten …"])].concat(more.map(function (k) { return h("option", { value: k, selected: k === T }, [L().TYPES[k].label]); })));
        body.appendChild(h("div", { class: "row", style: "margin-top:0" }, [h("div", { class: "seg", role: "group", "aria-label": "Art" }, ["buy", "sell", "transfer"].map(function (k) {
          return h("button", { type: "button", class: k === T ? "on" : "", onclick: function () { F0.type = k; draw2(); } }, [L().TYPES[k].label]);
        })), moreSel]));
        var hint = { buy: "Bitcoin gekauft – mit Betrag inklusive Gebühren.", sell: "Bitcoin verkauft – Betrag, den du erhalten hast.", transfer: "Zwischen zwei eigenen Wallets verschoben. Das Kaufdatum wandert mit, steuerlich ist das kein Verkauf.",
          receive: "Geschenk oder Lohn – Wert am Tag des Eingangs.", income: "Staking, Zinsen, Mining oder Prämien – zählt beim Zufluss als sonstige Einkünfte (Freigrenze 256 € im Jahr) und startet eine eigene Haltefrist.", spend: "Mit Bitcoin bezahlt – zählt steuerlich wie ein Verkauf.", fee: "Gebühr in BTC, die von der Wallet abging.", start: "Bestand, dessen einzelne Käufe du nicht mehr weißt." }[T];
        body.appendChild(h("p", { class: "mut sm", style: "margin:4px 0 12px" }, [hint]));
        var dIn = h("input", { type: "date", value: F0.date || "", max: today(), min: "2009-01-03", oninput: function () { F0.date = dIn.value; check(false); } });
        var grid = h("div", { class: "kf-form" }, [
          fld("Datum", dIn),
          fld(T === "transfer" ? "Von Wallet" : "Wallet", walletPicker(F0.wallet, function (id) { F0.wallet = id; check(false); }, "Wallet")),
          T === "transfer" ? fld("Nach Wallet", walletPicker(F0.toWallet, function (id) { F0.toWallet = id; check(false); }, "Ziel-Wallet")) : null,
          fld("Menge", h("div", { class: "fw" }, [numIn("btc", "btc", "z. B. 0,0125"), h("span", { class: "sx" }, ["BTC"])])),
          T === "transfer" ? fld("Netzwerkgebühr", h("div", { class: "fw" }, [numIn("feeBtc", "btc", "z. B. 0,00002"), h("span", { class: "sx" }, ["BTC"])]), false, "Geht zusätzlich von der Start-Wallet ab.") : null
        ]);
        if (T !== "transfer" && T !== "fee") {
          var lbl = { buy: "Bezahlt (inkl. Gebühren)", sell: "Erhalten (nach Gebühren)", receive: "Wert am Tag (optional)", income: "Wert am Tag (optional)", spend: "Gegenwert (optional)", start: "Einstand (optional)" }[T];
          var fIn = numIn("fiat", "money", T === "buy" ? "z. B. 250" : "leer = Kurs vom Tag");
          grid.appendChild(fld(lbl, h("div", { class: "kf-inl" }, [fIn, curSel(F0.cur, function (c) { F0.cur = c; check(false); })]), true));
          grid.appendChild(h("div", { class: "fld wide" }, [h("button", { type: "button", class: "lnk", style: "align-self:flex-start;padding-left:0", onclick: function () {
            if (!(F0.btc > 0) || !F0.date) { BN.ui.toast("Erst Datum und Menge eintragen"); return; }
            F0.fiat = Math.round(F0.btc * priceAt(F0.date, F0.cur) * 100) / 100; draw2();
          } }, ["Betrag aus dem Kurs vom Tag übernehmen"])]));
        }
        body.appendChild(grid);
        var proofIn = function (k, ph) { var i = h("input", { value: F0.proof[k] || "", placeholder: ph, oninput: function () { F0.proof[k] = i.value; } }); return i; };
        var noteIn = h("textarea", { rows: 2, oninput: function () { F0.note = noteIn.value; } }); noteIn.value = F0.note || "";
        var det = h("details", { class: "grp", open: detOpen, ontoggle: function () { detOpen = det.open; } }, [h("summary", {}, [h("b", {}, ["Nachweis und Notiz"]), h("span", { class: "mut" }, [" – hilft später bei Steuer und Herkunft"])]),
          h("div", { class: "kf-form", style: "margin-top:10px" }, [fld("Konto / Börse", proofIn("account", "z. B. Kraken, Konto-Nr. …")), fld("Transaktions-ID", proofIn("txid", "Order- oder Blockchain-ID")),
            fld("Adresse", proofIn("address", "bc1…"), true), fld("Notiz", noteIn, true)])]);
        body.appendChild(det);
        msg = h("div", { class: "kf-msg", "aria-live": "polite" }); body.appendChild(msg);
        body.appendChild(h("div", { class: "kf-foot" }, [
          editing ? h("button", { class: "btn ghost lft", onclick: function () { m.close(); askDelete([tx.id]); } }, ["Löschen"]) : null,
          h("button", { class: "btn", onclick: function () { m.close(); } }, ["Abbrechen"]),
          !editing ? h("button", { class: "btn", onclick: function () { save(true); } }, ["Speichern und nächster Monat"]) : null,
          h("button", { class: "btn pri", onclick: function () { save(false); } }, ["Speichern"])
        ]));
        check(false);
      }
      function save(next) {
        var v = check(true); if (v.errors.length) { var e = msg.querySelector(".e"); if (e) e.scrollIntoView({ block: "nearest" }); return; }
        var t = txFromForm(), all = store().txs();
        if (editing) all = all.map(function (x) { return x.id === tx.id ? t : x; });
        else { t.id = L().uid("t"); all = all.concat([t]); }
        store().saveTxs(all); BN.store.set("kf:lastWallet", t.wallet);
        var warnTxt = v.warnings.length ? " – mit Hinweis" : "";
        if (next) {
          var nd = K.addMonths(F0.date, 1);
          if (nd > today()) { m.close(); BN.ui.toast("Gespeichert" + warnTxt + ". Der nächste Monat liegt in der Zukunft."); draw(); return; }
          F0.date = nd; F0.proof = { account: F0.proof.account }; draw2(); BN.ui.toast("Gespeichert" + warnTxt + " – weiter mit " + fd(nd)); draw();
          return;
        }
        m.close(); BN.ui.toast((editing ? "Geändert" : "Gespeichert") + warnTxt); draw();
      }
      draw2();
      m = BN.ui.modal(editing ? "Buchung ändern" : "Buchung eintragen", body);
    }

    /* ---------- Sparplan ---------- */
    function openPlan() {
      var ws = store().wallets(), y = +today().slice(0, 4), m0 = today().slice(0, 7);
      var P = { amount: 100, cur: cur(), start: (y - 1) + m0.slice(4), months: 13, day: 1, wallet: BN.store.get("kf:lastWallet", ws[0].id), feePct: 0 };
      if (!ws.some(function (w) { return w.id === P.wallet; })) P.wallet = ws[0].id;
      var body = h("div"), prev = h("div"), m;
      function monthsTo(start) { var a = +start.slice(0, 4) * 12 + +start.slice(5, 7), b = +today().slice(0, 4) * 12 + +today().slice(5, 7); return Math.max(1, b - a + 1); }
      function calc() { return K.planTxs(P, today(), function (d, c) { return priceAt(d, c); }, store().txs()); }
      function update() {
        prev.innerHTML = "";
        var r = calc(), btc = r.txs.reduce(function (a, t) { return a + t.btc; }, 0), sum = r.txs.reduce(function (a, t) { return a + t.fiat; }, 0);
        prev.appendChild(BN.ui.kpis([{ label: "Käufe", value: String(r.txs.length), sub: r.txs.length ? fd(r.txs[0].date) + " – " + fd(r.txs[r.txs.length - 1].date) : "" },
          { label: "Eingezahlt", value: money(sum, P.cur) }, { label: "Bitcoin", value: fb(btc) + " BTC" }, { label: "Durchschnittskurs", value: btc > 0 ? money(sum / btc, P.cur) : "–" }]));
        var notes = [];
        if (r.future) notes.push(r.future + " Monat(e) liegen in der Zukunft und werden nicht eingetragen.");
        if (r.dup) notes.push(r.dup + " Kauf/Käufe gibt es schon in deiner Liste – sie werden übersprungen.");
        notes.push("Die Menge je Monat rechnen wir aus dem historischen Kurs am Kauftag (Tageskurs aus unserer Kurshistorie, ggf. mit heutigem Wechselkurs umgerechnet). Deine echten Mengen weichen leicht ab – du kannst jede Buchung danach ändern.");
        notes.forEach(function (n) { prev.appendChild(h("p", { class: "mut sm" }, [n])); });
        btn.textContent = r.txs.length ? r.txs.length + " Käufe eintragen" : "Nichts einzutragen"; btn.disabled = !r.txs.length;
      }
      var btn = h("button", { class: "btn pri", onclick: function () {
        var r = calc(); if (!r.txs.length) return;
        store().saveTxs(store().txs().concat(r.txs)); BN.store.set("kf:lastWallet", P.wallet); m.close(); BN.ui.toast(r.txs.length + " Käufe eingetragen"); draw();
      } }, ["Eintragen"]);
      var amt = h("input", { inputmode: "decimal", value: String(P.amount), oninput: function () { var n = pnum(amt.value, "de"); P.amount = n > 0 ? n : 0; update(); } });
      var start = h("input", { type: "month", value: P.start, max: m0, oninput: function () { if (/^\d{4}-\d{2}$/.test(start.value)) { P.start = start.value; if (toNow.checked) { P.months = monthsTo(P.start); mon.value = P.months; } update(); } } });
      var mon = h("input", { inputmode: "numeric", value: String(P.months), oninput: function () { var n = parseInt(mon.value, 10); P.months = n > 0 ? Math.min(600, n) : 0; toNow.checked = false; update(); } });
      var toNow = h("input", { type: "checkbox", checked: true, onchange: function () { if (toNow.checked) { P.months = monthsTo(P.start); mon.value = P.months; update(); } } });
      var day = h("select", { onchange: function () { P.day = +day.value; update(); } }, Array.from({ length: 28 }, function (_, i) { return h("option", { value: i + 1, selected: i + 1 === P.day }, [String(i + 1) + "."]); }));
      var fee = h("input", { inputmode: "decimal", value: "0", oninput: function () { var n = pnum(fee.value, "de"); P.feePct = n >= 0 && n < 50 ? n : 0; update(); } });
      P.months = monthsTo(P.start);
      body.appendChild(h("p", { class: "mut", style: "margin-top:0" }, ["Du kaufst jeden Monat für einen festen Betrag? Trag den Plan einmal ein – wir legen alle Käufe bis heute auf einmal an."]));
      body.appendChild(h("div", { class: "kf-form" }, [
        h("div", { class: "fld" }, [h("label", {}, ["Betrag pro Monat"]), h("div", { class: "kf-inl" }, [amt, curSel(P.cur, function (c) { P.cur = c; update(); })])]),
        h("div", { class: "fld" }, [h("label", {}, ["Wallet"]), walletPicker(P.wallet, function (id) { P.wallet = id; update(); })]),
        h("div", { class: "fld" }, [h("label", {}, ["Erster Monat"]), start]),
        h("div", { class: "fld" }, [h("label", {}, ["Anzahl Monate"]), mon, h("label", { class: "chk" }, [toNow, " bis heute"])]),
        h("div", { class: "fld" }, [h("label", {}, ["Kauftag im Monat"]), day]),
        h("div", { class: "fld" }, [h("label", {}, ["Gebühr in %"]), fee, h("small", {}, ["Wird vom Betrag abgezogen, bevor Bitcoin gekauft werden."])])
      ]));
      body.appendChild(prev);
      body.appendChild(h("div", { class: "kf-foot" }, [h("button", { class: "btn", onclick: function () { m.close(); } }, ["Abbrechen"]), btn]));
      update();
      m = BN.ui.modal("Sparplan nachtragen", body);
    }

    /* ---------- Startbestand ---------- */
    function openStart() {
      var ws = store().wallets();
      var P = { btc: null, date: K.addMonths(today(), -24).slice(0, 8) + "01", wallet: ws[0].id, fiat: null, cur: cur() };
      var body = h("div"), info = h("div", { class: "kf-msg" }), m;
      function update() {
        info.innerHTML = "";
        if (P.btc > 0 && P.date && P.date <= today()) {
          var p = priceAt(P.date, P.cur);
          info.appendChild(h("p", { class: "i" }, ["Kurs am " + fd(P.date) + ": etwa " + money(p, P.cur) + " → Einstand " + (P.fiat > 0 ? money(P.fiat, P.cur, 2) + " (deine Angabe)" : "≈ " + money(P.btc * p, P.cur, 2) + " (aus dem Kurs)")]));
        }
      }
      var amt = h("input", { inputmode: "decimal", placeholder: "z. B. 0,25", oninput: function () { P.btc = pnum(amt.value, "auto"); update(); } });
      var dt = h("input", { type: "date", value: P.date, max: today(), min: "2009-01-03", oninput: function () { P.date = dt.value; update(); } });
      var fi = h("input", { inputmode: "decimal", placeholder: "leer = Kurs vom Tag", oninput: function () { P.fiat = fi.value.trim() ? pnum(fi.value, "de") : null; update(); } });
      body.appendChild(h("p", { class: "mut", style: "margin-top:0" }, ["Du weißt nicht mehr jeden einzelnen Kauf? Trag deinen Bestand mit einem ungefähren Datum ein. Für Steuer und Herkunft ist das nur ein schwacher Nachweis – später kannst du ihn durch echte Käufe ersetzen."]));
      body.appendChild(h("div", { class: "kf-form" }, [
        h("div", { class: "fld" }, [h("label", {}, ["Menge"]), h("div", { class: "fw" }, [amt, h("span", { class: "sx" }, ["BTC"])])]),
        h("div", { class: "fld" }, [h("label", {}, ["Datum (ungefähr)"]), dt]),
        h("div", { class: "fld" }, [h("label", {}, ["Wallet"]), walletPicker(P.wallet, function (id) { P.wallet = id; })]),
        h("div", { class: "fld" }, [h("label", {}, ["Einstand (optional)"]), h("div", { class: "kf-inl" }, [fi, curSel(P.cur, function (c) { P.cur = c; update(); })])])
      ]));
      body.appendChild(info);
      var err = h("div", { class: "kf-msg" }); body.appendChild(err);
      body.appendChild(h("div", { class: "kf-foot" }, [h("button", { class: "btn", onclick: function () { m.close(); } }, ["Abbrechen"]), h("button", { class: "btn pri", onclick: function () {
        var p = P.date && P.date <= today() && P.date >= "2009-01-03" ? priceAt(P.date, P.cur) : 0;
        var t = { id: L().uid("t"), type: "start", date: P.date, wallet: P.wallet, btc: P.btc > 0 ? K.r8(P.btc) : null, fiat: P.fiat > 0 ? Math.round(P.fiat * 100) / 100 : Math.round((P.btc || 0) * p * 100) / 100, cur: P.cur, source: "manual", note: "Startbestand" };
        var v = K.validate(t, store().txs(), store().wallets(), today());
        err.innerHTML = ""; v.errors.forEach(function (e) { err.appendChild(h("p", { class: "e", role: "alert" }, [e])); });
        if (v.errors.length) return;
        store().saveTxs(store().txs().concat([t])); m.close(); BN.ui.toast("Startbestand eingetragen"); draw();
      } }, ["Eintragen"])]));
      update();
      m = BN.ui.modal("Startbestand eintragen", body);
    }

    /* ---------- CSV-Import ---------- */
    function openImport() {
      var box = h("div"), m = BN.ui.modal("CSV importieren", box, { wide: true });
      importUI(box, function () { m.close(); draw(); });
    }
    function importUI(box, done) {
      var C = BN.csvimport, ws0 = store().wallets();
      var I = { text: "", table: null, tpl: "generic", map: {}, pending: {}, opts: { wallet: BN.store.get("kf:lastWallet", ws0[0].id), cur: cur(), deposits: "skip", withdrawals: "skip", otherWallet: "", numStyle: "auto", dateOrder: "auto", account: "" } };
      if (!ws0.some(function (w) { return w.id === I.opts.wallet; })) I.opts.wallet = ws0[0].id;
      var top = h("div"), mid = h("div");
      box.appendChild(top); box.appendChild(mid);
      var ta = h("textarea", { rows: 6, style: "width:100%;font:13px/1.4 ui-monospace,Menlo,monospace", placeholder: "CSV-Inhalt hier einfügen (aus Excel kopiert geht auch – Tabs werden erkannt) …", "aria-label": "CSV-Text einfügen" });
      var file = h("input", { type: "file", accept: ".csv,.txt,text/csv,text/plain", "aria-label": "CSV-Datei wählen", onchange: function () {
        var f = file.files[0]; if (!f) return;
        var fr = new FileReader();
        fr.onload = function () {
          var txt = String(fr.result);
          if (txt.indexOf("\uFFFD") >= 0) { var fr2 = new FileReader(); fr2.onload = function () { ta.value = String(fr2.result); read(); }; fr2.readAsText(f, "windows-1252"); return; }
          ta.value = txt; read();
        };
        fr.readAsText(f, "utf-8");
      } });
      top.appendChild(h("p", { class: "mut", style: "margin-top:0" }, ["Lade den Export deiner Börse oder deines Steuer-Tools. Die Datei wird nur hier im Browser gelesen. Erkannt werden Komma, Semikolon und Tab, deutsche und englische Zahlen und die üblichen Datumsformate. Übernommen werden nur Bitcoin-Zeilen."]));
      top.appendChild(h("div", { class: "row" }, [file]));
      top.appendChild(ta);
      top.appendChild(h("div", { class: "row" }, [h("button", { class: "btn pri", onclick: read }, ["Einlesen"]), h("small", { class: "mut" }, ["Vorlagen: " + Object.keys(C.TEMPLATES).filter(function (k) { return k !== "generic"; }).map(function (k) { return C.TEMPLATES[k].label; }).join(", ")])]));
      function read() {
        I.text = ta.value; I.table = C.parse(I.text);
        if (!I.table.header.length || !I.table.rows.length) { mid.innerHTML = ""; mid.appendChild(h("div", { class: "kf-msg" }, [h("p", { class: "e" }, ["Keine Tabelle gefunden. Brauche eine Kopfzeile und mindestens eine Datenzeile."])])); return; }
        I.tpl = C.detect(I.table.header); I.map = C.autoMap(I.table.header, I.tpl); I.pending = {};
        I.opts.account = C.TEMPLATES[I.tpl].own || I.tpl === "generic" ? "" : C.TEMPLATES[I.tpl].label.replace(/\s*\(.*\)$/, "");
        I.opts.numStyle = "auto"; I.opts.dateOrder = "auto";
        drawMid();
      }
      function resolveWallet(name) {
        var key = name.trim().toLowerCase(), w = store().wallets().find(function (x) { return x.name.trim().toLowerCase() === key; });
        if (w) return w.id;
        if (!I.pending[key]) I.pending[key] = { id: L().uid("w"), name: name.trim(), kind: "other", checks: [] };
        return I.pending[key].id;
      }
      function convert() {
        return C.convert(I.table, I.map, Object.assign({}, I.opts, { template: I.tpl, existing: store().txs(), today: today(), resolveWallet: resolveWallet, estimate: function (d, c) { return priceAt(d, c); } }));
      }
      function selBox(label, val, opts, on, help) {
        var s = h("select", { "aria-label": label, onchange: function () { on(s.value); } }, opts.map(function (o) { return h("option", { value: o[0], selected: String(o[0]) === String(val) }, [o[1]]); }));
        return h("div", { class: "fld" }, [h("label", {}, [label]), s, help ? h("small", {}, [help]) : null]);
      }
      function drawMid() {
        mid.innerHTML = "";
        var tp = C.TEMPLATES[I.tpl], r = convert(), hd = I.table.header, wsAll = store().wallets();
        var colOpts = [["", "– keine –"]].concat(hd.map(function (x, i) { return [String(i), (x || "Spalte " + (i + 1))]; }));
        mid.appendChild(h("h3", {}, ["Einstellungen"]));
        mid.appendChild(h("div", { class: "kf-map" }, [
          selBox("Vorlage", I.tpl, Object.keys(C.TEMPLATES).map(function (k) { return [k, C.TEMPLATES[k].label]; }), function (v) { I.tpl = v; I.map = C.autoMap(hd, v); I.opts.account = C.TEMPLATES[v].own || v === "generic" ? "" : C.TEMPLATES[v].label.replace(/\s*\(.*\)$/, ""); drawMid(); }, "Automatisch erkannt – bei Bedarf ändern"),
          h("div", { class: "fld" }, [h("label", {}, [tp.own ? "Wallet (falls Spalte leer)" : "In Wallet"]), walletPicker(I.opts.wallet, function (id) { I.opts.wallet = id; drawMid(); }, "Ziel-Wallet")]),
          selBox("Währung (falls keine Spalte)", I.opts.cur, [["EUR", "EUR"], ["USD", "USD"], ["CHF", "CHF"]], function (v) { I.opts.cur = v; drawMid(); }),
          h("div", { class: "fld" }, [h("label", {}, ["Konto für den Nachweis"]), (function () { var i = h("input", { value: I.opts.account, placeholder: "z. B. Kraken", onchange: function () { I.opts.account = i.value.trim(); drawMid(); } }); return i; })()])
        ]));
        mid.appendChild(h("details", { class: "grp", open: !!(r.dateAmbiguous || I.fine) || null, ontoggle: function (e) { I.fine = e.target.open; } }, [h("summary", {}, [h("b", {}, ["Feineinstellungen"]), h("span", { class: "mut" }, [" – Ein-/Auszahlungen, Zahlen- und Datumsformat, Gebühren" + (r.dateAmbiguous ? " (Datum prüfen!)" : "")])]), h("div", { class: "kf-map" }, [
          selBox("Einzahlungen von BTC", I.opts.deposits, [["skip", "überspringen"], ["receive", "als „Erhalten“ buchen"], ["transfer", "als Umbuchung von …"]], function (v) { I.opts.deposits = v; drawMid(); }, "Oft kommen sie von deiner eigenen Wallet."),
          selBox("Auszahlungen von BTC", I.opts.withdrawals, [["skip", "überspringen"], ["transfer", "als Umbuchung nach …"], ["spend", "als Ausgabe buchen"]], function (v) { I.opts.withdrawals = v; drawMid(); }),
          (I.opts.deposits === "transfer" || I.opts.withdrawals === "transfer") ? selBox("… andere eigene Wallet", I.opts.otherWallet, [["", "– wählen –"]].concat(wsAll.filter(function (w) { return w.id !== I.opts.wallet; }).map(function (w) { return [w.id, w.name]; })), function (v) { I.opts.otherWallet = v; drawMid(); }) : null,
          selBox("Zahlenformat", I.opts.numStyle, [["auto", "automatisch (" + (r.numStyle === "de" ? "1.234,56" : "1,234.56") + ")"], ["de", "1.234,56 (deutsch)"], ["en", "1,234.56 (englisch)"]], function (v) { I.opts.numStyle = v; drawMid(); }),
          !r.dateSlash ? null : selBox("Datumsformat bei 01/02/2024", I.opts.dateOrder, [["auto", "automatisch (" + (r.dateOrder === "dmy" ? "Tag/Monat" : "Monat/Tag") + ")"], ["dmy", "Tag/Monat/Jahr"], ["mdy", "Monat/Tag/Jahr"]], function (v) { I.opts.dateOrder = v; drawMid(); }, r.dateAmbiguous ? "Nicht eindeutig – bitte prüfen!" : null),
          selBox("Gebühr im Betrag", r.feeIncluded ? "1" : "0", [["1", "schon enthalten"], ["0", "kommt noch dazu"]], function (v) { I.opts.feeIncluded = v === "1"; drawMid(); })
        ])]));
        if (I.opts.deposits === "transfer" || I.opts.withdrawals === "transfer") if (!I.opts.otherWallet) mid.appendChild(h("p", { class: "mut sm" }, ["Wähle die andere Wallet, sonst werden Ein-/Auszahlungen übersprungen."]));
        mid.appendChild(h("h3", {}, ["Spaltenzuordnung"]));
        var flds = C.fieldsFor(I.tpl), main = flds.slice(0, tp.mode === "pair" ? 10 : 7), rest = flds.slice(main.length);
        var mapSel = function (f) { return selBox(C.FIELD_LABELS[f] || f, I.map[f] == null ? "" : I.map[f], colOpts, function (v) { if (v === "") delete I.map[f]; else I.map[f] = +v; drawMid(); }); };
        mid.appendChild(h("div", { class: "kf-map" }, main.map(mapSel)));
        mid.appendChild(h("details", {}, [h("summary", { class: "mut" }, ["Weitere Spalten (Nachweis, Notiz …)"]), h("div", { class: "kf-map" }, rest.map(mapSel))]));
        if (I.map.date == null) mid.appendChild(h("div", { class: "kf-msg" }, [h("p", { class: "e" }, ["Ordne die Spalte „Datum“ zu."])]));
        var c = r.counts;
        mid.appendChild(h("h3", {}, ["Vorschau"]));
        mid.appendChild(h("div", { class: "kf-chips" }, [h("span", { class: "kf-b ok" }, [c.ok + " neu"]), h("span", { class: "kf-b dup" }, [c.dup + " Duplikate"]), h("span", { class: "kf-b nonbtc" }, [c.nonbtc + " kein Bitcoin"]),
          h("span", { class: "kf-b skip" }, [c.skip + " übersprungen"]), h("span", { class: "kf-b error" }, [c.error + " Fehler"]), c.merged ? h("span", { class: "kf-b merged" }, [c.merged + " zusammengeführt"]) : null]));
        var LBL = { ok: "neu", dup: "Duplikat", nonbtc: "kein BTC", skip: "übersprungen", error: "Fehler", merged: "zugeordnet" };
        var show = r.rows.slice(0, 200);
        mid.appendChild(h("div", { class: "scroll", style: "max-height:340px;overflow:auto" }, [h("table", { class: "data kf-t" }, [
          h("thead", {}, [h("tr", {}, ["Zeile", "Status", "Datum", "Art", "Wallet", "Menge BTC", "Betrag", "Hinweis"].map(function (x, i) { return h("th", { class: i < 5 || i === 7 ? "kf-l" : "" }, [x]); }))]),
          h("tbody", {}, show.map(function (row) {
            var t = row.tx;
            var wname = t ? (K.walletName(wsAll, t.wallet) !== "unbekannte Wallet" ? K.walletName(wsAll, t.wallet) : (Object.keys(I.pending).map(function (k) { return I.pending[k]; }).find(function (p) { return p.id === t.wallet; }) || {}).name || "neu") : "";
            return h("tr", {}, [h("td", { class: "kf-l" }, [String(row.line)]), h("td", { class: "kf-l" }, [h("span", { class: "kf-b " + row.status }, [LBL[row.status] || row.status])]),
              h("td", { class: "kf-l" }, [t ? fd(t.date) : ""]), h("td", { class: "kf-l" }, [t ? typeLabel(t.type) : ""]), h("td", { class: "kf-l" }, [wname + (t && t.toWallet ? " → " + K.walletName(wsAll, t.toWallet) : "")]),
              h("td", {}, [t ? fb(t.btc) : ""]), h("td", {}, [t && t.fiat != null ? money(t.fiat, t.cur, 2) + (t.estimated ? " *" : "") : ""]),
              h("td", { class: "kf-wrap" }, [row.reason || (t && t.note) || ""])]);
          }))])]));
        if (r.rows.length > show.length) mid.appendChild(h("p", { class: "mut sm" }, ["Vorschau zeigt die ersten " + show.length + " von " + r.rows.length + " Zeilen."]));
        var pendingUsed = Object.keys(I.pending).map(function (k) { return I.pending[k]; }).filter(function (p) { return r.txs.some(function (t) { return t.wallet === p.id || t.toWallet === p.id; }); });
        if (pendingUsed.length) mid.appendChild(h("p", { class: "mut sm" }, ["Neue Wallets werden angelegt: " + pendingUsed.map(function (p) { return p.name; }).join(", ")]));
        mid.appendChild(h("div", { class: "kf-foot" }, [h("button", { class: "btn pri", disabled: !r.txs.length, onclick: function () {
          var r2 = convert(); if (!r2.txs.length) return;
          var newW = Object.keys(I.pending).map(function (k) { return I.pending[k]; }).filter(function (p) { return r2.txs.some(function (t) { return t.wallet === p.id || t.toWallet === p.id; }); });
          if (newW.length) store().saveWallets(store().wallets().concat(newW));
          store().saveTxs(store().txs().concat(r2.txs)); BN.store.set("kf:lastWallet", I.opts.wallet);
          var cc = r2.counts;
          BN.ui.toast(cc.ok + " übernommen" + (cc.dup ? ", " + cc.dup + " Duplikate übersprungen" : "") + (cc.nonbtc ? ", " + cc.nonbtc + " Nicht-BTC-Zeilen ignoriert" : ""));
          ta.value = ""; mid.innerHTML = ""; done();
        } }, [r.txs.length ? r.txs.length + " Buchungen übernehmen" : "Nichts zu übernehmen"])]));
      }
    }

    draw();
  }

  BN.page("kaeufe", { title: "Bitcoin-Käufe", group: "Mein Vermögen", pro: true, render: render });
})(typeof window !== "undefined" ? window : globalThis);
