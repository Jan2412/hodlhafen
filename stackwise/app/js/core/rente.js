/* Gesetzliche Renten und Krankenversicherung im Ruhestand, für FIRE-Rechner und Haushaltsplan. Reine Rechenlogik (ohne DOM).
   Alle Beträge pro Monat in heutiger Kaufkraft. partner: zweite Person mit eigenem Rentenalter (pensionAge2) und Beitrag (kv2). */
(function (root) {
  var BN = root.BN = root.BN || {};

  /* Freiwillig gesetzlich Versicherte 2027, Kranken- und Pflegeversicherung ohne Krankengeld: 14,0 % + 2,9 % (Durchschnitt) + 3,6 % (mit Kind),
     ohne Kinder 0,9 Punkte mehr. Mindestens auf 1.376,67 €, höchstens auf 6.375 € Einkünfte im Monat. Nur für Hinweis und Vorschlag, der Plan rechnet mit der Eingabe. */
  var GKV = { year: 2027, rate: 20.5, childless: 0.9, min: 1376.67, max: 6375, family: 590 };
  GKV.of = function (base, childless) { return Math.round(base * (GKV.rate + (childless ? GKV.childless : 0)) / 100); };

  /* Rente bei Ruhestand ab Jahr X, pro Monat in heutiger Kaufkraft vor Abzug. Eingetragen ist die Hochrechnung der Renteninformation, die Beiträge
     bis zum Rentenalter annimmt. Mit pensionCut zählt nur, was bis X zusammenkommt: der heute erreichte Anspruch (pensionHave) und davon,
     was bis zum Rentenalter noch dazukäme, der Anteil der Jahre bis X. Die Hochrechnung nimmt gleichbleibende Beiträge an, daher gleichmäßig. */
  var CAREER = 20;   // ohne eingetragenen Anspruch: Beiträge gleichmäßig ab diesem Alter
  function person(I, two) {
    var age = +(two && I.partnerAge != null ? I.partnerAge : I.age), full = +(two ? I.pension2 : I.pension1) || 0, at = +(two ? I.pensionAge2 : I.pensionAge1), own = +(two ? I.pensionHave2 : I.pensionHave1) || 0;
    var part = at > CAREER ? Math.max(0, Math.min(1, (age + 1 - CAREER) / (at - CAREER))) : 1;   // Stand Ende des laufenden Jahres
    return { age: age, full: full, at: at, have: own > 0 ? Math.min(own, full) : full * part };
  }
  function have(I, two) { return person(I, two).have; }
  function pension(I, X, two) {
    var p = person(I, two), left = p.at - p.age - 1, y = X - BN.model.currentYear() - 1;   // volle Jahre bis zur Rente und bis zum Ruhestand
    if (!I.pensionCut || y >= left) return p.full;
    return p.have + (p.full - p.have) * Math.max(0, y) / left;
  }

  // Jahresbeträge im Jahr y bei Ruhestand ab Jahr X: Renten nach Abzug (taxIncome) und Beiträge bis zum Rentenalter der jeweiligen Person
  function year(I, y, X) {
    var i = y - BN.model.currentYear(), defl = Math.pow(1 + (+I.inflation || 0) / 100, i), idx = I.pensionIndex ? defl : 1, k = 1 - (+I.taxIncome || 0) / 100;
    var r1 = +I.age + i >= I.pensionAge1, r2 = !!I.partner && +(I.partnerAge == null ? I.age : I.partnerAge) + i >= I.pensionAge2;
    return {
      p1: r1 ? 12 * pension(I, X, false) * idx * k : 0, p2: r2 ? 12 * pension(I, X, true) * idx * k : 0,
      kv: 12 * defl * ((r1 ? 0 : +I.kv1 || 0) + (I.partner && !r2 ? +I.kv2 || 0 : 0))
    };
  }
  // Erstes Jahr mit Rente je Person
  function start(I, two) { return BN.model.currentYear() + (two ? I.pensionAge2 - (I.partnerAge == null ? I.age : I.partnerAge) : I.pensionAge1 - I.age); }

  BN.rente = { GKV: GKV, CAREER: CAREER, have: have, pension: pension, year: year, start: start };
})(typeof window !== "undefined" ? window : globalThis);
