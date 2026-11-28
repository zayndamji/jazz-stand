"""Beat grid for the solo choruses: librosa beat tracking on drums+bass, then the downbeat chosen by fitting the
layout's bass roots beat by beat. Any meter and form (tunecommon.Layout).

  beats.py STEMDIR LAYOUT.json T_START T_END [SHIFT] [CHORUSES]

STEMDIR holds drums.wav and bass.wav (demucs); T_START is roughly the solo's first downbeat (s), T_END its end; SHIFT
the downbeat correction downbeat.py finds (root on beat 1); CHORUSES the solo's choruses (default 3). BPM (environment)
is the tracker's starting tempo, roughly the record's (default 150; a ballad needs its own, or the tracker locks onto
double time). Writes beats.json:
pickup (six beats before), beats (the choruses' beats and one more), after (six)."""
import json, os, sys, numpy as np, librosa
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tunecommon import Layout, bar_chords, root_of
sep, lay = sys.argv[1], Layout(sys.argv[2]); t_start, t_end = float(sys.argv[3]), float(sys.argv[4])
shift = int(sys.argv[5]) if len(sys.argv) > 5 else 0
N = int(sys.argv[6]) if len(sys.argv) > 6 else 3
B, F = lay.beats, lay.form_len; CH = B * F
sr, hop = 22050, 256
d, _ = librosa.load(f"{sep}/drums.wav", sr=sr, mono=True)
b, _ = librosa.load(f"{sep}/bass.wav", sr=sr, mono=True)
env = librosa.onset.onset_strength(y=d, sr=sr, hop_length=hop) + 0.7 * librosa.onset.onset_strength(y=b, sr=sr, hop_length=hop)
tempo, beats = librosa.beat.beat_track(onset_envelope=env, sr=sr, hop_length=hop, start_bpm=float(os.environ.get("BPM", "150")), tightness=300, units="time")
beats = np.array(beats)
print("tracked tempo", np.round(tempo, 1), "beats", len(beats))
C = librosa.feature.chroma_cqt(y=b, sr=sr, hop_length=hop, fmin=librosa.note_to_hz("E1"), n_octaves=3)
ct = librosa.frames_to_time(np.arange(C.shape[1]), sr=sr, hop_length=hop)
# the root sounding on each beat of a chorus
seq = []
for k in range(1, F + 1):
    ch = bar_chords(lay.bar_text(k), B)
    seq += [root_of([s for bb, s in ch if bb <= i][-1])[1] for i in range(B)]
def chroma_at(t0, t1):
    m = (ct >= t0) & (ct < t1); v = C[:, m].mean(1) if m.any() else np.zeros(12); return v / (v.sum() + 1e-9)
pad = max(2.0, 7 * float(np.median(np.diff(beats))))      # room for six beats either side, at any tempo
inside = beats[(beats > t_start - pad) & (beats < t_end + pad)]
best = None
for k in range(len(inside) - N * CH):
    if abs(inside[k] - t_start) > 1.0: continue
    g = inside[k:k + N * CH + 1]
    s = np.mean([chroma_at(g[i], g[i + 1])[seq[i % CH]] for i in range(len(g) - 1)])
    if best is None or s > best[0]: best = (s, k)
s, k = best
k += shift
grid = inside[k:k + N * CH + 1]
print("downbeat", round(grid[0], 3), "fit", round(s, 3), "end", round(grid[-1], 3))
iv = np.diff(grid); print("beat interval median", round(np.median(iv), 3), "min", round(iv.min(), 3), "max", round(iv.max(), 3))
for c in range(N): print(f" chorus {c+1} start {grid[c*CH]:.2f}s  BPM {60/np.median(iv[c*CH:(c+1)*CH]):.1f}")
json.dump({"beats": grid.tolist(), "pickup": inside[max(0, k - 6):k].tolist(), "after": inside[k + N * CH + 1:k + N * CH + 7].tolist()}, open("beats.json", "w"))
