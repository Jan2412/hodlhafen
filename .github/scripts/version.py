#!/usr/bin/env python3
"""Versionsverwaltung für die fertig gebauten Pakete.

Home Assistant bietet ein Update an, sobald sich `version` in hodlhafen/config.yaml auf main ändert.
Diese Zeile (und `image`) setzt deshalb nur der Ablauf paket.yml, nachdem das Paket nachweislich
öffentlich abrufbar ist. Von Hand erhöht werden VERSION in server/hodlhafen.py und das CHANGELOG.

  version.py lesen                  gibt VERSION aus
  version.py pruefen [BASIS]        VERSION passt zum CHANGELOG; config.yaml gegenüber BASIS nicht von Hand geändert
  version.py freigegeben            Exit 0, wenn config.yaml bereits auf Paket und VERSION zeigt
  version.py freigeben VERSION      trägt Version und Paket in config.yaml ein
"""
import pathlib
import re
import subprocess
import sys

IMAGE = "ghcr.io/jan2412/hodlhafen"
ROOT = pathlib.Path(__file__).resolve().parents[2]
CONFIG = ROOT / "hodlhafen/config.yaml"


def find(pattern, text):
    m = re.search(pattern, text, re.M)
    return m.group(1) if m else None


def code_version():
    v = find(r'^VERSION = "(\d+\.\d+\.\d+)"$', (ROOT / "hodlhafen/server/hodlhafen.py").read_text("utf-8"))
    if not v:
        sys.exit("VERSION in hodlhafen/server/hodlhafen.py nicht gefunden.")
    return v


def published(text):
    return find(r'^version: "?([\d.]+)"?\s*$', text), find(r'^image: "?([^"\s]+)"?\s*$', text)


def key(v):
    return tuple(int(x) for x in v.split("."))


def check(base):
    v = code_version()
    log = find(r"^## (\S+)", (ROOT / "hodlhafen/CHANGELOG.md").read_text("utf-8"))
    if log != v:
        sys.exit(f"Oberster CHANGELOG-Eintrag ist {log}, VERSION in hodlhafen.py ist {v}.")
    now = published(CONFIG.read_text("utf-8"))
    if base:
        old = published(subprocess.run(["git", "show", base + ":hodlhafen/config.yaml"], cwd=ROOT,
                                       check=True, capture_output=True, encoding="utf-8").stdout)
        if now != old:
            sys.exit(f"version/image in hodlhafen/config.yaml nicht von Hand ändern (main: {old}, hier: {now}).\n"
                     "Nur VERSION in server/hodlhafen.py und das CHANGELOG erhöhen. config.yaml passt der Ablauf "
                     "„Paket“ nach dem Zusammenführen an, sobald das Paket abrufbar ist.")
    if key(v) < key(now[0]):
        sys.exit(f"VERSION {v} ist älter als die freigegebene {now[0]}.")
    print(f"VERSION {v}, freigegeben {now[0]}")


def release(v):
    text = CONFIG.read_text("utf-8")
    old, image = published(text)
    if code_version() != v:
        sys.exit(f"main steht inzwischen auf {code_version()}, {v} wird nicht freigegeben.")
    if key(v) < key(old):
        sys.exit(f"{v} ist älter als die freigegebene {old}.")
    text = re.sub(r"^image:.*\n", "", text, flags=re.M)
    text = re.sub(r"^version:.*\n", f'version: "{v}"\nimage: {IMAGE}\n', text, count=1, flags=re.M)
    CONFIG.write_text(text, "utf-8")
    print(f"{old} ({image or 'Eigenbau'}) -> {v} ({IMAGE})")


def main(args):
    cmd = args[0] if args else ""
    if cmd == "lesen":
        print(code_version())
    elif cmd == "pruefen":
        check(args[1] if len(args) > 1 else None)
    elif cmd == "freigegeben":
        sys.exit(0 if published(CONFIG.read_text("utf-8")) == (code_version(), IMAGE) else 1)
    elif cmd == "freigeben" and len(args) == 2:
        release(args[1])
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
