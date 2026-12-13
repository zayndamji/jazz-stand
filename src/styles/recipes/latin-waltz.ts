import type { DrumSound } from "../types";
import { partStyle } from "../parts";
import { liltBass, liltDrums, liltEnding, liltPiano, type DrumHit, type PairHits } from "../parts/lilt";
import { straightEighths } from "../parts/moments";

export { pairOf } from "../parts/lilt";

/**
 * Latin waltz, 3/4 in straight eighths: a two-bar figure that lilts two against three, as on
 * Yusef Lateef's "Love Theme from Spartacus" (Eastern Sounds, 1961; Barry Harris, Ernie Farrow,
 * Lex Humphries), measured on its separated stems (context/style-latin-waltz.md).
 * Bars pair up from each section's first bar; eighth slots are 0 to 5 (1, and of 1, 2, and of 2, 3, and of 3).
 * - Bass: roots in one octave. The first bar of a pair plays 1 and 3; the second 1, the and of 2
 *   (the two dotted quarters) and the and of 3, which anticipates the next bar's root (now and
 *   then a whole or half step under it). The head plays the second figure in most pairs, not all.
 *   A chord on beat 3 takes beat 3 (or the and of 2, anticipated); three chords each take their beat.
 * - Piano: the ostinato on the and of 1 and beat 3, every bar, the chord held between; in the
 *   head, held chords on 1 (or the and of 1) with a soft hit on 3 now and then. In the solos it
 *   strolls for about a third of the four-bar phrases, as Barry Harris does. Quartal voicings on
 *   the modal chords, as the waltz.
 * - Drums: the ride in the record's two-bar figure (1, and of 1, 2, and of 2, 3 | 1, 2, and of 2,
 *   3, and of 3, the last accented), the cross-stick answering on the and of 1 and 3, then on 2
 *   and the and of 3; the kick with the bass's second-bar figure; in the head the ride on the
 *   beats with 2 accented. Eighth-note tom fills at section ends, a crash into some sections.
 * - Straight (`Feel.variation`): the two-bar figure every pair, the piano ostinato every bar; a
 *   short fill and a crash only at the end of the form.
 */

/**
 * Where the roots lean: D#2. Bossa's home (A#1) kept the whole tune in E1 to E2, a median of A1 (55 Hz)
 * on the Spartacus chart, which small speakers barely play; the record's bass sits about an octave up.
 */
const HOME = 39;

/** The ride per bar of the pair, [eighth slot, velocity], as measured in the record's solos (the and of 3 of the second bar strongest). */
const RIDE: PairHits = [
  [[0, 0.5], [1, 0.54], [2, 0.56], [3, 0.42], [4, 0.5]],
  [[0, 0.58], [2, 0.6], [3, 0.42], [4, 0.36], [5, 0.7]],
];
/** The head's lighter ride: the beats, 2 accented, and the and of 3 in the second bar. */
const RIDE_HEAD: PairHits = [
  [[0, 0.46], [2, 0.58], [4, 0.44]],
  [[0, 0.46], [2, 0.58], [4, 0.38], [5, 0.46]],
];
/** Every eighth, the record's accents kept: for a building solo chorus. */
const RIDE_EIGHTHS: PairHits = [
  [[0, 0.52], [1, 0.5], [2, 0.56], [3, 0.4], [4, 0.5], [5, 0.34]],
  [[0, 0.58], [1, 0.34], [2, 0.6], [3, 0.42], [4, 0.38], [5, 0.64]],
];
/** The cross-stick's answers: the and of 1 and 3, then 2 and the and of 3. */
const STICK: PairHits = [
  [[1, 0.32], [4, 0.3]],
  [[2, 0.33], [5, 0.36]],
];
const STICK_HEAD: PairHits = [[[2, 0.26]], [[2, 0.27], [5, 0.24]]];

/** Comping figures in the spells (feel.ts `drumTalk`), as [eighth slot, sound, velocity]. */
const TALK: DrumHit[][] = [
  [[3, "tomLow", 0.26]],
  [[5, "snare", 0.22]],
  [[1, "tomLow", 0.24], [3, "tomLow", 0.22]],
  [[4, "snare", 0.2], [5, "tomHigh", 0.24]],
];
/** Straight eighth fills: small on the last beat, medium over the last two, big over the bar. */
const SMALL: DrumHit[][] = [
  [[4, "tomHigh", 0.3], [5, "tomLow", 0.34]],
  [[5, "snare", 0.32]],
  [[4, "snare", 0.26], [5, "tomLow", 0.34]],
];
const run = (sounds: DrumSound[], from: number): DrumHit[] => sounds.map((s, k) => [from + k, s, 0.26 + (k * 0.12) / sounds.length]);
const MEDIUM: DrumHit[][] = [run(["snare", "snare", "tomHigh", "tomLow"], 2), run(["tomHigh", "tomHigh", "tomLow", "tomLow"], 2), run(["snare", "tomHigh", "snare", "tomLow"], 2)];
const BIG: DrumHit[][] = [run(["snare", "snare", "snare", "tomHigh", "tomHigh", "tomLow"], 0), run(["tomHigh", "snare", "tomHigh", "tomLow", "snare", "tomLow"], 0)];


export const latinWaltz = partStyle({
  id: "latin-waltz",
  name: "Latin waltz",
  band: ["bass", "piano", "drums"],
  meters: [3],
  // Matched to the record's bass, drums and piano stems mixed without the oboe (solos, band share within 2 dB);
  // the piano plays soft, so its tone stays as dark as the 1961 record's.
  mix: { bass: 3, piano: 3, drums: 9 },
  // Overall level from measured loudness (local/measure/style_loudness.py), so styles play about equally loud.
  level: 3.5,
  setup: { clamp: true },
  state: { held: null, runs: 0 },
  moment: straightEighths(),
  ending: liltEnding({ home: HOME }),
  parts: [
    liltBass({ home: HOME }),
    liltPiano({ home: HOME }),
    liltDrums({ ride: { solo: RIDE, eighths: RIDE_EIGHTHS, head: RIDE_HEAD }, stick: { groove: STICK, head: STICK_HEAD }, fills: { small: SMALL, medium: MEDIUM, big: BIG }, talk: TALK }),
  ],
});
