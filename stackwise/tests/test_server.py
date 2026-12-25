"""Tests für den Add-on-Dienst ohne Netz: Datenquellen werden mit Beispielantworten nachgebildet."""
import datetime as dt, json, os, re, subprocess, sys, tempfile, importlib
D = tempfile.mkdtemp(); os.environ["STACKWISE_DATA"] = D
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "server"))
S = importlib.import_module("stackwise")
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
  "fees/recommended": {"fastestFee": 6, "halfHourFee": 4, "hourFee": 3, "economyFee": 2, "minimumFee": 1},
  "tip/height": 925000, "api/mempool": {"count": 4210, "vsize": 2100000},
  "difficulty-adjustment": {"progressPercent": 40.5, "difficultyChange": -1.2, "remainingBlocks": 1200, "estimatedRetargetDate": 1767000000000, "timeAvg": 590000},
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
ok(S.options()["ai_provider"] == "keiner" and not S.ai_ready(), "Standard: kein KI-Anbieter")
# Schlagzeilen: RSS 2.0 und Atom
RSS = """<?xml version="1.0"?><rss version="2.0"><channel><title>X</title>
<item><title>Bitcoin &amp;amp; Lightning: <b>neues</b> Hoch</title><link>https://ex.com/a</link><pubDate>Sun, 20 Dec 2026 10:00:00 +0000</pubDate></item>
<item><title>Ethereum upgrade lands</title><link>https://ex.com/b</link><pubDate>Sun, 20 Dec 2026 09:00:00 +0000</pubDate></item>
<item><title>Ohne Link</title></item>
<item><title>BTC fällt</title><link>javascript:alert(1)</link></item>
</channel></rss>""".encode("utf-8")
ATOM = """<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Miner verkaufen BTC</title>
<link rel="alternate" href="https://ex.org/c"/><updated>2026-12-20T11:30:00Z</updated></entry></feed>""".encode("utf-8")
r = S.parse_feed(RSS, "Q", False)
ok(len(r) == 2 and r[0]["title"] == "Bitcoin & Lightning: neues Hoch" and r[0]["date"] == "2026-12-20T10:00:00Z", "RSS gelesen, HTML entfernt", r)
ok(len(S.parse_feed(RSS, "Q", True)) == 1, "Bitcoin-Filter für allgemeine Seiten")
a = S.parse_feed(ATOM, "A", True)
ok(len(a) == 1 and a[0]["link"] == "https://ex.org/c" and a[0]["date"] == "2026-12-20T11:30:00Z", "Atom gelesen", a)
IMG = """<?xml version="1.0"?><rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel>
<item><title>Bitcoin A</title><link>https://ex.com/1</link><media:content url="https://img.ex.com/a.jpg" medium="image"/></item>
<item><title>Bitcoin B</title><link>https://ex.com/2</link><enclosure url="https://img.ex.com/b.png" type="image/png" length="1"/></item>
<item><title>Bitcoin C</title><link>https://ex.com/3</link><description>&lt;img src="https://img.ex.com/c.webp"&gt; Text</description></item>
<item><title>Bitcoin D</title><link>https://ex.com/4</link><media:thumbnail url="http://unsicher.ex.com/d.jpg"/></item>
<item><title>Bitcoin E</title><link>https://ex.com/5</link><enclosure url="https://ex.com/podcast.mp3" type="audio/mpeg"/></item>
</channel></rss>""".encode("utf-8")
im = {x["title"]: x["img"] for x in S.parse_feed(IMG, "I", False)}
ok(im == {"Bitcoin A": "https://img.ex.com/a.jpg", "Bitcoin B": "https://img.ex.com/b.png", "Bitcoin C": "https://img.ex.com/c.webp", "Bitcoin D": "", "Bitcoin E": ""},
   "Vorschaubilder aus media:content, enclosure und img; nur https, kein Audio", im)
