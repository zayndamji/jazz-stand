"""Two transcriptions side by side, bar by bar: notes as beat:pitch (beat 1.00 is the downbeat), and how many
onsets agree (same pitch within a sixth of a beat). Usage: compare.py A.musicxml B.musicxml [FROM TO]."""
import re, sys
NAMES = "C Db D Eb E F Gb G Ab A Bb B".split()
PC = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
def bars(path):
    out = {}
    for num, body in re.findall(r'<measure number="(\d+)">(.*?)</measure>', open(path).read()):
        pos, notes = 0.0, []
        for n in re.findall(r"<note>(.*?)</note>", body):
            d = int(re.search(r"<duration>(\d+)", n).group(1)) / 12
            chord = "<chord/>" in n
            st = re.search(r"<step>(\w)</step>(?:<alter>(-?\d)</alter>)?<octave>(\d)", n)
            if st and '<tie type="stop"/>' not in n:
                p = 12 * (int(st.group(3)) + 1) + PC[st.group(1)] + int(st.group(2) or 0)
                notes.append((round(pos - (d if chord else 0), 3) if chord else round(pos, 3), p))
            if not chord: pos += d
        out[int(num) - 1] = notes        # measure 1 is the pickup, bar 0
    return out
a, b = bars(sys.argv[1]), bars(sys.argv[2])
lo, hi = (int(sys.argv[3]), int(sys.argv[4])) if len(sys.argv) > 4 else (0, max(a))
nm = lambda p: NAMES[p % 12] + str(p // 12 - 1)
tot = agree = 0
for bar in range(lo, hi + 1):
    x, y = a.get(bar, []), b.get(bar, [])
    m = sum(1 for s, p in x if any(abs(s - t) < 0.17 and p == q for t, q in y))
    tot += max(len(x), len(y)); agree += m
    flag = "" if m == len(x) == len(y) else "  <-- differs"
    print(f"bar {bar:3d}  A {' '.join(f'{s + 1:.2f}:{nm(p)}' for s, p in x)}")
    print(f"         B {' '.join(f'{s + 1:.2f}:{nm(p)}' for s, p in y)}{flag}")
print(f"agreeing notes {agree} of {tot}")
