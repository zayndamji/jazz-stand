import type { ParsedChord } from "../../chart/chords";
import { chordAt, type TimelineBar } from "../../engine/timeline";
import { GUITAR_RANGE, PIANO_RANGE, SWING_RANGE, voiceChord, type VoicingRange } from "../../engine/voicing";
import { BASS_HIGH, BASS_LOW, bassUnder, chordAfter, isFormEnd, marksSection, shifted, voiceClear } from "../context";
import { DAMPER, GrooveBook, grooveBar, holdLength, type CompHit, type Groove } from "../comping";
import { pianoTouch } from "../feel";
import type { Moment, Part } from "../parts";
import { weighted } from "../shape";
import type { DrumSound, NoteEvent } from "../types";
import { placeBass } from "./bossa";
import { voiceFor } from "./waltz";

/**
 * Parts that play written patterns: a bass figure, a comping groove, a drum groove, each given as a table. A new
 * style picks a moment (swung or straight eighths) and fills these three with its rhythms, so it needs no code of
 * its own (src/styles/recipes/). Each keeps a pattern per section through a chorus (comping.ts `GrooveBook`), as
 * players settle on one, and varies it a little from bar to bar; the drums fill into phrases, sections and the top
 * of the form, and everything follows the chorus arc (shape.ts) and the chart's density.
 *
 * Times are beats from the bar's start. A beat with a half (1.5) is an offbeat eighth, swung with the bar's
 * swing ratio when the pattern says so; quarters of a beat are straight sixteenths.
 */

/** A beat in the bar, its offbeat eighth moved to the bar's swing when `swung`. */
const at = (beat: number, sw: number, swung: boolean) => (swung && Math.abs((beat % 1) - 0.5) < 0.01 ? Math.floor(beat) + sw : beat);

/** Two-bar figures pair up from each section's first bar. */
const pairOf = (bar: TimelineBar, i: number) => (bar.ref?.bar ?? i) % 2;

/**
 * A bass note named by its role: "R" the chord's bass note, "3" "5" "6" "b7" the chord's tones (the 5th flat on a
 * half-diminished chord, the 7th as the chord has it), "8" the root an octave up, "N" the next chord's root (an
 * anticipation), "A" a half step into the next chord's root, "D" a dead (muted) note on the last pitch.
 */
export type Degree = "R" | "3" | "5" | "6" | "b7" | "8" | "N" | "A" | "D";
/** [beat, degree, length in beats, velocity]. */
export type BassHit = [beat: number, degree: Degree, length: number, velocity: number];
/** A bass figure: one bar, or two that alternate. */
export interface BassFigure {
  weight: number;
  bars: BassHit[][];
}

export interface PatternBassOptions {
  figures: BassFigure[];
  /** Where the line leans (A#1 by default, the bossa's home). */
  home?: number;
  /** Offbeat eighths swung. */
  swung?: boolean;
  /** How often a section keeps its figure into the next chorus (0.6). */
  keep?: number;
}

const has = (c: ParsedChord, n: string) => c.intervalNames.includes(n);
/** Half steps above the root of a degree in this chord. */
function interval(c: ParsedChord, d: Degree): number {
  if (d === "3") return has(c, "3m") ? 3 : has(c, "3M") ? 4 : 5;
  if (d === "5") return has(c, "5d") ? 6 : has(c, "5A") ? 8 : 7;
  if (d === "6") return 9;
  if (d === "b7") return has(c, "7M") ? 11 : has(c, "7m") ? 10 : has(c, "7d") ? 9 : 10;
  return 0;
}

/**
 * A bass that plays written figures: the section's figure (one per section through the chorus), each hit's note
 * by its role on the chord sounding then, placed near the last note (within an octave, leaning toward `home`). A
 * chord that starts where no hit falls gets its root on its beat. Tells the comping the bass under it (`barBass`).
 */