S.save_json("live_headlines.json", [{"title": "Alt ohne Bild", "link": "https://ex.org/alt", "source": "Q", "date": "2099-01-01T00:00:00Z", "desc": ""}])
S.archive_headlines([{"title": "Alt ohne Bild", "link": "https://ex.org/alt", "source": "Q", "date": "2099-01-01T00:00:00Z", "desc": "", "img": "https://img.ex.org/x.jpg"},
                     {"title": "Neu", "link": "https://ex.org/neu", "source": "Q", "date": "2099-01-01T01:00:00Z", "desc": "", "img": ""}])
ha = S.load_json("live_headlines.json", [])
ok(len(ha) == 2 and ha[0]["img"] == "https://img.ex.org/x.jpg", "Schlagzeilen-Archiv trägt fehlende Bilder nach", ha)
class FakeResp:
    def __init__(self, b): self.b = b
    def read(self, n=-1): return self.b
    def __enter__(self): return self
    def __exit__(self, *x): return False
def fake_open(req, timeout=15):
    u = req.full_url
    if "bitcoinmagazine" in u: return FakeResp(RSS)
    if "cointelegraph" in u: return FakeResp(ATOM)
    if "btc-echo" in u: return FakeResp(RSS)  # Dublette zu Bitcoin Magazine
    raise OSError("offline")
orig_open = S.urllib.request.urlopen
S.urllib.request.urlopen = fake_open
hd = S.headlines(force=True)
S.urllib.request.urlopen = orig_open
ok([x["title"] for x in hd["items"]] == ["Miner verkaufen BTC", "Bitcoin & Lightning: neues Hoch", "Ethereum upgrade lands"], "Schlagzeilen sortiert, Dubletten entfernt", hd["items"])
ok(hd["errors"] == sorted(["Decrypt", "CoinDesk", "The Block", "Blockworks", "CryptoSlate", "Bitcoinist"]), "nicht erreichbare Feeds gemeldet", hd["errors"])
# KI-Anbieter
calls = []
def fake_post(url, body, headers=None, timeout=60):
    calls.append((url, body, headers))
    if "anthropic" in url: return {"content": [{"type": "text", "text": " Claude-Text "}], "stop_reason": "end_turn"}
    if len(calls) == 1 and "reasoning_effort" in body:
        raise S.urllib.error.HTTPError(url, 400, "bad", {}, None)
    return {"choices": [{"message": {"content": "Gratis-Text"}, "finish_reason": "stop"}]}
S.post_json = fake_post
def setopt(o):
    with open(os.path.join(D, "options.json"), "w") as f: json.dump(o, f)
setopt({"ai_provider": "groq", "ai_api_key": "k1", "ai_model": "", "check_minutes": 5})
o = S.options(); ok(S.ai_ready() and o["ai_model"] == "openai/gpt-oss-120b", "Groq-Standardmodell", o)
n = S.news("Hallo")
ok(n.get("text") == "Gratis-Text" and calls[0][0].startswith("https://api.groq.com/") and calls[0][2]["Authorization"] == "Bearer k1", "Groq über OpenAI-Schnittstelle", (n, calls[0][0]))
ok(len(calls) == 2 and "reasoning_effort" not in calls[1][1], "Wiederholung ohne reasoning_effort bei Fehler 400")
calls.clear(); setopt({"ai_provider": "gemini", "ai_api_key": "k2", "ai_model": "mein-modell"})
n = S.news("Hallo"); ok(calls[-1][0].startswith("https://generativelanguage.googleapis.com/") and calls[-1][1]["model"] == "mein-modell", "Gemini mit eigenem Modell", calls[-1][:2])
import io
def busy_post(url, body, headers=None, timeout=60):
    calls.append((url, body, headers))
    if body.get("model") == "gemini-flash-latest":
        raise S.urllib.error.HTTPError(url, 503, "busy", {}, io.BytesIO(b'{"error":{"code":503}}'))
    return {"choices": [{"message": {"content": "Lite-Text"}, "finish_reason": "stop"}]}
S.post_json = busy_post; calls.clear(); setopt({"ai_provider": "gemini", "ai_api_key": "k2", "ai_model": ""})
n = S.news("Hallo"); ok(n.get("text") == "Lite-Text" and calls[-1][1]["model"] == "gemini-flash-lite-latest", "Gemini überlastet: weiter mit Flash-Lite", (n, [c[1]["model"] for c in calls]))
def slow_post(url, body, headers=None, timeout=60):
    calls.append((url, body, timeout))
    if body.get("model") == "gemini-flash-latest": raise TimeoutError("The read operation timed out")
    return {"choices": [{"message": {"content": "Lite-Text"}, "finish_reason": "stop"}]}
