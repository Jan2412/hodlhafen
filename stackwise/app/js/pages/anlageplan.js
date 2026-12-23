/* „Mein Plan“: monatliche Aufteilung auf Töpfe, Fortschritt, Aufgaben und Notizen. Rechenlogik in core/anlageplan.js. */
(function (root) {
  var BN = root.BN = root.BN || {};
  if (!BN.page || typeof document === "undefined") return;
  var h = function () { return BN.ui.h.apply(null, arguments); };
  var CSS = [
    ".ap .grid input,.ap .grid select{width:100%;box-sizing:border-box;min-width:0}.ap textarea{width:100%;resize:vertical}.ap .fw{display:flex;align-items:center;gap:6px}.ap .fw input{flex:1;min-width:0}",
    ".ap-bar{display:block;height:6px;border-radius:3px;background:var(--line);overflow:hidden;margin-top:6px;max-width:320px}.ap-bar i{display:block;height:100%;background:var(--good)}",
    ".ap-r{display:grid;grid-template-columns:1fr 1fr 1fr auto;gap:8px;align-items:end;margin-top:8px}.ap-r .lnk{color:var(--bad)}.ap h3{margin:18px 0 0;font-size:16px}.ap-err{color:var(--bad);margin:4px 0 0}",
    "@media(max-width:600px){.ap-r{grid-template-columns:1fr 1fr}.ap-r .lnk{text-align:right}}",
    ".ap-line{display:flex;align-items:center;gap:12px;padding:10px 14px;border-top:1px solid var(--line)}.lst-gh+.ap-line,.ap-line:first-child{border-top:0}.ap-line .lst-nm{flex:1;min-width:0}",
    ".ap-t{display:flex;align-items:flex-start;border-top:1px solid var(--line)}.ap-t:first-child{border-top:0}.ap-t>label{padding:14px 0 14px 14px;cursor:pointer}.ap-t>label input{width:20px;height:20px;min-height:0;margin:0;display:block}.ap-t>.lst-row{flex:1;min-width:0;border-top:0}",
    ".ap-rv{padding:10px 0;border-top:1px solid var(--line)}.ap-rv:first-child{border-top:0}.ap-rv .ap-line{padding:0;border:0;align-items:flex-start}.ap-rv .lst-dot{margin-top:7px}.ap-in{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:8px 0 0 22px}.ap-in input{width:110px}.ap-in label{font-size:13px;color:var(--mut)}",
    ".ap small.late{color:var(--bad)}.ap-note{white-space:pre-wrap;overflow-wrap:anywhere;margin:0 0 10px}"
  ].join("\n");
  function injectCss() { if (document.getElementById("ap-css")) return; var s = document.createElement("style"); s.id = "ap-css"; s.textContent = CSS; document.head.appendChild(s); }
  var MON = ["Jan", "Feb", "März", "Apr", "Mai", "Juni", "Juli", "Aug", "Sep", "Okt", "Nov", "Dez"];
  function mTxt(m) { return MON[+m.slice(5, 7) - 1] + " " + m.slice(0, 4); }
  function dTxt(d) { return d.split("-").reverse().join("."); }
  function span(x) { return !x.to ? "ab " + mTxt(x.from) : x.to === x.from ? mTxt(x.from) : (x.from.slice(0, 4) === x.to.slice(0, 4) ? MON[+x.from.slice(5, 7) - 1] : mTxt(x.from)) + "–" + mTxt(x.to); }
  var COL = { anlegen: "teal", ruecklage: "blue", ausgabe: "violet", kredit: "debt" };
  var opened = null, picked = null;   // neu angelegter Eintrag; gewählter Zeitraum (sein erster Monat)

  function render(el) {
    injectCss(); el.classList.add("ap");
    var A = BN.anlageplan, V = BN.vermoegen, D = A.data(), confirmDel = null;
    var show = function (eur, dec) { return BN.fmt.money(eur * BN.model.fx(BN.state.cur) / BN.model.fx("EUR"), BN.state.cur, dec); };
    function save() { BN.store.set("anlageplan", D); draw(); }
    function saveVm(vm) { vm.edit = BN.ledger.uid("v"); BN.store.set("vermoegen", vm); draw(); }

    // Eingabe für obj[key]; def wie in BN.ui.input, dazu type 'month' und 'area'
    function fld(id, obj, key, def) {
      var inp, dom = "f-ap-" + id, set = function (v) { obj[key] = v; save(); };
      if (def.type === "month") inp = h("input", { type: "month", id: dom, value: obj[key] || "", onchange: function () { set(inp.value || null); } });
      else if (def.type === "area") inp = h("textarea", { id: dom, rows: def.rows || 5, onchange: function () { set(inp.value); } }, [obj[key] || ""]);
      else { var o = {}; o["ap-" + id] = obj[key]; inp = BN.ui.input(Object.assign({}, def, { id: "ap-" + id }), o, function (k, v) { set(v); }); }
      return h("div", { class: "fld" + (def.wide || def.type === "area" ? " wide" : "") }, [def.type === "check" ? null : h("label", { for: dom }, [def.label]), inp, def.help ? h("small", {}, [def.help]) : null]);
    }
    var eurDef = function (label, help) { return { type: "money", label: label, suffix: "€", min: 0, help: help }; };
    // Zeile zum Aufklappen mit „Entfernen“
    function row(key, x, body, onDel) {
      var del = confirmDel === key;
      var r = BN.ui.listRow(Object.assign({ key: "ap:" + key }, x, { body: body.concat([h("div", { class: "lst-act" }, [del ? h("button", { class: "lnk", onclick: function () { confirmDel = null; draw(); } }, ["Abbrechen"]) : null,
        h("button", { class: "lnk del", onclick: function () { if (!del) { confirmDel = key; draw(); return; } confirmDel = null; onDel(); } }, [del ? "Wirklich entfernen" : "Entfernen"])])]) }));
      if (opened === key) { opened = null; r.setAttribute("open", ""); setTimeout(function () { var i = r.querySelector(".lst-body input"); if (i) i.focus(); }, 0); }
      return r;
    }
    function adder(label, list, prefix, make) {
      return h("div", { class: "row" }, [h("button", { class: "btn", onclick: function () { var x = Object.assign({ id: BN.ledger.uid("a") }, make()); list.push(x); opened = prefix + x.id; save(); } }, [label])]);
    }
    function nextMonth() { return V.monthAdd(new Date().toISOString().slice(0, 7), 1); }
    // Beträge je Zeitraum, für Töpfe und Budget
    function rateRows(id, list, word) {
      var kids = list.map(function (r) {
        var k = id + "-" + r.id;
        return h("div", {}, [h("div", { class: "ap-r" }, [fld(k + "-a", r, "amount", eurDef(word + " im Monat")), fld(k + "-f", r, "from", { type: "month", label: "Von" }), fld(k + "-t", r, "to", { type: "month", label: "Bis (leer = offen)" }),
          h("button", { class: "lnk", "aria-label": "Zeitraum entfernen", onclick: function () { list.splice(list.indexOf(r), 1); save(); } }, ["Entfernen"])]),
          !r.from ? h("p", { class: "ap-err sm" }, ["Trag den ersten Monat ein, sonst zählt dieser Zeitraum nicht."]) : r.to && r.to < r.from ? h("p", { class: "ap-err sm" }, ["Das Ende liegt vor dem Beginn, dieser Zeitraum zählt nicht."]) : null]);
      });
      kids.push(h("button", { class: "lnk", onclick: function () {
        var last = list[list.length - 1], from = last && last.to ? V.monthAdd(last.to, 1) : nextMonth();
        if (last && !last.to && last.from && last.from >= from) from = V.monthAdd(last.from, 1);
        if (last && !last.to && last.from) last.to = V.monthAdd(from, -1);   // der offene Zeitraum endet, wo der neue beginnt
        list.push({ id: BN.ledger.uid("r"), from: from, to: null, amount: last ? +last.amount || 0 : 0 }); save();
      } }, [list.length ? "+ Betrag ab einem anderen Monat ändern" : "+ Betrag eintragen"]));
      return h("div", {}, kids);
    }

    function monthCard(T) {
      var ps = A.periods(D, T), card = h("section", { class: "card" }, [h("h2", {}, ["Was geht wohin?"])]);
      if (!ps.length) card.appendChild(h("p", { class: "mut sm" }, ["Sobald ein Topf einen Betrag hat, siehst du hier die Aufteilung für jeden Zeitraum."]));
      else {
        var p = ps.find(function (x) { return x.from === picked; }) || ps[0];
        if (ps.length > 1) card.appendChild(BN.ui.input({ id: "ap-per", type: "seg", label: "Zeitraum", options: ps.map(function (x) { return { v: x.from, l: span(x) }; }) }, { "ap-per": p.from }, function (k, v) { picked = v; draw(); }));
        var list = h("div", { class: "lst", style: "margin-top:12px" }, [BN.ui.listHead(ps.length > 1 ? "Jeden Monat" : "Jeden Monat " + span(p))]);
        p.rows.filter(function (r) { return r.amount > 0; }).forEach(function (r) {
          list.appendChild(h("div", { class: "ap-line" }, [h("span", { class: "lst-dot", style: "background:" + BN.ui.col(COL[r.pot.use]) }), h("span", { class: "lst-nm" }, [h("b", {}, [r.pot.name || "Topf"]), h("small", {}, [A.USES[r.pot.use]])]), h("span", { class: "lst-v" }, [show(r.amount)])]));
        });
        list.appendChild(h("div", { class: "lst-total" }, [h("span", {}, ["Zusammen im Monat"]), h("span", {}, [show(p.total)])]));
        card.appendChild(list);
        if (p.budget > 0) {
          var d = p.budget - p.total;
          card.appendChild(h("p", { class: d < -0.5 ? "c-bad" : "" }, [Math.abs(d) < 0.5 ? "Das passt genau zu deinem Budget von " + show(p.budget) + "." : d > 0 ? "Von deinem Budget von " + show(p.budget) + " bleiben " + show(d) + " im Monat übrig." : "Das sind " + show(-d) + " im Monat mehr als dein Budget von " + show(p.budget) + "."]));
        }
      }
      card.appendChild(h("details", { "data-k": "ap:budget" }, [h("summary", {}, [h("b", {}, ["Monatsbudget"]), h("span", { class: "mut" }, [D.budget.length ? "" : " (optional)"])]), h("p", { class: "mut sm" }, ["Was du im Monat zurücklegen kannst. Stackwise vergleicht es mit der Summe deiner Töpfe."]), rateRows("budget", D.budget, "Budget")]));
      return card;
    }

    /* Abgleich: geplant und wirklich eingezahlt, Monat für Monat. Abweichungen stehen neutral da, sie sind kein Fehler */
    function reviewRow(r, m, running) {
      var p = r.pot, sub = [], d = r.have == null ? 0 : r.have - r.plan, k = "f-ap-hand-" + p.id + "-" + m;
      if (r.have != null) {
        if (!(r.plan > 0)) { if (r.have > 0) sub.push("nicht eingeplant"); }
        else if (Math.abs(d) < 0.5) sub.push("wie geplant");
        else if (running && d < 0) sub.push("bisher");
        else sub.push(show(Math.abs(d)) + (d > 0 ? " mehr" : " weniger") + " als geplant");
        if (r.src === "hand") sub.push("von dir eingetragen");
        else if (r.src === "konto") sub.push("passt zum Kontostand vom " + dTxt(r.move.to));
        else if (r.auto > 0) sub.push((r.auto < r.have - 0.005 ? show(r.auto) + " davon" : "") + (r.auto < r.have - 0.005 ? " " : "") + "vom Sparplan eingetragen, " + (r.seen ? "von dir geprüft" : "bei der Bank noch nicht geprüft"));
        else if (r.src === "buchung") sub.push(r.have > 0 ? "laut deinen Buchungen" : "kein Kauf gebucht");
      } else sub.push(r.why === "offen" ? (running ? "Der Sparplan-Kauf ist noch nicht eingetragen" : "Der Sparplan-Kauf fehlt noch, meist weil kein Kurs abrufbar war") : r.why === "link" ? "Nicht verknüpft, Stackwise kennt die Einzahlung nicht" : r.why === "geteilt" ? "Mehrere Töpfe liegen im selben Posten, die Aufteilung kennt Stackwise nicht"
        : r.why === "buchung" ? "Kein Kauf gebucht" : "Einzahlung noch nicht bekannt");
      if (r.sold > 0) sub.push(show(r.sold) + " verkauft");
      var box = h("div", { class: "ap-rv" }, [h("div", { class: "ap-line" }, [h("span", { class: "lst-dot", style: "background:" + BN.ui.col(COL[p.use]) }), h("span", { class: "lst-nm" }, [h("b", {}, [p.name || "Topf"]), h("small", {}, [sub.join(" · ")])]),
        h("span", { class: "lst-v" }, [r.have == null ? "offen" : show(r.have), h("small", {}, ["geplant " + show(r.plan)])])])]);
      if (r.move && !r.move.sure && r.src !== "hand") box.appendChild(h("p", { class: "mut sm", style: "margin:6px 0 0 22px" }, ["Vom " + dTxt(r.move.from) + " bis " + dTxt(r.move.to) + " ist der Kontostand ohne Zinsen um " + show(Math.abs(r.move.amount)) + (r.move.amount < 0 ? " gesunken." : " gestiegen.")]));
      if (r.src === "hand" || (r.have == null && r.why !== "offen")) {
        var put = function (v) { if (v == null) delete p.hand[m]; else p.hand[m] = v; save(); };
        var inp = h("input", { id: k, inputmode: "decimal", value: r.src === "hand" ? (+p.hand[m]).toLocaleString("de-DE", { maximumFractionDigits: 2 }) : "", onchange: function () {
          var n = inp.value.trim() === "" ? null : BN.ui.parseNum(inp.value, "money"); if (n != null && !(n >= 0)) { BN.ui.toast("Trag einen Betrag ab 0 € ein."); return; } put(n); } });
        box.appendChild(h("div", { class: "ap-in" }, [h("label", { for: k }, ["Eingezahlt in €"]), inp, r.src === "hand" ? h("button", { class: "lnk", onclick: function () { put(null); } }, ["Angabe entfernen"]) : h("button", { class: "btn", onclick: function () { put(r.plan); } }, ["Wie geplant"])]));
      }
      return box;
    }
    function reviewCard(T, vm) {
      var start = A.planned(D), ms = A.reviewMonths(D, T); if (!start) return null;
      var card = h("section", { class: "card" }, [h("h2", {}, ["Monatlicher Abgleich"])]);
      if (!ms.length) { card.appendChild(h("p", { class: "mut sm" }, ["Dein Plan beginnt im " + mTxt(start) + ". Ab dann vergleicht Stackwise hier jeden Monat, was geplant war und was wirklich in die Töpfe ging."])); return card; }
      var all = ms.map(function (m) { return A.review(D, vm.items, m, T); }).filter(function (x) { return x.rows.length || x.extras.length; }).reverse(), past = all.filter(function (x) { return !x.running; });
      var sum = function (k) { return past.reduce(function (a, x) { return a + x[k]; }, 0); }, miss = sum("missing"), d = sum("have") - sum("known");
      if (past.length) card.appendChild(h("p", {}, [sum("known") > 0 || sum("have") > 0 ? "Bis Ende " + mTxt(past[0].m) + " sind " + show(sum("have")) + " in deine Töpfe gegangen, geplant waren " + show(sum("known")) + (Math.abs(d) < 0.5 ? "." : ". Das sind " + show(Math.abs(d)) + (d > 0 ? " mehr." : " weniger.")) : "",
        miss ? (sum("known") > 0 || sum("have") > 0 ? " Nicht mitgezählt: " : "Noch keine Summe möglich: ") + (miss === 1 ? "eine Einzahlung, die Stackwise nicht kennt." : miss + " Einzahlungen, die Stackwise nicht kennt.") : ""]));
      var line = function (x) {
        var same = x.rows.filter(function (r) { return r.plan > 0 && r.have != null && Math.abs(r.have - r.plan) < 0.5; }).length, n = x.rows.filter(function (r) { return r.plan > 0; }).length, sub = [];
        if (x.running) sub.push("läuft noch");
        if (n) sub.push(same + " von " + n + (n === 1 ? " Topf" : " Töpfen") + " wie geplant");
        if (x.missing && !x.running) sub.push(x.missing + " offen");
        if (x.check && !x.running) sub.push("Sparplan noch nicht geprüft");
        var body = x.rows.map(function (r) { return reviewRow(r, x.m, x.running); });
        x.extras.forEach(function (e) { body.push(h("p", { class: "sm" }, ["Beim Kredit „" + (e.loan.name || "Kredit") + "“ ist in diesem Monat eine Sondertilgung von " + show(e.amount) + " eingetragen. Ob sie überwiesen wurde, weiß Stackwise nicht."])); });
        if (x.check) body.push(h("div", { class: "row" }, [h("button", { class: "btn", onclick: function () { x.rows.forEach(function (r) { if (r.auto > 0) r.pot.seen[x.m] = r.auto; }); save(); } }, ["Sparplan-Käufe stimmen mit der Bank überein"])]),
          h("p", { class: "mut sm" }, ["Lief ein Kauf anders, ändere oder lösche ihn im ", h("a", { href: "#vermoegen" }, ["Gesamtvermögen"]), " beim ETF unter „Buchungen“."]));
        return BN.ui.listRow({ key: "ap:rv-" + x.m, title: mTxt(x.m), sub: sub.join(" · "), value: show(x.have), note: "von " + show(x.plan), body: body });
      };
      if (all.length) card.appendChild(h("div", { class: "lst" }, all.slice(0, 12).map(line).concat(all.length > 12 ? [BN.ui.listArchive("ap:rv-old", "Frühere Monate", all.length - 12 === 1 ? "1 Monat" : all.length - 12 + " Monate", all.slice(12).map(line))] : [])));
      card.appendChild(h("p", { class: "mut sm" }, ["Es zählt nur, was du einzahlst, ohne Kursgewinne und Zinsen. ETF-Käufe kommen aus den Buchungen im Gesamtvermögen, Einzahlungen auf Konten aus den Kontoständen, die du dort einträgst. Passt der Kontostand nicht eindeutig, fragt Stackwise hier nach."]));
      return card;
    }

    function potRow(p, T, vm) {
      var S = A.status(p, vm.items, T, V.toEur), it = S.it, now = T.toISOString().slice(0, 7), r = A.rate(p, now), nx = A.rates(p).find(function (x) { return x.from > now; }), k = "p-" + p.id, body = [], sub = [A.USES[p.use]], part = null;
      if (r > 0) sub.push(show(r) + " im Monat"); else if (nx) sub.push(show(+nx.amount) + " im Monat ab " + mTxt(nx.from));
      var goal = S.due ? S.due.amount : S.goal;
      if (goal > 0 && S.have != null) part = Math.min(1, S.have / goal);
      if (S.due) sub.push(show(S.due.amount) + " am " + dTxt(S.due.date)); else if (S.goal > 0) sub.push("Ziel " + show(S.goal));
      body.push(h("div", { class: "grid" }, [
        fld(k + "-name", p, "name", { type: "text", label: "Name" }),
        fld(k + "-use", p, "use", { type: "select", label: "Wofür?", options: Object.keys(A.USES).map(function (u) { return { v: u, l: A.USES[u] }; }) }),
        fld(k + "-item", p, "item", { type: "select", label: "Liegt in", options: [{ v: "", l: it && !p.item ? (it.name || "ETF") + " (über die ISIN)" : "noch nicht verknüpft" }].concat(vm.items.filter(function (x) { return x.type === "etf" || x.type === "konto"; }).map(function (x) { return { v: x.id, l: x.name || V.TYPES[x.type].label }; })), help: "Konto oder ETF aus dem Gesamtvermögen" }),
        fld(k + "-isin", p, "isin", { type: "text", label: "ISIN (optional)" }),
        p.use === "kredit" ? fld(k + "-loan", p, "loan", { type: "select", label: "Für welchen Kredit?", options: [{ v: "", l: S.loan && !p.loan ? S.loan.name || "Kredit" : "bitte wählen" }].concat(vm.items.filter(function (x) { return x.type === "kredit"; }).map(function (x) { return { v: x.id, l: x.name || "Kredit" }; })) })
          : fld(k + "-goal", p, "goal", eurDef("Ziel (optional)", "Im Ausblick endet das Sparen, wenn es erreicht ist."))]));
      body.push(h("h3", {}, ["Beträge"]), rateRows(k, p.rates, "Betrag"));
      var say = function (kids, cls) { body.push(h("p", { class: cls || "sm" }, [].concat(kids))); };
      // Fortschritt
      if (S.due) say(S.missing > 0.5 ? "Bis zur Sondertilgung am " + dTxt(S.due.date) + " kommen " + show((S.have || 0) + S.coming) + " zusammen, ohne Zinsen. Es fehlen noch " + show(S.missing) + "." : "Bis zur Sondertilgung am " + dTxt(S.due.date) + " kommen " + show((S.have || 0) + S.coming) + " zusammen, ohne Zinsen. Das reicht.");
      if (p.use === "kredit" && !S.loan) say(["Wähle den Kredit. Fehlt er, trag ihn im ", h("a", { href: "#vermoegen" }, ["Gesamtvermögen"]), " ein."]);
      if (S.loan && !S.due) say(["Beim Kredit „" + (S.loan.name || "Kredit") + "“ steht keine kommende Sondertilgung. Trag sie im ", h("a", { href: "#vermoegen" }, ["Gesamtvermögen"]), " beim Kredit ein, dann rechnet Stackwise hier damit."]);
      if (S.loan && S.due) {
        var last = S.loan.extras.reduce(function (a, x) { var d = (x.date || "").slice(0, 7), y = d; if (x.yearly && x.until) while (V.monthAdd(y, 12) <= x.until) y = V.monthAdd(y, 12); return +x.amount > 0 && y > a ? y : a; }, ""), q = BN.kredit.plan(S.loan, T).rows.find(function (x) { return x.m === last; });
        if (q) say("Nach der Sondertilgung im " + mTxt(last) + " sind noch " + show(q.bal) + " Restschuld offen, ohne Sondertilgungen wären es " + show(q.base) + ".");
      }
      if (p.use !== "kredit" && S.goal > 0) say(S.reach === now && S.have >= S.goal ? "Das Ziel ist erreicht." : S.reach ? "Mit diesen Beträgen ist das Ziel im " + mTxt(S.reach) + " erreicht, ohne Zinsen gerechnet." : "Mit diesen Beträgen wird das Ziel nicht erreicht.");
      // Verknüpfung
      if (!it) {
        var isin = String(p.isin || "").replace(/\s+/g, "").toUpperCase();
        if (/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(isin)) {
          say("Dieser ETF steht noch nicht im Gesamtvermögen.");
          body.push(h("button", { class: "btn", onclick: function () {
            var d = V.data(), n = { id: BN.ledger.uid("v"), type: "etf", name: p.name || "ETF", isin: isin, value: 0, date: T.toISOString().slice(0, 10) }; d.items.push(n); p.isin = isin; p.item = n.id; BN.store.set("anlageplan", D); saveVm(d); BN.ui.toast("ETF im Gesamtvermögen angelegt");
          } }, ["ETF im Gesamtvermögen anlegen"]));
        } else say(["Verknüpfe ein Konto oder einen ETF aus dem ", h("a", { href: "#vermoegen" }, ["Gesamtvermögen"]), ", dann siehst du hier den Fortschritt und der Ausblick rechnet mit."]);
      } else if (it.type === "etf" && A.first(p)) {
        if (A.inSync(p, it, T)) say("✓ Der Sparplan im Gesamtvermögen bucht dieselben Beträge.", "mut sm");
        else {
          say(it.plan ? "Der Sparplan im Gesamtvermögen bucht andere Beträge als dieser Topf." : "Im Gesamtvermögen gibt es für diesen ETF noch keinen Sparplan. Mit Sparplan trägt Stackwise die Käufe jeden Monat selbst ein.");
          body.push(h("button", { class: "btn", onclick: function () {
            var d = V.data(), x = d.items.find(function (y) { return y.id === it.id; }); if (!x) return;
            var n = A.savingsPlan(p, x.plan, T, BN.ledger.uid("v")); if (!n) { BN.ui.toast("Dieser Topf hat ab heute keinen Betrag mehr."); return; }
            x.plan = n; if (!x.date || x.date.length === 7) x.date = V.standDay(x, T);
            saveVm(d); BN.ui.toast("Sparplan übernommen");
          } }, ["Beträge in den Sparplan übernehmen"]));
          say("Gebucht wird am " + ((it.plan && it.plan.day) || 1) + ". des Monats. Den Tag änderst du im Gesamtvermögen beim ETF unter „Buchungen“.", "mut sm");
        }
      }
      body.push(h("div", { class: "grid" }, [fld(k + "-note", p, "note", { type: "area", rows: 2, label: "Notiz (optional)" })]));
      var x = row(k, { color: COL[p.use], title: p.name || "Neuer Topf", sub: sub.join(" · "), value: S.have != null ? show(S.have) : "" }, body, function () { D.pots = D.pots.filter(function (y) { return y !== p; }); save(); });
      if (part != null) x.querySelector(".lst-nm").appendChild(h("span", { class: "ap-bar", role: "img", "aria-label": Math.round(part * 100) + " Prozent des Ziels" }, [h("i", { style: "width:" + part * 100 + "%" })]));
      return x;
    }
    function potsCard(T, vm) {
      return h("section", { class: "card" }, [h("h2", {}, ["Deine Töpfe"]),
        h("p", { class: "mut sm" }, ["Tippe auf einen Topf, um ihn zu ändern. Stand, Sparplan und Sondertilgungen kommen aus dem Gesamtvermögen, du trägst sie nur dort ein."]),
        D.pots.length ? h("div", { class: "lst" }, D.pots.map(function (p) { return potRow(p, T, vm); })) : null,
        adder("+ Topf", D.pots, "p-", function () { return { name: "", use: "anlegen", item: "", isin: "", loan: "", goal: 0, note: "", rates: [] }; }),
        D.pots.length ? h("p", { class: "mut sm" }, ["FIRE-Rechner und Haushaltsplan zählen als ETF nur Töpfe zum langfristigen Anlegen. Geld für Sondertilgungen oder spätere Ausgaben lassen sie weg, einen Notgroschen im ETF zählen sie zu den Konten."]) : null]);
    }

    function taskRow(x, T) {
      var t = x.t, s = x.s, k = "t-" + t.id, when = s.done ? "erledigt" : !s.due ? "ohne Termin" : (s.over ? "überfällig seit " : s.now ? "diesen Monat, " : "") + mTxt(s.due);
      var c = h("input", { type: "checkbox", checked: s.done, "aria-label": (s.done ? "Wieder öffnen: " : "Erledigt: ") + (t.text || "Aufgabe"), onchange: function () {
        if (s.done) A.uncheck(t); else { A.check(t, T); var n = A.task(t, T); BN.ui.toast(n.done ? "Erledigt" : "Erledigt, nächstes Mal " + mTxt(n.due)); }
        save();
      } });
      var body = [h("div", { class: "grid" }, [fld(k + "-text", t, "text", { type: "text", label: "Aufgabe", wide: true }), fld(k + "-due", t, "due", { type: "month", label: t.yearly ? "Zum ersten Mal" : "Bis (optional)" }), t.yearly ? fld(k + "-until", t, "until", { type: "month", label: "Zuletzt (leer = immer)" }) : null,
        t.due ? fld(k + "-yearly", t, "yearly", { type: "check", label: "Jedes Jahr" }) : null, fld(k + "-note", t, "note", { type: "area", rows: 2, label: "Notiz (optional)" })])];
      if (t.yearly && t.done && t.due) body.push(h("p", { class: "sm" }, ["Zuletzt erledigt für " + mTxt(t.done) + ". ", h("button", { class: "lnk", onclick: function () { A.uncheck(t); save(); } }, ["Rückgängig"])]));
      var r = row(k, { title: t.text || "Neue Aufgabe", sub: when + (t.yearly && t.due ? " · jedes Jahr" : "") + (t.note ? " · " + t.note : "") }, body, function () { D.tasks = D.tasks.filter(function (y) { return y !== t; }); save(); });
      if (s.over) r.querySelector("small").className = "late";
      return h("div", { class: "ap-t" }, [h("label", {}, [c]), r]);
    }
    function tasksCard(T) {
      var all = A.tasks(D, T), open = all.filter(function (x) { return !x.s.done; }), fin = all.filter(function (x) { return x.s.done; });
      return h("section", { class: "card" }, [h("h2", {}, ["Aufgaben"]), open.length ? h("div", { class: "lst" }, open.map(function (x) { return taskRow(x, T); })) : h("p", { class: "mut sm" }, [fin.length ? "Alles erledigt." : "Zum Abhaken, einmalig oder jedes Jahr, zum Beispiel Verträge prüfen oder eine Sondertilgung überweisen."]),
        fin.length ? h("div", { class: "lst", style: "margin-top:12px" }, [BN.ui.listArchive("ap:done", "Erledigt", fin.length === 1 ? "1 Aufgabe" : fin.length + " Aufgaben", fin.map(function (x) { return taskRow(x, T); }))]) : null,
        adder("+ Aufgabe", D.tasks, "t-", function () { return { text: "", due: null, yearly: false, until: null, done: null, note: "" }; })]);
    }
    function notesCard() {
      return h("section", { class: "card" }, [h("h2", {}, ["Notizen"]), D.notes.length ? h("div", { class: "lst" }, D.notes.map(function (n) {
        var k = "n-" + n.id, lines = (n.text || "").split("\n").filter(Boolean);
        return row(k, { title: n.title || "Neue Notiz", sub: lines[0] ? lines[0].slice(0, 90) + (lines.length > 1 || lines[0].length > 90 ? " …" : "") : "noch leer" }, [n.text ? h("p", { class: "ap-note" }, [n.text]) : null,
          h("details", { "data-k": "ap:edit-" + n.id, open: !n.text }, [h("summary", {}, ["Bearbeiten"]), h("div", { class: "grid" }, [fld(k + "-title", n, "title", { type: "text", label: "Titel", wide: true }), fld(k + "-text", n, "text", { type: "area", rows: 7, label: "Text" })])])], function () { D.notes = D.notes.filter(function (y) { return y !== n; }); save(); });
      })) : h("p", { class: "mut sm" }, ["Regeln und Überlegungen, die du später wiederfinden willst, etwa in welcher Reihenfolge du bei einem Engpass vorgehst."]),
        adder("+ Notiz", D.notes, "n-", function () { return { title: "", text: "" }; })]);
    }
    function draw() {
      if (!el.isConnected) return;
      var T = new Date(), vm = V.data(), y = root.scrollY; el.innerHTML = "";
      el.appendChild(h("header", { class: "phead" }, [h("div", { class: "crumb" }, ["Mein Vermögen / Mein Plan"]), h("h1", {}, ["Mein Plan"]), h("p", { class: "lead" }, ["Wie viel jeden Monat in welchen Topf geht, wie weit du bist und was noch zu tun ist."])]));
      [monthCard(T), reviewCard(T, vm), potsCard(T, vm), tasksCard(T), notesCard()].forEach(function (x) { if (x) el.appendChild(x); });
      el.appendChild(h("p", { class: "disc" }, ["Rechenhilfe, keine Anlage-, Steuer- oder Rechtsberatung."]));
      root.scrollTo(0, y);
    }
    draw();
  }
  BN.page("anlageplan", { title: "Mein Plan", group: "Mein Vermögen", render: render });
})(typeof window !== "undefined" ? window : globalThis);
