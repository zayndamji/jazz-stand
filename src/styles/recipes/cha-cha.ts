import type { CompHit, Groove } from "../comping";
import { partStyle } from "../parts";
import { chordsOnBeats } from "../parts/endings";
import { straightEighths } from "../parts/moments";
import { patternBass, patternComp, patternDrums, type BassFigure, type DrumGroove, type FillHit } from "../parts/pattern";

/**
 * Cha-cha-chá, straight eighths at a medium tempo: the bass on 1, the and of 2 and 3, with the "cha-cha" on 4 and
 * its and leading into the next bar; the piano on the beats (1, 2, 3, 4 and the and of 4, or 1, 2 and the and of 3); the cowbell on the beats, a short guiro
 * stroke on 1 and 3 over a soft shaker on the eighths, the congas' tumbao (a slap on 2, open tones on 4 and its
 * and), a light kick on 1 and 3. Balance and percussion measured against two cha-cha backing tracks
 * (local/measure/style-refs/cha-cha/).
 */

const BASS: BassFigure[] = [
  { weight: 1, bars: [[[0, "R", 1.4, 0.84], [1.5, "5", 0.4, 0.66], [2, "R", 0.9, 0.78], [3, "5", 0.45, 0.7], [3.5, "N", 0.45, 0.66]]] },
  { weight: 0.6, bars: [[[0, "R", 1.9, 0.84], [2, "5", 0.9, 0.76], [3, "3", 0.45, 0.68], [3.5, "N", 0.45, 0.66]]] },
];

const g = (id: string, weight: number, a: CompHit[], b: CompHit[]): Groove => ({ id, weight, bars: [a, b] });
/**
 * The piano on the beats, as on the two cha-cha references (both strike beat 1 in nearly every bar): 1, 2, 3, 4 and
 * the and of 4 (the "cha-cha"), and 1, 2 and the and of 3, held most of the way to the next chord.
 */
const PIANO: Groove[] = [
  g("cha-cha", 1, [[0, 0.9, 0.46], [2, 0.9, 0.42], [4, 0.9, 0.44], [6, 0.45, 0.42], [7, 0.5, 0.46]], [[0, 0.9, 0.46], [2, 0.9, 0.42], [5, 1.3, 0.44]]),
  g("montuno", 0.8, [[0, 0.9, 0.46], [2, 0.9, 0.42], [5, 1.3, 0.44]], [[0, 0.9, 0.46], [2, 0.9, 0.42], [4, 0.9, 0.44], [6, 0.45, 0.42], [7, 0.5, 0.46]]),
  g("beats", 0.5, [[0, 0.9, 0.46], [2, 0.9, 0.42], [4, 0.9, 0.44], [6, 0.9, 0.42]], [[0, 0.9, 0.46], [2, 0.9, 0.42], [4, 0.9, 0.44], [6, 0.45, 0.42], [7, 0.5, 0.46]]),
];

const groove: DrumGroove = {
  weight: 1,
  lines: {
    cowbell: [[0.5, 0, 0.42, 0, 0.5, 0, 0.42, 0]],
    // A short guiro stroke on 1 and 3 and a soft shaker on every eighth, beats stronger: the two references keep a
    // steady eighth-note texture (offbeats 57 to 89% of the beats); a guiro on six strokes a bar stood out.
    guiro: [[0.42, 0, 0, 0, 0.38, 0, 0, 0]],
    shaker: [[0.36, 0.24, 0.32, 0.24, 0.36, 0.24, 0.32, 0.26]],
    congaSlap: [[0, 0, 0.5, 0, 0, 0, 0, 0]],
    conga: [[0, 0, 0, 0, 0, 0, 0.52, 0.48], [0, 0, 0, 0, 0, 0, 0.52, 0]],
    congaLow: [[0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0.5]],
    kick: [[0.55, 0, 0, 0, 0.5, 0, 0, 0]],
  },
};
const e8 = (from: number, sounds: ("snare" | "tomHigh" | "tomLow")[]): FillHit[] => sounds.map((s, k) => [from + k / 2, s, 0.3 + (k * 0.18) / sounds.length]);
const FILLS = {
  phrase: [[[3, "tomLow", 0.3], [3.5, "tomLow", 0.34]] as FillHit[]],
  section: [e8(2, ["tomHigh", "tomHigh", "tomLow", "tomLow"])],
  form: [e8(1, ["snare", "tomHigh", "tomHigh", "tomLow", "tomLow", "tomLow"])],
};

export const chaCha = partStyle({
  id: "cha-cha",
  name: "Cha-cha",
  band: ["bass", "piano", "drums"],
  mix: { bass: 1.5, piano: 0.5, drums: 4 },
  // Overall level from measured loudness (local/measure/style_loudness.py), so styles play about equally loud.
  level: 3.5,
  moment: straightEighths(),
  ending: chordsOnBeats(),
  parts: [
    patternBass({ figures: BASS, home: 36 }),
    patternComp({ grooves: PIANO, voicing: "open", register: 3, legato: 0.75, push: true }),
    patternDrums({ head: [groove], fills: FILLS, breathe: ["shaker"], levels: { kick: -6, guiro: -2, cowbell: 2, conga: 2, shaker: -3 } }),
  ],
});
