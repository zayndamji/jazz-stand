import { partStyle } from "../parts";
import { type CompHit, type Groove } from "../comping";
import { chordsOnBeats } from "../parts/endings";
import { swung } from "../parts/moments";
import { ostinato } from "../parts/ostinato";
import { rideDrums } from "../parts/ride-drums";
import { vampPiano } from "../parts/vamp-piano";

/**
 * Jazz in 5/4, felt as 3+2, swung. Modelled on the separated stems of the 1959 Brubeck
 * quartet record of the 5/4 standard and two backing tracks (context/style-five.md):
 * - Bass: an ostinato on every bar of one chord or two split 3+2, vamp and bridge alike (the
 *   record keeps the rhythm on the bridge's roots): the root on 1 held through 3, then the
 *   second chord's root (or the fifth) on 4 and again on 5. Bars split any other way are walked.
 * - Piano: the vamp figure as a two-bar groove kept per section and varied a little (comping.ts;
 *   the record's bars are alike, likeness 0.28 bar to bar): the and of 1, the and of 2, 3, and the
 *   second chord on 5, sometimes 1, 4 and the and of 5. Over changing bars (the bridge) it comps
 *   each chord, the same way through a section. Chords ring until about the next hit.
 * - Drums: the ride on every beat with swung skips after 2 and 4 (now and then after 5),
 *   the hi-hat foot on 2 and 4, the kick on 1, light snare comping in spells (feel.ts),
 *   short triplet fills at section ends and a longer one at the end of the form.
 * - The last bar plays each of its chords on its beat and holds the last.
 * - Straight (`Feel.variation`): the vamp's core every bar, one level, no snare comping.
 */

const g = (id: string, weight: number, a: CompHit[], b: CompHit[]): Groove => ({ id, weight, bars: [a, b] });

/**
 * Vamp grooves, two bars each as [eighth slot 0 to 9 (swung), length in beats, velocity]: Brubeck's
 * core (the and of 1, the and of 2, 3 and 5) with 1, 4 or the and of 5 added in one bar or the
 * other, about 4.5 hits a bar as on the record (context/original-records.md). The and of 1 is a stab.
 */
const VAMP: Groove[] = [
  g("core", 0.35, [[1, 0.3, 0.44], [3, 0.5, 0.5], [4, 0.6, 0.46], [8, 0.55, 0.5]], [[1, 0.3, 0.44], [3, 0.5, 0.5], [4, 0.6, 0.46], [6, 0.4, 0.42], [8, 0.55, 0.5]]),
  g("one", 0.25, [[0, 0.3, 0.4], [1, 0.3, 0.44], [3, 0.5, 0.5], [8, 0.55, 0.5]], [[1, 0.3, 0.44], [3, 0.5, 0.5], [4, 0.6, 0.46], [8, 0.55, 0.5]]),
  g("four", 0.2, [[1, 0.3, 0.44], [3, 0.5, 0.5], [4, 0.6, 0.46], [6, 0.4, 0.42]], [[1, 0.3, 0.44], [4, 0.6, 0.46], [6, 0.4, 0.42], [8, 0.55, 0.5]]),
  g("light", 0.2, [[1, 0.3, 0.44], [3, 0.5, 0.5], [8, 0.55, 0.5]], [[3, 0.5, 0.5], [4, 0.6, 0.46], [8, 0.55, 0.5]]),
];

/** Where a varied vamp bar may add a hit: 1, 4 and the and of 5 as on the record. */
const ADDS = [{ slot: 0, weight: 0.8 }, { slot: 6, weight: 1 }, { slot: 9, weight: 0.5 }, { slot: 5, weight: 0.3 }];

export const five = partStyle({
  id: "five",
  name: "Jazz in 5",
  band: ["bass", "piano", "drums"],
  meters: [5],
  // Against Brubeck's 1959 record (piano-solo window, rhythm section only): the piano 9.5 dB under
  // the bass in the mid band and the cymbals about 3 dB louder than the backing tracks had them.
  mix: { bass: 9, piano: -4, drums: 5.5 },
  // Overall level from measured loudness (local/measure/style_loudness.py), so styles play about equally loud.
  level: 1.5,
  setup: { clamp: true },
  state: { bassNote: 39, lastBass: 39 },
  moment: swung(),
  ending: chordsOnBeats(),
  parts: [
    ostinato({ split: 3, home: 33, step: 0.25 }),
    vampPiano({ grooves: VAMP, adds: ADDS, split: 3, bassHome: 33, beats: 5 }),
    rideDrums({
      beats: 5,
      // Every beat, swung skips after 2 and 4, and after 5 in about half the record's bars.
      ride: [[0, 0.56], [1, 0.6], [1, 0.4, true], [2, 0.54], [3, 0.6], [3, 0.4, true], [4, 0.56]],
      extra: [4, 0.36, true],
      pedal: [1, 3],
      fills: { form: { at: 3, sounds: ["snare", "snare", "tomHigh", "snare", "tomLow", "tomLow"] }, section: { at: 4, sounds: ["snare", "tomHigh", "tomLow"] }, small: 4 },
      comp: [{ at: 1, weight: 1 }, { at: 2, weight: 1 }, { at: 3, weight: 0.8 }, { at: 0, weight: 0.6 }, { at: 4, weight: 0.5 }],
    }),
  ],
});
