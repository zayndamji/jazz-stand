#!/usr/bin/env python3
"""Isolate the piano from an audio file with Demucs, fully local; optionally the bass and drums too.

Usage (from tools/stem-splitter/, after the setup in its README):
    .venv/bin/python isolate_piano.py ../../tunes/<id>/recordings/record.mp3
    .venv/bin/python isolate_piano.py song.wav --out output --format wav --keep-rest
    .venv/bin/python isolate_piano.py trio.mp3 --model htdemucs_ft --rhythm roformer --format wav

Writes <out>/<name>_piano.<fmt>; with --keep-rest <name>_no_piano.<fmt>; with --rhythm <name>_bass.<fmt> and
<name>_drums.<fmt>; with --keep-stems <name>_stem_<drums|bass|...>.<fmt>, the main model's raw stems.
First run downloads the models (Demucs to ~/.cache/torch; BS-Roformer-SW, 667 MB, to models/ here).

Models (--model):
- htdemucs_6s (default): a dedicated piano stem. It sometimes files whole piano passages under "other" or "guitar",
  heard as the piano muting; the dropout repair (on by default) fades those stems back in wherever they are louder
  than the piano (0.4 s smoothing). --no-repair turns it off, e.g. for songs with a real guitar or synth part. It can
  also file an acoustic bass under "guitar" (a trio record measured 2026-11-28: the bass stem near silent for bars on
  end), and the repair then moves the bass into the piano: use htdemucs_ft for a piano trio.
- htdemucs_ft: the fine-tuned four-stem model (vocals, drums, bass, other); the piano is its "other" stem, so it suits
  records whose only instruments are piano, bass and drums. On that trio it left well under half of htdemucs_6s's bass
  in the piano (notes under E2: 29 against 75 in 92 s of solo) and kept the left hand. No repair.

Rhythm stems (--rhythm), for beat tracking and bass-root tests:
- demucs: the main model's bass and drums.
- roformer: BS-Roformer-SW (six stems, through audio-separator). Its bass was the cleanest measured (within about
  1 dB of the record's low end throughout, where both Demucs models lost bass) but its piano drops some left-hand
  voicing notes, so only its bass and drums are kept. About 5 minutes per 140 s of audio on CPU. Its weights have no
  clear license (local use only, never committed or shipped).
"""
import argparse
import glob
import os
import sys
import tempfile
from pathlib import Path

os.environ.setdefault("PYTORCH_ENABLE_MPS_FALLBACK", "1")

import numpy as np
import torch
import demucs.api

CONFUSED_WITH_PIANO = ("other", "guitar")   # htdemucs_6s stems that sometimes hold the piano
FRAME_S = 0.1                  # envelope resolution for the repair
SOFT_DB = 6.0                  # piano leads by >= this -> nothing mixed in
SMOOTH_S = 0.4                 # crossfade length for the repair gain
ROFORMER = "BS-Roformer-SW.ckpt"
HERE = Path(__file__).resolve().parent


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


def roformer_rhythm(src: Path, sr: int, length: int) -> dict:
    """Bass and drums from BS-Roformer-SW, as tensors (channels, samples) at the Demucs sample rate and length."""
    import soundfile as sf
    from audio_separator.separator import Separator
    with tempfile.TemporaryDirectory() as tmp:
        sep = Separator(model_file_dir=str(HERE / "models"), output_dir=tmp, output_format="WAV", sample_rate=sr)
        sep.load_model(ROFORMER)
        sep.separate(str(src))
        out = {}
        for stem in ("bass", "drums"):
            path = glob.glob(os.path.join(tmp, f"*({stem})*.wav"))[0]
            x, fs = sf.read(path, always_2d=True, dtype="float32")
            assert fs == sr, (path, fs)
            x = torch.from_numpy(x.T.copy())
            x = x[:, :length] if x.shape[1] >= length else torch.nn.functional.pad(x, (0, length - x.shape[1]))
            out[stem] = x
        return out


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("inputs", nargs="+", type=Path, help="audio/video files to process")
    ap.add_argument("--out", type=Path, default=Path("output"), help="output folder (default: output)")
    ap.add_argument("--format", choices=["mp3", "wav", "flac"], default="mp3")
    ap.add_argument("--mp3-bitrate", type=int, default=320)
    ap.add_argument("--model", choices=["htdemucs_6s", "htdemucs_ft"], default="htdemucs_6s",
                    help="htdemucs_6s: its piano stem (default); htdemucs_ft: its 'other' stem, for a piano trio")
    ap.add_argument("--shifts", type=int, default=2,
                    help="random-shift passes averaged together; higher = cleaner but slower (default 2)")
    ap.add_argument("--no-repair", action="store_true", help="don't restore piano passages htdemucs_6s mislabels")
    ap.add_argument("--keep-rest", action="store_true", help="also save everything except the piano")
    ap.add_argument("--rhythm", choices=["none", "demucs", "roformer"], default="none",
                    help="also save <name>_bass and <name>_drums: from the main model, or from BS-Roformer-SW")
    ap.add_argument("--keep-stems", action="store_true",
                    help="also save every raw stem of the main model as <name>_stem_<stem>")
    # Apple's MPS backend hits an unsupported conv1d size in htdemucs, so CPU is the default there.
    ap.add_argument("--device", default="cuda" if torch.cuda.is_available() else "cpu")
    args = ap.parse_args()

    args.out.mkdir(parents=True, exist_ok=True)
    sep = demucs.api.Separator(model=args.model, device=args.device, shifts=args.shifts, progress=True)
    sr = sep.samplerate

    for src in args.inputs:
        if not src.is_file():
            print(f"skip: {src} not found", file=sys.stderr)
            continue
        print(f"\n==> {src.name}: {args.model} on {args.device}")
        _, stems = sep.separate_audio_file(src)
        stems = {k: v.cpu() for k, v in stems.items()}

        if args.model == "htdemucs_ft":
            piano = stems["other"]
        else:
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
        if args.rhythm == "demucs":
            outputs.update(bass=stems["bass"], drums=stems["drums"])
        elif args.rhythm == "roformer":
            print(f"rhythm: {ROFORMER}")
            outputs.update(roformer_rhythm(src, sr, piano.shape[-1]))
        if args.keep_stems:
            outputs.update({f"stem_{k}": v for k, v in stems.items()})
        for name, wav in outputs.items():
            dest = args.out / f"{src.stem}_{name}.{args.format}"
            demucs.api.save_audio(wav, dest, samplerate=sr, bitrate=args.mp3_bitrate,
                                  bits_per_sample=24 if args.format != "mp3" else 16)
            print(f"saved {dest}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
