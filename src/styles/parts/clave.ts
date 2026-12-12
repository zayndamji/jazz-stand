import type { ParsedChord } from "../../chart/chords";
import { chordAt, type TimelineBar, type TimelineChord } from "../../engine/timeline";
import { PIANO_RANGE, type VoicingRange } from "../../engine/voicing";
import { otherPc, placeBass } from "./bossa";
import { BASS_HIGH, BASS_LOW, bassUnder, chordAfter, isFormEnd, marksSection, shifted, voiceClear } from "../context";
import { DAMPER, GrooveBook, grooveBar, holdLength, type CompHit, type Groove } from "../comping";
import { drumGain, gauss, pianoTouch } from "../feel";
import type { Moment, Part, Run } from "../parts";
import { shapeBars, steadyBars, weighted } from "../shape";
import type { DrumSound, NoteEvent } from "../types";

/**
 * The parts of Afro-Cuban Latin jazz on a 2-3 son clave over two bars (context/style-latin.md): the tumbao bass,
 * piano figures lined up with the clave (comping on the anticipations, now and then a montuno), the cáscara and
 * clave on the kit. Bars pair up from each section's first bar: the 2 side, then the 3 side.
 */

/** The clave side of a bar: 0 the 2 side, 1 the 3 side, counted from its section's first bar. */
export const claveSide = (bar: TimelineBar, i: number) => (bar.ref?.bar ?? i) % 2;

/** True when the bar before this one played in another style, so nothing in this one was anticipated. */
const afterOtherStyle = (prev: TimelineBar | undefined, bar: TimelineBar) => !prev || prev.countIn || (!!prev.style && !!bar.style && prev.style !== bar.style);

const nextFirstOf = (next: TimelineBar | undefined): TimelineChord | undefined => (next && !next.countIn ? chordAt(next, 0) : undefined);

/**
 * A Latin bar: its shape and the drum level, the clock, and the piano's register and level moving by phrase and
 * chorus (not bar to bar); with sparse comping (`Feel.comp`) the piano lays out for half the head's phrases.
 * Tells the parts `shift`, `pianoGain` and `layOut`.
 */
export function claveMoment() {
  return (run: Run) => {
    const { kit, music, straight, feel } = run;
    const sparse = feel?.comp === "sparse";
    const shapes = straight ? steadyBars(music) : shapeBars(music, kit.random, true);
    let layOut = false;
    let registerDrift = 0;
    let phraseDb = 0;
    let phraseSlope = 0;
    return (bar: TimelineBar, i: number): Moment => {
      const { random } = kit;
      const { intensity: lift, plan, shout, phraseEnd } = shapes[i];
      kit.drumLevel = drumGain(bar, plan);
      kit.clock.bar();
      const solo = plan.role === "solo" || plan.role === "peak";
      const intro = bar.ref?.part === "intro";
      const inPhrase = (bar.ref?.bar ?? i) % 4;
      const m: Moment = { bar, i, t: bar.startBeat, next: music[i + 1], prev: music[i - 1], lift, plan, inPhrase, phraseEnd, shout, solo, sw: 0.5 };
      if (bar.final) return m;
      if (!straight && inPhrase === 0) {
        if ((bar.ref?.bar ?? 0) % 8 === 0) registerDrift = weighted([{ weight: 0.6, value: -1 }, { weight: 1.3, value: 0 }, { weight: 1, value: 1 }, { weight: 0.5, value: 2 }], random, registerDrift);
        phraseDb = gauss(random) * 1.1;
        phraseSlope = weighted([{ weight: 0.4, value: 0 }, { weight: 0.35, value: 1 }, { weight: 0.25, value: -1 }], random);
        layOut = sparse && !solo && !intro && random() < 0.5;
      }
      m.shift = straight ? 0 : Math.max(-2, Math.min(6, plan.register + registerDrift));
      m.pianoGain = straight ? 1 : 10 ** ((phraseDb + phraseSlope * (inPhrase - 1.5) + gauss(random) * 1) / 20);
      m.layOut = layOut;
      return m;
    };
  };
}

