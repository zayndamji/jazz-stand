Transcribing a soloist from a record into a site transcription (tunes/<id>/: chart, lead sheet, performance.json).
Every script takes the tune's meter, form and key from its charts (tunecommon.py); nothing is tied to one song.
A tune's evidence lives in its own gitignored folder, tunes/<id>/analysis/<section>/; audio and model weights never go in git.
Site format: the main README, "Adding a solo transcription".

Setup (once; both environments stay between songs, gitignored)
- Stem splitter: tools/stem-splitter (its README; committed, its own venv). Demucs runs on CPU on this Mac (MPS fails).
- Note models: their own venv here (.venv), Python 3.12, versions pinned in requirements.txt; piano_transcription_inference
  and basic-pitch go in with --no-deps (basic-pitch's own deps fail to build on Python 3.12; it runs on onnxruntime):
    python3.12 -m venv .venv && .venv/bin/python -m pip install -r requirements.txt
    .venv/bin/python -m pip install --no-deps piano_transcription_inference==0.0.6 basic-pitch==0.4.0
  The piano model's weights (172 MB) go in weights/piano.pth, where pt.py looks by default:
    mkdir -p weights && curl -L -o weights/piano.pth "https://zenodo.org/record/4034264/files/CRNN_note_F1%3D0.9677_pedal_F1%3D0.9186.pth?download=1"
  Run the scripts that need the models or librosa with tools/transcribe/.venv/bin/python.

A new song
1. Tune folder tunes/<id>/: the record (from sources.txt), chart.json with "transcription": {soloist, instrument,
   record, year}, the head sections "first", the solo "solos", the out-head "last".
2. Piano stem: tools/stem-splitter/isolate_piano.py RECORD --out tunes/<id>/ --format wav (--keep-rest for the band). A
   piano trio: --model htdemucs_ft --rhythm roformer (htdemucs_6s can file the bass under guitar and its repair moves
   it into the piano; the RoFormer's bass and drums are the cleanest for the beat grid). Check the bass stem holds the
   record's low end in every section before going on. A stem made from the record is sample-exact; another file
   (a maintainer's own stem) needs aligning: chroma windows, then attack cross-correlation fitted to a line (timemap.json).
3. Layout charts in the tune folder: the chart reduced to a pickup bar (intro.bars[0]) and one chorus of form sections
   (solo-layout.json; head-layout.json when the head's pickup bar differs).
4. Measure the record first: chorus length, key, meter, form, chorus starts.
5. Per section (solo, in-head, out-head) an evidence folder tunes/<id>/analysis/<section>/, holding piano-solo.wav, the piano
   stem cut at T0 seconds (ffmpeg -ss T0 -t LEN -ac 1 -ar 44100):
   - pt.py piano-solo.wav notes-pt.json T0 ; bp.py piano-solo.wav T0 notes.json (with .venv/bin/python; run
     every script from the section's folder, by its path in tools/transcribe/)
   - Beat grid. Solo: demucs drums and bass of the record; beats.py STEMS LAYOUT T_START T_END [SHIFT] [CHORUSES],
     downbeat.py STEMS LAYOUT (rerun beats.py with the winning SHIFT); map the grid into the stem's time if it's offset.
     Heads: head_beats.py STEMS SOLO/beats.json timemap.json LAYOUT OUTDIR [CHORUSES], then
     head_grid.py OUTDIR SOLO_EVIDENCE IN_EVIDENCE OUT_EVIDENCE LAYOUT (anchored to the solo's grid, refined onto his
     playing bar by bar; it writes each head's beats.json).
   - T0=<cut> hands.py notes.json rh.json ; hands.py notes-pt.json rh-pt.json ; merge.py ; flux.py ; rescue.py
     (RH_LOW, RH_HIGH, LINE_LOW set the soloist's register; defaults suit a jazz pianist's right hand)
6. tunes/<id>/transcription.json: the piano stem, the sections (evidence folder, layout, corrections file, choruses,
   label, chordal, smooth) and the sheet order (build.py's docstring has the format).
7. python3 tools/transcribe/build.py tunes/<id>   (head.txt, head.musicxml, performance.json, the times sidecar)
8. Review bar by bar: evidence.py LAYOUT FROM TO [MINPITCH] and report.py LAYOUT rh-filled.json FROM TO in the section's
   folder; write whole bars with reasons into its corrections file (bar 0 = pickup bar, starts and lengths in beats from
   the barline; fix.py helps); rebuild. Rules: both models over one; a note only the piano model hears an octave over
   one both hear is its doubling; then the line's continuity; then the written melody.
9. Hand balance against the record (pianists): on the dev server, the tune open, Mute on, More > Mix: Solo on "Right
   hand" and "Left hand", Timing and Dynamics "As played"; Home, Play, then in the page
   window.RECORD_SECONDS = <length + 10>; window.RECORD_NAME = 'balance-full'; eval(await (await fetch('/scripts/record-site.js')).text())
   then python3 tools/transcribe/balance.py tunes/<id> balance-full --write, rebuild, record again and run without --write: dynamics near x1.00,
   the left hand near 0 dB against the right. Delete the takes.
10. Checks: the site plays, the lead sheet renders; per-bar timing (no run of bars all ahead or all behind); the
    numbers in the tune's notes.md. Delete audio cuts and stems (the venvs and the weights stay).

Scripts
- tunecommon.py: Layout (a layout chart), Sheet (chart.json's printed bars), bar_chords, spell (by chord and key).
- build.py: the whole build from transcription.json. to_head2.py: a section's line into head-text bars (NB, LABEL).
  make_head_t16.py: head text to MusicXML (t16, chords). rh_chords.py: a chordal section's octaves and voicings.
  perform.py: every note as played into performance.json (NB, SKIP0, SMOOTH, LH_TOP, LH_LOW). lh_staff.py: the left
  hand on a bass staff.
- beats.py, downbeat.py, head_beats.py, head_grid.py: beat grids. pt.py, bp.py: note models. hands.py, merge.py,
  flux.py, rescue.py: the right-hand line. evidence.py, report.py, compare.py, show.py, fix.py, cover.py: review and
  checks. balance.py: the hands' balance against the record.