export function patternBass(o: PatternBassOptions): Part {
  const home = o.home ?? 34;
  return ({ kit }) => {
    const { events, human, place, random } = kit;
    const book = new GrooveBook<BassFigure>(random, o.keep ?? 0.6);
    let last = home;
    return (m) => {
      const { bar, t, next, i, lift, sw } = m;
      m.bassFrom = events.length;
      const barBass: NoteEvent[] = [];
      m.barBass = barBass;
      const figure = book.grooveFor(bar.chorus, bar.label, (avoid) => weighted(o.figures.map((f) => ({ weight: f.weight, value: f })), random, avoid));
      const hits = [...figure.bars[pairOf(bar, i) % figure.bars.length]];
      for (const c of bar.chords) if (c.attack && c.beat > 0 && !hits.some(([b]) => Math.abs(b - c.beat) < 0.3)) hits.push([c.beat, "R", Math.min(1, c.length) - 0.1, 0.78]);
      hits.sort((a, b) => a[0] - b[0]);
      hits.forEach(([beat, degree, length, velocity], h) => {
        const slot = chordAt(bar, beat);
        if (!slot) return;
        const nextRoot = (bar.chords.find((c) => c.attack && c.beat > beat + 0.01) ?? (next && !next.final ? chordAt(next, 0) : undefined))?.chord.bass;
        let note: number;
        if (degree === "D") note = last;
        else if (degree === "N" || degree === "A") {
          const goal = placeBass(nextRoot ?? slot.chord.bass, last, null, home);
          note = degree === "N" ? goal : goal + (goal - 1 >= BASS_LOW && (goal > last || goal + 1 > BASS_HIGH) ? -1 : 1);
        } else {
          const root = placeBass(slot.chord.bass, last, null, home);
          if (degree === "R") note = root;
          else if (degree === "8") note = root + 12 <= BASS_HIGH ? root + 12 : root;
          else note = placeBass((slot.chord.root + interval(slot.chord, degree)) % 12, last, null, home);
        }
        const time = place(t + at(beat, sw, !!o.swung), "bass");
        const end = hits[h + 1] ? at(hits[h + 1][0], sw, !!o.swung) : beat + length + 1;
        const e: NoteEvent = { track: "bass", time, duration: Math.max(0.12, Math.min(length, end - at(beat, sw, !!o.swung) - 0.04)), velocity: human(velocity * (degree === "D" ? 0.6 : 1) * (0.94 + 0.06 * lift), 0.08), notes: [note] };
        events.push(e);
        barBass.push(e);
        last = note;
      });
    };
  };
}

export type CompVoicing = "rootless" | "open" | "quartal" | "guitar";

export interface PatternCompOptions {
  /** The track it plays on (piano unless given; "guitar" for a rhythm guitar or a skank). */
  track?: "piano" | "guitar";
  /** Two-bar grooves as [slot, length, velocity] (comping.ts); the first is the straight feel's. */
  grooves: Groove[];
  /** Beats in the bar (4). */
  beats?: number;
  /** Slots per beat: 2 eighths (default) or 4 sixteenths. */
  grid?: 2 | 4;
  /** Offbeat eighths swung (eighth grid only). */
  swung?: boolean;
  /** Where a varied bar may add a hit. */
  adds?: { slot: number; weight: number }[];
  /** "rootless" (swing's shapes), "open" (clear of the bass), "quartal" (fourths on modal chords), "guitar" (a guitar's register). */
  voicing?: CompVoicing;
  /** Half steps the register sits above the default. */
  register?: number;
  /** How much of the room to the next hit a chord holds (0.85). */
  legato?: number;
  /** A hit on the bar's last slot takes the next bar's chord when it changes. */
  push?: boolean;
}

/**
 * Comping that plays written grooves: the section's two-bar groove, A B A B through the phrase, varied a little
 * (more in the solos), every hit on the chord sounding then (or the next bar's, pushed on the last slot), held
 * until about the next hit and never past a change, voiced clear of the bass under it.
 */