S.post_json = slow_post; calls.clear()
n = S.news("Hallo"); ok(n.get("text") == "Lite-Text" and calls[0][2] == 40, "Gemini zu langsam: nach 40 s weiter mit Flash-Lite", (n, calls))
S.post_json = fake_post
calls.clear(); setopt({"anthropic_api_key": "alt"})
o = S.options(); n = S.news("Hallo")
ok(o["ai_provider"] == "anthropic" and n.get("text") == "Claude-Text" and calls[-1][2]["x-api-key"] == "alt", "alte Anthropic-Einstellung wird übernommen", (o, n))
setopt({"ai_provider": "gemini", "ai_api_key": ""}); ok(not S.ai_ready() and "error" in S.news("x"), "Anbieter ohne Schlüssel = aus")
# Live-Analyse: Ereignisse aus der KI-Antwort, Kursreaktion, Archiv
import datetime as _d, time
now = _d.datetime.now(_d.timezone.utc).replace(minute=0, second=0, microsecond=0)
iso = lambda t: t.strftime("%Y-%m-%dT%H:%M:%SZ")
S.save_json("live_headlines.json", [{"title": "Fed signalisiert weitere Zinserhöhung", "link": "https://ex.org/fed", "source": "Q", "date": iso(now - _d.timedelta(hours=30)), "desc": ""},
                                    {"title": "ETF-Abflüsse halten an", "link": "https://ex.org/etf", "source": "R", "date": iso(now - _d.timedelta(hours=20)), "desc": ""}])
S.headlines = lambda force=False: {"items": []}
S.PRICE_CACHE["7d"] = (time.time() + 9e9, [[int((now - _d.timedelta(hours=168 - i)).timestamp() * 1000), 40000 + 10 * i] for i in range(169)])
answer = {"lage": "Leicht schwächer", "titel": "Zinsangst", "zusammenfassung": "Die Fed drückt.", "ereignisse": [
  {"zeit": iso(now - _d.timedelta(hours=30))[:16] + "Z", "titel": "Fed bleibt hart", "text": "Die Fed signalisiert …", "richtung": "belastend", "einfluss": "hoch", "art": "ereignis", "thema": "Geldpolitik", "quellen": [2]},
  {"zeit": "kaputt", "titel": "ETF-Abflüsse", "text": "…", "richtung": "falsch", "einfluss": "mittel", "art": "randnotiz", "quellen": [1]}]}
S.news = lambda prompt, max_tokens=2000, limit=30000: {"text": "Hier: ```json\n" + json.dumps(answer) + "\n```"}
setopt({"ai_provider": "gemini", "ai_api_key": "k"})
S.LIVE_STATE["running"] = True; S.run_live_analysis()
lv = S.load_json("live.json", None)
ok(lv and lv["lage"] == "Leicht schwächer" and len(lv["events"]) == 2 and lv["events"][0]["dir"] == "neutral", "Live: Antwort gelesen, ungültige Richtung = neutral", lv)
fed = [e for e in lv["events"] if e["title"] == "Fed bleibt hart"][0]
ok(fed["sources"][0]["link"] == "https://ex.org/fed", "Live: Quellen über Nummern zugeordnet (neueste Meldung = Nr. 1)", fed["sources"])
etf = [e for e in lv["events"] if e["title"] == "ETF-Abflüsse"][0]
ok(etf["time"].startswith(iso(now - _d.timedelta(hours=20))[:13]), "Live: fehlende Zeit = Zeit der Quelle", etf["time"])
pl = S.live_payload("7d")
r = [e for e in pl["events"] if e["title"] == "Fed bleibt hart"][0]["reaction"]
ok(r and r["hours"] == 12 and abs(r["pct"] - (40000 + 10 * 150) / (40000 + 10 * 138) + 1) < 1e-9, "Live: Kursreaktion in 12 Std.", r)
S.run_live_analysis(); ok(len(S.load_json("live_events.json", [])) == 2, "Live: Archiv ohne Dubletten")
# Fehler der KI: gemeldet und nicht bei jeder Abfrage neu versucht
calls, ok_news, live_ok = [], S.news, S.load_json("live.json", None)
def wait_live():
    end = time.time() + 5
    while S.LIVE_STATE["running"] and time.time() < end:
        time.sleep(0.01)
