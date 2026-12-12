import type { ParsedChord } from "../../chart/chords";
import { chordAt, type TimelineBar } from "../../engine/timeline";
import { SWING_RANGE, VOICING_LOW } from "../../engine/voicing";
import { placeBass } from "../bossa";
import { BASS_HIGH, BASS_LOW, bassOnsets, bassStruck, chordAfter, isFormEnd, marksSection, moveOn, shifted, type VoicingContext } from "../context";
import { DAMPER } from "../comping";
import { drumTalk, pianoTouch } from "../feel";
import type { Part } from "../parts";
import { weighted } from "../shape";
import type { DrumSound } from "../types";
import { voiceFor } from "../waltz";

/**
 * The parts of a straight-eighth 3/4 that lilts two against three over two-bar pairs, as on Yusef Lateef's
 * "Love Theme from Spartacus" (context/style-latin-waltz.md). Bars pair up from each section's first bar;
 * eighth slots are 0 to 5. What the bass plays (its figure) the kick follows, through the bar's moment.
 */

const BAR = 3;

/** The bar's place in its pair, counted from its section's first bar: 0 the first bar, 1 the second. */
export const pairOf = (bar: TimelineBar, i: number) => (bar.ref?.bar ?? i) % 2;

/** The ostinato plays in the solos and the intro (the record's intro already has it); the head is lighter. */
const grooving = (bar: TimelineBar, solo: boolean, straight: boolean) => straight || solo || bar.ref?.part === "intro";

export type LiltFigure = "one-three" | "push";
/** [eighth slot, velocity] per bar of the pair. */
export type PairHits = [number, number][][];
/** [eighth slot, drum, velocity]. */
export type DrumHit = [number, DrumSound, number];

/**
 * Roots in one octave around `home`. The first bar of a pair plays 1 and 3; the second 1, the and of 2 and the and
 * of 3, which anticipates the next bar's root (now and then a step under it). The head plays the second figure in
 * most pairs, not all. A chord on beat 3 takes beat 3; three chords, or one on beat 2, each take their beat.
 * Tells the drums its `figure` and whether the bar was `odd`; remembers the chord sounding (`state.held`).
 */
export function liltBass(options: { home: number }): Part {
  const HOME = options.home;
  return ({ kit, state, straight }) =>
    (m) => {
      const { events, place, human, random } = kit;
      const { bar, t, next, lift, solo, i } = m;
      const pair = pairOf(bar, i);
      const groove = grooving(bar, solo, straight);
      m.bassFrom = events.length;
      const bass = (beat: number, note: number, length: number, velocity: number) =>
        events.push({ track: "bass", time: place(t + beat, "bass"), duration: length, velocity: human(velocity * (0.94 + 0.06 * lift), 0.08), notes: [note] });
      const nextFirst = next && !next.final ? chordAt(next, 0) : undefined;
      const onThree = bar.chords.find((c) => c.attack && Math.abs(c.beat - 2) < 0.01);
      const odd = bar.chords.some((c) => c.attack && c.beat > 0.01 && Math.abs(c.beat - 2) > 0.01);
      let figure: LiltFigure = pair === 1 ? "push" : "one-three";
      if (!groove && pair === 1 && random() < 0.3) figure = "one-three";
      m.figure = figure;
      m.odd = odd;
      const held = state.held as ParsedChord | null;
      if (odd) {
        for (const c of bar.chords) bass(c.beat, (state.lastBass = placeBass(c.chord.bass, state.lastBass, null, HOME)), Math.max(0.45, c.length - 0.1), c.beat ? 0.76 : 0.84);
      } else {
        const one = chordAt(bar, 0)?.chord ?? held ?? bar.chords[0]?.chord;
        if (!one) {
          m.stop = true;
          return;
        }
        const root = (state.lastBass = placeBass(one.bass, state.lastBass, null, HOME));
        const three = onThree ? placeBass(onThree.chord.bass, root, null, HOME) : root;
        const into = () => {
          if (!nextFirst) return root;
          const goal = placeBass(nextFirst.chord.bass, three, null, HOME);
          const step = straight ? 0 : weighted([{ weight: 0.82, value: 0 }, { weight: 0.12, value: -2 }, { weight: 0.06, value: -1 }], random);
          return goal + step >= BASS_LOW && goal + step <= BASS_HIGH ? goal + step : goal;
        };
        if (figure === "push") {
          bass(0, root, 1.4, 0.84);
          bass(1.5, onThree ? three : root, 0.95, 0.74);
          const n = into();
          bass(2.5, n, 0.45, 0.72);
          state.lastBass = n;
        } else {
          const approach = !straight && !!nextFirst && random() < (groove ? 0.15 : 0.1);
          bass(0, root, 1.9, 0.84);
          bass(2, three, approach ? 0.45 : 0.9, 0.72);
          state.lastBass = three;
          if (approach) bass(2.5, (state.lastBass = into()), 0.45, 0.66);
        }
      }
      state.held = bar.chords.at(-1)?.chord ?? held;
    };
}

