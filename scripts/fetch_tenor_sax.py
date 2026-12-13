#!/usr/bin/env python3
"""Fetch the tenor saxophone a horn transcription's line plays on, from the Versilian Community Sample Library (CC0).

Downloads one take per note of the "Non-Vibrato" set (Brett's tenor, the softer of its two velocity layers) from
github.com/sgossner/VCSL, every whole tone from Ab2 to F#5 (the horn's range; the library's higher notes are
altissimo), tunes each to its note, brings each to the same level, trims it to a held note with a fade, converts it
to MP3 with ffmpeg and names it by the pitch it sounds (the library names its files an octave below it: "G#1"
sounds Ab2). Writes assets/samples/tenor/. Run scripts/make_sprites.py afterwards to build the file the site loads.

  python3 scripts/fetch_tenor_sax.py            # fetch and convert
  python3 scripts/fetch_tenor_sax.py --dry-run  # list what it would fetch

Needs ffmpeg (and curl, or a Python with SSL certificates) and numpy.
"""

import argparse
import shutil
import sys
import tempfile
from pathlib import Path
from urllib.parse import quote

sys.path.insert(0, str(Path(__file__).resolve().parent))
from fetch_drum_samples import convert, download  # noqa: E402
from fetch_electric_bass import tune_and_level  # noqa: E402

import fetch_electric_bass  # noqa: E402

REPO = "https://raw.githubusercontent.com/sgossner/VCSL/master/Aerophones/Reed Aerophones/Tenor Saxophone/Non-Vibrato/"
OUT = Path(__file__).resolve().parents[1] / "assets" / "samples" / "tenor"
# The library's note name (an octave under the sound) and the sounding pitch the site names the file by.
NOTES = [("G#1", "Ab2"), ("A#1", "Bb2"), ("C2", "C3"), ("D2", "D3"), ("E2", "E3"), ("F#2", "Gb3"), ("G#2", "Ab3"), ("A#2", "Bb3"),
         ("C3", "C4"), ("D3", "D4"), ("E3", "E4"), ("F#3", "Gb4"), ("G#3", "Ab4"), ("A#3", "Bb4"), ("C4", "C5"), ("D4", "D5"),
         ("E4", "E5"), ("F#4", "Gb5")]
LAYER = 2  # of the two velocity layers (2 and 3), the softer
SECONDS = 4.5
# Every note's level over its first half second, in dBFS RMS.
LEVEL = -18.0

LICENSE = """# Tenor saxophone samples

From the Versilian Community Sample Library by Versilian Studios (Tenor Saxophone, Non-Vibrato, played by
Brett), released under Creative Commons Zero (CC0 1.0): https://github.com/sgossner/VCSL

One take per note (the softer velocity layer), every whole tone from Ab2 to F#5, tuned to the note (resampled),
brought to one level, trimmed to 4.5 seconds and converted to MP3 by scripts/fetch_tenor_sax.py. Files are named by
the pitch they sound (the library names its files an octave lower).
"""


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    jobs = [(REPO_URL(f"BrettTenor_NV_Main_{src}_vl{LAYER}_rr1.wav"), f"{name}.mp3") for src, name in NOTES]
    if args.dry_run:
        for url, name in jobs:
            print(name, "<-", url)
        return
    if not shutil.which("ffmpeg"):
        sys.exit("ffmpeg is needed: brew install ffmpeg")
    fetch_electric_bass.LEVEL = LEVEL
    OUT.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        for url, name in jobs:
            src, tuned = Path(tmp) / "in.wav", Path(tmp) / "tuned.wav"
            download(url, src)
            cents, gain = tune_and_level(src, tuned, name[:-4])
            convert(tuned, OUT / name, SECONDS, True)
            print(f"wrote {name}: tuned {-cents:+.0f} cents, level {gain:+.1f} dB")
    (OUT / "LICENSE.md").write_text(LICENSE)
    print(f"{len(jobs)} samples in {OUT}")
    print("now run: python3 scripts/make_sprites.py")


def REPO_URL(name: str) -> str:
    return quote(REPO + name, safe=":/")


if __name__ == "__main__":
    main()
