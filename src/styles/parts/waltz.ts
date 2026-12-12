import { minorKeyDominant, minorKeyTensions, type ParsedChord } from "../../chart/chords";
import { chordAt, type TimelineBar } from "../../engine/timeline";
import { hasMinorNinth, SWING_RANGE, VOICING_LOW, voiceChord, type VoicingRange } from "../../engine/voicing";
import { bassOnsets, bassStruck, chordAfter, isFormEnd, marksSection, moveOn, PIANO_FLOOR, shifted, type VoicingContext } from "../context";
import { DAMPER, GrooveBook, grooveBar, holdLength, type Groove } from "../comping";
import { drumTalk, gauss, pianoTouch } from "../feel";
import type { Part, Run } from "../parts";
import { weighted } from "../shape";
import { landing, nearest, scalePcs, walk } from "../swing";
import type { DrumSound, NoteEvent } from "../types";

/**
 * The parts of a swung jazz waltz in 3/4 (context/style-waltz.md), and the voicing and line helpers the 3/4 and
 * modal styles share: quartal voicings on modal chords, a Phrygian walking line into minor, pedal runs.
 */

const BAR = 3;
/** At and above this tempo the comping thins out and the ride keeps simple. */
export const UP = 220;

const has = (c: ParsedChord, name: string) => c.intervalNames.includes(name);
/** Chords the modal records voice in fourths: minor (not half-diminished), major sevenths and sixths, sus. */
const modal = (c: ParsedChord) => (has(c, "3m") && !has(c, "5d")) || (has(c, "3M") && !has(c, "7m")) || (has(c, "4P") && !has(c, "3M") && !has(c, "3m"));

/**
 * A quartal voicing: three or four notes stacked in fourths (a third on top when the
 * next fourth leaves the scale) from the chord's scale, holding the 3rd or the 7th,
 * placed nearest the previous top note. Its lowest note stays at least a minor third above
 * the bass sounding under it (`context.bass`). A sixth chord (C6, Em6) holds its 6th and never a
 * 7th, which would make it another chord. No minor ninth between two notes (the top is a fourth,
 * a major or a minor third over the stack, never a minor ninth over its bottom). Returns null when no stack fits.
 */
export function quartal(chord: ParsedChord, previous: number[] | null, range: VoicingRange, context: VoicingContext = {}): number[] | null {
  const scale = new Set(scalePcs(chord, context.next ?? undefined));
  const floor = Math.max(range.low, PIANO_FLOOR, context.bass !== undefined ? context.bass + 3 : 0);
  const pc = (n: number) => ((n % 12) + 12) % 12;
  const third = pc(chord.root + (has(chord, "3m") ? 3 : has(chord, "3M") ? 4 : 5));
  const seventh = pc(chord.root + (has(chord, "7M") ? 11 : has(chord, "7m") ? 10 : 9));
  const sixth = (has(chord, "6M") || has(chord, "13M")) && !has(chord, "7M") && !has(chord, "7m");
  const options: number[][] = [];
  for (const start of scale) {
    const stack = [start, start + 5, start + 10];
    if (!stack.every((n) => scale.has(pc(n)))) continue;
    const top = scale.has(pc(start + 15)) ? start + 15 : scale.has(pc(start + 14)) ? start + 14 : null;
    const notes = top === null ? stack : [...stack, top];
    const pcs = notes.map(pc);
    if (!pcs.includes(third) && !pcs.includes(seventh)) continue;
    if (sixth && (!pcs.includes(pc(chord.root + 9)) || pcs.includes(pc(chord.root + 10)) || pcs.includes(pc(chord.root + 11)))) continue;
    if (pcs.includes(pc(chord.root + 1))) continue; // no flat nine on a modal chord
    options.push(notes);
  }
  if (!options.length) return null;
  const target = previous ? previous.reduce((a, n) => a + n, 0) / previous.length : range.center;
  let best: number[] | null = null;
  let bestScore = Infinity;
  for (const o of options) {
    for (let shift = -24; shift <= 36; shift += 12) {
      const notes = o.map((n) => n + 36 + shift);
      if (notes[0] < floor || notes.at(-1)! > range.high + 2) continue;
      const mid = notes.reduce((a, n) => a + n, 0) / notes.length;
      const score = Math.abs(mid - target) + Math.abs(mid - range.center) * 0.35;
      if (score < bestScore) {
        bestScore = score;
        best = notes;
      }
    }
  }
  return best;
}

