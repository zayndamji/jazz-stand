import json, sys, numpy as np
import os as _os, sys as _sys
_sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
from tunecommon import Layout

rh = json.load(open(sys.argv[4] if len(sys.argv) > 4 else "rh.json")); LAY = Layout(sys.argv[1]); M = LAY.beats
NAMES = "C Db D Eb E F Gb G Ab A Bb B".split()
nm = lambda p: NAMES[p % 12] + str(p // 12 - 1)
lo, hi = int(sys.argv[2]), int(sys.argv[3])
for bar in range(lo, hi + 1):
    ns = [r for r in rh if M * (bar - 1) - 0.12 <= r["b"] < M * bar - 0.12]
    ch = LAY.bar_text(bar)
    print(f"{bar:3d} {ch:15s} " + "  ".join(f"{r['b'] - M * (bar - 1) + 1:4.2f}:{nm(r['p'])}" for r in ns))
