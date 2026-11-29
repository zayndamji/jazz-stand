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
   Fit it against the record file the new stems come from: two downloads of one record can differ in rate and offset.
   A new stem for a tune already transcribed from another file can be mapped into that file's time instead, so its beat
   grids and reviewed bars keep their beats.
3. Layout charts in the tune folder: the chart reduced to a pickup bar (intro.bars[0]) and one chorus of form sections
   (solo-layout.json; head-layout.json when the head's pickup bar differs). A bar of another length starts with its
   meter, as in the chart ("2/4 G7": a record's extra half bar); every script places bars by their own lengths.
4. Measure the record first: chorus length, key, meter, form, chorus starts.
5. Per section (solo, in-head, out-head) an evidence folder tunes/<id>/analysis/<section>/, holding piano-solo.wav, the piano
   stem cut at T0 seconds (ffmpeg -ss T0 -t LEN -ac 1 -ar 44100):
   - pt.py piano-solo.wav notes-pt.json T0 ; bp.py piano-solo.wav T0 notes.json (with .venv/bin/python; run
     every script from the section's folder, by its path in tools/transcribe/). With a bass on the record, also the
     bass stem cut at the same T0: pt.py bass-cut.wav notes-bass.json T0 (perform.py then drops the left hand's low
     notes the bass plays at the same time: bleed).
   - Beat grid. Solo: the record's drums and bass (STEMS holds drums.wav and bass.wav); BPM=<about the record's tempo>
     beats.py STEMS LAYOUT T_START T_END [SHIFT] [CHORUSES], then RECORD=<record> downbeat.py STEMS LAYOUT (rerun
     beats.py with the winning SHIFT). The root-on-beat-1 test fails where the bass holds a note over the downbeat (a
     ballad's vamp); its chord-tone fit doesn't. Where they disagree, fit the head's written melody to his notes: decisive.
     Map the grid into the stem's time if it's offset.
     Heads: head_beats.py STEMS SOLO/beats.json timemap.json LAYOUT OUTDIR [CHORUSES] (IN_LAYOUT, OUT_LAYOUT when a head
     isn't one chorus of LAYOUT; IN_SHIFT=0 OUT_SHIFT=0 keep the band's pulse unbroken). Where the tracker drifts or the
     band doesn't play, head_grid.py OUTDIR SOLO_EVIDENCE IN_EVIDENCE OUT_EVIDENCE LAYOUT (anchored to the solo's grid,
     refined onto his playing bar by bar; it writes each head's beats.json); where the band keeps time through the heads,
     copy OUTDIR/<head>/beats.json into each head's folder. A ritardando ending: ending_grid.py BEATS.json BEATS_PER_BAR
     TRUSTED ANCHOR... (the tracked beats to bar TRUSTED + 1, then each bar slowing to its downbeat anchor; the section
     then builds with "smooth": false).
   - A grid whose bars change later (a bar found to be 2/4, an ending re-anchored): write the new beats.json, then
     regrid.py in the section's folder works every stored beat out again from its time (the line's files, attacks.json).
     Corrections already reviewed keep their notes at the same beats of the record: re-label them by beat, through the
     time where the grid itself moved. ending_grid.py takes LAYOUT=<layout chart> when a bar has its own meter.
   - T0=<cut> hands.py notes.json rh.json ; hands.py notes-pt.json rh-pt.json ; merge.py ; flux.py ; rescue.py
     (RH_LOW, RH_HIGH, LINE_LOW set the soloist's register; defaults suit a jazz pianist's right hand. Where his left
     hand voices up to E4 or F4 under a sparse right hand, LINE_LOW=67 keeps the voicings' tops out of the line)
   - The record's bass and drums (a trio record; the performance's "bass" and "drums" parts, played in place of the
     band's): bass_pitch.py BASS.wav T0 T1 (the stem's pitch, bass-f0.npz) and drum_hits.py DRUMS.wav BASS.wav T0 T1
     (drum-hits.json: onsets as the site's kit sounds, sweeps from the brushes' sustained level) in each section's folder,
     T0 to T1 the section's span in the record's time. Name a bass corrections file in the section ("bass" in
     transcription.json): the build runs bass_line.py (one bass line from notes-bass.json, octaves from bass-f0.npz, bars
     written by hand); "drums": true takes drum-hits.json. perform.py places both parts on the piano's grid with its
     shift, so the three line up. Listen to the drums before keeping them: the classification is rules on the stem's
     spectrum, and a part left out plays the site's own band there, which lines up as well once the layout is right.
6. tunes/<id>/transcription.json: the piano stem, the sections (evidence folder, layout, corrections file, choruses,
   label, chordal: true for a head stated in octaves and voicings, "voicings" for a solo line's chords, smooth) and the sheet order (build.py's docstring has the format; a sheet item's "label" names the
   chart's section where a section's bar 0 is printed as the chart's first intro bar).
7. python3 tools/transcribe/build.py tunes/<id>   (head.txt, head.musicxml, performance.json, the times sidecar)
8. Review bar by bar (the bass the same way: REPORT=1 bass_line.py LAYOUT CORRECTIONS prints each bar against the chart's
   roots; write whole bars into its corrections file, [beat, "E2", length, vel?], bar 0 the pickup bar): review.py tunes/<id> SECTION FROM TO [MINPITCH] (the built line and both models' notes, in the
   frame corrections are written in), evidence.py LAYOUT FROM TO [MINPITCH] and report.py LAYOUT rh-filled.json FROM TO
   in the section's folder; log each bar's decision in the section's review.md; write whole bars with reasons into its corrections file (bar 0 = pickup bar, starts and lengths in beats from
   the barline; fix.py helps); rebuild. Rules: both models over one; a note only the piano model hears an octave over
   one both hear is its doubling; then the line's continuity; then the written melody. Notes above C7 only the piano
   model can hear (basic-pitch stops there). Starts snap to 24ths of a beat: eighths, sixteenths, triplets,
   sextuplets, 32nds (k/8) and a ballad's fastest runs as 32nd triplets (k/12, twelve to a beat).
9. Hand balance against the record (pianists): on the dev server, the tune open, Mute on, More > Mix: Solo on "Right
   hand" and "Left hand", Timing and Dynamics "As played"; Home, Play, then in the page
   window.RECORD_SECONDS = <length + 10>; window.RECORD_NAME = 'balance-full'; eval(await (await fetch('/scripts/record-site.js')).text())
   then python3 tools/transcribe/balance.py tunes/<id> balance-full --write, rebuild, record again and run without --write: dynamics near x1.00,
   the left hand near 0 dB against the right. Delete the takes.
10. Checks: the site plays, the lead sheet renders; per-bar timing (no run of bars all ahead or all behind); the
    numbers in the tune's notes.md. Delete audio cuts, and the stems once the transcription is settled (a trio record
    takes about half an hour to split again; the venvs and the weights stay).

Scripts
- tunecommon.py: Layout (a layout chart), Sheet (chart.json's printed bars), bar_chords, spell (by chord and key).
- build.py: the whole build from transcription.json. to_head2.py: a section's line into head-text bars (NB, LABEL).
  make_head_t16.py: head text to MusicXML (t16, 32, t32, chords). rh_chords.py: a chordal section's octaves and voicings.
  perform.py: every note as played into performance.json (NB, SKIP0, SMOOTH, LH_TOP, LH_LOW). lh_staff.py: the left
  hand on a bass staff.
- beats.py, downbeat.py, head_beats.py, head_grid.py, ending_grid.py: beat grids; regrid.py: stored beats again after a
  grid changes. bass_pitch.py, bass_line.py, drum_hits.py: the record's bass and drums. pt.py, bp.py: note models. hands.py, merge.py,
  flux.py, rescue.py: the right-hand line. review.py, evidence.py, report.py, compare.py, show.py, fix.py, cover.py: review and
  checks. balance.py: the hands' balance against the record.