type BassFigure = "tumbao" | "one";

/** A bass note that also counts as sounding under the bar's piano (`Moment.barBass`). */
const bassPlayer = (events: NoteEvent[], m: Moment) => {
  const barBass: NoteEvent[] = [];
  m.barBass = barBass;
  return (e: NoteEvent) => {
    events.push(e);
    barBass.push(e);
  };
};

/**
 * The tumbao, on the and of 2 and on 4, each held over: the and of 2 takes the fifth (or the root of a chord that
 * changes on 3), beat 4 the next bar's root, anticipated and tied over the bar line, so beat 1 isn't struck. A
 * section may play "1, and of 2, 4" instead (more often in the heads; always in the intro), beat 1 struck and beat
 * 4 a chord tone or a half step into a new root. A bar after another style strikes beat 1; a bar changing chord
 * on 2 or 4 plays each root on its beat.
 */
export function tumbao(): Part {
  return ({ kit, music, state, straight }) => {
    const { events, human, clock, random } = kit;
    const bassBook = new GrooveBook<BassFigure>(random, 0.6);
    let prevFigure: BassFigure = "one";
    return (m) => {
      const { bar, t, next, prev, i, lift, solo } = m;
      const play = bassPlayer(events, m);
      const intro = bar.ref?.part === "intro";
      const fresh = afterOtherStyle(prev, bar);
      const figure: BassFigure = straight
        ? "tumbao"
        : intro
          ? "one"
          : bassBook.grooveFor(bar.chorus, bar.label, () => weighted([{ weight: solo ? 0.25 : 0.55, value: "one" as BassFigure }, { weight: solo ? 0.75 : 0.45, value: "tumbao" as BassFigure }], random));
      const first = chordAt(bar, 0)!;
      const third = chordAt(bar, 2)!;
      const nextFirst = nextFirstOf(next);
      const busy = bar.chords.some((c) => c.attack && (Math.abs(c.beat - 1) < 0.01 || Math.abs(c.beat - 3) < 0.01));
      const level = 0.94 + 0.06 * lift;
      if (busy) {
        for (const c of bar.chords) {
          const n = (state.lastBass = placeBass(c.chord.bass, state.lastBass));
          play({ track: "bass", time: t + c.beat + clock.at("bass"), duration: Math.max(0.4, c.length - 0.1), velocity: human(0.8 * level, 0.1), notes: [n] });
        }
        return;
      }
      const strikeOne = figure === "one" || fresh || prevFigure === "one";
      const root = placeBass(first.chord.bass, state.lastBass);
      if (strikeOne) play({ track: "bass", time: t + clock.at("bass"), duration: 1.4, velocity: human(0.84 * level, 0.1), notes: [root] });
      const changes3 = third.chord.symbol !== first.chord.symbol;
      const and2 = changes3 ? placeBass(third.chord.bass, root) : placeBass(otherPc(first.chord, chordAfter(music, i, 0)), root, null, null, root);
      const target = nextFirst?.chord.bass ?? third.chord.bass;
      const newRoot = target !== third.chord.bass;
      let four: number;
      const anticipates = figure === "tumbao" && !!nextFirst && !next?.final;
      if (anticipates) four = placeBass(target, and2);
      else if (newRoot && nextFirst) {
        const goal = placeBass(target, and2);
        const step = random() < 0.5 ? -1 : 1;
        four = goal + step >= BASS_LOW && goal + step <= BASS_HIGH ? goal + step : goal - step;
      } else four = placeBass(third.chord.bass, and2, null, null, and2);
      state.lastBass = four;
      const tie = anticipates && next && !next.final ? 2.45 : 0.9;
      play({ track: "bass", time: t + 1.5 + clock.at("bass"), duration: 1.42, velocity: human((figure === "one" ? 0.72 : 0.78) * level, 0.1), notes: [and2] });
      play({ track: "bass", time: t + 3 + clock.at("bass"), duration: tie, velocity: human((figure === "one" ? 0.66 : 0.84) * level, 0.1), notes: [four] });
      prevFigure = anticipates ? "tumbao" : "one";
    };
  };
}

