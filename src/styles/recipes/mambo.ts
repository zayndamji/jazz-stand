import { partStyle } from "../parts";
import { claveDrums, claveEnding, claveMoment, clavePiano, tumbao } from "../parts/clave";
import type { DrumSound } from "../types";
import { ADDS, CLAVE, INTRO_GROOVE, KICK, PIANO_GROOVES } from "./latin";

/**
 * Mambo: the Latin style's parts pushed harder, as a mambo rhythm section plays. The tumbao bass, the piano on
 * montunos most of the time (comping figures now and then), the mambo pattern on the cowbell in every chorus, the
 * clave on the cross-stick and, in some solo sections, the congas' tumbao. Not measured against a record yet.
 */

/** The mambo bell for 2-3 clave, [eighth slot, velocity] per side: the beats strong, the offbeats between. */
const MAMBO_BELL: [number, number][][] = [
  [[0, 0.56], [2, 0.5], [3, 0.4], [4, 0.56], [6, 0.5], [7, 0.4]],
  [[0, 0.56], [1, 0.4], [2, 0.5], [4, 0.56], [5, 0.4], [6, 0.5]],
];

/** The congas' tumbao: a slap on 2, open tones on 4 and its and. */
const CONGAS: [number, DrumSound, number][] = [
  [2, "congaSlap", 0.48],
  [6, "conga", 0.46],
  [7, "conga", 0.42],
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
    claveDrums({ cascara: MAMBO_BELL, clave: CLAVE, conga: CONGAS, kick: KICK, bellAlways: true, bellSound: "cowbell" }),
  ],
  finish: ({ kit }) => kit.events.sort((a, b) => a.time - b.time),
});