/**
 * The piano: in the groove (solos, intro) the ostinato on the and of 1 and beat 3, the chord held between, now and
 * then held longer, with an added hit, or pushing into a changing next bar; in the head, held chords on 1 (or the
 * and of 1) with a softer hit later in most bars. In the solos it strolls for about a third of the four-bar
 * phrases. Quartal voicings on the modal chords (waltz.ts `voiceFor`), never more than three hits on one shape.
 */
export function liltPiano(options: { home: number }): Part {
  const HOME = options.home;
  return ({ kit, music, state, straight }) => {
    const { events, place, human, random } = kit;
    let stroll = false;
    let ringing = 40;
    return (m) => {
      const { bar, t, next, lift, solo, plan, inPhrase, i } = m;
      const pair = pairOf(bar, i);
      const groove = grooving(bar, solo, straight);
      const held = state.held as ParsedChord | null;
      const nextFirst = next && !next.final ? chordAt(next, 0) : undefined;
      const bassHere = bassOnsets(events.slice(m.bassFrom ?? events.length), t);
      const bassAt = (beat: number) => bassStruck(bassHere, beat, 0.1, ringing);
      ringing = bassHere.at(-1)?.[1] ?? ringing;

      if (!straight && solo && inPhrase === 0) stroll = plan.role !== "peak" && random() < 0.3;
      if (!solo) stroll = false;
      const range = shifted(SWING_RANGE, straight ? 0 : Math.max(-2, Math.min(5, plan.register)), VOICING_LOW);
      const changes = !!nextFirst && nextFirst.attack && nextFirst.chord !== bar.chords.at(-1)?.chord;
      let cell: [number, number, number][];
      if (groove) {
        cell = [[1, 1.4, 0.44], [4, 0.9, 0.4]];
        if (!straight) {
          if (random() < 0.1) cell = [[1, 2.4, 0.44]];
          else if (random() < 0.12) cell.splice(1, 0, [2, 0.45, 0.37]);
          if (pair === 1 && changes && random() < 0.25) cell[cell.length - 1] = [5, 1, 0.44];
        }
      } else {
        const start = pair === 0 && random() < 0.4 ? 1 : 0;
        cell = [[start, 2.6, 0.41]];
        if (random() < 0.6) cell.push(changes && random() < 0.4 ? [5, 1, 0.39] : [weighted([{ weight: start ? 0 : 0.6, value: 2 }, { weight: 1, value: 3 }, { weight: 1, value: 4 }], random), 1, 0.36]);
      }
      if (stroll) cell = [];
      let pushes = false;
      cell.forEach(([slot, length, velocity], h) => {
        const beat = slot / 2;
        if (state.pushedIn && beat < 0.5) return;
        const ahead = slot === 5 && changes;
        const found = ahead ? nextFirst! : chordAt(bar, beat);
        const c = found ?? (held ? { chord: held, beat: 0, length: BAR, attack: false } : undefined);
        if (!c) return;
        const context: VoicingContext = ahead ? { next: chordAfter(music, i + 1, 0, 2, 0.01), bass: placeBass(c.chord.bass, state.lastBass, null, HOME) } : { next: chordAfter(music, i, beat, 2, 0.01), bass: bassAt(beat) };
        const last = state.piano;
        const runs = state.runs as number;
        const voiced = voiceFor(c.chord, last, range, context);
        const repeat = !!last && voiced.join() === last.join();
        const notes = moveOn(voiced, last, repeat && (runs >= 3 || (!straight && runs >= 2 && random() < 0.4)), (from) => voiceFor(c.chord, from, range, context));
        state.piano = notes;
        state.runs = last && notes.join() === last.join() ? runs + 1 : 1;
        const change = ahead ? BAR + nextFirst!.length : (bar.chords.find((x) => x.attack && x.beat > beat + 0.01)?.beat ?? (changes ? BAR : BAR + 1));
        const nextHit = cell[h + 1] ? cell[h + 1][0] / 2 : BAR + 0.5;
        const duration = Math.max(0.3, Math.min(length, nextHit - beat - 0.05, change - beat - 0.05));
        events.push({
          track: "piano",
          time: place(t + beat, "piano"),
          duration,
          velocity: human(velocity * lift, 0.1),
          notes,
          ...pianoTouch(notes, random, !groove && duration >= 1.5),
          ...(duration < 1.2 ? { release: DAMPER } : {}),
        });
        if (ahead) pushes = true;
      });
      state.pushedIn = pushes;
    };
  };
}

