import { partStyle } from "../parts";
import { claveDrums, claveEnding, claveMoment, clavePiano, tumbao } from "../parts/clave";
import { ADDS, CLAVE, CONGA, INTRO_GROOVE, KICK, PIANO_GROOVES } from "./latin";

/**
 * Mambo: the Latin style's parts pushed harder, as a mambo rhythm section plays. The tumbao bass, the piano on
 * montunos most of the time (comping figures now and then), and the cowbell's mambo pattern on the bell in every
 * chorus, with the clave on the cross-stick. Not measured against a record yet.
 */

/** The mambo bell for 2-3 clave, [eighth slot, velocity] per side: the beats strong, the offbeats between. */
const MAMBO_BELL: [number, number][][] = [
  [[0, 0.56], [2, 0.5], [3, 0.4], [4, 0.56], [6, 0.5], [7, 0.4]],
  [[0, 0.56], [1, 0.4], [2, 0.5], [4, 0.56], [5, 0.4], [6, 0.5]],
];

export const mambo = partStyle({
  id: "mambo",
  name: "Mambo",
  band: ["bass", "piano", "drums"],
  reads: ["comp"],
  mix: { bass: 7, piano: 1.5, drums: 4 },
  setup: { tempo: 190 },
  state: { lastBass: 34 },
  moment: claveMoment(),
  ending: claveEnding(),
  parts: [
    tumbao(),
    clavePiano({ grooves: PIANO_GROOVES, intro: INTRO_GROOVE, adds: ADDS, montunoLevel: 0.92, montuno: { head: 0.6, solo: 0.9, peak: 1.2 } }),
    claveDrums({ cascara: MAMBO_BELL, clave: CLAVE, conga: CONGA, kick: KICK, bellAlways: true }),
  ],
  finish: ({ kit }) => kit.events.sort((a, b) => a.time - b.time),
});
