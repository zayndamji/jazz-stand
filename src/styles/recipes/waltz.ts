import type { CompHit, Groove } from "../comping";
import { partStyle } from "../parts";
import { chordsOnBeats } from "../parts/endings";
import { swung } from "../parts/moments";
import { voiceFor, waltzBass, waltzDrums, waltzPiano, type BeatHit, type PedalFigure, type Ride } from "../parts/waltz";
import type { DrumSound } from "../types";

export { phrygianLine, quartal, voiceFor } from "../parts/waltz";

/**
 * Jazz waltz, 3/4. Modelled on measured references (context/style-waltz.md): a
 * Band-in-a-Box jazz waltz at 175 BPM, and John Coltrane's quartet and a backing track
 * in its style (167 to 173 BPM):
 * - Bass: in the head, a dotted half on 1, or 1 and 3, or 1 with a pickup on the and of
 *   3; walking quarters in the solos. Over a pedal (a long run of bars on one bass note,
 *   like a vamp written with slash chords) it plays two-bar pedal figures on that note,
 *   its fifth and octave, leaning on the and of 3 into the next bar as the records do.
 * - Piano: a two-bar groove per section weighted to 1, the swung and of 1, 2 and 3, with an
 *   anticipation on the and of 3, varied a little (comping.ts). Minor, major and sus chords take quartal voicings
 *   (stacked fourths from the chord's scale, the sound of the modal records); dominants
 *   and half-diminished chords keep the swing style's rootless voicings. Over a pedal the
 *   piano plays riff grooves on the and of 1 and doubles the pedal with an open fifth now and then.
 * - Drums: the ride in figures around a home pattern per chorus ("1, 2 and 3", "1, 2,
 *   3 and", a triplet roll, a two-against-three figure), hi-hat on 2 and 3 or on 2, a
 *   feathered kick on 1 and a kick with the bass on the and of 3, snare comping in the
 *   piano's gaps, triplet fills at phrase, section and form ends, crashes into sections.
 * - The performance arcs and every part sits in its timing pocket, as in swing (feel.ts).
 * - Straight (`Feel.variation`): walking quarters (root and fifth over a pedal), piano on 2
 *   and 3, the "1, 2 and 3" ride every bar; a short fill and a crash only at the end of the form.
 */

const g = (id: string, weight: number, a: CompHit[], b: CompHit[]): Groove => ({ id, weight, bars: [a, b] });

/**
 * Comping grooves, two bars each as [eighth slot 0 to 5 (swung), length in beats, velocity], kept
 * through a section and varied a little (comping.ts, context/piano-comping.md); slot 5 (the and of 3)
 * anticipates the next chord. Weighted to 1, the swung and of 1, 2 and 3, as the references comp;
 * both bars of a groove share a place.
 */
const COMP: Groove[] = [
  g("two-three", 0.22, [[2, 0.5, 0.5], [4, 0.5, 0.48]], [[2, 0.5, 0.5], [5, 0.6, 0.5]]),
  g("and-one", 0.16, [[1, 0.9, 0.5]], [[1, 0.45, 0.49], [4, 0.6, 0.48]]),
  g("one-three", 0.16, [[0, 0.6, 0.5], [4, 0.5, 0.48]], [[0, 0.6, 0.5], [3, 0.5, 0.48]]),
  g("quarters", 0.14, [[0, 0.45, 0.48], [2, 0.4, 0.45], [4, 0.4, 0.46]], [[2, 0.45, 0.48], [4, 0.4, 0.46]]),
  g("ands", 0.14, [[3, 0.5, 0.48], [5, 0.7, 0.5]], [[1, 0.45, 0.48], [3, 0.5, 0.47]]),
  g("held", 0.1, [[0, 1.9, 0.48]], [[0, 0.6, 0.5], [4, 0.5, 0.48]]),
];

/**
 * Over a pedal: riff grooves on the offbeats, the vamp's figure. Tyner on the 1961 record hits the
 * and of 1 and the and of 2 (each in about a third to a half of the bars), the and of 3 now and
 * then and beat 3 almost never, 1.5 to 2 hits a bar (context/original-records.md).
 */