/** A piano figure, two bars (the 2 side, then the 3 side); a montuno's notes are short and alternate an octave and a chord. */
export type ClaveGroove = Groove & { montuno: boolean };

/**
 * The montuno's octave: a chord tone (the 3rd, 5th or root, as a montuno doubles them, never a 9th or 13th)
 * near the voicing's top, doubled an octave down, with another of them inside, nearest a fourth under the top.
 */
function octaveShape(voicing: number[], chord: ParsedChord): number[] {
  const tones = chord.intervals.filter((iv) => [0, 3, 4, 6, 7, 8].includes(iv % 12)).map((iv) => (chord.root + iv) % 12);
  const high = voicing.at(-1)!;
  let top = high;
  while (!tones.includes(((top % 12) + 12) % 12) && top > high - 12) top--;
  const inner: number[] = [];
  for (let n = top - 11; n < top; n++) if (tones.includes(n % 12)) inner.push(n);
  const mid = inner.reduce<number | null>((best, n) => (best === null || Math.abs(n - (top - 5)) < Math.abs(best - (top - 5)) ? n : best), null);
  return mid === null ? [top - 12, top] : [top - 12, mid, top];
}

export interface ClavePianoOptions {
  /** The figures; the first is the straight feel's. */
  grooves: ClaveGroove[];
  /** The intro's figure (an index into `grooves`). */
  intro: number;
  /** Where a varied comping bar may add a hit. */
  adds: { slot: number; weight: number }[];
  /** A montuno's level under the comping's, so it stays behind the soloist. */
  montunoLevel: number;
  /** How often a montuno is picked against a comping figure, in the head, the solos and the peak (0.12, 0.2, 0.5). */
  montuno?: { head: number; solo: number; peak: number };
}

/**
 * The section's figure, lined up with the clave: comping figures varied a little bar to bar (comping.ts), a montuno
 * kept as it is and voiced up a fourth. Montunos are picked rarely (more at the peak). Every and takes the chord of
 * the beat after it, the and of 4 the next bar's (not into the final hit); chords held to about the next hit, clear
 * of the bass sounding under them.
 */