/** The piano's voicing of a chord: quartal on the modal chords, the swing style's rootless shapes otherwise. */
export const voiceFor = (chord: ParsedChord, previous: number[] | null, range: VoicingRange, context: VoicingContext) =>
  (modal(chord) && quartal(chord, previous, range, context)) || voiceChord(chord, previous, range, context);

/**
 * On a dominant heard in a minor key (`minorKeyDominant`), the walking line's passing tones come from the
 * Phrygian dominant: a natural 9th or 13th is lowered to the flat nine or flat thirteen, so the
 * line doesn't clash with the coming minor chord. A 9th or 13th written in the symbol stays. The
 * first note (the root) and, when the line approaches a target, the last are left alone.
 */
export function phrygianLine(line: number[], chord: ParsedChord, next: ParsedChord | null | undefined, approach: boolean): number[] {
  if (!next || !minorKeyDominant(chord, next)) return line;
  // Only the tensions the key lowers (`minorKeyTensions`: a V of ii in major keeps its natural 9).
  const t = minorKeyTensions(chord, next);
  const lower = new Set([...(has(chord, "9M") || t.ninth === 2 ? [] : [2]), ...(has(chord, "13M") || t.thirteenth === 9 ? [] : [9])]);
  const pc = (n: number) => (((n - chord.root) % 12) + 12) % 12;
  return line.map((n, b) => (b === 0 || (approach && b === line.length - 1) || !lower.has(pc(n)) ? n : n - 1));
}

/**
 * Where a pedal sits: the note nearest E2, so an E pedal is E2 (82 Hz), not the open E1 string (41 Hz), which
 * small speakers barely play and which sat under a whole tune as a rumble; the octave of a figure stays at or under D3.
 */
export const PEDAL_HOME = 40;

/** For each bar, the pedal note when it sits in a run of bars on one bass note: eight or more bars, or four or more with a slash chord. */
export function pedals(music: TimelineBar[]): (number | null)[] {
  const single = music.map((b) => (b.chords.length && b.chords.every((c) => c.chord.bass === b.chords[0].chord.bass) ? b.chords[0].chord.bass : null));
  const out: (number | null)[] = music.map(() => null);
  for (let i = 0; i < music.length; ) {
    let j = i;
    while (j < music.length && single[j] !== null && single[j] === single[i] && !music[j].final) j++;
    const run = j - i;
    const slash = music.slice(i, j).some((b) => b.chords.some((c) => c.chord.bass !== c.chord.root));
    if (single[i] !== null && (run >= 8 || (run >= 4 && slash))) for (let k = i; k < j; k++) out[k] = single[i];
    i = Math.max(j, i + 1);
  }
  return out;
}


/** The chart's pedal held under every bar (moved with each bar's key), else the runs of one bass note (`pedals`). */
const pedalsOf = ({ feel, music }: Run) => (feel.pedal !== undefined ? music.map((b) => (b.final ? null : (((feel.pedal! + b.transpose) % 12) + 12) % 12)) : pedals(music));

/** Pedal figures as [eighth slot, interval above the pedal (0, 7, 12), length, velocity]; `tie` ends on the and of 3, ringing into the next bar. */
export type PedalFigure = { weight: number; hits: [number, number, number, number][]; tie?: boolean };

/**
 * The waltz bass: in the head a dotted half, 1 and 3, or 1 with a pickup; walking quarters in the solos (a skip or
 * a dead note now and then). Over a pedal, two-bar figures on the pedal, its fifth and octave, leaning on the and
 * of 3 into the next bar; after a tie the next bar doesn't strike 1. Tells the drums whether it `tied`.
 */
