#!/usr/bin/env python3
"""Hodlhafen – Home-Assistant-Add-on-Dienst.

Liefert die App aus, speichert die Daten im Add-on-Ordner /data und holt Live-Marktdaten.
(Alarm-Funktionen sind vorhanden, aber abgeschaltet.) Nur Python-Standardbibliothek.
"""
import datetime as dt
import http.server
import json
import math
import os
import re
import socketserver
import threading
import time
import traceback
import urllib.error
import urllib.request

try:
    from zoneinfo import ZoneInfo
except Exception:  # pragma: no cover
    ZoneInfo = None

VERSION = "1.0.2"
APP_DIR = os.environ.get("STAPEL_APP", "/app")
DATA_DIR = os.environ.get("STAPEL_DATA", "/data")
PORT = int(os.environ.get("STAPEL_PORT", "8099"))
SUP_TOKEN = os.environ.get("SUPERVISOR_TOKEN", "")
SUP_URL = os.environ.get("STAPEL_SUPERVISOR_URL", "http://supervisor")
INGRESS_IP = "172.30.32.2"
GENESIS = dt.date(2009, 1, 1)
UA = {"User-Agent": "Hodlhafen-HA-Addon/" + VERSION, "Accept": "application/json"}
KEY_RE = re.compile(r"^[A-Za-z0-9:_\-.]{1,80}$")
MAX_STORE = 8 * 1024 * 1024

LOCK = threading.RLock()


def log(*a):
    print(time.strftime("%Y-%m-%d %H:%M:%S"), *a, flush=True)


# ---------------------------------------------------------------- Dateien
def path(name):
    return os.path.join(DATA_DIR, name)


def load_json(name, default):
    try:
        with open(path(name), "r", encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return default
    except Exception as e:
        log("Kann", name, "nicht lesen:", e)
        return default


def save_json(name, obj):
    os.makedirs(DATA_DIR, exist_ok=True)
    tmp = path(name + ".tmp")
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, path(name))


def options():
    o = load_json("options.json", {})
    return {
        "notify_service": (o.get("notify_service") or "").strip().replace("notify.", "", 1),
        "anthropic_api_key": (o.get("anthropic_api_key") or "").strip(),
        "anthropic_model": (o.get("anthropic_model") or "claude-sonnet-5-5").strip(),
        "check_minutes": max(1, int(o.get("check_minutes") or 5)),
        "tax_reminders": bool(o.get("tax_reminders", True)),
        "monthly_reminder": bool(o.get("monthly_reminder", True)),
        "allow_direct": bool(o.get("allow_direct", False)),
    }


# ---------------------------------------------------------------- HTTP-Helfer
def get_json(url, timeout=25):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8"))


def post_json(url, body, headers=None, timeout=60):
    h = {"Content-Type": "application/json"}
    h.update(UA)
    h.update(headers or {})
    req = urllib.request.Request(url, data=json.dumps(body).encode("utf-8"), headers=h, method="POST")
    with urllib.request.urlopen(req, timeout=timeout) as r:
        raw = r.read().decode("utf-8")
        return json.loads(raw) if raw else {}


def day_of(d):
    return (d - GENESIS).days


# ---------------------------------------------------------------- Marktdaten
MARKET = load_json("market.json", {"spot": None, "history": [], "weekly": [], "fng": [], "now": {}, "updated": {}})


def due(kind, hours):
    t = MARKET.get("updated", {}).get(kind)
    return not t or time.time() - t > hours * 3600


def mark(kind):
    MARKET.setdefault("updated", {})[kind] = time.time()


def refresh_spot():
    try:
        j = get_json("https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd,eur,chf")
        b = j["bitcoin"]
        spot = {"USD": b["usd"], "EUR": b["eur"], "CHF": b["chf"]}
    except Exception as e:
        log("CoinGecko nicht erreichbar:", e, "– versuche Binance")
        usd = float(get_json("https://api.binance.com/api/v3/ticker/price?symbol=BTCUSDT")["price"])
        eur = float(get_json("https://api.binance.com/api/v3/ticker/price?symbol=BTCEUR")["price"])
        old = MARKET.get("spot") or {}
        chf = usd * (old.get("CHF", 0) / old["USD"]) if old.get("USD") else usd * 0.87
        spot = {"USD": usd, "EUR": eur, "CHF": chf}
    with LOCK:
        MARKET["spot"] = spot
        MARKET["spotTime"] = time.time()
        mark("spot")


