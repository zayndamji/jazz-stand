#!/usr/bin/env python3
"""Fetch the electric bass the funk and rock styles play, from Karoryfer Pastabass (CC0).

Downloads one take per note of the "fetuccine" set (a fingered Bass VI on flatwound strings, neck pickup,
recorded direct) from github.com/sfzinstruments/karoryfer.pastabass, every three half steps from E1 to G3,
tunes each to its note (the takes sound up to 30 cents sharp) and brings each to the same level (the low notes
are up to 10 dB softer as recorded), trims it to a short note with a fade, converts it to MP3 with ffmpeg and
names it by the pitch it sounds (the library names its files an octave above it: "e2" sounds E1). Writes assets/samples/ebass/. Run
scripts/make_sprites.py afterwards to build the file the site loads.

  python3 scripts/fetch_electric_bass.py            # fetch and convert
  python3 scripts/fetch_electric_bass.py --dry-run  # list what it would fetch

Needs ffmpeg (and curl, or a Python with SSL certificates) and numpy.
"""

import argparse
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from fetch_drum_samples import convert, download  # noqa: E402

REPO = "https://raw.githubusercontent.com/sfzinstruments/karoryfer.pastabass/master/samples/fetuccine"
OUT = Path(__file__).resolve().parents[1] / "assets" / "samples" / "ebass"
# The library's file name (an octave above the sound) and the sounding pitch the site names it by.
NOTES = [("e2", "E1"), ("g2", "G1"), ("bb2", "Bb1"), ("db3", "Db2"), ("e3", "E2"), ("g3", "G2"), ("bb3", "Bb2"), ("db4", "Db3"), ("e4", "E3"), ("g4", "G3")]
LAYER = 3  # of four velocity layers, soft to hard
SECONDS = 2.0
RATE = 44100
# Every note's level over its first half second, in dBFS RMS (the takes run from -25 to -16 dB).
LEVEL = -18.0
PCS = {"C": 0, "Db": 1, "D": 2, "Eb": 3, "E": 4, "F": 5, "Gb": 6, "G": 7, "Ab": 8, "A": 9, "Bb": 10, "B": 11}


def midi(name: str) -> int:
    return 12 * (int(name[-1]) + 1) + PCS[name[:-1]]


def read(path: Path) -> np.ndarray:
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-ac", "1", "-ar", str(RATE), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32)


def pitch(y: np.ndarray, near: float) -> float:
    """The sustain's fundamental in Hz (0.2 to 1.2 s in), by autocorrelation near the expected frequency."""
    seg = y[int(0.2 * RATE) : int(1.2 * RATE)].astype(np.float64)
    seg = seg - seg.mean()
    ac = np.fft.irfft(np.abs(np.fft.rfft(seg, 2 * len(seg))) ** 2)[: len(seg)]
    lo, hi = int(RATE / (near * 1.12)), int(RATE / (near / 1.12))
    k = lo + int(np.argmax(ac[lo:hi]))
    # Parabolic interpolation around the peak for a fraction of a sample.
    a, b, c = ac[k - 1], ac[k], ac[k + 1]
    return RATE / (k + 0.5 * (a - c) / (a - 2 * b + c))


def tune_and_level(src: Path, dst: Path, name: str) -> tuple[float, float]:
    """Shift a take to its note and to LEVEL; returns the cents and dB it moved."""
    y = read(src)
    want = 440.0 * 2 ** ((midi(name) - 69) / 12)
    cents = 1200 * np.log2(pitch(y, want) / want)
    rms = 20 * np.log10(np.sqrt(np.mean(y[: RATE // 2] ** 2)) + 1e-12)
    gain = LEVEL - rms
    ratio = 2 ** (-cents / 1200)
    # resampled to RATE first: asetrate retunes by reinterpreting the rate, so a 48 kHz source would also drop 147 cents
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(src), "-af", f"aresample={RATE},asetrate={RATE * ratio:.3f},aresample={RATE},volume={gain:.2f}dB", "-ar", str(RATE), str(dst)], check=True)
    return float(cents), float(gain)

LICENSE = """# Electric bass samples

From Pastabass by Karoryfer Samples (the "fetuccine" set: a fingered Squier Bass VI on flatwound
strings, neck pickup, recorded direct), released under Creative Commons Zero (CC0 1.0):
https://github.com/sfzinstruments/karoryfer.pastabass

One velocity layer and one round robin per note, every three half steps from E1 to G3, tuned to the
note (resampled), brought to one level, trimmed to two seconds and converted to MP3 by
scripts/fetch_electric_bass.py. Files are named by the pitch they sound (the library names its
files an octave higher).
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
            src, tuned = Path(tmp) / "in.wav", Path(tmp) / "tuned.wav"
            download(url, src)
            cents, gain = tune_and_level(src, tuned, name[:-4])
            convert(tuned, OUT / name, SECONDS, True)
            print(f"wrote {name}: tuned {-cents:+.0f} cents, level {gain:+.1f} dB")
    (OUT / "LICENSE.md").write_text(LICENSE)
    print(f"{len(jobs)} samples in {OUT}")
    print("now run: python3 scripts/make_sprites.py")


if __name__ == "__main__":
    main()