const VAMP: Groove[] = [
  g("riff", 0.35, [[1, 0.9, 0.56], [3, 0.9, 0.52]], [[3, 1.3, 0.54]]),
  g("push", 0.25, [[1, 1.1, 0.56], [5, 0.6, 0.5]], [[1, 0.9, 0.56], [3, 0.9, 0.52]]),
  g("one", 0.2, [[0, 0.4, 0.48], [3, 1, 0.54]], [[1, 1.8, 0.54]]),
  g("answer", 0.2, [[1, 0.9, 0.56], [3, 0.9, 0.52]], [[1, 0.9, 0.56], [3, 0.6, 0.52], [5, 0.6, 0.5]]),
];

/** Sparse grooves for the up tempo. */
const COMP_FAST: Groove[] = [
  g("held", 0.4, [[1, 1.6, 0.5]], [[0, 1.8, 0.48]]),
  g("space", 0.3, [[0, 1.8, 0.48]], []),
  g("two", 0.3, [[2, 0.8, 0.48]], [[1, 1.6, 0.5]]),
];

/** Where a varied bar may add a hit: 2, 3 and the and of 1 most. */
const ADDS = [0, 1, 2, 3, 4, 5].map((slot) => ({ slot, weight: slot === 2 || slot === 4 ? 1 : slot === 1 ? 0.9 : slot === 3 ? 0.7 : 0.5 }));

/** Pedal figures as [eighth slot, interval above the pedal (0, 7, 12), length, velocity]; `tie` ends on the and of 3, ringing into the next bar. */
// Garrison on the 1961 record: beat 1 strongest, then the and of 1, beat 3 and the and of 3; beat 2 rarely.
const PEDAL: PedalFigure[] = [
  { weight: 0.28, hits: [[0, 0, 1.6, 0.86], [5, 0, 0.85, 0.72]], tie: true }, // 1 ... and of 3
  { weight: 0.24, hits: [[0, 0, 0.45, 0.84], [1, 0, 0.9, 0.7], [4, 7, 0.9, 0.7]] }, // 1, and of 1, fifth on 3
  { weight: 0.14, hits: [[0, 0, 2.7, 0.86]] }, // the drone
  { weight: 0.16, hits: [[0, 0, 0.45, 0.82], [1, 0, 1.3, 0.66], [5, 0, 0.8, 0.7]], tie: true }, // 1, and of 1, and of 3
  { weight: 0.18, hits: [[0, 0, 1.8, 0.84], [4, 12, 0.5, 0.64], [5, 7, 0.5, 0.62]] }, // 1, octave on 3, fifth on the and of 3
];
/** After a tie the next bar doesn't strike 1 again. */
const PEDAL_AFTER_TIE: PedalFigure[] = [
  { weight: 0.5, hits: [[1, 7, 0.9, 0.66], [4, 12, 0.6, 0.7], [5, 0, 0.5, 0.6]] }, // fifth on the and of 1, octave on 3, and of 3
  { weight: 0.5, hits: [[1, 0, 1.3, 0.68], [4, 7, 0.9, 0.7]] }, // root on the and of 1, fifth on 3
];

