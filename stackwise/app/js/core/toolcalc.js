/* Rechenlogik der Tool-Seiten (Kursrechner, Break-even, Sats-Rechner, Live-News). Ohne DOM, in Node testbar.
   Braucht zur Laufzeit BN.model und BN.market. */
(function (root) {
  var BN = root.BN = root.BN || {};
  var DAY = 864e5, SATS = 1e8;
  function M() { return BN.model; }
  function dayOf(iso) { return M().daysSince(Date.parse(iso + "T00:00:00Z")); }
  function dateOf(day) { return new Date(Date.UTC(2009, 0, 1) + Math.round(day) * DAY).toISOString().slice(0, 10); }
  function yearOfDay(day) { return new Date(Date.UTC(2009, 0, 1) + day * DAY).getUTCFullYear(); }
  function todayIso() { return dateOf(M().todayDay()); }
  function firstDay() { var h = M().D.history; return h.length ? h[0][0] : 0; }

  /* Kurs an einem Tag (USD): Vergangenheit echte Kurse (Historie), heute Spot, Zukunft Zyklusmodell
     (Jahreswerte am 1.1. log-linear verbunden; im laufenden Jahr vom heutigen Kurs aus).
     fromToday: Start beim heutigen Kurs, danach nur die Veränderungen des Modells */
  function priceUSDOnDay(day, fromToday) {
    var m = M(), td = m.todayDay();
    if (day < td - 0.5) return { usd: m.histUSD(day), src: "hist" };
    if (day <= td + 0.5) return { usd: m.D.spot.USD, src: "spot" };
    var y = yearOfDay(day), cy = m.currentYear(), opt = { model: "cycle", fromToday: !!fromToday };
    var a = y === cy ? td : m.jan1(y), pa = y === cy ? m.D.spot.USD : m.priceUSD(y, opt);
    var b = m.jan1(y + 1), pb = m.priceUSD(y + 1, opt), f = (day - a) / (b - a);
    return { usd: Math.exp(Math.log(pa) * (1 - f) + Math.log(pb) * f), src: "model", phase: m.phase(y) };
  }
  // Datum auf [min, max] begrenzen (ISO-Strings); ungültig → fallback
  function clampDate(iso, min, max, fallback) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || "") || isNaN(Date.parse(iso + "T00:00:00Z"))) return fallback;
    return iso < min ? min : iso > max ? max : iso;
  }
  function priceOn(iso, cur, fromToday) { var p = priceUSDOnDay(dayOf(iso), fromToday); p.price = p.usd * M().fx(cur); p.date = iso; return p; }

  /* Was wäre mein Geld wert? amount in cur, investiert am from, Wert am to */
  function investValue(amount, from, to, cur, fromToday) {
    var a = priceOn(from, cur, fromToday), b = priceOn(to, cur, fromToday);
    var btc = a.price > 0 ? amount / a.price : 0, value = btc * b.price;
    var years = (dayOf(to) - dayOf(from)) / 365.25;
    return {
      amount: amount, from: from, to: to, btc: btc, priceFrom: a.price, priceTo: b.price, srcFrom: a.src, srcTo: b.src, phaseTo: b.phase || null,
      value: value, gain: value - amount, mult: amount > 0 ? value / amount : 0,
      cagr: years >= 1 && amount > 0 && value > 0 ? Math.pow(value / amount, 1 / years) - 1 : null, years: years
    };
  }

  /* Power-Law-Werte an einem Datum (Fair, Boden einstellbar, Standard 0,30×, oberes Band 4×) und – falls Vergangenheit/heute – echter Kurs */
  function fairOn(iso, cur) {
    var m = M(), d = dayOf(iso), fx = m.fx(cur), fair = m.fairUSD(d) * fx, td = m.todayDay();
    var actual = d <= td + 0.5 ? priceUSDOnDay(d).usd * fx : null;
    var ok = isFinite(fair) && fair > 0;
    return { date: iso, day: d, valid: ok, fair: ok ? fair : null, floor: ok ? fair * m.PL.floor : null, cap: ok ? fair * m.PL.cap : null, actual: actual,
      mult: ok && actual ? actual / fair : null, zone: ok && actual && BN.market ? BN.market.zone(actual / fair) : null };
  }
  // Kurve für Diagramme: Punkte alle step Tage
  function fairSeries(fromDay, toDay, step, cur) {
    var m = M(), fx = m.fx(cur), out = [];
    for (var d = fromDay; d <= toDay + 1e-9; d += step) { var f = m.fairUSD(d) * fx; out.push({ day: d, fair: f, floor: f * m.PL.floor, cap: f * m.PL.cap }); }
    return out;
  }

  /* Wann kostet ein Bitcoin X (in cur)? frühestens am 4×-Band, am Fair Value, spätestens am Boden.
     null = diese Kurve liegt heute schon über X. */
  function whenPrice(x, cur) {
    var usd = x / M().fx(cur), r = BN.market.whenPrice(usd), td = M().todayDay();
    function one(iso) { return iso ? { date: iso, days: dayOf(iso) - td, years: (dayOf(iso) - td) / 365.25 } : null; }
    return { price: x, usd: usd, early: one(r.early), fair: one(r.fair), late: one(r.late), reachedToday: M().D.spot.USD >= usd };
  }

  /* Halving: Blockhöhe heute geschätzt (840.000 am 20.04.2024, 10 Min./Block), Countdown, Belohnungstabelle */
  var BLOCKS_PER_DAY = 144;
  function halving() {
    var mk = BN.market, last = mk.HALVINGS[mk.HALVINGS.length - 1], td = M().todayDay();
    var nx = mk.nextHalving(), height = Math.floor(last.block + (td - mk.dayOf(last.date)) * BLOCKS_PER_DAY);
    var rows = [{ era: 0, block: 0, reward: 50, date: "2009-01-03", est: false }];
    mk.HALVINGS.forEach(function (x, i) { rows.push({ era: i + 1, block: x.block, reward: x.reward, date: x.date, est: false }); });
    for (var k = 1; k <= 4; k++) {
      var d = mk.dayOf(last.date) + k * 210000 / BLOCKS_PER_DAY;
      rows.push({ era: mk.HALVINGS.length + k, block: last.block + k * 210000, reward: last.reward / Math.pow(2, k), date: dateOf(d), est: true });
    }
    rows.forEach(function (r) { r.perDay = r.reward * BLOCKS_PER_DAY; r.current = r.block <= height && height < r.block + 210000; });
    var daysLeft = nx.day - td;
    return { next: nx, height: height, blocksLeft: nx.block - height, daysLeft: daysLeft, progress: 1 - (nx.block - height) / 210000, rows: rows };
  }

  /* Break-even: positions [{btc, price (Kaufkurs je BTC), fee (Gebühren gesamt)}] in derselben Währung */
  function breakeven(positions, spot) {
    var btc = 0, cost = 0, paid = 0, fees = 0;
    (positions || []).forEach(function (p) {
      var q = +p.btc || 0, pr = +p.price || 0, fe = +p.fee || 0; if (q <= 0) return;
      btc += q; paid += q * pr; fees += fe; cost += q * pr + fe;
    });
    return summary(btc, cost, spot, { paid: paid, fees: fees });
  }
  function summary(btc, cost, spot, extra) {
    var be = btc > 0 ? cost / btc : null, value = btc * spot;
    return Object.assign({ btc: btc, cost: cost, be: be, value: value, pnl: value - cost, pnlPct: cost > 0 ? value / cost - 1 : null,
      toBe: be ? be / spot - 1 : null }, extra || {});
  }
  // Aus „Bitcoin-Käufe“: Ergebnis von BN.ledger.compute (costBasis enthält Gebühren, weil „bezahlt“ inkl. Gebühren)
  function breakevenFromLedger(res, spot) { return summary(res.total || 0, res.costBasis || 0, spot, { paid: res.costBasis || 0, fees: 0 }); }

  /* Preisleiter: Stufen absteigend sortiert */
  function ladder(o) {
    var r = [];
    function add(id, label, price, kind) { if (price > 0 && isFinite(price)) r.push({ id: id, label: label, price: price, kind: kind }); }
    add("spot", "Kurs heute", o.spot, "spot");
    if (o.be) { add("be", "Break-even", o.be, "be"); [2, 5, 10].forEach(function (k) { add("x" + k, "Gewinn ×" + k, o.be * k, "target"); }); }
    add("floor", "Unteres Band (heute)", o.floor, "model"); add("fair", "Fair Value (heute)", o.fair, "model");
    r.sort(function (a, b) { return b.price - a.price; });
    r.forEach(function (x) { x.vsSpot = o.spot ? x.price / o.spot - 1 : null; });
    return r;
  }
  // Beschriftungen auf einer Achse verteilen, sodass sie mindestens gap auseinanderliegen (ys aufsteigend sortiert erwartet nicht nötig)
  function spreadLabels(ys, gap, min, max) {
    var idx = ys.map(function (y, i) { return i; }).sort(function (a, b) { return ys[a] - ys[b]; }), out = ys.slice();
    var pos = idx.map(function (i) { return ys[i]; }), k;
    for (k = 0; k < pos.length; k++) pos[k] = Math.max(pos[k], k ? pos[k - 1] + gap : min);
    for (k = pos.length - 1; k >= 0; k--) pos[k] = Math.min(pos[k], k < pos.length - 1 ? pos[k + 1] - gap : max);
    idx.forEach(function (i, j) { out[i] = pos[j]; });
    return out;
  }

  /* Sats-Umrechnung. price = Kurs je BTC in Währung */
  function sats(from, value, price) {
    var btc = from === "btc" ? value : from === "sats" ? value / SATS : (price > 0 ? value / price : 0);
    return { btc: btc, sats: btc * SATS, fiat: btc * price };
  }

  /* Live-News: Kursbewegung aus Wochenreihe (letzter Punkt = heute/Spot). Referenz = nächstgelegener früherer Punkt zum Ziel. */
  var SPANS = [{ id: "d1", label: "24 h", days: 1 }, { id: "d7", label: "7 Tage", days: 7 }, { id: "d30", label: "30 Tage", days: 30 }, { id: "y1", label: "1 Jahr", days: 365 }];
  function moves(w) {
    var out = {}; if (!w || w.length < 2) return out;
    var now = w[w.length - 1];
    SPANS.forEach(function (s) {
      var target = now.day - s.days, best = null;
      for (var i = w.length - 2; i >= 0; i--) {
        if (best && w[i].day < target - 40) break;
        if (!best || Math.abs(w[i].day - target) < Math.abs(best.day - target)) best = w[i];
      }
      if (!best || !(best.usd > 0)) return;
      var span = now.day - best.day;
      out[s.id] = { id: s.id, label: s.label, days: s.days, fromDay: best.day, fromDate: dateOf(best.day), spanDays: span, fromUSD: best.usd, toUSD: now.usd,
        pct: now.usd / best.usd - 1, exact: Math.abs(span - s.days) <= Math.max(0.5, s.days * 0.1) };
    });
    return out;
  }
  // Allzeithoch (aus Wochenreihe und Historie), Abstand
  function ath(w) {
    var best = { usd: 0, day: 0 };
    (w || []).forEach(function (r) { if (r.usd > best.usd) best = { usd: r.usd, day: r.day }; });
    (M().D.history || []).forEach(function (r) { if (r[1] > best.usd) best = { usd: r[1], day: r[0] }; });
    var spot = M().D.spot.USD;
    return { usd: best.usd, day: best.day, date: dateOf(best.day), drawdown: best.usd > 0 ? spot / best.usd - 1 : null, daysSince: M().todayDay() - best.day };
  }
  // Position im Power-Law-Korridor heute: Vielfaches von Fair, Zone, Perzentil der Historie (Wochenwerte ab 2011)
  function corridor(w) {
    var m = M(), td = m.todayDay(), spot = m.D.spot.USD, fair = m.fairUSD(td), mult = spot / fair;
    var ratios = (w || []).filter(function (r) { return r.day >= 730 && r.day < td - 0.5 && r.usd > 0; }).map(function (r) { return r.usd / m.fairUSD(r.day); });
    var below = ratios.filter(function (x) { return x < mult; }).length;
    var pos = (Math.log(mult) - Math.log(m.PL.floor)) / (Math.log(m.PL.cap) - Math.log(m.PL.floor));
    return { mult: mult, fairUSD: fair, floorUSD: fair * m.PL.floor, capUSD: fair * m.PL.cap, zone: BN.market.zone(mult), percentile: ratios.length ? below / ratios.length : null, band: Math.max(0, Math.min(1, pos)) };
  }
  function fngLabel(v) { return v == null ? "–" : v <= 24 ? "Extreme Angst" : v <= 44 ? "Angst" : v <= 55 ? "Neutral" : v <= 74 ? "Gier" : "Extreme Gier"; }
  function newsContext(cur) {
    var w = BN.market.weekly(), m = M(), td = m.todayDay();
    var fng = BN.market.fngAt(td);
    return { cur: cur || "EUR", fx: m.fx(cur || "EUR"), date: m.D.live || !m.D.spotAt ? todayIso() : new Date(m.D.spotAt).toISOString().slice(0, 10), live: !!m.D.live, spotUSD: m.D.spot.USD, spot: m.D.spot.USD * m.fx(cur || "EUR"),
      moves: moves(w), ath: ath(w), corridor: corridor(w), fng: fng, fngLabel: fngLabel(fng) };
  }

  // Zahlenformat de-DE ohne BN.fmt (für Prompt und Tests)
  function n(v, d) { return v == null || !isFinite(v) ? "–" : v.toLocaleString("de-DE", { maximumFractionDigits: d || 0, minimumFractionDigits: d || 0 }); }
  function pct(v, d) { return v == null || !isFinite(v) ? "–" : (v >= 0 ? "+" : "−") + n(Math.abs(v) * 100, d == null ? 1 : d) + " %"; }
  function deDate(iso) { return iso ? iso.slice(8, 10) + "." + iso.slice(5, 7) + "." + iso.slice(0, 4) : "–"; }

  /* Prompt für die KI-Einordnung: nur die übergebenen Zahlen, keine Prognose, keine Empfehlung */
  function newsPrompt(c) {
    var sym = { EUR: "€", USD: "$", CHF: "CHF" }[c.cur] || c.cur, L = [];
    L.push("Datenstand: " + deDate(c.date) + (c.live ? " (Live-Kurs)" : " (Snapshot, keine Live-Daten)") + ".");
    L.push("Bitcoin-Kurs: " + n(c.spot) + " " + sym + " (" + n(c.spotUSD) + " USD).");
    SPANS.forEach(function (s) {
      var x = c.moves[s.id]; if (!x) return;
      L.push("Veränderung " + s.label + ": " + pct(x.pct) + (x.exact ? "" : " (Achtung: Vergleichswert vom " + deDate(x.fromDate) + ", also über " + n(x.spanDays) + " Tage, weil nur Wochenwerte vorliegen)") + ".");
    });
    if (c.ath) L.push("Allzeithoch (Wochenwert): " + n(c.ath.usd) + " USD am " + deDate(c.ath.date) + "; Abstand heute " + pct(c.ath.drawdown) + ".");
    if (c.corridor) {
      var k = c.corridor, pc = k.percentile;
      L.push("Power-Law-Modell: Kurs = " + n(k.mult, 2) + "× Fair Value (Modell-Zone „" + k.zone + "“ – nur eine Bezeichnung des Modells, keine Empfehlung); unteres Band " + M().floorTxt() + ", oberes Band 4×" +
        (k.mult < M().PL.floor ? "; der Kurs liegt damit unter dem unteren Band" : "") + ".");
      if (pc != null) L.push(pc === 0 ? "Relativ zum Fair Value lag der Kurs seit 2011 in keiner Woche tiefer als heute." : "Relativ zum Fair Value lag der Kurs seit 2011 in " + n(pc * 100) + " % der Wochen tiefer als heute.");
    }
    if (c.fng != null) L.push("Fear & Greed Index: " + c.fng + " von 100 („" + c.fngLabel + "“).");
    return [
      "Du schreibst für eine private Bitcoin-Planungs-App eine kurze, sachliche Einordnung der jüngsten Kursbewegung auf Deutsch (Du-Form).",
      "Nutze ausschließlich die folgenden Zahlen. Erfinde keine Nachrichten, Ereignisse, Gründe oder weiteren Zahlen; wenn sich die Ursache aus den Zahlen nicht ergibt, sag das.",
      "",
      L.join("\n"),
      "",
      "Regeln:",
      "- 4 bis 6 Sätze, ein Absatz, kein Markdown, keine Überschrift, keine Aufzählung.",
      "- Beschreibe, was die Zahlen zeigen: Stärke der Bewegung über die Zeiträume, Abstand zum Allzeithoch, Lage im Power-Law-Korridor, Stimmung laut Fear & Greed – und wie das im Vergleich zu früheren Phasen einzuordnen ist (nur allgemein, ohne neue Zahlen).",
      "- Keine Kursprognose, keine Aussage darüber, wohin der Kurs gehen wird oder wahrscheinlich geht, keine Kursziele.",
      "- Keine Anlageempfehlung: nicht zum Kaufen, Verkaufen oder Halten raten, keine Wörter wie „Kaufgelegenheit“ oder „Einstiegschance“.",
      "- Wenn ein Vergleichszeitraum nur näherungsweise stimmt (siehe Hinweis bei den Zahlen), erwähne das kurz.",
      "Antworte nur mit dem Absatz."
    ].join("\n");
  }

  // Nachkommastellen für kleine Beträge: mind. 2, sonst so viele, dass 3 signifikante Stellen sichtbar sind (max. 8)
  function smartDec(v) { var a = Math.abs(v); if (!(a > 0) || a >= 1) return 2; return Math.min(8, Math.max(2, 2 - Math.floor(Math.log10(a)))); }
  BN.toolcalc = {
    SATS: SATS, SPANS: SPANS, smartDec: smartDec, clampDate: clampDate, dayOf: dayOf, dateOf: dateOf, todayIso: todayIso, firstDay: firstDay,
    priceUSDOnDay: priceUSDOnDay, priceOn: priceOn, investValue: investValue, fairOn: fairOn, fairSeries: fairSeries, whenPrice: whenPrice, halving: halving,
    breakeven: breakeven, breakevenFromLedger: breakevenFromLedger, ladder: ladder, spreadLabels: spreadLabels, sats: sats,
    moves: moves, ath: ath, corridor: corridor, fngLabel: fngLabel, newsContext: newsContext, newsPrompt: newsPrompt, deDate: deDate
  };
})(typeof window !== "undefined" ? window : globalThis);
