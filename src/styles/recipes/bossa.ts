import type { CompHit, Groove } from "../comping";
import { partStyle } from "../parts";
import { bossaBass, bossaDrums, bossaEnding, bossaGuitar, bossaMoment, bossaPiano, bossaPush, ringGuitar, type BassFigure, type BassFigures, type GuitarFigure, type HatFigure } from "../parts/bossa";

export { otherPc, overGuitar, placeBass } from "../parts/bossa";

/**
 * Bossa nova, straight eighths, in a two-bar cycle. The varied groove plays the bass, guitar and piano after the
 * Getz/Gilberto Ipanema record (1964, method B in parts/bossa.ts; the maintainer's pick, 2026-12-16): the bass in half
 * notes with a pickup on the and of 2 or the and of 4 now and then (the root again or a half step in), the guitar in
 * Gilberto's bar rhythms drawn fresh every two bars (`GUITAR_B`, the and of 1 among them), the piano as sparse behind
 * the soloists as in the heads (`PIANO_SPARSE`, with a guitar). A chart without a guitar (Blue Bossa, Autumn Serenade)
 * plays a jazz band after Henderson's Blue Bossa (1963): Butch Warren's busier bass with the and of 4 tied over the
 * barline, McCoy Tyner's comping on beat 1 and the and of 2 kept per section, Pete La Roca's cymbal (1 2 &2 3 4 &4).
 * Every bossa keeps its out-head as strong as the solos. The descriptions below are the straight feel's and
 * the drums', which follow a measured Band-in-a-Box bossa track (context/reference-backing-track.md):
 * - Bass: 1, and of 2, 3, and of 4. The eighths anticipate the next note. About four bars in ten
 *   vary it (`BASS_VARIATIONS`), and the kick plays with the bass's attacks.
 * - Guitar: plays like a nylon-string bossa guitarist (src/engine/guitar.ts): the thumb on 1 and 3
 *   on the bass player's note and instant (root or 5th, never anticipated), and the fingers plucking
 *   three-note grips in a light roll (about 5 ms a string), neither a block nor a strum, on a two-bar
 *   figure picked per cycle from a few variations, Gilberto's 1, 2, 3, and of 3, and of 4 among them;
 *   each chord rings until the next.
 *   It leads the comping, as on the Getz/Gilberto records (context/original-records.md).
 * - Piano: under the guitar and light: its own sparse two-bar figure of medium-length
 *   chords, so the comping has two voices that answer each other. With the chart's
 *   `comp: "sparse"` it lays out for most of the heads, as Jobim does under the voice,
 *   and plays fewer chords in the solos. A tune whose record has no guitar (Henderson's
 *   Blue Bossa) leaves it out with the chart's `band` and puts the piano back up.
 * - Pushes: chord changes are anticipated on the and of 4 by guitar and piano together, so
 *   they never play different chords at once: most often into a new phrase, now and then inside one.
 * - Drums: light. Straight eighths on the hi-hat, the ands nearly as strong as the beats
 *   and 2 and 4 accented, a soft kick with the bass, cross-stick on 2 and 4 (with `comp:
 *   "sparse"` only in the solos, as on the vocal records), a short fill at most section ends and
 *   at the end of the form, a soft crash at the top of a chorus, the ride cymbal in
 *   the bridge from the second chorus.
 * - Dynamics and texture follow the chorus plan (`shapeBars` with its arc): the head on
 *   lighter hats, the solos building to a peak on the ride, the out-head back on the hats.
 *   The hats play two-bar figures around a home figure picked per chorus.
 * - The piano keeps a groove per section and varies it a little (comping.ts); its register
 *   moves with the chorus and by section, not from bar to bar.
 * - Time: each part in its own pocket with a shared slow drift (feel.ts `timing`).
 * - Straight (`Feel.variation`): the first guitar, piano and hat figures every cycle, no
 *   pushes, one level and register; a short fill and a crash only at the end of the form.
 */

/** Cross-stick on 2 and 4: the records' rim lands there, not on a clave. */
export const RIM = [1, 3];

/** Added to the hats' offbeat eighths: on the records the ands sit nearly level with the beats. */
export const ANDS = 0.1;


/**
 * Guitar figures, two bars each. The first follows the reference track; a section keeps one
 * through the chorus (`pick`), so the guitar's rhythm is steady and choruses still differ.
 */