S.news = lambda prompt, max_tokens=2000, limit=30000: calls.append(1) or {"error": "Kontingent erschöpft"}
S.save_json("live.json", dict(live_ok, time="2026-01-01T00:00:00Z"))
S.live_payload("7d"); wait_live()
q = [S.live_payload("7d") for _ in range(4)]; wait_live()
ok(len(calls) == 1 and not q[-1]["running"] and q[-1]["error"] == "Kontingent erschöpft", "Live: nach Fehler Pause, Fehler sichtbar", (len(calls), q[-1]["error"]))
S.live_payload("7d", force=True); wait_live(); ok(len(calls) == 2, "Live: „Neu analysieren“ versucht es sofort", len(calls))
S.LIVE_STATE["failed"] -= S.LIVE_RETRY; S.news = ok_news; S.live_payload("7d"); wait_live()
ok(S.LIVE_STATE["error"] is None and S.LIVE_STATE["failed"] == 0 and S.load_json("live.json", None)["time"] > "2026-01-02", "Live: nach der Pause neuer Versuch, Erfolg löscht den Fehler", S.LIVE_STATE)
S.news = lambda prompt, max_tokens=2000, limit=30000: {"text": "Kurs fiel wegen der Fed." if "Fed bleibt hart" in prompt and "Frage: Warum" in prompt else "?"}
ok(S.ask_chart("Warum fiel der Kurs?", "7d").get("text") == "Kurs fiel wegen der Fed.", "Frag den Chart bekommt Ereignisse und Frage")

S.save_json("live_headlines.json", S.load_json("live_headlines.json", []) + [{"title": "Notenbank überrascht", "link": "https://ex.org/nb", "source": "Q", "date": "2026-03-04T08:00:00Z", "desc": ""}])
S.save_json("live_events.json", S.load_json("live_events.json", []) + [{"time": "2026-03-06T10:00:00Z", "title": "Zinsschock", "dir": "belastend", "impact": "hoch", "text": "…"}])
seen = {}
S.news = lambda prompt, max_tokens=2000, limit=30000: seen.update(p=prompt) or {"text": "ok"}
ok(S.ask_history("Was war los?", "KONTEXT", "2026-03-05").get("text") == "ok" and "KONTEXT" in seen["p"] and "Zinsschock" in seen["p"] and "Notenbank überrascht" in seen["p"] and "Frage: Was war los?" in seen["p"],
   "Frag den Chart (Chart-Seite): Kontext, Ereignisse und Schlagzeilen rund um den Tag", seen.get("p", "")[-300:])
S.ask_history("Allgemein?", "K", None); ok("Zinsschock" not in seen["p"], "Frag den Chart ohne Tag: keine Tagesmeldungen")
ok("error" in S.ask_history("  ", "K", None), "Frag den Chart: leere Frage abgelehnt")

# Tägliche Sicherung von store.json
S.store_put("plan:a", {"x": 1})
S.store_put("plan:a", {"x": 2})
bdir = os.path.join(D, "backups"); names = sorted(os.listdir(bdir)) if os.path.isdir(bdir) else []
ok(len(names) == 1 and json.load(open(os.path.join(bdir, names[0]))).get("plan:a") != {"x": 2} and S.store_all()["plan:a"] == {"x": 2},
   "eine Sicherung pro Tag, vom Stand vor dem ersten Speichern", names)
for i in range(20):
    open(os.path.join(bdir, "store-2000-01-%02d.json" % (i + 1)), "w").write("{}")
