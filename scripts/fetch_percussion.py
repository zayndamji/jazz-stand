#!/usr/bin/env python3
"""Fetch the hand percussion used by the Latin and Caribbean styles and add it to the drum kit.

Downloads the takes listed in PERCUSSION, all CC0: congas, shaker, cowbell, guiro and claves from the
Versilian Community Sample Library (github.com/sgossner/VCSL), and a conga slap from Sassaby's
"Percussion Samples" pack on Freesound (its public HQ preview). Trims each to a short one-shot, converts
to MP3 with ffmpeg into assets/samples/drums/, adds the sounds to assets/samples/drums/kit.json (the kit's
own sounds stay as they are) and adds the sources to its LICENSE.md. Run scripts/make_sprites.py afterwards
to build the file the site loads.

  python3 scripts/fetch_percussion.py            # fetch and convert
  python3 scripts/fetch_percussion.py --dry-run  # list what it would fetch

Needs ffmpeg (and curl, or a Python with SSL certificates). Plain Python 3.
"""

import argparse
import json
import shutil
import sys
import tempfile
from pathlib import Path
from urllib.parse import quote

sys.path.insert(0, str(Path(__file__).resolve().parent))
from fetch_drum_samples import convert, download  # noqa: E402

VCSL = "https://raw.githubusercontent.com/sgossner/VCSL/master/"
OUT = Path(__file__).resolve().parents[1] / "assets" / "samples" / "drums"


def vcsl(path: str) -> str:
    return VCSL + quote(path, safe="/,")


CONGA = "Membranophones/Struck Membranophones/Conga/"
SHAKER = "Idiophones/Struck Idiophones/Shaker, Small/"
COWBELL = "Idiophones/Struck Idiophones/Cowbells/"
GUIRO = "Idiophones/Struck Idiophones/Guiro/Legacy/"
CLAVES = "Idiophones/Struck Idiophones/Claves/"

# sound: (seconds, [velocity layers soft to hard, each a list of round-robin source URLs])
PERCUSSION = {
    "conga": (0.8, [[vcsl(f"{CONGA}Conga_HitN_v{v}_rr{r}_Sum.wav") for r in (1, 2)] for v in (1, 2, 3)]),
    "congaLow": (1.0, [[vcsl(f"{CONGA}Tumba_HitN_v{v}_rr{r}_Sum.wav") for r in (1, 2)] for v in (1, 2, 3, 4)]),
    "congaSlap": (0.5, [["https://cdn.freesound.org/previews/512/512065_2771755-hq.mp3"]]),
    "shaker": (0.35, [[vcsl(f"{SHAKER}Mid_ShakerDouble_Up_rr{r}.wav") for r in (1, 2)], [vcsl(f"{SHAKER}Mid_ShakerDouble_Down_rr{r}.wav") for r in (1, 2)]]),
    "cowbell": (0.8, [[vcsl(f"{COWBELL}Cowbell1_Normal_v2_rr1_Mid.wav")], [vcsl(f"{COWBELL}Cowbell1_Normal_v3_rr1_Mid.wav")], [vcsl(f"{COWBELL}Cowbell1_Hit_v4_rr1_Mid.wav")]]),
    "guiro": (0.5, [[vcsl(f"{GUIRO}{name}.wav") for name in ("guiro_short", "guiro_short2", "guiro_short3", "guiro_short4")]]),
    "claves": (0.4, [[vcsl(f"{CLAVES}Claves1_Hit_v{v}_rr1_Mid.wav")] for v in (1, 2, 3)]),
}

LICENSE = """
## Hand percussion

Congas, shaker, cowbell, guiro and claves from the Versilian Community Sample Library by Versilian
Studios, released under Creative Commons Zero (CC0 1.0): https://github.com/sgossner/VCSL

The conga slap is "Cona(A)-Slap" by Sassaby, from the "Percussion Samples" pack on Freesound, released
under Creative Commons Zero (CC0 1.0): https://freesound.org/people/Sassaby/sounds/512065/

Trimmed and converted to MP3 by scripts/fetch_percussion.py.
"""


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    if not args.dry_run and not shutil.which("ffmpeg"):
        sys.exit("ffmpeg is needed: brew install ffmpeg")
    kit_path = OUT / "kit.json"
    kit = json.loads(kit_path.read_text()) if kit_path.exists() else {}
    jobs = []
    for sound, (seconds, layers) in PERCUSSION.items():
        kit[sound] = []
        for v, takes in enumerate(layers, 1):
            names = []
            for r, url in enumerate(takes, 1):
                name = f"{sound}-v{v}-r{r}.mp3"
                names.append(name)
                jobs.append((url, name, seconds))
            kit[sound].append(names)
    if args.dry_run:
        for url, name, _ in jobs:
            print(name, "<-", url)
        return
    OUT.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        for url, name, seconds in jobs:
            src = Path(tmp) / ("in" + Path(url).suffix)
            download(url, src)
            convert(src, OUT / name, seconds, True)
            print("wrote", name)
    kit_path.write_text(json.dumps(kit, indent=1) + "\n")
    license_path = OUT / "LICENSE.md"
    text = license_path.read_text() if license_path.exists() else ""
    if "## Hand percussion" not in text:
        license_path.write_text(text.rstrip("\n") + "\n" + LICENSE)
    print(f"{len(jobs)} samples in {OUT}")
    print("now run: python3 scripts/make_sprites.py")


if __name__ == "__main__":
    main()