export const GUITAR_FIGURES: GuitarFigure[] = [
  {
    weight: 0.35,
    bars: [
      [[0, 0.45, 0.75], [1, 0.4, 0.85], [2.5, 0.45, 0.8], [3, 0.35, 0.55]],
      [[0.5, 0.4, 0.75], [2, 0.45, 0.85], [2.5, 0.4, 0.65], [3, 0.5, 0.8]],
    ],
  },
  {
    weight: 0.2,
    bars: [
      [[0, 0.45, 0.8], [1.5, 0.4, 0.75], [2.5, 0.4, 0.75], [3.5, 0.35, 0.6]],
      [[1, 0.4, 0.8], [2, 0.45, 0.85], [3, 0.5, 0.75]],
    ],
  },
  {
    weight: 0.1,
    bars: [
      [[0, 0.7, 0.75], [1.5, 0.4, 0.7], [3, 0.6, 0.7]],
      [[1, 0.5, 0.7], [2.5, 0.9, 0.75]],
    ],
  },
  {
    // Gilberto on the 1964 records: 1, 2, 3, the and of 3, the and of 4, beat 4 left open.
    weight: 0.35,
    bars: [
      [[0, 0.45, 0.8], [1, 0.45, 0.75], [2, 0.45, 0.8], [2.5, 0.4, 0.7], [3.5, 0.4, 0.72]],
      [[0, 0.45, 0.78], [1, 0.45, 0.75], [2.5, 0.45, 0.78], [3.5, 0.4, 0.72]],
    ],
  },
];
export const SPARSE = 2; // the figure for the intro

/**
 * Gilberto's finger rhythms on Ipanema (Getz/Gilberto, 1964; context/style-study.md), as eighth words ("x" struck, 0 =
 * beat 1 ... 7 = the and of 4) with how common each is: the first bar of a two-bar cycle and the second. His commonest
 * pair is 1 2 3 &3 &4 then 1 &1 &2 &3 &4; he plays the and of 1 in a quarter of bars and the and of 3 in most.
 */
const word = (w: string): [number, number, number][] => [...w].flatMap((c, e) => (c === "x" ? [[e / 2, 0.45, e % 2 ? 0.74 : 0.8] as [number, number, number]] : []));
const GILBERTO_ONE: [string, number][] = [["x.x.xx.x", 6], ["x.x.x..x", 2], ["x.x.xx..", 1.5], ["..x.xx.x", 1.5], ["x.x..x.x", 1], ["x.x.xxxx", 0.8]];
const GILBERTO_TWO: [string, number][] = [["xx.x.x.x", 3], ["xx.xxx.x", 3], ["x.x.xx.x", 2], ["..x..x.x", 1.5], ["x..xxx.x", 1], ["xx.x.x..", 0.7]];
/** B: any first bar with any second, drawn fresh each cycle, so the guitar changes about as often as Gilberto's. */
export const GUITAR_B: GuitarFigure[] = GILBERTO_ONE.flatMap(([a, wa]) => GILBERTO_TWO.map(([b, wb]) => ({ weight: wa * wb, bars: [word(a), word(b)] })));
/** C: one of these kept through a section (Gilberto's commonest pairs), every cycle the same. */
export const GUITAR_C: GuitarFigure[] = [
  { weight: 1, bars: [word("x.x.xx.x"), word("xx.x.x.x")] },
  { weight: 0.8, bars: [word("x.x.xx.x"), word("xx.xxx.x")] },
  { weight: 0.5, bars: [word("x.x.x..x"), word("x..xxx.x")] },
];
/** C: the last two bars of an eight-bar section, now and then: a lighter bar or a lead into the next section. */
export const GUITAR_TURN: GuitarFigure[] = [
  { weight: 1, bars: [word("x.x.xx.x"), word("..x..x.x")] },
  { weight: 0.8, bars: [word("xx.xxx.x"), word("x.x..x.x")] },
  { weight: 0.6, bars: [word("x.x.xx.x"), word("..x.xx.x")] },
];

/** Chance that guitar and piano push a chord change to the and of 4, by the bar's place in the phrase: into a new phrase most. */
export const PUSH = [0.12, 0.25, 0.12, 0.6];

/** Hi-hat velocity on each eighth: 2 and 4 strongest, offbeats soft. Light, like the references. */
export const HAT = [0.46, 0.28, 0.6, 0.3, 0.48, 0.34, 0.6, 0.28];

/**
 * Two-bar hi-hat figures (velocity per eighth, 0 leaves it out). The references alternate
 * figures like these every two bars rather than repeating one bar all through.
 */