os.remove(os.path.join(bdir, names[0])); S.store_put("plan:a", {"x": 3})
ok(len(os.listdir(bdir)) == S.BACKUP_DAYS, "alte Sicherungen werden gelöscht", len(os.listdir(bdir)))
# Sicherungen auflisten und zurückspielen
S.store_put("purchases", [1, 2, 3])
bl = S.backups_list()
ok(bl and bl[0]["name"] > bl[-1]["name"] and all("purchases" in x for x in bl), "Sicherungen neueste zuerst", bl[:2])
target = next(x["name"] for x in bl if x["date"] == dt.date.today().isoformat())
before = S.store_all()
r = S.backup_restore(target)
ok(r["ok"] and S.store_all() == json.load(open(os.path.join(bdir, target))), "Sicherung zurückgespielt")
ok(any(x["before_restore"] and json.load(open(os.path.join(bdir, x["name"]))) == before for x in S.backups_list()), "Stand vor dem Zurückspielen gesichert")
for bad in ["../store.json", "store.json", "store-2020-01-01.json/../../x", ""]:
    try:
        S.backup_restore(bad); ok(False, "ungültiger Name abgelehnt", bad)
    except ValueError:
        pass

# Netzwerk
n = S.market_payload()["net"]
ok(n["fees"]["fast"] == 6 and n["height"] == 925000 and n["mempool"]["count"] == 4210 and n["diff"]["change"] == -1.2, "Netz: Gebühren, Höhe, Mempool", n)
ok(n["halving"]["height"] == 1050000 and n["halving"]["blocks"] == 125000 and n["halving"]["subsidy"] == 3.125, "Netz: Halving", n["halving"])
hi = S.halving_info(1049999, 600, now=0); ok(hi["blocks"] == 1 and hi["eta"] == 600, "Netz: Halving-Schätzung", hi)
st = {e: (v, a) for e, v, a in S.ha_states({}, dt.date(2026, 12, 21))}
ok(st["sensor.stackwise_gebuehr_schnell"][0] == 6 and st["sensor.stackwise_halving_bloecke"][0] == 125000 and st["sensor.stackwise_halving_datum"][0].startswith("2029"), "HA: Netzwerk-Sensoren", [st.get("sensor.stackwise_halving_datum")])

# Gesamtvermögen und Kurse
ok(S.pick_symbol([{"symbol": "IWDA.AS"}, {"symbol": "EUNL.DE"}])["symbol"] == "EUNL.DE" and S.pick_symbol([{"symbol": "X"}])["symbol"] == "X" and S.pick_symbol([]) is None, "Kurs: Xetra bevorzugt")
_y = S.yahoo
S.yahoo = lambda url: {"quotes": [{"symbol": "IWDA.AS", "shortname": "iShares World"}, {"symbol": "EUNL.DE", "longname": "iShares Core MSCI World"}]} if "search" in url else {"chart": {"result": [{"meta": {"regularMarketPrice": 105.5, "currency": "EUR", "regularMarketTime": 1766300000}}]}}
q = S.quote("IE00B4L5Y983"); ok(q["symbol"] == "EUNL.DE" and q["price"] == 105.5 and q["name"].startswith("iShares Core"), "Kurs: ISIN aufgelöst", q)
try:
    S.quote("<script>"); ok(False, "Kurs: ungültige Eingabe abgelehnt")
except ValueError:
    pass
def _hist(url):
    if "search" in url:
        return {"quotes": [{"symbol": "IE000XBYQE47.SG", "shortname": "Amundi MSCI World UCITS ETF DR "}]}
    if "range=5d" in url or "IE000XBYQE47" in url:
        return {"chart": {"result": [{"meta": {"regularMarketPrice": 20.0, "currency": "EUR"}, "indicators": {"quote": [{}]}}]}}
    return {"chart": {"result": [{"meta": {"gmtoffset": 3600}, "timestamp": [1764543600, 1767222000, 1769900400], "indicators": {"quote": [{"close": [80.0, None, 100.0]}]}}]}}
