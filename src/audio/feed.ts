import type { BeatMark } from "../engine/schedule";
import type { NoteEvent } from "../styles/types";

/**
 * The player hands Tone only the notes of the next beat, one beat ahead, from the beat clock (`Player`), rather
 * than every note of the performance at once: setting up or retiring a schedule then costs a beat's notes, not a
 * whole performance's (a 1024-bar test chart took 5 s to jump; a long "until I end it" run half a second).
 * These are the pure parts.
 */

/** The notes in time order (a copy; equal times keep their order). */
export const byTime = (events: NoteEvent[]): NoteEvent[] => events.map((e, i) => ({ e, i })).sort((a, b) => a.e.time - b.e.time || a.i - b.i).map((x) => x.e);

/** Index of the first note at or after `beat` in notes sorted by time (`length` when none). */
export function firstAtOrAfter(events: NoteEvent[], beat: number): number {
  let lo = 0;
  let hi = events.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (events[mid].time < beat) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * The beat that follows beat `b` (schedule beats): `b + 1`, or the loop's start when `b` is the loop's last
 * beat, where the Transport wraps.
 */
export const beatAfter = (b: number, loop: { start: number; end: number } | null) => (loop && b + 1 >= loop.end - 1e-6 ? loop.start : b + 1);

/** The beat marks by beat number, for the clock to find each one as it ticks. */
export const marksByBeat = (beats: BeatMark[]) => new Map(beats.map((m) => [Math.round(m.time), m]));
