"""Right hand from a clean piano transcription, as one best path. Each onset cluster (notes within 40 ms) offers
its top note, or nothing (left hand only). The path's cost adds: a leap from the previous right-hand note
(free up to a fourth, then growing), low register (under Eb4), a note that is not clearly the loudest of a chord
(the line is voiced on top and louder), a long held note inside a low cluster (comping), and skipping a cluster
whose top note sits high and loud (a melody note lost). Viterbi over the clusters, keeping the last chosen pitch
as state. A note an octave under the cluster's top is a candidate too (the models double some notes an octave up).
Usage: hands.py NOTES.json OUT.json (beats.json and T0 as in the other scripts)."""
import json, sys, numpy as np
import os as _os
RH_LOW, RH_HIGH = int(_os.environ.get("RH_LOW", "56")), int(_os.environ.get("RH_HIGH", "88"))
LINE_LOW = int(_os.environ.get("LINE_LOW", "63"))   # under it the line is less likely (default Eb4, a jazz pianist's line)
notes = json.load(open(sys.argv[1])); g = json.load(open("beats.json"))
B = np.array(g["pickup"] + g["beats"] + g["after"]); off = len(g["pickup"])
pos = lambda t: float(np.interp(t, B, np.arange(len(B))) - off)
notes = [n for n in notes if n["e"] - n["t"] >= 0.04]
cl, cur = [], [notes[0]]
for n in notes[1:]:
    if n["t"] - cur[0]["t"] < 0.04: cur.append(n)
    else: cl.append(sorted(cur, key=lambda x: x["p"])); cur = [n]
cl.append(sorted(cur, key=lambda x: x["p"]))
vel = np.array([n["a"] for n in notes]); vmed = float(np.median(vel))
import os
LOW = float(os.environ.get("LOW", "0.15")); LOUD = float(os.environ.get("LOUD", "2.5")); SKIP = float(os.environ.get("SKIP", "1.3"))
def note_cost(c):
    top = c[-1]; p = top["p"]; cost = -LOUD * (top["a"] - vmed)
    if p < LINE_LOW: cost += LOW * (LINE_LOW - p) / 3
    if len(c) >= 2:
        second = c[-2]
        if top["a"] < second["a"] + 0.03: cost += 0.8           # not voiced above the chord
        if p - second["p"] <= 2: cost += 0.6                   # a cluster top, not a line note
    if len(c) >= 3 and p < 67: cost += 1.2
    if top["e"] - top["t"] > 1.0 and len(c) >= 2: cost += 0.6
    if top["a"] < vmed - 0.1: cost += 0.5
    return cost
def skip_cost(c):
    top = c[-1]; s = 0.0
    if top["p"] >= LINE_LOW: s += SKIP + max(0.0, top["a"] - vmed) * 4
    if len(c) == 1 and top["p"] >= 60: s += 0.5
    return s
def leap(a, b):
    d = abs(a - b); return 0.0 if d <= 5 else (d - 5) * 0.12 + (0.8 if d > 12 else 0)
# states: last right-hand pitch (or None at the start); keep the best per pitch
states = {None: (0.0, [])}
for c in cl:
    nxt = {}
    sc = skip_cost(c)
    # candidates: the top note, and the next one down when it is an octave under the top (the model doubled it)
    cands = [(c[-1], note_cost(c))]
    lower = [n for n in c[:-1] if c[-1]["p"] - n["p"] in (12, 24)]
    if lower: cands.append((lower[-1], note_cost(c[:-1] if c[:-1][-1] is lower[-1] else c) + 0.2))
    for last, (cost, path) in states.items():
        if last not in nxt or cost + sc < nxt[last][0]: nxt[last] = (cost + sc, path)
        for n, nc in cands:
            p = n["p"]; k = cost + nc + (leap(last, p) if last is not None else 0)
            if p not in nxt or k < nxt[p][0]: nxt[p] = (k, path + [n])
    states = nxt
cost, path = min(states.values(), key=lambda v: v[0])
out = [{"t": n["t"], "e": n["e"], "p": n["p"], "a": n["a"], "b": pos(n["t"]), "be": pos(n["e"])} for n in path]
json.dump(out, open(sys.argv[2], "w"))
print(len(cl), "clusters,", len(out), "right-hand notes")
