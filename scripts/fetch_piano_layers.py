#!/usr/bin/env python3
"""Fetch the piano at several dynamics: Salamander Grand Piano V3 (Alexander Holm, CC BY 3.0), six velocity layers.

A real piano played softly is darker as well as quieter; one sampled loudness turned down is not. Downloads layers
v4, v6, v8, v10, v12 and v14 (of Salamander's 16, soft to hard; v8 is the single layer the site had, Tone.js's
MP3s) of every sampled note from A2 to C6 (every minor third) from the @audio-samples/piano-mp3-velocityN packages
on jsDelivr (Jan Forst's MP3 renderings of the Salamander set). Each layer keeps half of its own loudness against v8
on the same note (the layers run from about 4 dB under it to 7 dB over), so the player's velocity still sets most
of the level and the band's balance stays; the layer gives the tone. Each is trimmed to 10 s with a fade and
written to assets/samples/piano/ as <note>v<layer>.mp3 (A2v8.mp3, Fs4v12.mp3). Run scripts/make_sprites.py
afterwards.

  python3 scripts/fetch_piano_layers.py                 # fetch and convert
  python3 scripts/fetch_piano_layers.py --from DIR      # convert files already downloaded to DIR (A2v8.mp3, ...)
  python3 scripts/fetch_piano_layers.py --dry-run       # list what it would fetch

Needs ffmpeg, curl and numpy.
"""

import argparse
import subprocess
import tempfile
from pathlib import Path

import numpy as np

BASE = "https://cdn.jsdelivr.net/npm/@audio-samples/piano-mp3-velocity{v}@1.0.5/audio/{name}v{v}.mp3"
OUT = Path(__file__).resolve().parents[1] / "assets" / "samples" / "piano"
NOTES = ["A2", "C3", "Ds3", "Fs3", "A3", "C4", "Ds4", "Fs4", "A4", "C5", "Ds5", "Fs5", "A5", "C6"]
LAYERS = [4, 6, 8, 10, 12, 14]
REFERENCE = 8
KEEP = 0.5  # of each layer's own loudness against the reference layer
SECONDS = 10.0
FADE = 0.4
RATE = 44100


def read(path: Path) -> np.ndarray:
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-ac", "2", "-ar", str(RATE), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).reshape(-1, 2)


def attack_db(pcm: np.ndarray) -> float:
    head = pcm[: int(0.4 * RATE)]
    return 20 * np.log10(np.sqrt(np.mean(head**2)) + 1e-12)


def write(pcm: np.ndarray, dst: Path):
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(RATE), "-ac", "2", "-i", "-", "-c:a", "libmp3lame", "-q:a", "2", str(dst)],
        input=pcm.astype(np.float32).tobytes(), check=True,
    )


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--from", dest="src", type=Path, help="a folder already holding the downloads")
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    urls = {(n, v): BASE.format(v=v, name=n.replace("s", "%23")) for n in NOTES for v in LAYERS}
    if a.dry_run:
        for u in urls.values():
            print(u)
        return
    with tempfile.TemporaryDirectory() as tmp:
        src = a.src or Path(tmp)
        if not a.src:
            for (n, v), u in urls.items():
                subprocess.run(["curl", "-sfL", "-o", str(src / f"{n}v{v}.mp3"), u], check=True)
        OUT.mkdir(parents=True, exist_ok=True)
        for old in OUT.glob("*.mp3"):
            old.unlink()
        for n in NOTES:
            pcm = {v: read(src / f"{n}v{v}.mp3") for v in LAYERS}
            ref = attack_db(pcm[REFERENCE])
            for v, x in pcm.items():
                gain_db = (ref - attack_db(x)) * (1 - KEEP)
                x = x[: int(SECONDS * RATE)] * 10 ** (gain_db / 20)
                fade = int(FADE * RATE)
                x[-fade:] *= np.linspace(1, 0, fade)[:, None]
                write(x, OUT / f"{n}v{v}.mp3")
            print(n, "done")


if __name__ == "__main__":
    main()
