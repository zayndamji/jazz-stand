"""Beat positions again after a section's beat grid changes (a bar of its own meter, an ending re-anchored): every
evidence file that stores a note's beat next to its time gets the beat worked out again from the time on the new
grid, so the line (to_head2.py) and the checks read the new bars. Times, pitches and levels stay as they are.

  regrid.py      (run in the section's evidence folder, after writing its new beats.json)

Files, where present: rh.json, rh-pt.json, rh-merged.json, rh-filled.json ("b" from "t", "be" from "e", "be" kept at
most two beats on as merge.py and rescue.py keep it) and attacks.json ("b" from "t").
"""
import json, os
import numpy as np

g = json.load(open("beats.json")); GB = np.array(g["pickup"] + g["beats"] + g["after"]); off = len(g["pickup"])
pos = lambda t: float(np.interp(t, GB, np.arange(len(GB))) - off)
for name in ("rh.json", "rh-pt.json", "rh-merged.json", "rh-filled.json", "attacks.json"):
    if not os.path.exists(name): continue
    rows = json.load(open(name)); moved = 0
    for r in rows:
        b = round(pos(r["t"]), 3) if name == "attacks.json" else pos(r["t"])      # flux.py rounds its beats
        moved += abs(b - r.get("b", b)) > 1e-3; r["b"] = b
        if "e" in r and "be" in r: r["be"] = min(pos(r["e"]), b + 2)
    json.dump(rows, open(name, "w"))
    print(f"{name}: {len(rows)} rows, {moved} moved")
