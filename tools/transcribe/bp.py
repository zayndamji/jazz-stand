import json, sys
from basic_pitch.inference import predict, Model
from basic_pitch import ICASSP_2022_MODEL_PATH
import pathlib
onnx = pathlib.Path(ICASSP_2022_MODEL_PATH).with_suffix(".onnx") if not str(ICASSP_2022_MODEL_PATH).endswith(".onnx") else ICASSP_2022_MODEL_PATH
model = Model(str(pathlib.Path(ICASSP_2022_MODEL_PATH).parent / "nmp.onnx"))
_, midi, notes = predict(sys.argv[1], model, onset_threshold=0.5, frame_threshold=0.3, minimum_note_length=50, minimum_frequency=60, maximum_frequency=2100, melodia_trick=True, multiple_pitch_bends=False)
offset = float(sys.argv[2])
out = [{"t": round(s + offset, 4), "e": round(e + offset, 4), "p": int(p), "a": round(float(a), 3)} for s, e, p, a, *_ in notes]
out.sort(key=lambda n: (n["t"], n["p"]))
json.dump(out, open(sys.argv[3], "w"))
print(len(out), "notes")
