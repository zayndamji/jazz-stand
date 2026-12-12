import { chordAt, type TimelineBar } from "../../engine/timeline";
import { BASS_HIGH, BASS_LOW, chordAfter } from "../context";
import { gauss } from "../feel";
import type { Part } from "../parts";
import { landing, nearest, walk } from "../swing";
import { phrygianLine } from "../waltz";

/** True when a bar holds one chord, or two with the second on `split`: the bars an ostinato or a vamp figure plays over. */
export const splitBar = (bar: TimelineBar, split: number) => bar.chords.length === 1 || (bar.chords.length === 2 && bar.chords[1].beat === split);

/** The chords of a bar as text, to tell a vamp (bars repeating the same chords) from changes. */
const chordText = (bar: TimelineBar | undefined) => (bar ? bar.chords.map((c) => `${c.beat}:${c.chord.symbol}`).join(" ") : "");

/**
 * A vamp bar repeats the chords of the bar before or after it (write a two-chord vamp out in every bar: "%"
 * carries only the last chord), with one chord or two split at `split`. Bars that change, like a bridge's, aren't.
 */
export function isVamp(music: TimelineBar[], i: number, split: number) {
  const own = chordText(music[i]);
  return splitBar(music[i], split) && (own === chordText(music[i - 1]) || own === chordText(music[i + 1]));
}

export interface OstinatoOptions {
  /** The beat the second chord falls on, and where the ostinato's second note plays (3 in 5/4: 3+2). */
  split: number;
  /** Where the root sits (A1 in Take Five). */
  home: number;
  /** In the solos, how often the last note steps into the next bar's root. */
  step: number;
}

/**
 * A bass ostinato on every bar of one chord or two split at `split`: the root on 1 held to the split, the second
 * chord's root (or the fifth) on the split and again on the last beat, which in the solos now and then steps into
 * the next bar's root. Bars split any other way are walked, each approach resolving by a half or whole step.
 * Modelled on the 1959 Brubeck record of the 5/4 standard (context/style-five.md).
 */
export function ostinato(options: OstinatoOptions = { split: 3, home: 33, step: 0.25 }): Part {
  return ({ kit, music, state, straight }) =>
    (m) => {
      const { events, place, human, random } = kit;
      const { bar, t, next, lift, solo, plan, i } = m;
      m.bassFrom = events.length;
      const firstChord = bar.chords[0] ?? chordAt(bar, 0);
      const second = bar.chords.find((c) => c.beat === options.split) ?? firstChord;
      if (splitBar(bar, options.split) && firstChord) {
        const root = state.planned ?? nearest(firstChord.chord.bass, options.home);
        const two = second !== firstChord;
        const four = two ? nearest(second!.chord.bass, root + 5) : nearest((firstChord.chord.root + 7) % 12, root + 5);
        events.push({ track: "bass", time: place(t, "bass"), duration: options.split - 0.15, velocity: human(0.84 * lift, 0.06), notes: [root] });
        events.push({ track: "bass", time: place(t + options.split, "bass"), duration: 0.9, velocity: human(0.8 * lift, 0.06), notes: [four] });
        // The next bar's root: home, unless it sits a step from the last beat's note, then the octave next to it.
        const nextBass = next?.chords[0]?.chord.bass;
        const step = nextBass === undefined ? 12 : Math.min((nextBass - four + 120) % 12, (four - nextBass + 120) % 12);
        state.planned = nextBass === undefined ? null : step <= 2 ? nearest(nextBass, four) : nearest(nextBass, options.home);
        // The last beat: the same note, or (in the solos, now and then) a step into the next bar's root.
        const target = state.planned ?? root;
        const last = !straight && solo && random() < options.step ? target + (target > four ? -1 : 1) : four;
        events.push({ track: "bass", time: place(t + options.split + 1, "bass"), duration: 0.85, velocity: human(0.74 * lift, 0.06), notes: [Math.max(BASS_LOW, Math.min(BASS_HIGH, last))] });
        state.bassNote = root;
        return;
      }
      // Each chord's first note and what it aims at, worked out once (as in swing.ts), so an approach always
      // resolves by a half or whole step.
      const lean = plan.register;
      const starts: number[] = [];
      bar.chords.forEach((c, k) => starts.push(k === 0 ? (state.planned ?? landing(c.chord.bass, state.bassNote, lean)) : landing(c.chord.bass, starts[k - 1], lean)));
      state.planned = next?.chords[0] ? landing(next.chords[0].chord.bass, starts.at(-1)!, next.final ? 0 : lean) : null;
      bar.chords.forEach((c, k) => {
        const target = k + 1 < bar.chords.length ? starts[k + 1] : state.planned;
        const following = chordAfter(music, i, c.beat, 2, 0.01);
        const line = phrygianLine(walk(c.chord, c.length, state.bassNote, target, random, lean, 0.55, { start: starts[k], next: following }), c.chord, following, target !== null);
        line.forEach((n, b) =>
          events.push({ track: "bass", time: place(t + c.beat + b, "bass"), duration: 0.8 + random() * 0.15, velocity: human((b === 0 ? 0.84 : 0.74) * lift + gauss(random) * 0.05, 0.06), notes: [n] }),
        );
        state.bassNote = line.at(-1)!;
      });
    };
}
