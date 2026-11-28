"""Bar-by-bar evidence for reviewing a transcription: the line's notes (beat position, pitch, loudness, which
model found them), the stem's attacks with their likely pitches (marked * when no line note is within 70 ms),
and raw model notes in the right-hand register that the line left out. Flags: MISS (a strong uncovered
attack), GRID (a note far from every slot), JUMP (a leap over a ninth). Usage: report.py LAYOUT LINE FROM TO (any meter)."""
import json, sys, numpy as np
import os as _os, sys as _sys
_sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
from tunecommon import Layout

LAY = Layout(sys.argv[1]); M = LAY.beats; line = json.load(open(sys.argv[2])); lo, hi = int(sys.argv[3]), int(sys.argv[4])
att = json.load(open("attacks.json")); pt = json.load(open("notes-pt.json")); bp = json.load(open("notes.json"))
g = json.load(open("beats.json")); B = np.array(g["pickup"] + g["beats"] + g["after"]); off = len(g["pickup"])
pos = lambda t: float(np.interp(t, B, np.arange(len(B))) - off)
NAMES = "C Db D Eb E F Gb G Ab A Bb B".split(); nm = lambda p: NAMES[p % 12] + str(p // 12 - 1)
SLOTS = [0, 1/4, 1/3, 1/2, 0.64, 2/3, 3/4, 1]
lt = np.array([r["t"] for r in line])
for bar in range(lo, hi + 1):
    a, b = M * (bar - 1) - 0.17, M * bar - 0.17
    ch = LAY.bar_text(bar)
    ns = [r for r in line if a <= r["b"] < b]
    flags = []
    cells = []
    prev = None
    for r in ns:
        x = r["b"] - M * (bar - 1); fr = x - np.floor(x + 0.17)
        if min(abs(fr - s) for s in SLOTS) > 0.08: flags.append("GRID")
        if prev is not None and abs(r["p"] - prev) > 14: flags.append("JUMP")
        prev = r["p"]
        cells.append(f"{x + 1:.2f}:{nm(r['p'])}")
    atk = []
    for t in att:
        if not a <= t["b"] < b or not t["pitches"]: continue
        covered = len(lt) and np.min(np.abs(lt - t["t"])) < 0.07
        top = [p for p, s in t["pitches"] if p >= 58][:3]
        if not top: continue
        mark = "" if covered else "*"
        if not covered and t["pitches"][0][1] > 12 and t["pitches"][0][0] >= 60: flags.append("MISS")
        atk.append(f"{mark}{t['b'] - M * (bar - 1) + 1:.2f}:" + "/".join(nm(p) for p in top))
    raw = sorted({(round(pos(x["t"]) - M * (bar - 1) + 1, 2), nm(x["p"])) for x in pt + bp
                  if a <= pos(x["t"]) < b and x["p"] >= 60 and not (len(lt) and np.min(np.abs(lt - x["t"])) < 0.05 and any(abs(r["t"] - x["t"]) < 0.05 and r["p"] == x["p"] for r in ns))})
    print(f"bar {bar:3d} {ch:15s} {' '.join(sorted(set(flags)))}")
    print("   line   " + "  ".join(cells))
    print("   attack " + "  ".join(atk))
    if raw: print("   left   " + "  ".join(f"{p:.2f}:{n}" for p, n in raw))
