"""Add bar corrections to corrections.json from compact lines: BAR | PITCH:START:LEN ... | why
START and LEN in beats from the bar line, fractions allowed (2+1/3). An empty note list makes the bar a rest."""
import json, sys
from fractions import Fraction
path = sys.argv[1]
try: corr = json.load(open(path))
except FileNotFoundError: corr = {"bars": {}}
num = lambda s: float(sum(Fraction(x) for x in s.split("+")))
for line in sys.stdin:
    line = line.strip()
    if not line or line.startswith("#"): continue
    bar, notes, why = [x.strip() for x in line.split("|")]
    spec = []
    for tok in notes.split():
        p, st, ln = tok.split(":"); spec.append([num(st), p, num(ln)])
    corr["bars"][str(int(bar))] = {"notes": spec, "why": why}
json.dump(corr, open(path, "w"), indent=1)
print(len(corr["bars"]), "bars corrected")
