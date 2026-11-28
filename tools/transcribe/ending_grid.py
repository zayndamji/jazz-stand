"""A ritardando ending on a section's beat grid: the band's tracked beats are kept while they hold (the first
TRUSTED bars), then every later bar runs from one downbeat anchor to the next, its beats growing geometrically from
the last trusted beat's length, so the pulse slows smoothly instead of jumping. The final bar (from the last anchor)
continues the slowing for one more bar: a held final chord takes its length from it.

  ending_grid.py BEATS.json BEATS_PER_BAR TRUSTED ANCHOR [ANCHOR ...]      (rewrites BEATS.json; keeps a .tracked copy)

ANCHOR: the downbeat (seconds, in the grid's time) of each bar after bar TRUSTED + 1, from where the soloist and the
band land together (a chord struck with the bass note); the tracker runs on after the band has stopped, so its beats
there are noise. Use it where the record slows into its last chord (a ballad's rall.), after the band's grid. LAYOUT (environment): the
section's layout chart, when a bar has its own meter ("2/4 G7"): TRUSTED and each slowing bar then count their own beats.
The trusted beats (pickup included) are smoothed as perform.py would (a line through nine beats; the first downbeat
kept, so the join with the section before stays exact), so run the section
with "smooth": false in transcription.json: smoothing again would flatten the ritardando.
"""
import json, os, shutil, sys
import numpy as np

path, B, trusted = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
anchors = [float(x) for x in sys.argv[4:]]
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tunecommon import Layout
LAY = Layout(os.environ["LAYOUT"]) if os.environ.get("LAYOUT") else None
beats_in = lambda k: LAY.bar_beats(k) if LAY else B                 # section bar k's beats
first_beats = beats_in(1)
trusted_beats = LAY.downbeat(trusted + 1) if LAY else trusted * B
g = json.load(open(path))
if not os.path.exists(path + ".tracked"): shutil.copy(path, path + ".tracked")
src = json.load(open(path + ".tracked"))
raw = np.array(src["pickup"] + src["beats"][:trusted_beats + 1]); npk = len(src["pickup"])
idx = np.arange(len(raw)); sm = np.empty(len(raw))
for i in idx:
    lo, hi = max(0, i - 4), min(len(raw), i + 5); a, b = np.polyfit(idx[lo:hi], raw[lo:hi], 1); sm[i] = a * i + b
# the section's first downbeat stays where the tracker (and the section before) put it: the join keeps the pulse
# unbroken; the smoothing's offset there fades in over the first bar
d0 = raw[npk] - sm[npk]
for i in range(npk, min(len(sm), npk + first_beats + 1)): sm[i] += d0 * (1 - (i - npk) / first_beats)
print(f"trusted beats smoothed: {1000 * np.std(raw - sm):.1f} ms jitter taken out; first downbeat kept ({1000 * d0:+.0f} ms faded over bar 1)")
pickup = sm[:npk].tolist(); beats = sm[npk:].tolist()        # through the downbeat after the trusted bars
L = beats[-1] - beats[-2]

def ratio(L, span, n):
    """r with L*(r + r^2 + ... + r^n) = span."""
    lo, hi = 0.5, 3.0
    for _ in range(80):
        r = (lo + hi) / 2
        if L * sum(r ** k for k in range(1, n + 1)) > span: hi = r
        else: lo = r
    return (lo + hi) / 2

r = 1.0
for j, a in enumerate(anchors):
    n = beats_in(trusted + 1 + j)
    span = a - beats[-1]
    assert span > 0, f"anchor {a} is before the bar's downbeat {beats[-1]:.3f}"
    r = ratio(L, span, n)
    for k in range(1, n + 1):
        L *= r; beats.append(beats[-1] + L)
    beats[-1] = a                                          # exact, against rounding
    print(f"bar to {a:.3f} s: {span:.2f} s, beats growing x{r:.3f} (last {L:.2f} s, {60 / L:.0f} BPM)")
for k in range(beats_in(trusted + 1 + len(anchors))):       # the final bar, still slowing
    L *= r; beats.append(beats[-1] + L)
print(f"final bar from {anchors[-1]:.3f} s to {beats[-1]:.3f} s; {len(beats)} beats (were {len(src['beats'])})")
json.dump({**src, "pickup": pickup, "beats": beats, "after": []}, open(path, "w"))
