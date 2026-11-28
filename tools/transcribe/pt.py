"""Piano transcription (ByteDance, Kong et al. 2021) of the piano stem; weights loaded weights-only.

  pt.py WAV [WEIGHTS] OUT.json T0      (WEIGHTS defaults to weights/piano.pth next to this script; README, Setup)"""
import json, os, sys, torch, librosa
from piano_transcription_inference import PianoTranscription, sample_rate
args = sys.argv[1:]
if len(args) == 3: args.insert(1, os.path.join(os.path.dirname(os.path.abspath(__file__)), "weights", "piano.pth"))
wav, weights, out_path, offset = args[0], args[1], args[2], float(args[3])
audio, _ = librosa.load(wav, sr=sample_rate, mono=True)
t = PianoTranscription(device="cpu", checkpoint_path=weights)
res = t.transcribe(audio, out_path + ".mid")
out = [{"t": round(float(e["onset_time"]) + offset, 4), "e": round(float(e["offset_time"]) + offset, 4), "p": int(e["midi_note"]), "a": round(float(e["velocity"]) / 127, 3)} for e in res["est_note_events"]]
out.sort(key=lambda n: (n["t"], n["p"]))
json.dump(out, open(out_path, "w")); print(len(out), "notes")