export function clavePiano(o: ClavePianoOptions): Part {
  return ({ kit, music, state, straight }) => {
    const { events, human, clock, random } = kit;
    const pianoBook = new GrooveBook<ClaveGroove>(random, 0.5);
    return (m) => {
      const { bar, t, next, prev, i, lift, solo, plan } = m;
      const side = claveSide(bar, i);
      const head = !solo;
      const intro = bar.ref?.part === "intro";
      const fresh = afterOtherStyle(prev, bar);
      const nextFirst = nextFirstOf(next);
      const barBass = (m.barBass as NoteEvent[] | undefined) ?? [];
      const under = (beat: number, length: number) => bassUnder(barBass, t + beat - 0.05, t + beat + length);
      const groove = straight
        ? o.grooves[0]
        : intro
          ? o.grooves[o.intro]
          : pianoBook.grooveFor(bar.chorus, bar.label, (avoid) =>
              weighted(o.grooves.map((f) => ({ weight: f.weight * (f.montuno ? (plan.role === "peak" ? (o.montuno?.peak ?? 0.5) : solo ? (o.montuno?.solo ?? 0.2) : (o.montuno?.head ?? 0.12)) : 1) * plan.density ** (f.montuno ? 2 : 0), value: f })), random, avoid),
            );
      const settled = straight || head;
      const chances = straight ? { first: 0, middle: 0, last: 0 } : settled ? { first: 0.04, middle: 0.1, last: 0.25 } : { first: 0.06, middle: 0.18, last: 0.35 };
      const hits = m.layOut
        ? []
        : groove.montuno
          ? groove.bars[side].map((h) => [...h] as CompHit)
          : grooveBar(groove, side, random, chances, { adds: o.adds, busier: plan.density, length: 0.6, velocity: 0.44 });
      const range: VoicingRange = shifted(PIANO_RANGE, (m.shift as number) + (groove.montuno ? 4 : 0));
      let pushes = false;
      hits.forEach(([slot, length, velocity], h) => {
        if (state.pushedIn && slot === 0 && !fresh) return;
        const beat = slot / 2;
        const into = slot === 7 && nextFirst && !next?.final;
        if (slot === 7 && next?.final) return;
        const slotChord = into ? nextFirst! : chordAt(bar, slot % 2 ? (slot + 1) / 2 : beat);
        if (!slotChord) return;
        const after = into ? chordAfter(music, i + 1, 0) : chordAfter(music, i, slot % 2 ? (slot + 1) / 2 : beat);
        if (into) pushes = true;
        const nextHit = hits[h + 1]?.[0];
        const gap = (nextHit === undefined ? 8.5 : nextHit) / 2 - beat;
        const change = into ? 4.5 + (next!.chords.find((c) => c.attack && c.beat > 0.01)?.beat ?? 4) : (bar.chords.find((c) => c.attack && c.beat > beat + 0.51)?.beat ?? (nextFirst && nextFirst.chord.symbol !== slotChord.chord.symbol ? 4 : 4.5));
        const duration = groove.montuno ? length : Math.max(0.35, Math.min(holdLength(length, gap, head ? 0.9 : 0.82), change - beat - 0.08));
        const voicing = voiceClear(slotChord.chord, state.piano, range, after, under(beat, duration));
        state.piano = voicing;
        const notes = groove.montuno ? (h % 2 === 0 ? octaveShape(voicing, slotChord.chord) : voicing.slice(0, -1)) : voicing;
        events.push({
          track: "piano",
          time: t + beat + clock.at("piano"),
          duration,
          velocity: human(velocity * lift * (m.pianoGain as number) * (groove.montuno ? o.montunoLevel : 1), 0.1),
          notes,
          ...pianoTouch(notes, random),
          ...(duration < 1.2 ? { release: DAMPER } : {}),
        });
      });
      state.pushedIn = pushes;
    };
  };
}

export interface ClaveDrumsOptions {
  /** The cáscara, [eighth slot, velocity] per side. */
  cascara: [number, number][][];
  /** The clave's eighth slots per side. */
  clave: number[][];
  /** The conga's tumbao on the left hand. */
  conga: [number, DrumSound, number][];
  /** The kick with the bass. */
  kick: [number, number][];
  /** The pattern on the bell in every chorus (a mambo's cowbell), not the ride in the heads. */
  bellAlways?: boolean;
  /** What plays the bell's pattern (the ride's bell unless given: a mambo's cowbell). */
  bellSound?: DrumSound;
}

/** Whether a solo chorus plays the cáscara on the bell (most do), the same through the chorus. */
const bellFor = (chorus: number) => (chorus * 7919) % 10 < 7;

/**
 * The cáscara on the ride (heads) or its bell (solos, the peak), the clave on the cross-stick (or in some solo
 * sections the conga's tumbao), the kick with the bass, the hi-hat foot on 2 and 4. Fills into sections (into
 * another style always, with a kick set-up on the and of 4), a sixteenth roll into the form's top, and a crash with
 * the kick on a new section.
 */
