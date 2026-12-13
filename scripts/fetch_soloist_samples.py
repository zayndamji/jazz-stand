#!/usr/bin/env python3
"""Fetch the samples a transcribed soloist's line plays on (a tenor sax...), one instrument per entry in SOLOISTS.

For each note of the instrument's entry: downloads the take, tunes it to its note and brings it to one level (the
shared retune in fetch_electric_bass.py), matches its harmonics to the entry's tone target if it has one (each of
harmonics 2 to 8 moved by an EQ band at its frequency to the target's level against the fundamental, two passes, then a
roll-off past the eighth: a sample has one pitch, so its overtones can be matched one by one, which a filter on the
site can't) and levels it again, trims it to a held note with a fade, converts it to MP3 with ffmpeg and names it by the pitch it sounds.
Writes assets/samples/<instrument>/ and its LICENSE.md. Run scripts/make_sprites.py afterwards, then copy the
LICENSE.md to public/samples/<instrument>/. The site plays it once src/audio/sounds.ts has an entry for the sprite and
src/chart/instruments.ts a soloist naming it.

  python3 scripts/fetch_soloist_samples.py tenor            # fetch and convert
  python3 scripts/fetch_soloist_samples.py tenor --dry-run  # list what it would fetch

Needs ffmpeg (and curl, or a Python with SSL certificates) and numpy.
"""

import argparse
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from urllib.parse import quote

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import fetch_electric_bass  # noqa: E402
from fetch_drum_samples import convert, download  # noqa: E402
from fetch_electric_bass import RATE, midi, read, tune_and_level  # noqa: E402

ROOT = Path(__file__).resolve().parents[1] / "assets" / "samples"
VCSL = "https://raw.githubusercontent.com/sgossner/VCSL/master/"

# instrument: url (with {src}, the library's note name), notes [(library name, sounding pitch)], seconds, level (dBFS
# RMS over the first half second), license (LICENSE.md), tone: {MIDI: [harmonics 2-8 in dB against the fundamental]}
# anchors interpolated by pitch (optional).
SOLOISTS = {
    "tenor": {
        # VCSL's Tenor Saxophone, Non-Vibrato, the softer of its two layers (Brett's tenor). The library names its files
        # an octave under the sound ("G#1" sounds Ab2); its notes above F#5 are altissimo, left out.
        "url": VCSL + "Aerophones/Reed Aerophones/Tenor Saxophone/Non-Vibrato/BrettTenor_NV_Main_{src}_vl2_rr1.wav",
        "notes": [("G#1", "Ab2"), ("A#1", "Bb2"), ("C2", "C3"), ("D2", "D3"), ("E2", "E3"), ("F#2", "Gb3"), ("G#2", "Ab3"), ("A#2", "Bb3"),
                  ("C3", "C4"), ("D3", "D4"), ("E3", "E4"), ("F#3", "Gb4"), ("G#3", "Ab4"), ("A#3", "Bb4"), ("C4", "C5"), ("D4", "D5"),
                  ("E4", "E5"), ("F#4", "Gb5")],
        "seconds": 4.5,
        "level": -18.0,
        # Stan Getz's tenor on 'Tis Autumn (1952), his notes' median harmonics by register measured on the record's stem
        # (context/transcribing-a-horn.md), smoothed: a round, fundamental-heavy tone. The samples' second harmonic ran up
        # to 11 dB over the fundamental (C4), which reads an octave high.
        "tone": {56: [-6, -19, -31, -26, -34, -44, -50], 64: [-10, -22, -28, -32, -38, -44, -45], 72: [-13, -17, -24, -36, -41, -45, -55]},
        "license": """# Tenor saxophone samples

From the Versilian Community Sample Library by Versilian Studios (Tenor Saxophone, Non-Vibrato, played by
Brett), released under Creative Commons Zero (CC0 1.0): https://github.com/sgossner/VCSL

One take per note (the softer velocity layer), every whole tone from Ab2 to F#5, tuned to the note (resampled),
its harmonics 2 to 8 equalized toward a target tone, brought to one level, trimmed to 4.5 seconds and converted to
MP3 by scripts/fetch_soloist_samples.py. Files are named by the pitch they sound (the library names its files an
octave lower).
""",
    },
}

HARMONICS = 8          # harmonics matched (2 to 8), against the fundamental
BOOST, CUT = 6.0, 30.0  # the most an EQ band moves a harmonic up or down


