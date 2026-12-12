import type { CompHit, Groove } from "./comping";
import { partStyle } from "./parts";
import { chordsOnBeats } from "./parts/endings";
import { straightEighths } from "./parts/moments";
import { patternBass, patternComp, patternDrums, type BassFigure, type DrumGroove, type FillHit } from "./parts/pattern";

/**
 * A starting point for a new style. Copy this file to src/styles/recipes/<id>.ts, change the id and name, and
 * write the rhythms: the site lists every style in that folder. It stays out of the menu here, and the range test
 * plays it so it keeps working.
 *
 * Every recipe picks a moment (how each bar's time is worked out: `straightEighths()`, or `swung()` from
 * parts/moments.ts for swing), an ending for the last bar, and the parts that play each bar in order. The pattern
 * parts below need only tables. For a band that improvises, use the parts of the original styles instead (parts/:
 * `walkingBass`, `swingPiano`, `swingDrums` in swing.ts, the clave parts in clave.ts, and so on).
 */

/**
 * Bass figures: [beat, note, length in beats, velocity]. Beats count from 0 (1.5 is the "and" of 2). Notes name a
 * role on the chord: "R" root, "3", "5", "6", "b7", "8" the root an octave up, "N" the next chord's root, "A" a half
 * step into it, "D" a muted note. A figure is one bar, or two that alternate; `weight` is how often it's picked.
 */
const BASS: BassFigure[] = [
  { weight: 1, bars: [[[0, "R", 1.4, 0.84], [2, "5", 1.4, 0.76]]] },
  { weight: 0.6, bars: [[[0, "R", 1.4, 0.84], [2, "5", 0.9, 0.76], [3, "A", 0.9, 0.7]]] },
];

/**
 * Comping grooves: two bars of [slot, length in beats, velocity], where a slot is an eighth (0 to 7 in 4/4; set
 * `grid: 4` for sixteenths). The first groove is the one the straight feel keeps.
 */
const g = (id: string, weight: number, a: CompHit[], b: CompHit[]): Groove => ({ id, weight, bars: [a, b] });
const COMP: Groove[] = [
  g("twos", 1, [[2, 0.9, 0.46], [6, 0.9, 0.46]], [[2, 0.9, 0.46], [5, 0.5, 0.44], [7, 0.5, 0.46]]),
  g("held", 0.6, [[0, 1.9, 0.46]], [[3, 0.9, 0.44], [6, 0.9, 0.46]]),
];

/**
 * Drum grooves: for each sound, one or two bars of velocities per slot (0 is silent). Any `DrumSound` works,
 * the hand percussion included (conga, shaker, cowbell, claves...).
 */
const groove = (top: "hat" | "ride"): DrumGroove => ({
  weight: 1,
  lines: {
    [top]: [[0.5, 0.3, 0.5, 0.3, 0.5, 0.3, 0.5, 0.32]],
    snare: [[0, 0, 0.6, 0, 0, 0, 0.6, 0]],
    kick: [[0.6, 0, 0, 0, 0.5, 0, 0, 0]],
  },
});

/** Fills: [beat, drum, velocity], a short one into a phrase, one into a section, one into the top of the form. */
const FILLS: { phrase: FillHit[][]; section: FillHit[][]; form: FillHit[][] } = {
  phrase: [[[3.5, "snare", 0.36]]],
  section: [[[3, "snare", 0.36], [3.5, "tomHigh", 0.42]]],
  form: [[[2, "snare", 0.34], [2.5, "snare", 0.38], [3, "tomHigh", 0.44], [3.5, "tomLow", 0.5]]],
};

export const templateStyle = partStyle({
  id: "template",
  name: "Template",
  // The parts that play, and their levels in dB against the mixer's defaults (balance them against a record).
  band: ["bass", "piano", "drums"],
  mix: { bass: 7, piano: 0, drums: 4 },
  // meters: [3] for a 3/4 style; bass: "electric" for the electric bass.
  moment: straightEighths(),
  ending: chordsOnBeats(),
  parts: [
    patternBass({ figures: BASS, home: 36 }),
    patternComp({ grooves: COMP, voicing: "open", push: true }),
    patternDrums({ head: [groove("hat")], solo: [groove("ride")], fills: FILLS, breathe: ["hat"] }),
  ],
});
