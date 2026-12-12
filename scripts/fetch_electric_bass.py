#!/usr/bin/env python3
"""Fetch the electric bass the funk and rock styles play, from Karoryfer Pastabass (CC0).

Downloads one take per note of the "fetuccine" set (a fingered Bass VI on flatwound strings, neck pickup,
recorded direct) from github.com/sfzinstruments/karoryfer.pastabass, every three half steps from E1 to G3,
trims each to a short note with a fade, converts it to MP3 with ffmpeg and names it by the pitch it sounds
(the library names its files an octave above it: "e2" sounds E1). Writes assets/samples/ebass/. Run
scripts/make_sprites.py afterwards to build the file the site loads.

  python3 scripts/fetch_electric_bass.py            # fetch and convert
  python3 scripts/fetch_electric_bass.py --dry-run  # list what it would fetch

Needs ffmpeg (and curl, or a Python with SSL certificates). Plain Python 3.
"""

import argparse
import shutil
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from fetch_drum_samples import convert, download  # noqa: E402

REPO = "https://raw.githubusercontent.com/sfzinstruments/karoryfer.pastabass/master/samples/fetuccine"
OUT = Path(__file__).resolve().parents[1] / "assets" / "samples" / "ebass"
# The library's file name (an octave above the sound) and the sounding pitch the site names it by.
NOTES = [("e2", "E1"), ("g2", "G1"), ("bb2", "Bb1"), ("db3", "Db2"), ("e3", "E2"), ("g3", "G2"), ("bb3", "Bb2"), ("db4", "Db3"), ("e4", "E3"), ("g4", "G3")]
LAYER = 3  # of four velocity layers, soft to hard
SECONDS = 2.0

LICENSE = """# Electric bass samples

From Pastabass by Karoryfer Samples (the "fetuccine" set: a fingered Squier Bass VI on flatwound
strings, neck pickup, recorded direct), released under Creative Commons Zero (CC0 1.0):
https://github.com/sfzinstruments/karoryfer.pastabass

One velocity layer and one round robin per note, every three half steps from E1 to G3, trimmed to
two seconds and converted to MP3 by scripts/fetch_electric_bass.py. Files are named by the pitch
they sound (the library names its files an octave higher).
"""


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    jobs = [(f"{REPO}/{src}_vl{LAYER}_rr1.wav", f"{name}.mp3") for src, name in NOTES]
    if args.dry_run:
        for url, name in jobs:
            print(name, "<-", url)
        return
    if not shutil.which("ffmpeg"):
        sys.exit("ffmpeg is needed: brew install ffmpeg")
    OUT.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        for url, name in jobs:
            src = Path(tmp) / "in.wav"
            download(url, src)
            convert(src, OUT / name, SECONDS, True)
            print("wrote", name)
    (OUT / "LICENSE.md").write_text(LICENSE)
    print(f"{len(jobs)} samples in {OUT}")
    print("now run: python3 scripts/make_sprites.py")


if __name__ == "__main__":
    main()
