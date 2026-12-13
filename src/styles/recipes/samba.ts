import { partStyle } from "../parts";
import { bossaBass, bossaDrums, bossaEnding, bossaGuitar, bossaMoment, bossaPiano, bossaPush, ringGuitar, type GuitarFigure, type HatFigure } from "../parts/bossa";
import { ADDS, ANDS, BASS_FIGURES, BASS_VARIATIONS, HAT, KICK, PIANO_GROOVES, PUSH, RIM } from "./bossa";

/**
 * Samba: the bossa band at a samba's pace and push. The same bass and piano, the guitar on partido-alto figures
 * (syncopated, busier than bossa's), sixteenth notes on the hi-hat around the eighths, a shaker (the ganzá) on
 * every sixteenth, and the drums up in the mix.
 * Not measured against a record yet.
 */

/** Partido-alto guitar figures, two bars each as [beat, length, velocity]; the third is the intro's. */
const GUITAR: GuitarFigure[] = [
  {
    weight: 0.4,
    bars: [
      [[0.5, 0.3, 0.75], [1.5, 0.3, 0.8], [2, 0.3, 0.7], [3, 0.3, 0.78]],
      [[0, 0.3, 0.78], [1, 0.3, 0.72], [1.5, 0.3, 0.78], [2.5, 0.3, 0.75], [3.5, 0.3, 0.72]],
    ],
  },
  {
    weight: 0.35,
    bars: [
      [[0, 0.3, 0.8], [0.75, 0.25, 0.7], [1.5, 0.3, 0.78], [2.5, 0.3, 0.75], [3.25, 0.25, 0.7]],
      [[0.5, 0.3, 0.75], [1.5, 0.3, 0.78], [2.25, 0.25, 0.7], [3, 0.3, 0.78], [3.5, 0.3, 0.72]],
    ],
  },
  { weight: 0.1, bars: [[[0, 0.7, 0.75], [1.5, 0.4, 0.7], [3, 0.6, 0.7]], [[1, 0.5, 0.7], [2.5, 0.9, 0.75]]] },
  {
    weight: 0.25,
    bars: [
      [[0, 0.3, 0.78], [1, 0.3, 0.72], [1.75, 0.25, 0.7], [2.5, 0.3, 0.76], [3.5, 0.3, 0.72]],
      [[0.5, 0.3, 0.74], [1.25, 0.25, 0.68], [2, 0.3, 0.78], [3, 0.3, 0.74], [3.75, 0.25, 0.7]],
    ],
  },
];

/** The sixteenths between the hi-hat's eighths. */
const SIXTEENTHS = [0.25, 0.75, 1.25, 1.75, 2.25, 2.75, 3.25, 3.75];
const sixteenths = (v: number, accent: number[] = []): [number, number][] => SIXTEENTHS.map((b) => [b, accent.includes(b) ? v * 1.3 : v]);
const HATS: HatFigure[] = [
  { weight: 0.45, bars: [HAT, HAT], extra: [sixteenths(0.2, [1.75, 3.75]), sixteenths(0.2, [3.75])] },
  { weight: 0.3, bars: [HAT, [0.46, 0.28, 0.6, 0.42, 0.48, 0.3, 0.6, 0.42]], extra: [sixteenths(0.22), sixteenths(0.18, [1.75, 3.75])] },
  { weight: 0.25, bars: [[0.5, 0.3, 0.56, 0.32, 0.5, 0.3, 0.56, 0.36], HAT], extra: [sixteenths(0.18, [0.75, 2.75]), sixteenths(0.2)] },
];

export const samba = partStyle({
  id: "samba",
  name: "Samba",
  band: ["bass", "guitar", "piano", "drums"],
  reads: ["comp"],
  mix: { bass: 3, guitar: -0.5, piano: -3.5, drums: 0 },
  // Overall level from measured loudness (local/measure/style_loudness.py), so styles play about equally loud.
  level: 2,
  setup: { tempo: 200 },
  moment: bossaMoment({ guitar: GUITAR, sparseGuitar: 2, hats: HATS, bass: BASS_FIGURES, bassVariations: BASS_VARIATIONS }),
  ending: bossaEnding(),
  parts: [bossaBass(), bossaPush(PUSH), bossaGuitar({ figures: GUITAR }), bossaPiano({ grooves: PIANO_GROOVES, adds: ADDS }), bossaDrums({ hat: HAT, hats: HATS, ands: ANDS, kick: KICK, rim: RIM, shaker: [0.32, 0.2, 0.23, 0.26, 0.32, 0.2, 0.23, 0.26, 0.32, 0.2, 0.23, 0.26, 0.32, 0.2, 0.23, 0.29] })],
  finish: ringGuitar,
});
