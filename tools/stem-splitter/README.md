# Stem splitter

A command-line tool, separate from the site: it isolates the piano from a recording with Demucs (`htdemucs_6s`), fully on your machine, for transcribing a pianist's solo. Nothing in the site uses it.

Demucs sometimes files whole piano passages under its "other" or "guitar" stems, which sounds like the piano dropping out. By default the tool fades those stems back into the piano wherever they are louder than it (`--no-repair` turns this off, for records with a real guitar or synth part).

## Setup

Needs Python 3.12 and ffmpeg. From this folder:

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
```

The first run downloads the model (about 50 MB) to `~/.cache/torch`.

## Use

```bash
.venv/bin/python isolate_piano.py ../../tunes/<id>/recordings/record.mp3 --out ../../tunes/<id>/recordings
```

It writes `<name>_piano.mp3` (and `<name>_no_piano.mp3` with `--keep-rest`). `--format wav` or `flac` for lossless, `--shifts` for cleaner but slower passes (default 2), `--device cpu` (the default on a Mac: Apple's MPS backend hits an unsupported conv1d size in htdemucs). `--help` lists everything.

The environment, `output/` and every audio file stay out of git (`.gitignore` here): recordings are the maintainer's content, kept in `tunes/<id>/recordings/`.
