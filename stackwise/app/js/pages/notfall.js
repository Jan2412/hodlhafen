/* Notfallordner: Angaben für Angehörige, Vorschau und PDF. */
(function (root) {
  var BN = root.BN = root.BN || {};
  if (!BN.page || typeof document === "undefined") return;
  var h = function () { return BN.ui.h.apply(null, arguments); };
  var CSS = [
    ".nf textarea{width:100%;resize:vertical}.nf .grid input,.nf .grid select{width:100%}",
    ".nf .lst-row small.miss{color:var(--warn)}.nf-err{color:var(--bad)!important}",
    ".nf-rep h3{border-bottom:1px solid var(--line);padding-bottom:4px;margin:24px 0 8px}.nf-rep h4{margin:16px 0 4px;font-size:16px}.nf-rep ol{padding-left:22px;margin:0}.nf-rep li{margin:4px 0}",
    ".nf-rep dl{display:grid;grid-template-columns:minmax(110px,24%) minmax(0,1fr);gap:4px 16px;margin:0}.nf-rep dt{color:var(--mut)}.nf-rep dd{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}.nf-rep dd.blank{border-bottom:1px solid var(--mut);min-height:1.6em}.nf-letter{white-space:pre-wrap}"
  ].join("\n");
  function injectCss() { if (document.getElementById("nf-css")) return; var s = document.createElement("style"); s.id = "nf-css"; s.textContent = CSS; document.head.appendChild(s); }
  var opened = null;   // neu angelegter Eintrag, der nach dem Zeichnen offen ist

  function render(el) {
    injectCss();
    var N = BN.notfall, V = BN.vermoegen, F = BN.fmt, D = N.clean(BN.store.get("notfall", null)), confirmDel = null;
    function save() { BN.store.set("notfall", D); draw(); }
    function context() {
      var vm = V.data(), txs = BN.ledger.store.txs(), c = BN.state.cur, order = Object.keys(V.TYPES), today = new Date();
      var money = function (eur) { return F.money(eur * BN.model.fx(c) / BN.model.fx("EUR"), c); };
      return {
        items: vm.items.filter(function (x) { return V.TYPES[x.type]; }).sort(function (a, b) { return order.indexOf(a.type) - order.indexOf(b.type); }),
        wallets: N.wallets(D, txs.length ? BN.store.get("wallets", []) : [], txs.length ? BN.ledger.compute(txs).balances : {}, txs.length ? 0 : +vm.btcManual || 0),
        types: V.TYPES, kinds: BN.ledger.KINDS, today: new Date(today - today.getTimezoneOffset() * 6e4).toISOString().slice(0, 10),
        value: function (it) { var v = V.value(it, today, V.toEur); return (it.type === "kredit" ? "Restschuld " : "") + money(isFinite(v) ? v : +it.value || 0); },
        btc: function (w) { return F.btc(w.btc, 8).replace(/(,\d*?)0+ BTC$/, "$1 BTC").replace(", BTC", " BTC") + ", heute " + F.money(w.btc * BN.model.spot(c), c); }
      };
    }

    /* Eingabefeld für obj[key]. Sieht der Text nach einem Geheimnis aus, wird er nicht gespeichert, sondern verworfen. */
    function fld(id, label, obj, key, o) {
      o = o || {};
      var err = h("small", { class: "nf-err", role: "alert" }), attrs = { id: "nf-" + id, value: obj[key] || "", type: o.type, placeholder: o.ph, autocomplete: "off", rows: o.rows, disabled: o.disabled,
        onchange: function () {
          var bad = N.secret(inp.value);
          if (bad) { inp.value = obj[key] || ""; err.textContent = bad + " Es wurde nicht gespeichert. Trag nur ein, wo es liegt."; inp.focus(); return; }
          obj[key] = inp.value; save();
        } };
      var inp = o.options ? h("select", { id: "nf-" + id, onchange: function () { obj[key] = inp.value; save(); } }, o.options.map(function (x) { return h("option", { value: x, selected: x === obj[key] }, [x]); }))
        : h(o.rows ? "textarea" : "input", attrs, o.rows ? [obj[key] || ""] : null);
      return h("div", { class: "fld" + (o.wide || o.rows ? " wide" : "") }, [h("label", { for: "nf-" + id }, [label]), inp, o.help ? h("small", {}, [o.help]) : null, err]);
    }
    function chk(id, label, obj, key) { var c = h("input", { type: "checkbox", id: "nf-" + id, checked: !!obj[key], onchange: function () { obj[key] = c.checked; save(); } }); return h("label", { class: "chk" }, [c, " " + label]); }
    function sub(map, id) { return map[id] || (map[id] = {}); }   // wird erst mit dem nächsten Speichern fest angelegt
    // Zeile zum Aufklappen; miss = es fehlt noch etwas
    function row(key, color, title, info, miss, body, onDel) {
      var del = confirmDel === key;
      var r = BN.ui.listRow({ key: "nf:" + key, color: color, title: title, sub: info || " ", body: body.concat(onDel ? [h("div", { class: "lst-act" }, [del ? h("button", { class: "lnk", onclick: function () { confirmDel = null; draw(); } }, ["Abbrechen"]) : null,
        h("button", { class: "lnk del", onclick: function () { if (!del) { confirmDel = key; draw(); return; } confirmDel = null; onDel(); } }, [del ? "Wirklich entfernen" : "Entfernen"])])] : []) });
      if (miss) r.querySelector("small").className = "miss";
      r.id = "nf-row-" + key;
      if (opened === key) { opened = null; r.setAttribute("open", ""); }
      return r;
    }
    function card(id, title, text, kids) { return h("section", { class: "card", id: "nf-sec-" + id }, [h("h2", {}, [title]), text ? h("p", { class: "mut sm" }, [].concat(text)) : null].concat(kids)); }
    function adder(list, prefix, make, label) {
      return h("div", { class: "row" }, [h("button", { class: "btn", onclick: function () { var x = Object.assign({ id: BN.ledger.uid("n") }, make); list.push(x); opened = prefix + x.id; save(); var i = document.getElementById("nf-" + prefix + x.id + "-name"); if (i) i.focus(); } }, [label])]);
    }
    function jump(g) {
      var r = g.key && document.getElementById("nf-row-" + { wallets: "w-", assets: "a-", docs: "d-" }[g.sec] + g.key), t = r || document.getElementById("nf-sec-" + g.sec);
      if (r) r.setAttribute("open", "");
      if (!t) return;
      t.scrollIntoView({ block: "center" }); var i = t.querySelector(".lst-body input") && r ? r.querySelector(".lst-body input") : t.querySelector("input,textarea,.btn"); if (i) i.focus({ preventScroll: true });
    }
    function savePdf() {
      try { BN.ui.download("notfallordner-" + context().today + ".pdf", N.pdf(N.report(D, context())), "application/pdf"); }
      catch (e) { console.error(e); BN.ui.toast("PDF konnte nicht erstellt werden: " + e.message); }
    }
    function preview() {
      var r = N.report(D, context());
      BN.ui.modal(r.title, h("div", { class: "nf-rep" }, [h("p", { class: "mut" }, ["Stand " + r.stand + (r.checked ? " · zuletzt geprüft am " + r.checked : "")]), r.letter ? h("p", { class: "nf-letter" }, [r.letter]) : null,
        h("h3", {}, ["Das Wichtigste zuerst"]), h("ol", {}, r.first.map(function (t) { return h("li", {}, [t]); }))].concat(r.sections.map(function (s) {
          return h("section", {}, [h("h3", {}, [s.title]), s.note ? h("p", { class: "mut sm" }, [s.note]) : null].concat(s.rows.map(function (x) {
            return h("div", {}, [x.title ? h("h4", {}, [x.title]) : null, x.help ? h("p", { class: "mut sm", style: "margin:0 0 6px" }, [x.help]) : null,
              h("dl", {}, x.lines.reduce(function (a, l) { return a.concat([h("dt", {}, [l[0]]), l[1] === null ? h("dd", { class: "blank", "aria-label": "von Hand ausfüllen" }) : h("dd", {}, [l[1]])]); }, []))]);
          })));
        }))), { wide: true, buttons: [h("button", { class: "btn pri", onclick: savePdf }, ["Als PDF speichern"])] });
    }

    function draw() {
      if (!el.isConnected) return;
      var X = context(), gaps = N.gaps(D, X), old = N.stale(D, X.today), missing = {}; gaps.forEach(function (g) { missing[g.sec + g.key] = 1; });
      el.innerHTML = ""; el.classList.add("nf");
      var add = function (e) { el.appendChild(e); };
      add(h("header", { class: "phead" }, [h("div", { class: "crumb" }, ["Mein Vermögen / Notfallordner"]), h("h1", {}, ["Notfallordner"]),
        h("p", { class: "lead" }, ["Damit deine Angehörigen im Ernstfall wissen, was es gibt, wo es liegt und wen sie fragen können."]),
        h("div", { class: "row" }, [h("button", { class: "btn pri", onclick: savePdf }, ["Als PDF speichern"]), h("button", { class: "btn", onclick: preview }, ["Vorschau"])])]));
      add(h("p", { class: "note" }, [h("b", {}, ["Trag hier nie Seed-Wörter, Passwörter oder PINs ein."]), " Schreib nur auf, wo sie liegen. Der Ordner wird unverschlüsselt gespeichert, auch in der Home-Assistant-Sicherung und im PDF."]));

      add(h("section", { class: "card" }, [h("h2", {}, [gaps.length ? "Noch offen (" + gaps.length + ")" : "Alles Wichtige ist eingetragen"]),
        h("p", { class: "mut sm" }, [(gaps.length ? "Du kannst das PDF jederzeit speichern. Für fehlende Angaben stehen darin Linien zum Ausfüllen von Hand. " : "Druck den Ordner aus und sag einer Vertrauensperson, wo er liegt. ") +
          (D.checked ? "Zuletzt geprüft am " + N.dTxt(D.checked) + "." + (old ? " Das ist über ein Jahr her, schau ihn bitte noch einmal durch." : "") : "")]),
        gaps.length ? h("div", { class: "lst" }, gaps.map(function (g) { return BN.ui.listRow({ title: g.text, color: "warn", onclick: function () { jump(g); } }); })) : null,
        h("div", { class: "row" }, [h("button", { class: "btn", onclick: function () { D.checked = X.today; save(); BN.ui.toast("Als geprüft vermerkt"); } }, ["Heute geprüft"])]),
        chk("amounts", "Beträge und Bitcoin-Bestand ins PDF schreiben", D, "amounts"),
        h("p", { class: "mut sm" }, ["Ohne Beträge verrät der Ausdruck weniger, falls ihn jemand Fremdes findet. Deine Angehörigen finden trotzdem alles."])]));

      add(card("person", "Zur Person", null, [h("div", { class: "grid" }, [fld("p-name", "Name", D.person, "name"), fld("p-birth", "Geburtsdatum", D.person, "birth", { type: "date" }), fld("p-address", "Anschrift", D.person, "address"),
        fld("letter", "Persönliche Worte (optional)", D, "letter", { rows: 4, help: "Steht im PDF ganz oben." })])]));

      add(card("contacts", "Wen deine Angehörigen anrufen können", "Mindestens eine Vertrauensperson, am besten auch jemand, der sich mit Bitcoin auskennt.", [
        D.contacts.length ? h("div", { class: "lst" }, D.contacts.map(function (c) {
          var k = "c-" + c.id, miss = !(c.name && c.phone);
          return row(k, "blue", c.name || "Neuer Kontakt", c.role + (c.phone ? " · " + c.phone : " · Telefon fehlt"), miss, [h("div", { class: "grid" }, [fld(k + "-name", "Name", c, "name"), fld(k + "-role", "Rolle", c, "role", { options: N.ROLES }), fld(k + "-phone", "Telefon", c, "phone", { type: "tel" }), fld(k + "-note", "Hinweis (optional)", c, "note")])],
            function () { D.contacts = D.contacts.filter(function (x) { return x !== c; }); save(); });
        })) : null, adder(D.contacts, "c-", { role: N.ROLES[0], name: "", phone: "", note: "" }, "+ Kontakt")]));

      add(card("wallets", "Bitcoin", X.wallets.length ? ["Die Wallets kommen aus „Bitcoin-Käufe“. Gerät und Wiederherstellungswörter sollten nicht am selben Ort liegen."] : ["Noch keine Bitcoin eingetragen. Sobald in „", h("a", { href: "#kaeufe" }, ["Bitcoin-Käufe"]), "“ etwas steht, erscheinen deine Wallets hier."], [
        X.wallets.length ? h("div", { class: "lst" }, X.wallets.map(function (w) {
          var x = sub(D.wallets, w.id), k = "w-" + w.id, ex = w.kind === "exchange", miss = missing["wallets" + w.id];
          return row(k, "btc", w.name, X.kinds[w.kind] + " · " + (miss ? "Angaben fehlen noch" : "eingetragen"), miss, [h("div", { class: "grid" }, [
            fld(k + "-device", ex ? "Wo stehen die Zugangsdaten?" : "Wo liegt das Gerät?", x, "device", { ph: ex ? "z. B. im Passwortmanager" : "z. B. Schreibtisch, oberste Schublade" }),
            ex ? null : fld(k + "-backup", "Wo liegen die Wiederherstellungswörter?", x, "backup", { ph: "nur der Ort, nie die Wörter", disabled: x.byHand }),
            fld(k + "-helper", "Wer kann dabei helfen? (optional)", x, "helper"), fld(k + "-note", "Hinweis (optional)", x, "note", { help: ex ? null : "z. B. dass es eine zusätzliche Passphrase gibt, aber nicht welche" })]),
            ex ? null : chk(k + "-byHand", "Ort der Wörter hier nicht speichern, sondern auf dem Ausdruck von Hand eintragen", x, "byHand")]);
        })) : null]));

      add(card("assets", "Konten, Depots, Immobilien und Kredite", X.items.length ? "Die Posten kommen aus „Gesamtvermögen“." : ["Noch nichts eingetragen. Posten aus „", h("a", { href: "#vermoegen" }, ["Gesamtvermögen"]), "“ erscheinen hier von selbst."], [
        X.items.length ? h("div", { class: "lst" }, X.items.map(function (it) {
          var x = sub(D.assets, it.id), k = "a-" + it.id, home = it.type === "immobilie" || it.type === "sonstiges", miss = missing["assets" + it.id];
          return row(k, { konto: "blue", etf: "teal", immobilie: "violet", kredit: "debt" }[it.type] || "grey", it.name || V.TYPES[it.type].label, V.TYPES[it.type].label + " · " + (x.where || x.place || "Angaben fehlen noch"), miss, [h("div", { class: "grid" }, [
            fld(k + "-where", home ? "Ansprechpartner (optional)" : "Bank oder Broker", x, "where"), fld(k + "-ref", home ? "Nummer (optional)" : "IBAN oder Nummer (optional)", x, "ref"),
            fld(k + "-place", "Wo liegen die Unterlagen?", x, "place"), fld(k + "-note", "Hinweis (optional)", x, "note")])]);
        })) : null]));

      add(card("docs", "Wichtige Dokumente", "Schreib auf, wo das Original liegt. Hak „Gibt es nicht“ an, dann sucht niemand vergeblich.", [h("div", { class: "lst" }, N.DOCS.map(function (x) {
        var v = sub(D.docs, x.k), k = "d-" + x.k, miss = missing["docs" + x.k];
        return row(k, "grey", x.l, v.none ? "Gibt es nicht" : v.place || (x.must ? "Ort fehlt noch" : "Nicht eingetragen"), miss, [h("div", { class: "grid" }, [fld(k + "-place", "Wo liegt es?", v, "place", { wide: true, disabled: v.none })]), chk(k + "-none", "Gibt es nicht", v, "none")]);
      }))]));

      add(card("contracts", "Versicherungen und Verträge", "Vor allem, was deinen Angehörigen zusteht oder was sie kündigen müssen.", [
        D.contracts.length ? h("div", { class: "lst" }, D.contracts.map(function (c) {
          var k = "v-" + c.id;
          return row(k, "teal", c.name || "Neuer Vertrag", c.kind + (c.place ? " · " + c.place : ""), false, [h("div", { class: "grid" }, [fld(k + "-name", "Anbieter", c, "name"), fld(k + "-kind", "Art", c, "kind", { options: N.CONTRACTS }), fld(k + "-ref", "Vertragsnummer (optional)", c, "ref"), fld(k + "-place", "Wo liegen die Unterlagen?", c, "place")])],
            function () { D.contracts = D.contracts.filter(function (x) { return x !== c; }); save(); });
        })) : null, adder(D.contracts, "v-", { kind: N.CONTRACTS[0], name: "", ref: "", place: "" }, "+ Vertrag")]));

      add(card("digital", "Digitale Konten", "Nur Orte und Namen, keine Zugangsdaten.", [h("div", { class: "grid" }, N.DIGITAL.map(function (x) { return fld("g-" + x[0], x[1], D.digital, x[0], x[0] === "pwmanager" ? { ph: "z. B. Notfallzugang im Tresor" } : null); }))]));
      add(h("p", { class: "disc" }, ["Der Ordner ersetzt kein Testament und keine Vollmacht. Keine Rechtsberatung."]));
    }
    draw();
  }
  BN.page("notfall", { title: "Notfallordner", group: "Mein Vermögen", render: render });
})(typeof window !== "undefined" ? window : globalThis);
