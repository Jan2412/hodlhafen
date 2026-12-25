/* „Passenden Rechner finden“: wenige Fragen → passender Rechner mit vorausgefüllten Werten */
(function () {
  var h = function () { return BN.ui.h.apply(null, arguments); };
  var GOALS = [
    { v: "dca", l: "Regelmäßig Bitcoin kaufen", d: "Du sparst monatlich und willst sehen, was daraus werden kann." },
    { v: "fire", l: "Früher aufhören zu arbeiten", d: "Ab wann reicht dein Bitcoin, um nicht mehr arbeiten zu müssen?" },
    { v: "entnahme", l: "Von meinem Bitcoin leben", d: "Du willst entnehmen und wissen, wie lange es reicht." },
    { v: "bbd", l: "Leben, ohne zu verkaufen", d: "Kredite gegen Bitcoin statt Verkäufe – mit Blick auf den LTV." },
    { v: "haushalt", l: "Unseren Ruhestand planen", d: "Bitcoin zusammen mit Rente, ETF und Partner." }
  ];
  // Antworten → mögliche Feldnamen im Zielrechner (es werden nur vorhandene übernommen)
  var MAP = {
    birthYear: ["birthYear"], btc: ["btc", "btcStart", "startBtc", "holding"], monthly: ["monthly", "rate", "saveRate", "btcSave", "savings", "sparrate", "monthlySavings", "btcMonthly"],
    need: ["need", "annualNeed", "needNet", "income", "spend"], needMonthly: ["needMonthly", "monthlyNeed", "retireNeedMonthly"]
  };
  BN.page("assistent", {
    title: "Passenden Rechner finden", group: "Rechner",
    render: function (el) {
      var A = BN.store.get("assist", { step: 0, goal: null, btc: 0.5, monthly: 200, need: 3000 }), cy = BN.model.currentYear(), mine = BN.holding.values().btc;
      if (A.birthYear == null) A.birthYear = A.age != null ? 2026 - A.age : cy - 40;   // bis 1.38.0 war das Alter gespeichert, eingetragen 2026
      delete A.age;
      if (mine > 0 && A.btc === 0.5) A.btc = mine;   // eigener Bestand statt Beispielwert
      function save() { BN.store.set("assist", A); }
      function draw() {
        el.innerHTML = "";
        el.appendChild(h("header", { class: "phead" }, [h("div", { class: "crumb" }, ["Rechner / Passenden Rechner finden"]), h("h1", {}, ["Passenden Rechner finden"]), h("p", { class: "lead" }, ["Vier kurze Fragen, dann öffnet sich der passende Rechner – schon ausgefüllt."])]));
        var card = h("section", { class: "card" }); el.appendChild(card);
        card.appendChild(h("p", { class: "mut sm" }, ["Schritt " + (A.step + 1) + " von 4"]));
        var nextBtn = function (txt) { return h("button", { class: "btn pri", onclick: function () { A.step++; save(); draw(); } }, [txt || "Weiter"]); };
        var back = A.step > 0 ? h("button", { class: "btn ghost", onclick: function () { A.step--; save(); draw(); } }, ["Zurück"]) : null;
        var num = function (id, def) { return BN.ui.input(def, A, function (k, v) { A[k] = v; save(); }, false); };
        if (A.step === 0) {
          card.appendChild(h("h2", {}, ["Was hast du vor?"]));
          card.appendChild(h("div", { class: "cards" }, GOALS.map(function (g) {
            return h("button", { class: "tile" + (A.goal === g.v ? " on" : ""), style: "text-align:left;font:inherit;cursor:pointer" + (A.goal === g.v ? ";border-color:var(--acc)" : ""), onclick: function () { A.goal = g.v; A.step = 1; save(); draw(); } }, [h("b", {}, [g.l]), h("span", {}, [g.d])]);
          })));
        } else if (A.step === 1) {
          card.appendChild(h("h2", {}, ["In welchem Jahr bist du geboren, und wie viel Bitcoin hast du schon?"]));
          card.appendChild(h("div", { class: "grid" }, [
            h("div", { class: "fld" }, [h("label", {}, ["Geburtsjahr"]), num("birthYear", { id: "birthYear", type: "year", min: cy - 100, max: cy - 16, label: "Geburtsjahr" })]),
            h("div", { class: "fld" }, [h("label", {}, ["Bitcoin-Bestand"]), num("btc", { id: "btc", type: "btc", dec: 4, min: 0, max: 100000, label: "Bitcoin-Bestand" })])
          ]));
          card.appendChild(h("div", { class: "row" }, [back, nextBtn()]));
        } else if (A.step === 2) {
          card.appendChild(h("h2", {}, ["Wie viel sparst du im Monat?"]));
          card.appendChild(h("div", { class: "grid" }, [h("div", { class: "fld" }, [h("label", {}, ["Sparrate pro Monat"]), num("monthly", { id: "monthly", type: "money", min: 0, label: "Sparrate" }), h("small", {}, ["0, wenn du nichts mehr zukaufst."])])]));
          card.appendChild(h("div", { class: "row" }, [back, nextBtn()]));
        } else if (A.step === 3) {
          card.appendChild(h("h2", {}, ["Wie viel brauchst du später im Monat?"]));
          card.appendChild(h("div", { class: "grid" }, [h("div", { class: "fld" }, [h("label", {}, ["Bedarf pro Monat (netto, heutige Kaufkraft)"]), num("need", { id: "need", type: "money", min: 0, label: "Bedarf" })])]));
          card.appendChild(h("div", { class: "row" }, [back, nextBtn("Ergebnis zeigen")]));
        } else {
          var g = GOALS.find(function (x) { return x.v === A.goal; }) || GOALS[0], calc = BN.calc[g.v], defs = calc ? calc.DEFAULTS : {};
          var pre = {}, put = function (keys, v) { keys.forEach(function (k) { if (k in defs) pre[k] = v; }); };
          put(MAP.birthYear, A.birthYear); put(MAP.btc, A.btc); if (g.v !== "bbd") put(MAP.monthly, A.monthly); put(MAP.needMonthly, A.need);
          if (g.v === "bbd") put(["income"], A.need * 12); else if (g.v === "haushalt") put(["need"], A.need); else put(MAP.need.filter(function (k) { return k !== "income"; }), A.need * 12);
          card.appendChild(h("h2", {}, ["Unser Vorschlag: " + g.l]));
          card.appendChild(h("p", {}, [g.d]));
          var why = { dca: "Mit " + BN.fmt.money(A.monthly) + " im Monat siehst du, wie dein Bestand wachsen kann.", fire: "Bei " + BN.fmt.money(A.need) + " Bedarf im Monat rechnet der FIRE-Rechner aus, ab wann dein Bitcoin reicht.", entnahme: "Der Entnahmeplan zeigt, wie lange " + BN.fmt.btc(A.btc) + " bei " + BN.fmt.money(A.need) + " im Monat reichen.", bbd: "Buy. Borrow. Die. zeigt, wie hoch dein Kredit im Verhältnis zu " + BN.fmt.btc(A.btc) + " steigt.", haushalt: "Der Haushaltsplan rechnet Bitcoin, Rente und ETF zusammen." }[g.v];
          card.appendChild(h("p", { class: "note" }, [why]));
          var ok = !!BN.pages[g.v];
          card.appendChild(h("div", { class: "row" }, [back, ok ? h("button", { class: "btn pri", onclick: function () { BN.store.set("prefill:" + g.v, pre); A.step = 0; save(); location.hash = "#" + g.v; } }, ["Rechner öffnen"]) : h("span", { class: "mut" }, ["Dieser Rechner ist noch in Arbeit."]),
            h("button", { class: "lnk", onclick: function () { A.step = 0; save(); draw(); } }, ["Von vorn"])]));
          var others = GOALS.filter(function (x) { return x.v !== g.v && BN.pages[x.v]; });
          if (others.length) card.appendChild(h("p", { class: "mut sm" }, ["Auch interessant: "].concat(others.map(function (x, i) { return h("a", { href: "#" + x.v, style: "margin-right:12px" }, [x.l]); }))));
        }
      }
      draw();
    }
  });
})();
