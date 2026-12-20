/* UI-Bausteine: Elemente, Eingaben, Tabellen, Diagramme, Modal */
(function (root) {
  var BN = root.BN = root.BN || {};
  var f = function () { return BN.fmt; };

  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k]; if (v == null || v === false) return;
      if (k === "class") e.className = v; else if (k === "text") e.textContent = v; else if (k === "html") e.innerHTML = v;
      else if (k.slice(0, 2) === "on") e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? "" : v);
    });
    (kids || []).forEach(function (c) { if (c == null) return; e.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return e;
  }

  /* Feld-Definition: {id,label,type:'num'|'money'|'btc'|'pct'|'year'|'select'|'check'|'seg', options:[{v,l}], min,max,step,suffix,help,show(I)} */
  function parseNum(s, kind) {
    if (typeof s === "number") return s;
    s = String(s).trim().replace(/[\s€$%]|CHF|BTC/gi, "");
    if (/,/.test(s)) s = s.replace(/\./g, "").replace(",", ".");          // 1.234,56
    else if (/^-?[1-9]\d{0,2}(\.\d{3})+$/.test(s) && (kind !== "btc" || /\..*\./.test(s))) s = s.replace(/\./g, "");  // 60.000 = sechzigtausend (nicht bei 0.001 oder BTC-Feldern)
    return parseFloat(s);
  }
  function shown(fd, v) {
    if (v == null || v === "") return "";
    switch (fd.type) {
      case "money": return f().num(v, 0);
      case "btc": return f().num(v, fd.dec != null ? fd.dec : 2);
      case "pct": return f().num(v, fd.dec != null ? fd.dec : 1);
      case "year": return String(v);
      default: return f().num(v, fd.dec != null ? fd.dec : 0);
    }
  }
  function suffix(fd) { return fd.suffix != null ? fd.suffix : fd.type === "money" ? f().sym() : fd.type === "btc" ? "BTC" : fd.type === "pct" ? "%" : ""; }

  function input(fd, I, onChange, inline) {
    var v = I[fd.id];
    if (fd.type === "select") {
      var s = h("select", { id: "f-" + fd.id, class: inline ? "inl" : "", "aria-label": fd.label, onchange: function () { onChange(fd.id, s.value); } },
        fd.options.map(function (o) { return h("option", { value: o.v, selected: String(o.v) === String(v) }, [o.l]); }));
      return s;
    }
    if (fd.type === "seg") {
      return h("div", { class: "seg", role: "group", "aria-label": fd.label }, fd.options.map(function (o) {
        return h("button", { type: "button", class: String(o.v) === String(v) ? "on" : "", onclick: function () { onChange(fd.id, o.v); } }, [o.l]);
      }));
    }
    if (fd.type === "check") {
      var c = h("input", { type: "checkbox", id: "f-" + fd.id, checked: !!v, onchange: function () { onChange(fd.id, c.checked); } });
      return h("label", { class: "chk" }, [c, " " + (fd.text || fd.label)]);
    }
    if (fd.type === "text") {
      var t = h("input", { id: "f-" + fd.id, value: v == null ? "" : v, class: inline ? "inl" : "", onchange: function () { onChange(fd.id, t.value); } });
      return t;
    }
    var el = h("input", {
      id: "f-" + fd.id, inputmode: "decimal", class: inline ? "inl" : "", value: shown(fd, v), "aria-label": fd.label,
      onfocus: function () { el.select(); },
      onchange: function () {
        var n = parseNum(el.value, fd.type); if (!isFinite(n)) { el.value = shown(fd, I[fd.id]); return; }
        if (fd.min != null) n = Math.max(fd.min, n); if (fd.max != null) n = Math.min(fd.max, n);
        el.value = shown(fd, n); onChange(fd.id, n);
      },
      onkeydown: function (e) { if (e.key === "Enter") el.blur(); }
    });
    el.style.width = Math.max(4, shown(fd, v).length + 1) + "ch";
    if (!inline) el.style.width = "";
    var sx = inline && fd.sentenceSuffix != null ? fd.sentenceSuffix : suffix(fd);
    return inline ? h("span", { class: "inlw" }, [el, sx ? h("span", { class: "sx" }, [sx]) : null]) : h("span", { class: "fw" }, [el, sx ? h("span", { class: "sx" }, [sx]) : null]);
  }

  // Satz mit eingebetteten Feldern: parts = ['Ich habe ', 'btc', ' …'] – Feld-IDs als {f:'id'}
  function sentence(parts, fields, I, onChange) {
    var byId = {}; fields.forEach(function (g) { g.items.forEach(function (x) { byId[x.id] = x; }); });
    return h("p", { class: "sentence" }, parts.map(function (p) { return typeof p === "string" ? document.createTextNode(p) : input(byId[p.f], I, onChange, true); }));
  }
  function form(fields, I, onChange) {
    return h("div", { class: "groups" }, fields.map(function (g) {
      var items = g.items.filter(function (x) { return !x.show || x.show(I); });
      if (!items.length) return null;
      return h("details", { class: "grp", open: g.open !== false }, [
        h("summary", {}, [h("b", {}, [g.label]), g.sub ? h("span", { class: "mut" }, [" " + g.sub(I)]) : null, g.pro ? null : null]),
        h("div", { class: "grid" }, items.map(function (x) {
          return h("div", { class: "fld" + (x.type === "check" || x.type === "seg" ? " wide" : "") }, [
            x.type === "check" ? null : h("label", { for: "f-" + x.id }, [x.label]),
            input(x, I, onChange, false),
            x.help ? h("small", {}, [x.help]) : null
          ]);
        }))
      ]);
    }));
  }

  function kpis(list) {
    return h("div", { class: "kpis" }, list.map(function (k) {
      return h("div", { class: "kpi" + (k.tone ? " t-" + k.tone : "") }, [h("span", { class: "kl" }, [k.label]), h("b", {}, [k.value]), k.sub ? h("small", {}, [k.sub]) : null]);
    }));
  }

  // Tabelle mit Spaltenwahl (gemerkt), editierbaren Zellen
  function table(key, cols, rows, opts) {
    opts = opts || {};
    var vis = BN.store.get("cols:" + key, null) || cols.filter(function (c) { return c.def !== false; }).map(function (c) { return c.id; });
    var wrap = h("div", { class: "tblw" });
    function draw() {
      wrap.innerHTML = "";
      var menu = h("details", { class: "colmenu" }, [h("summary", {}, ["Spalten"]), h("div", {}, cols.map(function (c) {
        var cb = h("input", { type: "checkbox", checked: vis.indexOf(c.id) >= 0, onchange: function () {
          vis = cb.checked ? vis.concat(c.id) : vis.filter(function (x) { return x !== c.id; });
          vis = cols.map(function (x) { return x.id; }).filter(function (id) { return vis.indexOf(id) >= 0; });
          BN.store.set("cols:" + key, vis); draw();
        } });
        return h("label", { class: "chk" }, [cb, " " + c.label]);
      }))]);
      var cs = cols.filter(function (c) { return vis.indexOf(c.id) >= 0; });
      var t = h("table", { class: "data" }, [
        h("thead", {}, [h("tr", {}, cs.map(function (c) { return h("th", {}, [c.label]); }))]),
        h("tbody", {}, rows.map(function (r, i) {
          return h("tr", { class: opts.rowClass ? opts.rowClass(r) : "" }, cs.map(function (c) {
            var td = h("td", { class: c.cls ? c.cls(r) : "" }, [c.fmt(r, i)]);
            if (c.edit) {
              td.classList.add("ed"); td.title = "Klicken zum Ändern";
              td.addEventListener("click", function () {
                if (td.querySelector("input")) return;
                var inp = h("input", { value: Math.round(c.editValue(r)), inputmode: "decimal" });
                td.innerHTML = ""; td.appendChild(inp); inp.focus(); inp.select();
                var done = function () { var n = parseNum(inp.value); c.edit(r, isFinite(n) ? n : null); };
                inp.addEventListener("blur", done); inp.addEventListener("keydown", function (e) { if (e.key === "Enter") inp.blur(); if (e.key === "Escape") { inp.value = ""; inp.blur(); } });
              });
            }
            return td;
          }));
        }))
      ]);
      wrap.appendChild(h("div", { class: "tbltools" }, [menu, opts.note ? h("small", { class: "mut" }, [opts.note]) : null]));
      wrap.appendChild(h("div", { class: "scroll" }, [t]));
    }
    draw();
    return wrap;
  }

  // Diagramme (Chart.js)
  // CSS-Variable als echte Farbe auflösen (light-dark() wird erst am Element berechnet)
  var probe;
  function css(v) {
    if (!probe) { probe = document.createElement("span"); probe.style.display = "none"; document.body.appendChild(probe); }
    probe.style.color = "var(" + v + ")";
    return getComputedStyle(probe).color || "#888";
  }
  var charts = [];
  function chart(cfg, height) {
    var box = h("div", { class: "chartbox", style: "height:" + (height || 300) + "px" }), cv = h("canvas");
    box.appendChild(cv);
    if (!root.Chart) { box.appendChild(h("p", { class: "mut" }, ["Diagramm-Bibliothek nicht geladen."])); return box; }
    var ink = css("--mut"), grid = css("--line");
    cfg.options = cfg.options || {};
    var o = cfg.options; o.responsive = true; o.maintainAspectRatio = false; o.animation = false;
    o.interaction = o.interaction || { mode: "index", intersect: false };
    o.plugins = o.plugins || {};
    o.plugins.legend = Object.assign({ labels: { color: ink, boxWidth: 12, usePointStyle: true } }, o.plugins.legend || {});
    o.plugins.tooltip = Object.assign({}, o.plugins.tooltip || {});
    o.scales = o.scales || {};
    Object.keys(o.scales).forEach(function (k) { var s = o.scales[k]; s.ticks = Object.assign({ color: ink }, s.ticks || {}); s.grid = Object.assign({ color: grid }, s.grid || {}); });
    setTimeout(function () { if (cv.isConnected) charts.push(new root.Chart(cv, cfg)); }, 0);
    return box;
  }
  function clearCharts() { charts.forEach(function (c) { try { c.destroy(); } catch (e) { } }); charts = []; }
  var COLORS = { btc: "#f2a900", accent: "var(--acc)", debt: "#d6336c", good: "#2f9e44", warn: "#e8a317", bad: "#d6336c", blue: "#3b5bdb", grey: "#868e96", teal: "#0c8599", violet: "#7048e8" };
  function col(name) { var c = COLORS[name] || name; return c.indexOf("var(") === 0 ? css(c.slice(4, -1)) : c; }

  function modal(title, body, opts) {
    opts = opts || {};
    var close = function () { bg.remove(); document.removeEventListener("keydown", esc); opts.onClose && opts.onClose(); };
    var esc = function (e) { if (e.key === "Escape") close(); };
    var bg = h("div", { class: "modalbg", onclick: function (e) { if (e.target === bg) close(); } }, [
      h("div", { class: "modal" + (opts.wide ? " wide" : ""), role: "dialog", "aria-modal": "true", "aria-label": title }, [
        h("div", { class: "mhead" }, [h("h2", {}, [title]), h("div", { class: "mbtns" }, (opts.buttons || []).concat([h("button", { class: "btn ghost", onclick: close }, ["Schließen"])]))]),
        h("div", { class: "mbody" }, [body])
      ])
    ]);
    document.body.appendChild(bg); document.addEventListener("keydown", esc);
    return { close: close, el: bg };
  }
  function toast(msg) {
    var t = h("div", { class: "toast", role: "status" }, [msg]); document.body.appendChild(t);
    setTimeout(function () { t.classList.add("out"); }, 2200); setTimeout(function () { t.remove(); }, 2700);
  }
  function tabs(list, onPick, active) {
    return h("div", { class: "tabs", role: "tablist" }, list.map(function (t) {
      return h("button", { type: "button", role: "tab", class: t.id === active ? "on" : "", "aria-selected": t.id === active ? "true" : "false", onclick: function () { onPick(t.id); } }, [t.label]);
    }));
  }
  function copyText(text) {
    try { navigator.clipboard.writeText(text).then(function () { toast("Kopiert"); }, function () { toast("Kopieren nicht erlaubt"); }); } catch (e) { toast("Kopieren nicht erlaubt"); }
  }
  function download(name, text, type) {
    try { var a = h("a", { href: URL.createObjectURL(new Blob([text], { type: type || "application/json" })), download: name }); document.body.appendChild(a); a.click(); a.remove(); }
    catch (e) { toast("Download hier nicht möglich – nutze Kopieren."); }
  }

  BN.ui = { h: h, input: input, sentence: sentence, form: form, kpis: kpis, table: table, chart: chart, clearCharts: clearCharts, col: col, css: css, modal: modal, toast: toast, tabs: tabs, copyText: copyText, download: download, parseNum: parseNum };
})(typeof window !== "undefined" ? window : globalThis);
