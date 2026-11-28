"""Every raw note of a bar, both models side by side, for reviewing a transcription by hand.

  evidence.py LAYOUT FROM TO [MINPITCH]     (run from a section's evidence folder; any meter)

Per bar (bar 0 = the pickup bar): onsets clustered within 50 ms, each note as PITCH(pt velocity / bp amplitude),
'pt' or 'bp' only when one model found it, and '*' on the note the line (rh-filled.json) took. Beats count from 1.
"""
import json, sys
import numpy as np
import os as _os, sys as _sys
_sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
from tunecommon import Layout

M = Layout(sys.argv[1]).beats; lo, hi = int(sys.argv[2]), int(sys.argv[3]); minp = int(sys.argv[4]) if len(sys.argv) > 4 else 60
g = json.load(open("beats.json")); B = np.array(g["pickup"] + g["beats"] + g["after"]); off = len(g["pickup"])
pos = lambda t: float(np.interp(t, B, np.arange(len(B))) - off)
pt = json.load(open("notes-pt.json")); bp = json.load(open("notes.json")); line = json.load(open("rh-filled.json"))
NAMES = "C Db D Eb E F Gb G Ab A Bb B".split(); nm = lambda p: NAMES[p % 12] + str(p // 12 - 1)
ev = [dict(x, src="pt") for x in pt] + [dict(x, src="bp") for x in bp]
ev = [x for x in ev if x["p"] >= minp]; ev.sort(key=lambda x: x["t"])
for bar in range(lo, hi + 1):
    inb = [x for x in ev if M * (bar - 1) - 0.2 <= pos(x["t"]) < M * bar - 0.2]
    cl, cur = [], []
    for x in inb:
        if cur and x["t"] - cur[0]["t"] > 0.05: cl.append(cur); cur = []
        cur.append(x)
    if cur: cl.append(cur)
    out = []
    for c in cl:
        b = pos(c[0]["t"]) - M * (bar - 1) + 1
        ps = {}
        for x in c: ps.setdefault(x["p"], {})[x["src"]] = x["a"]
        ln = {r["p"] for r in line if abs(r["t"] - c[0]["t"]) < 0.06}
        items = []
        for p in sorted(ps, reverse=True):
            s = ps[p]; tag = "" if len(s) == 2 else s and list(s)[0]
            items.append(f"{'*' if p in ln else ''}{nm(p)}({s.get('pt', 0):.2f}/{s.get('bp', 0):.2f}){'' if not tag else ' ' + tag}")
        out.append(f"{b:5.2f}: " + " ".join(items))
    print(f"bar {bar}"); [print("   " + o) for o in out]