S.yahoo = _hist
hq = S.quote_history("IE000XBYQE47")
ok(hq["ref"] == "EUNL.DE" and hq["prices"] == {"2025-12-01": 16.0, "2026-02-01": 20.0}, "Kurs: früherer Verlauf ersatzweise vom selben Index", hq)
ok(S.quote("btc-eur")["symbol"] == "BTC-EUR", "Kurs: Bitcoin in Euro ohne Suche", S.QUOTES)
S.QUOTES.clear(); ok(S.quote_history("EUNL.DE")["ref"] is None and S.quote_history("EUNL.DE")["prices"]["2025-12-01"] == 80.0, "Kurs: eigener Verlauf", S.QHIST)
S.yahoo = lambda url: {"chart": {"result": [{"meta": {"gmtoffset": 3600, "regularMarketPrice": 16.4, "currency": "EUR", "longName": "Amundi Core MSCI World UCITS ETF Dist"} if "/MWOE.DE" in url else {}, "timestamp": [1764543600, 1767222000], "indicators": {"quote": [{"close": [15.0, 16.0]}]},
    "events": {"dividends": {"1770710400": {"amount": 0.175416, "date": 1770710400}}}}]}}
hq = S.quote_history("IE000CNSFAR2")
ok(hq["ref"] is None and hq["symbol"] == "MWOE.DE" and hq["prices"]["2025-12-01"] == 15.0 and hq["dividends"] == {"2026-02-10": 0.175416}, "Kurs: Amundi MSCI World mit eigenem Verlauf und Ausschüttungen", hq)
ok(S.pick_symbol([{"symbol": "IE000QIF5N15.SG"}, {"symbol": "ETFGLO.MI"}])["symbol"] == "ETFGLO.MI" and S.pick_symbol([{"symbol": "IE000QIF5N15.SG"}])["symbol"] == "IE000QIF5N15.SG", "Kurs: Stuttgart ohne Verlauf nur als letzte Wahl")
def _early(url):
    if "WLD.PA" in url and _early.down: raise OSError("offline")
    t, c = ([1672700400, 1682028000, 1682287200], [300.0, 400.0, 410.0]) if "WLD.PA" in url else ([1682028000, 1682287200], [80.0, 81.0])
    return {"chart": {"result": [{"meta": {"gmtoffset": 3600, "regularMarketPrice": 81.0, "currency": "EUR"}, "timestamp": t, "indicators": {"quote": [{"close": c}]}}]}}
_early.down = False; S.yahoo = _early
hq = S.quote_history("LU2572257124")
ok(hq["symbol"] == "AHYQ.DE" and hq["ref"] is None and hq["early"] == {"ref": "WLD.PA", "to": "2023-04-20"} and hq["prices"] == {"2023-01-03": 60.0, "2023-04-20": 80.0, "2023-04-23": 81.0}, "Kurs: vor dem ersten eigenen Kurs dient ein anderer Fonds", hq)
_early.down = True; S.QHIST.clear(); hq = S.quote_history("LU2572257124")
ok(hq["early"] is None and len(hq["prices"]) == 2, "Kurs: ohne Ersatzfonds bleiben die eigenen Kurse", hq)
ok(not S.WORLD_RE.search("iShares MSCI World Small Cap UCITS ETF") and S.WORLD_RE.search("Xtrackers MSCI World UCITS ETF 1C"), "Kurs: nur der normale MSCI World")
S.yahoo = _y
st = {e: (v, a) for e, v, a in S.ha_states({"ha:snapshot": {"btc": 1.0, "cost": 1}, "ha:vermoegen": {"assets": 100000, "debt": 50000, "target": 30}}, dt.date(2026, 12, 21))}
ok(abs(st["sensor.stackwise_nettovermoegen"][0] - (100000 + 43566 - 50000)) < 0.01 and st["sensor.stackwise_bitcoin_anteil"][0] == round(43566 / 143566 * 100, 1), "HA: Nettovermögen und Bitcoin-Anteil", st.get("sensor.stackwise_nettovermoegen"))

