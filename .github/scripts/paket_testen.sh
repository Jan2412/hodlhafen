#!/usr/bin/env bash
# Startet ein gebautes Paket und prüft Version, Speichern und den Erhalt der Daten.
# Aufruf: paket_testen.sh PAKET VERSION PLATTFORM [ALTES_PAKET]
# Mit ALTES_PAKET schreibt zuerst die alte Fassung die Daten, dann übernimmt die neue denselben Datenordner.
set -euo pipefail
paket=$1 version=$2 plattform=$3 alt=${4:-$1}
name=hodlhafen-test daten=$(mktemp -d)
aufraeumen() { docker stop "$name" >/dev/null 2>&1 && docker rm "$name" >/dev/null 2>&1 || true; }
trap aufraeumen EXIT

starten() {
  aufraeumen
  docker run -d --name "$name" --platform "$plattform" -v "$daten:/data" "$1" >/dev/null
  for _ in $(seq 60); do
    if abfrage GET /api/info >/dev/null 2>&1; then return; fi
    sleep 2
  done
  docker logs "$name"
  echo "::error::$1 ($plattform) startet nicht"
  exit 1
}

# Im Container abfragen: von außen lässt der Dienst nur Home Assistant zu.
abfrage() {
  docker exec "$name" python3 -c '
import sys, urllib.request
m, p, b = sys.argv[1], sys.argv[2], sys.argv[3].encode() if len(sys.argv) > 3 else None
r = urllib.request.Request("http://127.0.0.1:8099" + p, data=b, method=m, headers={"Content-Type": "application/json"})
print(urllib.request.urlopen(r, timeout=20).read().decode())' "$@"
}

starten "$alt"
abfrage PUT /api/store/pakettest '{"wert":"bleibt erhalten"}'
starten "$paket"
abfrage GET /api/info | grep -F "\"$version\""
abfrage GET /api/store/pakettest | grep -F "bleibt erhalten"
abfrage GET / | grep -i "<title>.*Hodlhafen"
echo "OK: $paket ($plattform), Version $version, Daten übernommen von $alt"
