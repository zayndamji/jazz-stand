#!/usr/bin/env python3
"""Balance between a transcription's hands: the site's take against the record, note by note.

  balance.py TUNEDIR TAKE [--write]

TUNEDIR is tunes/<id>/ (performance.json, analysis/performance-sources.json from the build, and the piano stem named
by transcription.json's "piano"); TAKE is a take's name in TUNEDIR/analysis/ (TAKE.webm and TAKE.json from scripts/record-site.js,
recorded with both hands soloed and the band silent, Timing and Dynamics "As played"). For any tune.

For each performed note inside the take: its level at its onset (the fundamental's peak within 80 ms, in dB), in the
take at its scheduled time (plus the recorder's constant delay, the median offset of attacks found at the notes'
pitches) and in the record at its measured time. Notes that share a fundamental with another note
struck with them (the same pitch class an octave apart, or a lower note's 2nd to 5th partial within 3%) are left
out, in both. Per hand, level against velocity and pitch is fitted on the site and on the record: the slopes' ratio says how much
wider the hand's dynamics should be (scale, around the hand's median velocity, its pivot), and the fits' difference
at the pivot how loud the site plays the hand. --write puts the calibration in balance.json (on top of what the take
played with: scales multiply, at most x1.5 or /1.5 a round; the left hand's db moves to the right hand's offset, the
right hand is the reference). The build copies it into performance.json (`hands`). Record again and run without
--write to check: dynamics near x1.00 and the left hand near 0 dB against the right.
"""
import json, os, subprocess, sys
import numpy as np

tune, take = sys.argv[1], sys.argv[2]
# the piano stem: the tune's transcription.json ("piano"), or a third argument
AUDIO = next((a for a in sys.argv[3:] if not a.startswith("--")), None) or json.load(open(f"{tune}/transcription.json"))["piano"]
write = "--write" in sys.argv
SR, NFFT, HOP = 22050, 4096, 128

