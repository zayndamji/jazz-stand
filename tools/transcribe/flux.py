"""Attacks in the piano stem and the pitch struck at each: constant-Q spectrum (3 bins a semitone, F3 to C7),
per-pitch rise over the 40 ms before (positive flux), with the 2nd and 3rd partials adding to the fundamental
so octaves resolve to the lowest pitch that explains them. Writes attacks.json: time, beat position, and the
pitches with their rise, strongest first. Run in the work folder (piano-solo.wav cut at T0 seconds, beats.json).
RH_LOW and RH_HIGH (environment, MIDI) bound the soloist's line: defaults Ab3 and E6 (a jazz pianist's right hand)."""
import json, numpy as np, librosa
T0 = float(__import__("os").environ["T0"]); sr = 22050; hop = 256
RH_LOW, RH_HIGH = int(__import__("os").environ.get("RH_LOW", "56")), int(__import__("os").environ.get("RH_HIGH", "88"))
y, _ = librosa.load("piano-solo.wav", sr=sr, mono=True)
fmin = librosa.note_to_hz("F3") * 2 ** (-1 / 36); nb = 3 * (12 * 4 + 7 + 12)   # groups of 3 bins centred on each semitone, up to about C8
C = np.abs(librosa.cqt(y, sr=sr, hop_length=hop, fmin=fmin, n_bins=nb, bins_per_octave=36))
L = librosa.amplitude_to_db(C, ref=np.max)
semi = L.reshape(nb // 3, 3, -1).max(1)                                  # per semitone, F3 upward
P0 = librosa.note_to_midi("F3"); npitch = 12 * 4 + 8                     # F3..C7 candidates
# rise: the level 70 ms after the onset over the lowest level in the 35 ms before (the CQT's attack ramps
# over about 90 ms on the lower notes)
A, Bk = 6, 3
after = np.pad(semi, ((0, 0), (0, A)), mode="edge")[:, A:]
before = np.minimum.reduce([np.pad(semi, ((0, 0), (k, 0)), mode="edge")[:, :semi.shape[1]] for k in range(Bk + 1)])
rise = np.maximum(0, after - before)
def salience(fr):
    s = np.zeros(npitch)
    for k in range(npitch):
        v = rise[k, fr]
        for h, w in ((12, 0.5), (19, 0.3)):
            if k + h < rise.shape[0]: v += w * rise[k + h, fr]
        s[k] = v
    return s
hi = np.abs(librosa.stft(y, n_fft=2048, hop_length=hop)); f = librosa.fft_frequencies(sr=sr, n_fft=2048)
env = np.maximum(0, np.diff(np.log1p(hi[(f > 170) & (f < 2600)] * 50), axis=1)).sum(0)
ons = librosa.onset.onset_detect(onset_envelope=env, sr=sr, hop_length=hop, delta=0.03, wait=2)
g = json.load(open("beats.json")); B = np.array(g["pickup"] + g["beats"] + g["after"]); off = len(g["pickup"])
out = []
for o in ons:
    s = salience(min(o, rise.shape[1] - 1))
    # a partial an octave or a twelfth above a strong lower note belongs to it
    for k in range(npitch):
        for h in (12, 19):
            if k - h >= 0 and s[k - h] > 0.6 * s[k]: s[k] *= 0.4
    s[:RH_LOW - P0] = 0; s[RH_HIGH - P0 + 1:] = 0                           # the line's register
    top = [(int(P0 + k), round(float(s[k]), 1)) for k in np.argsort(s)[::-1][:5] if s[k] > 3]
    t = librosa.frames_to_time(o, sr=sr, hop_length=hop) + T0
    out.append({"t": round(float(t), 4), "b": round(float(np.interp(t, B, np.arange(len(B))) - off), 3), "env": round(float(env[o]), 1), "pitches": top})
json.dump(out, open("attacks.json", "w")); print(len(out), "attacks")
# per-semitone level (dB) for note ends: F3 upward, one column per hop
np.savez_compressed("levels.npz", semi=semi.astype(np.float32), p0=P0, hop=hop, sr=sr, t0=T0)
