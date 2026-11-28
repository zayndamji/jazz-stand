"""Which beat is beat 1: the bass root on beat 1 for the solo grid (beats.json) shifted by -1, 0 and +1 beat. A
whole-bar root fit can't tell a one-beat shift apart (0.171 against 0.164 on the first record measured); beat 1 alone can (0.25 against
0.07). Rerun beats.py with the SHIFT that wins.

  downbeat.py STEMDIR LAYOUT.json [CHORUSES]      (run where beats.json is)"""
import json, os, sys, numpy as np, librosa
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tunecommon import Layout, root_of
sep, lay = sys.argv[1], Layout(sys.argv[2]); N = int(sys.argv[3]) if len(sys.argv) > 3 else 3
B, F = lay.beats, lay.form_len
sr, hop = 22050, 128
b, _ = librosa.load(f"{sep}/bass.wav", sr=sr, mono=True)
d, _ = librosa.load(f"{sep}/drums.wav", sr=sr, mono=True)
C = librosa.feature.chroma_cqt(y=b, sr=sr, hop_length=hop, fmin=librosa.note_to_hz("E1"), n_octaves=3)
ct = librosa.frames_to_time(np.arange(C.shape[1]), sr=sr, hop_length=hop)
benv = librosa.onset.onset_strength(y=b, sr=sr, hop_length=hop); denv = librosa.onset.onset_strength(y=d, sr=sr, hop_length=hop)
g = json.load(open("beats.json")); allb = np.array(g["pickup"] + g["beats"]); off = len(g["pickup"])
for shift in (-1, 0, 1):
    rs, acc = [], [[] for _ in range(B)]
    for bar in range(N * F - 1):
        i = off + shift + B * bar
        t = allb[i]; m = (ct >= t - 0.03) & (ct < t + 0.12); v = C[:, m].mean(1)
        rs.append(v[root_of(lay.bar_text(bar % F + 1).split()[0])[1]] / v.sum())
        for k in range(B):
            tt = allb[i + k]; mm = (ct >= tt - 0.04) & (ct < tt + 0.06); acc[k].append(benv[mm].max() + denv[mm].max())
    print("shift", shift, "root on beat 1 %.3f" % np.mean(rs), "onset strength by beat", [round(float(np.mean(a)), 2) for a in acc])
