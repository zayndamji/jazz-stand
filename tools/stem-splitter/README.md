# Stem splitter

A command-line tool, separate from the site: it isolates the piano from a recording with Demucs, fully on your machine, for transcribing a pianist's solo, and optionally the bass and drums for beat tracking. Nothing in the site uses it.

Two piano models (`--model`):

- `htdemucs_6s` (the default) has a piano stem. It sometimes files whole piano passages under its "other" or "guitar" stems, which sounds like the piano dropping out. By default the tool fades those stems back into the piano wherever they are louder than it (`--no-repair` turns this off, for records with a real guitar or synth part). It can also file an acoustic bass under "guitar", and the repair then moves the bass into the piano.
- `htdemucs_ft`, the fine-tuned four-stem model: the piano is its "other" stem. Use it for a piano trio (piano, bass and drums only). On a trio record it left well under half of `htdemucs_6s`'s bass in the piano and kept the left hand.

Bass and drums (`--rhythm`): `demucs` takes them from the piano model; `roformer` from BS-Roformer-SW (through `audio-separator`), whose bass was the cleanest measured. Its piano stem drops some left-hand notes, so only its bass and drums are used. Its weights (667 MB, downloaded to `models/` on first use) have no clear license: local use only, never committed or shipped.

## Setup

Needs Python 3.12 and ffmpeg. From this folder:

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
```

The first run downloads the Demucs model (about 50 MB for `htdemucs_6s`, 320 MB for `htdemucs_ft`) to `~/.cache/torch`. Call pip as `.venv/bin/python -m pip` (the checkout's path has a space, which breaks the venv's `pip` script).

## Use

```bash
.venv/bin/python isolate_piano.py ../../tunes/<id>/recordings/record.mp3 --out ../../tunes/<id>/recordings
```

For a piano trio:

```bash
.venv/bin/python isolate_piano.py ../../tunes/<id>/record.mp3 --out ../../tunes/<id> --format wav --model htdemucs_ft --rhythm roformer
```

It writes `<name>_piano.mp3`, `<name>_no_piano.mp3` with `--keep-rest`, `<name>_bass` and `<name>_drums` with `--rhythm`, and every raw stem of the piano model as `<name>_stem_<stem>` with `--keep-stems`. On CPU, `htdemucs_ft` takes about 25 minutes for a five-minute record and the RoFormer about 11 more. `--format wav` or `flac` for lossless, `--shifts` for cleaner but slower passes (default 2), `--device cpu` (the default on a Mac: Apple's MPS backend hits an unsupported conv1d size in htdemucs). `--help` lists everything.

The environment, `models/`, `output/` and every audio file stay out of git (`.gitignore` here): recordings are the maintainer's content, kept in `tunes/<id>/recordings/`.
