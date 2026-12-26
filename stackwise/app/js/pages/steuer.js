/* Steuerplaner: Haltefristen, Steuerjahr, Verkauf durchspielen, Steuer-Anhang. Quelle = Buchungen aus „Bitcoin-Käufe“ (BN.ledger).
   Oben reine Hilfsrechnungen (BN.steuer, in Node testbar), unten die Seite. */
(function (root) {
  var BN = root.BN = root.BN || {};
  var DAY = 864e5;
  function L() { return BN.ledger; }
  function ms(d) { return Date.parse(d + "T00:00:00Z"); }
  function addDays(d, n) { return new Date(ms(d) + n * DAY).toISOString().slice(0, 10); }
  function daysBetween(a, b) { return Math.round((ms(b) - ms(a)) / DAY); }
  function fmtDate(d) { return d ? d.slice(8, 10) + "." + d.slice(5, 7) + "." + d.slice(0, 4) : "–"; }

  // Haltedauer in Worten (kurz)
  function holdText(days) {
    if (days == null || !isFinite(days) || days < 0) return "–";
    if (days < 61) return days + (days === 1 ? " Tag" : " Tage");
    var mm = Math.round(days / 30.4375), y = Math.floor(mm / 12), m = mm % 12;
    return (y ? y + (y === 1 ? " Jahr" : " Jahre") : "") + (y && m ? " " : "") + (m ? m + (m === 1 ? " Monat" : " Monate") : "");
  }

  // Long-term (USA): Verkaufstag nach dem Jahrestag des Kaufs (Datumslogik wie BN.ledger.isLong)
  function longFrom(acquired) { return addDays(L().addYears(acquired, 1), 1); }
  // Satz (Anteil) für einen steuerpflichtigen Verkauf am Tag saleDate
  function rateAt(R, acquired, saleDate) {
    R = L().rules(R);
    if (R.country === "CH") return 0;
    if (R.country === "US") return (L().isLong({ acquired: acquired, date: saleDate }) ? R.rate : R.shortRate) / 100;
    return (+R.rate || 0) / 100;
  }
  // Ab welchem Verkaufstag wird ein Posten günstiger? {date (erster Tag), rateAfter} oder null
  function betterFrom(acquired, R) {
    R = L().rules(R);
    if (R.country === "CH") return null;
    if (R.country === "US") return { date: longFrom(acquired), rateAfter: R.rate / 100 };
    var f = L().freeFrom(acquired, R);
    return f ? { date: addDays(f, 1), rateAfter: 0 } : null;
  }
  // Gedachte Veräußerung eines Postens (für Steuer-Vergleiche)
  function fakeDisposal(l, date, price, btc) {
    var q = btc != null ? Math.min(btc, l.btc) : l.btc, cost = l.btc > 0 ? l.cost * q / l.btc : 0;
    return { txId: "_x", type: "sell", date: date, wallet: l.wallet, btc: q, acquired: l.acquired, cost: cost, proceeds: q * price, gain: q * price - cost, holdDays: daysBetween(l.acquired, date) };
  }
  // Zusätzliche Steuer im Jahr, wenn die gedachten Veräußerungen dazukommen (mit Freigrenze, wie BN.ledger.taxYear)
  function extraTax(res, R, year, fakes) {
    var res2 = Object.assign({}, res, { disposals: res.disposals.concat(fakes) });
    var base = L().taxYear(res, year, R), after = L().taxYear(res2, year, R);
    return { tax: L().taxWithPrev(res2, year, R) - L().taxWithPrev(res, year, R), before: base, after: after };
  }

  /* Gesamtauswertung zum Stichtag onDate mit Kurs price (Währung cur) */
  function analyze(txs, R, price, onDate, cur) {
    R = L().rules(R); onDate = onDate || L().today(); cur = cur || "EUR";
    var res = L().compute(txs || [], { cur: cur }), yr = onDate.slice(0, 4);
    var lots = L().holdings(res, R, onDate, price).map(function (l) {
      var hd = daysBetween(l.acquired, onDate), bf = betterFrom(l.acquired, R);
      var status = l.free ? "free" : (l.freeFrom && l.daysLeft <= 90 ? "soon" : "taxable");
      return Object.assign(l, { holdDays: hd, status: status, better: bf && bf.date > onDate ? bf : null, firstFreeDay: l.freeFrom && !l.free ? addDays(l.freeFrom, 1) : null });
    });
    var sum = function (arr, k) { return arr.reduce(function (a, x) { return a + (x[k] || 0); }, 0); };
    var free = lots.filter(function (l) { return l.free; }), nonFree = lots.filter(function (l) { return !l.free; });
    var next = null;
    nonFree.forEach(function (l) { if (l.firstFreeDay && (!next || l.firstFreeDay < next.date)) next = { date: l.firstFreeDay, btc: 0, n: 0, gain: 0 }; });
    if (next) nonFree.forEach(function (l) { if (l.firstFreeDay === next.date) { next.btc += l.btc; next.n++; next.gain += l.gain; } });
    var now = extraTax(res, R, yr, nonFree.map(function (l) { return fakeDisposal(l, onDate, price); }));
    var horizon = addDays(onDate, 366);
    var wait = nonFree.filter(function (l) { return l.gain > 0 && l.better && l.better.date <= horizon; }).map(function (l) {
      var rNow = rateAt(R, l.acquired, onDate), saved = l.gain * (rNow - l.better.rateAfter);
      return { lot: l, date: l.better.date, days: daysBetween(onDate, l.better.date), gain: l.gain, rateNow: rNow, rateAfter: l.better.rateAfter, saved: saved };
    }).filter(function (w) { return w.saved > 0; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    var yearNow = L().taxYear(res, yr, R);
    var loss = nonFree.filter(function (l) { return l.gain < 0; }).map(function (l) {
      var x = extraTax(res, R, yr, [fakeDisposal(l, onDate, price)]);
      return { lot: l, loss: l.gain, deadline: l.better && l.better.rateAfter === 0 ? l.better.date : null, saves: Math.max(0, -x.tax) };
    }).sort(function (a, b) { return a.loss - b.loss; });
    return {
      res: res, rules: R, onDate: onDate, price: price, cur: cur, lots: lots,
      total: res.total, freeBtc: sum(free, "btc"), soonBtc: sum(lots.filter(function (l) { return l.status === "soon"; }), "btc"),
      freeGain: sum(free, "gain"), taxableGain: sum(nonFree, "gain"), value: res.total * price, cost: res.costBasis,
      next: next, taxNow: now.tax, yearNow: yearNow, wait: wait, loss: loss, warnings: res.warnings
    };
  }

  // Kommende Freiwerdungen, gruppiert nach erstem steuerfreien Tag
  function upcoming(lots, limit) {
    var g = {};
    lots.forEach(function (l) { if (!l.free && l.firstFreeDay) { var x = g[l.firstFreeDay] || (g[l.firstFreeDay] = { date: l.firstFreeDay, btc: 0, gain: 0, n: 0, daysLeft: l.daysLeft }); x.btc += l.btc; x.gain += l.gain || 0; x.n++; } });
    var out = Object.keys(g).sort().map(function (k) { return g[k]; });
    return limit ? out.slice(0, limit) : out;
  }
  // Jahre mit Veräußerungen (absteigend), aktuelles Jahr immer dabei
  function years(res, cy) {
    var s = {}; s[cy] = 1; res.disposals.concat(res.incomes || []).forEach(function (d) { s[+d.date.slice(0, 4)] = 1; });
    return Object.keys(s).map(Number).sort(function (a, b) { return b - a; });
  }
  // Zeilen des Steuer-Anhangs aus BN.ledger.taxYear
  function annexRows(ty) {
    return ty.rows.slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.acquired < b.acquired ? -1 : 1; }).map(function (d) {
      return { acquired: d.acquired, date: d.date, type: d.type, wallet: d.wallet, btc: d.btc, cost: d.cost, proceeds: d.proceeds, gain: d.gain, free: !!d.free, holdDays: d.holdDays };
    });
  }
  function dec(v, n) { return (Math.round(v * Math.pow(10, n)) / Math.pow(10, n)).toFixed(n).replace(".", ","); }
  var HEAD = ["Kaufdatum", "Verkaufsdatum", "Art", "Wallet", "Menge (BTC)", "Einstand", "Erlös", "Gewinn", "Status", "Haltedauer (Tage)"];
  function rowCells(r, wname, moneyFn) {
    if (r.type === "income") return [fmtDate(r.date), "", "Ertrag (Staking/Zinsen)", wname ? wname(r.wallet) : r.wallet, dec(r.btc, 8), "", moneyFn(r.value), moneyFn(r.value), "sonstige Einkünfte", ""];
    return [fmtDate(r.acquired), fmtDate(r.date), r.type === "spend" ? "Ausgabe" : "Verkauf", wname ? wname(r.wallet) : r.wallet, dec(r.btc, 8),
      moneyFn(r.cost), moneyFn(r.proceeds), moneyFn(r.gain), r.free ? "steuerfrei" : "steuerpflichtig", String(r.holdDays)];
  }
  // Erträge des Jahres als Zeilen für CSV und Anhang
  function incomeRows(ty) { return (ty.incomes || []).slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; }).map(function (x) { return Object.assign({ type: "income" }, x); }); }
  // CSV (Semikolon, Dezimalkomma) für die Steuerberatung
  function csv(rows, cur, wname) {
    var q = function (s) { s = String(s); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    var head = HEAD.map(function (x, i) { return i >= 5 && i <= 7 ? x + " (" + cur + ")" : x; });
    var lines = [head.join(";")].concat(rows.map(function (r) { return rowCells(r, wname, function (v) { return dec(v, 2); }).map(q).join(";"); }));
    return lines.join("\r\n") + "\r\n";
  }
  // Tabulator-Text (zum Einfügen in Tabellen/Mails)
  function tsv(rows, cur, wname) {
    return [HEAD.join("\t")].concat(rows.map(function (r) { return rowCells(r, wname, function (v) { return dec(v, 2); }).join("\t"); })).join("\n");
  }
  // Verkauf durchspielen: o = {by:'btc'|'amount', btc, amount, priceMode:'today'|'own', price, date, wallet, rules, cur}
  function simulate(txs, o) {
    var date = o.date || L().today(), cur = o.cur || "EUR";
    var price = o.priceMode === "own" && +o.price > 0 ? +o.price : L().priceAt(date, cur);
    var btc = o.by === "amount" ? (+o.amount || 0) / price : +o.btc || 0;
    var r = L().simulateSale(txs, { btc: Math.max(0, btc), price: price, date: date, wallet: o.wallet || null, rules: o.rules, cur: cur });
    r.requested = btc; r.capped = btc - r.btc > 1e-9;
    return r;
  }

  BN.steuer = { holdText: holdText, rateAt: rateAt, longFrom: longFrom, betterFrom: betterFrom, fakeDisposal: fakeDisposal, extraTax: extraTax, analyze: analyze,
    upcoming: upcoming, years: years, annexRows: annexRows, incomeRows: incomeRows, csv: csv, tsv: tsv, simulate: simulate, fmtDate: fmtDate, addDays: addDays, daysBetween: daysBetween };

  /* ====================== Seite ====================== */
  if (!BN.page || typeof document === "undefined") return;

  var CSS = [
    ".st-lay{display:grid;grid-template-columns:210px minmax(0,1fr);gap:20px;align-items:start}",
    ".st-menu{display:flex;flex-direction:column;gap:2px;position:sticky;top:70px;background:var(--bg2);border-radius:var(--r);padding:10px}",
    ".st-mg{font-size:12px;color:var(--mut);margin:10px 8px 2px;text-transform:uppercase;letter-spacing:.04em}.st-mg:first-child{margin-top:2px}",
    ".st-menu button{font:inherit;font-size:15px;text-align:left;border:0;background:transparent;color:var(--ink);padding:8px 10px;border-radius:8px;cursor:pointer;min-height:38px}",
    ".st-menu button:hover{background:var(--acc2)}.st-menu button.on{background:var(--acc);color:var(--on-acc)}",
    "@media(max-width:760px){.st-lay{grid-template-columns:minmax(0,1fr);gap:8px}.st-menu{position:static;flex-direction:row;overflow-x:auto;padding:6px;gap:4px;scrollbar-width:thin}",
    ".st-mg{display:none}.st-menu button{white-space:nowrap;border:1px solid var(--line);border-radius:999px;padding:6px 12px;flex:0 0 auto}}",
    ".st-sent{font:400 clamp(18px,2vw,22px)/1.6 Spectral,serif;max-width:62ch;margin:4px 0 8px}",
    ".st-demo{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;background:light-dark(#fff5d6,#2c2508);border-left:4px solid var(--btc);padding:8px 12px;border-radius:8px;margin:8px 0}",
    ".st-hints{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(320px,100%),1fr));gap:12px;align-items:start}",
    ".st-hint{background:var(--bg2);border-radius:10px;padding:14px}.st-hint h3{margin:0 0 6px;font-size:17px}.st-hint ul{margin:6px 0 0;padding-left:18px}.st-hint li{margin:4px 0}",
    ".st-hint.good{border-left:4px solid var(--good)}.st-hint.bad{border-left:4px solid var(--bad)}",
    ".st-bar{display:flex;height:14px;border-radius:7px;overflow:hidden;background:var(--line);margin:6px 0}.st-bar span{display:block;height:100%}",
    ".st-legend{display:flex;flex-wrap:wrap;gap:14px;font-size:14px;color:var(--mut)}.st-legend i{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:5px;vertical-align:middle}",
    ".st-rule{display:flex;border-radius:8px;overflow:hidden;font-size:13px;margin:6px 0 2px;min-height:34px}.st-rule div{display:flex;align-items:center;padding:6px 10px;color:#fff}",
    ".st-rule .r{background:var(--bad)}.st-rule .g{background:var(--good)}.st-rule .y{background:var(--warn);color:#1a1200}",
    ".st-ticks{display:flex;justify-content:space-between;font-size:12px;color:var(--mut)}",
    ".st-badge{display:inline-block;font-size:12px;font-weight:600;border-radius:5px;padding:1px 7px}.st-badge.free{background:light-dark(#e6f6ea,#10291a);color:var(--good)}",
    ".st-badge.soon{background:light-dark(#fff5d6,#2c2508);color:var(--warn)}.st-badge.taxable{background:light-dark(#fde8ef,#32121f);color:var(--bad)}",
    ".st-form{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(200px,100%),1fr));gap:12px;margin:8px 0 14px}.st-form input[type=date]{width:100%}",
    ".st-list{list-style:none;padding:0;margin:0}.st-list li{display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;padding:9px 0;border-bottom:1px solid var(--line)}",
    ".st-empty{text-align:center;padding:30px 18px}.st-empty p{max-width:56ch;margin:8px auto}",
    "@media print{.st-menu,.st-demo{display:none!important}}"
  ].join("\n");
  function injectCss() { if (document.getElementById("st-css")) return; var s = document.createElement("style"); s.id = "st-css"; s.textContent = CSS; document.head.appendChild(s); }

  var h = function () { return BN.ui.h.apply(null, arguments); };
  var F = function () { return BN.fmt; };
  function money(v) { return F().money(v); }
  function btcF(v) { return F().btc(v, Math.abs(v) >= 1 ? 4 : 6); }
  function pctR(r) { return F().num(r * 100, r * 100 % 1 ? 1 : 0) + "\u00a0%"; }
  function tone(v) { return v > 0 ? "c-good" : v < 0 ? "c-bad" : ""; }
  var STATUS = { free: "steuerfrei", soon: "bald frei", taxable: "steuerpflichtig" };
  function badge(st) { return h("span", { class: "st-badge " + st }, [STATUS[st]]); }

  var SECTIONS = [
    { g: "Ansehen", items: [["overview", "Überblick"], ["year", "Steuerjahr"], ["hold", "Haltefristen"]] },
    { g: "Planen", items: [["sim", "Verkauf durchspielen"], ["remind", "Kommende Freiwerdungen"]] },
    { g: "Einstellen", items: [["rules", "Steuerland und Regeln"]] },
    { g: "Ausgeben", items: [["export", "Steuer-Anhang und CSV"]] }
  ];

  function render(el) {
    injectCss();
    var cy = BN.model.currentYear();
    var S = { mode: BN.store.get("mode:steuer", "simple"), sec: BN.store.get("steuer:sec", "overview"), year: null,
      sim: Object.assign({ by: "btc", btc: 0.01, amount: 1000, priceMode: "today", price: null, date: null, wallet: "" }, BN.store.get("steuer:sim", {})) };
    BN.onChange(function () { if (el.isConnected) draw(); });

    function go(sec) { S.mode = "detail"; S.sec = sec; BN.store.set("mode:steuer", "detail"); BN.store.set("steuer:sec", sec); draw(); window.scrollTo(0, 0); }

    function draw() {
      BN.ui.clearCharts();
      el.innerHTML = "";
      el.appendChild(head());
      var txs = L().store.txs();
      if (!txs.length) { el.appendChild(empty()); el.appendChild(disc()); return; }
      var R = L().rules(L().store.taxRules()), cur = BN.state.cur, price = BN.model.spot(cur), today = L().today();
      var A = analyze(txs, R, price, today, cur);
      var W = {}; L().store.wallets().forEach(function (w) { W[w.id] = w.name; });
      var ctx = { txs: txs, R: R, cur: cur, price: price, today: today, A: A, wname: function (id) { return (W[id] || id || "–") + ({ b: " (Partner)", ab: " (beide)" }[L().ownerOf(R, id)] || ""); }, wallets: L().store.wallets() };
      if (BN.plantarget && BN.plantarget.demo.has()) el.appendChild(demoBar());
      if (A.warnings.length) el.appendChild(h("p", { class: "note" }, [A.warnings.length + " Buchung(en) buchen mehr ab, als in der Wallet liegt. Die Rechnung kann deshalb unvollständig sein. ", h("a", { href: "#kaeufe" }, ["In „Bitcoin-Käufe“ prüfen →"])]));
      el.appendChild(h("div", { class: "row" }, [BN.ui.tabs([{ id: "simple", label: "Einfach" }, { id: "detail", label: "Ausführlich" }], function (v) { S.mode = v; BN.store.set("mode:steuer", v); draw(); }, S.mode),
        h("span", { class: "mut sm" }, ["Steuerland: " + R.label + " · Kurs heute " + money(price)])]));
      if (S.mode === "simple") simple(ctx);
      else {
        var main = h("div", { class: "st-main" });
        var menu = h("nav", { class: "st-menu", "aria-label": "Bereiche des Steuerplaners" });
        SECTIONS.forEach(function (g) {
          menu.appendChild(h("span", { class: "st-mg" }, [g.g]));
          g.items.forEach(function (it) { menu.appendChild(h("button", { type: "button", class: it[0] === S.sec ? "on" : "", "aria-current": it[0] === S.sec ? "page" : null, onclick: function () { go(it[0]); } }, [it[1]])); });
        });
        el.appendChild(h("div", { class: "st-lay" }, [menu, main]));
        ({ overview: secOverview, year: secYear, hold: secHold, sim: secSim, remind: secRemind, rules: secRules, export: secExport }[S.sec] || secOverview)(main, ctx);
      }
      el.appendChild(disc());
    }

    function head() {
      return h("header", { class: "phead" }, [
        h("div", { class: "crumb" }, ["Mein Vermögen / Steuerplaner"]),
        h("h1", {}, ["Steuerplaner", null]),
        h("p", { class: "lead" }, ["Welche Bitcoin sind schon steuerfrei, was kostet ein Verkauf heute – und wann lohnt sich Warten? ", h("a", { href: "#etfsteuer" }, ["Steuer auf ETF →"])]),
        h("details", { class: "help" }, [h("summary", {}, ["So rechnet der Steuerplaner"]), h("div", { html:
          "<p>Grundlage sind deine Buchungen unter <a href=\"#kaeufe\">Bitcoin-Käufe</a>. Verkäufe werden je Wallet nach FIFO zugeordnet: zuerst gehen die ältesten Bitcoin raus. Umbuchungen zwischen eigenen Wallets behalten das ursprüngliche Kaufdatum.</p>" +
          "<p>In Deutschland ist ein Gewinn steuerfrei, wenn zwischen Kauf und Verkauf mehr als ein Jahr liegt. Darunter zählt er mit deinem persönlichen Satz, außer der gesamte steuerpflichtige Gewinn im Jahr bleibt unter der Freigrenze von 1.000 € (bis 2023: 600 €). Bei Zusammenveranlagung gilt die Freigrenze für jede Person einzeln, zusammen also bis zu 2.000 €, wenn beide eigene Gewinne haben. Andere Länder stellst du unter „Steuerland und Regeln“ ein.</p>" +
          "<p><b>Verluste:</b> Ein steuerpflichtiger Verlust mindert zuerst die Gewinne desselben Jahres. Was übrig bleibt, geht ins Vorjahr zurück und danach als Verlustvortrag in die Folgejahre. Die Freigrenze prüft der Steuerplaner vorher: Bleibt ein Jahr darunter, ist es frei und der Vortrag bleibt stehen. Einen Vortrag aus Jahren vor deinen Buchungen trägst du unter „Steuerland und Regeln“ ein.</p>" +
          "<p><b>Staking, Zinsen, Mining:</b> Buche solche Eingänge als „Ertrag“. Ihr Wert am Tag des Zuflusses zählt als sonstige Einkünfte. Unter 256 € im Jahr bleiben sie frei, darüber zählt alles. Die erhaltenen Bitcoin starten eine eigene Haltefrist von einem Jahr.</p>" +
          "<p>Alle Werte sind vereinfacht gerechnet (ohne Kirchensteuer, Soli-Details und ohne andere private Veräußerungen oder sonstige Einkünfte außerhalb deiner Buchungen) – eine Rechenhilfe, keine Steuerberatung.</p>" })])
      ]);
    }
    function disc() { return h("p", { class: "disc" }, ["Rechenhilfe, keine Steuerberatung. Steuerregeln vereinfacht; für deine Erklärung zählt die Beratung durch eine Fachperson."]); }

    function empty() {
      return h("section", { class: "card st-empty" }, [
        h("h2", {}, ["Noch keine Buchungen"]),
        h("p", {}, ["Der Steuerplaner rechnet mit deinen Käufen und Verkäufen. Trage sie unter „Bitcoin-Käufe“ ein oder importiere die CSV-Datei deiner Börse."]),
        h("div", { class: "row", style: "justify-content:center" }, [
          h("a", { class: "btn pri", href: "#kaeufe" }, ["Zu den Bitcoin-Käufen"]),
          BN.plantarget ? h("button", { class: "btn", onclick: function () { BN.plantarget.demo.load(); BN.ui.toast("Beispieldaten geladen"); draw(); } }, ["Beispieldaten laden"]) : null
        ]),
        h("p", { class: "mut sm" }, ["Die Beispieldaten sind erfunden (mit echten historischen Kursen), klar als Beispiel markiert und lassen sich mit einem Klick wieder entfernen. Es sind dieselben wie unter „Bitcoin-Käufe“."])
      ]);
    }
    function demoBar() {
      return h("div", { class: "st-demo", role: "note" }, [h("span", {}, [h("b", {}, ["Beispieldaten aktiv. "]), "Die als Beispiel markierten Buchungen sind erfunden."]),
        h("button", { class: "btn", onclick: function () { BN.plantarget.demo.remove(); BN.ui.toast("Beispieldaten entfernt"); draw(); } }, ["Beispieldaten entfernen"])]);
    }

    /* ---------- Bausteine ---------- */
    function kpis(ctx) {
      var A = ctx.A, nx = A.next;
      return BN.ui.kpis([
        { label: "Bestand", value: btcF(A.total), sub: "Wert heute " + money(A.value) },
        { label: "Davon steuerfrei", value: btcF(A.freeBtc), sub: A.total > 0 ? F().pct(A.freeBtc / A.total, 0) + " deines Bestands" : "", tone: A.freeBtc > 0 ? "good" : null },
        { label: "Nächste Freiwerdung", value: nx ? fmtDate(nx.date) : "–", sub: nx ? btcF(nx.btc) + " in " + nx.n + (nx.n === 1 ? " Posten" : " Posten") : ctx.R.country === "CH" ? "privat steuerfrei" : "keine Haltefrist", tone: nx ? "warn" : null },
        { label: "Steuerpflichtiger Gewinn heute", value: money(A.taxableGain), sub: "Verkauf aller nicht freien heute: Steuer ca. " + money(A.taxNow), tone: A.taxableGain > 0 ? "bad" : A.taxableGain < 0 ? "good" : null }
      ]);
    }
    function sentence(ctx) {
      var A = ctx.A, nx = A.next, parts = ["Du hast " + btcF(A.total) + " im Wert von " + money(A.value) + ". "];
      if (ctx.R.country === "CH") parts.push("In der Schweiz sind private Kursgewinne grundsätzlich steuerfrei.");
      else {
        parts.push(A.freeBtc > 0 ? "Davon sind " + btcF(A.freeBtc) + " schon steuerfrei. " : "Davon ist noch nichts steuerfrei. ");
        if (nx) parts.push("Als Nächstes werden am " + fmtDate(nx.date) + " " + btcF(nx.btc) + " frei.");
        else if (ctx.R.country === "US") parts.push("Nach einem Jahr Haltedauer gilt der niedrigere Long-term-Satz.");
      }
      return h("p", { class: "st-sent" }, [parts.join("")]);
    }
    function gainBar(ctx) {
      var A = ctx.A, fg = Math.max(0, A.freeGain), tg = Math.max(0, A.taxableGain), sum = fg + tg;
      return h("div", {}, [h("h3", {}, ["Gewinn auf dem Papier: frei und steuerpflichtig"]),
        sum > 0 ? h("div", { class: "st-bar", role: "img", "aria-label": "Anteil freier Gewinn " + F().pct(fg / sum, 0) }, [h("span", { style: "width:" + (fg / sum * 100) + "%;background:" + BN.ui.col("good") }), h("span", { style: "width:" + (tg / sum * 100) + "%;background:" + BN.ui.col("bad") })]) : null,
        h("div", { class: "st-legend" }, [h("span", {}, [h("i", { style: "background:" + BN.ui.col("good") }), "steuerfrei: " + money(A.freeGain)]), h("span", {}, [h("i", { style: "background:" + BN.ui.col("bad") }), "steuerpflichtig: " + money(A.taxableGain)])])]);
    }
    function timeline(ctx) {
      var A = ctx.A, lots = A.lots;
      if (!lots.length) return h("p", { class: "mut" }, ["Keine offenen Posten."]);
      var maxB = Math.max.apply(null, lots.map(function (l) { return l.btc; }));
      var xs = lots.map(function (l) { return ms(l.acquired); }), x0 = Math.min.apply(null, xs), x1 = Math.max(ms(ctx.today), Math.max.apply(null, xs));
      var pad = Math.max(20 * DAY, (x1 - x0) * 0.04); x0 -= pad; x1 += pad;
      var ys = lots.map(function (l) { return l.btc > 0 ? l.cost / l.btc : 0; }).concat([ctx.price]), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
      var hex = { free: BN.ui.col("good"), soon: BN.ui.col("warn"), taxable: BN.ui.col("bad") };
      var sets = ["free", "soon", "taxable"].map(function (st) {
        return { type: "bubble", label: STATUS[st], backgroundColor: hex[st] + "aa", borderColor: hex[st], borderWidth: 1,
          data: lots.filter(function (l) { return l.status === st; }).map(function (l) { return { x: ms(l.acquired), y: l.btc > 0 ? l.cost / l.btc : 0, r: 4 + 16 * Math.sqrt(l.btc / maxB), lot: l }; }) };
      }).filter(function (d) { return d.data.length; });
      sets.push({ type: "line", label: "Kurs heute", data: [{ x: x0, y: ctx.price }, { x: x1, y: ctx.price }], borderColor: BN.ui.col("btc"), borderDash: [6, 4], borderWidth: 2, pointRadius: 0 });
      var bf = lots.length && ctx.R.country !== "CH" && ctx.R.country !== "US" && ctx.R.holdYears ? ms(L().addYears(ctx.today, -ctx.R.holdYears)) : null;
      if (bf && bf > x0) sets.push({ type: "line", label: "Haltefrist-Grenze", data: [{ x: bf, y: y0 * 0.95 }, { x: bf, y: y1 * 1.05 }], borderColor: BN.ui.col("grey"), borderDash: [2, 3], borderWidth: 1.5, pointRadius: 0 });
      var dLbl = function (v) { return new Date(v).toLocaleDateString("de-DE", { month: "short", year: "numeric", timeZone: "UTC" }); };
      var cfg = { type: "bubble", data: { datasets: sets }, options: {
        interaction: { mode: "nearest", intersect: true },
        plugins: { tooltip: { callbacks: { label: function (c) {
          var l = c.raw && c.raw.lot; if (!l) return c.dataset.label + ": " + money(c.parsed.y);
          return [fmtDate(l.acquired) + " · " + btcF(l.btc) + " · " + ctx.wname(l.wallet), "Einstand " + money(l.cost / l.btc) + " je BTC, Gewinn " + money(l.gain), l.free ? "steuerfrei" : l.firstFreeDay ? "frei ab " + fmtDate(l.firstFreeDay) : "steuerpflichtig"];
        } } } },
        scales: { x: { type: "linear", min: x0, max: x1, ticks: { callback: dLbl, maxTicksLimit: 8 } }, y: { title: { display: true, text: "Kaufkurs je BTC" }, ticks: { callback: function (v) { return F().short(v); } } } } } };
      return h("div", {}, [BN.ui.chart(cfg, 320), h("p", { class: "mut sm" }, ["Jeder Punkt ist ein offener Posten: links alt, rechts neu, Höhe = Kaufkurs, Größe = Menge. Punkte unter der gestrichelten Kurslinie liegen im Plus." + (bf ? " Links der grauen Linie ist die Haltefrist vorbei." : "")])]);
    }
    function hints(ctx, full) {
      var A = ctx.A, max = full ? 50 : 4;
      var wait = h("div", { class: "st-hint good" }, [h("h3", {}, ["Warten lohnt sich"])]);
      if (A.wait.length) {
        var tot = A.wait.reduce(function (a, w) { return a + w.saved; }, 0);
        wait.appendChild(h("p", { class: "sm" }, [A.wait.length + " Posten im Plus werden in den nächsten zwölf Monaten günstiger. Wartest du bis dahin, sparst du zum heutigen Kurs zusammen etwa " + money(tot) + " Steuer."]));
        wait.appendChild(h("ul", { class: "sm" }, A.wait.slice(0, max).map(function (w) {
          return h("li", {}, [h("b", {}, [btcF(w.lot.btc)]), " vom " + fmtDate(w.lot.acquired) + ": ab " + fmtDate(w.date) + " (in " + w.days + " Tagen) – Gewinn " + money(w.gain) + ", gespart " + money(w.saved) + " (" + pctR(w.rateNow) + " → " + pctR(w.rateAfter) + ")"]);
        })));
        if (A.wait.length > max) wait.appendChild(h("button", { class: "lnk", onclick: function () { go("remind"); } }, ["Alle " + A.wait.length + " ansehen →"]));
        wait.appendChild(h("p", { class: "mut sm" }, ["Gewinn × Steuersatz bei Verkauf heute minus nach Ablauf der Frist, ohne Freigrenze."]));
      } else wait.appendChild(h("p", { class: "sm" }, [ctx.R.country === "CH" ? "Keine Haltefrist nötig." : "Gerade gibt es keine Posten im Plus, die in den nächsten zwölf Monaten günstiger werden."]));
      var loss = h("div", { class: "st-hint bad" }, [h("h3", {}, ["Verlust nutzen"])]);
      if (A.loss.length) {
        var tl = A.loss.reduce(function (a, x) { return a + x.loss; }, 0), yr = A.yearNow;
        loss.appendChild(h("p", { class: "sm" }, [A.loss.length + " Posten liegen im Minus (zusammen " + money(tl) + ") und sind noch nicht frei. Verkaufst du sie vor Ablauf der Frist, kannst du den Verlust mit steuerpflichtigen Gewinnen desselben Jahres verrechnen. " +
          (yr.taxableGain > 0 ? "Bisher hast du " + ctx.today.slice(0, 4) + " " + money(yr.taxableGain) + " steuerpflichtigen Gewinn realisiert." : ctx.R.country === "DE" ? "In " + ctx.today.slice(0, 4) + " hast du bisher keinen steuerpflichtigen Gewinn. Ein Verlust geht dann ins Vorjahr zurück oder als Verlustvortrag in die Folgejahre." : "In " + ctx.today.slice(0, 4) + " hast du bisher keinen steuerpflichtigen Gewinn – ein Verkauf spart deshalb aktuell keine Steuer.")]));
        loss.appendChild(h("ul", { class: "sm" }, A.loss.slice(0, max).map(function (x) {
          return h("li", {}, [h("b", {}, [btcF(x.lot.btc)]), " vom " + fmtDate(x.lot.acquired) + ": " + money(x.loss) + (x.deadline ? ", nutzbar bis " + fmtDate(addDays(x.deadline, -1)) : "") + (x.saves > 0 ? " – spart " + money(x.saves) + " Steuer" : "")]);
        })));
        if (A.loss.length > max) loss.appendChild(h("button", { class: "lnk", onclick: function () { go("hold"); } }, ["Alle Posten ansehen →"]));
        loss.appendChild(h("p", { class: "mut sm" }, ["Achtung: Wer verkauft und gleich wieder kauft, startet eine neue Haltefrist. Ob und wie Verluste zählen, klärst du mit deiner Steuerberatung."]));
      } else loss.appendChild(h("p", { class: "sm" }, ["Keine nicht freien Posten im Minus."]));
      return h("div", { class: "st-hints" }, [wait, loss]);
    }

    /* ---------- Einfach ---------- */
    function simple(ctx) {
      el.appendChild(h("section", { class: "card" }, [sentence(ctx), kpis(ctx)]));
      el.appendChild(h("section", { class: "card" }, [h("h2", {}, ["Hinweise"]), hints(ctx, false)]));
      el.appendChild(h("section", { class: "card" }, [h("h2", {}, ["Deine Käufe auf der Zeitachse"]), timeline(ctx), gainBar(ctx)]));
      var up = upcoming(ctx.A.lots, 5);
      el.appendChild(h("section", { class: "card" }, [h("h2", {}, ["Kommende Freiwerdungen"]),
        up.length ? h("ul", { class: "st-list" }, up.map(function (u) { return h("li", {}, [h("span", {}, [h("b", {}, [fmtDate(u.date)]), " · in " + u.daysLeft + " Tagen"]), h("span", {}, [btcF(u.btc) + " · Gewinn " + money(u.gain)])]); })) : h("p", { class: "mut" }, ["Keine anstehenden Freiwerdungen."]),
        h("div", { class: "row" }, [
          h("button", { class: "btn pri", onclick: function () { go("sim"); } }, ["Verkauf durchspielen"]),
          h("button", { class: "btn", onclick: function () { openAnnex(ctx, +ctx.today.slice(0, 4)); } }, ["Steuer-Anhang " + ctx.today.slice(0, 4)]),
          h("button", { class: "btn ghost", onclick: function () { go("overview"); } }, ["Ausführlich ansehen"])])]));
    }

    /* ---------- Ausführlich ---------- */
    function secOverview(main, ctx) {
      main.appendChild(h("section", { class: "card", style: "margin-top:0" }, [h("h2", {}, ["Überblick"]), sentence(ctx), kpis(ctx)]));
      main.appendChild(h("section", { class: "card" }, [h("h2", {}, ["Zeitachse der Käufe"]), timeline(ctx), gainBar(ctx)]));
      main.appendChild(h("section", { class: "card" }, [h("h2", {}, ["Hinweise"]), hints(ctx, true)]));
    }
    function yearPick(ctx) {
      var ys = years(ctx.A.res, cy); if (S.year == null || ys.indexOf(S.year) < 0) S.year = ys[0];
      return h("div", { class: "row" }, [h("span", { class: "kl" }, ["Steuerjahr"]), BN.ui.tabs(ys.map(function (y) { return { id: y, label: String(y) }; }), function (y) { S.year = y; draw(); }, S.year)]);
    }
    function annexTable(rows, ctx) {
      return h("div", { class: "scroll" }, [h("table", { class: "data", "data-keep": "6,1,7,5" }, [
        h("thead", {}, [h("tr", {}, ["Kaufdatum", "Verkaufsdatum", "Wallet", "Menge", "Einstand", "Erlös", "Gewinn", "Status", "Haltedauer"].map(function (x) { return h("th", {}, [x]); }))]),
        h("tbody", {}, rows.map(function (r) {
          return h("tr", {}, [h("td", {}, [fmtDate(r.acquired)]), h("td", {}, [fmtDate(r.date) + (r.type === "spend" ? " (Ausgabe)" : "")]), h("td", {}, [ctx.wname(r.wallet)]), h("td", {}, [btcF(r.btc)]),
            h("td", {}, [money(r.cost)]), h("td", {}, [money(r.proceeds)]), h("td", { class: tone(r.gain) }, [money(r.gain)]), h("td", {}, [badge(r.free ? "free" : "taxable")]), h("td", {}, [holdText(r.holdDays)])]);
        }))])]);
    }
    function yearKpis(ty, ctx) {
      var R = ctx.R, L0 = ty.loss, de = R.country === "DE";
      var fgT = money(L().freigrenze(R, ty.year)) + (L().isJoint(R) ? " je Person" : "");
      var gainSub = de ? (ty.freigrenzeApplied ? "unter der Freigrenze von " + fgT + " – bleibt frei" : "Freigrenze " + fgT) : null;
      if (de && L0 && (L0.used > 0 || L0.fromNext > 0)) gainSub = "nach Verlustverrechnung " + money(ty.taxBase);
      var list = [
        { label: "Erlöse", value: money(ty.proceeds), sub: ty.rows.length + " Veräußerung(en)" },
        { label: "Gewinn steuerfrei", value: money(ty.freeGain), tone: ty.freeGain > 0 ? "good" : null },
        { label: "Gewinn steuerpflichtig", value: money(ty.taxableGain), sub: gainSub, tone: ty.taxableGain > 0 ? "bad" : null },
        { label: "Steuer (geschätzt)", value: money(ty.tax), sub: R.country === "US" ? "short " + pctR(R.shortRate / 100) + ", long " + pctR(R.rate / 100) : "Satz " + pctR((+R.rate || 0) / 100) + (ty.incomeTax > 0 ? ", davon " + money(ty.incomeTax) + " auf Erträge" : ""), tone: ty.tax > 0 ? "bad" : "good" }
      ];
      if (de && L0 && (L0.carryIn > 0 || L0.carryOut > 0 || L0.back > 0 || L0.fromNext > 0)) {
        var parts = [];
        if (L0.carryIn > 0) parts.push("aus Vorjahren " + money(L0.carryIn));
        if (L0.used > 0) parts.push("genutzt " + money(L0.used));
        if (L0.fromNext > 0) parts.push("Rücktrag aus " + (ty.year + 1) + " " + money(L0.fromNext));
        if (L0.back > 0) parts.push("ins Vorjahr " + money(L0.back));
        list.push({ label: "Verlustvortrag Ende " + ty.year, value: money(L0.carryOut), sub: parts.join(" · "), tone: L0.carryOut > 0 ? "good" : null });
      }
      if (ty.incomeValue > 0) list.push({ label: "Erträge (Staking, Zinsen)", value: money(ty.incomeValue), sub: !ty.incomeCounted ? "in " + R.label + " hier nicht gerechnet" : de ? (ty.incomeFree ? "unter der Freigrenze von " + money(R.incomeFreigrenze || 0) + " – bleibt frei" : "über der Freigrenze von " + money(R.incomeFreigrenze || 0) + " – Steuer " + money(ty.incomeTax)) : "Steuer " + money(ty.incomeTax), tone: ty.incomeFree ? "good" : ty.incomeTax > 0 ? "bad" : null });
      return BN.ui.kpis(list);
    }
    // Zusammenveranlagung: Gewinn und Freigrenze je Person
    var WHO = { a: "Ich", b: "Partner" };
    function personText(p, ctx, year) {
      var fg = money(L().freigrenze(ctx.R, year)), t = WHO[p.person] + ": steuerpflichtiger Gewinn " + money(p.gain);
      if (p.freigrenze) return t + ", unter der Freigrenze von " + fg + ", bleibt frei";
      if (p.gain <= 0) return t;
      return t + ", Freigrenze von " + fg + " erreicht" + (p.fromPartner > 0 ? ", Verlust der anderen Person verrechnet " + money(p.fromPartner) : "") + ", zu versteuern " + money(p.base);
    }
    function personList(ty, ctx) {
      return ty.persons ? h("ul", { class: "st-list" }, ty.persons.map(function (p) { return h("li", {}, [personText(p, ctx, ty.year)]); })) : null;
    }
    function incomeTable(rows, ctx) {
      return h("div", { class: "scroll" }, [h("table", { class: "data", "data-keep": "3,2" }, [
        h("thead", {}, [h("tr", {}, ["Zufluss", "Wallet", "Menge", "Wert am Tag", "Notiz"].map(function (x) { return h("th", {}, [x]); }))]),
        h("tbody", {}, rows.map(function (r) { return h("tr", {}, [h("td", {}, [fmtDate(r.date)]), h("td", {}, [ctx.wname(r.wallet)]), h("td", {}, [btcF(r.btc)]), h("td", {}, [money(r.value)]), h("td", {}, [r.note || ""])]); }))])]);
    }
    function secYear(main, ctx) {
      var box = h("section", { class: "card", style: "margin-top:0" }, [h("h2", {}, ["Steuerjahr"]), yearPick(ctx)]);
      var ty = L().taxYear(ctx.A.res, S.year, ctx.R), rows = annexRows(ty);
      box.appendChild(yearKpis(ty, ctx));
      if (ty.persons) box.appendChild(personList(ty, ctx));
      if (rows.length) box.appendChild(annexTable(rows, ctx));
      else box.appendChild(h("p", { class: "mut" }, ["In " + S.year + " hast du keine Bitcoin verkauft oder ausgegeben."]));
      box.appendChild(h("p", { class: "mut sm" }, ["Zuordnung nach FIFO je Wallet. Umbuchungen gelten nicht als Verkauf; Netzwerkgebühren werden hier nicht als Veräußerung gezählt."]));
      var inc = incomeRows(ty);
      if (inc.length) { box.appendChild(h("h3", {}, ["Erträge " + S.year + " (Staking, Zinsen, Mining)"])); box.appendChild(incomeTable(inc, ctx));
        box.appendChild(h("p", { class: "mut sm" }, [ctx.R.country === "DE" ? "Sonstige Einkünfte nach § 22 Nr. 3 EStG, bewertet am Tag des Zuflusses. Die Freigrenze von " + money(ctx.R.incomeFreigrenze || 0) + " gilt " + (L().isJoint(ctx.R) ? "je Person " : "") + "für alle solchen Einkünfte zusammen, auch außerhalb von Bitcoin." : "Bewertet am Tag des Zuflusses."])); }
      box.appendChild(h("div", { class: "row" }, [h("button", { class: "btn pri", onclick: function () { openAnnex(ctx, S.year); } }, ["Steuer-Anhang öffnen"]), csvButtons(ctx, S.year)]));
      main.appendChild(box);
    }
    function secHold(main, ctx) {
      var lots = ctx.A.lots;
      var box = h("section", { class: "card", style: "margin-top:0" }, [h("h2", {}, ["Haltefristen"]), h("p", { class: "mut sm" }, ["Alle offenen Posten mit ihrem Status zum " + fmtDate(ctx.today) + ". „Bald frei“ heißt: weniger als 90 Tage bis zur Steuerfreiheit."])]);
      var cols = [
        { id: "acq", label: "Kaufdatum", fmt: function (l) { return fmtDate(l.acquired); } },
        { id: "w", label: "Wallet", fmt: function (l) { return ctx.wname(l.wallet); } },
        { id: "btc", label: "Menge", fmt: function (l) { return btcF(l.btc); } },
        { id: "cost", label: "Einstand", fmt: function (l) { return money(l.cost); } },
        { id: "val", label: "Wert heute", fmt: function (l) { return money(l.value); } },
        { id: "gain", label: "Gewinn", fmt: function (l) { return money(l.gain); }, cls: function (l) { return tone(l.gain); } },
        { id: "st", label: "Status", fmt: function (l) { return badge(l.status); } },
        { id: "ff", label: "Frei ab", fmt: function (l) { return l.free ? "frei" : l.firstFreeDay ? fmtDate(l.firstFreeDay) : "nie"; } },
        { id: "left", label: "Restlaufzeit", fmt: function (l) { return l.free ? "–" : l.firstFreeDay ? holdText(l.daysLeft) : "–"; } },
        { id: "hd", label: "Gehalten", fmt: function (l) { return holdText(l.holdDays); }, def: false }
      ];
      box.appendChild(lots.length ? BN.ui.table("steuer-hold", cols, lots, { keep: ["btc", "ff", "gain", "st", "val"] }) : h("p", { class: "mut" }, ["Keine offenen Posten."]));
      main.appendChild(box);
    }
    function secSim(main, ctx) {
      var o = S.sim; if (!o.date) o.date = ctx.today; if (!o.price) o.price = Math.round(ctx.price);
      var save = function () { BN.store.set("steuer:sim", o); draw(); };
      var upd = function (k, v) { o[k] = v; save(); };
      var box = h("section", { class: "card", style: "margin-top:0" }, [h("h2", {}, ["Verkauf durchspielen"]), h("p", { class: "mut sm" }, ["Was bleibt dir nach Steuer, wenn du verkaufst? Die Rechnung nimmt die ältesten Posten zuerst (FIFO) und berücksichtigt deine bisherigen Verkäufe im selben Jahr."])]);
      var dateIn = h("input", { type: "date", value: o.date, min: "2009-01-03", "aria-label": "Verkaufsdatum", onchange: function () { if (dateIn.value) upd("date", dateIn.value); } });
      var wsel = h("select", { "aria-label": "Wallet", onchange: function () { upd("wallet", wsel.value); } }, [h("option", { value: "" }, ["alle Wallets (älteste zuerst)"])].concat(
        Object.keys(ctx.A.res.balances).map(function (id) { return h("option", { value: id, selected: id === o.wallet }, [ctx.wname(id) + " (" + btcF(ctx.A.res.balances[id]) + ")"]); })));
      box.appendChild(h("div", { class: "st-form" }, [
        h("div", { class: "fld" }, [h("label", {}, ["Ich verkaufe"]), BN.ui.input({ id: "by", type: "seg", label: "Art", options: [{ v: "btc", l: "Menge" }, { v: "amount", l: "Betrag" }] }, o, upd)]),
        o.by === "btc" ? h("div", { class: "fld" }, [h("label", { for: "f-btc" }, ["Menge"]), BN.ui.input({ id: "btc", type: "btc", dec: 6, label: "Menge", min: 0 }, o, upd)])
          : h("div", { class: "fld" }, [h("label", { for: "f-amount" }, ["Betrag (Erlös)"]), BN.ui.input({ id: "amount", type: "money", label: "Betrag", min: 0 }, o, upd)]),
        h("div", { class: "fld" }, [h("label", {}, ["Kurs"]), BN.ui.input({ id: "priceMode", type: "seg", label: "Kurs", options: [{ v: "today", l: "Marktkurs" }, { v: "own", l: "eigener" }] }, o, upd)]),
        o.priceMode === "own" ? h("div", { class: "fld" }, [h("label", { for: "f-price" }, ["Eigener Kurs je BTC"]), BN.ui.input({ id: "price", type: "money", label: "Kurs", min: 1 }, o, upd)]) : null,
        h("div", { class: "fld" }, [h("label", {}, ["Verkaufsdatum"]), dateIn]),
        h("div", { class: "fld" }, [h("label", {}, ["Wallet"]), wsel])
      ]));
      var r = simulate(ctx.txs, { by: o.by, btc: o.btc, amount: o.amount, priceMode: o.priceMode, price: o.price, date: o.date, wallet: o.wallet, rules: ctx.R, cur: ctx.cur });
      if (r.capped) box.appendChild(h("p", { class: "note" }, ["So viel liegt dort nicht. Gerechnet mit dem verfügbaren Bestand: " + btcF(r.btc) + "."]));
      if (r.btc <= 0) { box.appendChild(h("p", { class: "mut" }, ["Gib eine Menge oder einen Betrag ein."])); main.appendChild(box); return; }
      box.appendChild(BN.ui.kpis([
        { label: "Erlös", value: money(r.proceeds), sub: btcF(r.btc) + " zu " + money(r.price) },
        { label: "Gewinn", value: money(r.gain), tone: r.gain >= 0 ? "good" : "bad" },
        { label: "Zusätzliche Steuer", value: money(r.extraTax), sub: btcF(r.freeBtc) + " davon steuerfrei", tone: r.extraTax > 0 ? "bad" : "good" },
        { label: "Bleibt netto", value: money(r.net), tone: "good" }
      ]));
      var yb = r.yearBefore, ya = r.yearAfter;
      box.appendChild(h("p", { class: "sm" }, ["Steuerjahr " + o.date.slice(0, 4) + ": steuerpflichtiger Gewinn vorher " + money(yb.taxableGain) + ", nachher " + money(ya.taxableGain) + "; Steuer vorher " + money(yb.tax) + ", nachher " + money(ya.tax) + "." +
        (ctx.R.country === "DE" && ya.loss && ya.loss.carryOut > yb.loss.carryOut ? " Der Verlust geht als Vortrag in die Folgejahre (" + money(ya.loss.carryOut - yb.loss.carryOut) + ") und mindert dort spätere steuerpflichtige Gewinne." : "") + (ctx.R.country === "DE" && ya.loss && ya.loss.back > yb.loss.back ? " " + money(ya.loss.back - yb.loss.back) + " Verlust gehen ins Vorjahr zurück – das ist in der zusätzlichen Steuer schon eingerechnet." : "") + (ctx.R.country === "DE" && ya.freigrenzeApplied ? " Du bleibst unter der Freigrenze." : ctx.R.country === "DE" && yb.freigrenzeApplied && ya.taxableGain > yb.taxableGain ? " Achtung: Mit diesem Verkauf rutschst du über die Freigrenze – dann zählt der ganze Gewinn des Jahres." : "")]));
      box.appendChild(h("h3", {}, ["Welche Posten verkauft würden"]));
      box.appendChild(annexTable(r.disposals.map(function (d) { return Object.assign({ free: L().isFree(d.acquired, d.date, ctx.R) }, d); }), ctx));
      var wl = ctx.A.wait.filter(function (w) { return r.disposals.some(function (d) { return d.acquired === w.lot.acquired && !L().isFree(d.acquired, d.date, ctx.R); }); });
      if (wl.length) box.appendChild(h("p", { class: "note" }, ["Tipp: Ein Teil dieser Posten wird bis " + fmtDate(wl[wl.length - 1].date) + " günstiger. ", h("button", { class: "lnk", onclick: function () { o.date = wl[wl.length - 1].date; save(); } }, ["Mit diesem Datum rechnen"])]));
      main.appendChild(box);
    }
    function secRemind(main, ctx) {
      var up = upcoming(ctx.A.lots);
      var box = h("section", { class: "card", style: "margin-top:0" }, [h("h2", {}, ["Kommende Freiwerdungen"]), h("p", { class: "mut sm" }, ["Alle Posten, die demnächst steuerfrei werden – mit Datum. Tipp: wichtige Termine in deinen Kalender übernehmen."])]);
      if (!up.length) box.appendChild(h("p", { class: "mut" }, [ctx.R.country === "CH" ? "In der Schweiz gibt es keine Haltefrist." : ctx.R.country === "US" ? "In den USA wird nichts steuerfrei; nach einem Jahr gilt der Long-term-Satz (siehe „Warten lohnt sich“)." : "Keine anstehenden Freiwerdungen."]));
      else box.appendChild(h("ul", { class: "st-list" }, up.map(function (u) {
        return h("li", {}, [h("span", {}, [h("b", {}, [fmtDate(u.date)]), " · in " + u.daysLeft + " Tagen · " + u.n + " Posten"]), h("span", {}, [btcF(u.btc) + " · Gewinn heute " + money(u.gain)])]);
      })));
      if (up.length) box.appendChild(h("div", { class: "row" }, [h("button", { class: "btn", onclick: function () {
        BN.ui.copyText(up.map(function (u) { return fmtDate(u.date) + ": " + F().num(u.btc, 8) + " BTC werden steuerfrei"; }).join("\n"));
      } }, ["Liste kopieren"])]));
      main.appendChild(box);
      if (ctx.A.wait.length) main.appendChild(h("section", { class: "card" }, [h("h2", {}, ["Warten lohnt sich"]), hints(ctx, true).firstChild]));
    }
    function ruleGraphic(R) {
      var c = R.country, rate = pctR((+R.rate || 0) / 100);
      var bar = function (segs, ticks) { return h("div", {}, [h("div", { class: "st-rule", role: "img", "aria-label": segs.map(function (s) { return s[2]; }).join(", ") }, segs.map(function (s) { return h("div", { class: s[0], style: "flex:" + s[1] }, [s[2]]); })), ticks ? h("div", { class: "st-ticks" }, ticks.map(function (t) { return h("span", {}, [t]); })) : null]); };
      if (c === "DE") return bar([["r", 1, "bis 1 Jahr: steuerpflichtig (" + rate + ")"], ["g", 1, "danach steuerfrei"]], ["Kauf", "+1 Jahr", "später"]);
      if (c === "AT") return h("div", {}, [h("small", { class: "mut" }, ["Altbestand (gekauft vor dem 1.3.2021)"]), bar([["r", 1, "1 Jahr pflichtig"], ["g", 1, "danach steuerfrei"]]), h("small", { class: "mut" }, ["Neubestand"]), bar([["r", 1, "immer " + rate + ", ohne Haltefrist"]])]);
      if (c === "CH") return bar([["g", 1, "privat steuerfrei (Vermögenssteuer separat)"]]);
      if (c === "US") return bar([["r", 1, "bis 1 Jahr: short-term " + pctR(R.shortRate / 100)], ["y", 1, "danach long-term " + rate]], ["Kauf", "+1 Jahr", "später"]);
      return R.holdYears ? bar([["r", 1, "bis " + R.holdYears + " Jahr(e): " + rate], ["g", 1, "danach steuerfrei"]], ["Kauf", "+" + R.holdYears + " J.", "später"]) : bar([["r", 1, "immer " + rate]]);
    }
    // Zusammenveranlagung: Welche Wallet gehört wem?
    function ownersBox(ctx, save) {
      var R = ctx.R, both = ctx.wallets.some(function (w) { return L().ownerOf(R, w.id) !== "a"; });
      return h("div", {}, [h("h3", {}, ["Wem gehören die Bitcoin?"]),
        h("p", { class: "sm" }, ["Die Freigrenze steht jeder Person nur für eigene Gewinne zu, ein ungenutzter Rest geht nicht auf die andere über. Ordne deshalb jede Wallet zu. Eine Umbuchung in eine Wallet der anderen Person zählt hier als Schenkung, das Kaufdatum bleibt erhalten."]),
        both ? null : h("p", { class: "note" }, ["Bisher gehören alle Wallets dir. Damit zählt nur deine eigene Freigrenze von " + money(+R.freigrenze || 0) + "."]),
        h("div", { class: "st-form" }, ctx.wallets.map(function (w) {
          var s = h("select", { "aria-label": "Eigentümer von " + w.name, onchange: function () { var o = Object.assign({}, R.owners); o[w.id] = s.value; save({ owners: o }); } },
            [["a", "Ich"], ["b", "Partner"], ["ab", "beide je zur Hälfte"]].map(function (x) { return h("option", { value: x[0], selected: x[0] === L().ownerOf(R, w.id) }, [x[1]]); }));
          return h("div", { class: "fld" }, [h("label", {}, [w.name]), s]);
        }))]);
    }
    function secRules(main, ctx) {
      var stored = L().store.taxRules(), R = ctx.R;
      var save = function (patch) { var n = Object.assign({}, stored, patch); L().store.saveTaxRules(n); draw(); };
      var view = Object.assign({}, R);
      var csel = h("select", { "aria-label": "Steuerland", onchange: function () { var c = csel.value; save({ country: c, rate: L().COUNTRIES[c].rate, shortRate: L().COUNTRIES[c].shortRate, holdYears: L().COUNTRIES[c].holdYears, freigrenze: L().COUNTRIES[c].freigrenze }); } },
        Object.keys(L().COUNTRIES).map(function (k) { return h("option", { value: k, selected: k === R.country }, [L().COUNTRIES[k].label]); }));
      var f = [h("div", { class: "fld" }, [h("label", {}, ["Steuerland"]), csel])];
      var num = function (id, label, help, type, opts) { return h("div", { class: "fld" }, [h("label", { for: "f-" + id }, [label]), BN.ui.input(Object.assign({ id: id, label: label, type: type || "pct", dec: 1, min: 0, max: 60 }, opts || {}), view, function (k, v) { var p = {}; p[k] = v; save(p); }), help ? h("small", {}, [help]) : null]); };
      if (R.country !== "CH") f.push(num("rate", R.country === "US" ? "Long-term-Satz" : "Steuersatz", R.country === "DE" ? "persönlicher Satz inkl. Soli/Kirchensteuer, vereinfacht" : null));
      if (R.country === "US") f.push(num("shortRate", "Short-term-Satz", "persönlicher Einkommensteuersatz"));
      if (R.country === "DE") {
        f.push(num("freigrenze", "Freigrenze pro Jahr", "seit 2024: 1.000 €; für Jahre bis 2023 rechnet Stackwise dann mit 600 €", "money", { max: 1e6 }));
        f.push(h("div", { class: "fld" }, [h("label", {}, ["Veranlagung"]), BN.ui.input({ id: "joint", type: "check", label: "Zusammenveranlagung", text: "gemeinsam mit Ehe- oder Lebenspartner" }, { joint: !!R.joint }, function (k, v) { save({ joint: v }); }), h("small", {}, ["Freigrenze je Person, zusammen bis zu " + money(2 * (+R.freigrenze || 0))])]));
        f.push(num("incomeFreigrenze", "Freigrenze Erträge pro Jahr", "Staking, Zinsen, Mining: 256 €", "money", { max: 1e6 }));
        f.push(num("lossCarry", "Verlustvortrag aus früheren Jahren", "aus deinem letzten Steuerbescheid, gilt vor deiner ersten Buchung", "money", { max: 1e9 }));
        if (L().isJoint(R)) f.push(num("lossCarryB", "Verlustvortrag des Partners", "aus früheren Jahren, zählt nur für eigene Gewinne des Partners", "money", { max: 1e9 }));
        f.push(h("div", { class: "fld" }, [h("label", {}, ["Verlustrücktrag"]), BN.ui.input({ id: "lossBack", type: "check", label: "Verlustrücktrag", text: "Verluste zuerst ins Vorjahr zurücktragen" }, { lossBack: R.lossBack !== false }, function (k, v) { save({ lossBack: v }); }), h("small", {}, ["gesetzlicher Normalfall; abwählen, wenn du darauf verzichtest"])]));
      }
      if (R.country === "XX") f.push(num("holdYears", "Haltefrist", "0 = keine Haltefrist", "num", { suffix: "Jahre", max: 50, dec: 0 }));
      main.appendChild(h("section", { class: "card", style: "margin-top:0" }, [h("h2", {}, ["Steuerland und Regeln"]), h("div", { class: "st-form" }, f), L().isJoint(R) ? ownersBox(ctx, save) : null, h("h3", {}, ["So gilt die Regel"]), ruleGraphic(R),
        h("p", { class: "sm" }, [R.note]), h("p", { class: "mut sm" }, ["Die Einstellung gilt für alle Bitcoin-Seiten unter „Mein Vermögen“. Vereinfacht gerechnet – keine Steuerberatung."])]));
    }
    function csvButtons(ctx, year) {
      var make = function () { var ty = L().taxYear(ctx.A.res, year, ctx.R); return csv(annexRows(ty).concat(incomeRows(ty)), ctx.cur, ctx.wname); };
      return h("span", { class: "row", style: "margin:0" }, [
        h("button", { class: "btn", onclick: function () { BN.ui.download("bitcoin-veraeusserungen-" + year + ".csv", "\ufeff" + make(), "text/csv;charset=utf-8"); } }, ["CSV herunterladen"]),
        h("button", { class: "btn ghost", onclick: function () { BN.ui.copyText(make()); } }, ["CSV kopieren"])]);
    }
    function secExport(main, ctx) {
      main.appendChild(h("section", { class: "card", style: "margin-top:0" }, [h("h2", {}, ["Steuer-Anhang und CSV"]), yearPick(ctx),
        h("p", {}, ["Der Steuer-Anhang listet alle Veräußerungen des Jahres mit Kauf- und Verkaufsdatum, Menge, Einstand, Erlös, Gewinn, Haltedauer und Status. Du kannst ihn drucken (oder als PDF sichern) und als Text kopieren. Die CSV-Datei ist für deine Steuerberatung oder eine Tabellenkalkulation gedacht (Semikolon, Dezimalkomma)."]),
        h("div", { class: "row" }, [h("button", { class: "btn pri", onclick: function () { openAnnex(ctx, S.year); } }, ["Steuer-Anhang " + S.year + " öffnen"]), csvButtons(ctx, S.year)])]));
    }

    function openAnnex(ctx, year) {
      var ty = L().taxYear(ctx.A.res, year, ctx.R), rows = annexRows(ty), R = ctx.R;
      var body = h("div", { class: "report" }, [
        h("p", { class: "mut" }, ["Erstellt am " + fmtDate(ctx.today) + " · Steuerland " + R.label + " · Beträge in " + ctx.cur + " · Zuordnung FIFO je Wallet"]),
        yearKpis(ty, ctx),
        personList(ty, ctx),
        rows.length ? annexTable(rows, ctx) : h("p", {}, ["Keine Veräußerungen im Jahr " + year + "."]),
        incomeRows(ty).length ? h("h3", {}, ["Erträge (Staking, Zinsen, Mining)"]) : null,
        incomeRows(ty).length ? incomeTable(incomeRows(ty), ctx) : null,
        h("p", { class: "disc" }, ["Rechenhilfe, keine Steuerberatung. Bitte prüfe die Angaben mit deinen Belegen."])
      ]);
      var text = function () {
        return ["Steuer-Anhang Bitcoin " + year, "Steuerland: " + R.label + ", Beträge in " + ctx.cur, "Erlöse: " + money(ty.proceeds), "Gewinn steuerfrei: " + money(ty.freeGain),
          "Gewinn steuerpflichtig: " + money(ty.taxableGain) + (ty.freigrenzeApplied ? " (unter Freigrenze)" : ""),
          ty.persons ? ty.persons.map(function (p) { return personText(p, ctx, year); }).join("\n") : null,
          ty.loss && (ty.loss.carryIn > 0 || ty.loss.carryOut > 0 || ty.loss.back > 0 || ty.loss.fromNext > 0) ? "Verluste: Vortrag zu Jahresbeginn " + money(ty.loss.carryIn) + ", genutzt " + money(ty.loss.used) + ", Rücktrag ins Vorjahr " + money(ty.loss.back) + ", Rücktrag aus dem Folgejahr " + money(ty.loss.fromNext) + ", Vortrag zum Jahresende " + money(ty.loss.carryOut) : null,
          ty.incomeValue > 0 ? "Erträge (Staking, Zinsen, Mining): " + money(ty.incomeValue) + (ty.incomeFree ? " (unter Freigrenze)" : "") : null,
          "Steuer (geschätzt): " + money(ty.tax), "", tsv(rows.concat(incomeRows(ty)), ctx.cur, ctx.wname), "", "Rechenhilfe, keine Steuerberatung."].filter(function (x) { return x != null; }).join("\n");
      };
      BN.ui.modal("Steuer-Anhang " + year, body, { wide: true, buttons: [
        h("button", { class: "btn", onclick: function () { BN.ui.copyText(text()); } }, ["Kopieren"]),
        h("button", { class: "btn", onclick: function () { BN.ui.download("bitcoin-veraeusserungen-" + year + ".csv", "\ufeff" + csv(rows.concat(incomeRows(ty)), ctx.cur, ctx.wname), "text/csv;charset=utf-8"); } }, ["CSV"]),
        h("button", { class: "btn pri", onclick: function () { document.body.classList.add("printing"); try { window.print(); } catch (e) { BN.ui.toast("Drucken ist hier gesperrt – nutze „Kopieren“."); } setTimeout(function () { document.body.classList.remove("printing"); }, 500); } }, ["Drucken / PDF"])
      ] });
    }

    draw();
  }

  BN.page("steuer", { title: "Steuerplaner", group: "Mein Vermögen", pro: true, render: render });
})(typeof window !== "undefined" ? window : globalThis);
