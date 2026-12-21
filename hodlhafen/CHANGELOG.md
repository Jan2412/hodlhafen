## 1.5.0

- Plan-Check prüft jetzt auch Entnahme- und Buy-Borrow-Die-Pläne: Start mit dem Bestand aus dem Plan, deine Käufe und Verkäufe seit dem Speichern verschieben das Ist. „Entnahme im Rahmen“ zählt Monate, in denen du nicht mehr verkauft hast als geplant.
- Neu im Plan-Check: „Was heißt das für mein Ziel?“. Ansparpläne zeigen, wann du den Endbestand des Plans mit deinem Ist-Stand erreichst (früher oder später als geplant). Entnahmeplan: wie lange das Geld reicht. BBD: höchster LTV und Margin-Call-Jahr.
- Weitere Kennzahlen: Wert heute, Eingezahlt bzw. Entnommen jeweils gegen den Plan, durchschnittlicher Kaufkurs.
- Abgleich mit einem echten Bitvavo-Export 2025: Bestand, Einstand, steuerfreie Menge, nächste Freiwerdung und Verlustposten stimmen mit der Referenz überein. Einziger Unterschied: Hodlhafen zieht die Netzwerkgebühr bei Auszahlungen ab (0,0000316 BTC), so wie sie tatsächlich anfällt.

## 1.4.0

- Stress-Test wie in der Referenz: Ein Crash „im Jahr X“ senkt den Kurs dieses Jahres; danach erholt sich der Kurs log-linear vom Tief zum Modellkurs. „Crash nächstes Jahr“ im BBD-Beispiel jetzt 242 % statt 123 % höchster LTV (Referenz 241 %). Gespeicherte eigene Crashs wirken damit ein Jahr früher als bisher.
- Belastungsgrenze und „ungünstigster Zeitpunkt“ prüfen jetzt auch das erste und letzte Planjahr.
- Entnahmeplan: neues Lebensereignis „Einmalige Einnahme“ (z. B. Erbschaft).

## 1.3.0

- Haushaltsplan mit Partner wie in der Referenz: Der gemeinsame Ruhestand beginnt, wenn beide aufgehört haben zu arbeiten. Bis dahin läuft die ETF-Sparrate weiter.
- Neu: Bitcoin-Bestand und Bitcoin-Sparrate des Partners. Jede Person spart in Bitcoin bis zu ihrem eigenen Ruhestand.
- Entfällt: „Einkommen Partner im Ruhestand“ (in gespeicherten Plänen wird der Wert ignoriert).
- „Vermögen zum Ruhestand“ zeigt den Stand am Ende des letzten Sparjahres.

## 1.2.1

- Zyklus-Kursmodell neu kalibriert: Jahreskurse 2030–2049 liegen jetzt unter 1 % an der Referenz (vorher bis 3 %). Entnahmeplan: Rest 0,243 statt 0,246 BTC.
- Haushaltsplan: ETF-Sparbetrag wird zum Jahresbeginn angelegt, Bitcoin im laufenden Jahr zum heutigen Kurs gekauft. Das Geld reicht damit wie in der Referenz bis 2051 (vorher 2050).
- Meine Käufe: unvollständige Einträge bringen die Seite nicht mehr zum Absturz.

## 1.2.0

- Meine Daten: Tagessicherungen auflisten und mit einem Klick zurückspielen. Der Stand davor wird ebenfalls gesichert.
- Bitvavo-Import mit echtem Export geprüft und korrigiert: Gebühren wurden beim Kauf doppelt gezählt, Auszahlungen enthielten die Netzwerkgebühr zweimal.
- Geräteabgleich: Im Add-on gelöschte Einträge verschwinden jetzt auch aus dem Browser-Zwischenspeicher anderer Geräte.

## 1.1.1

- Tägliche Sicherung des Datenstands im Add-on (letzte 14 Tage), zusätzlich zu den Home-Assistant-Backups.
- Abruf der Funding Rate blockiert die App nicht mehr, während die Antwort von Binance aussteht.
- Automatische Tests für Rechenkerne und Steuerlogik; Tests und Add-on-Prüfung laufen bei jedem Push auf GitHub.
- Aufgeräumt: interne Namen vereinheitlicht, unnötige Dateien entfernt.

## 1.1.0

- Live-News: Bitcoin-Schlagzeilen aus offenen RSS-Feeds, ganz ohne Schlüssel (Standard).
- KI-Einordnung wahlweise über Gemini oder Groq (kostenloses Kontingent) oder Claude. Neue Einstellungen: KI-Anbieter, API-Schlüssel, Modell.
- Die KI bezieht die Schlagzeilen in ihre Einordnung ein.

## 1.0.4

- Altersvorsorge-Vergleich: Sparplan startet im laufenden Jahr (erste Raten zum heutigen Kurs), Endwert zum 1.1. des letzten Sparjahres.
- ETF und Vorsorgeprodukte: Jahresrendite ÷ 12 als Monatszins.

## 1.0.3
- Letzte Reste der Benachrichtigungen entfernt; das Add-on braucht keinen Zugriff mehr auf Home-Assistant-Dienste.
- Monte-Carlo-Simulation neu abgestimmt (Jahresschritte ab heute, φ = 0,5, σ = 0,5).

## 1.0.2
- Aufgeräumte Seitenleiste: einklappbare Gruppen, kompaktere Einträge.

## 1.0.1
- Benachrichtigungen und Alarme entfernt – Hodlhafen ist ein reines Planungswerkzeug.
- „Pro“-Markierungen entfernt, Name Hodlhafen.

## 1.0.0
- Erste Version.