export function waltzBass(o: { pedal: PedalFigure[]; afterTie: PedalFigure[] }): Part {
  return (run) => {
    const { kit, music, state, straight, feel } = run;
    const { events, place, human, random } = kit;
    const pedalOf = pedalsOf(run);
    const fast = feel.tempo >= UP;
    let tied = false;
    return (m) => {
      const { bar, t, next, i, lift, solo, plan, sw } = m;
      const eighth = (n: number) => Math.floor(n / 2) + (n % 2 ? sw : 0);
      const pedal = pedalOf[i];
      m.bassFrom = events.length;
      if (pedal !== null) {
        const root = nearest(pedal, PEDAL_HOME);
        const figure = straight ? o.pedal[1] : weighted((tied ? o.afterTie : o.pedal).map((f) => ({ weight: f.weight * (f.hits.length > 2 && !solo ? 0.7 : 1), value: f })), random);
        for (const [slot, interval, length, velocity] of figure.hits) {
          const note = interval === 12 && root + 12 > 50 ? root : interval === 7 ? nearest((pedal + 7) % 12, root + 5) : root + interval;
          const at = eighth(slot);
          events.push({ track: "bass", time: place(t + at, "bass"), duration: slot === 5 ? length : Math.min(length, BAR - at - 0.05), velocity: human(velocity * lift, 0.08), notes: [note] });
        }
        tied = !!figure.tie && !!next;
        state.bassNote = root;
        state.planned = null;
        m.tied = tied;
        return;
      }
      tied = false;
      m.tied = false;
      const lean = plan.register;
      const starts: number[] = [];
      bar.chords.forEach((c, k) => starts.push(k === 0 ? (state.planned ?? landing(c.chord.bass, state.bassNote, lean)) : landing(c.chord.bass, starts[k - 1], lean)));
      const lastStart = starts.at(-1) ?? state.bassNote;
      const nextPedal = pedalOf[i + 1];
      const nextFirst = !next?.chords[0] ? null : nextPedal !== null && nextPedal !== undefined ? nearest(nextPedal, PEDAL_HOME) : landing(next.chords[0].chord.bass, lastStart, next.final ? 0 : lean);
      state.planned = nextFirst;
      bar.chords.forEach((c, k) => {
        const target = k + 1 < bar.chords.length ? starts[k + 1] : nextFirst;
        const at = c.beat;
        if (!solo && !straight && c.length >= 3) {
          const root = starts[k];
          const kind = weighted([{ weight: 0.4, value: "one" }, { weight: 0.35, value: "three" }, { weight: target !== null ? 0.25 : 0, value: "pickup" }], random);
          const step = has(c.chord, "5d") ? 6 : 7;
          events.push({ track: "bass", time: place(t + at, "bass"), duration: kind === "one" ? 2.85 : kind === "three" ? 1.9 : 2.0, velocity: human(0.84 * lift, 0.08), notes: [root] });
          state.bassNote = root;
          if (kind === "three") {
            const n = target !== null && random() < 0.5 ? target + (target > root ? -1 : 1) : nearest((c.chord.root + step) % 12, target ?? root);
            events.push({ track: "bass", time: place(t + at + 2, "bass"), duration: 0.9, velocity: human(0.72 * lift, 0.08), notes: [n] });
            state.bassNote = n;
          } else if (kind === "pickup") {
            const n = target! + (target! > root ? -1 : 1);
            events.push({ track: "bass", time: place(t + at + 2 + sw, "bass"), duration: 1 - sw - 0.04, velocity: human(0.62 * lift, 0.08), notes: [Math.max(28, Math.min(50, n))] });
          }
          return;
        }
        if (!solo && !straight) {
          const root = starts[k];
          events.push({ track: "bass", time: place(t + at, "bass"), duration: c.length * 0.9, velocity: human(0.8 * lift, 0.08), notes: [root] });
          state.bassNote = root;
          return;
        }
        const following = chordAfter(music, i, at, 2, 0.01);
        const line = phrygianLine(walk(c.chord, c.length, state.bassNote, target, random, lean, 0.55, { start: starts[k], next: following }), c.chord, following, target !== null);
        line.forEach((n, b) => {
          const dead = !straight && b > 0 && random() < 0.08;
          const ev: NoteEvent = { track: "bass", time: place(t + at + b, "bass"), duration: dead ? 0.16 : 0.6 + random() * 0.35, velocity: human((b === 0 ? 0.84 : 0.74) * lift * (dead ? 0.62 : 1) + gauss(random) * 0.06, 0.06), notes: [n] };
          events.push(ev);
          if (!straight && !fast && !dead && b < line.length - 1 && random() < (plan.role === "peak" ? 0.16 : 0.1)) {
            ev.duration = sw - 0.06;
            const into = line[b + 1];
            events.push({ track: "bass", time: place(t + at + b + sw, "bass"), duration: 1 - sw - 0.06, velocity: human(0.48 * lift), notes: [Math.max(28, Math.min(50, into + (into > n ? -1 : 1)))] });
          }
        });
        state.bassNote = line.at(-1)!;
      });
    };
  };
}