export const HAT_FIGURES: HatFigure[] = [
  { weight: 0.4, bars: [HAT, HAT] },
  { weight: 0.2, bars: [HAT, [0.46, 0.28, 0.6, 0.42, 0.48, 0.3, 0.6, 0.42]] }, // the ands of 2 and 4 lifted in bar 2
  { weight: 0.15, bars: [[0.5, 0.22, 0.56, 0.24, 0.5, 0.22, 0.56, 0.24], [0.5, 0.22, 0.56, 0.24, 0.5, 0.26, 0.56, 0.3]] }, // on the beat, offbeats very soft
  { weight: 0.15, bars: [[0.36, 0.5, 0.44, 0.5, 0.36, 0.5, 0.44, 0.5], HAT] }, // offbeats leaning
  { weight: 0.1, bars: [[0.46, 0, 0.6, 0.3, 0.48, 0, 0.6, 0.3], [0.46, 0.28, 0.6, 0, 0.48, 0.34, 0.6, 0]] }, // gaps on the ands
  { weight: 0.12, bars: [[0.56, 0.3, 0.46, 0.3, 0.56, 0.3, 0.46, 0.3], [0.56, 0.3, 0.46, 0.34, 0.56, 0.3, 0.46, 0.44]] }, // 1 and 3 leaning, a lift into the next bar
  { weight: 0.1, bars: [[0.44, 0.34, 0.52, 0.36, 0.48, 0.38, 0.56, 0.42], [0.48, 0.4, 0.56, 0.44, 0.52, 0.44, 0.6, 0.48]] }, // a two-bar swell
  { weight: 0.08, bars: [HAT, [0.46, 0.28, 0.6, 0.3, 0.48, 0, 0.62, 0.46]] }, // a space on the and of 3, the and of 4 pushed
  // Figures that change the rhythm, not only the accents (the records' hats differ bar to bar in where they
  // play: a sixteenth into 2 or 4, a bar of quarters, a gap), so a two-bar cycle reads as two bars.
  { weight: 0.2, bars: [HAT, HAT], extra: [[[1.75, 0.26], [3.75, 0.28]], []] }, // sixteenths into 2 and 4, then plain
  { weight: 0.14, bars: [[0.5, 0, 0.6, 0.24, 0.5, 0, 0.6, 0.24], HAT] }, // a lighter bar on the beats and the ands of 2 and 4
  { weight: 0.14, bars: [HAT, [0.46, 0.28, 0.6, 0.3, 0.48, 0.34, 0.6, 0]], extra: [[[3.25, 0.24]], [[1.75, 0.26], [2.75, 0.24]]] }, // sixteenths inside the beat, a gap before the barline
  { weight: 0.1, bars: [[0.46, 0.28, 0.6, 0, 0.48, 0.28, 0.6, 0], [0.46, 0.28, 0.6, 0.3, 0.48, 0.3, 0.6, 0.3]], extra: [[[1.75, 0.28], [3.75, 0.3]], [[3.25, 0.26], [3.75, 0.28]]] }, // a samba lean: sixteenths into the beats
];

/**
 * How the bass plays a bar's two halves: "both" strikes 1 and 3 with the eighths before them
 * (the and of 2, the and of 4) anticipating the next note; "tie" lets the and of 2 ring through
 * beat 3 (the tied anticipation of the Brazilian bass), striking 1, the and of 2 and the and of 4;
 * "open" leaves the and of 4 out, so the next 1 is struck fresh; "half" plays 1 and 3 only. The
 * bassist plays "both" and varies one bar in three or four, never the same variation two bars running
 * (a figure held for a section, the half notes most, read as static: Blue Bossa's novelty fell to 0.40).
 */
export const BASS_FIGURES: BassFigures = {
  both: { pickups: [true, true], strike3: true },
  tie: { pickups: [true, true], strike3: false },
  open: { pickups: [true, false], strike3: true },
  half: { pickups: [false, false], strike3: true },
};
export const BASS_VARIATIONS: { weight: number; value: BassFigure }[] = [
  { weight: 0.45, value: "tie" },
  { weight: 0.35, value: "open" },
  { weight: 0.2, value: "half" },
];

export const KICK = [
  { beat: 0, velocity: 0.6 },
  { beat: 1.5, velocity: 0.42 },
  { beat: 2, velocity: 0.55 },
  { beat: 3.5, velocity: 0.42 },
];

const g = (id: string, weight: number, a: CompHit[], b: CompHit[]): Groove => ({ id, weight, bars: [a, b] });

/**
 * Piano grooves, two bars each as [eighth slot (0 to 7), length in beats, velocity]: fewer hits than
 * the guitar's, placed between them, kept through a section and varied a little (`comping.ts`).
 * After the references' piano stems (context/style-bossa.md): about two hits a bar, beat 3 the
 * busiest place, the and of 1, the and of 2 and beat 4 next; the trio on the Ipanema track plays the
 * and of 1 and the and of 2, then 3 and 4, over and over; chords about half a beat to a beat long.
 * Both bars of a groove share a place (the busiest eighth is in 53 to 71% of the references' bars).
 * The first is the straight feel's; the second, held, the intro's.
 */
