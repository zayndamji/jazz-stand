"""The bar-by-bar review view: per bar of a section, the line as built (the bar's head.txt line) and both note models'
notes from MINPITCH, clustered (50 ms), positions in beats from the barline with to_head2.py's local timing offset
taken out, so they read in the frame corrections are written in.

  review.py TUNEDIR SECTION FROM TO [MINPITCH]      (bar 0 = the section's pickup bar; MINPITCH default 62)

Each cluster: its position, then its notes top down as PITCH + velocity (the piano model's, or basic-pitch's
amplitude when only it heard the note), ' = the piano model only, " = basic-pitch only, * = the note the line took."""
import json, os, sys, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tunecommon import Layout
T, sec, lo, hi = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]); minp = int(sys.argv[5]) if len(sys.argv) > 5 else 62
cfg = json.load(open(f"{T}/transcription.json")); s = cfg["sections"][sec]
lay = Layout(f"{T}/{s['layout']}"); M = lay.beats
lines = [l for l in open(f"{T}/head.txt") if l.strip() and not l.startswith(("#", "key:", "time:", "per-line:"))]
# printed bar of this section's bar 0
first = None; n = 0
for it in cfg["sheet"]:
    if "text" in it: n += 1; continue
    a, b = it["bars"]
    if it["section"] == sec and first is None: first = n + 1 - a
    n += b - a + 1
E = f"{T}/{s['evidence']}"
g = json.load(open(f"{E}/beats.json")); B = np.array(g["pickup"] + g["beats"] + g["after"]); off = len(g["pickup"])
pos = lambda t: float(np.interp(t, B, np.arange(len(B))) - off)
pt = json.load(open(f"{E}/notes-pt.json")); bp = json.load(open(f"{E}/notes.json")); line = json.load(open(f"{E}/rh-filled.json"))
NAMES = "C Db D Eb E F Gb G Ab A Bb B".split(); nm = lambda p: NAMES[p % 12] + str(p // 12 - 1)
# to_head2's local offset (median deviation of near-beat line notes within 12 beats), which corrections are written after
rb = np.array([pos(r["t"]) for r in line]); dv = rb - np.round(rb)
def loff(b):
    m = (np.abs(rb - b) < 12) & (np.abs(dv) < 0.2)
    return float(np.median(dv[m])) if m.sum() >= 5 else 0.0
ev = sorted([dict(x, src="pt") for x in pt if x["p"] >= minp] + [dict(x, src="bp") for x in bp if x["p"] >= minp], key=lambda x: x["t"])
for bar in range(lo, hi + 1):
    o = loff(M * (bar - 1) + M / 2)
    print(f"--- bar {bar} (printed {first + bar}) {lay.bar_text(bar)}   [positions below have the local offset {o:+.2f} taken out]")
    print("  now: " + lines[first + bar - 1].strip())
    inb = [x for x in ev if M * (bar - 1) - 0.2 <= pos(x["t"]) < M * bar - 0.2]
    cl, cur = [], []
    for x in inb:
        if cur and x["t"] - cur[0]["t"] > 0.05: cl.append(cur); cur = []
        cur.append(x)
    if cur: cl.append(cur)
    out = []
    for c in cl:
        b = pos(c[0]["t"]) - M * (bar - 1) - o
        ps = {}
        for x in c: ps.setdefault(x["p"], {})[x["src"]] = x["a"]
        ln = {r["p"] for r in line if abs(r["t"] - c[0]["t"]) < 0.06}
        it = []
        for p in sorted(ps, reverse=True):
            v = ps[p]; tag = "" if len(v) == 2 else ("'" if "pt" in v else '"')
            it.append(f"{'*' if p in ln else ''}{nm(p)}{tag}{int(100 * v.get('pt', v.get('bp', 0)))}")
        out.append(f"{b:.2f} " + " ".join(it))
    print("  ev:  " + " | ".join(out))
