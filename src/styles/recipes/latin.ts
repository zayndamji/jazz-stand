import { type CompHit } from "../comping";
import { partStyle } from "../parts";
import { claveDrums, claveEnding, claveMoment, clavePiano, tumbao, type ClaveGroove } from "../parts/clave";
import type { DrumSound } from "../types";

export { claveSide } from "../parts/clave";

/**
 * Afro-Cuban Latin jazz, straight eighths, on a 2-3 son clave over two bars: the A sections of
 * tunes like On Green Dolphin Street or A Night in Tunisia, the Latin choruses of a Latin tune.
 * A section of a swing tune can play in it (`Section.style`), so Latin A's and a swing bridge work.
 * - The clave: bar one of each pair is the 2 side (beats 2 and 3), bar two the 3 side (1, the and of 2, 4),
 *   counted from each section's first bar.
 * - Bass: the tumbao, on the and of 2 and on 4, each note held over to the next: the and of 2 takes
 *   the fifth (or the root of a chord that changes on 3, anticipated), beat 4 the next bar's root,
 *   anticipated and tied over the bar line, so beat 1 isn't struck. In the heads the bass often plays
 *   "1, and of 2, 4" instead (beat 1 struck, beat 4 a chord tone or a half step into the next root),
 *   which a listener can count. The first bar, or the first after another style, strikes beat 1.
 * - Piano: two-bar figures kept for each section (comping.ts), lined up with the clave: mostly comping
 *   on the anticipations (the ands of 2 and 4, held), or on the clave, which leaves the soloist room. Now
 *   and then a section, more often at the peak chorus, plays a montuno: broken eighths, an octave with a
 *   chord tone inside on the beats, a small chord on the ands, softer than the comping. A montuno under
 *   every solo was heard as busy, pulling attention from the soloist (the maintainer, 2026-11-24).
 *   Every and takes the chord of the beat after it, so the piano anticipates with the bass, and the and
 *   of 4 plays the next bar's chord.
 * - Drums: the cáscara on the ride (in the heads) or its bell (in the solos), the clave on the
 *   cross-stick, the kick on the and of 2 and 4 with the bass, the hi-hat foot on 2 and 4. In the
 *   solos the left hand now and then plays the conga's tumbao instead of the clave: the cross-stick
 *   on 2, the low tom on 4 and its and. Tom fills into sections, a crash with the kick on the new section.
 * - Straight (`Feel.variation`): the tumbao, the first montuno, the cáscara on the ride and the clave
 *   every bar; a fill and a crash only at the end of the form.
 * Not yet measured against a reference recording (context/style-latin.md).
 */

/** 2-3 son clave on the cross-stick, eighth slots: the 2 side (beats 2 and 3), then the 3 side (1, the and of 2, 4). */
export const CLAVE = [
  [2, 4],
  [0, 3, 6],
];

/**
 * The cáscara for 2-3 clave, [eighth slot, velocity] per bar: the 2 side "1, 2, 3, and of 3, and of 4",
 * the 3 side "1, 2, and of 2, and of 3, and of 4" (counted 1 2 3 3& 4& | 1 2 2& 3& 4&). The strokes that
 * fall with the clave (2 and 3, then 1 and the and of 2) a little stronger, the and of 4 leaning into the next bar.
 */
export const CASCARA: [number, number][][] = [
  [[0, 0.46], [2, 0.56], [4, 0.56], [5, 0.4], [7, 0.46]],
  [[0, 0.58], [2, 0.44], [3, 0.54], [5, 0.42], [7, 0.48]],
];

/** The conga's tumbao on the kit's left hand: a slap on 2 (cross-stick), open tones on 4 and its and (low tom). */
export const CONGA: [number, DrumSound, number][] = [
  [2, "rim", 0.46],
  [6, "tomLow", 0.4],
  [7, "tomLow", 0.36],
];

/** Kick with the bass's tumbao: the and of 2 and 4. */
export const KICK: [number, number][] = [
  [3, 0.48],
  [6, 0.44],
];

const g = (id: string, weight: number, a: CompHit[], b: CompHit[], montuno = false): ClaveGroove => ({ id, weight, bars: [a, b], montuno });

/**
 * Piano figures, two bars each (the 2 side, then the 3 side) as [eighth slot, length in beats, velocity]. The
 * comping figures hold their chords; a montuno's notes are short and alternate an octave and a chord.
 * The first montuno is the straight feel's, the anticipations the intro's.
 */
export const PIANO_GROOVES = [
  g("montuno", 1, [[1, 0.4, 0.46], [3, 0.4, 0.44], [4, 0.4, 0.48], [6, 0.4, 0.44]], [[0, 0.4, 0.48], [2, 0.4, 0.44], [3, 0.4, 0.46], [5, 0.4, 0.44], [7, 0.45, 0.48]], true),
  g("offbeats", 0.75, [[1, 0.4, 0.46], [3, 0.4, 0.46], [5, 0.4, 0.44], [7, 0.4, 0.46]], [[1, 0.4, 0.46], [2, 0.4, 0.44], [4, 0.4, 0.46], [5, 0.4, 0.44], [7, 0.45, 0.48]], true),
  g("anticipate", 1, [[0, 0.5, 0.44], [3, 1.2, 0.46]], [[3, 0.9, 0.44], [7, 1.2, 0.46]]),
  g("clave", 0.9, [[2, 0.5, 0.44], [4, 0.9, 0.46]], [[0, 0.6, 0.46], [3, 0.6, 0.44], [6, 1.2, 0.46]]),
  g("push", 0.6, [[1, 0.6, 0.44], [4, 1.2, 0.46]], [[3, 0.6, 0.44], [7, 1.4, 0.46]]),
];
export const INTRO_GROOVE = 2;
/** A montuno's eighths sit under the comping's level, so the figure stays behind the soloist. */
export const MONTUNO_LEVEL = 0.82;

/** Where a varied comping bar may add a hit: the ands most. */
export const ADDS = [1, 2, 3, 4, 5, 6, 7].map((slot) => ({ slot, weight: slot % 2 ? 1 : 0.6 }));

export const latin = partStyle({
  id: "latin",
  reads: ["comp"],
  name: "Latin",
  band: ["bass", "piano", "drums"],
  // A piano trio's balance, the bass leading: between the bossa's and the swing's until measured.
  mix: { bass: 5.5, piano: 3.5, drums: 3 },
  // Overall level from measured loudness (local/measure/style_loudness.py), so styles play about equally loud.
  level: 1.5,
  setup: { tempo: 180 },
  state: { lastBass: 34 },
  moment: claveMoment(),
  ending: claveEnding(),
  parts: [tumbao(), clavePiano({ grooves: PIANO_GROOVES, intro: INTRO_GROOVE, adds: ADDS, montunoLevel: MONTUNO_LEVEL }), claveDrums({ cascara: CASCARA, clave: CLAVE, conga: CONGA, kick: KICK })],
  finish: ({ kit }) => kit.events.sort((a, b) => a.time - b.time),
});
