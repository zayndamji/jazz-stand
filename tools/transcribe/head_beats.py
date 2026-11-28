"""Beat grids for the head choruses around a transcribed solo, in the piano file's time.

  head_beats.py STEMDIR SOLO_BEATS.json TIMEMAP.json LAYOUT.json OUTDIR [SOLO_CHORUSES]

STEMDIR holds the record's drums.wav and bass.wav (demucs). The beat runs on through the take, so the whole record is
beat-tracked once (drums and bass, librosa) and the solo's known first downbeat (SOLO_BEATS.json, piano time) anchors
it: the in-head starts one chorus of beats before (the layout's bars times its meter), the out-head SOLO_CHORUSES
(default 3) choruses after (BPM, environment: the tracker's starting tempo, default 152). IN_LAYOUT and OUT_LAYOUT
(environment) give a head its own layout chart when it isn't one chorus of LAYOUT (an intro vamp before the in-head,
an out-head of one section and an ending): the in-head then starts its own length before the solo. IN_SHIFT and
OUT_SHIFT (environment) fix a head's shift instead of the root test's choice: 0 keeps the band's pulse unbroken into
and out of the solo, right when the root test is fooled by held bass notes (downbeat.py). The root on beat 1 (bass chroma against the chart's
roots) is checked for the grid shifted by -1, 0 and +1 beat; the best shift is used. Writes OUTDIR/head-in/beats.json
and OUTDIR/head-out/beats.json in the solo's format (pickup: six beats before bar 1, beats: 97, after: up to six).
"""
import json, os, sys
import numpy as np, librosa
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tunecommon import Layout

stems, solo_path, tm_path, lay_path, out = sys.argv[1:6]
solo = json.load(open(solo_path)); tm = json.load(open(tm_path)); LAY = Layout(lay_path)
B, F = LAY.beats, LAY.form_len; CH = B * F
N = int(sys.argv[6]) if len(sys.argv) > 6 else 3
to_piano = lambda t: t * (1 + tm["a"]) + tm["b"]
sr, hop = 22050, 256
d, _ = librosa.load(f"{stems}/drums.wav", sr=sr, mono=True)
b, _ = librosa.load(f"{stems}/bass.wav", sr=sr, mono=True)
env = librosa.onset.onset_strength(y=d, sr=sr, hop_length=hop) + 0.7 * librosa.onset.onset_strength(y=b, sr=sr, hop_length=hop)
tempo, beats = librosa.beat.beat_track(onset_envelope=env, sr=sr, hop_length=hop, start_bpm=float(os.environ.get("BPM", "152")), tightness=300, units="time")
beats = to_piano(np.array(beats))
json.dump(beats.tolist(), open(f"{out}/beats-all.json", "w"))
print(f"tracked {len(beats)} beats, tempo {np.round(tempo, 1)}; first {beats[0]:.2f} s, last {beats[-1]:.2f} s (piano time)")
C = librosa.feature.chroma_cqt(y=b, sr=sr, hop_length=hop, fmin=librosa.note_to_hz("E1"), n_octaves=3)
ct = to_piano(librosa.frames_to_time(np.arange(C.shape[1]), sr=sr, hop_length=hop))
NOTE = {"C": 0, "Db": 1, "D": 2, "Eb": 3, "E": 4, "F": 5, "F#": 6, "G": 7, "Ab": 8, "A": 9, "Bb": 10, "B": 11}
root = lambda s: next(NOTE[r] for r in sorted(NOTE, key=len, reverse=True) if s.startswith(r))
def root_fit(i0, n, lay):
    bars = [x.split()[0] for x in lay.form]; v = []
    for bar in range(n):
        i = i0 + lay.beats * bar
        if i < 0 or i >= len(beats): continue
        t = beats[i]; m = (ct >= t - 0.03) & (ct < t + 0.12)
        if m.any(): c = C[:, m].mean(1); v.append(c[root(bars[bar % len(bars)])] / (c.sum() + 1e-9))
    return float(np.mean(v)) if v else 0.0

k = int(np.argmin(np.abs(beats - solo["beats"][0])))
print(f"solo downbeat {solo['beats'][0]:.3f} s matches tracked beat {k} at {beats[k]:.3f} s ({1000 * (beats[k] - solo['beats'][0]):+.0f} ms)")
IN = Layout(os.environ.get("IN_LAYOUT", lay_path)); OUT = Layout(os.environ.get("OUT_LAYOUT", lay_path))
for name, lay, start in (("head-in", IN, k - IN.beats * IN.form_len), ("head-out", OUT, k + N * CH)):
    hb, hf = lay.beats, lay.form_len; HC = hb * hf
    fits = {s: root_fit(start + s, hf, lay) for s in (-1, 0, 1)}
    forced = os.environ.get("IN_SHIFT" if name == "head-in" else "OUT_SHIFT")
    s = int(forced) if forced is not None else max(fits, key=fits.get)
    i0 = start + s
    grid = beats[max(0, i0):i0 + HC + 1]
    pickup = beats[max(0, i0 - 6):max(0, i0)]
    after = beats[i0 + HC + 1:i0 + HC + 7]
    iv = np.diff(grid)
    print(f"{name}: root on beat 1 for shifts -1/0/+1: " + " / ".join(f"{fits[x]:.3f}" for x in (-1, 0, 1)) +
          f"; bar 1 at {grid[0]:.2f} s, {len(grid)} beats to {grid[-1]:.2f} s, {len(pickup)} pickup beats, BPM {60 / np.median(iv):.1f}")
    if i0 < 0: print(f"  bar 1 is {-i0} beats before the first tracked beat")
    os.makedirs(f"{out}/{name}", exist_ok=True)
    json.dump({"beats": grid.tolist(), "pickup": pickup.tolist(), "after": after.tolist()}, open(f"{out}/{name}/beats.json", "w"))