export function claveDrums(o: ClaveDrumsOptions): Part {
  return ({ kit, straight }) => {
    const { drum, random } = kit;
    const handBook = new GrooveBook<"clave" | "conga">(random, 0.5);
    return (m) => {
      const { bar, t, next, prev, i, lift, solo, plan, shout, phraseEnd } = m;
      const side = claveSide(bar, i);
      const head = !solo;
      const intro = bar.ref?.part === "intro";
      const formEnd = isFormEnd(bar, next) && !!next && !next.final;
      const switching = !!next && !!bar.style && !!next.style && next.style !== bar.style && !next.final;
      const fill = (marksSection(bar, next) || switching) && !next?.final && (formEnd || switching || (!straight && random() < (shout ? 0.9 : solo ? 0.6 : 0.45)));
      const bigFill = formEnd && (straight || random() < 0.6) ? (random() < 0.5 ? "two" : "one") : null;
      const stopAt = bigFill === "two" ? 4 : bigFill === "one" ? 6 : fill ? 7 : 8;
      const bell = o.bellAlways || (!straight && (plan.role === "peak" || (solo && bellFor(bar.chorus))));
      for (const [slot, v] of o.cascara[side]) if (slot < stopAt) drum(t + slot / 2, bell ? (o.bellSound ?? "bell") : "ride", v * lift * (bell ? 0.9 : 1), 0.14);
      const hand = straight || head ? "clave" : handBook.grooveFor(bar.chorus, bar.label, () => (random() < 0.55 ? "clave" : "conga"));
      if (hand === "clave") for (const slot of o.clave[side]) if (slot < stopAt) drum(t + slot / 2, "rim", 0.5 * lift);
      if (hand === "conga") for (const [slot, sound, v] of o.conga) if (slot < stopAt) drum(t + slot / 2, sound, v * lift);
      for (const [slot, v] of o.kick) if (slot < Math.max(stopAt, 7)) drum(t + slot / 2, "kick", v * lift);
      [1, 3].forEach((b) => drum(t + b, "pedal", 0.36));
      const fromOther = !!prev && !!prev.style && !!bar.style && prev.style !== bar.style;
      if (fromOther || (prev && marksSection(prev, bar) && !intro && (isFormEnd(prev, bar) || (!straight && random() < (solo ? 0.45 : 0.25))))) {
        drum(t, "crash", fromOther || isFormEnd(prev!, bar) ? 0.6 : 0.48, 0.05);
        drum(t, "kick", 0.55 * lift);
      }
      if (bigFill === "two") {
        const sounds: DrumSound[] = ["snare", "snare", "snare", "snare", "tomHigh", "tomHigh", "tomLow", "tomLow"];
        sounds.forEach((sd, k) => drum(t + 2 + k * 0.25, sd, 0.26 + k * 0.035));
      } else if (bigFill === "one") {
        const sounds: DrumSound[] = random() < 0.5 ? ["snare", "tomHigh", "tomLow", "tomLow"] : ["tomHigh", "tomHigh", "tomLow", "snare"];
        sounds.forEach((sd, k) => drum(t + 3 + k * 0.25, sd, 0.3 + k * 0.05));
      } else if (fill) {
        if (random() < 0.6) [3.5, 3.75].forEach((b, k) => drum(t + b, k ? "tomLow" : "tomHigh", 0.32 + k * 0.04));
        else [3.5, 3.75].forEach((b, k) => drum(t + b, "snare", 0.26 + k * 0.06));
      } else if (!straight && phraseEnd && solo && random() < 0.3) {
        drum(t + 3.5, "tomLow", 0.28);
      }
      if (switching) drum(t + 3.5, "kick", 0.46);
    };
  };
}

/** The last bar: each chord on its beat, the last held like a fermata, with a crash. */
export function claveEnding(): Part {
  return ({ kit, state }) =>
    (m) => {
      const { bar, t } = m;
      const { events, random, drum } = kit;
      const play = bassPlayer(events, m);
      bar.chords.forEach((c, k) => {
        const last = k === bar.chords.length - 1;
        const n = (state.lastBass = placeBass(c.chord.bass, state.lastBass));
        play({ track: "bass", time: t + c.beat, duration: last ? 3.5 : c.length - 0.1, velocity: last ? 0.85 : 0.8, notes: [n] });
        const after = last ? null : bar.chords[k + 1].chord;
        const notes = voiceClear(c.chord, state.piano, PIANO_RANGE, after, n);
        state.piano = notes;
        events.push({ track: "piano", time: t + c.beat, duration: last ? 4 : c.length - 0.1, velocity: last ? 0.52 : 0.46, notes, ...pianoTouch(notes, random, true) });
        drum(t + c.beat, "kick", last ? 0.8 : 0.6);
        if (last) drum(t + c.beat, "crash", 0.6, 0);
      });
    };
}
