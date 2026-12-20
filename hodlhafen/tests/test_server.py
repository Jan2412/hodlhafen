"""Tests für den Add-on-Dienst ohne Netz: Datenquellen werden mit Beispielantworten nachgebildet."""
import datetime as dt, json, os, re, subprocess, sys, tempfile, importlib
D = tempfile.mkdtemp(); os.environ["STAPEL_DATA"] = D
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "server"))
S = importlib.import_module("hodlhafen")
here = os.path.dirname(os.path.abspath(__file__))
root = next(r for r in [os.path.join(here, "..", ".."), os.path.join(here, "..", "app")] if os.path.exists(os.path.join(r, "data", "market.js")))
fails = []
def ok(c, m, v=""):
    if not c: fails.append(m); print("✗", m, v)
# Beispieldaten aus dem App-Snapshot
js = open(os.path.join(root, "data/market.js")).read()
w = [x.split(":") for x in re.search(r'var w = "([^"]+)"', js).group(1).split(",")]
f = [x.split(":") for x in re.search(r'var f = "([^"]+)"', js).group(1).split(",")]
G = dt.date(2009, 1, 1)
def iso(d): return (G + dt.timedelta(days=int(d))).isoformat() + "T00:00:00.000000000Z"
cm = {"data": [{"time": iso(r[0]), "PriceUSD": r[1], "CapMVRVCur": r[2] or None, "HashRate": str(float(r[3]) * 1e6)} for r in w]}
# Tageswerte nachbilden: jede Woche 7× wiederholen, damit die 7er-Auswahl wieder die Wochenwerte ergibt
cmd = {"data": [x for r in cm["data"] for x in [r] * 7]}
fng = {"data": [{"timestamp": str(int((dt.datetime(2009, 1, 1) + dt.timedelta(days=int(x[0]))).timestamp())), "value": x[1]} for r in f for x in [r] * 7][::-1]}
FIX = {
  "coingecko": {"bitcoin": {"usd": 46479, "eur": 43566, "chf": 40455}},
  "blockchain": {"values": [{"x": int((dt.datetime(2020, 1, 1) + dt.timedelta(days=4 * i)).timestamp()), "y": 7000 + i} for i in range(300)]},
  "coinmetrics": cmd, "alternative": fng,
  "premiumIndex": {"lastFundingRate": "0.000083"}, "fundingRate": [{"fundingRate": "0.000035"}] * 21,
}
def fake_get(url, timeout=25):
    for k, v in FIX.items():
        if k in url: return v
    raise RuntimeError("unerwartet " + url)
S.get_json = fake_get
S.refresh_market(force=True)
m = S.market_payload()
ok(m["spot"]["EUR"] == 43566, "Spot", m["spot"])
ok(len(m["weekly"]) == len(w), "Wochenreihe vollständig", (len(m["weekly"]), len(w)))
ok(m["weekly"][-1][1] == 47070, "letzte Woche", m["weekly"][-1])
ok(abs(m["now"]["funding"] - 0.0035) < 1e-9 and abs(m["now"]["fundingLast"] - 0.0083) < 1e-9, "Funding", m["now"])
ok(m["fng"][-1][1] == 13, "F&G heute", m["fng"][-1])
ok(len(m["history"]) >= 300, "Historie", len(m["history"]))
lv = S.indicator_level()
ok(lv and lv["label"] == "Kaufzone" and abs(lv["total"] - 4.83) < 0.01, "Gesamtsignal wie App (4,83 Kaufzone)", lv)
# Speicher
S.store_put("purchases", [{"id": "k1", "type": "buy", "date": "2024-01-01", "btc": 0.01}])
ok(S.store_all()["purchases"][0]["id"] == "k1", "Speicher schreibt und liest")
S.store_put("purchases", None); ok("purchases" not in S.store_all(), "Speicher löscht")
ok(not hasattr(S, "notify") and not hasattr(S, "check_alarms"), "keine Benachrichtigungsfunktionen mehr")
# News ohne Schlüssel
ok("error" in S.news("x"), "News ohne Schlüssel meldet Fehler")
print("%d Fehler" % len(fails)); sys.exit(1 if fails else 0)
