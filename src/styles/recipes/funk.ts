import type { CompHit, Groove } from "../comping";
import { partStyle } from "../parts";
import { chordsOnBeats } from "../parts/endings";
import { straightEighths } from "../parts/moments";
import { patternBass, patternComp, patternDrums, type BassFigure, type DrumGroove, type FillHit } from "../parts/pattern";

/**
 * Funk and soul jazz in straight sixteenths (Watermelon Man, Cantaloupe Island, The Sidewinder era): a syncopated
 * bass with octaves and dead notes, short piano stabs on the sixteenths, sixteenth hi-hats with the snare on 2
 * and 4 and ghost notes around it. Not measured against a record yet.
 */

/** Bass figures as [beat, degree, length, velocity] on a sixteenth grid (quarters of a beat). */
const BASS: BassFigure[] = [
  {
    weight: 1,
    bars: [
      [[0, "R", 0.4, 0.86], [0.75, "R", 0.2, 0.62], [1.5, "8", 0.2, 0.72], [2, "D", 0.15, 0.5], [2.5, "b7", 0.2, 0.72], [2.75, "R", 0.2, 0.66], [3.5, "5", 0.2, 0.7]],
      [[0, "R", 0.6, 0.86], [1.25, "D", 0.1, 0.5], [1.5, "R", 0.2, 0.72], [2.5, "5", 0.2, 0.7], [3, "b7", 0.2, 0.72], [3.5, "8", 0.2, 0.7], [3.75, "A", 0.2, 0.62]],
    ],
  },
  {
    weight: 0.8,
    bars: [
      [[0, "R", 0.3, 0.86], [0.5, "R", 0.2, 0.6], [1, "8", 0.2, 0.74], [1.75, "R", 0.2, 0.64], [2.5, "5", 0.3, 0.72], [3.25, "b7", 0.2, 0.68], [3.5, "8", 0.2, 0.7]],
    ],
  },
];

const g = (id: string, weight: number, a: CompHit[], b: CompHit[]): Groove => ({ id, weight, bars: [a, b] });
/** Stabs as [sixteenth slot 0 to 15, length, velocity]. */
const STABS: Groove[] = [
  g("upbeats", 1, [[2, 0.2, 0.5], [6, 0.2, 0.46], [10, 0.2, 0.5], [14, 0.2, 0.46]], [[3, 0.2, 0.48], [6, 0.2, 0.46], [11, 0.2, 0.5], [14, 0.25, 0.48]]),
  g("push", 0.8, [[0, 0.3, 0.48], [6, 0.2, 0.46], [7, 0.2, 0.5]], [[3, 0.2, 0.48], [10, 0.2, 0.46], [14, 0.4, 0.5]]),
  g("chops", 0.6, [[4, 0.15, 0.48], [12, 0.15, 0.48]], [[4, 0.15, 0.48], [9, 0.15, 0.44], [12, 0.15, 0.48]]),
];

/** Sixteenth hi-hats, the snare on 2 and 4 with ghosts, a syncopated kick. */
const groove = (ghosts: number, top: "hat" | "ride" = "hat"): DrumGroove => ({
  weight: 1,
  lines: {
    [top]: [[0.5, 0.26, 0.4, 0.26, 0.5, 0.26, 0.4, 0.26, 0.5, 0.26, 0.4, 0.26, 0.5, 0.26, 0.4, 0.3]],
    snare: [
      [0, 0, 0, 0, 0.66, 0, 0, ghosts, 0, ghosts, 0, 0, 0.66, 0, 0, ghosts],
      [0, 0, 0, ghosts, 0.66, 0, 0, 0, 0, ghosts, 0, 0, 0.66, 0, ghosts, 0],
    ],
    kick: [
      [0.62, 0, 0, 0.44, 0, 0, 0, 0, 0.5, 0, 0.42, 0, 0, 0, 0, 0],
      [0.62, 0, 0, 0, 0, 0, 0.44, 0, 0, 0, 0.5, 0, 0, 0, 0, 0],
    ],
  },
});
const s16 = (from: number, sounds: ("snare" | "tomHigh" | "tomLow" | "kick")[]): FillHit[] => sounds.map((s, k) => [from + k / 4, s, 0.32 + (k * 0.2) / sounds.length]);
const FILLS = {
  phrase: [s16(3.5, ["snare", "snare"]), [[3.75, "snare", 0.34]] as FillHit[]],
  section: [s16(3, ["snare", "snare", "tomHigh", "tomLow"]), s16(3, ["kick", "snare", "tomHigh", "tomLow"])],
  form: [s16(2, ["snare", "snare", "snare", "snare", "tomHigh", "tomHigh", "tomLow", "tomLow"])],
};

export const funk = partStyle({
  id: "funk",
  name: "Funk",
  band: ["bass", "piano", "drums"],
  mix: { bass: 4.5, piano: 2, drums: 9 },
  // Overall level from measured loudness (local/measure/style_loudness.py), so styles play about equally loud.
  level: -1,
  bass: "electric",
  moment: straightEighths(),
  ending: chordsOnBeats(),
  parts: [
    patternBass({ figures: BASS, home: 36 }),
    patternComp({ grooves: STABS, grid: 4, voicing: "rootless", register: 2, legato: 0.5 }),
    patternDrums({ grid: 4, head: [groove(0.14)], solo: [groove(0.2), groove(0.2, "ride")], fills: FILLS, breathe: ["hat"], levels: { hat: 6, ride: 6 } }),
  ],
});
