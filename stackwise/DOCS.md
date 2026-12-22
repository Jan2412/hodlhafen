# Stackwise

Persönlicher Bitcoin-Ruhestandsplaner als Home-Assistant-Add-on: Rechner (DCA, FIRE, Buy-Borrow-Die, Entnahme, Haushalt) mit Power-Law-Kursmodellen, Stress-Test und Monte Carlo, Buchungsliste mit Steuerplaner, Plan-Check, Indikatoren, Charts und Tools.

## Umzug von Hodlhafen

Stackwise hieß bis Version 1.23.1 Hodlhafen. Für Home Assistant ist es ein eigenes Add-on mit eigenem Datenordner. So ziehen deine Daten um:

1. Hodlhafen auf 1.23.1 aktualisieren, dann „Meine Daten → Als Datei sichern“.
2. In Stackwise unter „Meine Daten“ die Datei wählen und „Ersetzen …“ drücken.
3. Die Zeile „Aktuell gespeichert“ in beiden Apps vergleichen. Hodlhafen erst danach deinstallieren.
4. KI-Anbieter und Schlüssel in den Add-on-Einstellungen neu eintragen, falls du sie nutzt.
5. Dashboards und Automationen von `sensor.hodlhafen_…` auf `sensor.stackwise_…` umstellen, der hintere Teil bleibt gleich. Die alten Sensoren verschwinden nach der Deinstallation mit dem nächsten Neustart von Home Assistant.

## Wo liegen meine Daten?

Alles, was du in Stackwise einträgst (Käufe, Wallets, Pläne), speichert das Add-on in seinem Datenordner auf deinem Home-Assistant-Rechner. Der Ordner ist Teil jeder Home-Assistant-Sicherung. Zusätzlich legt das Add-on einmal am Tag eine Sicherung des Datenstands an und behält die letzten 14 Tage. Die App öffnest du über die Seitenleiste – nur mit deinem Home-Assistant-Login.

Nach außen gehen nur Abfragen von Marktdaten (CoinGecko, Binance, blockchain.com, Coin Metrics, alternative.me), der Abruf öffentlicher Nachrichten-Feeds (Bitcoin Magazine, Cointelegraph, BTC-ECHO, Decrypt) und – nur wenn du einen KI-Anbieter einstellst – Marktzahlen und Schlagzeilen an diesen Anbieter.

## Was läuft im Hintergrund?

Solange das Add-on läuft, holt es alle paar Minuten den Bitcoin-Kurs und etwa alle sechs Stunden die Kurse deiner ETF (Yahoo Finance, abgefragt wird nur die ISIN). Dabei trägt es fällige Sparplan-Käufe ein, merkt sich den Monatsstand deines Vermögens und aktualisiert die Sensoren in Home Assistant. Sind Kurse nicht erreichbar, versucht es das Add-on eine Stunde später erneut. War es länger aus, holt es fehlende Sparplan-Käufe beim nächsten Start nach.

## Einstellungen

| Option | Bedeutung |
|---|---|
| KI-Anbieter | `keiner` (Standard): Live-News zeigt Schlagzeilen und Zahlen ohne KI. `gemini` oder `groq`: kostenloses Kontingent mit eigenem Schlüssel. `anthropic`: Claude, kostenpflichtig. |
| API-Schlüssel | Schlüssel des gewählten Anbieters (Gemini: aistudio.google.com, Groq: console.groq.com, Anthropic: console.anthropic.com) |
| Modell | leer = Standardmodell des Anbieters |
| Kurs-Aktualisierung | Minuten zwischen zwei Abfragen des Live-Kurses |

## Daten aus dem Browser übernehmen

Hast du die App vorher im Browser oder als Claude-Artifact genutzt: dort „Meine Daten → Als Datei sichern“, dann im Add-on unter „Meine Daten → Wiederherstellen“ einlesen.

Rechenhilfe, keine Anlage-, Steuer- oder Rechtsberatung.
