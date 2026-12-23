/* Buchungsliste „Bitcoin-Käufe“: Datenmodell, FIFO-Posten je Wallet, Steuerregeln. Ohne DOM, in Node testbar.

   Buchung (tx):
   { id, type: 'buy'|'sell'|'transfer'|'receive'|'income'|'spend'|'fee'|'start',   (income = Staking, Zinsen, Mining: sonstige Einkünfte beim Zufluss)
     date: 'YYYY-MM-DD', wallet: walletId, toWallet?: walletId (nur transfer),
     btc: Menge (immer positiv), fiat?: Betrag in cur (Kauf: bezahlt inkl. Gebühren; Verkauf/Ausgabe: erhalten bzw. Gegenwert),
     cur: 'EUR'|'USD'|'CHF', feeBtc?: Netzwerkgebühr in BTC (transfer), note?, proof?: {account, txid, address}, source?: 'manual'|'csv'|'plan'|… }
   Wallet: { id, name, kind: 'exchange'|'hardware'|'app'|'lightning'|'other', checks: [{date, btc}] }  */
(function (root) {
  var BN = root.BN = root.BN || {};
  var DAY = 864e5;
  var TYPES = {
    buy: { label: "Kauf", sign: 1 }, sell: { label: "Verkauf", sign: -1 }, transfer: { label: "Umbuchung", sign: 0 },
    receive: { label: "Erhalten", sign: 1 }, income: { label: "Ertrag", sign: 1 }, spend: { label: "Ausgabe", sign: -1 }, fee: { label: "Gebühr", sign: -1 }, start: { label: "Startbestand", sign: 1 }
  };
  var KINDS = { exchange: "Börse", hardware: "Hardware-Wallet", app: "App", lightning: "Lightning", other: "Sonstiges" };
  var EPS = 1e-10;

  function ms(d) { return Date.parse(d + "T00:00:00Z"); }
  function addYears(d, n) { // Monatsende klemmen: 29.02. + 1 Jahr = 28.02. (§ 188 Abs. 3 BGB)
    var y = +d.slice(0, 4) + n, mo = +d.slice(5, 7), da = +d.slice(8, 10), last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
    return y + "-" + d.slice(5, 7) + "-" + String(Math.min(da, last)).padStart(2, "0");
  }
  function today() { var D = BN.model && BN.model.D; return D && D.today ? D.today.toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10); }
  function uid(p) { return (p || "t") + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  // Marktpreis an einem Datum in Währung cur (aus Historie, heutiger Wechselkurs)
  function priceAt(date, cur) {
    var m = BN.model, d = m.daysSince(ms(date));
    if (d >= m.todayDay() - 0.5) return m.spot(cur);
    return m.histUSD(d) * m.fx(cur);
  }

  /* Kern: chronologisch abarbeiten, FIFO je Wallet.
     Rückgabe: { lots: [{id, wallet, acquired, btc, btc0, cost (gesamt, in cur), txId, kind}], disposals: [...], balances: {wallet: btc},
                 total, costBasis, warnings: [], byTx: {txId: {disposals:[...], movedLots:[...]}} } */
  function compute(txs, opts) {
    opts = opts || {};
    var cur = opts.cur || "EUR";
    var list = (txs || []).filter(function (t) { return t && TYPES[t.type] && t.date; }).sort(  // unvollständige Einträge überspringen
      function (a, b) {
      return a.date < b.date ? -1 : a.date > b.date ? 1 : (TYPES[b.type].sign - TYPES[a.type].sign); // am selben Tag Zugänge zuerst
    });
    var lots = [], open = {}, disposals = [], incomes = [], warnings = [], byTx = {}, n = 0;
    function walletLots(w) { return open[w] || (open[w] = []); }
    function addLot(w, date, btc, cost, tx, kind, from) {
      var l = { id: "L" + (++n), wallet: w, acquired: date, btc: btc, btc0: btc, cost: cost, txId: tx.id, kind: kind, from: from || null };
      lots.push(l); walletLots(w).push(l); return l;
    }
    function take(w, btc, tx) { // FIFO: älteste zuerst (nach Anschaffungsdatum)
      var q = walletLots(w).filter(function (l) { return l.btc > EPS; }).sort(function (a, b) { return a.acquired < b.acquired ? -1 : a.acquired > b.acquired ? 1 : 0; });
      var out = [], rest = btc;
      for (var i = 0; i < q.length && rest > EPS; i++) {
        var l = q[i], t = Math.min(l.btc, rest), c = l.cost * (t / l.btc);
        l.btc -= t; l.cost -= c; rest -= t;
        out.push({ lot: l, btc: t, cost: c, acquired: l.acquired, origin: l.from ? l.from.txId : l.txId });
      }
      if (rest > 1e-8) warnings.push({ tx: tx.id, date: tx.date, wallet: w, missing: rest, text: "Mehr Bitcoin abgebucht als in der Wallet vorhanden (" + rest.toLocaleString("de-DE", { maximumFractionDigits: 8 }) + " BTC fehlen)." });
      return out;
    }
    list.forEach(function (tx) {
      var info = byTx[tx.id] = { disposals: [], moved: [] };
      var btc = Math.abs(+tx.btc || 0), fiat = tx.fiat != null && tx.fiat !== "" ? +tx.fiat : null;
      var fx = tx.cur && tx.cur !== cur && BN.model ? BN.model.fx(cur) / BN.model.fx(tx.cur) : 1;
      if (fiat != null) fiat *= fx;
      if (btc <= 0) return;
      switch (tx.type) {
        case "income": {
          // Ertrag (Staking, Zinsen, Mining): Marktwert beim Zufluss ist Einkommen und zugleich Einstand des neuen Postens
          var val = fiat != null ? fiat : btc * priceAt(tx.date, cur);
          incomes.push({ txId: tx.id, date: tx.date, wallet: tx.wallet, btc: btc, value: val, note: tx.note || "" });
          addLot(tx.wallet, tx.date, btc, val, tx, "income");
          break;
        }
        case "buy": case "receive": case "start":
          addLot(tx.wallet, tx.date, btc, fiat != null ? fiat : (tx.type === "receive" && opts.receiveAtMarket !== false ? btc * priceAt(tx.date, cur) : tx.type === "start" ? btc * priceAt(tx.date, cur) : 0), tx, tx.type);
          break;
        case "sell": case "spend": {
          var proceeds = fiat != null ? fiat : btc * priceAt(tx.date, cur);
          take(tx.wallet, btc, tx).forEach(function (p) {
            var share = p.btc / btc, d = {
              txId: tx.id, type: tx.type, date: tx.date, wallet: tx.wallet, btc: p.btc, acquired: p.acquired, lotId: p.lot.id, origin: p.origin,
              cost: p.cost, proceeds: proceeds * share, gain: proceeds * share - p.cost, holdDays: Math.round((ms(tx.date) - ms(p.acquired)) / DAY)
            };
            disposals.push(d); info.disposals.push(d);
          });
          break;
        }
        case "fee":
          take(tx.wallet, btc, tx);
          break;
        case "transfer": {
          var fee = Math.max(0, +tx.feeBtc || 0);
          var parts = take(tx.wallet, btc + fee, tx), need = btc;
          parts.forEach(function (p) {
            var mv = Math.min(p.btc, need); need -= mv;
            if (mv > EPS) info.moved.push(addLot(tx.toWallet, p.acquired, mv, p.cost * (mv / p.btc), tx, "transfer", p.lot.from ? p.lot.from : p.lot));
          });
          break;
        }
      }
    });
    var balances = {}, total = 0, cost = 0;
    lots.forEach(function (l) { if (l.btc > EPS) { balances[l.wallet] = (balances[l.wallet] || 0) + l.btc; total += l.btc; cost += l.cost; } });
    return { lots: lots.filter(function (l) { return l.btc > EPS; }), allLots: lots, disposals: disposals, incomes: incomes, balances: balances, total: total, costBasis: cost, avgPrice: total > 0 ? cost / total : 0, warnings: warnings, byTx: byTx, cur: cur };
  }

  /* Steuerregeln (vereinfacht) */
  var COUNTRIES = {
    DE: { label: "Deutschland", holdYears: 1, rate: 26, freigrenze: 1000, incomeFreigrenze: 256, lossCarry: 0, lossCarryB: 0, lossBack: true,
      note: "Gewinne nach mehr als einem Jahr Haltedauer steuerfrei. Darunter: persönlicher Satz; Freigrenze 1.000 € im Jahr, bis 2023 600 € (ab dieser Grenze zählt der ganze Gewinn). Bei Zusammenveranlagung gilt sie für jede Person einzeln. Verluste aus steuerpflichtigen Verkäufen gehen ins Vorjahr zurück und dann in die Folgejahre. Erträge aus Staking, Zinsen oder Mining zählen beim Zufluss als sonstige Einkünfte (Freigrenze 256 € im Jahr); die erhaltenen Bitcoin sind nach einem Jahr steuerfrei." },
    AT: { label: "Österreich", holdYears: null, rate: 27.5, altCutoff: "2021-03-01", note: "Altbestand (gekauft vor dem 1.3.2021) nach einem Jahr steuerfrei; Neubestand 27,5 % ohne Haltefrist." },
    CH: { label: "Schweiz", holdYears: 0, rate: 0, note: "Private Kapitalgewinne sind grundsätzlich steuerfrei (Ausnahme: gewerbsmäßiger Handel). Vermögenssteuer separat." },
    US: { label: "USA", holdYears: 1, rate: 15, shortRate: 24, note: "Long-term (über 1 Jahr) vereinfacht 15 %, short-term mit persönlichem Satz." },
    XX: { label: "Anderes Land", holdYears: 0, rate: 25, note: "Eigener Satz, optional eigene Haltefrist." }
  };
  function rules(r) { var b = COUNTRIES[(r && r.country) || "DE"] || COUNTRIES.DE; return Object.assign({ country: (r && r.country) || "DE" }, b, r || {}); }

  // DE: Die Freigrenze für private Veräußerungen lag bis 2023 bei 600 € und liegt seit 2024 bei 1.000 €. Ein selbst eingestellter Wert gilt für alle Jahre.
  function freigrenze(R, year) { var v = +R.freigrenze || 0; return R.country === "DE" && +year < 2024 && v === COUNTRIES.DE.freigrenze ? 600 : v; }

  // Ab wann ist ein Posten steuerfrei? null = nie
  function freeFrom(acquired, R) {
    R = rules(R);
    if (R.country === "CH") return acquired;
    if (R.country === "AT") return acquired < R.altCutoff ? addYears(acquired, 1) : null;
    if (R.country === "US") return null;
    if (!R.holdYears) return null;
    return addYears(acquired, R.holdYears);
  }
  // DE: Haltefrist „mehr als ein Jahr“: steuerfrei, wenn Verkaufsdatum > Anschaffung + 1 Jahr
  function isFree(acquired, saleDate, R) {
    var f = freeFrom(acquired, R); if (f == null) return false;
    var r = rules(R);
    return r.country === "CH" ? true : saleDate > f;
  }
  function isLong(d) { return d.date > addYears(d.acquired, 1); }
  function rateFor(d, R) { R = rules(R); if (R.country === "US") return (isLong(d) ? R.rate : R.shortRate) / 100; return R.rate / 100; }

  /* Veräußerungen eines Jahres: steuerfreier und steuerpflichtiger Gewinn (vor Verlustverrechnung über Jahre) */
  function yearGains(result, year, R) {
    var ds = result.disposals.filter(function (d) { return d.date.slice(0, 4) === String(year); });
    var freeGain = 0, taxableGain = 0, rows = [];
    ds.forEach(function (d) {
      var free = isFree(d.acquired, d.date, R);
      if (free) freeGain += d.gain; else taxableGain += d.gain;
      rows.push(Object.assign({ free: free }, d));
    });
    return { rows: rows, freeGain: freeGain, taxableGain: taxableGain, proceeds: ds.reduce(function (a, d) { return a + d.proceeds; }, 0) };
  }

  /* DE, Zusammenveranlagung: Jede Person hat ihre eigene Freigrenze, ein ungenutzter Rest geht nicht auf die andere über.
     Deshalb rechnen wir je Person. R.owners ordnet Wallets zu: 'a' = ich (Standard), 'b' = Partner, 'ab' = beide je zur Hälfte. */
  function isJoint(R) { return R.country === "DE" && !!R.joint; }
  function persons(R) { return isJoint(R) ? ["a", "b"] : ["a"]; }
  function ownerOf(R, wallet) { var o = isJoint(R) && R.owners && R.owners[wallet]; return o === "b" || o === "ab" ? o : "a"; }
  function shareOf(R, wallet, p) { var o = ownerOf(R, wallet); return o === "ab" ? 0.5 : o === p ? 1 : 0; }

  /* DE: Verluste aus privaten Veräußerungsgeschäften (§ 23 Abs. 3 EStG) über die Jahre verrechnen, je Person.
     Je Jahr zuerst die Freigrenze auf den Gewinn des Jahres prüfen (darunter bleibt alles frei und der Vortrag unangetastet),
     bei Zusammenveranlagung dann Verluste des einen mit steuerpflichtigen Gewinnen des anderen im selben Jahr ausgleichen,
     dann Verlustrücktrag aus dem Folgejahr und Verlustvortrag aus früheren Jahren abziehen (nur eigene). Ein Verlust geht zuerst
     ins Vorjahr zurück (gesetzlicher Normalfall, abwählbar), der Rest in die Folgejahre. */
  function lossChain(result, R) {
    var ys = {}; result.disposals.forEach(function (d) { ys[+d.date.slice(0, 4)] = 1; });
    var list = Object.keys(ys).map(Number).sort(function (a, b) { return a - b; }), P = persons(R);
    var out = {}, carry = { a: Math.max(0, +R.lossCarry || 0), b: Math.max(0, +R.lossCarryB || 0) };
    var all = function () { return P.reduce(function (s, p) { return s + carry[p]; }, 0); };
    if (!list.length) return { years: out, carry: all(), first: null };
    var last = list[list.length - 1], per = {}, y;
    for (y = list[0]; y <= last; y++) {
      var rows = ys[y] ? yearGains(result, y, R).rows : [], o = per[y] = {};
      P.forEach(function (p) {
        var g = rows.reduce(function (s, d) { return d.free ? s : s + d.gain * shareOf(R, d.wallet, p); }, 0);
        o[p] = { person: p, gain: g, rest: g, carryIn: 0, used: 0, back: 0, fromNext: 0, fromPartner: 0, base: 0, freigrenze: g > 0 && g < freigrenze(R, y) };
      });
      if (P.length > 1) [[o.a, o.b], [o.b, o.a]].forEach(function (q) {
        if (q[0].rest < 0 && q[1].rest > 0 && !q[1].freigrenze) { var x = Math.min(-q[0].rest, q[1].rest); q[0].rest += x; q[1].rest -= x; q[1].fromPartner = x; }
      });
    }
    for (y = list[0]; y <= last; y++) {
      P.forEach(function (p) {
        var o = per[y][p], prev = per[y - 1] && per[y - 1][p];
        o.carryIn = carry[p];
        if (o.rest < 0) {
          var loss = -o.rest;
          if (R.lossBack !== false && prev && prev.base > 0) { var b = Math.min(loss, prev.base); prev.base -= b; prev.fromNext += b; o.back = b; loss -= b; }
          carry[p] += loss;
        } else if (o.rest > 0 && !o.freigrenze) {
          o.used = Math.min(carry[p], o.rest); carry[p] -= o.used; o.base = o.rest - o.used;
        }
        o.carryOut = carry[p];
      });
    }
    for (y = list[0]; y <= last; y++) {
      var l = P.map(function (p) { return per[y][p]; }), won = l.filter(function (x) { return x.gain > 0; });
      out[y] = { persons: l, freigrenze: won.length > 0 && won.every(function (x) { return x.freigrenze; }) };
      ["gain", "carryIn", "used", "back", "fromNext", "base", "carryOut"].forEach(function (k) { out[y][k] = l.reduce(function (s, x) { return s + x[k]; }, 0); });
    }
    return { years: out, carry: all(), first: list[0], last: last };
  }

  /* Steuerjahr auswerten: Gewinne aus Veräußerungen (sell, spend) und Erträge (income) im Jahr */
  function taxYear(result, year, R) {
    R = rules(R); year = +year;
    var G = yearGains(result, year, R), rows = G.rows, freeGain = G.freeGain, taxableGain = G.taxableGain;
    var tax = 0, freigrenzeApplied = false, loss = null, base = Math.max(0, taxableGain);
    if (R.country === "DE") {
      var ch = lossChain(result, R), o = ch.years[year];
      if (o) loss = { carryIn: o.carryIn, used: o.used, back: o.back, fromNext: o.fromNext, carryOut: o.carryOut };
      else { var c = ch.first != null && year > ch.last ? ch.carry : Math.max(0, +R.lossCarry || 0) + (isJoint(R) ? Math.max(0, +R.lossCarryB || 0) : 0); loss = { carryIn: c, used: 0, back: 0, fromNext: 0, carryOut: c }; }
      freigrenzeApplied = !!o && o.freigrenze;
      base = o ? o.base : 0;
      tax = base * R.rate / 100;
    } else if (taxableGain > 0) {
      if (R.country === "US") {
        var st = 0, lt = 0; rows.forEach(function (d) { if (isLong(d)) lt += d.gain; else st += d.gain; });
        if (st < 0 && lt > 0) { lt = Math.max(0, lt + st); st = 0; } else if (lt < 0 && st > 0) { st = Math.max(0, st + lt); lt = 0; }  // Verluste über die Gruppen verrechnen
        tax = Math.max(0, st) * R.shortRate / 100 + Math.max(0, lt) * R.rate / 100;
      } else tax = taxableGain * R.rate / 100;
    }
    // Erträge: DE sonstige Einkünfte (§ 22 Nr. 3 EStG) mit Freigrenze; US/anderes Land mit dem eingestellten Satz; AT/CH nicht gerechnet
    var inc = (result.incomes || []).filter(function (x) { return x.date.slice(0, 4) === String(year); });
    var incomeValue = inc.reduce(function (a, x) { return a + x.value; }, 0), incomeFree = false, incomeTax = 0, incomeCounted = true;
    if (R.country === "DE") { 
      // die Freigrenze für Erträge steht ebenfalls jeder Person einzeln zu
      var due = persons(R).reduce(function (s, p) {
        var v = inc.reduce(function (a, x) { return a + x.value * shareOf(R, x.wallet, p); }, 0);
        return s + (v < (R.incomeFreigrenze || 0) ? 0 : v);
      }, 0);
      incomeFree = incomeValue > 0 && due === 0; incomeTax = due * R.rate / 100;
    }
    else if (R.country === "US") incomeTax = incomeValue * R.shortRate / 100;
    else if (R.country === "XX") incomeTax = incomeValue * R.rate / 100;
    else incomeCounted = false;
    return { year: year, rows: rows, freeGain: freeGain, taxableGain: taxableGain, taxBase: base, gainTax: tax, tax: tax + incomeTax, freigrenzeApplied: freigrenzeApplied, persons: isJoint(R) && o ? o.persons : null, loss: loss, proceeds: G.proceeds,
      incomes: inc, incomeValue: incomeValue, incomeFree: incomeFree, incomeTax: incomeTax, incomeCounted: incomeCounted };
  }

  function holdings(result, R, onDate, price) {
    onDate = onDate || today();
    return result.lots.map(function (l) {
      var f = freeFrom(l.acquired, R), free = f != null && (rules(R).country === "CH" || onDate > f);
      var value = price != null ? l.btc * price : null;
      return Object.assign({}, l, { freeFrom: f, free: free, daysLeft: f && !free ? Math.ceil((ms(f) + DAY - ms(onDate)) / DAY) : 0, value: value, gain: value != null ? value - l.cost : null });
    }).sort(function (a, b) { return a.acquired < b.acquired ? -1 : 1; });
  }

  // Steuer des Jahres plus Vorjahr (ein Verlust geht per Rücktrag ins Vorjahr) – für „was kostet dieser Verkauf zusätzlich?“
  function taxWithPrev(result, yr, R) { return taxYear(result, +yr, R).tax + taxYear(result, +yr - 1, R).gainTax; }

  /* Verkauf durchspielen: btc Menge zum Preis price am Datum date aus Wallet wallet (oder global nach FIFO über alle Wallets, wenn leer) */
  function simulateSale(txs, opts) {
    var R = rules(opts.rules), date = opts.date || today(), cur = opts.cur || "EUR";
    var res = compute(txs, { cur: cur });
    var wallets = opts.wallet ? [opts.wallet] : Object.keys(res.balances);
    var avail = wallets.reduce(function (a, w) { return a + (res.balances[w] || 0); }, 0);
    var btc = Math.min(opts.btc, avail), price = opts.price != null ? opts.price : priceAt(date, cur);
    var fake = txs.slice();
    if (opts.wallet || wallets.length === 1) fake.push({ id: "_sim", type: "sell", date: date, wallet: wallets[0], btc: btc, fiat: btc * price, cur: cur });
    else {
      // über alle Wallets: älteste Posten zuerst
      var lots = res.lots.slice().sort(function (a, b) { return a.acquired < b.acquired ? -1 : 1; }), rest = btc, per = {};
      lots.forEach(function (l) { if (rest <= EPS) return; var t = Math.min(l.btc, rest); per[l.wallet] = (per[l.wallet] || 0) + t; rest -= t; });
      Object.keys(per).forEach(function (w, i) { fake.push({ id: "_sim" + i, type: "sell", date: date, wallet: w, btc: per[w], fiat: per[w] * price, cur: cur }); });
    }
    var r2 = compute(fake, { cur: cur }), yr = date.slice(0, 4);
    var before = taxYear(res, yr, R), after = taxYear(r2, yr, R), extra = taxWithPrev(r2, yr, R) - taxWithPrev(res, yr, R);
    var sims = r2.disposals.filter(function (d) { return d.txId.indexOf("_sim") === 0; });
    var freeBtc = sims.filter(function (d) { return isFree(d.acquired, d.date, R); }).reduce(function (a, d) { return a + d.btc; }, 0);
    return { btc: btc, price: price, proceeds: btc * price, gain: sims.reduce(function (a, d) { return a + d.gain; }, 0), freeBtc: freeBtc, taxableBtc: btc - freeBtc,
      extraTax: extra, net: btc * price - extra, disposals: sims, yearBefore: before, yearAfter: after };
  }

  /* Kontostände abgleichen: letzter Check je Wallet vs. Liste zum Check-Datum */
  function reconcile(txs, wallets) {
    return (wallets || []).map(function (w) {
      var c = (w.checks || []).slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; }).pop();
      if (!c) return { wallet: w.id, name: w.name, status: "open" };
      var upto = txs.filter(function (t) { return t.date <= c.date; });
      var bal = compute(upto).balances[w.id] || 0, diff = c.btc - bal;
      return { wallet: w.id, name: w.name, date: c.date, list: bal, real: c.btc, diff: diff, status: Math.abs(diff) < 1e-8 ? "ok" : "diff" };
    });
  }

  /* Herkunft: Kette für eine Abbuchung (sell/spend/transfer) bis zu den Käufen, mit Belegstärke */
  function provenance(txs, txId) {
    var res = compute(txs), byId = {}; txs.forEach(function (t) { byId[t.id] = t; });
    var info = res.byTx[txId]; if (!info) return null;
    var srcs = info.disposals.length ? info.disposals.map(function (d) { return { btc: d.btc, origin: d.origin, acquired: d.acquired }; })
      : info.moved.map(function (l) { return { btc: l.btc0, origin: l.from ? l.from.txId : l.txId, acquired: l.acquired }; });
    return srcs.map(function (s) {
      var o = byId[s.origin] || {}, p = o.proof || {};
      var score = (o.type === "buy" ? 1 : 0) + (p.account ? 1 : 0) + (p.txid ? 1 : 0) + (p.address ? 1 : 0) + (o.fiat != null ? 1 : 0);
      return { btc: s.btc, acquired: s.acquired, origin: o, strength: o.type === "start" ? "schwach" : score >= 3 ? "gut" : score >= 2 ? "mittel" : "schwach" };
    });
  }

  /* Bestand je Monat (für Soll-Ist-Vergleich, Charts): [{month:'YYYY-MM', btc, invested}] */
  function monthly(txs, from, to, cur) {
    var list = txs.slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    if (!list.length && !from) return [];
    var start = from || list[0].date.slice(0, 7), end = to || today().slice(0, 7), out = [], i = 0, btc = 0, inv = 0;
    var y = +start.slice(0, 4), mo = +start.slice(5, 7);
    while (true) {
      var key = y + "-" + (mo < 10 ? "0" : "") + mo;
      if (key > end) break;
      var bought = 0, sold = 0;
      while (i < list.length && list[i].date.slice(0, 7) <= key) {
        var t = list[i++], b = Math.abs(+t.btc || 0), pre = t.date.slice(0, 7) < key;   // Vorgeschichte vor dem ersten Monat zählt nur in den Bestand
        var fxk = cur && t.cur && t.cur !== cur && BN.model ? BN.model.fx(cur) / BN.model.fx(t.cur) : 1;
        if (t.type === "buy" || t.type === "receive" || t.type === "income" || t.type === "start") {
          btc += b; if (!pre) bought += b;
          if (t.type === "buy" && t.fiat) inv += +t.fiat * fxk; else if (t.type === "start") inv += t.fiat ? +t.fiat * fxk : b * priceAt(t.date, cur || "EUR");
        }
        else if (t.type === "sell" || t.type === "spend" || t.type === "fee") { btc -= b; if (!pre) sold += b; }
        else if (t.type === "transfer") { btc -= Math.max(0, +t.feeBtc || 0); }
      }
      out.push({ month: key, btc: btc, invested: inv, bought: bought, sold: sold });
      mo++; if (mo > 12) { mo = 1; y++; }
    }
    return out;
  }

  /* Speicher */
  var store = {
    txs: function () { return BN.store ? BN.store.get("purchases", []) : []; },
    // Ohne geladene Beispielbuchungen (Kennung „demo-“): für Vermögen, Rechner, Sensoren und Notfallordner
    ownTxs: function () { return this.txs().filter(function (t) { return String(t.id).indexOf("demo-") !== 0 && t.source !== "demo"; }); },
    wallets: function () {
      var w = BN.store ? BN.store.get("wallets", null) : null; if (w && w.length) return w;
      w = [{ id: "w1", name: "Meine Wallet", kind: "hardware", checks: [] }]; if (BN.store) BN.store.set("wallets", w); return w;
    },
    saveTxs: function (t) { BN.store.set("purchases", t); },
    saveWallets: function (w) { BN.store.set("wallets", w); },
    taxRules: function () { return BN.store ? BN.store.get("taxRules", { country: "DE", rate: 26 }) : { country: "DE", rate: 26 }; },
    saveTaxRules: function (r) { BN.store.set("taxRules", r); }
  };

  BN.ledger = { TYPES: TYPES, KINDS: KINDS, COUNTRIES: COUNTRIES, compute: compute, rules: rules, freigrenze: freigrenze, isJoint: isJoint, ownerOf: ownerOf, freeFrom: freeFrom, isFree: isFree, taxYear: taxYear, taxWithPrev: taxWithPrev, lossChain: lossChain, holdings: holdings,
    simulateSale: simulateSale, isLong: isLong, reconcile: reconcile, provenance: provenance, monthly: monthly, priceAt: priceAt, addYears: addYears, today: today, uid: uid, store: store };
})(typeof window !== "undefined" ? window : globalThis);
