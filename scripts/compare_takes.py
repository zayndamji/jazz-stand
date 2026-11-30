#!/usr/bin/env python3
"""Compare site takes of one tune: the audio lined up by each take's bar 1, and what the analyzers read from each.

  python3 scripts/compare_takes.py tunes/<id>/analysis/check-realtime.webm tunes/<id>/analysis/check-fast.webm [more] [--timeline]

Each take needs its .json beside it (record-site.js, record-fast.js and check-fast-recording.js write them). Every
take is compared with the first: whether the files are the same bytes, the residual of the decoded audio (48 kHz,
both channels) lined up by bar 1 and at the best lag within 60 ms (the lag is how far the first take's bar 1 is
off), and the numbers analyze-profile (and, with --timeline, analyze-timeline) prints for each: the largest
differences and a table of the main ones. With --realign, a take whose bar 1 is off by more than a millisecond (the
best lag) is analyzed again with its bar 1 moved by the lag, which tells a wrong bar 1 from a different band.
Needs ffmpeg and numpy.
"""
import argparse
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

RATE = 48000
ROOT = Path(__file__).resolve().parent.parent


def decode(path: Path) -> np.ndarray:
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-f", "f32le", "-ac", "2", "-ar", str(RATE), "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).reshape(-1, 2).astype(np.float64)


def info(path: Path) -> dict:
    return json.loads(path.with_suffix(".json").read_text())


def db(x: float) -> float:
    return round(20 * np.log10(x), 1) if x > 0 else float("-inf")


def residual(a: np.ndarray, b: np.ndarray) -> float:
    n = min(len(a), len(b))
    return db(np.sqrt(np.mean((a[:n] - b[:n]) ** 2) / np.mean(a[:n] ** 2)))


def best_lag(a: np.ndarray, b: np.ndarray, most: int) -> int:
    """Samples b lags a by (cross-correlation of the mono mix over the first 30 s)."""
    n = min(len(a), len(b), 30 * RATE)
    x, y = a[:n].mean(1), b[:n].mean(1)
    size = 1 << (2 * n - 1).bit_length()
    c = np.fft.irfft(np.fft.rfft(y, size) * np.conj(np.fft.rfft(x, size)), size)
    lags = np.concatenate([np.arange(0, most + 1), np.arange(-most, 0)])
    return int(lags[np.argmax(c[lags])])


def analyze(path: Path, command: str, out: Path, shift: float = 0.0) -> dict:
    d = info(path)
    bar1 = round(d["bar1"] + shift, 4)
    args = [str(ROOT / "scripts/musictoolkit"), command, str(path), "--bpm", str(d["bpm"]), "--bar1", str(bar1), "--form", str(d["formBars"])]
    if d.get("beatsPerBar", 4) != 4:
        args += ["--beats", str(d["beatsPerBar"])]
    subprocess.run(args + ["-o", str(out)], capture_output=True, check=True)
    return json.loads(out.read_text())


def flatten(x, prefix=""):
    if isinstance(x, dict):
        for k, v in x.items():
            yield from flatten(v, f"{prefix}.{k}" if prefix else k)
    elif isinstance(x, list):
        for i, v in enumerate(x):
            yield from flatten(v, f"{prefix}[{i}]")
    elif isinstance(x, (int, float)) and not isinstance(x, bool) and x is not None:
        yield prefix, float(x)


MAIN = ["band_share_db", "per_band", "swing"]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("takes", nargs="+", type=Path)
    ap.add_argument("--timeline", action="store_true", help="also compare analyze-timeline")
    ap.add_argument("--realign", action="store_true", help="analyze a take again with its bar 1 moved by the best lag")
    a = ap.parse_args()
    takes = a.takes
    first = takes[0]
    ref = decode(first)
    ref_bar1 = info(first)["bar1"]
    commands = ["analyze-profile"] + (["analyze-timeline"] if a.timeline else [])
    tmp = tempfile.TemporaryDirectory()
    results = {cmd: [analyze(t, cmd, Path(tmp.name) / f"{i}-{cmd}.json") for i, t in enumerate(takes)] for cmd in commands}
    print(f"reference: {first} (bar 1 at {ref_bar1} s)")
    for i, take in enumerate(takes[1:], 1):
        audio = decode(take)
        bar1 = info(take)["bar1"]
        x = ref[int(round(ref_bar1 * RATE)):]
        y = audio[int(round(bar1 * RATE)):]
        lag = best_lag(x, y, int(0.06 * RATE))
        y_lagged = y[lag:] if lag >= 0 else np.concatenate([np.zeros((-lag, 2)), y])
        same = first.read_bytes() == take.read_bytes()
        print(f"\n{take} (bar 1 at {bar1} s)")
        print(f"  same bytes: {same}")
        print(f"  residual from bar 1: {residual(x, y)} dB; at the best lag ({lag / RATE * 1000:+.2f} ms): {residual(x, y_lagged)} dB")
        runs = [("", {cmd: results[cmd][i] for cmd in commands})]
        if a.realign and abs(lag) > RATE / 1000:
            shift = lag / RATE
            runs.append((f" (bar 1 moved {shift * 1000:+.1f} ms)", {cmd: analyze(take, cmd, Path(tmp.name) / f"{i}-{cmd}-moved.json", shift) for cmd in commands}))
        for label, found in runs:
            for cmd in commands:
                r0 = dict(flatten(results[cmd][0]))
                r1 = dict(flatten(found[cmd]))
                keys = [k for k in r0 if k in r1 and k not in ("bar1",)]
                diffs = sorted(((abs(r0[k] - r1[k]), k) for k in keys), reverse=True)
                equal = sum(1 for d, _ in diffs if d == 0)
                print(f"  {cmd}{label}: {equal} of {len(keys)} numbers equal; largest differences:")
                for d, k in diffs[:6]:
                    print(f"    {k}: {r0[k]} vs {r1[k]}")
                if cmd == "analyze-profile":
                    main_keys = [k for k in keys if k.split(".")[0] in MAIN and "[" not in k]
                    worst = max((abs(r0[k] - r1[k]) for k in main_keys), default=0)
                    print(f"  main profile numbers (band share, per band, swing): largest difference {worst:.3g}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
