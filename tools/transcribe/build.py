#!/usr/bin/env python3
"""Build a transcription from its evidence: head.txt, head.musicxml and performance.json, for any tune.

  python3 tools/transcribe/build.py tunes/<id>

Reads tunes/<id>/transcription.json:
  {
    "piano": "Song_piano.mp3",                       the piano stem (balance.py reads it)
    "reference": "solo",                             the section whose level calibration the performance uses
    "sections": {
      "<name>": {
        "evidence": "analysis/<section>",                      in the tune folder: notes-pt.json, notes.json, rh-filled.json, beats.json...
        "layout": "<layout chart in the tune folder>",          pickup bar and one chorus (tunecommon.Layout)
        "corrections": "<file in the tune folder>",              bars written out by hand (created empty if missing)
        "choruses": 1,                                           choruses after the pickup bar
        "label": "Head",                                         first section's label for a one-chorus section
        "chordal": true,                                         add the right hand's octaves and voicings (rh_chords.py);
                                                                 "voicings" for a solo line: octaves above only both models'
        "smooth": false,                                         the grid is smooth already (head_grid.py's)
        "bass": "<file in the tune folder>",                     the record's bass: bass_line.py with these bar corrections
        "drums": true                                            the record's drums (drum_hits.py's drum-hits.json)
      }, ...
    },
    "sheet": [                                       the printed bars in order, as head-text lines
      {"text": "@Intro [Fm7] r/2."},                 a line written as is
      {"section": "<name>", "bars": [0, 0], "unlabel": true},   a section's bars (0 = its pickup bar), labels dropped
      {"section": "<name>", "bars": [0, 0], "label": "Intro"},  ... or the first one's label set (the chart's section)
      ...
    ]
  }
Each section's bars must be printed in one run (several items in a row are one run); from where they land the build knows which printed bars each
section's performance covers. Then: to_head2.py per section, the sheet stitched into head.txt, make_head_t16.py,
rh_chords.py on chordal sections, bass_line.py where a section names "bass", perform.py per section (merged, the
reference section's calibration, the tune's balance.json "hands" if present; the record's bass and drums where the
section asks for them: "bass", "drums"), the times sidecar analysis/performance-sources.json, and lh_staff.py.
"""
import json, os, subprocess, sys, tempfile

TX = os.path.dirname(os.path.abspath(__file__))
TUNE = os.path.abspath(sys.argv[1])
cfg = json.load(open(os.path.join(TUNE, "transcription.json")))
here = lambda f: os.path.join(TUNE, f)
sections = cfg["sections"]

def run(*args, cwd=None, env=None):
    subprocess.run([sys.executable, *args], check=True, cwd=cwd, env={**os.environ, **(env or {})})

def lines_of(name):
    s = sections[name]
    lay = json.load(open(here(s["layout"])))
    nb = s.get("choruses", 1) * sum(len(x["bars"]) for x in lay["form"])
    if not os.path.exists(here(s["corrections"])): json.dump({"bars": {}}, open(here(s["corrections"]), "w"))
    with tempfile.TemporaryDirectory() as tmp:
        out = os.path.join(tmp, "s.txt")
        run(os.path.join(TX, "to_head2.py"), "rh-filled.json", here(s["layout"]), out, here(s["corrections"]),
            cwd=here(s["evidence"]), env={"NB": str(nb), **({"LABEL": s["label"]} if "label" in s else {})})
        ls = [l for l in open(out).read().split("\n") if l and not l.startswith("#") and not l.startswith(("key:", "time:", "per-line:"))]
        hdr = [l for l in open(out).read().split("\n") if l.startswith(("key:", "time:"))]
    assert len(ls) == nb + 1, (name, len(ls), nb)
    return ls, hdr, nb

made = {name: lines_of(name) for name in sections}
# the sheet, and where each section's bars are printed
out, placed, header = [], {}, None
for item in cfg["sheet"]:
    if "text" in item:
        out.append(item["text"]); continue
    ls, hdr, nb = made[item["section"]]; header = header or hdr
    a, b = item["bars"]
    for k in range(a, b + 1):
        line = ls[k]
        if (item.get("unlabel") or item.get("label")) and line.startswith("@"): line = line.split(" ", 1)[1]
        if item.get("label") and k == a: line = f"@{item['label']} {line}"
        out.append(line)
        placed.setdefault(item["section"], []).append((k, len(out)))     # (section bar, printed bar)
txt = here("head.txt")
open(txt, "w").write("\n".join(["# Written by tools/transcribe/build.py from transcription.json; never edit by hand.",
                                *header, "per-line: 4", *out]) + "\n")
run(os.path.join(TX, "make_head_t16.py"), txt)
xml = here("head.musicxml")

span = {}
for name, pl in placed.items():
    ks = [k for k, _ in pl]; ps = [p for _, p in pl]
    first = ps[0] - ks[0]                                 # printed number of the section's bar 0
    assert all(p - k == first for k, p in pl) and ks == list(range(ks[0], ks[-1] + 1)), f"{name}: its bars must print in one run"
    span[name] = (first, ks[0], ks[-1])

for name, (first, a, b) in span.items():
    s = sections[name]
    if s.get("chordal"):
        run(os.path.join(TX, "rh_chords.py"), xml, str(first), str(b), here("chart.json"), cwd=here(s["evidence"]),
            env={"SKIP0": "1" if a > 0 else "0", "CONFIRM_UP": "1" if s["chordal"] == "voicings" else "0"})

parts = {}
for name, (first, a, b) in span.items():
    s = sections[name]
    with tempfile.TemporaryDirectory() as tmp:
        p = os.path.join(tmp, "p.json")
        print(f"--- {name}: printed bars {first + a} to {first + b}")
        if s.get("bass"):
            run(os.path.join(TX, "bass_line.py"), here(s["layout"]), here(s["bass"]), cwd=here(s["evidence"]),
                env={"NB": str(b), "SKIP0": "1" if a > 0 else "0"})
        run(os.path.join(TX, "perform.py"), xml, str(first), p, here(s["layout"]), cwd=here(s["evidence"]),
            env={"NB": str(b), "SKIP0": "1" if a > 0 else "0", "SMOOTH": "1" if s.get("smooth", True) else "0", "DRUMS": "1" if s.get("drums") else "0"})
        parts[name] = json.load(open(p))
ref = parts[cfg.get("reference", next(iter(parts)))]
merged = {**ref, "span": [min(p["span"][0] for p in parts.values()), max(p["span"][1] for p in parts.values())],
          "source": cfg.get("source", ref.get("source", "")),
          "notes": sorted((n for p in parts.values() for n in p["notes"]), key=lambda n: (n["bar"], n["beat"], n["midi"]))}
if os.path.exists(here("balance.json")): merged["hands"] = json.load(open(here("balance.json")))["hands"]
for part in ("bass", "drums"):                    # the record's parts, from every section that has them
    merged.pop(part, None)
    if any(part in p for p in parts.values()):
        merged[part] = sorted((n for p in parts.values() for n in p.get(part, [])), key=lambda n: (n["bar"], n["beat"]))
os.makedirs(here("analysis"), exist_ok=True)
json.dump({"notes": merged["notes"]}, open(here("analysis/performance-sources.json"), "w"), separators=(",", ":"))
merged["notes"] = [{k: v for k, v in n.items() if k != "t"} for n in merged["notes"]]
json.dump(merged, open(here("performance.json"), "w"), separators=(",", ":"))
print(f"performance.json: {len(merged['notes'])} notes, span {merged['span']}")
run(os.path.join(TX, "lh_staff.py"), xml, here("performance.json"), here("chart.json"))
