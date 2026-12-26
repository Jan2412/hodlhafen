/* Rechenkern: Power Law, Kursmodelle, Währung, Historie. Ohne DOM, in Node testbar. */
(function (root) {
  var BN = root.BN = root.BN || {};
  var DAY = 864e5, GENESIS = Date.UTC(2009, 0, 1);
  var OWN_DEFAULT = 8;       // eigene Rendite, solange nichts eingetragen ist (% im Jahr)
  var FLOOR_DEFAULT = 0.3;   // Original: 0,35 – seit Dezember 2026 liegt der Kurs darunter, deshalb tiefer; einstellbar
  var PL = { a: -16.180, b: 5.592, floor: FLOOR_DEFAULT, cap: 4 };
  function setFloor(v) { v = +v; if (isFinite(v) && v >= 0.05 && v <= 1) PL.floor = Math.round(v * 100) / 100; return PL.floor; }
  function floorTxt() { return PL.floor.toFixed(2).replace(".", ",") + "×"; }

  function daysSince(ms) { return (ms - GENESIS) / DAY; }
  function jan1(year) { return daysSince(Date.UTC(year, 0, 1)); }
  function fairUSD(d, b) { return Math.pow(10, PL.a + (b || PL.b) * Math.log10(d)); }

  // Daten-Zustand (Snapshot, ggf. live ersetzt)
  var D = {
    spot: { USD: 0, EUR: 0, CHF: 0 },
    history: [],            // [[tag, usd], …] aufsteigend
    today: null,            // Date (UTC Mitternacht)
    live: false
  };
  function setData(snap, todayMs) {
    D.spot = Object.assign({}, snap.spot);
    D.history = snap.history.slice();
    var t = todayMs != null ? todayMs : Date.parse(snap.asOf + "T00:00:00Z");
    D.today = new Date(t);
  }
  function fx(cur) { cur = cur || "EUR"; return D.spot.USD ? D.spot[cur] / D.spot.USD : 1; }
  function currentYear() { return D.today.getUTCFullYear(); }
  function todayDay() { return daysSince(D.today.getTime()); }
  /* Geburtsjahr statt Alter speichern, damit das Alter mit den Jahren mitwächst. ages setzt das Alter aus dem Geburtsjahr,
     birth ergänzt das Geburtsjahr in älteren Eingaben; year = Jahr, in dem das Alter eingetragen wurde. */
  var AGES = { birthYear: "age", partnerBirthYear: "partnerAge" };
  function ages(I) { for (var b in AGES) if (+I[b] > 0) I[AGES[b]] = currentYear() - I[b]; return I; }
  function birth(I, year) { for (var b in AGES) if (I[b] == null && I[AGES[b]] != null) I[b] = year - I[AGES[b]]; return I; }

  // Historischer USD-Kurs an Tag d (log-lineare Interpolation)
  function histUSD(d) {
    var h = D.history; if (!h.length) return NaN;
    if (d <= h[0][0]) return h[0][1];
    if (d >= h[h.length - 1][0]) return h[h.length - 1][1];
    var lo = 0, hi = h.length - 1;
    while (hi - lo > 1) { var m = (lo + hi) >> 1; if (h[m][0] <= d) lo = m; else hi = m; }
    var f = (d - h[lo][0]) / (h[hi][0] - h[lo][0]);
    return Math.exp(Math.log(h[lo][1]) * (1 - f) + Math.log(h[hi][1]) * f);
  }

  // Eigene Rendite: Faktor auf den heutigen Kurs nach so vielen Tagen
  function ownFactor(rate, days) { return Math.pow(Math.max(0.01, 1 + (rate == null ? OWN_DEFAULT : +rate) / 100), days / 365.25); }

  // Zyklus-Phasen (Halving-Rhythmus, 2028 = Bull)
  var PHASES = ["Bull", "Peak", "Korrektur", "Erholung"];
  // Abstand zum Fair Value (ln) im Jahr 2028 und jährliches Abklingen je Phase.
  // Kalibriert am 20.12.2026 auf die Jahreskurse 2030–2049 der Referenzrechnung (Abweichung < 0,7 %).
  var CYCLE_M = { Bull: -0.0889, Peak: 0.1703, Korrektur: -0.4164, Erholung: -0.5074 };
  var CYCLE_DECAY = { Bull: 0.9594, Peak: 0.9702, Korrektur: 0.9579, Erholung: 0.9639 };
  function phase(year) { return PHASES[(((year - 2028) % 4) + 4) % 4]; }

  /* Nächster 1. Januar: Ein Jahr vorher gilt der Modellkurs, im letzten Monat der heutige Kurs, dazwischen ein gleitender Übergang.
     So springt der Kurs eines Jahres nicht, wenn es zum nächsten Jahr wird. Rückgabe: Gewicht des Modellkurses, 0 bis 1.
     Beim unteren Band zählt der Übergang nur, wenn der heutige Kurs darunter liegt, sonst wäre der Plan weniger vorsichtig. */
  function startWeight(year) { return Math.max(0, Math.min(1, (jan1(year) - todayDay() - 31) / 334)); }

  /* Kursmodell-Optionen:
     model: 'cycle' | 'median' | 'floor' | 'own' (heutiger Kurs, der jedes Jahr um own % steigt)
     own (nur für 'own'): Rendite in % im Jahr, ohne Angabe OWN_DEFAULT
     custom (optional, Pro): { factor:1, peakAdj:0 (z.B. 0.3), correction:'cycle'|'floor'|'drop', dropPct:70, damping:0 (Exponent-Abzug, z.B. 0.3) }
     crashes (optional): [{year, depth:0.75, recovery:4}] – im Crashjahr Vorjahreskurs × (1 − depth), danach log-linear zurück zum Modellkurs
     override (optional): {jahr: usdPreis}  – harte Vorgabe (Szenarien)
     fromToday (optional, wirkt nur mit fromTodayOn): Start beim heutigen Kurs, der jedes Jahr so stark steigt oder fällt wie die Modellkurve
     pure (optional): nur die Modellkurve, ohne echte Kurse und ohne Übergang vom heutigen Kurs (für yearChange) */
  function priceUSD(year, opt) {
    opt = opt || {};
    var cy = opt.pure ? -Infinity : currentYear();
    if (year < cy) return histUSD(jan1(year));
    var c = opt.custom || null;
    var b = PL.b - (c && c.damping ? c.damping : 0);
    var fair = fairUSD(jan1(year), b);
    var p;
    if (opt.override && opt.override[year] != null) return opt.override[year];
    if (year === cy) p = D.spot.USD;                         // aktuelles Jahr = heutiger Kurs
    else if (!opt.pure && fromTodayOn(opt)) p = curveUSD(year, opt) * todayGap(opt);
    else if (opt.model === "median") p = fair;
    else if (opt.model === "floor") p = fair * PL.floor;
    else if (opt.model === "own") p = D.spot.USD * ownFactor(opt.own, jan1(year) - todayDay());
    else {
      var ph = phase(year), m = CYCLE_M[ph] * Math.pow(CYCLE_DECAY[ph], year - 2028);
      if (c && c.peakAdj && ph === "Peak") m += Math.log(1 + c.peakAdj);
      p = fair * Math.exp(m);
      if (c && ph === "Korrektur") {
        if (c.correction === "floor") p = fair * PL.floor;
        else if (c.correction === "drop") p = priceUSD(year - 1, opt) / (year - 1 > cy ? c.factor || 1 : 1) * (1 - (c.dropPct || 70) / 100);
      }
    }
    if (year === cy + 1 && opt.model !== "own" && !fromTodayOn(opt) && (opt.model !== "floor" || D.spot.USD < p)) {
      var w = startWeight(year); p = Math.pow(D.spot.USD, 1 - w) * Math.pow(p, w);
    }
    if (c && c.factor && c.factor !== 1 && year > cy) p *= c.factor;
    if (opt.crashes && opt.crashes.length) p *= crashFactor(year, opt.crashes, p, opt);
    return p;
  }
  /* „Ab heutigem Kurs rechnen“ gilt für diese Eingaben. Die eigene Rendite rechnet immer so. Beim unteren Band ist der Schalter gesperrt,
     solange der Kurs selbst sehr niedrig ist: Der Abstand zum Band ist dann klein, und der Plan soll vorsichtig bleiben. */
  function fromTodayOn(opt) { return !!opt.fromToday && opt.model !== "own" && !fromTodayLocked(opt); }
  function fromTodayLocked(opt) { return opt.model === "floor" && D.spot.USD <= fairUSD(todayDay()) * lowLimit(); }
  // Grenze als Anteil am Fair Value: etwas über dem ursprünglichen unteren Band (0,35), damit kleine Schwankungen nicht ständig umschalten
  function lowLimit() { return Math.max(0.4, PL.floor); }
  // Reine Modellkurve am 1.1. des Jahres, ohne Faktor aus den eigenen Annahmen und ohne Crashs
  function curveUSD(year, opt) { return priceUSD(year, { model: opt.model, custom: opt.custom ? Object.assign({}, opt.custom, { factor: 1 }) : null, pure: true }); }
  // Heutiger Kurs im Verhältnis zur Modellkurve von heute (zwischen den Jahreswerten log-linear verbunden): 1,2 = 20 % darüber
  function todayGap(opt) {
    var cy = currentYear(), a = jan1(cy), f = (todayDay() - a) / (jan1(cy + 1) - a);
    return D.spot.USD / (Math.pow(curveUSD(cy, opt), 1 - f) * Math.pow(curveUSD(cy + 1, opt), f));
  }
  /* Crash: Im Crashjahr fällt der Kurs auf (1 − depth) × Kurs des Vorjahres („Tief“), wie bei der Referenz.
     In den R Jahren danach erholt er sich log-linear vom Tief zum jeweiligen Modellkurs: Kurs = Tief^(1 − k/R) × Modell^(k/R).
     Als Faktor auf den Modellkurs ohne Crash. Mehrere Crashs wirken multiplikativ. */
  function crashFactor(year, crashes, base, opt) {
    var f = 1, plain = Object.assign({}, opt, { crashes: null });
    crashes.forEach(function (c) {
      if (year < c.year) return;
      var k = year - c.year, R = Math.max(1, c.recovery || 4);
      if (k >= R) return;
      var low = (1 - c.depth) * priceUSD(c.year - 1, plain), mod = priceUSD(year, plain);
      f *= Math.pow(low / mod, 1 - k / R);
    });
    return f;
  }

  /* Crash, bei dem der Kurs im Jahr year genau auf dem unteren Band liegt und im Jahr danach wieder beim Modell. depth gilt zum Vorjahr
     und kann negativ sein. Liegt das Modell schon tiefer, bleibt dessen Kurs. */
  function floorCrash(year, opt) {
    var o = Object.assign({}, opt, { crashes: null }), low = Math.min(fairUSD(jan1(year)) * PL.floor, priceUSD(year, o));
    return { year: year, depth: 1 - low / priceUSD(year - 1, o), recovery: 1 };
  }

  function price(year, opt, cur) { return priceUSD(year, opt) * fx(cur || (opt && opt.cur) || "EUR"); }
  /* Mittlere Veränderung des Kurses im Jahr in %, von heute bis zum 1.1. des Jahres year. null, wenn bis dahin weniger als ein Jahr bleibt:
     Der Weg vom heutigen Kurs zum Modellkurs ergäbe dann hochgerechnet unsinnige Werte. */
  function perYear(year, opt) {
    var yrs = (jan1(year) - todayDay()) / 365.25;
    return yrs >= 1 ? (Math.pow(priceUSD(year, opt) / D.spot.USD, 1 / yrs) - 1) * 100 : null;
  }
  /* Veränderung des Kurses in % vom 1.1. des Vorjahres bis zum 1.1. des Jahres year.
     Laufendes Jahr: echter Kurs seit dem 1.1. Nächstes Jahr: was die Modellkurve selbst vorsieht. Der heutige Kurs liegt selten auf der Kurve,
     ein Vergleich damit zeigte vor allem den Wechsel auf das Modell und keine Rendite. */
  function yearChange(year, opt) {
    var cy = currentYear(), a, b;
    if (year === cy) { a = histUSD(jan1(cy)); b = D.spot.USD; }
    else { if (year === cy + 1) opt = Object.assign({}, opt, { pure: true }); a = priceUSD(year - 1, opt); b = priceUSD(year, opt); }
    return a > 0 ? (b / a - 1) * 100 : null;
  }
  function fair(year, cur) { return fairUSD(jan1(year)) * fx(cur); }
  function floorPrice(year, cur) { return fair(year, cur) * PL.floor; }
  function series(y0, y1, opt, cur) { var o = []; for (var y = y0; y <= y1; y++) o.push(price(y, opt, cur)); return o; }
  function nextCorrectionYear(fromYear) { for (var y = fromYear; y < fromYear + 4; y++) if (phase(y) === "Korrektur") return y; return fromYear; }
  function spot(cur) { return D.spot[cur || "EUR"]; }
  function fairToday(cur) { return fairUSD(todayDay()) * fx(cur); }

  /* Haltefrist für Bitcoin in Deutschland. I.hold === false rechnet ihren Wegfall nach dem Entwurf von September 2026: Gewinne aus Käufen nach HOLD.until
     kosten unabhängig von der Haltedauer HOLD.rate, ältere Käufe bleiben nach einem Jahr steuerfrei. → Steuersatz (0 bis 1) für einen Kauf im Jahr y, 0 = alte Regel */
  var HOLD = { until: 2026, rate: 26.375 };
  function holdTax(I, y) { return I.hold === false && y > HOLD.until ? HOLD.rate / 100 : 0; }

  BN.model = {
    HOLD: HOLD, holdTax: holdTax,
    PL: PL, FLOOR_DEFAULT: FLOOR_DEFAULT, setFloor: setFloor, floorTxt: floorTxt, D: D, setData: setData, fx: fx, spot: spot, currentYear: currentYear, todayDay: todayDay, ages: ages, birth: birth,
    daysSince: daysSince, jan1: jan1, fairUSD: fairUSD, histUSD: histUSD, phase: phase, PHASES: PHASES,
    priceUSD: priceUSD, price: price, perYear: perYear, yearChange: yearChange, startWeight: startWeight, todayGap: todayGap, fromTodayOn: fromTodayOn, fromTodayLocked: fromTodayLocked, lowLimit: lowLimit, ownFactor: ownFactor, OWN_DEFAULT: OWN_DEFAULT, fair: fair, floorPrice: floorPrice, fairToday: fairToday, series: series,
    crashFactor: crashFactor, floorCrash: floorCrash, nextCorrectionYear: nextCorrectionYear,
    MODELS: [{ id: "cycle", label: "4-Jahres-Zyklus" }, { id: "median", label: "Median (Power Law)" }, { id: "floor", label: "Unteres Band" }, { id: "own", label: "Eigene Rendite" }],
    label: function (id, own) {   // Name des Kursmodells für Texte, bei „Eigene Rendite“ samt Wert
      var x = this.MODELS.find(function (m) { return m.id === id; });
      return !x ? String(id) : id === "own" && own != null ? x.label + " (" + String(Math.round(own * 10) / 10).replace(".", ",").replace("-", "−") + "\u00a0% im Jahr)" : x.label;
    },
    TEMPLATES: {
      zyklus: { label: "Wie Zyklusmodell", custom: { factor: 1 } },
      vorsichtig: { label: "Vorsichtig", custom: { factor: 0.8, correction: "floor" } },
      tief: { label: "Tiefe Bärenmärkte", custom: { factor: 1, peakAdj: 0.3, correction: "drop", dropPct: 70 } },
      flach: { label: "Wachstum flacht ab", custom: { factor: 1, damping: 0.3 } }
    }
  };
  if (root.BN_SNAPSHOT) setData(root.BN_SNAPSHOT);
})(typeof window !== "undefined" ? window : globalThis);