export interface LiltDrumsOptions {
  /** The ride per bar of the pair in the solos, a busier one for a building chorus, and the head's lighter one. */
  ride: { solo: PairHits; eighths: PairHits; head: PairHits };
  /** The cross-stick's answers in the groove and in the head. */
  stick: { groove: PairHits; head: PairHits };
  /** Fills: small on the last beat, medium over the last two, big over the bar. */
  fills: { small: DrumHit[][]; medium: DrumHit[][]; big: DrumHit[][] };
  /** Comping figures in the drummer's spells (feel.ts `drumTalk`). */
  talk: DrumHit[][];
}

/**
 * The drums: the ride's two-bar figure (one picked per chorus in the solos, busier at the peak; the head's beats),
 * weak strokes now and then dropped, the cross-stick answering, the hi-hat foot on the dotted quarters, the kick
 * with the bass (softly on 1, and with the push), fills into sections and the form's top, crashes into some
 * sections, and in the solos the left hand talking in spells.
 */
export function liltDrums(o: LiltDrumsOptions): Part {
  return ({ kit, straight }) => {
    const { drum, random } = kit;
    const talk = drumTalk(random);
    let lastFill: DrumHit[] | undefined;
    const rides = new Map<number, PairHits>();
    const rideFor = (chorus: number, peak: boolean) => {
      if (!rides.has(chorus)) rides.set(chorus, weighted([{ weight: 0.7, value: o.ride.solo }, { weight: peak ? 0.45 : 0.2, value: o.ride.eighths }], random));
      return rides.get(chorus)!;
    };
    return (m) => {
      const { bar, t, next, prev, lift, solo, plan, phraseEnd, shout, i } = m;
      const pair = pairOf(bar, i);
      const intro = bar.ref?.part === "intro";
      const groove = grooving(bar, solo, straight);
      const formEnd = isFormEnd(bar, next) && !!next;
      const sectionEnd = marksSection(bar, next) && !next?.final;
      const pick = (list: DrumHit[][]) => (lastFill = weighted(list.map((x) => ({ weight: 1, value: x })), random, lastFill));
      let fill: DrumHit[] | null = null;
      if (straight) fill = formEnd ? o.fills.small[0] : null;
      else if (formEnd) fill = pick(solo && random() < 0.4 ? o.fills.medium : o.fills.big);
      else if (sectionEnd) fill = random() < (shout ? 0.9 : solo ? 0.6 : 0.4) ? pick(o.fills.medium) : random() < 0.5 ? pick(o.fills.small) : null;
      else if (phraseEnd && random() < (solo ? 0.25 : 0.12)) fill = pick(o.fills.small);
      const stopAt = fill ? Math.min(...fill.map(([slot]) => slot)) : 6;

      let crash = 0;
      if (prev && !intro && marksSection(prev, bar)) crash = isFormEnd(prev, bar) ? 0.6 : !straight && random() < (solo ? 0.45 : 0.25) ? 0.48 : 0;
      if (crash) {
        drum(t, "crash", crash, 0.05);
        drum(t, "kick", crash * 0.75);
      }
      const level = (plan.role === "peak" ? 1.06 : solo ? 1 : 0.94) * lift;
      const ride = straight || solo ? (straight ? o.ride.solo : rideFor(bar.chorus, plan.role === "peak")) : o.ride.head;
      for (const [slot, v] of ride[pair]) {
        if (slot >= stopAt || (crash && slot === 0)) continue;
        if (!straight && v < 0.45 && random() < 0.12) continue;
        drum(t + slot / 2, "ride", v * level, 0.12);
      }
      for (const [slot, v] of (straight || groove ? o.stick.groove : o.stick.head)[pair]) if (slot < stopAt) drum(t + slot / 2, "rim", v * level, 0.08);
      for (const slot of [0, 3]) drum(t + slot / 2, "pedal", 0.3, 0.06);
      if (!crash) drum(t, "kick", (solo ? 0.2 : 0.15) * lift, 0.06);
      if (m.figure === "push" && !m.odd) for (const slot of [3, 5]) if (slot < stopAt) drum(t + slot / 2, "kick", (solo ? 0.24 : 0.17) * lift, 0.06);
      if (fill) for (const [slot, sound, v] of fill) drum(t + slot / 2, sound, v * (0.9 + 0.2 * (lift - 0.9)));
      else if (!straight && solo) {
        const n = talk(bar.ref?.bar ?? i, 0.85 * plan.density * lift);
        for (let k = 0; k < n; k++) for (const [slot, sound, v] of o.talk[Math.floor(random() * o.talk.length)]) drum(t + slot / 2, sound, v * lift);
      }
    };
  };
}