/** Ride figures as [beat, place in the beat, velocity]: 0 on the beat, 1 the swung skip, 2 and 3 the second and third triplet. */
// Beat 1 lighter than 2 and 3, as Elvin plays it on the 1961 record.
const RIDES: Ride[] = [
  { id: "two-and", hits: [[0, 0, 0.44], [1, 0, 0.62], [1, 1, 0.48], [2, 0, 0.58]] }, // 1, 2 and 3
  { id: "three-and", hits: [[0, 0, 0.44], [1, 0, 0.62], [2, 0, 0.58], [2, 1, 0.54]] }, // 1, 2, 3 and
  { id: "both", hits: [[0, 0, 0.44], [1, 0, 0.62], [1, 1, 0.46], [2, 0, 0.58], [2, 1, 0.52]] }, // 1, 2 and 3 and
  { id: "quarters", hits: [[0, 0, 0.46], [1, 0, 0.6], [2, 0, 0.58]] },
  { id: "roll", hits: [[0, 0, 0.56], [0, 2, 0.28], [0, 3, 0.34], [1, 0, 0.6], [2, 0, 0.56], [2, 1, 0.48]] }, // a triplet roll off 1
  { id: "cross", hits: [[0, 0, 0.6], [0, 1, 0.4], [1, 0, 0.4], [1, 1, 0.56], [2, 0, 0.42], [2, 1, 0.44]] }, // two dotted quarters against the three
  { id: "lead", hits: [[0, 0, 0.52], [0, 1, 0.44], [1, 0, 0.62], [2, 0, 0.58], [2, 1, 0.48]] }, // 1 and, 2, 3 and
  { id: "triplets", hits: [[0, 0, 0.54], [1, 0, 0.6], [1, 2, 0.28], [1, 3, 0.36], [2, 0, 0.58], [2, 3, 0.36]] },
];
/** A phrase end without a fill: rings on 1 and 2 and leaves 3 open. */
const LONG: Ride = { id: "long", hits: [[0, 0, 0.58], [1, 0, 0.6], [1, 1, 0.34]] };


/** Snare comping in the piano's gaps, as [beat, sound, velocity]. */
const SNARE: ((sw: number) => BeatHit[])[] = [
  (sw) => [[sw, "snare", 0.16]],
  (sw) => [[1 + sw, "snare", 0.18]],
  () => [[2 + 1 / 3, "snare", 0.13], [2 + 2 / 3, "snare", 0.2]],
  () => [[1 + 2 / 3, "snare", 0.15], [2, "kick", 0.22]],
  (sw) => [[2 + sw, "snare", 0.2]],
  () => [[1 / 3, "snare", 0.12], [2 / 3, "snare", 0.17]],
];

/** Triplet fills: small on the last beat, medium over the last two, big over the bar. */
function waltzFills(sw: number) {
  const t = (k: number) => k / 3;
  const small: BeatHit[][] = [
    [[2 + t(1), "snare", 0.26], [2 + t(2), "snare", 0.34]],
    [[2 + sw, "snare", 0.32]],
    [[2, "kick", 0.3], [2 + t(2), "snare", 0.34]],
    [[2, "snare", 0.22], [2 + t(1), "snare", 0.26], [2 + t(2), "tomHigh", 0.34]],
  ];
  const run = (sounds: DrumSound[], from: number): BeatHit[] => sounds.map((s, k) => [from + t(k), s, 0.26 + (k * 0.2) / sounds.length]);
  const medium: BeatHit[][] = [
    run(["snare", "snare", "snare", "tomHigh", "tomHigh", "tomLow"], 1),
    run(["snare", "tomHigh", "snare", "tomHigh", "tomLow", "tomLow"], 1),
    run(["kick", "snare", "snare", "kick", "snare", "tomLow"], 1),
  ];
  const big: BeatHit[][] = [
    run(["snare", "snare", "snare", "snare", "tomHigh", "tomHigh", "tomHigh", "tomLow", "tomLow"], 0),
    run(["snare", "kick", "snare", "tomHigh", "kick", "tomHigh", "tomLow", "kick", "tomLow"], 0),
  ];
  return { small, medium, big };
}


export const waltz = partStyle({
  id: "waltz",
  name: "Jazz waltz",
  band: ["bass", "piano", "drums"],
  meters: [3],
  // Like swing (the bass leads, the piano just under it), the cymbals a little more up:
  // the waltz references have them at -23 to -25 dB of the band.
  mix: { bass: 9, piano: -0.5, drums: 7.5 },
  // Overall level from measured loudness (local/measure/style_loudness.py), so styles play about equally loud.
  level: 0.5,
  setup: { clamp: true },
  moment: swung({ depth: 0.8, range: [0.55, 0.72] }),
  ending: chordsOnBeats({ voice: voiceFor }),
  parts: [
    waltzBass({ pedal: PEDAL, afterTie: PEDAL_AFTER_TIE }),
    waltzPiano({ comp: COMP, vamp: VAMP, fast: COMP_FAST, adds: ADDS }),
    waltzDrums({ rides: RIDES, long: LONG, snare: SNARE, fills: waltzFills }),
  ],
});
