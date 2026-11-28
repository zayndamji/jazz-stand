"""Piano transcription (ByteDance, Kong et al. 2021) of the piano stem; weights loaded weights-only."""
import json, sys, torch, librosa
from piano_transcription_inference import PianoTranscription, sample_rate
audio, _ = librosa.load(sys.argv[1], sr=sample_rate, mono=True)
t = PianoTranscription(device="cpu", checkpoint_path=sys.argv[2])
res = t.transcribe(audio, sys.argv[3] + ".mid")
offset = float(sys.argv[4])
out = [{"t": round(float(e["onset_time"]) + offset, 4), "e": round(float(e["offset_time"]) + offset, 4), "p": int(e["midi_note"]), "a": round(float(e["velocity"]) / 127, 3)} for e in res["est_note_events"]]
out.sort(key=lambda n: (n["t"], n["p"]))
json.dump(out, open(sys.argv[3], "w")); print(len(out), "notes")