def target_at(tone: dict, m: int) -> np.ndarray:
    """The tone target at MIDI m: linear between the anchors, the nearest one outside them."""
    keys = sorted(tone)
    if m <= keys[0]: return np.array(tone[keys[0]], float)
    if m >= keys[-1]: return np.array(tone[keys[-1]], float)
    hi = next(k for k in keys if k >= m); lo = max(k for k in keys if k <= m)
    w = 0 if hi == lo else (m - lo) / (hi - lo)
    return (1 - w) * np.array(tone[lo], float) + w * np.array(tone[hi], float)


def harmonics(path: Path, hz: float) -> np.ndarray:
    """Harmonics 1 to HARMONICS of the sustain (0.4 to 2 s in), in dB against the fundamental."""
    y = read(path)[int(0.4 * RATE):int(2.0 * RATE)]
    S = np.abs(np.fft.rfft(y * np.hanning(len(y)), 1 << 17)); fr = np.fft.rfftfreq(1 << 17, 1 / RATE)
    h = np.array([S[(fr > k * hz * 0.97) & (fr < k * hz * 1.03)].max() for k in range(1, HARMONICS + 1)])
    h = 20 * np.log10(h + 1e-12)
    return h - h[0]


def match_tone(src: Path, dst: Path, name: str, tone: dict) -> float:
    """EQ a tuned take's harmonics 2..HARMONICS toward the tone target (two passes) and roll off past them; returns the
    largest remaining miss in dB."""
    hz = 440.0 * 2 ** ((midi(name) - 69) / 12)
    want = target_at(tone, midi(name))
    gains = np.zeros(HARMONICS - 1)
    cur = src
    for _ in range(2):
        miss = want - harmonics(cur, hz)[1:]
        gains = np.clip(gains + miss, -CUT, BOOST)
        bands = ",".join(f"equalizer=f={k * hz:.1f}:t=h:w={0.4 * hz:.1f}:g={g:.1f}" for k, g in zip(range(2, HARMONICS + 1), gains))
        roll = f"lowpass=f={(HARMONICS + 1) * hz:.0f}:p=2"
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(src), "-af", f"{bands},{roll}", "-ar", str(RATE), str(dst)], check=True)
        cur = dst
    return float(np.max(np.abs(want - harmonics(dst, hz)[1:])))


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("instrument", choices=sorted(SOLOISTS))
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    spec = SOLOISTS[args.instrument]
    out = ROOT / args.instrument
    jobs = [(quote(spec["url"].format(src=src), safe=":/"), name) for src, name in spec["notes"]]
    if args.dry_run:
        for url, name in jobs:
            print(f"{name}.mp3 <- {url}")
        return
    if not shutil.which("ffmpeg"):
        sys.exit("ffmpeg is needed: brew install ffmpeg")
    fetch_electric_bass.LEVEL = spec["level"]
    out.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        for url, name in jobs:
            src, tuned, shaped = Path(tmp) / "in.wav", Path(tmp) / "tuned.wav", Path(tmp) / "shaped.wav"
            download(url, src)
            cents, gain = tune_and_level(src, tuned, name)
            note = f"tuned {-cents:+.0f} cents, level {gain:+.1f} dB"
            if spec.get("tone"):
                miss = match_tone(tuned, shaped, name, spec["tone"])
                # the EQ moves each take's loudness its own way: level it again, or the line's dynamics follow the samples
                leveled = Path(tmp) / "leveled.wav"
                y = read(shaped)
                rms = 20 * np.log10(np.sqrt(np.mean(y[: RATE // 2] ** 2)) + 1e-12)
                subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(shaped), "-af", f"volume={spec['level'] - rms:.2f}dB", str(leveled)], check=True)
                tuned = leveled
                note += f", harmonics within {miss:.1f} dB of the tone, level {spec['level'] - rms:+.1f} dB after"
            convert(tuned, out / f"{name}.mp3", spec["seconds"], True)
            print(f"wrote {name}.mp3: {note}")
    (out / "LICENSE.md").write_text(spec["license"])
    print(f"{len(jobs)} samples in {out}")
    print(f"now run: python3 scripts/make_sprites.py, and copy {out / 'LICENSE.md'} to public/samples/{args.instrument}/")


if __name__ == "__main__":
    main()
