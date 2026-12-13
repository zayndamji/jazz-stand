import type { CompHit, Groove } from "../comping";
import { RECORD_SWING } from "../lines";
import { partStyle } from "../parts";
import { fourGuitar, swingDrums, swingEnding, swingMoment, swingPiano, walkingBass } from "../parts/swing";
import { ADDS, BASS_TOUCH, CYMBALS, DOUBLE, fills, GROOVES_BUSY, GROOVES_FAST, GROOVES_TWO, LONG, RIDE, SNARE_COMP, SPANG } from "./swing";

/**
 * Bebop: swing as a bop rhythm section plays it, quicker and lighter on top. The swing parts (a walking bass, a
 * ride-cymbal drummer) with a pianist who comps in short stabs, mostly on the ands and pushing into the next bar,
 * leaving room for a horn's eighth-note lines. Best from about 180 BPM up; slower tunes sit better in Swing.
 * Not measured against a record yet.
 */

const g = (id: string, weight: number, a: CompHit[], b: CompHit[]): Groove => ({ id, weight, bars: [a, b] });

/** Short stabs, two bars each as [swung eighth slot, length in beats, velocity]; the and of 4 anticipates the next chord. */
const STABS: Groove[] = [
  g("ands", 0.25, [[3, 0.3, 0.5], [7, 0.4, 0.5]], [[1, 0.3, 0.48], [6, 0.3, 0.48]]),
  g("charleston", 0.2, [[0, 0.3, 0.5], [3, 0.3, 0.48]], [[3, 0.3, 0.48], [7, 0.4, 0.5]]),
  g("push", 0.2, [[7, 0.5, 0.5]], [[2, 0.3, 0.48], [5, 0.3, 0.48]]),
  g("space", 0.15, [[0, 0.4, 0.48]], [[7, 0.5, 0.5]]),
  g("offbeats", 0.2, [[1, 0.3, 0.47], [5, 0.3, 0.48]], [[3, 0.3, 0.48], [7, 0.4, 0.5]]),
];

export const bebop = partStyle({
  id: "bebop",
  name: "Bebop",
  band: ["bass", "piano", "drums"],
  reads: ["comp"],
  // The bass and ride in front, the piano a little further back than in Swing, under the soloist.
  mix: { bass: 6, guitar: -6, piano: 2.5, drums: 6.5 },
  // Overall level from measured loudness (local/measure/style_loudness.py), so styles play about equally loud.
  level: 1,
  setup: { cymbals: CYMBALS },
  state: { registerDrift: 0, strolling: false, pianoLow: null },
  moment: swingMoment(RECORD_SWING),
  ending: swingEnding(),
  parts: [
    walkingBass({ touches: BASS_TOUCH }),
    fourGuitar(),
    swingPiano({ grooves: { main: STABS, fast: GROOVES_FAST, busy: GROOVES_BUSY, two: GROOVES_TWO }, adds: ADDS }),
    swingDrums({ spang: SPANG, rides: RIDE, double: DOUBLE, long: LONG, snare: SNARE_COMP, fills }),
  ],
  finish: ({ kit }) => kit.events.sort((a, b) => a.time - b.time),
});
