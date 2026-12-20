# Hodlhafen

Persönlicher Bitcoin-Ruhestandsplaner als Home-Assistant-Add-on: Rechner (DCA, FIRE, Buy-Borrow-Die, Entnahme, Haushalt) mit Power-Law-Kursmodellen, Stress-Test und Monte Carlo, Buchungsliste mit Steuerplaner, Plan-Check, Indikatoren, Charts und Tools.

## Wo liegen meine Daten?

Alles, was du in Hodlhafen einträgst (Käufe, Wallets, Pläne), speichert das Add-on in seinem Datenordner auf deinem Home-Assistant-Rechner. Der Ordner ist Teil jeder Home-Assistant-Sicherung. Die App öffnest du über die Seitenleiste – nur mit deinem Home-Assistant-Login.

Nach außen gehen nur Abfragen von Marktdaten (CoinGecko, Binance, blockchain.com, Coin Metrics, alternative.me) und – nur mit API-Schlüssel – die Marktzahlen für Live-News an Anthropic.

## Einstellungen

| Option | Bedeutung |
|---|---|
| Anthropic-API-Schlüssel | optional, für die KI-Einordnung unter Live-News |
| Claude-Modell | Modell für Live-News |
| Kurs-Aktualisierung | Minuten zwischen zwei Abfragen des Live-Kurses |

## Daten aus dem Browser übernehmen

Hast du Hodlhafen vorher im Browser oder als Claude-Artifact genutzt: dort „Meine Daten → Als Datei sichern“, dann im Add-on unter „Meine Daten → Wiederherstellen“ einlesen.

Rechenhilfe, keine Anlage-, Steuer- oder Rechtsberatung.