export function patternComp(o: PatternCompOptions): Part {
  const grid = o.grid ?? 2;
  const beats = o.beats ?? 4;
  const slots = beats * grid;
  const track = o.track ?? "piano";
  return ({ kit, music, state, straight }) => {
    const { events, human, place, random } = kit;
    const book = new GrooveBook(random, 0.5);
    let voicing: number[] | null = null;
    const base: VoicingRange = o.voicing === "guitar" ? GUITAR_RANGE : o.voicing === "rootless" ? SWING_RANGE : PIANO_RANGE;
    return (m) => {
      const { bar, t, next, i, lift, plan, inPhrase, sw, solo } = m;
      const barBass = (m.barBass as NoteEvent[] | undefined) ?? events.slice(m.bassFrom ?? events.length).filter((e) => e.track === "bass");
      const beatOf = (slot: number) => (grid === 4 ? slot / 4 : at(slot / 2, sw, !!o.swung));
      const per = beats / 2;
      const groove = straight ? o.grooves[0] : book.grooveFor(bar.chorus, bar.label, (avoid) => weighted(o.grooves.map((g) => ({ weight: g.weight, value: g })), random, avoid));
      const chances = straight ? { first: 0, middle: 0, last: 0 } : solo ? { first: 0.08, middle: 0.22, last: 0.4 } : { first: 0.04, middle: 0.12, last: 0.3 };
      const hits: CompHit[] = grooveBar(straight ? { ...groove, bars: [groove.bars[0], groove.bars[0]] } : groove, inPhrase, random, chances, { adds: o.adds ?? [], busier: plan.density, length: 0.5, velocity: 0.46, slots, last: slots - 2 });
      const range = shifted(base, (o.register ?? 0) + (straight ? 0 : Math.max(-2, Math.min(4, plan.register))));
      const nextFirst = next && !next.final ? chordAt(next, 0) : undefined;
      const changes = !!nextFirst?.attack && nextFirst.chord !== bar.chords.at(-1)?.chord;
      let pushes = false;
      hits.forEach(([slot, length, velocity], h) => {
        const beat = beatOf(slot);
        if (state.pushedIn && beat < 0.5 && track === "piano") return;
        const ahead = !!o.push && slot === slots - 1 && changes;
        const c = ahead ? nextFirst! : chordAt(bar, beat);
        if (!c) return;
        const after = ahead ? chordAfter(music, i + 1, 0) : chordAfter(music, i, beat);
        const nextHit = hits[h + 1] ? beatOf(hits[h + 1][0]) : per * 2 + 0.25;
        const change = ahead ? beats + (next!.chords.find((x) => x.attack && x.beat > 0.01)?.beat ?? 4) : (bar.chords.find((x) => x.attack && x.beat > beat + 0.01)?.beat ?? (changes ? per * 2 : per * 2 + 0.5));
        const duration = Math.max(0.15, Math.min(holdLength(length, nextHit - beat, o.legato ?? 0.85), change - beat - 0.05));
        const under = bassUnder(barBass, t + beat - 0.05, t + beat + duration);
        const notes =
          o.voicing === "quartal"
            ? voiceFor(c.chord, voicing, range, { next: after, bass: under ?? undefined })
            : o.voicing === "rootless"
              ? voiceChord(c.chord, voicing, range, { next: after, bass: under ?? undefined })
              : voiceClear(c.chord, voicing, range, after, under);
        voicing = notes;
        if (track === "piano") state.piano = notes;
        events.push({ track, time: place(t + beat, track), duration, velocity: human(velocity * lift, 0.1), notes, ...(track === "piano" ? pianoTouch(notes, random) : {}), ...(duration < 1.2 ? { release: DAMPER } : {}) });
        if (ahead) pushes = true;
      });
      if (track === "piano") state.pushedIn = pushes;
    };
  };
}

/** Per drum, per bar of a two-bar groove, the velocity on each slot (0 or a missing slot plays nothing). */
export type DrumLines = Partial<Record<DrumSound, number[][]>>;
export interface DrumGroove {
  weight: number;
  lines: DrumLines;
}
/** A fill stroke: [beat, drum, velocity]. */
export type FillHit = [beat: number, sound: DrumSound, velocity: number];

export interface PatternDrumsOptions {
  /** Slots per beat in the lines: 2 eighths (default) or 4 sixteenths. */
  grid?: 2 | 4;
  /** Offbeat eighths swung (eighth grid only). */
  swung?: boolean;
  /** Grooves for the heads, the solos and the peak chorus (the solos' when the peak has none, the head's when the solos have none). */
  head: DrumGroove[];
  solo?: DrumGroove[];
  peak?: DrumGroove[];
  /** Fills: a short one into a phrase, one into a section, one into the top of the form. */
  fills: { phrase: FillHit[][]; section: FillHit[][]; form: FillHit[][] };
  /** Sounds whose weak strokes (under 0.35) now and then drop out, as a hand breathes (the hi-hat, a shaker). */
  breathe?: DrumSound[];
  /**
   * A level in dB for a sound of the grooves, as gain on top of the chorus's drum level, so the sample layer the
   * velocity picks stays (the hi-hat brought up to a record's balance).
   */
  levels?: Partial<Record<DrumSound, number>>;
}

