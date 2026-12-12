import type { CompHit, Groove } from "../comping";
import { partStyle } from "../parts";
import { chordsOnBeats } from "../parts/endings";
import { swung } from "../parts/moments";
import { patternBass, patternComp, patternDrums, type BassFigure, type DrumGroove, type FillHit } from "../parts/pattern";

/**
 * Blues shuffle: a hard triplet swing (the offbeat on the last triplet, about 0.67, at every tempo) with a backbeat.
 * The bass walks a boogie line or quarters, the piano riffs on the ands, the drums shuffle on the hi-hat (the ride
 * in the solos) with the snare on 2 and 4. Not measured against a record yet.
 */

const SWUNG = true;

/** Bass figures as [beat, degree, length, velocity] (pattern.ts): a boogie line in shuffled eighths, or walking quarters. */
const BASS: BassFigure[] = [
  {
    weight: 1,
    bars: [
      [[0, "R", 0.5, 0.84], [0.5, "R", 0.3, 0.58], [1, "3", 0.5, 0.78], [1.5, "3", 0.3, 0.56], [2, "5", 0.5, 0.8], [2.5, "5", 0.3, 0.58], [3, "6", 0.5, 0.78], [3.5, "5", 0.3, 0.6]],
      [[0, "8", 0.5, 0.82], [0.5, "8", 0.3, 0.58], [1, "6", 0.5, 0.76], [1.5, "6", 0.3, 0.56], [2, "5", 0.5, 0.78], [2.5, "5", 0.3, 0.58], [3, "3", 0.5, 0.76], [3.5, "A", 0.3, 0.6]],
    ],
  },
  { weight: 0.7, bars: [[[0, "R", 0.9, 0.84], [1, "3", 0.9, 0.76], [2, "5", 0.9, 0.78], [3, "A", 0.9, 0.74]]] },
];

const g = (id: string, weight: number, a: CompHit[], b: CompHit[]): Groove => ({ id, weight, bars: [a, b] });
/** Piano riffs as [swung eighth slot, length, velocity]: on the ands, on 2 and 4, or held with a push. */
const COMP: Groove[] = [
  g("ands", 1, [[1, 0.3, 0.46], [3, 0.4, 0.5], [5, 0.3, 0.46], [7, 0.4, 0.5]], [[1, 0.3, 0.46], [3, 0.4, 0.5], [6, 0.4, 0.48]]),
  g("two-four", 1, [[2, 0.4, 0.48], [6, 0.4, 0.5]], [[2, 0.4, 0.48], [5, 0.3, 0.46], [6, 0.4, 0.5]]),
  g("held", 0.6, [[0, 1.5, 0.46]], [[3, 0.6, 0.48], [7, 0.5, 0.5]]),
];

/** The shuffle on the hi-hat (the ride in the solos), the snare on 2 and 4, the kick on 1 and 3. */
const shuffle = (top: "hat" | "ride", accent = 1): DrumGroove => ({
  weight: 1,
  lines: {
    [top]: [[0.52, 0.3, 0.58, 0.3, 0.52, 0.3, 0.58, 0.32].map((v) => v * accent)],
    snare: [[0, 0, 0.62, 0, 0, 0, 0.64, 0], [0, 0, 0.62, 0, 0, 0.16, 0.64, 0]],
    kick: [[0.56, 0, 0, 0, 0.5, 0, 0, 0], [0.56, 0, 0, 0, 0.5, 0, 0, 0.3]],
    ...(top === "ride" ? { pedal: [[0, 0, 0.4, 0, 0, 0, 0.4, 0]] } : {}),
  },
});
const t3 = (from: number, sounds: ("snare" | "tomHigh" | "tomLow")[]): FillHit[] => sounds.map((s, k) => [from + k / 3, s, 0.3 + (k * 0.2) / sounds.length]);
const FILLS = {
  phrase: [t3(3, ["snare", "snare", "snare"]), [[3 + 2 / 3, "snare", 0.36]] as FillHit[]],
  section: [t3(2, ["snare", "snare", "tomHigh", "tomHigh", "tomLow", "tomLow"]), t3(2, ["snare", "tomHigh", "snare", "tomHigh", "tomLow", "tomLow"])],
  form: [t3(1, ["snare", "snare", "snare", "snare", "tomHigh", "tomHigh", "tomHigh", "tomLow", "tomLow"])],
};

export const shuffleStyle = partStyle({
  id: "shuffle",
  name: "Blues shuffle",
  band: ["bass", "piano", "drums"],
  mix: { bass: 8, piano: 1.5, drums: 5 },
  moment: swung({ curve: [[40, 0.67], [320, 0.67]], depth: 0.2, range: [0.64, 0.71] }),
  ending: chordsOnBeats(),
  parts: [
    patternBass({ figures: BASS, swung: SWUNG, home: 38 }),
    patternComp({ grooves: COMP, swung: SWUNG, voicing: "open", push: true }),
    patternDrums({ swung: SWUNG, head: [shuffle("hat")], solo: [shuffle("ride")], peak: [shuffle("ride", 1.08)], fills: FILLS, breathe: ["hat", "ride"] }),
  ],
});
