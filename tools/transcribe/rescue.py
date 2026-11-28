"""Fill gaps in the right-hand line: an attack in the stem with no line note within 70 ms gets a note when a
raw model note (either model, Ab3 to E6) sits within 70 ms of it with a pitch among the attack's three likeliest,
the note is not a lower member of a three-note left-hand cluster, and it fits the line: under Eb4 only within a
fourth of the line notes on both sides, otherwise within a sixth of one of them. Writes rh-filled.json and lists what it added."""
import json, numpy as np
import os as _os
RH_LOW, RH_HIGH = int(_os.environ.get("RH_LOW", "56")), int(_os.environ.get("RH_HIGH", "88"))
LINE_LOW = int(_os.environ.get("LINE_LOW", "63"))   # under it the line is less likely (default Eb4, a jazz pianist's line)
line = json.load(open("rh-merged.json")); att = json.load(open("attacks.json"))
raw = json.load(open("notes-pt.json")) + json.load(open("notes.json"))
g = json.load(open("beats.json")); B = np.array(g["pickup"] + g["beats"] + g["after"]); off = len(g["pickup"])
pos = lambda t: float(np.interp(t, B, np.arange(len(B))) - off)
NAMES = "C Db D Eb E F Gb G Ab A Bb B".split(); nm = lambda p: NAMES[p % 12] + str(p // 12 - 1)
added = []
for a in att:
    if not a["pitches"] or any(abs(r["t"] - a["t"]) < 0.07 for r in line + added): continue
    likely = [p for p, s in a["pitches"][:3]]
    cands = [x for x in raw if abs(x["t"] - a["t"]) < 0.07 and RH_LOW <= x["p"] <= RH_HIGH and x["p"] in likely]
    if not cands: continue
    near = [r["p"] for r in line if abs(r["b"] - a["b"]) < 2]
    best = None
    for x in sorted(cands, key=lambda x: likely.index(x["p"])):
        cl = [y for y in raw if abs(y["t"] - x["t"]) < 0.05]
        if len({y["p"] for y in cl}) >= 3 and x["p"] < max(y["p"] for y in cl): continue
        if near and x["p"] < np.median(near) - 14: continue
        prv = [r for r in line if r["t"] < x["t"]][-1:]; nxt = [r for r in line if r["t"] > x["t"]][:1]
        if x["p"] < LINE_LOW and not (prv and nxt and abs(x["p"] - prv[0]["p"]) <= 5 and abs(x["p"] - nxt[0]["p"]) <= 5): continue
        if x["p"] >= LINE_LOW and prv and nxt and min(abs(x["p"] - prv[0]["p"]), abs(x["p"] - nxt[0]["p"])) > 9: continue
        best = x; break
    if best:
        r = {"t": best["t"], "e": best["e"], "p": best["p"], "a": best["a"], "b": pos(best["t"]), "be": pos(best["e"]), "added": True}
        added.append(r)
out = sorted(line + added, key=lambda r: r["t"])
for r in out:
    if r["be"] - r["b"] > 2: r["be"] = r["b"] + 2
json.dump(out, open("rh-filled.json", "w"))
print(len(added), "notes added (beat from the section's first downbeat:pitch):", " ".join(f"{r['b']:.2f}:{nm(r['p'])}" for r in added))