def refresh_history():
    j = get_json("https://api.blockchain.info/charts/market-price?timespan=all&format=json", timeout=40)
    hist = []
    for p in j.get("values", []):
        if p.get("y", 0) > 0:
            d = (dt.datetime.fromtimestamp(p["x"], dt.timezone.utc).date() - GENESIS).days
            hist.append([d, float("%.4g" % p["y"])])
    if len(hist) > 100:
        with LOCK:
            MARKET["history"] = hist
            mark("history")


def refresh_weekly():
    url = ("https://community-api.coinmetrics.io/v4/timeseries/asset-metrics?assets=btc&metrics=CapMVRVCur,HashRate,PriceUSD"
           "&frequency=1d&start_time=2010-07-01&page_size=10000")
    rows = []
    while url:
        j = get_json(url, timeout=60)
        rows += [r for r in j.get("data", []) if r.get("PriceUSD")]
        url = j.get("next_page_url")
    out = []
    for i in list(range(0, len(rows), 7)) + ([len(rows) - 1] if rows and (len(rows) - 1) % 7 else []):
        r = rows[i]
        d = day_of(dt.date.fromisoformat(r["time"][:10]))
        out.append([d, float("%.4g" % float(r["PriceUSD"])), round(float(r["CapMVRVCur"]), 3) if r.get("CapMVRVCur") else None,
                    float("%.3g" % (float(r.get("HashRate") or 0) / 1e6))])
    out = [r for i, r in enumerate(out) if i == 0 or r[0] != out[i - 1][0]]
    if len(out) > 100:
        with LOCK:
            MARKET["weekly"] = out
            mark("weekly")


def refresh_fng():
    j = get_json("https://api.alternative.me/fng/?limit=0&format=json")
    d = list(reversed(j.get("data", [])))
    out = []
    for i in list(range(0, len(d), 7)) + ([len(d) - 1] if d and (len(d) - 1) % 7 else []):
        x = d[i]
        out.append([(dt.datetime.fromtimestamp(int(x["timestamp"]), dt.timezone.utc).date() - GENESIS).days, int(x["value"])])
    out = [r for i, r in enumerate(out) if i == 0 or r[0] != out[i - 1][0]]
    if out:
        with LOCK:
            MARKET["fng"] = out
            mark("fng")


def refresh_funding():
    j = get_json("https://fapi.binance.com/fapi/v1/premiumIndex?symbol=BTCUSDT")
    with LOCK:
        MARKET.setdefault("now", {})["fundingLast"] = round(float(j["lastFundingRate"]) * 100, 5)
        hist = get_json("https://fapi.binance.com/fapi/v1/fundingRate?symbol=BTCUSDT&limit=21")
        rates = [float(x["fundingRate"]) * 100 for x in hist]
        if rates:
            MARKET["now"]["funding"] = round(sum(rates) / len(rates), 5)
        mark("funding")


def refresh_market(force=False):
    jobs = [("spot", 0.05, refresh_spot), ("history", 12, refresh_history), ("weekly", 12, refresh_weekly),
            ("fng", 6, refresh_fng), ("funding", 1, refresh_funding)]
    changed = False
    for kind, hours, fn in jobs:
        if force or due(kind, hours):
            try:
                fn()
                changed = True
            except Exception as e:
                log("Marktdaten", kind, "fehlgeschlagen:", e)
    if changed:
        with LOCK:
            save_json("market.json", MARKET)


def market_payload():
    with LOCK:
        m = dict(MARKET)
        hist = list(m.get("history") or [])
        spot = m.get("spot")
        if spot and hist:
            today = day_of(dt.date.today())
            if hist[-1][0] < today:
                hist.append([today, spot["USD"]])
        return {"spot": spot, "spotTime": m.get("spotTime"), "history": hist, "weekly": m.get("weekly") or [],
                "fng": m.get("fng") or [], "now": m.get("now") or {}, "updated": m.get("updated") or {}}


# ---------------------------------------------------------------- Indikatoren (wie js/core/indicators.js)
STAGES = {
    "w200": ("lt", [1, 1.5, 2.5, 4]), "d200": ("lt", [0.85, 1, 1.25, 1.6]), "mvrv": ("lt", [1, 2, 2.8, 3.6]),
    "fng": ("le", [24, 44, 55, 74]), "rsi": ("lt", [35, 45, 60, 75]), "miner": ("lt", [0.7, 0.85, 1.2, 2]),
}
LEVELS = [(4.5, "Kaufzone"), (3.5, "Bullisch"), (2.5, "Neutral"), (1.5, "Vorsicht"), (-1, "Überhitzt")]


