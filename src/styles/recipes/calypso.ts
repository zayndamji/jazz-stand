import type { CompHit, Groove } from "../comping";
import { partStyle } from "../parts";
import { chordsOnBeats } from "../parts/endings";
import { straightEighths } from "../parts/moments";
import { patternBass, patternComp, patternDrums, type BassFigure, type DrumGroove, type FillHit } from "../parts/pattern";

/**
 * Calypso, straight eighths with a two-beat bounce (St. Thomas): the bass on 1, the and of 2 and 3, the guitar
 * skanking on the offbeats, the piano pushing between them, the drums with the kick on 1, the and of 2 and 3, the
 * cross-stick on 2 and 4 and the cowbell on the offbeats. Not measured against a record yet.
 */

const BASS: BassFigure[] = [
  { weight: 1, bars: [[[0, "R", 1.4, 0.84], [1.5, "5", 0.45, 0.7], [2, "R", 0.9, 0.78], [3, "5", 0.9, 0.72]]] },
  { weight: 0.8, bars: [[[0, "R", 1.4, 0.84], [1.5, "R", 0.45, 0.7], [2, "5", 0.9, 0.76], [3, "3", 0.45, 0.7], [3.5, "A", 0.45, 0.66]]] },
];

const g = (id: string, weight: number, a: CompHit[], b: CompHit[]): Groove => ({ id, weight, bars: [a, b] });
/** The guitar's skank on every offbeat eighth. */
const SKANK: Groove[] = [g("offbeats", 1, [[1, 0.35, 0.5], [3, 0.35, 0.46], [5, 0.35, 0.5], [7, 0.35, 0.46]], [[1, 0.35, 0.5], [3, 0.35, 0.46], [5, 0.35, 0.5], [7, 0.35, 0.48]])];
/** The piano between the guitar's strokes. */
const PIANO: Groove[] = [
  g("push", 1, [[0, 0.8, 0.46], [3, 0.5, 0.44], [6, 0.6, 0.46]], [[1, 0.5, 0.44], [3, 0.5, 0.46], [6, 0.9, 0.46]]),
  g("held", 0.6, [[0, 1.4, 0.46], [6, 0.8, 0.44]], [[3, 0.9, 0.46], [7, 0.5, 0.46]]),
];

const groove = (top: "hat" | "ride"): DrumGroove => ({
  weight: 1,
  lines: {
    [top]: [[0.3, 0.48, 0.3, 0.48, 0.3, 0.48, 0.3, 0.52]],
    cowbell: [[0, 0.34, 0, 0.34, 0, 0.34, 0, 0.36], [0, 0.34, 0, 0.34, 0.28, 0.34, 0, 0.36]],
    rim: [[0, 0, 0.5, 0, 0, 0, 0.52, 0]],
    kick: [[0.62, 0, 0, 0.42, 0.58, 0, 0, 0]],
  },
});
const e8 = (from: number, sounds: ("snare" | "tomHigh" | "tomLow")[]): FillHit[] => sounds.map((s, k) => [from + k / 2, s, 0.32 + (k * 0.2) / sounds.length]);
const FILLS = {
  phrase: [e8(3, ["snare", "tomHigh"]), [[3.5, "snare", 0.34]] as FillHit[]],
  section: [e8(2, ["snare", "snare", "tomHigh", "tomLow"]), e8(2, ["tomHigh", "tomHigh", "tomLow", "tomLow"])],
  form: [e8(1, ["snare", "snare", "snare", "tomHigh", "tomHigh", "tomLow"])],
};

export const calypso = partStyle({
  id: "calypso",
  name: "Calypso",
  band: ["bass", "guitar", "piano", "drums"],
  mix: { bass: 7, guitar: -2, piano: -1, drums: 2 },
  // Overall level from measured loudness (local/measure/style_loudness.py), so styles play about equally loud.
  level: 0.5,
  moment: straightEighths(),
  ending: chordsOnBeats(),
  parts: [
    patternBass({ figures: BASS, home: 36 }),
    patternComp({ track: "guitar", grooves: SKANK, voicing: "guitar", legato: 0.6 }),
    patternComp({ grooves: PIANO, voicing: "open", register: 2, push: true }),
    patternDrums({ head: [groove("hat")], solo: [groove("ride")], fills: FILLS, breathe: ["hat", "cowbell"] }),
  ],
});
