import type { CompHit, Groove } from "../comping";
import { partStyle } from "../parts";
import { chordsOnBeats } from "../parts/endings";
import { straightEighths } from "../parts/moments";
import { patternBass, patternComp, patternDrums, type BassFigure, type DrumGroove, type FillHit } from "../parts/pattern";

/**
 * Rock and jazz-rock in straight eighths: the bass on driving eighth-note roots, the piano on quarter or held
 * chords, the drums on eighth-note hi-hats with a backbeat (the ride in the solos). Not measured against a record yet.
 */

const BASS: BassFigure[] = [
  { weight: 1, bars: [[0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].map((b, k) => [b, "R", 0.42, k % 2 ? 0.66 : 0.82] as BassFigure["bars"][0][0])] },
  {
    weight: 0.7,
    bars: [[[0, "R", 0.42, 0.84], [0.5, "R", 0.4, 0.66], [1, "R", 0.42, 0.78], [1.5, "R", 0.4, 0.64], [2, "5", 0.42, 0.78], [2.5, "5", 0.4, 0.64], [3, "8", 0.42, 0.78], [3.5, "A", 0.4, 0.66]]],
  },
];

const g = (id: string, weight: number, a: CompHit[], b: CompHit[]): Groove => ({ id, weight, bars: [a, b] });
const COMP: Groove[] = [
  g("quarters", 1, [[0, 0.9, 0.48], [2, 0.9, 0.46], [4, 0.9, 0.48], [6, 0.9, 0.46]], [[0, 0.9, 0.48], [2, 0.9, 0.46], [4, 0.9, 0.48], [7, 0.5, 0.48]]),
  g("held", 0.7, [[0, 1.9, 0.48], [4, 1.9, 0.46]], [[0, 1.9, 0.48], [4, 1.4, 0.46], [7, 0.5, 0.46]]),
];

const beat = (top: "hat" | "ride"): DrumGroove => ({
  weight: 1,
  lines: {
    [top]: [[0.52, 0.32, 0.52, 0.32, 0.52, 0.32, 0.52, 0.34]],
    snare: [[0, 0, 0.68, 0, 0, 0, 0.68, 0]],
    kick: [[0.65, 0, 0, 0, 0.55, 0.45, 0, 0], [0.65, 0, 0, 0.4, 0.55, 0, 0, 0]],
    ...(top === "ride" ? { pedal: [[0, 0, 0.4, 0, 0, 0, 0.4, 0]] } : {}),
  },
});
const e8 = (from: number, sounds: ("snare" | "tomHigh" | "tomLow")[]): FillHit[] => sounds.map((s, k) => [from + k / 2, s, 0.34 + (k * 0.2) / sounds.length]);
const s16 = (from: number, sounds: ("snare" | "tomHigh" | "tomLow")[]): FillHit[] => sounds.map((s, k) => [from + k / 4, s, 0.32 + (k * 0.22) / sounds.length]);
const FILLS = {
  phrase: [e8(3, ["snare", "snare"]), [[3.5, "snare", 0.36]] as FillHit[]],
  section: [s16(3, ["snare", "snare", "tomHigh", "tomLow"]), e8(2, ["snare", "tomHigh", "tomLow", "tomLow"])],
  form: [s16(2, ["snare", "snare", "snare", "snare", "tomHigh", "tomHigh", "tomLow", "tomLow"])],
};

export const rock = partStyle({
  id: "rock",
  name: "Rock",
  band: ["bass", "piano", "drums"],
  mix: { bass: 2.5, piano: 3, drums: 9.5 },
  // Overall level from measured loudness (local/measure/style_loudness.py), so styles play about equally loud.
  level: -2,
  bass: "electric",
  moment: straightEighths(),
  ending: chordsOnBeats(),
  parts: [
    patternBass({ figures: BASS, home: 36 }),
    patternComp({ grooves: COMP, voicing: "open", push: true }),
    patternDrums({ head: [beat("hat")], solo: [beat("ride")], fills: FILLS, breathe: ["hat"], levels: { hat: 7, ride: 7 } }),
  ],
});
