/* Kleiner PDF-Schreiber für Textseiten im Format A4, ohne Bibliothek und ohne Netz. Schrift: Helvetica (in jedem PDF-Programm vorhanden).
   Zeichensatz: Windows-1252, also Deutsch und Westeuropa; andere Buchstaben verlieren ihr Zeichen (ć → c).
   Maße in Punkt, y zählt von oben. */
(function (root) {
  var BN = root.BN = root.BN || {};
  var W = 595.28, H = 841.89;
  // Zeichenbreiten von Helvetica und Helvetica-Bold, Zeichen 32 bis 255, in Tausendstel der Schriftgröße
  var WIDTHS = [
    [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,350,556,350,222,556,333,1000,556,556,333,1000,667,333,1000,350,611,350,350,222,222,333,333,350,556,1000,333,1000,500,333,944,350,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500],
    [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,350,556,350,278,556,500,1000,556,556,333,1000,667,333,1000,350,611,350,350,278,278,500,500,350,556,1000,333,1000,556,333,944,350,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556]];
  var CP = { "€": 128, "‚": 130, "ƒ": 131, "„": 132, "…": 133, "†": 134, "‡": 135, "ˆ": 136, "‰": 137, "Š": 138, "‹": 139, "Œ": 140, "Ž": 142, "‘": 145, "’": 146, "“": 147, "”": 148, "•": 149, "–": 150, "—": 151, "˜": 152, "™": 153, "š": 154, "›": 155, "œ": 156, "ž": 158, "Ÿ": 159,
    "−": 150, "ł": 108, "Ł": 76, "đ": 100, "Đ": 208, "ı": 105, "→": 62, "\t": 32, "\u202f": 160, "\u2009": 32 };
  function bytes(s) {   // Text → Zeichencodes in Windows-1252
    var out = [];
    Array.from(String(s == null ? "" : s).normalize("NFC")).forEach(function (ch) {
      var c = ch.codePointAt(0);
      if (CP[ch]) out.push(CP[ch]); else if ((c >= 32 && c < 127) || (c >= 160 && c < 256)) out.push(c);
      else if (c === 0x2060 || c === 0x200b || c === 0xfe0f || c < 32) return;
      else { var b = ch.normalize("NFD").charCodeAt(0); out.push(b >= 32 && b < 127 && b !== c ? b : 63); }
    });
    return out;
  }
  function width(s, size, bold) { var w = WIDTHS[bold ? 1 : 0]; return bytes(s).reduce(function (a, c) { return a + (w[c - 32] || 0); }, 0) * size / 1000; }
  // Umbruch auf die Breite max; Zeilenumbrüche im Text bleiben, überlange Wörter werden getrennt
  function wrap(s, size, max, bold) {
    var out = [];
    String(s == null ? "" : s).split(/\r?\n/).forEach(function (par) {
      var line = "";
      par.split(/[ \t]+/).forEach(function (word) {
        if (line && width(line + " " + word, size, bold) <= max) { line += " " + word; return; }
        if (line) out.push(line);
        while (word.length > 1 && width(word, size, bold) > max) { var n = word.length - 1; while (n > 1 && width(word.slice(0, n), size, bold) > max) n--; out.push(word.slice(0, n)); word = word.slice(n); }
        line = word;
      });
      out.push(line);
    });
    return out;
  }
  function n2(v) { return (Math.round(v * 100) / 100).toString(); }
  function str(s) { return "(" + bytes(s).map(function (c) { return c === 40 || c === 41 || c === 92 ? "\\" + String.fromCharCode(c) : String.fromCharCode(c); }).join("") + ")"; }
  function hex16(s) { var o = "FEFF"; s = String(s); for (var i = 0; i < s.length; i++) o += ("000" + s.charCodeAt(i).toString(16)).slice(-4); return "<" + o.toUpperCase() + ">"; }

  // Neues Dokument. color = [r, g, b] von 0 bis 1
  function doc() {
    var pages = [], cur = null;
    var api = {
      W: W, H: H, width: width, wrap: wrap,
      page: function () { cur = []; pages.push(cur); return api; },
      count: function () { return pages.length; },
      go: function (i) { cur = pages[i]; return api; },
      text: function (x, y, s, size, bold, color) { cur.push("BT " + (color || [0, 0, 0]).map(n2).join(" ") + " rg /F" + (bold ? 2 : 1) + " " + n2(size) + " Tf " + n2(x) + " " + n2(H - y) + " Td " + str(s) + " Tj ET"); return api; },
      line: function (x1, y1, x2, w, color) { cur.push((color || [0, 0, 0]).map(n2).join(" ") + " RG " + n2(w) + " w " + n2(x1) + " " + n2(H - y1) + " m " + n2(x2) + " " + n2(H - y1) + " l S"); return api; },
      build: function (title) {   // → Uint8Array
        var objs = [], kids = pages.map(function (p, i) { return (6 + i * 2) + " 0 R"; });
        objs.push("<< /Type /Catalog /Pages 2 0 R /Lang (de-DE) /ViewerPreferences << /DisplayDocTitle true >> >>",
          "<< /Type /Pages /Count " + pages.length + " /Kids [" + kids.join(" ") + "] >>",
          "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
          "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
          "<< /Title " + hex16(title || "") + " /Producer (Stackwise) >>");
        pages.forEach(function (p, i) {
          var c = p.join("\n");
          objs.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + W + " " + H + "] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents " + (7 + i * 2) + " 0 R >>",
            "<< /Length " + c.length + " >>\nstream\n" + c + "\nendstream");
        });
        var s = "%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n", at = [];
        objs.forEach(function (o, i) { at.push(s.length); s += (i + 1) + " 0 obj\n" + o + "\nendobj\n"; });
        var x = s.length;
        s += "xref\n0 " + (objs.length + 1) + "\n0000000000 65535 f \n" + at.map(function (a) { return ("000000000" + a).slice(-10) + " 00000 n \n"; }).join("") +
          "trailer\n<< /Size " + (objs.length + 1) + " /Root 1 0 R /Info 5 0 R >>\nstartxref\n" + x + "\n%%EOF\n";
        var u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
        return u;
      }
    };
    return api;
  }
  BN.pdf = { doc: doc, width: width, wrap: wrap, bytes: bytes };
})(typeof window !== "undefined" ? window : globalThis);