/**
 * A drummer that plays written grooves: the chorus role's groove for the section (kept through the chorus), two
 * bars that alternate, weak strokes now and then dropped; fills into phrases now and then, into sections often and
 * into the form's top always, the groove stopping where a fill starts; a crash with the kick on a new section.
 */
export function patternDrums(o: PatternDrumsOptions): Part {
  const grid = o.grid ?? 2;
  const gains = Object.fromEntries(Object.entries(o.levels ?? {}).map(([s, db]) => [s, 10 ** (db / 20)])) as Partial<Record<DrumSound, number>>;
  return ({ kit, straight }) => {
    const { drum, random } = kit;
    const books = { head: new GrooveBook<DrumGroove>(random, 0.5), solo: new GrooveBook<DrumGroove>(random, 0.5), peak: new GrooveBook<DrumGroove>(random, 0.5) };
    let lastFill: FillHit[] | undefined;
    return (m: Moment) => {
      const { bar, t, next, prev, i, lift, plan, phraseEnd, shout, solo, sw } = m;
      const role = plan.role === "peak" ? "peak" : solo ? "solo" : "head";
      const pool = (role === "peak" ? (o.peak ?? o.solo) : role === "solo" ? o.solo : undefined) ?? o.head;
      const groove = straight ? o.head[0] : books[role].grooveFor(bar.chorus, bar.label, (avoid) => weighted(pool.map((g) => ({ weight: g.weight, value: g })), random, avoid));
      const pick = (list: FillHit[][]) => (lastFill = weighted(list.map((x) => ({ weight: 1, value: x })), random, lastFill));
      const formEnd = isFormEnd(bar, next) && !!next && !next.final;
      const sectionEnd = marksSection(bar, next) && !next?.final;
      let fill: FillHit[] | null = null;
      if (formEnd) fill = straight ? o.fills.section[0] : pick(o.fills.form);
      else if (!straight && sectionEnd && random() < (shout ? 0.9 : solo ? 0.6 : 0.45)) fill = pick(o.fills.section);
      else if (!straight && phraseEnd && random() < (solo ? 0.25 : 0.12)) fill = pick(o.fills.phrase);
      const stopAt = fill ? Math.min(...fill.map(([b]) => b)) : Infinity;
      let crash = false;
      if (prev && marksSection(prev, bar) && bar.ref?.part !== "intro" && (isFormEnd(prev, bar) || (!straight && random() < (solo ? 0.45 : 0.3)))) {
        crash = true;
        drum(t, "crash", isFormEnd(prev, bar) ? 0.6 : 0.48, 0.05);
        drum(t, "kick", 0.55 * lift);
      }
      const level = (plan.role === "peak" ? 1.06 : solo ? 1 : 0.94) * lift;
      const pair = pairOf(bar, i);
      for (const [sound, perBar] of Object.entries(groove.lines) as [DrumSound, number[][]][]) {
        // Straight: the first bar of each line, every bar.
        const line = perBar[straight ? 0 : pair % perBar.length];
        line.forEach((v, slot) => {
          if (!v) return;
          const beat = grid === 4 ? slot / 4 : at(slot / 2, sw, !!o.swung);
          if (beat >= stopAt - 0.01 || (crash && slot === 0 && (sound === "kick" || sound === "ride" || sound === "hat"))) return;
          if (!straight && o.breathe?.includes(sound) && v < 0.35 && random() < 0.12) return;
          drum(t + beat, sound, v * level, 0.1);
          if (gains[sound]) kit.events[kit.events.length - 1].gain! *= gains[sound]!;
        });
      }
      if (fill) for (const [b, sound, v] of fill) drum(t + b, sound, v * (0.9 + 0.2 * (lift - 0.9)));
    };
  };
}
