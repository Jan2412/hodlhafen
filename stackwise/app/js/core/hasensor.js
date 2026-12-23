/* Zusammenfassung für die Sensoren in Home Assistant: Bestand, Einstand und Steuerfrei-Termine aus „Bitcoin-Käufe“.
   Wird im Add-on unter „ha:snapshot“ gespeichert; der Dienst verbindet sie mit dem Live-Kurs. */
(function (root) {
  var BN = root.BN = root.BN || {};
  function build() {
    var L = BN.ledger, txs = L.store.ownTxs();
    if (!txs.length) return null;
    var R = L.store.taxRules(), res = L.compute(txs, { cur: "EUR" }), by = {};
    L.holdings(res, R).forEach(function (l) { var k = l.freeFrom || ""; by[k] = (by[k] || 0) + l.btc; });
    var free = Object.keys(by).sort().map(function (k) { return [k || null, Math.round(by[k] * 1e8) / 1e8]; });
    return { btc: Math.round(res.total * 1e8) / 1e8, cost: Math.round(res.costBasis * 100) / 100, free: free, country: R.country };
  }
  // nur schreiben, wenn sich etwas geändert hat
  function sync() {
    if (!BN.server || !BN.server.on || !BN.ledger) return;
    try {
      var snap = build(), old = BN.store.get("ha:snapshot", null);
      var same = old && snap && JSON.stringify(Object.assign({}, old, { updated: 0 })) === JSON.stringify(Object.assign({}, snap, { updated: 0 }));
      if (!snap) { if (old) BN.store.del("ha:snapshot"); return; }
      if (!same) BN.store.set("ha:snapshot", Object.assign(snap, { updated: new Date().toISOString().slice(0, 10) }));
    } catch (e) { /* Sensoren sind Beiwerk */ }
  }
  var timer = null;
  function later() { clearTimeout(timer); timer = setTimeout(sync, 1500); }
  BN.haSensor = { build: build, sync: sync, later: later, KEYS: { purchases: 1, wallets: 1, taxRules: 1 } };
})(typeof window !== "undefined" ? window : globalThis);