def sma(a, n):
    out, s = [], 0.0
    for i, v in enumerate(a):
        s += v
        if i >= n:
            s -= a[i - n]
        out.append(s / n if i >= n - 1 else None)
    return out


def rsi(a, n=14):
    out, g, l = [], 0.0, 0.0
    for i in range(len(a)):
        if i == 0:
            out.append(None)
            continue
        d = a[i] - a[i - 1]
        up, dn = max(0, d), max(0, -d)
        if i <= n:
            g += up
            l += dn
            if i == n:
                out.append(100 if l == 0 else 100 - 100 / (1 + g / l))
                g /= n
                l /= n
            else:
                out.append(None)
            continue
        g = (g * (n - 1) + up) / n
        l = (l * (n - 1) + dn) / n
        out.append(100 if l == 0 else 100 - 100 / (1 + g / l))
    return out


def stage_points(kind, v):
    if v is None or not math.isfinite(v):
        return None
    op, b = STAGES[kind]
    for i in range(4):
        if (v < b[i]) if op == "lt" else (v <= b[i]):
            return 5 - i
    return 1


def indicator_level():
    m = market_payload()
    w = m["weekly"]
    if len(w) < 210 or not m["spot"]:
        return None
    w = [list(r) for r in w]
    w[-1][1] = m["spot"]["USD"]
    p = [r[1] for r in w]
    hs = [r[3] or 0 for r in w]
    i = len(w) - 1
    ma200, ma29, ma52, r14, h4, h9 = sma(p, 200)[i], sma(p, 29)[i], sma(p, 52)[i], rsi(p, 14)[i], sma(hs, 4)[i], sma(hs, 9)[i]
    fng = m["fng"][-1][1] if m["fng"] else None
    vals = {"w200": p[i] / ma200, "d200": p[i] / ma29, "mvrv": w[i][2], "fng": fng, "rsi": r14, "miner": p[i] / ma52}
    pts = {k: stage_points(k, v) for k, v in vals.items()}
    trend = (h4 / h9 - 1) if h4 and h9 else None
    if pts["miner"] and pts["miner"] >= 4 and trend is not None and trend < 0:
        pts["miner"] -= 1
    got = [v for v in pts.values() if v is not None]
    if len(got) < 4:
        return None
    total = sum(got) / len(got)
    label = next(l for mn, l in LEVELS if total >= mn)
    return {"total": round(total, 2), "label": label, "points": pts}


# ---------------------------------------------------------------- Speicher der App
def store_all():
    return load_json("store.json", {})


def store_put(key, value):
    with LOCK:
        s = store_all()
        if value is None:
            s.pop(key, None)
        else:
            s[key] = value
        if len(json.dumps(s)) > MAX_STORE:
            raise ValueError("Speicher voll (max. 8 MB)")
        save_json("store.json", s)


# ---------------------------------------------------------------- Benachrichtigungen
def ha_call(domain, service, data):
    if not SUP_TOKEN:
        log("[ohne Home Assistant] würde senden:", domain, service, data)
        return False
    post_json("%s/core/api/services/%s/%s" % (SUP_URL, domain, service), data, {"Authorization": "Bearer " + SUP_TOKEN}, timeout=20)
    return True


def notify(title, message, tag=None):
    o = options()
    ok = False
    try:
        if o["notify_service"]:
            data = {"title": title, "message": message}
            if tag:
                data["data"] = {"tag": tag, "group": "hodlhafen"}
            ok = ha_call("notify", o["notify_service"], data)
        else:
            ok = ha_call("persistent_notification", "create", {"title": title, "message": message, "notification_id": tag or "hodlhafen"})
    except Exception as e:
        log("Benachrichtigung fehlgeschlagen:", e)
    ev = load_json("events.json", [])
    ev.insert(0, {"at": dt.datetime.now().isoformat(timespec="seconds"), "title": title, "message": message, "sent": ok})
    save_json("events.json", ev[:50])
    log("Meldung:", title, "–", message, "(gesendet)" if ok else "(nicht gesendet)")
    return ok


def fmt_money(v, cur):
    s = "{:,.0f}".format(v).replace(",", ".")
    return ("CHF " + s) if cur == "CHF" else (("€ " if cur == "EUR" else "$ ") + s)


def local_now():
    tz = None
    try:
        tz = ZoneInfo(os.environ.get("TZ") or "Europe/Berlin") if ZoneInfo else None
    except Exception:
        tz = None
    return dt.datetime.now(tz) if tz else dt.datetime.now()


def add_years(d, n):
    y = d.year + n
    try:
        return d.replace(year=y)
    except ValueError:
        return d.replace(year=y, day=28)


