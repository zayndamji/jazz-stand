import type { ParsedChord } from "../../chart/chords";
import { SWING_RANGE, VOICING_LOW, voiceChord, type VoicingRange } from "../../engine/voicing";
import { shifted, type VoicingContext } from "../context";
import { pianoTouch } from "../feel";
import type { Part } from "../parts";
import { landing } from "../lines";

export interface ChordsOnBeatsOptions {
  /** How a chord is voiced (the rootless shapes when left out; the waltz's quartal voicings). */
  voice?: (chord: ParsedChord, previous: number[] | null, range: VoicingRange, context: VoicingContext) => number[];
  /** How long the last chord rings, in beats, on the piano and the bass. */
  hold?: { piano: number; bass: number };
}

/**
 * The last bar: each of its chords on its beat, piano, bass and kick together, the last one held like a
 * fermata with a crash on it. The bass lands where the line was heading.
 */
export function chordsOnBeats(options: ChordsOnBeatsOptions = {}): Part {
  const hold = options.hold ?? { piano: 5, bass: 4.5 };
  const voice = options.voice ?? voiceChord;
  return ({ kit, state }) =>
    ({ bar, t }) => {
      const { events, place, random, drum } = kit;
      bar.chords.forEach((c, k) => {
        const end = k === bar.chords.length - 1;
        const at = t + c.beat;
        const low = k === 0 && state.planned !== null ? state.planned : landing(c.chord.bass, state.bassNote);
        state.piano = voice(c.chord, state.piano, shifted(SWING_RANGE, 0, VOICING_LOW), { next: bar.chords[k + 1]?.chord ?? null, bass: low });
        events.push({ track: "piano", time: place(at, "piano"), duration: end ? hold.piano : c.length - 0.05, velocity: end ? 0.55 : 0.5, notes: state.piano, ...pianoTouch(state.piano, random, end) });
        events.push({ track: "bass", time: at, duration: end ? hold.bass : c.length - 0.05, velocity: 0.85, notes: [low] });
        state.bassNote = low;
        drum(at, "kick", end ? 0.7 : 0.4);
        if (end) drum(at, "crash", 0.58, 0);
      });
    };
}