def decode(path):
    raw = subprocess.run(["ffmpeg", "-v", "quiet", "-i", path, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32)

def spectrum(y):
    win = np.hanning(NFFT).astype(np.float32)
    n = 1 + (len(y) - NFFT) // HOP
    frames = np.lib.stride_tricks.as_strided(y, (n, NFFT), (y.strides[0] * HOP, y.strides[0]))
    return np.abs(np.fft.rfft(frames * win, axis=1)).T, np.fft.rfftfreq(NFFT, 1 / SR)

def band(f, midi):
    f0 = 440 * 2 ** ((midi - 69) / 12)
    b = (f > f0 * 0.97) & (f < f0 * 1.03)
    if not b.any(): b = np.abs(f - f0) == np.abs(f - f0).min()
    return b

def onset(S, f, t, midi, tol):
    """The steepest rise of the note's fundamental and 2nd partial within tol seconds of t (centre of the frame)."""
    bins = band(f, midi) | band(f, midi + 12)
    c = NFFT / 2 / SR                                   # a frame's time is its centre
    i0, i1 = int((t - tol - c) * SR / HOP), int((t + tol - c) * SR / HOP) + 2
    if i0 < 1 or i1 >= S.shape[1]: return None
    E = np.log(1e-9 + (S[bins, i0 - 1:i1] ** 2).sum(0)); d = np.diff(E); k = int(np.argmax(d))
    return (i0 + k) * HOP / SR + NFFT / 2 / SR if d[k] >= 0.2 else None

def level(S, f, t, midi):
    """Loudness of the note: its first five partials' peak energies within 80 ms of the onset, in dB. The partials
    rather than the fundamental: a low note's loudness is mostly in its partials, and a demucs piano stem keeps some
    bass bleed on the low fundamentals."""
    i0 = int((t - NFFT / 2 / SR) * SR / HOP); e = 0.0
    for k in range(1, 6):
        seg = S[band(f, midi + 12 * np.log2(k)), max(0, i0 - 1):i0 + int(0.08 * SR / HOP) + 1]
        if seg.size: e += float((seg ** 2).max(1).sum())
    return 10 * np.log10(e + 1e-12) if e > 0 else None

perf = json.load(open(f"{tune}/performance.json"))
src = json.load(open(f"{tune}/analysis/performance-sources.json"))["notes"]
info = json.load(open(f"{tune}/analysis/{take}.json"))
starts = {int(k): v for k, v in info["barStarts"].items() if k.isdigit()}
spb = 60 / info["bpm"]
site_t = lambda n: (starts[n["bar"]] + n["beat"] - info["recordedFromBeat"]) * spb + info["lookAhead"]
TS, Tf = spectrum(decode(f"{tune}/analysis/{take}.webm")); dur = TS.shape[1] * HOP / SR
RS, Rf = spectrum(decode(f"{tune}/{AUDIO}"))

inside = [n for n in src if n["bar"] in starts and 0.3 < site_t(n) < dur - 0.5]
# notes sharing a fundamental with another struck with them (within 60 ms in the record) are left out
def masked(n):
    f0 = 440 * 2 ** ((n["midi"] - 69) / 12)
    for m in src:
        if m is n or abs(m["t"] - n["t"]) > 0.06: continue
        if (m["midi"] - n["midi"]) % 12 == 0: return True
        fm = 440 * 2 ** ((m["midi"] - 69) / 12)
        if fm < f0 and any(abs(k * fm - f0) < 0.03 * f0 for k in range(2, 6)): return True
    return False
clean = [n for n in inside if not masked(n)]
# the recorder's constant delay: the median offset of the attacks found near where notes should be
first = [onset(TS, Tf, site_t(n), n["midi"], 0.12) for n in clean]
bias = float(np.median([a - site_t(n) for a, n in zip(first, clean) if a is not None]))
# levels at the known onsets (the take's from the schedule and that delay, the record's as measured)
rows = []
for n in clean:
    ls, lr = level(TS, Tf, site_t(n) + bias, n["midi"]), level(RS, Rf, n["t"], n["midi"])
    if ls is not None and lr is not None: rows.append((n["hand"], n["midi"], n["vel"], ls, lr))
old = perf.get("hands", {})
print(f"{take}: {len(inside)} notes in the take, {len(clean)} with a fundamental of their own, {len(rows)} measured; recorder delay {1000 * bias:+.0f} ms")
# Per hand: level = a + b * velocity + c * pitch, fitted on the site and on the record. b_record / b_site is how much
# wider the hand's dynamics should be; the fits' difference at the hand's pivot is how loud the site plays it.
rng = np.random.default_rng(1)
fit, new = {}, {}
for hand in ("rh", "lh"):
    r = np.array([x[1:] for x in rows if x[0] == hand], float)
    if len(r) < 20: print(f"  {hand}: only {len(r)} notes"); continue
    pitch, vel, site, rec = r.T
    X = np.c_[vel, pitch, np.ones(len(r))]
    cs, cr = np.linalg.lstsq(X, site, rcond=None)[0], np.linalg.lstsq(X, rec, rcond=None)[0]
    boot = []
    for _ in range(300):
        i = rng.integers(0, len(r), len(r))
        a, b = np.linalg.lstsq(X[i], site[i], rcond=None)[0], np.linalg.lstsq(X[i], rec[i], rcond=None)[0]
        boot.append(b[0] / a[0])
    h = old.get(hand, {})
    pivot = h.get("pivot", float(np.median([n["vel"] for n in src if n["hand"] == hand])))
    at = np.array([pivot, np.median(pitch), 1.0])
    fit[hand] = {"offset": float(cs @ at - cr @ at), "ratio": float(cr[0] / cs[0]), "ci": np.percentile(boot, [5, 95])}
    print(f"  {hand}: {len(r)} notes; dB per velocity step site {cs[0]:.3f}, record {cr[0]:.3f}: dynamics x{fit[hand]['ratio']:.2f} "
          f"(90% {fit[hand]['ci'][0]:.2f} to {fit[hand]['ci'][1]:.2f}); site minus record at velocity {pivot:.0f}: {fit[hand]['offset']:+.1f} dB; "
          f"levels r {np.corrcoef(site, rec)[0, 1]:.2f}; played with {h or 'no calibration'}")
    new[hand] = {"scale": round(h.get("scale", 1) * float(np.clip(fit[hand]["ratio"], 0.67, 1.5)), 3), "pivot": round(pivot, 1), "db": h.get("db", 0)}
if "rh" in fit and "lh" in fit:
    off = fit["lh"]["offset"] - fit["rh"]["offset"]
    new["lh"]["db"] = round(new["lh"].get("db", 0) - off, 1)
    print(f"  left hand against right: {off:+.1f} dB on the site compared with the record")
    print(f"  calibration: {new}")
    if write:
        json.dump({"hands": new, "measured": {"take": take, "notes": len(rows), "lhAgainstRh": round(off, 2),
                   "dynamics": {k: round(v["ratio"], 3) for k, v in fit.items()}}}, open(f"{tune}/balance.json", "w"), indent=1)
        print(f"  wrote {tune}/balance.json; rebuild to apply, then record and check again")
