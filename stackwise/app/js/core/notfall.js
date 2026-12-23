/* Notfallordner – Logik ohne DOM: was Angehörige im Ernstfall wissen müssen, was noch fehlt, und der Ausdruck als PDF.
   Gespeichert unter „notfall“:
   { person: {name, birth, address}, letter, contacts: [{id, role, name, phone, note}], docs: {testament: {place, none}},
     assets: {postenId: {where, ref, place, note}}, wallets: {walletId: {device, backup, byHand, helper, note}},
     contracts: [{id, kind, name, ref, place}], digital: {pwmanager, email, phone, other}, amounts, checked: 'YYYY-MM-DD' }
   Geheimnisse (Seed-Wörter, private Schlüssel, PINs, Passwörter) gehören nie hinein, siehe secret(). */
(function (root) {
  var BN = root.BN = root.BN || {};
  var DOCS = [
    { k: "testament", l: "Testament oder Erbvertrag", must: true },
    { k: "vollmacht", l: "Vorsorgevollmacht", must: true },
    { k: "patient", l: "Patientenverfügung", must: true },
    { k: "betreuung", l: "Betreuungsverfügung" },
    { k: "bank", l: "Bankvollmachten" },
    { k: "urkunden", l: "Ausweise, Geburts- und Heiratsurkunde" },
    { k: "immobilie", l: "Unterlagen zur Immobilie" },
    { k: "steuer", l: "Steuerunterlagen" },
    { k: "fahrzeug", l: "Fahrzeugpapiere" }
  ];
  var ROLES = ["Vertrauensperson", "Familie", "Hilfe bei Bitcoin", "Hausarzt", "Notar oder Anwalt", "Steuerberatung", "Arbeitgeber", "Sonstige"];
  var CONTRACTS = ["Lebensversicherung", "Rente und Vorsorge", "Krankenkasse", "Haftpflicht", "Wohngebäude und Hausrat", "Kfz", "Miete", "Strom, Gas, Internet", "Handy", "Mitgliedschaft oder Abo", "Sonstiges"];
  var DIGITAL = [["pwmanager", "Wo sind deine Passwörter?", "Passwörter"], ["email", "Haupt-E-Mail-Adresse", "E-Mail"], ["phone", "Zugang zu Handy und PC", "Handy und Computer"], ["other", "Weitere wichtige Konten", "Weitere Konten"]];
  // Erklärung je Art der Wallet, geschrieben für Angehörige
  var KIND_HELP = {
    hardware: "Der Zugriff läuft über ein kleines Gerät mit PIN. Ist es verloren oder defekt, reichen die Wiederherstellungswörter (meist 12 oder 24).",
    exchange: "Diese Bitcoin verwahrt eine Börse. Wendet euch mit Sterbeurkunde und Erbnachweis an ihren Kundendienst. Wiederherstellungswörter gibt es hier nicht.",
    app: "Der Zugriff läuft über eine App auf dem Handy. Handy nicht zurücksetzen. Ist es verloren, reichen in der Regel die Wiederherstellungswörter.",
    lightning: "Lightning-Wallet auf dem Handy. Gerät nicht zurücksetzen und die App nicht löschen, bevor jemand mit Erfahrung geholfen hat.",
    other: "Holt euch Hilfe von jemandem, der sich mit Bitcoin auskennt und dem ihr vertraut."
  };
  var FIRST = [
    "Bitcoin und Depots nicht übereilt bewegen oder verkaufen. Fristen gibt es trotzdem: Ein Erbe lässt sich in Deutschland in der Regel nur sechs Wochen lang ausschlagen, wichtig bei Schulden. Lebensversicherungen sofort benachrichtigen.",
    "Nichts wegwerfen, zurücksetzen oder löschen: keine Geräte, USB-Sticks, Zettel, Metallplatten oder Handys.",
    "Wiederherstellungswörter (12 oder 24 englische Wörter) niemandem nennen, nicht fotografieren und auf keiner Webseite eintippen. Wer sie kennt, kann die Bitcoin sofort wegnehmen. Kein echter Kundendienst fragt danach.",
    "Zuerst die Personen unter „Wen ihr anrufen könnt“ um Hilfe bitten. Auf Hilfsangebote von Fremden nicht eingehen."
  ];

  function has(v) { return typeof v === "string" ? !!v.trim() : v != null && v !== false; }
  function clean(d) {   // fehlende Teile ergänzen, damit auch unvollständige Daten nie stören
    d = d && typeof d === "object" && !Array.isArray(d) ? d : {};
    var obj = function (v) { return v && typeof v === "object" && !Array.isArray(v) ? v : {}; }, arr = function (v) { return Array.isArray(v) ? v.filter(function (x) { return x && x.id; }) : []; };
    return Object.assign({}, d, { person: obj(d.person), docs: obj(d.docs), assets: obj(d.assets), wallets: obj(d.wallets), digital: obj(d.digital), contacts: arr(d.contacts), contracts: arr(d.contracts), amounts: !!d.amounts });
  }

  /* Sieht der Text nach einem Geheimnis aus? → Hinweis oder null. Fünf Seed-Wörter in Folge kommen in deutschem Text praktisch nicht vor. */
  var words = null;
  function secret(text) {
    var s = String(text || ""), run = 0;
    if (!words) { words = {}; (root.BN_BIP39 || []).forEach(function (w) { words[w] = 1; }); }
    if (s.toLowerCase().split(/[^a-zäöüß]+/).filter(Boolean).some(function (w) { run = words.hasOwnProperty(w) ? run + 1 : 0; return run >= 5; })) return "Das sieht nach Wiederherstellungswörtern (Seed) aus.";
    if (/[xyz]prv[1-9A-HJ-NP-Za-km-z]{50,}|\b[5KL][1-9A-HJ-NP-Za-km-z]{50,51}\b|\bnsec1[a-z0-9]{50,}|\b[0-9a-fA-F]{64}\b/.test(s)) return "Das sieht nach einem privaten Schlüssel aus.";
    if (/\bpin\b(\s*(ist|lautet|nummer|code))?\s*[:=]?\s*\d{4,8}\b/i.test(s)) return "Das sieht nach einer PIN aus.";
    var m = /(?:passwort|kennwort|password|passphrase|\bpw)\s*(?:ist|lautet|[:=])\s*(\S+)/i.exec(s);
    if (m && m[1].length >= 6 && /\d/.test(m[1]) && /\D/.test(m[1])) return "Das sieht nach einem Passwort aus.";
    return null;
  }

  // Wallets mit Bestand (oder mit Angaben im Ordner). Ohne Buchungen zählt der von Hand eingetragene Bestand
  function wallets(d, ws, balances, manualBtc) {
    var out = (ws || []).map(function (w) { return { id: w.id, name: w.name || "Wallet", kind: KIND_HELP[w.kind] ? w.kind : "other", btc: +(balances || {})[w.id] || 0 }; })
      .filter(function (w) { return w.btc > 1e-8 || filled(d.wallets[w.id]); });
    if (!out.length && manualBtc > 0) out.push({ id: "manuell", name: "Bitcoin-Bestand", kind: "other", btc: manualBtc });
    return out;
  }
  function filled(o) { return !!o && Object.keys(o).some(function (k) { return has(o[k]); }); }

  /* Was noch fehlt: [{sec, key, text}]. ctx = { items: Posten aus „Gesamtvermögen“, wallets: siehe oben, today: 'YYYY-MM-DD' } */
  function gaps(d, ctx) {
    var out = [], add = function (sec, key, text) { out.push({ sec: sec, key: key, text: text }); };
    if (!has(d.person.name)) add("person", null, "Dein Name");
    if (!d.contacts.some(function (c) { return has(c.name) && has(c.phone); })) add("contacts", null, "Eine Vertrauensperson mit Telefonnummer");
    ctx.wallets.forEach(function (w) {
      var x = d.wallets[w.id] || {}, miss = [];
      if (w.kind === "exchange") { if (!has(x.device)) miss.push("Wie der Zugang zur Börse gefunden wird"); }
      else { if (!has(x.device)) miss.push("Wo das Gerät liegt"); if (!has(x.backup) && !x.byHand) miss.push("wo die Wiederherstellungswörter liegen"); }
      if (miss.length) { var t = miss.join(" und "); add("wallets", w.id, w.name + ": " + t.charAt(0).toUpperCase() + t.slice(1)); }
    });
    (ctx.items || []).forEach(function (it) {
      var x = d.assets[it.id] || {}; if (!has(x.where) && !has(x.place)) add("assets", it.id, (it.name || "Posten ohne Namen") + ": " + (it.type === "immobilie" || it.type === "sonstiges" ? "Wo die Unterlagen liegen" : "Bei welcher Bank"));
    });
    DOCS.forEach(function (x) { var v = d.docs[x.k] || {}; if (x.must && !has(v.place) && !v.none) add("docs", x.k, x.l + ": Wo es liegt, oder dass es keins gibt"); });
    if (!has(d.digital.pwmanager)) add("digital", null, "Wo deine Passwörter verwaltet werden");
    return out;
  }
  // Zuletzt geprüft vor mehr als einem Jahr
  function stale(d, today) { return !!d.checked && (Date.parse(today) - Date.parse(d.checked)) / 864e5 > 365; }

  function dTxt(s) { return /^\d{4}-\d\d-\d\d$/.test(s || "") ? s.split("-").reverse().join(".") : s || ""; }
  /* Inhalt des Ordners für Vorschau und PDF: { title, stand, letter, first, sections: [{ title, note, rows: [{title, help, lines: [[Name, Text]]}] }] }
     Text null = Linie zum Ausfüllen von Hand. ctx zusätzlich: value(posten) und btc(wallet) → Text, types und kinds → Bezeichnungen */
  function report(d, ctx) {
    var S = [], name = (d.person.name || "").trim();
    var L = function (list) { return list.filter(function (l) { return l[1] === null || has(l[1]); }).map(function (l) { return [l[0], l[1] === null ? null : String(l[1]).trim()]; }); };
    var need = function (v) { return has(v) ? v : null; };
    S.push({ title: "Zur Person", rows: [{ title: "", lines: L([["Name", need(name)], ["Geburtsdatum", dTxt(d.person.birth)], ["Anschrift", d.person.address]]) }] });
    var cs = d.contacts.filter(function (c) { return has(c.name) || has(c.phone); });
    S.push({ title: "Wen ihr anrufen könnt", rows: cs.length ? cs.map(function (c) { return { title: (c.name || "").trim() || c.role, lines: L([["Rolle", has(c.name) ? c.role : ""], ["Telefon", need(c.phone)], ["Hinweis", c.note]]) }; })
      : [{ title: "", lines: [["Name", null], ["Telefon", null]] }] });
    if (ctx.wallets.length) S.push({ title: "Bitcoin", note: "Bitcoin liegen nicht bei einer Bank. Zugriff hat, wer das Gerät mit PIN oder die Wiederherstellungswörter besitzt. Gehen beide verloren, sind die Bitcoin für immer weg.",
      rows: ctx.wallets.map(function (w) {
        var x = d.wallets[w.id] || {}, ex = w.kind === "exchange";
        return { title: w.name, help: KIND_HELP[w.kind], lines: L([["Art", ctx.kinds[w.kind]], ["Bestand", d.amounts ? ctx.btc(w) : ""], [ex ? "Zugang" : "Gerät", need(x.device)], ["Wiederherstellung", ex ? "" : x.byHand ? null : need(x.backup)], ["Hilfe durch", x.helper], ["Hinweis", x.note]]) };
      }) });
    if ((ctx.items || []).length) S.push({ title: "Konten, Depots, Immobilien und Kredite", rows: ctx.items.map(function (it) {
      var x = d.assets[it.id] || {}, home = it.type === "immobilie" || it.type === "sonstiges";
      return { title: it.name || ctx.types[it.type].label, lines: L([["Art", ctx.types[it.type].label], ["Wert", d.amounts ? ctx.value(it) : ""], ["ISIN", it.type === "etf" ? it.isin : ""], [home ? "Ansprechpartner" : "Bank", home ? x.where : need(x.where)], ["Nummer", x.ref], ["Unterlagen", home ? need(x.place) : x.place], ["Hinweis", x.note]]) };
    }) });
    var ds = DOCS.filter(function (x) { var v = d.docs[x.k] || {}; return x.must || has(v.place) || v.none; });
    S.push({ title: "Wichtige Dokumente", rows: [{ title: "", lines: ds.map(function (x) { var v = d.docs[x.k] || {}; return [x.l, v.none ? "Gibt es nicht." : has(v.place) ? v.place.trim() : null]; }) }] });
    var vs = d.contracts.filter(function (c) { return has(c.name) || has(c.ref) || has(c.place); });
    if (vs.length) S.push({ title: "Versicherungen und Verträge", rows: vs.map(function (c) { return { title: (c.name || "").trim() || c.kind, lines: L([["Art", has(c.name) ? c.kind : ""], ["Nummer", c.ref], ["Unterlagen", c.place]]) }; }) });
    S.push({ title: "Digitale Konten", rows: [{ title: "", lines: L(DIGITAL.map(function (x, i) { return [x[2], i === 0 ? need(d.digital[x[0]]) : d.digital[x[0]]]; })) }] });
    return { title: "Notfallordner" + (name ? " von " + name : ""), stand: dTxt(ctx.today), checked: dTxt(d.checked), letter: (d.letter || "").trim(), first: FIRST, amounts: d.amounts, sections: S };
  }

  // PDF aus report(): A4, Bezeichnungen links, Angaben rechts, zusammengehörige Zeilen bleiben auf einer Seite
  function pdf(r) {
    var P = BN.pdf.doc(), X = 56, R = P.W - 56, BOT = P.H - 62, y = 0, C2 = X + 138, ink = [0.13, 0.13, 0.13], mut = [0.42, 0.42, 0.42], acc = [0.72, 0.36, 0];
    var next = function () { P.page(); y = 60; }, room = function (h) { if (y + h > BOT) next(); };
    var para = function (s, x, size, color, bold) { P.wrap(s, size, R - x, bold).forEach(function (l) { room(size * 1.4); y += size * 1.4; P.text(x, y, l, size, bold, color); }); };
    next();
    P.wrap(r.title, 24, R - X, true).forEach(function (l) { y += 29; P.text(X, y, l, 24, true, ink); });
    y += 20; P.text(X, y, "Stand " + r.stand + (r.checked ? " · zuletzt geprüft am " + r.checked : ""), 10.5, false, mut); y += 12; P.line(X, y, R, 1.5, acc); y += 6;
    if (r.letter) { y += 6; para(r.letter, X, 11.5, ink); y += 8; }
    var head = function (t, keep) { room(44 + (keep || 0)); y += 32; P.text(X, y, t, 15, true, acc); y += 7; P.line(X, y, R, 0.6, [0.8, 0.8, 0.8]); y += 4; };
    head("Das Wichtigste zuerst", 40);
    r.first.forEach(function (t, i) { var ls = P.wrap(t, 11, R - X - 20); room(ls.length * 15.4 + 4); ls.forEach(function (l, k) { y += 15.4; if (!k) P.text(X, y, (i + 1) + ".", 11, true, acc); P.text(X + 20, y, l, 11, false, ink); }); y += 4; });
    r.sections.forEach(function (s) {
      var first = true;
      var measure = function (row) { return (row.title ? 22 : 4) + (row.help ? P.wrap(row.help, 9.5, R - X).length * 13.3 + 2 : 0) + row.lines.reduce(function (a, l) { return a + lineH(l); }, 0); };
      var lineH = function (l) { return l[1] === null ? 24 : Math.max(P.wrap(l[1], 10.5, R - C2).length, P.wrap(l[0], 10.5, C2 - X - 10).length) * 14.7 + 2; };
      var note = s.note ? P.wrap(s.note, 10, R - X).length * 14 + 2 : 0;
      s.rows.forEach(function (row) {
        var hgt = Math.min(measure(row), BOT - 140);
        if (first) { head(s.title, note + hgt); if (s.note) { para(s.note, X, 10, mut); y += 2; } first = false; } else room(hgt);
        if (row.title) { y += 20; P.wrap(row.title, 12, R - X, true).forEach(function (l, i) { if (i) y += 15; P.text(X, y, l, 12, true, ink); }); y += 2; } else y += 4;
        if (row.help) { para(row.help, X, 9.5, mut); y += 2; }
        row.lines.forEach(function (l) {
          var ls = P.wrap(l[0], 10.5, C2 - X - 10);
          if (l[1] === null) { room(24); y += 19; P.text(X, y, ls[0], 10.5, false, mut); ls.slice(1).forEach(function (t, i) { P.text(X, y + (i + 1) * 13, t, 10.5, false, mut); }); P.line(C2, y + 2, R, 0.6, [0.55, 0.55, 0.55]); y += 5 + (ls.length - 1) * 13; return; }
          var vs = P.wrap(l[1], 10.5, R - C2), n = Math.max(ls.length, vs.length); room(Math.min(n, 3) * 14.7);
          for (var i = 0; i < n; i++) { room(14.7); y += 14.7; if (ls[i]) P.text(X, y, ls[i], 10.5, false, mut); if (vs[i]) P.text(C2, y, vs[i], 10.5, false, ink); }
          y += 2;
        });
      });
    });
    for (var i = 0, n = P.count(); i < n; i++) {
      P.go(i); P.line(X, P.H - 44, R, 0.5, [0.8, 0.8, 0.8]);
      P.text(X, P.H - 31, "Vertraulich, bitte sicher aufbewahren.", 8.5, false, mut);
      var t = "Stand " + r.stand + " · Seite " + (i + 1) + " von " + n; P.text(R - P.width(t, 8.5), P.H - 31, t, 8.5, false, mut);
    }
    return P.build(r.title);
  }
  // „Ergänzen“ aus einer Sicherung: Vorhandenes bleibt, Fehlendes kommt dazu
  function merge(own, add) {
    var a = clean(own), b = clean(add), out = Object.assign({}, b, a);
    ["person", "docs", "digital", "assets", "wallets"].forEach(function (k) {
      out[k] = Object.assign({}, a[k]);
      Object.keys(b[k]).forEach(function (x) { if (!has(out[k][x]) || (typeof out[k][x] === "object" && !filled(out[k][x]))) out[k][x] = b[k][x]; });
    });
    ["contacts", "contracts"].forEach(function (k) { var ids = {}; a[k].forEach(function (x) { ids[x.id] = 1; }); out[k] = a[k].concat(b[k].filter(function (x) { return !ids[x.id]; })); });
    if (!has(a.letter)) out.letter = b.letter;
    return out;
  }
  BN.notfall = { DOCS: DOCS, ROLES: ROLES, CONTRACTS: CONTRACTS, DIGITAL: DIGITAL, clean: clean, secret: secret, wallets: wallets, gaps: gaps, stale: stale, report: report, pdf: pdf, merge: merge, dTxt: dTxt };
})(typeof window !== "undefined" ? window : globalThis);