/** The last bar: each chord on its beat, the last held like a fermata with a crash; quartal voicings, the bass placed near `home`. */
export function liltEnding(options: { home: number }): Part {
  return ({ kit, state }) =>
    ({ bar, t }) => {
      const { events, place, random, drum } = kit;
      bar.chords.forEach((c, k) => {
        const end = k === bar.chords.length - 1;
        const at = t + c.beat;
        const low = (state.lastBass = placeBass(c.chord.bass, state.lastBass, null, options.home));
        const range = shifted(SWING_RANGE, 0, VOICING_LOW);
        const context = { next: bar.chords[k + 1]?.chord ?? null, bass: low };
        const voiced = voiceFor(c.chord, state.piano, range, context);
        const notes = moveOn(voiced, state.piano, (state.runs as number) >= 3, (from) => voiceFor(c.chord, from, range, context));
        state.piano = notes;
        events.push({ track: "piano", time: place(at, "piano"), duration: end ? 5 : c.length - 0.05, velocity: end ? 0.55 : 0.5, notes, ...pianoTouch(notes, random, end) });
        events.push({ track: "bass", time: at, duration: end ? 4.5 : c.length - 0.05, velocity: 0.85, notes: [low] });
        drum(at, "kick", end ? 0.7 : 0.4);
        if (end) drum(at, "crash", 0.58, 0);
      });
    };
}