# Sensoren für Home Assistant
st = {e: (v, a) for e, v, a in S.ha_states({}, dt.date(2026, 12, 21))}
ok(st["sensor.stackwise_kurs"][0] == 43566 and "sensor.stackwise_bestand" not in st, "HA: Kurs ohne Käufe", list(st))
fv = st["sensor.stackwise_fair_value"][0]
ok(125000 < fv < 145000, "HA: Fair Value heute in EUR", fv)
ok(st["sensor.stackwise_zyklusphase"][0] == "Korrektur" and st["sensor.stackwise_zyklusphase"][1]["naechstes_jahr"] == "Erholung", "HA: Zyklusphase", st["sensor.stackwise_zyklusphase"])
snap = {"btc": 1.5, "cost": 30000, "free": [["2025-03-01", 1.0], ["2026-12-21", 0.2], ["2027-02-01", 0.3]], "updated": "2026-12-21"}
st = {e: (v, a) for e, v, a in S.ha_states({"ha:snapshot": snap, "pl:floor": 0.35}, dt.date(2026, 12, 21))}
ok(abs(st["sensor.stackwise_wert"][0] - 1.5 * 43566) < 0.01 and abs(st["sensor.stackwise_gewinn"][0] - (1.5 * 43566 - 30000)) < 0.01, "HA: Wert und Gewinn", st["sensor.stackwise_gewinn"])
ok(st["sensor.stackwise_steuerfrei"][0] == 1.0, "HA: steuerfrei nur nach Ablauf der Haltefrist (Stichtag heute zählt noch nicht)", st["sensor.stackwise_steuerfrei"])
nx = st["sensor.stackwise_naechste_steuerfrei"]
ok(nx[0] == "2026-12-22" and nx[1]["menge_btc"] == 0.2 and nx[1]["in_tagen"] == 1, "HA: nächste steuerfreie Menge", nx)
ok(st["sensor.stackwise_fair_value"][1]["unteres_band_faktor"] == 0.35, "HA: eigener Bandfaktor", st["sensor.stackwise_fair_value"][1])
sent = []
S.SUP_TOKEN = "t"; S.post_json = lambda url, body, headers=None, timeout=60: sent.append((url, body, headers))
S.store_put("ha:snapshot", snap)
ok(S.ha_publish() and len(sent) == len(S.HA["entities"]) >= 10 and sent[0][2]["Authorization"] == "Bearer t" and sent[0][0].startswith("http://supervisor/core/api/states/sensor.stackwise_"), "HA: Meldung an den Supervisor", len(sent))
S.SUP_TOKEN = ""

# Beschädigter Datenstand: Datei aufheben, neueste lesbare Sicherung nehmen
bdir = S.path("backups")
S.store_put("purchases", [{"id": "gut"}])
json.dump({"purchases": [{"id": "alt"}]}, open(os.path.join(bdir, "store-2020-01-01.json"), "w")); os.utime(os.path.join(bdir, "store-2020-01-01.json"), (1, 1))
json.dump({"purchases": [{"id": "neu"}]}, open(os.path.join(bdir, "store-2099-01-01.json"), "w")); os.utime(os.path.join(bdir, "store-2099-01-01.json"), (4e9, 4e9))
open(os.path.join(bdir, "store-2099-01-02.json"), "w").write("{kaputt"); os.utime(os.path.join(bdir, "store-2099-01-02.json"), (4.1e9, 4.1e9))
open(S.path("store.json"), "w").write('{"purchases": [{"id"')
S.store_put("cur", "EUR"); s = S.store_all()
bad = [n for n in os.listdir(D) if n.startswith("store-defekt-")]
ok(s["purchases"][0]["id"] == "neu" and s["cur"] == "EUR", "Speicher: beschädigte Datei durch neueste Sicherung ersetzt", s)
ok(len(bad) == 1 and open(S.path(bad[0])).read().startswith('{"purchases"'), "Speicher: beschädigte Datei bleibt erhalten", bad)

# Stände „vor dem Zurückspielen“ verdrängen keine Tagessicherungen
for i in range(20):
    for n in ("store-2030-01-%02d.json", "store-2030-02-%02dT1200-vorher.json"):
        open(os.path.join(bdir, n % (i + 1)), "w").write("{}")
S.prune_backups(); names = os.listdir(bdir)
ok(len([n for n in names if "vorher" in n]) == S.BACKUP_DAYS and len([n for n in names if "vorher" not in n]) == S.BACKUP_DAYS, "Sicherungen: getrennt gezählt", sorted(names))

