# Hodlhafen

Persönlicher Bitcoin-Ruhestandsplaner als Home-Assistant-Add-on: Rechner (DCA, FIRE, Buy-Borrow-Die, Entnahme, Haushalt) mit Power-Law-Kursmodellen, Stress-Test und Monte Carlo, Buchungsliste mit Steuerplaner, Plan-Check, Indikatoren, Charts und Tools.

## Wo liegen meine Daten?

Alles, was du in Hodlhafen einträgst (Käufe, Wallets, Pläne), speichert das Add-on in seinem Datenordner auf deinem Home-Assistant-Rechner. Der Ordner ist Teil jeder Home-Assistant-Sicherung. Zusätzlich legt das Add-on einmal am Tag eine Sicherung des Datenstands an und behält die letzten 14 Tage. Die App öffnest du über die Seitenleiste – nur mit deinem Home-Assistant-Login.

Nach außen gehen nur Abfragen von Marktdaten (CoinGecko, Binance, blockchain.com, Coin Metrics, alternative.me), der Abruf öffentlicher Nachrichten-Feeds (Bitcoin Magazine, Cointelegraph, BTC-ECHO, Decrypt) und – nur wenn du einen KI-Anbieter einstellst – Marktzahlen und Schlagzeilen an diesen Anbieter.

## Einstellungen

| Option | Bedeutung |
|---|---|
| KI-Anbieter | `keiner` (Standard): Live-News zeigt Schlagzeilen und Zahlen ohne KI. `gemini` oder `groq`: kostenloses Kontingent mit eigenem Schlüssel. `anthropic`: Claude, kostenpflichtig. |
| API-Schlüssel | Schlüssel des gewählten Anbieters (Gemini: aistudio.google.com, Groq: console.groq.com, Anthropic: console.anthropic.com) |
| Modell | leer = Standardmodell des Anbieters |
| Kurs-Aktualisierung | Minuten zwischen zwei Abfragen des Live-Kurses |

## Daten aus dem Browser übernehmen

Hast du Hodlhafen vorher im Browser oder als Claude-Artifact genutzt: dort „Meine Daten → Als Datei sichern“, dann im Add-on unter „Meine Daten → Wiederherstellen“ einlesen.

Rechenhilfe, keine Anlage-, Steuer- oder Rechtsberatung.
