import { partStyle } from "../parts";
import { patternDrums, type DrumGroove, type FillHit } from "../parts/pattern";
import { swingEnding, swingMoment, swingPiano, walkingBass } from "../parts/swing";
import { ADDS, BASS_TOUCH, GROOVES, GROOVES_BUSY, GROOVES_FAST, GROOVES_TWO } from "./swing";

/**
 * Straight-eighth jazz: the modern even-eighths feel (late-1960s Blue Note, ECM). The walking bass and the swing
 * comping played straight (the swing ratio held at 0.5), over a drummer riding straight eighths with the
 * cross-stick on 4. Not measured against a record yet.
 */

/** The ride's two-bar figure as velocities per straight eighth, the cross-stick on 4, the hi-hat foot on 2 and 4. */
const HEAD: DrumGroove[] = [
  {
    weight: 1,
    lines: {
      ride: [[0.5, 0.34, 0.56, 0.34, 0.5, 0.34, 0.56, 0.38], [0.5, 0.34, 0.56, 0.36, 0.5, 0.38, 0.56, 0.34]],
      rim: [[0, 0, 0, 0, 0, 0, 0.46, 0], [0, 0, 0, 0, 0, 0, 0.46, 0.3]],
      pedal: [[0, 0, 0.42, 0, 0, 0, 0.42, 0]],
      kick: [[0.3, 0, 0, 0, 0, 0, 0, 0], [0.3, 0, 0, 0.26, 0, 0, 0, 0]],
    },
  },
];
const SOLO: DrumGroove[] = [
  ...HEAD,
  {
    weight: 0.8,
    lines: {
      ride: [[0.52, 0.36, 0.58, 0.36, 0.52, 0.4, 0.58, 0.4]],
      snare: [[0, 0, 0, 0.18, 0, 0, 0, 0.2], [0, 0.16, 0, 0, 0, 0.2, 0, 0]],
      pedal: [[0, 0, 0.42, 0, 0, 0, 0.42, 0]],
      kick: [[0.32, 0, 0, 0, 0, 0.28, 0, 0], [0.32, 0, 0, 0, 0, 0, 0, 0.3]],
    },
  },
];
const run = (sounds: ("snare" | "tomHigh" | "tomLow")[], from: number): FillHit[] => sounds.map((s, k) => [from + k / 2, s, 0.3 + (k * 0.2) / sounds.length]);
const FILLS = {
  phrase: [[[3.5, "snare", 0.32]] as FillHit[], run(["snare", "snare"], 3)],
  section: [run(["snare", "snare", "tomHigh", "tomLow"], 2), run(["snare", "tomHigh", "snare", "tomLow"], 2)],
  form: [run(["snare", "snare", "snare", "tomHigh", "tomHigh", "tomLow"], 1), run(["snare", "tomHigh", "tomHigh", "snare", "tomLow", "tomLow"], 1)],
};

export const even = partStyle({
  id: "even",
  name: "Straight eighths",
  band: ["bass", "piano", "drums"],
  reads: ["comp"],
  mix: { bass: 6, piano: -1, drums: 9.5 },
  // Overall level from measured loudness (local/measure/style_loudness.py), so styles play about equally loud.
  level: 2.5,
  state: { registerDrift: 0, strolling: false, pianoLow: null },
  moment: swingMoment([[40, 0.5], [320, 0.5]], { range: [0.5, 0.52], depth: 0.15 }),
  ending: swingEnding(),
  parts: [
    walkingBass({ touches: BASS_TOUCH }),
    swingPiano({ grooves: { main: GROOVES, fast: GROOVES_FAST, busy: GROOVES_BUSY, two: GROOVES_TWO }, adds: ADDS }),
    patternDrums({ head: HEAD, solo: SOLO, fills: FILLS, breathe: ["ride"] }),
  ],
  finish: ({ kit }) => kit.events.sort((a, b) => a.time - b.time),
});
