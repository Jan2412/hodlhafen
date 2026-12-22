/* CSV-Import für „Bitcoin-Käufe“: Einlesen, Spaltenzuordnung, Vorlagen für Börsen/Tracker, Umwandlung in Buchungen.
   Ohne DOM, in Node testbar.

   Ablauf:  var t = BN.csvimport.parse(text);                     // {delim, header, rows, headerRow}
            var tpl = BN.csvimport.detect(t.header);               // Vorlagen-ID
            var map = BN.csvimport.autoMap(t.header, tpl);         // {feld: spaltenindex}
            var r = BN.csvimport.convert(t, map, {template: tpl, wallet: "w1", existing: txs, today: "2026-12-20"});
            r.rows: [{line, cells, status:'ok'|'dup'|'nonbtc'|'skip'|'error'|'merged', reason, tx}], r.txs, r.counts            */
(function (root) {
  var BN = root.BN = root.BN || {};

  /* ---------- Text → Tabelle ---------- */
  function detectDelimiter(text) {
    var lines = String(text).replace(/^\uFEFF/, "").split(/\r?\n/).filter(function (l) { return l.trim(); }).slice(0, 30);
    var best = ",", bestScore = -1;
    [",", ";", "\t", "|"].forEach(function (d) {
      var counts = lines.map(function (l) { return splitLine(l, d).length; });
      // Häufigste Spaltenzahl > 1 und wie oft sie vorkommt
      var freq = {}; counts.forEach(function (c) { if (c > 1) freq[c] = (freq[c] || 0) + 1; });
      Object.keys(freq).forEach(function (c) {
        var s = freq[c] * 100 + Math.min(+c, 40);
        if (s > bestScore) { bestScore = s; best = d; }
      });
    });
    return best;
  }
  function splitLine(line, d) { return parseRows(line, d)[0] || []; }

  // RFC-4180-artig: Anführungszeichen, verdoppelte "", Zeilenumbrüche in Feldern
  function parseRows(text, d) {
    var rows = [], row = [], cell = "", q = false, i = 0, s = String(text), c;
    for (; i < s.length; i++) {
      c = s[i];
      if (q) {
        if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += c;
      } else if (c === '"' && cell.trim() === "") { q = true; cell = ""; }
      else if (c === d) { row.push(cell); cell = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && s[i + 1] === "\n") i++;
        row.push(cell); rows.push(row); row = []; cell = "";
      } else cell += c;
    }
    if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
    return rows.map(function (r) { return r.map(function (x) { return x.trim(); }); });
  }

  function lc(s) { return String(s == null ? "" : s).trim().toLowerCase().replace(/\s+/g, " "); }

  // Doppelte Spaltennamen eindeutig machen: "Cur.", "Cur. (2)", …
  function dedupe(header) {
    var seen = {};
    return header.map(function (hd) {
      var k = lc(hd); seen[k] = (seen[k] || 0) + 1;
      return seen[k] > 1 ? hd + " (" + seen[k] + ")" : hd;
    });
  }

  var ALL_CANDS = null;
  function allCands() {
    if (ALL_CANDS) return ALL_CANDS;
    ALL_CANDS = {};
    Object.keys(TEMPLATES).forEach(function (t) {
      var f = TEMPLATES[t].fields; Object.keys(f).forEach(function (k) { f[k].forEach(function (c) { ALL_CANDS[lc(c)] = 1; }); });
    });
    return ALL_CANDS;
  }

  function parse(text, delim) {
    text = String(text || "").replace(/^\uFEFF/, "");
    var d = delim || detectDelimiter(text);
    var raw = parseRows(text, d).filter(function (r) { return r.some(function (x) { return x !== ""; }); });
    if (!raw.length) return { delim: d, header: [], rows: [], headerRow: 0, lines: [] };
    // Kopfzeile: Zeile mit den meisten bekannten Spaltennamen (Vorspann-Zeilen wie bei Coinbase/Bitpanda überspringen)
    var C = allCands(), hi = 0, best = -1, maxCols = 0;
    raw.forEach(function (r) { if (r.length > maxCols) maxCols = r.length; });
    for (var i = 0; i < Math.min(raw.length, 40); i++) {
      var sc = raw[i].filter(function (x) { return C[lc(x)]; }).length;
      if (sc > best) { best = sc; hi = i; }
    }
    if (best < 2) { // nichts erkannt: erste Zeile mit voller Spaltenzahl
      for (var j = 0; j < raw.length; j++) if (raw[j].length === maxCols) { hi = j; break; }
    }
    var header = dedupe(raw[hi].map(function (x) { return x.replace(/^"|"$/g, ""); }));
    var rows = raw.slice(hi + 1).filter(function (r) { return r.length > 1 || (r[0] || "") !== ""; });
    return { delim: d, header: header, rows: rows, headerRow: hi };
  }

  /* ---------- Zahlen ---------- */
  var THOUS_DOT = /^[1-9]\d{0,2}(\.\d{3})+$/, THOUS_COMMA = /^[1-9]\d{0,2}(,\d{3})+$/;
  function cleanNum(s) {
    s = String(s == null ? "" : s).trim();
    var neg = false;
    if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
    s = s.replace(/[\s\u00a0\u202f'’]/g, "").replace(/[A-Za-z€$£¥₿]+\.?/g, function (m) { return /^[eE][+-]?$/.test(m) ? m : ""; });
    if (/^[+-]?\d+(\.\d+)?[eE][+-]?\d+$/.test(s)) return { sci: true, s: s, neg: neg };
    s = s.replace(/[eE]/g, "");
    if (/-$/.test(s)) { neg = !neg; s = s.slice(0, -1); }
    if (/^-/.test(s)) { neg = !neg; s = s.slice(1); }
    s = s.replace(/^\+/, "");
    return { s: s, neg: neg };
  }
  // style: 'de' (1.234,56) | 'en' (1,234.56) | 'auto'
  function parseNumber(v, style) {
    if (typeof v === "number") return v;
    var c = cleanNum(v), s = c.s, n;
    if (!s || s === "-" || s === ".") return NaN;
    if (c.sci) n = parseFloat(s);
    else {
      var hc = s.indexOf(",") >= 0, hd = s.indexOf(".") >= 0;
      if (hc && hd) {
        if (s.lastIndexOf(",") > s.lastIndexOf(".")) s = s.replace(/\./g, "").replace(",", ".");
        else s = s.replace(/,/g, "");
      } else if (hc) {
        if ((s.match(/,/g) || []).length > 1) s = s.replace(/,/g, "");
        else if (style === "en" && THOUS_COMMA.test(s)) s = s.replace(/,/g, "");
        else s = s.replace(",", ".");
      } else if (hd) {
        if ((s.match(/\./g) || []).length > 1) s = s.replace(/\./g, "");
        else if (style === "de" && THOUS_DOT.test(s)) s = s.replace(/\./g, "");
      }
      if (!/^\d*\.?\d+$|^\d+\.$/.test(s)) return NaN;
      n = parseFloat(s);
    }
    return c.neg ? -n : n;
  }
  // Zahlenstil einer Datei aus vielen Werten schätzen
  function detectNumStyle(values) {
    var de = 0, en = 0;
    values.forEach(function (v) {
      var c = cleanNum(v); if (c.sci || !c.s) return;
      var s = c.s, hc = s.indexOf(",") >= 0, hd = s.indexOf(".") >= 0;
      if (hc && hd) { if (s.lastIndexOf(",") > s.lastIndexOf(".")) de++; else en++; }
      else if (hc) { if ((s.match(/,/g) || []).length > 1) en++; else if (!THOUS_COMMA.test(s)) de++; }
      else if (hd) { if ((s.match(/\./g) || []).length > 1) de++; else if (!THOUS_DOT.test(s)) en++; }
    });
    return de > en ? "de" : en > de ? "en" : "auto";
  }

  /* ---------- Datum ---------- */
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function mk(y, m, d) {
    y = +y; m = +m; d = +d; if (y < 100) y += 2000;
    if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 2009 && y <= 2100)) return null;
    var t = new Date(Date.UTC(y, m - 1, d));
    if (t.getUTCMonth() !== m - 1) return null;
    return y + "-" + pad(m) + "-" + pad(d);
  }
  var MONTHS = { jan: 1, feb: 2, mar: 3, mär: 3, apr: 4, may: 5, mai: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, okt: 10, nov: 11, dec: 12, dez: 12 };
  // order für a/b/yyyy: 'dmy' | 'mdy' (Standard mdy, nur wenn nicht eindeutig)
  function parseDate(v, order) {
    var s = String(v == null ? "" : v).trim().replace(/^"|"$/g, ""), m;
    if (!s) return null;
    if ((m = /^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})(?:$|[T\s])/.exec(s))) return mk(m[1], m[2], m[3]);
    if ((m = /^(\d{1,2})\.(\d{1,2})\.(\d{2,4})(?:$|[\s,T])/.exec(s))) return mk(m[3], m[2], m[1]);
    if ((m = /^(\d{1,2})[\/-](\d{1,2})[\/-](\d{2,4})(?:$|[\s,T])/.exec(s))) {
      var a = +m[1], b = +m[2];
      if (a > 12) return mk(m[3], b, a);
      if (b > 12) return mk(m[3], a, b);
      return order === "dmy" ? mk(m[3], b, a) : mk(m[3], a, b);
    }
    if ((m = /^(\d{10}|\d{13})(\.\d+)?$/.exec(s))) { var ms = +m[1] * (m[1].length === 10 ? 1000 : 1); return new Date(ms).toISOString().slice(0, 10); }
    if ((m = /^(\d{1,2})\.?\s+([A-Za-zäÄ]{3})[a-zä]*\.?\s+(\d{4})/.exec(s)) && MONTHS[m[2].toLowerCase()]) return mk(m[3], MONTHS[m[2].toLowerCase()], m[1]);
    if ((m = /^([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/.exec(s)) && MONTHS[m[1].toLowerCase()]) return mk(m[3], MONTHS[m[1].toLowerCase()], m[2]);
    return null;
  }
  // 'dmy' | 'mdy' | 'ambiguous' | 'none' (kein a/b/yyyy-Format)
  function detectDateOrder(values) {
    var seen = false, dmy = false, mdy = false;
    values.forEach(function (v) {
      var m = /^(\d{1,2})[\/-](\d{1,2})[\/-](\d{2,4})/.exec(String(v || "").trim()); if (!m) return;
      seen = true; if (+m[1] > 12) dmy = true; if (+m[2] > 12) mdy = true;
    });
    if (!seen) return "none";
    if (dmy && !mdy) return "dmy";
    if (mdy && !dmy) return "mdy";
    return "ambiguous";
  }

  /* ---------- Werte deuten ---------- */
  var FIAT = ["EUR", "USD", "CHF", "GBP", "JPY", "CAD", "AUD", "SEK", "NOK", "DKK", "PLN", "CZK", "HUF", "NZD", "SGD", "HKD", "ZAR", "TRY", "BRL", "MXN"];
  var SUPPORTED = { EUR: 1, USD: 1, CHF: 1 };
  function normCur(s) {
    var x = String(s == null ? "" : s).trim().toUpperCase();
    if (!x) return null;
    if (x === "€" || x === "EURO") return "EUR";
    if (x === "$" || x === "US$" || x === "USDOLLAR") return "USD";
    if (x === "FR." || x === "SFR") return "CHF";
    if (/^Z[A-Z]{3}$/.test(x) && FIAT.indexOf(x.slice(1)) >= 0) return x.slice(1); // Kraken ZEUR
    var p = pairParts(x); if (p && p.quote) return p.quote;
    return x;
  }
  function isFiat(s) { var c = normCur(s); return !!c && FIAT.indexOf(c) >= 0; }
  // Handelspaare: BTC/EUR, BTC-EUR, XXBTZEUR, XBTUSD, BTCEUR
  function pairParts(s) {
    var x = String(s || "").trim().toUpperCase(), m;
    if ((m = /^([A-Z0-9.]+)\s*[-\/_:]\s*([A-Z0-9.]+)$/.exec(x))) return { base: m[1], quote: m[2] };
    if ((m = /^(XXBT|XBT|BTC)Z?([A-Z]{3})$/.exec(x)) && FIAT.indexOf(m[2]) >= 0) return { base: "BTC", quote: m[2] };
    return null;
  }
  function isBTC(s) {
    var x = String(s == null ? "" : s).trim().toUpperCase();
    if (!x) return false;
    if (/^(XXBT|XBT|BTC|BITCOIN)(\.[A-Z]+)?$/.test(x)) return true;
    var p = pairParts(x); return !!p && /^(XXBT|XBT|BTC|BITCOIN)$/.test(p.base);
  }

  // Art normalisieren → buy, sell, receive, income, deposit, withdrawal, spend, fee, transfer, start, trade, move, '' (leer), unknown
  // Wortanfang beachten (auch bei Umlauten), damit z. B. „Multiple“ nicht als „tip“ zählt
  function W(alts) { return new RegExp("(^|[^a-z0-9äöüß])(" + alts + ")"); }
  var RX = {
    transfer: W("umbuchung|übertrag zwischen|own wallet"), start: W("startbestand|anfangsbestand|opening balance|opening"),
    sell: W("sell|verkauf|sold|sale\\b"), buy: W("buy|kauf|einkauf|purchase|bought|sparplan|savings|recurring|exchange\\b|order\\b"),
    income: W("reward|staking|stake\\b|income|interest|zins|mining|bonus|cashback|learn|belohnung|referral|earn|lending|ertrag|prämie"),
    receive: W("airdrop|gift|geschenk|lohn\\b|salary|erhalten|fork\\b|tip\\b|tips\\b"),
    withdrawal: W("withdraw|auszahl|send\\b|sent\\b|versand|abhebung|outgoing|ausgang"), deposit: W("deposit|einzahl|einlage|receiv|empfang|incoming|eingang"),
    spend: W("spend|ausgabe|payment|zahlung|bezahl"), trade: W("trade|convert|swap|tausch|handel|match\\b"), move: W("transfer")
  };
  function normalizeType(s) {
    var x = lc(s);
    if (!x) return "";
    if (RX.transfer.test(x)) return "transfer";
    if (RX.start.test(x)) return "start";
    if (RX.sell.test(x)) return "sell";
    if (RX.buy.test(x)) return "buy";
    if (RX.income.test(x)) return "income";
    if (RX.receive.test(x)) return "receive";
    if (RX.withdrawal.test(x)) return "withdrawal";
    if (RX.deposit.test(x)) return "deposit";
    if (RX.spend.test(x)) return "spend";
    if (/^(fee|fees|gebühr|gebühren|network fee|netzwerkgebühr)$/.test(x)) return "fee";
    if (RX.trade.test(x)) return "trade";
    if (RX.move.test(x)) return "move";
    return "unknown";
  }

  /* ---------- Vorlagen ---------- */
  // fields: Kandidaten für Spaltennamen (ohne Groß/Klein). mode: single (eine Zeile = eine Buchung), pair (Ein-/Ausgang je Zeile), ref (Zeilen per Referenz zusammenführen)
  var G = {
    date: ["datum", "date", "kaufdatum", "tag", "zeit", "time", "timestamp", "zeitpunkt", "created at", "date (utc)", "transaktionsdatum", "buchungsdatum", "date/time", "datetime", "executed at"],
    type: ["art", "typ", "type", "transaction type", "transaktionsart", "vorgang", "side", "kind", "operation", "richtung"],
    btc: ["menge btc", "btc", "amount btc", "btc amount", "menge", "amount", "quantity", "anzahl", "stück", "crypto amount", "betrag btc", "volume"],
    fiat: ["betrag", "bezahlt", "summe", "total", "gesamt", "fiat amount", "amount fiat", "betrag eur", "eur", "value", "wert", "kosten", "cost"],
    fee: ["gebühr", "gebühren", "fee", "fees", "kommission"],
    cur: ["währung", "currency", "fiat", "fiat currency", "quote currency"],
    asset: ["asset", "coin", "krypto", "kryptowährung", "crypto", "symbol", "cryptocurrency", "pair", "markt", "market"],
    txid: ["transaktions-id", "txid", "tx id", "transaction id", "tx hash", "txhash", "hash", "id", "referenz", "reference"],
    note: ["notiz", "note", "notes", "comment", "kommentar", "beschreibung", "description"],
    address: ["adresse", "address", "wallet address"]
  };
  var TEMPLATES = {
    generic: { label: "Allgemein (Spalten selbst zuordnen)", mode: "single", fields: G, detect: [] },
    stackwise: { label: "Stackwise (eigener Export)", mode: "single", own: true, fields: {
      date: ["datum"], type: ["art"], wallet: ["wallet"], toWallet: ["ziel-wallet"], btc: ["menge btc"], fiat: ["betrag"], cur: ["währung"],
      feeBtc: ["netzwerkgebühr btc"], account: ["konto"], txid: ["transaktions-id"], address: ["adresse"], note: ["notiz"] },
      detect: ["datum", "art", "wallet", "ziel-wallet", "menge btc", "netzwerkgebühr btc"] },
    bitpanda: { label: "Bitpanda", mode: "single", fields: {
      date: ["timestamp"], type: ["transaction type"], dir: ["in/out"], fiat: ["amount fiat"], cur: ["fiat"], btc: ["amount asset"], asset: ["asset"],
      fee: ["fee"], feeAsset: ["fee asset"], txid: ["transaction id"] },
      detect: ["transaction type", "in/out", "amount fiat", "amount asset", "asset class"] },
    kraken: { label: "Kraken (Ledger)", mode: "ref", fields: {
      date: ["time"], type: ["type"], asset: ["asset"], btc: ["amount"], fee: ["fee"], ref: ["refid"], txid: ["txid"] },
      detect: ["refid", "aclass", "asset", "amount", "balance", "subtype"] },
    krakentrades: { label: "Kraken (Trades)", mode: "single", feeIncluded: false, fields: {
      date: ["time"], type: ["type"], asset: ["pair"], btc: ["vol"], fiat: ["cost"], fee: ["fee"], txid: ["txid"] },
      detect: ["ordertxid", "pair", "vol", "cost", "ordertype"] },
    coinbase: { label: "Coinbase", mode: "single", fields: {
      date: ["timestamp"], type: ["transaction type"], asset: ["asset"], btc: ["quantity transacted"],
      cur: ["price currency", "spot price currency"], fiat: ["total (inclusive of fees and/or spread)", "total (inclusive of fees)", "total"],
      fee: ["fees and/or spread", "fees"], subtotal: ["subtotal"], note: ["notes"], txid: ["id"] },
      detect: ["quantity transacted", "transaction type", "asset", "spot price at transaction", "price at transaction", "subtotal"] },
    relai: { label: "Relai", mode: "single", fixedAsset: "BTC", fields: {
      date: ["date", "datum", "timestamp"], type: ["transaction type", "type"], btc: ["btc amount", "amount (btc)", "bitcoin amount", "btc"],
      fiat: ["fiat amount (incl. fees)", "fiat amount", "amount (fiat)", "fiat amount (excl. fees)"], fee: ["fee", "fees", "fee amount"],
      cur: ["currency", "fiat currency", "currency pair"], txid: ["operation id", "transaction id", "order id"], address: ["destination wallet", "destination address"] },
      detect: ["btc amount", "btc price", "currency pair", "operation id", "destination wallet", "fiat amount (excl. fees)", "fiat amount (incl. fees)"] },
    pocket: { label: "Pocket, Bitwala & ähnliche Apps", mode: "single", feeIncluded: false, fixedAsset: "BTC", fields: {
      date: ["date", "datum"], type: ["type", "typ"], btc: ["value.value", "amount btc", "btc amount", "betrag btc", "menge btc"],
      fiat: ["cost.value", "amount eur", "betrag eur", "fiat amount"], cur: ["cost.currency", "currency", "währung"], fee: ["fee.value", "fee", "gebühr"],
      asset: ["value.currency"], txid: ["reference", "referenz", "transaction id"] },
      detect: ["value.value", "cost.value", "fee.value", "price.value", "value.currency", "cost.currency"] },
    cointracking: { label: "CoinTracking (Umzug)", mode: "pair", fields: {
      type: ["type", "typ"], inAmount: ["buy", "buy amount", "kauf"], inAsset: ["cur.", "buy currency", "cur"], outAmount: ["sell", "sell amount", "verkauf"],
      outAsset: ["cur. (2)", "sell currency", "cur (2)"], fee: ["fee", "gebühr"], feeAsset: ["cur. (3)", "fee currency", "cur (3)"],
      date: ["date", "datum", "trade date"], note: ["comment", "kommentar"], txid: ["tx-id", "trade id", "trade-id"] },
      detect: ["buy", "sell", "cur.", "exchange", "group", "buy currency", "sell currency", "trade-group"] },
    blockpit: { label: "Blockpit (Umzug)", mode: "pair", fields: {
      date: ["timestamp", "date (utc)"], type: ["transaction type"], outAsset: ["outgoing asset"], outAmount: ["outgoing amount"],
      inAsset: ["incoming asset"], inAmount: ["incoming amount"], feeAsset: ["fee asset"], fee: ["fee amount"], txid: ["transaction id", "trx. id"], note: ["note"] },
      detect: ["blockpit id", "outgoing asset", "incoming asset", "outgoing amount", "incoming amount", "integration name"] },
    bitvavo: { label: "Bitvavo", mode: "single", feeIncluded: true, withdrawalFeeIncluded: true, fields: {  // geprüft mit echtem Export 2025: Bezahlt = Gegenwert + Gebühr; Auszahlungsmenge enthält die Netzwerkgebühr
      date: ["date", "datum"], type: ["type", "typ"], asset: ["currency", "valuta"], btc: ["amount", "bedrag"],
      fiat: ["received / paid amount", "eur received / paid", "received / paid", "received/paid amount", "ontvangen / betaald"],
      cur: ["received / paid currency", "received/paid currency", "quote currency"], fee: ["fee amount", "fee", "kosten"], feeAsset: ["fee currency"],
      status: ["status"], txid: ["transaction id", "transactie-id"], address: ["address", "adres"] },
      detect: ["timezone", "quote currency", "quote price", "received / paid currency", "received / paid amount", "fee currency", "fee amount", "price (eur)", "eur received / paid"] },
    koinly: { label: "Koinly (Umzug)", mode: "pair", fields: {
      date: ["date", "date (utc)"], outAmount: ["sent amount"], outAsset: ["sent currency"], inAmount: ["received amount"], inAsset: ["received currency"],
      fee: ["fee amount"], feeAsset: ["fee currency"], worth: ["net worth amount", "net value"], worthCur: ["net worth currency", "value currency"],
      type: ["label", "tag"], txid: ["txhash", "tx hash"], note: ["description"] },
      detect: ["sent amount", "sent currency", "received amount", "received currency", "net worth amount", "net worth currency"] }
  };
  // Felder, die im Formular angezeigt werden (Reihenfolge, Beschriftung)
  var FIELD_LABELS = {
    date: "Datum", type: "Art", btc: "Menge BTC", fiat: "Betrag", fee: "Gebühr", cur: "Währung", asset: "Coin / Paar",
    inAmount: "Eingang Menge", inAsset: "Eingang Coin", outAmount: "Ausgang Menge", outAsset: "Ausgang Coin", feeAsset: "Gebühr in", worth: "Gegenwert", worthCur: "Gegenwert Währung",
    ref: "Referenz (zusammengehörige Zeilen)", dir: "Richtung (ein/aus)", wallet: "Wallet", toWallet: "Ziel-Wallet", feeBtc: "Netzwerkgebühr BTC", subtotal: "Zwischensumme",
    txid: "Transaktions-ID", address: "Adresse", account: "Konto", note: "Notiz", status: "Status"
  };
  var MODE_FIELDS = {
    single: ["date", "type", "btc", "fiat", "fee", "cur", "asset", "feeAsset", "dir", "txid", "address", "note"],
    pair: ["date", "type", "inAmount", "inAsset", "outAmount", "outAsset", "fee", "feeAsset", "worth", "worthCur", "txid", "note"],
    ref: ["date", "type", "asset", "btc", "fee", "ref", "txid", "note"]
  };
  function fieldsFor(tplId) {
    var t = TEMPLATES[tplId] || TEMPLATES.generic, list = MODE_FIELDS[t.mode].slice();
    Object.keys(t.fields).forEach(function (k) { if (list.indexOf(k) < 0) list.push(k); });
    return list;
  }

  function detect(header) {
    var hs = header.map(lc), best = "generic", bestScore = 2;
    Object.keys(TEMPLATES).forEach(function (id) {
      var d = TEMPLATES[id].detect; if (!d.length) return;
      var sc = d.filter(function (c) { return hs.indexOf(lc(c)) >= 0; }).length;
      if (sc > bestScore) { bestScore = sc; best = id; }
    });
    return best;
  }

  function autoMap(header, tplId) {
    var t = TEMPLATES[tplId] || TEMPLATES.generic, hs = header.map(lc), used = {}, map = {};
    var order = fieldsFor(tplId);
    // 1. exakte Treffer in Kandidaten-Reihenfolge
    order.forEach(function (f) {
      var cands = t.fields[f] || (tplId === "generic" ? null : null); if (!cands) return;
      for (var i = 0; i < cands.length; i++) {
        var ix = hs.indexOf(lc(cands[i]));
        if (ix >= 0 && !used[ix]) { map[f] = ix; used[ix] = 1; return; }
      }
    });
    // 2. Teiltreffer (nur für längere Kandidaten), ergänzend mit allgemeinen Namen
    order.forEach(function (f) {
      if (map[f] != null) return;
      var cands = (t.fields[f] || []).concat(t.own ? [] : (G[f] || []));
      for (var i = 0; i < cands.length; i++) {
        var c = lc(cands[i]); if (c.length < 4) continue;
        for (var j = 0; j < hs.length; j++) if (!used[j] && hs[j] && (hs[j].indexOf(c) === 0 || (c.length >= 6 && hs[j].indexOf(c) >= 0))) { map[f] = j; used[j] = 1; return; }
      }
      // exakte allgemeine Namen auch für kurze Kandidaten
      var g = t.own ? [] : (G[f] || []);
      for (var k = 0; k < g.length; k++) { var ix = hs.indexOf(lc(g[k])); if (ix >= 0 && !used[ix]) { map[f] = ix; used[ix] = 1; return; } }
    });
    return map;
  }

  /* ---------- Umwandeln ---------- */
  function r8(x) { return Math.round(x * 1e8) / 1e8; }
  function dupKey(tx) { return tx.date + "|" + r8(Math.abs(+tx.btc || 0)).toFixed(8) + "|" + (tx.wallet || ""); }
  var uidN = 0;
  function uid() { return BN.ledger && BN.ledger.uid ? BN.ledger.uid("c") : "c" + Date.now().toString(36) + (++uidN).toString(36); }

  /* opts: template, wallet (Ziel-Wallet-ID), cur (Standardwährung, wenn keine Spalte), existing (vorhandene Buchungen),
           today ('YYYY-MM-DD'), numStyle ('auto'|'de'|'en'), dateOrder ('auto'|'dmy'|'mdy'), feeIncluded (bool, optional),
           deposits: 'skip'|'receive'|'transfer', withdrawals: 'skip'|'transfer'|'spend', otherWallet (für Umbuchungen),
           account (Konto-Name für den Nachweis), resolveWallet(name) → id (nur bei Wallet-Spalte), estimate(date, cur) → Kurs je BTC */
  function convert(table, map, opts) {
    opts = opts || {};
    var tplId = opts.template || "generic", t = TEMPLATES[tplId] || TEMPLATES.generic, mode = opts.mode || t.mode;
    var rows = table.rows || [], header = table.header || [];
    var col = function (r, f) { var i = map[f]; return i == null || i < 0 ? "" : (r[i] == null ? "" : String(r[i]).trim()); };
    // Zahlenstil und Datumsreihenfolge für die ganze Datei
    var numCols = ["btc", "fiat", "fee", "inAmount", "outAmount", "worth", "feeBtc"].filter(function (f) { return map[f] != null; });
    var numVals = []; rows.forEach(function (r) { numCols.forEach(function (f) { var v = col(r, f); if (v) numVals.push(v); }); });
    var style = opts.numStyle && opts.numStyle !== "auto" ? opts.numStyle : detectNumStyle(numVals);
    if (style === "auto") style = table.delim === ";" ? "de" : "en";
    var dOrderDetected = detectDateOrder(rows.map(function (r) { return col(r, "date"); }));
    var dOrder = opts.dateOrder && opts.dateOrder !== "auto" ? opts.dateOrder : (dOrderDetected === "dmy" ? "dmy" : dOrderDetected === "mdy" ? "mdy" : (table.delim === ";" ? "dmy" : "mdy"));
    var feeHdr = map.fiat != null ? lc(header[map.fiat]) : "";
    var feeIncluded = opts.feeIncluded != null ? !!opts.feeIncluded : (mode === "pair" ? false : /excl|exkl|ohne geb|net of|before fee/.test(feeHdr) ? false : t.feeIncluded != null ? t.feeIncluded : true);
    var num = function (v) { var n = parseNumber(v, style); return isFinite(n) ? n : null; };
    var defCur = opts.cur || "EUR", today = opts.today || new Date().toISOString().slice(0, 10);
    var existing = {}; (opts.existing || []).forEach(function (x) { existing[dupKey(x)] = 1; });
    var seenRaw = {}, out = [], txs = [], counts = { ok: 0, dup: 0, nonbtc: 0, skip: 0, error: 0, merged: 0, total: rows.length };

    function resolveCur(raw) {
      var c = normCur(raw);
      if (!c) return defCur;
      return c;
    }
    function finish(o, r) {
      // o: {line, cells, kind, btc, fiat, cur, feeFiat, feeBtc, date, txid, note, address, wallet, toWallet, account}
      var row = { line: o.line, cells: o.cells, status: "ok", reason: "", tx: null };
      out.push(row);
      if (o.status) { row.status = o.status; row.reason = o.reason || ""; counts[o.status]++; return; }
      if (!o.date) { row.status = "error"; row.reason = "Datum nicht erkannt"; counts.error++; return; }
      if (o.date > today) { row.status = "error"; row.reason = "Datum liegt in der Zukunft"; counts.error++; return; }
      if (!(o.btc > 0)) { row.status = "error"; row.reason = "Menge BTC fehlt oder ist 0"; counts.error++; return; }
      var kind = o.kind, wallet = o.wallet || opts.wallet || "w1", toWallet = o.toWallet || null;
      if (kind === "deposit") {
        if (opts.deposits === "receive") kind = "receive";
        else if (opts.deposits === "transfer" && opts.otherWallet && opts.otherWallet !== wallet) { kind = "transfer"; toWallet = wallet; wallet = opts.otherWallet; }
        else { row.status = "skip"; row.reason = "Einzahlung – nach Einstellung übersprungen"; counts.skip++; return; }
      }
      if (kind === "withdrawal") {
        if (opts.withdrawals === "spend") kind = "spend";
        else if (opts.withdrawals === "transfer" && opts.otherWallet && opts.otherWallet !== wallet) { kind = "transfer"; toWallet = opts.otherWallet; }
        else { row.status = "skip"; row.reason = "Auszahlung – nach Einstellung übersprungen"; counts.skip++; return; }
      }
      if (kind === "transfer" && (!toWallet || toWallet === wallet)) { row.status = "skip"; row.reason = "Umbuchung ohne Ziel-Wallet"; counts.skip++; return; }
      if (["buy", "sell", "receive", "income", "spend", "fee", "transfer", "start"].indexOf(kind) < 0) { row.status = "skip"; row.reason = "Art nicht erkannt" + (o.typeRaw ? ": „" + o.typeRaw + "“" : ""); counts.skip++; return; }
      var cur = o.cur || defCur, fiat = o.fiat != null ? Math.abs(o.fiat) : null, note = o.note || "", estimated = false;
      if (fiat != null && !SUPPORTED[cur]) { note = (note ? note + " · " : "") + "Betrag " + fiat + " " + cur + " nicht übernommen"; fiat = null; cur = defCur; }
      if (fiat != null && o.feeFiat && (o.feeCur == null || o.feeCur === cur) && !feeIncluded) {
        if (kind === "buy") fiat += Math.abs(o.feeFiat); else if (kind === "sell" || kind === "spend") fiat = Math.max(0, fiat - Math.abs(o.feeFiat));
      }
      if (fiat == null && (kind === "buy" || kind === "start") && opts.estimate) {
        var p = opts.estimate(o.date, cur); if (p > 0) { fiat = o.btc * p; estimated = true; note = (note ? note + " · " : "") + "Betrag geschätzt (Kurs vom Tag)"; }
      }
      var tx = { id: uid(), type: kind, date: o.date, wallet: wallet, btc: r8(o.btc), cur: cur, source: "csv" };
      if (toWallet && kind === "transfer") tx.toWallet = toWallet;
      if (fiat != null && kind !== "transfer" && kind !== "fee") tx.fiat = Math.round(fiat * 100) / 100;
      if (o.feeBtc > 0 && kind === "transfer") tx.feeBtc = r8(o.feeBtc);
      if (estimated) tx.estimated = true;
      if (note) tx.note = note;
      var acct = o.account || opts.account || (t.own || tplId === "generic" ? "" : t.label.replace(/\s*\(.*\)$/, ""));
      if (acct || o.txid || o.address) { tx.proof = {}; if (acct) tx.proof.account = acct; if (o.txid) tx.proof.txid = o.txid; if (o.address) tx.proof.address = o.address; }
      var k = dupKey(tx);
      if (existing[k]) { row.status = "dup"; row.reason = "Schon in deiner Liste (gleiches Datum, gleiche Menge, gleiche Wallet)"; counts.dup++; return; }
      row.tx = tx; txs.push(tx); counts.ok++;
    }

    function base(r, i) {
      return { line: table.headerRow + i + 2, cells: r, date: parseDate(col(r, "date"), dOrder), txid: col(r, "txid"), note: col(r, "note"), address: col(r, "address"), typeRaw: col(r, "type") };
    }

    if (mode === "ref") {
      var groups = {}, orderKeys = [];
      rows.forEach(function (r, i) {
        var k = col(r, "ref") || ("_" + i);
        if (!groups[k]) { groups[k] = []; orderKeys.push(k); }
        groups[k].push({ r: r, i: i });
      });
      orderKeys.forEach(function (k) {
        var g = groups[k], btcRows = g.filter(function (x) { return isBTC(col(x.r, "asset")); });
        var fiatRows = g.filter(function (x) { return isFiat(col(x.r, "asset")); });
        var other = g.filter(function (x) { return btcRows.indexOf(x) < 0 && fiatRows.indexOf(x) < 0; });
        if (!btcRows.length) { g.forEach(function (x) { finish(Object.assign(base(x.r, x.i), { status: "nonbtc", reason: "Kein Bitcoin (" + (col(x.r, "asset") || "?") + ")" })); }); return; }
        btcRows.forEach(function (x, j) {
          var o = base(x.r, x.i), amt = num(col(x.r, "btc")) || 0, fee = Math.abs(num(col(x.r, "fee")) || 0), ty = normalizeType(o.typeRaw);
          if (fiatRows.length && j === 0) {
            var sum = 0, fsum = 0, cur = null;
            fiatRows.forEach(function (y) { sum += Math.abs(num(col(y.r, "btc")) || 0); fsum += Math.abs(num(col(y.r, "fee")) || 0); cur = cur || normCur(col(y.r, "asset")); });
            o.kind = amt > 0 ? "buy" : "sell"; o.cur = cur; o.fiat = amt > 0 ? sum + fsum : Math.max(0, sum - fsum);
            o.btc = amt > 0 ? amt - fee : Math.abs(amt) + fee;
          } else if (other.length && (ty === "trade" || ty === "buy" || ty === "sell" || ty === "")) {
            o.kind = amt > 0 ? "buy" : "sell"; o.fiat = null; o.btc = amt > 0 ? amt - fee : Math.abs(amt) + fee;
          } else {
            if (ty === "move" || ty === "deposit" || ty === "withdrawal" || ty === "transfer" || ty === "") o.kind = amt > 0 ? "deposit" : "withdrawal";
            else if (ty === "receive" || ty === "income") o.kind = amt > 0 ? ty : "withdrawal";
            else if (ty === "spend" || ty === "buy" || ty === "sell" || ty === "trade") o.kind = amt > 0 ? "deposit" : "spend";
            else o.kind = ty;
            o.btc = Math.abs(amt); if (o.kind === "withdrawal") o.feeBtc = fee; else if (amt > 0) o.btc = amt - fee;
          }
          finish(o);
        });
        fiatRows.concat(other).forEach(function (x) { out.push({ line: table.headerRow + x.i + 2, cells: x.r, status: "merged", reason: "Gehört zur Bitcoin-Zeile mit derselben Referenz", tx: null }); counts.merged++; });
      });
    } else {
      rows.forEach(function (r, i) {
        var raw = r.join("\u0001");
        var o = base(r, i);
        if (seenRaw[raw]) { o.status = "dup"; o.reason = "Doppelte Zeile in der Datei"; finish(o); return; }
        seenRaw[raw] = 1;
        var ty = normalizeType(o.typeRaw);
        if (mode === "pair") {
          var inA = col(r, "inAsset"), outA = col(r, "outAsset"), inN = Math.abs(num(col(r, "inAmount")) || 0), outN = Math.abs(num(col(r, "outAmount")) || 0);
          var inB = isBTC(inA) && inN > 0, outB = isBTC(outA) && outN > 0, feeA = col(r, "feeAsset"), feeN = Math.abs(num(col(r, "fee")) || 0);
          var worth = num(col(r, "worth")), worthCur = normCur(col(r, "worthCur"));
          if (inB === outB) { o.status = inB ? "skip" : "nonbtc"; o.reason = inB ? "Bitcoin auf beiden Seiten" : "Kein Bitcoin (" + ([inA, outA].filter(Boolean).join(" → ") || "?") + ")"; finish(o); return; }
          var feeIsBtc = isBTC(feeA) && feeN > 0;
          if (inB) {
            o.btc = inN - (feeIsBtc ? feeN : 0);
            if (outN > 0 && isFiat(outA)) { o.kind = "buy"; o.fiat = outN; o.cur = normCur(outA); }
            else if (outN > 0) { o.kind = "buy"; o.fiat = worth; o.cur = worthCur; }
            else o.kind = ty === "receive" || ty === "income" ? ty : ty === "buy" || ty === "trade" ? "buy" : ty === "start" ? "start" : "deposit";
            if ((o.kind === "receive" || o.kind === "income") && worth != null) { o.fiat = worth; o.cur = worthCur; }
          } else {
            o.btc = outN + (feeIsBtc ? feeN : 0);
            if (inN > 0 && isFiat(inA)) { o.kind = "sell"; o.fiat = inN; o.cur = normCur(inA); }
            else if (inN > 0) { o.kind = "sell"; o.fiat = worth; o.cur = worthCur; }
            else if (ty === "spend") { o.kind = "spend"; o.fiat = worth; o.cur = worthCur; }
            else if (ty === "fee") o.kind = "fee";
            else { o.kind = "withdrawal"; o.btc = outN; o.feeBtc = feeIsBtc ? feeN : 0; }
          }
          if (!feeIsBtc && feeN > 0 && isFiat(feeA)) { o.feeFiat = feeN; o.feeCur = normCur(feeA); }
          finish(o); return;
        }
        // single: Tausch (z. B. Coinbase „Convert“) – Richtung aus der Notiz „Converted X A to Y B“
        var cv = /conver(?:ted|t)\s+([\d.,]+)\s+([A-Za-z0-9]+)\s+(?:to|in|zu)\s+([\d.,]+)\s+([A-Za-z0-9]+)/i.exec(o.note || "");
        if ((ty === "trade" || ty === "unknown" || ty === "") && cv) {
          var fromB = isBTC(cv[2]), toB = isBTC(cv[4]);
          if (fromB === toB) { o.status = fromB ? "skip" : "nonbtc"; o.reason = fromB ? "Bitcoin auf beiden Seiten" : "Kein Bitcoin (" + cv[2] + " → " + cv[4] + ")"; finish(o); return; }
          var cvCur = map.cur != null && col(r, "cur") ? resolveCur(col(r, "cur")) : defCur, cvFiat = num(col(r, "fiat"));
          if (cvFiat == null && map.subtotal != null) cvFiat = num(col(r, "subtotal"));
          o.cur = cvCur; o.fiat = cvFiat != null ? Math.abs(cvFiat) : null;
          o.kind = fromB ? "sell" : "buy"; o.btc = Math.abs(parseNumber(fromB ? cv[1] : cv[3], "en")) || 0;
          o.note = (o.note ? o.note + " · " : "") + (fromB ? "Tausch BTC → " + cv[4].toUpperCase() : "Tausch " + cv[2].toUpperCase() + " → BTC");
          if (o.fiat == null && fromB && opts.estimate && o.date) { var pe = opts.estimate(o.date, cvCur); if (pe > 0) { o.fiat = o.btc * pe; o.note += " · Gegenwert geschätzt (Kurs vom Tag)"; } }
          finish(o); return;
        }
        // Status-Spalte (z. B. Bitvavo): nur abgeschlossene Vorgänge übernehmen
        var st = map.status != null ? lc(col(r, "status")) : "";
        if (st && !/^(completed?|done|filled|success(ful)?|executed|abgeschlossen|ausgeführt|erfolgreich|voltooid|ok)$/.test(st)) { o.status = "skip"; o.reason = "Status „" + col(r, "status") + "“ – nicht abgeschlossen"; finish(o); return; }
        var assetRaw = map.asset != null ? col(r, "asset") : (t.fixedAsset || "BTC");
        if (map.asset != null && !assetRaw && t.fixedAsset) assetRaw = t.fixedAsset;
        if (!isBTC(assetRaw)) { o.status = "nonbtc"; o.reason = "Kein Bitcoin (" + (assetRaw || "?") + ")"; finish(o); return; }
        var amt = num(col(r, "btc")), fiatN = num(col(r, "fiat")), feeV = num(col(r, "fee")), feeAs = col(r, "feeAsset");
        var pp = pairParts(assetRaw);
        o.cur = map.cur != null && col(r, "cur") ? resolveCur(col(r, "cur")) : pp && pp.quote ? normCur(pp.quote) : defCur;
        if (map.cur != null && !col(r, "cur") && pp && pp.quote) o.cur = normCur(pp.quote);
        var dir = lc(col(r, "dir"));
        if (ty === "" || ty === "trade" || ty === "unknown" && !o.typeRaw) o.kind = amt == null ? "" : amt < 0 ? "sell" : "buy";
        else if (ty === "move") o.kind = /out|aus/.test(dir) || amt < 0 ? "withdrawal" : "deposit";
        else o.kind = ty;
        if (ty === "unknown") o.kind = "unknown";
        o.btc = amt == null ? 0 : Math.abs(amt); o.fiat = fiatN; o.typeRaw = o.typeRaw;
        if (feeV) {
          if (isBTC(feeAs)) { if (o.kind === "withdrawal" || o.kind === "transfer") o.feeBtc = Math.abs(feeV); }
          else if (!feeAs || isFiat(feeAs)) { o.feeFiat = Math.abs(feeV); o.feeCur = feeAs ? normCur(feeAs) : null; }
        }
        if (map.feeBtc != null) o.feeBtc = Math.abs(num(col(r, "feeBtc")) || 0);
        // Börsen wie Bitvavo weisen bei Auszahlungen die Menge inklusive Netzwerkgebühr aus: angekommen ist Menge − Gebühr
        if (t.withdrawalFeeIncluded && o.kind === "withdrawal" && o.feeBtc > 0) o.btc = Math.max(0, o.btc - o.feeBtc);
        if (map.wallet != null && opts.resolveWallet && col(r, "wallet")) o.wallet = opts.resolveWallet(col(r, "wallet"));
        if (map.toWallet != null && opts.resolveWallet && col(r, "toWallet")) o.toWallet = opts.resolveWallet(col(r, "toWallet"));
        if (map.account != null) o.account = col(r, "account");
        finish(o);
      });
    }
    out.sort(function (a, b) { return a.line - b.line; });
    return { rows: out, txs: txs, counts: counts, numStyle: style, dateOrder: dOrder, dateAmbiguous: dOrderDetected === "ambiguous", dateSlash: dOrderDetected !== "none", feeIncluded: feeIncluded, mode: mode };
  }

  BN.csvimport = {
    TEMPLATES: TEMPLATES, FIELD_LABELS: FIELD_LABELS, fieldsFor: fieldsFor,
    parse: parse, parseRows: parseRows, detectDelimiter: detectDelimiter, detect: detect, autoMap: autoMap, convert: convert,
    parseNumber: parseNumber, detectNumStyle: detectNumStyle, parseDate: parseDate, detectDateOrder: detectDateOrder,
    normalizeType: normalizeType, normCur: normCur, isBTC: isBTC, isFiat: isFiat, pairParts: pairParts, dupKey: dupKey
  };
})(typeof window !== "undefined" ? window : globalThis);
