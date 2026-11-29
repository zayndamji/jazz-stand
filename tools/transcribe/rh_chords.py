#!/usr/bin/env python3
"""Add a pianist's right-hand chord tones to the printed line: his octaves and the notes he voices under the melody.

  rh_chords.py HEAD.musicxml FIRST NB CHART.json    (run from the section's evidence folder, before perform.py)

For each printed right-hand note of measures FIRST (the section's pickup bar) to FIRST + NB: its onset in the piano
model's notes (same pitch, near where the notation puts it plus the local timing offset), then the notes struck
with it (within 40 ms) an octave above it, or under it down to F4, that basic-pitch found too (within 60 ms) or the
piano model heard at least 0.8 as loud (an octave above: basic-pitch's only, with CONFIRM_UP=1). They go into the measure as <chord/> notes of the same length (no ties), so
the site plays them with the line and perform.py gives each its own timing and velocity. For a chordal head (a
pianist stating the melody in octaves and voicings), and with CONFIRM_UP=1 for a solo line's chords (locked hands,
block chords, voicings under the line).
"""
import json, re, sys
import numpy as np

sys.path.insert(0, __import__("os").path.dirname(__import__("os").path.abspath(__file__)))
from tunecommon import Sheet, spell as spell_note
XML, FIRST, NB, SHEET = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), Sheet(sys.argv[4])
STEP = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
g = json.load(open("beats.json")); B = np.array(g["pickup"] + g["beats"] + g["after"]); OFF = len(g["pickup"])
beat_of = lambda t: float(np.interp(t, B, np.arange(len(B))) - OFF)
pt = json.load(open("notes-pt.json")); bp = json.load(open("notes.json"))
for x in pt: x["b"] = beat_of(x["t"])
rh = json.load(open("rh-filled.json")); rb = np.array([beat_of(r["t"]) for r in rh]); dev = rb - np.round(rb)
def local_offset(b):
    m = (np.abs(rb - b) < 12) & (np.abs(dev) < 0.2)
    return float(np.median(dev[m])) if m.sum() >= 5 else 0.0

xml = open(XML).read()
div = int(re.search(r"<divisions>(\d+)</divisions>", xml).group(1))
# CONFIRM_UP=1 (a solo line's "chordal": "voicings"): an octave above a line note only when basic-pitch hears it too. The
# piano model doubles single lines an octave up, loudly; in a head stated in octaves its loud octaves are his.
CONFIRM_UP = __import__("os").environ.get("CONFIRM_UP") == "1"
heard_by_bp = lambda x: any(abs(y["t"] - x["t"]) < 0.06 and y["p"] == x["p"] for y in bp)
added = 0
def fix(m):
    global added
    num = int(m.group(1))
    if not FIRST <= num <= FIRST + NB: return m.group(0)
    if __import__("os").environ.get("SKIP0") == "1" and num == FIRST: return m.group(0)   # the bar before belongs to another section
    body = m.group(3)
    staff2 = body.find("<backup>")
    head, tail = (body, "") if staff2 < 0 else (body[:staff2], body[staff2:])
    notes = list(re.finditer(r"<note\b[^>]*>.*?</note>", head, re.S))
    pos, out, last = 0.0, [], 0
    for k, nm in enumerate(notes):
        n = nm.group(0)
        d = int(re.search(r"<duration>(\d+)", n).group(1)) / div
        chord = "<chord/>" in n
        start = pos if not chord else start
        if not chord: pos += d
        p = re.search(r"<step>([A-G])</step>(?:\s*<alter>(-?\d+)</alter>)?\s*<octave>(\d)</octave>", n)
        out.append(head[last:nm.end()]); last = nm.end()
        if not p or chord or '<tie type="stop"/>' in n: continue
        # chord notes already written after this one stay; new ones go after them
        nxt = notes[k + 1].group(0) if k + 1 < len(notes) else ""
        if "<chord/>" in nxt: continue
        midi = 12 * (int(p.group(3)) + 1) + STEP[p.group(1)] + int(p.group(2) or 0)
        nb = SHEET.start(num) - SHEET.start(FIRST + 1) + start      # the section's beat (0 = its bar 1's downbeat)
        exp = nb + local_offset(nb)
        cand = [x for x in pt if x["p"] == midi and abs(x["b"] - exp) < 0.25]
        if not cand: continue
        main = min(cand, key=lambda x: abs(x["b"] - exp))
        partners = sorted({x["p"] for x in pt if abs(x["t"] - main["t"]) < 0.04 and x["p"] != midi
                           and (x["p"] == midi + 12 or 65 <= x["p"] < midi)
                           and (heard_by_bp(x) or (x["a"] >= 0.8 * main["a"] and not (CONFIRM_UP and x["p"] == midi + 12)))})
        for q in partners:
            st, al, oc = spell_note(q, SHEET.chord_at(num, min(start, SHEET.bar_beats(num) - 0.01)), SHEET)
            c = re.sub(r"<pitch>.*?</pitch>", f"<pitch><step>{st}</step>{f'<alter>{al}</alter>' if al else ''}<octave>{oc}</octave></pitch>", n, flags=re.S)
            c = re.sub(r'<tie type="(start|stop)"/>', "", c)
            c = re.sub(r"<notations>.*?</notations>", "", c, flags=re.S)
            c = c.replace("<note>", "<note><chord/>", 1) if c.startswith("<note>") else re.sub(r"^<note([^>]*)>", r"<note\1><chord/>", c)
            out.append(c); added += 1
    out.append(head[last:])
    return f'<measure number="{num}"{m.group(2)}>{"".join(out)}{tail}</measure>'
xml = re.sub(r'<measure number="(\d+)"([^>]*)>(.*?)</measure>', fix, xml, flags=re.S)
open(XML, "w").write(xml)
print(f"right-hand chord tones added in measures {FIRST}-{FIRST + NB}: {added}")