export interface WaltzPianoOptions {
  /** Comping grooves over changes; the first bar of the first is the straight feel's. */
  comp: Groove[];
  /** Riff grooves over a pedal. */
  vamp: Groove[];
  /** Sparse grooves at and above `UP`. */
  fast: Groove[];
  /** Where a varied bar may add a hit. */
  adds: { slot: number; weight: number }[];
}

const forDensity = (c: Groove, density: number) => c.weight * density ** ((c.bars[0].length + c.bars[1].length - 4) * 1.5);

/**
 * The waltz piano: the section's two-bar groove (riffs over a pedal, sparse ones up tempo), A B A B through each
 * phrase and varied a little; quartal voicings on the modal chords, an anticipation on the and of 3, the voicing
 * moving on after two or three hits on one shape; over a pedal the left hand now and then doubles it with an open
 * fifth. The register drifts by section and the level by phrase. Tells the drums where it played (`pianoBeats`)
 * and whether it pushed into the next bar (`pushes`).
 */
export function waltzPiano(o: WaltzPianoOptions): Part {
  return (run) => {
    const { kit, music, state, straight, feel } = run;
    const { events, place, human, random } = kit;
    const pedalOf = pedalsOf(run);
    const fast = feel.tempo >= UP;
    const book = new GrooveBook(random, 0.5);
    let run_ = 0;
    let registerDrift = 0;
    let phraseDb = 0;
    let phraseSlope = 0;
    return (m) => {
      const { bar, t, next, i, lift, solo, plan, inPhrase, sw } = m;
      const eighth = (n: number) => Math.floor(n / 2) + (n % 2 ? sw : 0);
      const pedal = pedalOf[i];
      const bassHere = bassOnsets(events.slice(m.bassFrom ?? events.length), t);
      const bassAt = (beat: number) => bassStruck(bassHere, beat, 0.1, state.lastBass);
      state.lastBass = bassHere.at(-1)?.[1] ?? state.lastBass;

      if (!straight && inPhrase === 0 && (bar.ref?.bar ?? 0) % 8 === 0)
        registerDrift = weighted([{ weight: 0.5, value: -2 }, { weight: 1, value: -1 }, { weight: 1.2, value: 0 }, { weight: 1, value: 1 }, { weight: 0.7, value: 2 }, { weight: 0.4, value: 3 }], random, registerDrift);
      const shift = Math.max(-3, Math.min(6, plan.register + registerDrift));
      const range = shifted(SWING_RANGE, shift, VOICING_LOW);
      if (!straight && inPhrase === 0) {
        phraseDb = gauss(random) * 0.6;
        phraseSlope = weighted([{ weight: 0.4, value: 0 }, { weight: 0.35, value: 0.6 }, { weight: 0.25, value: -0.6 }], random);
      }
      const pianoGain = straight ? 1 : 10 ** ((phraseDb + phraseSlope * (inPhrase - 1.5) + gauss(random) * 0.4) / 20);
      const nextChord = next?.chords[0];
      const changes = !!nextChord?.attack && !next?.final && nextChord.chord !== bar.chords.at(-1)?.chord;
      const pool = fast ? o.fast : pedal !== null ? o.vamp : o.comp;
      const groove = book.grooveFor(bar.chorus * 4 + (fast ? 2 : pedal !== null ? 1 : 0), `${fast ? "fast" : pedal !== null ? "vamp" : ""}${bar.label}`, (avoid) =>
        weighted(pool.map((c) => ({ weight: fast ? c.weight : forDensity(c, plan.density), value: c })), random, avoid && pool.includes(avoid) ? avoid : undefined),
      );
      const settled = plan.role === "head" || plan.role === "outhead" || plan.role === "intro";
      const chances = settled ? { first: 0.04, middle: 0.14, last: 0.3 } : plan.role === "peak" ? { first: 0.1, middle: 0.34, last: 0.5 } : { first: 0.08, middle: 0.26, last: 0.45 };
      const cell = straight ? o.comp[0].bars[0] : grooveBar(groove, inPhrase, random, chances, { adds: o.adds, busier: plan.density * 1.2, length: 0.45, velocity: 0.48, slots: 6 });
      const legato = plan.role === "peak" ? 0.75 : solo ? 0.82 : 0.9;
      const pianoBeats: number[] = [];
      let pushes = false;
      cell.forEach(([slot, length, velocity], h) => {
        const beat = eighth(slot);
        if (state.pushedIn && beat < 0.5) return;
        const ahead = slot === 5 && changes;
        const c = ahead ? nextChord! : chordAt(bar, beat);
        if (!c) return;
        const context: VoicingContext = ahead
          ? { next: chordAfter(music, i + 1, 0, 2, 0.01), bass: pedalOf[i + 1] !== null && pedalOf[i + 1] !== undefined ? nearest(pedalOf[i + 1]!, PEDAL_HOME) : nearest(c.chord.bass, bassAt(beat)) }
          : { next: chordAfter(music, i, beat, 2, 0.01), bass: bassAt(beat) };
        const last = state.piano;
        const voiced = voiceFor(c.chord, last, range, context);
        const repeat = !!last && voiced.join() === last.join();
        const piano = moveOn(voiced, last, repeat && (run_ >= 3 || (!straight && run_ >= 2 && random() < 0.4)), (from) => voiceFor(c.chord, from, range, context));
        state.piano = piano;
        run_ = last && piano.join() === last.join() ? run_ + 1 : 1;
        const changeAt = ahead ? BAR + nextChord!.length : (bar.chords.find((x) => x.beat > beat + 0.01)?.beat ?? (changes ? (pushes ? BAR - 0.5 : BAR) : BAR + 1));
        const gap = (ahead ? BAR + 1.25 : cell[h + 1] ? eighth(cell[h + 1][0]) : BAR + 0.25) - beat;
        const duration = Math.max(0.25, Math.min(holdLength(length, gap, legato) * (straight ? 1 : 0.94 + random() * 0.06), 2.6, changeAt - beat - 0.05));
        let notes = piano;
        if (!straight && pedal !== null && h === 0 && random() < 0.45) {
          const low = PIANO_FLOOR + ((pedal - PIANO_FLOOR + 120) % 12);
          notes = [low, low + 7, ...piano.filter((n) => n > low + 9 && !hasMinorNinth([low, low + 7, n]))];
        }
        events.push({
          track: "piano",
          time: place(t + beat, "piano"),
          duration,
          velocity: human((velocity + (slot % 2 ? 0.04 : 0)) * lift * pianoGain, 0.12),
          notes,
          ...pianoTouch(notes, random, !straight && duration >= 1.5 && random() < 0.3),
          ...(duration < 1.2 ? { release: DAMPER } : {}),
        });
        pianoBeats.push(beat);
        if (ahead) pushes = true;
      });
      state.pushedIn = pushes;
      m.pushes = pushes;
      m.pianoBeats = pianoBeats;
    };
  };
}

