"""How well a lead sheet covers the piano stem's attacks: attacks covered, notes on an attack, timing error.

  cover.py LAYOUT FIRST A.musicxml [B.musicxml]      (run in the section's evidence folder, T0 set to the cut)

FIRST is the printed measure of the section's pickup bar; the section's grid (beats.json) maps its measures to time."""
import json, os, re, sys, numpy as np, librosa
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tunecommon import Layout
M, FIRST = Layout(sys.argv[1]).beats, int(sys.argv[2])
g = json.load(open("beats.json")); GB = np.array(g["pickup"] + g["beats"] + g["after"]); off = len(g["pickup"])
END = off + len(g["beats"]) - 1
def onsets_of(xml):
    out = []
    text = open(xml).read(); DIV = int(re.search(r"<divisions>(\d+)</divisions>", text).group(1))
    for num, body in re.findall(r'<measure number="(\d+)"[^>]*>(.*?)</measure>', text, re.S):
        body = body.split("<backup>")[0]                   # the line's staff only
        pos = 0.0
        for n in re.findall(r"<note>(.*?)</note>", body):
            d = int(re.search(r"<duration>(\d+)", n).group(1)) / DIV
            if "<chord/>" in n: continue
            if "<pitch>" in n and '<tie type="stop"/>' not in n:
                beat = M * (int(num) - FIRST - 1) + pos
                out.append(float(np.interp(beat, np.arange(len(GB)) - off, GB)))
            pos += d
    return np.array(out)
y, sr = librosa.load("piano-solo.wav", sr=22050, mono=True)
S = np.abs(librosa.stft(y, n_fft=2048, hop_length=256)); f = librosa.fft_frequencies(sr=sr, n_fft=2048)
env = np.maximum(0, np.diff(np.log1p(S[(f > 320) & (f < 2500)] * 50), axis=1)).sum(0)
ons = librosa.onset.onset_detect(onset_envelope=env, sr=sr, hop_length=256, units="time", delta=0.03, wait=2) + float(os.environ["T0"])
ons = ons[(ons >= GB[off] - 0.4) & (ons < GB[END])]
for name in sys.argv[3:]:
    t = onsets_of(name); t = t[(t >= GB[off] - 0.4) & (t < GB[END])]
    rec = np.mean([np.min(np.abs(t - o)) < 0.08 for o in ons]); prec = np.mean([np.min(np.abs(ons - x)) < 0.08 for x in t])
    err = np.array([np.min(np.abs(ons - x)) for x in t]); m = err < 0.08
    print(f"{name}: {len(t)} notes; stem attacks covered {rec:.0%}; notes on a stem attack {prec:.0%}; timing error on matched notes median {1000*np.median(err[m]):.0f} ms, 90th pct {1000*np.percentile(err[m],90):.0f} ms")
