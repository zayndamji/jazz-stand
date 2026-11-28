#!/usr/bin/env python3
"""Isolate the piano from an audio file with Demucs (htdemucs_6s), fully local.

Usage (from tools/stem-splitter/, after the setup in its README):
    .venv/bin/python isolate_piano.py ../../tunes/<id>/recordings/record.mp3
    .venv/bin/python isolate_piano.py song.wav --out output --format wav --keep-rest

Writes <out>/<name>_piano.<fmt> (and <name>_no_piano.<fmt> with --keep-rest).
First run downloads the model (~50 MB) to ~/.cache/torch.

Dropout repair (on by default): htdemucs_6s sometimes files whole piano passages
under its "other" or "guitar" stems, which sounds like the piano muting. Wherever
those stems get louder than the piano stem, they are faded back into the piano
track (0.4 s smoothing, so there are no clicks). Use --no-repair to turn it off,
e.g. for songs that have a real guitar or synth part.
"""
import argparse
import os
import sys
from pathlib import Path

os.environ.setdefault("PYTORCH_ENABLE_MPS_FALLBACK", "1")

import numpy as np
import torch
import demucs.api

MODEL = "htdemucs_6s"          # the Demucs model that has a dedicated piano stem
CONFUSED_WITH_PIANO = ("other", "guitar")
FRAME_S = 0.1                  # envelope resolution for the repair
SOFT_DB = 6.0                  # piano leads by >= this -> nothing mixed in
SMOOTH_S = 0.4                 # crossfade length for the repair gain


def envelope_db(x: torch.Tensor, hop: int) -> np.ndarray:
    mono = x.mean(0).numpy()
    n = len(mono) // hop
    frames = mono[: n * hop].reshape(n, hop)
    return 20 * np.log10(np.sqrt((frames ** 2).mean(1)) + 1e-6)


def repair_gain(piano: torch.Tensor, cand: torch.Tensor, sr: int) -> tuple[torch.Tensor, float]:
    """Per-sample gain (0..1) for how much of `cand` to add back into the piano."""
    hop = int(FRAME_S * sr)
    diff = envelope_db(cand, hop) - envelope_db(piano, hop)
    w = np.clip((diff + SOFT_DB) / SOFT_DB, 0.0, 1.0)
    k = max(1, int(SMOOTH_S / FRAME_S))
    w = np.convolve(np.pad(w, (k // 2, k - 1 - k // 2), mode="edge"), np.ones(k) / k, mode="valid")
    t = np.arange(piano.shape[-1])
    gain = np.interp(t, (np.arange(len(w)) + 0.5) * hop, w)
    return torch.from_numpy(gain).to(piano.dtype), float((w > 0.5).mean())


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("inputs", nargs="+", type=Path, help="audio/video files to process")
    ap.add_argument("--out", type=Path, default=Path("output"), help="output folder (default: output)")
    ap.add_argument("--format", choices=["mp3", "wav", "flac"], default="mp3")
    ap.add_argument("--mp3-bitrate", type=int, default=320)
    ap.add_argument("--shifts", type=int, default=2,
                    help="random-shift passes averaged together; higher = cleaner but slower (default 2)")
    ap.add_argument("--no-repair", action="store_true", help="don't restore piano passages Demucs mislabels")
    ap.add_argument("--keep-rest", action="store_true", help="also save everything except the piano")
    # Apple's MPS backend hits an unsupported conv1d size in htdemucs, so CPU is the default there.
    ap.add_argument("--device", default="cuda" if torch.cuda.is_available() else "cpu")
    args = ap.parse_args()

    args.out.mkdir(parents=True, exist_ok=True)
    sep = demucs.api.Separator(model=MODEL, device=args.device, shifts=args.shifts, progress=True)
    sr = sep.samplerate

    for src in args.inputs:
        if not src.is_file():
            print(f"skip: {src} not found", file=sys.stderr)
            continue
        print(f"\n==> {src.name} on {args.device}")
        _, stems = sep.separate_audio_file(src)
        stems = {k: v.cpu() for k, v in stems.items()}

        piano = stems["piano"]
        if not args.no_repair:
            cand = sum(stems[k] for k in CONFUSED_WITH_PIANO)
            gain, frac = repair_gain(piano, cand, sr)
            piano = piano + gain * cand
            print(f"repair: restored mislabelled piano on {frac * 100:.0f}% of the track")
        rest = sum(stems.values()) - piano

        outputs = {"piano": piano}
        if args.keep_rest:
            outputs["no_piano"] = rest
        for name, wav in outputs.items():
            dest = args.out / f"{src.stem}_{name}.{args.format}"
            demucs.api.save_audio(wav, dest, samplerate=sr, bitrate=args.mp3_bitrate,
                                  bits_per_sample=24 if args.format != "mp3" else 16)
            print(f"saved {dest}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