export const PIANO_GROOVES: Groove[] = [
  g("home", 0.25, [[0, 0.9, 0.46], [5, 0.8, 0.42]], [[2, 0.8, 0.44], [5, 0.7, 0.42]]),
  g("long", 0.12, [[0, 2.4, 0.44]], [[3, 1.6, 0.42]]),
  g("answer", 0.25, [[1, 0.6, 0.44], [4, 0.8, 0.44]], [[4, 0.8, 0.46], [6, 0.6, 0.42]]),
  g("three", 0.2, [[0, 0.8, 0.46], [4, 0.8, 0.44]], [[1, 0.6, 0.42], [4, 0.8, 0.44]]),
  g("ands", 0.15, [[3, 0.7, 0.44], [6, 0.7, 0.42]], [[1, 0.6, 0.42], [3, 0.6, 0.42], [6, 0.6, 0.42]]),
  g("busy", 0.13, [[0, 0.6, 0.44], [3, 0.6, 0.42], [6, 0.6, 0.42]], [[1, 0.6, 0.42], [4, 0.6, 0.44], [6, 0.5, 0.4]]),
];

/**
 * Jobim behind the sax on Ipanema (B, C, with a guitar): a chord on beat 1 or the and of 2 every bar or two, held,
 * about 0.7 hits a bar with a cycle in three laid out (`bossaMoment`).
 */
export const PIANO_SPARSE: Groove[] = [
  g("one", 1, [[0, 1.8, 0.44]], [[3, 1.4, 0.42]]),
  g("and-two", 0.8, [[3, 1.6, 0.42]], []),
  g("held", 0.7, [[0, 2.6, 0.44]], []),
  g("lead", 0.4, [[0, 1.4, 0.44]], [[3, 1.2, 0.42], [7, 0.9, 0.4]]),
];

/** Where a varied bar may add a hit (the and of 4 is the push's). */
export const ADDS = [1, 2, 3, 4, 5, 6].map((slot) => ({ slot, weight: slot === 4 ? 1 : slot === 1 || slot === 3 ? 0.9 : 0.7 }));

export const bossa = partStyle({
  id: "bossa",
  reads: ["comp"],
  name: "Bossa nova",
  band: ["bass", "guitar", "piano", "drums"],
  // Bass in front, the guitar leading the comping and the piano under it, light drums: the
  // Getz/Gilberto records (the guitar 4.5 dB up and the piano 5 dB down from the backing tracks' balance).
  mix: { bass: 4.5, guitar: -1.5, piano: -3.5, drums: -2 },
  // Overall level from measured loudness (local/measure/style_loudness.py), so styles play about equally loud.
  level: 3.5,
  setup: { tempo: 150 },
  // The varied groove plays the record-based bass, guitar and piano (method B, after Getz/Gilberto's Ipanema) with the
  // drums as they were: the maintainer's pick from the style study's demo, 2026-12-16 (context/style-study.md).
  moment: bossaMoment({ guitar: GUITAR_FIGURES, sparseGuitar: SPARSE, hats: HAT_FIGURES, bass: BASS_FIGURES, bassVariations: BASS_VARIATIONS, method: "B", guitarB: GUITAR_B, guitarC: GUITAR_C, guitarTurn: GUITAR_TURN,
    // A chart without a guitar plays the jazz band after Henderson's Blue Bossa (1963): Warren's bass as the record,
    // Tyner's comping kept to one figure per section (the maintainer's pick, 2026-12-16).
    jazzBass: "B", jazzPiano: "C",
    // The bass and guitar 3 dB down behind the soloists, back up for the out-head (Desafinado, Ipanema; 2026-12-16).
    backOff: 3,
    // The drums 4 dB down in the solos, so they stay under the band (2026-12-16).
    soloTrim: 4 }),
  ending: bossaEnding(),
  parts: [
    // The push first, so the bass knows not to ring its beat-3 half note into a pushed chord.
    bossaPush(PUSH),
    bossaBass(),
    bossaGuitar({ figures: GUITAR_FIGURES }),
    bossaPiano({ grooves: PIANO_GROOVES, adds: ADDS, method: "B", sparse: PIANO_SPARSE }),
    // Without a guitar La Roca's cymbal (1 2 &2 3 4 &4, steady) and the out-head as strong as the solos (Blue Bossa);
    // with a guitar the out-head settles back to the first head's level, as on So Danco Samba (the maintainer's pick
    // from the drum arc demo, 2026-12-16; before, it stayed up as on Ipanema).
    bossaDrums({ hat: HAT, hats: HAT_FIGURES, ands: ANDS, kick: KICK, rim: RIM, jazz: "C", outheadSettle: true, rimLevel: 0.4 }),
  ],
  finish: ringGuitar,
});