# Vollständige Sicherung
for n in os.listdir(bdir): os.remove(os.path.join(bdir, n))
ev = lambda t, d="2026-01-02": {"time": d + "T10:00:00Z", "title": t}
S.save_json("live_events.json", [ev("Eins")]); S.save_json("live_headlines.json", [{"link": "l1", "date": "2026-01-01"}])
S.store_put("in:fire", {"btc": 1}); full = json.loads(json.dumps(S.full_export())); S.store_put("in:fire", {"btc": 9}); before = S.store_all()
S.save_json("live_events.json", [ev("eins!"), ev("Zwei", "2026-01-03")]); S.save_json("live_headlines.json", [])
S.full_import(full)
ok(S.store_all() == full["store"] and [e["title"] for e in S.load_json("live_events.json", [])] == ["eins!", "Zwei"] and len(S.load_json("live_headlines.json", [])) == 1, "Vollsicherung: Stand ersetzt, Archiv ergänzt", S.load_json("live_events.json", []))
ok(any(json.load(open(os.path.join(bdir, n))) == before for n in os.listdir(bdir) if "vorher" in n), "Vollsicherung: bisheriger Stand aufgehoben")
for bad in ({}, None, {"store": {}}, {"store": []}, {"store": {"a/b": 1}}, {"store": {"a": 1}, "events": [{"x": 1}]}):
    try: S.full_import(bad); ok(False, "Vollsicherung: ungültige Datei abgelehnt", bad)
    except ValueError: pass
ok(S.store_all() == full["store"], "Vollsicherung: ungültige Datei ändert nichts")

# Schlüssel des Notfallordners
kf = S.path(S.NOTFALL_KEYS); K2 = "QUFB" * 10 + "QUE="
ok(S.notfall_keys() == {"current": None, "keys": {}} and not os.path.exists(kf), "Schlüssel: Abfrage legt keinen an")
r1 = S.notfall_keys(create=True); r2 = S.notfall_keys(create=True)
ok(r1 == r2 and len(r1["keys"]) == 1 and os.stat(kf).st_mode & 0o777 == 0o600, "Schlüssel: einmal angelegt, nur für den Dienst lesbar", r1)
r3 = S.notfall_keys({"alt1": K2, r1["current"]: K2})
ok(r3["current"] == r1["current"] and r3["keys"][r1["current"]] == r1["keys"][r1["current"]] and r3["keys"]["alt1"] == K2, "Schlüssel: ergänzt, nie überschrieben")
for bad in ({"alt2": "kurz"}, {"../x": K2}, {"alt2": 5}, [1]):
    try: S.notfall_keys(bad); ok(False, "Schlüssel: ungültiger abgelehnt", bad)
    except ValueError: pass
S.full_import(dict(full, notfallKeys={"neu1": K2})); ok("neu1" in S.notfall_keys()["keys"], "Schlüssel: kommt mit der Vollsicherung an")
ok(not any(r1["keys"][r1["current"]] in json.dumps(x) for x in (S.store_all(), S.full_export())), "Schlüssel: steht nicht im Datenstand")
open(kf, "w").write("{kaputt")
try: S.notfall_keys(create=True); ok(False, "Schlüssel: beschädigte Datei nicht ersetzt")
except ValueError: ok(open(kf).read() == "{kaputt", "Schlüssel: beschädigte Datei bleibt")
os.remove(kf)

# Zugriff: als Add-on nur über Ingress, auch wenn das Supervisor-Token fehlt
h = S.Handler.__new__(S.Handler); h.client_address = ("172.30.33.5", 1)
opt, had = S.path("options.json"), os.path.exists(S.path("options.json"))
if had: os.rename(opt, opt + ".weg")
ok(h.allowed(), "Zugriff: lokaler Test ohne Home Assistant")
json.dump({}, open(opt, "w")); ok(not h.allowed(), "Zugriff: anderes Add-on gesperrt")
h.client_address = (S.INGRESS_IP, 1); ok(h.allowed(), "Zugriff: Ingress erlaubt")
os.remove(opt)
if had: os.rename(opt + ".weg", opt)
print("%d Fehler" % len(fails)); sys.exit(1 if fails else 0)
