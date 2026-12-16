import type { DrumSound } from "../types";
import type { PocketName } from "../band";
import { partStyle } from "../parts";
import { balladBass, balladEnding, balladMoment, brushes, rolledPiano } from "../parts/ballad";

export { BASS_RELEASE, PIANO_RELEASE } from "../parts/ballad";

/**
 * Jazz ballad, slow 4/4 (about 55 to 65 BPM), triplet feel. Modelled on three
 * ballad backing tracks (context/style-ballad.md):
 * - Bass: half notes (root, then the fifth or an approach to the next chord) through the whole
 *   head, bridge included, and the out-head, with an approach on the last triplet before about a
 *   quarter of changes; walks in quarters behind the solos (after Garner's Misty, 1954, and Morgan's
 *   I Remember Clifford, 1957; Straight keeps the old rule: walking from the head's bridge).
 * - The head builds: its first eight bars a little softer in the bass and 3 dB softer in the piano.
 * - Piano: the only chord instrument. Rootless voicings on the beats as Kelly comps a ballad
 *   (I Remember Clifford, 1957; Garland on Stardust and the pianist on Getz's 'Tis Autumn play the
 *   same bars): 1 and 3 nearly every bar, 2, the and of 2, 4 or a push added, each bar fresh, every
 *   chord ringing into the next. Straight keeps rolled chords held through each change.
 * - Drums: brushes. A sweep every two beats, a brush stroke and the hi-hat foot
 *   on 2 and 4, a barely-there kick; a triplet of strokes at section ends.
 * - Breathing (whole-take measurements against the three references): every part in its
 *   timing pocket (feel.ts), the top of each rolled chord voiced louder, the piano's
 *   register and level moving with the phrase, the bass picking up into some bars, and
 *   a few comping and brush variations, so no two bars are the same.
 * - Straight (`Feel.variation`): rolled chords on each change and brushes, nothing added,
 *   one level and register.
 */

/** The brushes' timing: the kick and hi-hat foot in their own pockets, every stroke and sweep with the snare. */
const BRUSH_POCKETS: Record<DrumSound, PocketName> = {
  ride: "snare", bell: "snare", hat: "snare", pedal: "pedal", kick: "kick", snare: "snare", rim: "snare", tomHigh: "snare", tomLow: "snare", crash: "snare", brush: "snare", brushTap: "snare",
  conga: "snare", congaLow: "snare", congaSlap: "snare", shaker: "snare", cowbell: "snare", guiro: "snare", claves: "snare",
};

/** The band's setup, shared with the style study's methods (local/style-study/harness). */
export const BALLAD_SETUP = { tempo: 62, spread: 0.06, clamp: true, drumLength: 0.5, pocket: BRUSH_POCKETS };

export const ballad = partStyle({
  id: "ballad",
  name: "Ballad",
  band: ["bass", "piano", "drums"],
  // Bass leads; the upper band (piano brightness, brushes) measured 4 dB over the references.
  mix: { bass: 13, piano: 6, drums: -1 },
  // Overall level from measured loudness (local/measure/style_loudness.py), so styles play about equally loud.
  level: -1.5,
  // The brushes follow the chorus arc at half the swing's depth (the head 2 dB under the solos, the out-head about 1).
  setup: BALLAD_SETUP,
  state: { bassNote: 39 },
  moment: balladMoment(),
  ending: balladEnding(),
  // The varied groove plays the record-based bass and piano (method B, after Garner's Misty and Morgan's I Remember
  // Clifford) with the brushes as they were: the maintainer's pick from the style study's demo, 2026-12-16. The piano
  // comps by Kelly's ballad rules (chords on the beats, a fresh bar of his each time): picked from the ballad piano
  // demo, 2026-12-16.
  parts: [balladBass({ method: "B" }), rolledPiano({ method: "B", pianist: "rules" }), brushes()],
  finish: ({ kit }) => kit.events.sort((a, b) => a.time - b.time),
});
