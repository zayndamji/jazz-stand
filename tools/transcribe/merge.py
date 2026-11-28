"""Union of the two models' right-hand lines. A note both found is kept (basic-pitch's end, which ignores
the pedal); a note only one found is kept when the stem shows a fresh attack at its pitch (energy at the
fundamental and 2nd partial in the 70 ms after the onset at least 1.5 times the 70 ms before)."""
import json, subprocess, numpy as np
pt = json.load(open("rh-pt.json")); bp = json.load(open("rh.json"))
SR = 22050; T0 = float(__import__("os").environ["T0"])   # where piano-solo.wav was cut
x = np.frombuffer(subprocess.run(["ffmpeg", "-v", "error", "-i", "piano-solo.wav", "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True).stdout, np.float32)
def band(t, p):
    i = int((t - T0) * SR); n = 1536
    if i < 0 or i + n > len(x): return 0.0
    sp = np.abs(np.fft.rfft(x[i:i + n] * np.hanning(n))); tot = 0.0
    for h in (1, 2):
        k = int(round(440 * 2 ** ((p - 69) / 12) * h / (SR / n))); tot += sp[max(k - 1, 0):k + 2].max()
    return tot
def attack(t, p): return band(t + 0.005, p) / (band(t - 0.075, p) + 1e-6)
used = set(); out = []; both = only_pt = only_bp = dropped = 0
for a in pt:
    m = [j for j, b in enumerate(bp) if j not in used and abs(b["t"] - a["t"]) < 0.08 and b["p"] == a["p"]]
    if m:
        j = m[0]; used.add(j); out.append({**a, "e": bp[j]["e"], "be": bp[j]["be"]}); both += 1
    elif attack(a["t"], a["p"]) >= 1.5: out.append(a); only_pt += 1
    else: dropped += 1
for j, b in enumerate(bp):
    if j in used: continue
    if any(abs(o["t"] - b["t"]) < 0.08 for o in out): dropped += 1; continue   # a different pitch already there
    if attack(b["t"], b["p"]) >= 1.5: out.append(b); only_bp += 1
    else: dropped += 1
out.sort(key=lambda r: r["t"])
# pedal: a note held more than two beats before a rest is cut to two beats
for r in out:
    if r["be"] - r["b"] > 2: r["be"] = r["b"] + 2
json.dump(out, open("rh-merged.json", "w"))
print(f"both {both}, piano model only {only_pt}, basic-pitch only {only_bp}, dropped {dropped}, total {len(out)}")