/** Ride figures as [beat, place in the beat, velocity]: 0 on the beat, 1 the swung skip, 2 and 3 the second and third triplet. */
export type Ride = { id: string; hits: [number, 0 | 1 | 2 | 3, number][] };
/** [beat, drum, velocity]. */
export type BeatHit = [number, DrumSound, number];

export interface WaltzDrumsOptions {
  /** Ride figures; the first is the straight feel's and the up tempo's, the fourth the plain quarters. */
  rides: Ride[];
  /** The phrase end without a fill. */
  long: Ride;
  /** Snare comping figures, given the swing ratio. */
  snare: ((sw: number) => BeatHit[])[];
  /** Fills given the swing ratio: small, medium, big. */
  fills: (sw: number) => { small: BeatHit[][]; medium: BeatHit[][]; big: BeatHit[][] };
}

/**
 * The waltz drums: the ride in figures around a home pattern per chorus (with its accent and hi-hat), a long ride
 * at some phrase ends, the crash ride at the peak, a feathered kick on 1 and with the bass's push, snare comping in
 * spells clear of the piano's hits, triplet fills at phrase, section and form ends, crashes into sections and now
 * and then a crash with the piano's push into one.
 */
export function waltzDrums(o: WaltzDrumsOptions): Part {
  return (run) => {
    const { kit, state, straight, feel } = run;
    const { drum, random } = kit;
    const pedalOf = pedalsOf(run);
    const fast = feel.tempo >= UP;
    const talk = drumTalk(random);
    let lastFill: BeatHit[] | undefined;
    let ridePrev: Ride | undefined;
    let crashRide = false;
    let crashAhead = false;
    const homes = new Map<number, { ride: Ride; accent: "one" | "twoThree" | "even"; hat: number[] }>();
    const homeFor = (chorus: number, peak: boolean) => {
      if (!homes.has(chorus)) {
        const ride = fast ? o.rides[0] : weighted([{ weight: 0.22, value: o.rides[0] }, { weight: 0.36, value: o.rides[1] }, { weight: 0.27, value: o.rides[2] }, { weight: 0.15, value: o.rides[4] }], random);
        const accent = weighted<"one" | "twoThree" | "even">([{ weight: 0.4, value: "one" }, { weight: peak ? 0.4 : 0.35, value: "twoThree" }, { weight: 0.25, value: "even" }], random);
        homes.set(chorus, { ride, accent, hat: random() < 0.6 ? [1, 2] : [1] });
      }
      return homes.get(chorus)!;
    };
    void state;
    return (m) => {
      const { bar, t, next, prev, i, lift, solo, plan, inPhrase, phraseEnd, shout, sw } = m;
      const pedal = pedalOf[i];
      const tied = !!m.tied;
      const pushes = !!m.pushes;
      const pianoBeats = (m.pianoBeats as number[] | undefined) ?? [];
      const vocab = o.fills(sw);
      const fill = !straight && marksSection(bar, next) && !next?.final;
      const bigFill = isFormEnd(bar, next) && !!next;
      const smallFill = phraseEnd && random() < (shout ? 0.85 : plan.role === "peak" ? 0.3 : solo ? 0.2 : 0.12);
      const sectionFill = fill && !bigFill && random() < (shout ? 0.9 : plan.role === "peak" ? 0.7 : solo ? 0.55 : 0.4);
      const pick = (list: BeatHit[][]) => {
        const f = weighted(list.map((x) => ({ weight: 1, value: x })), random, lastFill);
        lastFill = f;
        return f;
      };
      const theFill = straight ? (bigFill ? vocab.small[0] : null) : bigFill ? pick(solo && plan.role !== "peak" && random() < 0.35 ? vocab.medium : vocab.big) : sectionFill ? pick(vocab.medium) : fill || smallFill ? pick(shout ? vocab.medium : vocab.small) : null;
      const rideEnd = theFill ? Math.max(1, Math.min(...theFill.map(([at]) => at))) : BAR;

      let crash = 0;
      if (crashAhead) crashAhead = false;
      else if (straight) crash = prev && isFormEnd(prev, bar) ? 0.58 : 0;
      else if (prev && marksSection(prev, bar)) crash = isFormEnd(prev, bar) ? 0.62 : random() < 0.55 ? 0.48 : 0;
      else if ((plan.role === "peak" || shout) && inPhrase === 0 && random() < 0.2) crash = 0.4;
      if (crash) {
        drum(t, "crash", crash, 0.05);
        if (crash > 0.4 || random() < 0.5) drum(t, "kick", crash * 0.7);
      }

      const home = straight ? { ride: o.rides[0], accent: "one" as const, hat: [1, 2] } : homeFor(bar.chorus, plan.role === "peak");
      let ride: Ride;
      if (straight) ride = o.rides[0];
      else if (fast) ride = random() < 0.7 ? o.rides[0] : o.rides[3];
      else if (phraseEnd && !theFill && random() < 0.25) ride = o.long;
      else if (random() < (ridePrev && ridePrev !== home.ride ? 0.36 : 0.22)) ride = home.ride;
      else ride = weighted(o.rides.filter((r) => r !== home.ride && r !== ridePrev).map((r) => ({ weight: r.id === "quarters" ? 0.1 : 0.2, value: r })), random);
      ridePrev = ride;
      if (inPhrase === 0) crashRide = !straight && !fast && (plan.role === "peak" || shout) && random() < 0.1;
      const level = (fast ? 0.95 : plan.role === "peak" ? 1.08 : solo ? 1 : 0.92) * lift;
      const edge = !straight && !fast && inPhrase === 0 && random() < 0.35 ? 0 : -1;
      for (const [b, kind, v] of ride.hits) {
        const at = b + (kind === 1 ? sw : kind === 2 ? 1 / 3 : kind === 3 ? 2 / 3 : 0);
        if (at >= rideEnd - 0.01 || (crash && at < 0.01)) continue;
        const accent = kind ? v : home.accent === "even" ? 0.57 : home.accent === "twoThree" ? (b === 0 ? v * 0.88 : v * 1.06) : b === 0 ? v * 1.12 : v;
        const hit = accent * level * (kind === 0 && b === edge ? 1.3 : 1);
        if (crashRide) drum(t + at, "crash", hit * (kind ? 0.45 : 0.6), 0.1);
        else drum(t + at, "ride", hit, 0.22);
      }
      for (const b of home.hat) drum(t + b, "pedal", b === 1 ? 0.48 : 0.42, 0.12);
      if (straight) {
        if (!crash) drum(t, "kick", 0.15, 0.06);
      } else if (!crash && random() < 0.65) drum(t, "kick", (solo ? 0.17 : 0.13) * (0.8 + random() * 0.4), 0.06);
      const bassPushes = pedal !== null && tied;
      if (!straight && !theFill && random() < (bassPushes ? (solo ? 0.45 : 0.2) : solo ? 0.08 : 0.03)) drum(t + 2 + sw, "kick", 0.3 + random() * 0.08);
      const figures = straight ? 0 : talk(bar.ref?.bar ?? i, (fast ? 0.7 : 0.9) * plan.density * lift * lift) + (plan.role === "peak" && random() < 0.25 ? 1 : 0);
      if (!theFill) {
        for (let n = 0; n < figures; n++) {
          for (const [at, sound, v] of o.snare[Math.floor(random() * o.snare.length)](sw)) {
            if (pianoBeats.some((p) => Math.abs(p - at) < 0.12) && random() < 0.6) continue;
            drum(t + at, sound, v * (0.9 + 0.3 * (lift - 0.9)), 0.06);
          }
        }
      } else for (const [at, sound, velocity] of theFill) drum(t + at, sound, velocity * (0.9 + 0.2 * (lift - 0.9)));
      if (!straight && pushes && next && marksSection(bar, next) && !next.final && random() < 0.4) {
        drum(t + 2 + sw, "kick", 0.42);
        drum(t + 2 + sw, "crash", isFormEnd(bar, next) ? 0.6 : 0.48, 0.05);
        crashAhead = true;
      }
    };
  };
}
