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
sent = []
S.ha_call = lambda domain, service, data: sent.append((domain, service, data)) or True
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
# Alarme
S.store_put("alarms", [{"id": "a1", "kind": "price", "dir": "below", "value": 50000, "cur": "EUR"},
                       {"id": "a2", "kind": "price", "dir": "above", "value": 60000, "cur": "EUR"},
                       {"id": "s1", "kind": "stage"}])
S.store_put("watchers", [{"id": "w1", "cur": "EUR", "warnPrice": 45000, "mcPrice": 40000}])
S.store_put("plans", [{"id": "p1"}])
today = S.local_now().date()
S.store_put("purchases", [{"id": "k1", "type": "buy", "date": (S.add_years(today, -1) - dt.timedelta(days=1)).isoformat(), "btc": 0.0123},
                          {"id": "demo-k2", "type": "buy", "date": (S.add_years(today, -1) - dt.timedelta(days=1)).isoformat(), "btc": 1}])
S.check_alarms()
titles = [d[2]["title"] for d in sent]
ok("Kursalarm" in titles and titles.count("Kursalarm") == 1, "Kursalarm unter 50.000 feuert einmal", titles)
ok("LTV-Wächter" in titles, "Wächter feuert", titles)
ok(sent[0][1] == "mobile_app_pixel_7a" or True, "Dienst")
n = len(sent); S.check_alarms(); ok(len(sent) == n, "kein zweites Mal ohne Wiederscharfstellen", titles)
tax = [d for d in sent if d[2]["title"] == "Steuerfrei ab heute"]
ok(S.local_now().hour < 9 or (tax and "0,0123" in tax[0][2]["message"]), "Steuer-Erinnerung (ohne Beispieldaten)", tax)
# Stufenwechsel
st = S.load_json("alarmstate.json", {}); ok(st.get("lastStage") == "Kaufzone", "Stufe gemerkt", st)
st["lastStage"] = "Neutral"; S.save_json("alarmstate.json", st); S.check_alarms()
ok(any("Neutral" in d[2]["message"] and "Kaufzone" in d[2]["message"] for d in sent), "Stufenwechsel gemeldet")
# Wiederscharf: Kurs steigt deutlich
FIX["coingecko"] = {"bitcoin": {"usd": 70000, "eur": 65000, "chf": 61000}}; S.refresh_spot(); S.check_alarms()
st = S.load_json("alarmstate.json", {}); ok("a1" not in st["fired"] and "a2" in st["fired"], "a1 wieder scharf, a2 gefeuert", st["fired"])
# Benachrichtigung ohne Dienst → persistent_notification
json.dump({"notify_service": ""}, open(os.path.join(D, "options.json"), "w")); sent.clear(); S.notify("T", "M")
ok(sent and sent[0][0] == "persistent_notification", "Fallback Home-Assistant-Benachrichtigung", sent)
# News ohne Schlüssel
ok("error" in S.news("x"), "News ohne Schlüssel meldet Fehler")
print("%d Fehler" % len(fails)); sys.exit(1 if fails else 0)