def check_alarms():
    o = options()
    s = store_all()
    st = load_json("alarmstate.json", {"fired": {}})
    fired = st.setdefault("fired", {})
    m = market_payload()
    spot = m.get("spot")
    changed = False
    if spot:
        # Kursalarme
        for a in s.get("alarms", []) or []:
            if a.get("kind") != "price":
                continue
            cur = a.get("cur", "EUR")
            v, lim, aid = spot.get(cur), float(a.get("value", 0)), a.get("id")
            if not v or not lim:
                continue
            hit = v <= lim if a.get("dir") == "below" else v >= lim
            rearm = v > lim * 1.02 if a.get("dir") == "below" else v < lim * 0.98
            if hit and aid not in fired:
                word = "unter" if a.get("dir") == "below" else "über"
                notify("Kursalarm", "Bitcoin ist %s %s gefallen – aktuell %s." % (word, fmt_money(lim, cur), fmt_money(v, cur)) if word == "unter"
                       else "Bitcoin ist über %s gestiegen – aktuell %s." % (fmt_money(lim, cur), fmt_money(v, cur)), "hodlhafen_" + aid)
                fired[aid] = time.time()
                changed = True
            elif rearm and aid in fired:
                fired.pop(aid)
                changed = True
        # LTV-Wächter
        for wt in s.get("watchers", []) or []:
            cur, wid = wt.get("cur", "EUR"), wt.get("id")
            v, warn = spot.get(cur), float(wt.get("warnPrice", 0))
            if not v or not warn:
                continue
            if v <= warn and wid not in fired:
                notify("LTV-Wächter", "Bitcoin steht bei %s und damit unter deinem Warnkurs %s. Margin Call laut Plan bei %s."
                       % (fmt_money(v, cur), fmt_money(warn, cur), fmt_money(float(wt.get("mcPrice", 0)), cur)), "hodlhafen_" + wid)
                fired[wid] = time.time()
                changed = True
            elif v > warn * 1.03 and wid in fired:
                fired.pop(wid)
                changed = True
    # Stufenwechsel Gesamtsignal
    stage_alarm = [a for a in (s.get("alarms", []) or []) if a.get("kind") == "stage"]
    if stage_alarm:
        lv = indicator_level()
        if lv:
            last = st.get("lastStage")
            if last and last != lv["label"]:
                notify("Indikatoren", "Das Gesamtsignal wechselt von „%s“ zu „%s“ (%s von 5 Punkten)." % (last, lv["label"], ("%.2f" % lv["total"]).replace(".", ",")), "hodlhafen_stage")
            if last != lv["label"]:
                st["lastStage"] = lv["label"]
                changed = True
    now = local_now()
    today = now.date().isoformat()
    # Steuer-Erinnerung (vereinfacht nach Kaufdatum)
    if o["tax_reminders"] and now.hour >= 9 and st.get("taxDay") != today:
        rules = s.get("taxRules") or {"country": "DE"}
        country = rules.get("country", "DE")
        total = 0.0
        for t in s.get("purchases", []) or []:
            if t.get("type") not in ("buy", "receive", "start") or str(t.get("id", "")).startswith("demo-"):
                continue
            try:
                bought = dt.date.fromisoformat(t["date"])
            except Exception:
                continue
            if country == "DE" or (country == "AT" and bought < dt.date(2021, 3, 1)):
                free = add_years(bought, 1) + dt.timedelta(days=1)
            elif country == "XX" and rules.get("holdYears"):
                free = add_years(bought, int(rules["holdYears"])) + dt.timedelta(days=1)
            else:
                continue
            if free.isoformat() == today:
                total += float(t.get("btc") or 0)
        if total > 0:
            notify("Steuerfrei ab heute", ("%.8f" % total).rstrip("0").rstrip(".").replace(".", ",")
                   + " BTC aus Käufen von vor einem Jahr sind ab heute steuerfrei (Haltefrist). Verkäufe und Umbuchungen sind dabei nicht berücksichtigt – Details im Steuerplaner.", "hodlhafen_tax")
        st["taxDay"] = today
        changed = True
    # Monatserinnerung Plan-Check
    if o["monthly_reminder"] and now.day == 1 and now.hour >= 9 and st.get("monthDay") != today:
        plans = s.get("plans") or []
        if plans:
            notify("Plan-Check", "Neuer Monat – schau kurz, ob dein Bestand zu deinem Plan passt.", "hodlhafen_month")
        st["monthDay"] = today
        changed = True
    if changed:
        save_json("alarmstate.json", st)


