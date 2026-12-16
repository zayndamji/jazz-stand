import type { DrumSound } from "../types";
import type { PocketName } from "../band";
import { partStyle } from "../parts";
import { balladBass, balladEnding, balladMoment, brushes, rolledPiano } from "../parts/ballad";

export { BASS_RELEASE, PIANO_RELEASE } from "../parts/ballad";

/**
 * Jazz ballad, slow 4/4 (about 55 to 65 BPM), triplet feel. Modelled on three
 * ballad backing tracks (context/style-ballad.md):
 * - Bass: half notes (root, then the fifth or an approach to the next chord) in
 *   the first chorus's A sections; walks in quarters in the bridge and later choruses.
 * - Piano: the only chord instrument. Rolled rootless voicings held through each
 *   chord, a soft re-attack or a short triplet arpeggio in bars with one chord.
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
  parts: [balladBass(), rolledPiano(), brushes()],
  finish: ({ kit }) => kit.events.sort((a, b) => a.time - b.time),
});