def worker():
    while True:
        try:
            refresh_market()
        except Exception:
            log("Fehler im Hintergrund:\n" + traceback.format_exc())
        time.sleep(options()["check_minutes"] * 60)


# ---------------------------------------------------------------- KI-Einordnung
def news(prompt):
    o = options()
    if not o["anthropic_api_key"]:
        return {"error": "Kein Anthropic-Schlüssel in den Add-on-Einstellungen hinterlegt."}
    if not prompt or len(prompt) > 20000:
        return {"error": "Ungültige Anfrage."}
    try:
        r = post_json("https://api.anthropic.com/v1/messages",
                      {"model": o["anthropic_model"], "max_tokens": 900, "messages": [{"role": "user", "content": prompt}]},
                      {"x-api-key": o["anthropic_api_key"], "anthropic-version": "2023-06-01"}, timeout=90)
        text = "".join(c.get("text", "") for c in r.get("content", []) if c.get("type") == "text")
        return {"text": text.strip(), "truncated": r.get("stop_reason") == "max_tokens"}
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", "replace")[:300]
        log("Anthropic-Fehler", e.code, body)
        return {"error": "Anthropic meldet Fehler %s" % e.code}
    except Exception as e:
        return {"error": "Anthropic nicht erreichbar (%s)" % e}


# ---------------------------------------------------------------- Webserver
class Handler(http.server.SimpleHTTPRequestHandler):
    server_version = "Hodlhafen/" + VERSION

    def __init__(self, *a, **kw):
        super().__init__(*a, directory=APP_DIR, **kw)

    def log_message(self, fmt, *args):
        if os.environ.get("STAPEL_DEBUG"):
            log(self.address_string(), fmt % args)

    def allowed(self):
        if not SUP_TOKEN:
            return True  # lokaler Test ohne Home Assistant
        return self.client_address[0] == INGRESS_IP or options()["allow_direct"]

    def send_json(self, obj, code=200):
        raw = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def body(self):
        n = int(self.headers.get("Content-Length") or 0)
        if n > MAX_STORE:
            raise ValueError("zu groß")
        return json.loads(self.rfile.read(n).decode("utf-8") or "null") if n else None

    def end_headers(self):
        if not self.path.startswith("/api/") and (self.path in ("/", "/index.html") or self.path.endswith(".js") or self.path.endswith(".css")):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def route(self, method):
        if not self.allowed():
            return self.send_json({"error": "Nur über Home Assistant (Ingress) erreichbar."}, 403)
        p = self.path.split("?")[0]
        if not p.startswith("/api/"):
            if method != "GET":
                return self.send_json({"error": "nicht erlaubt"}, 405)
            return super().do_GET()
        try:
            if p == "/api/info" and method == "GET":
                o = options()
                return self.send_json({"addon": True, "version": VERSION, "ha": bool(SUP_TOKEN),
                                       "news": bool(o["anthropic_api_key"]), "updated": MARKET.get("updated", {})})
            if p == "/api/market" and method == "GET":
                return self.send_json(market_payload())
            if p == "/api/store" and method == "GET":
                return self.send_json(store_all())
            if p.startswith("/api/store/"):
                key = urllib.request.unquote(p[len("/api/store/"):])
                if not KEY_RE.match(key):
                    return self.send_json({"error": "Ungültiger Schlüssel"}, 400)
                if method == "PUT":
                    store_put(key, self.body())
                    return self.send_json({"ok": True})
                if method == "DELETE":
                    store_put(key, None)
                    return self.send_json({"ok": True})
            if p == "/api/news" and method == "POST":
                b = self.body() or {}
                return self.send_json(news(str(b.get("prompt", ""))))
            if p == "/api/indicators" and method == "GET":
                return self.send_json(indicator_level() or {})
            return self.send_json({"error": "unbekannt"}, 404)
        except ValueError as e:
            return self.send_json({"error": str(e)}, 400)
        except Exception as e:
            log("API-Fehler:\n" + traceback.format_exc())
            return self.send_json({"error": str(e)}, 500)

    def do_GET(self):
        self.route("GET")

    def do_PUT(self):
        self.route("PUT")

    def do_POST(self):
        self.route("POST")

    def do_DELETE(self):
        self.route("DELETE")


class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def main():
    os.makedirs(DATA_DIR, exist_ok=True)
    log("Hodlhafen", VERSION, "startet – Daten in", DATA_DIR, "– Port", PORT)
    threading.Thread(target=worker, daemon=True).start()
    Server(("0.0.0.0", PORT), Handler).serve_forever()


if __name__ == "__main__":
    main()
