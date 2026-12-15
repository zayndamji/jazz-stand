import { isSound } from "../audio/sounds";
import { soloistSound } from "../chart/instruments";
import type { Chart } from "../chart/types";
import type { DrumSound, NoteEvent } from "../styles/types";
import { melodyVelocity } from "./melody";
import { chartBars, type BarRef, type TimelineBar } from "./timeline";

/**
 * A transcribed performance: every note as the soloist played it, by printed lead-sheet measure (the same
 * numbering as the lead sheet and the melody, `sheetNumber`). Read from tunes/<id>/performance.json.
 */
export interface Performance {
  /** Where the notes come from and how far to trust them. */
  source?: string;
  /** The velocity that plays at the head's level: the right hand's energy average, so the solo is as loud as the head overall. */
  level: number;
  /** Level change in dB per velocity step, fitted against the record's measured levels. */
  dbPerVelocity: number;
  /**
   * Each hand's calibration against the record, measured note by note (local/measure/transcribe/balance.py): `scale`
   * widens (above 1) or narrows its dynamics around velocity `pivot` (its median, so its average level stays), and `db`
   * moves the whole hand. Missing means as `level` and `dbPerVelocity` alone say.
   */
  hands?: Partial<Record<"rh" | "lh", HandCalibration>>;
  /** First and last printed measure the performance covers (the solo). */
  span: [number, number];
  notes: PerformedNote[];
  /**
   * The record's piano, guitar and bass, note by note (transcribed from their stems, on the same beat grid as the
   * soloist): with Band "The record's" each plays in `span` bars in place of the band's part on that track. Missing:
   * the band's own plays.
   */
  piano?: PartNote[];
  guitar?: PartNote[];
  bass?: PartNote[];
  /** The record's drums, hit by hit, as sounds of the site's kit: like `bass`, in place of the band's drums. */
  drums?: DrumHit[];
  /**
   * Printed measures where the record's part is silent, measured from its stem, for a part the file has no notes of
   * (a drummer who comes in after a rubato intro): with Band "The record's" the band's own part sits out there too.
   */
  rests?: Partial<Record<RecordPart, number[]>>;
}

/** A note of one of the record's pitched parts (`PITCHED_PARTS`), timed like a `PerformedNote`. */
export interface PartNote {
  /** Printed measure, from 1. */
  bar: number;
  /** Onset in beats from the bar's downbeat as played (under 0 ahead of the barline). */
  beat: number;
  /** Sounding length in beats. */
  length: number;
  /** MIDI note number, concert pitch. */
  midi: number;
  /** MIDI velocity, 1 to 127: plays at vel / 127 on the sampler, as the band's own notes do. */
  vel: number;
}

/** A hit of the record's drums, timed like a `PerformedNote`. */
export interface DrumHit {
  bar: number;
  beat: number;
  /** The kit sound that plays it (brush sweeps and strokes, the hi-hat foot, the kick, cymbals...). */
  drum: DrumSound;
  /** MIDI velocity, 1 to 127: vel / 127 picks the sample layer and level, as the band's own hits do. */
  vel: number;
  /** Level change in dB on top of the velocity (a gain), for a hit softer or louder than the kit's velocity curve reaches. */
  db?: number;
}

/** The record's pitched parts a performance can hold, each played on the band's track of the same name. */
export const PITCHED_PARTS = ["piano", "guitar", "bass"] as const;
/** The record's parts a performance can hold, in score order: the pitched ones and the drums. */
export const RECORD_PARTS = [...PITCHED_PARTS, "drums"] as const;
export type RecordPart = (typeof RECORD_PARTS)[number];
type PitchedPart = (typeof PITCHED_PARTS)[number];

const DRUMS: DrumSound[] = ["kick", "rim", "hat", "pedal", "ride", "bell", "snare", "tomHigh", "tomLow", "crash", "brush", "brushTap"];

export interface HandCalibration {
  db?: number;
  scale?: number;
  pivot?: number;
}

export interface PerformedNote {
  /** Printed measure, from 1. */
  bar: number;
  /** Onset in beats from the bar's downbeat as played: under 0 for a note pushed ahead of the barline. */
  beat: number;
  /** Sounding length in beats. */
  length: number;
  /** MIDI note number, concert pitch. */
  midi: number;
  /** MIDI velocity, 1 to 127. */
  vel: number;
  /** The right hand (the line on the lead sheet) or the left (comping, not printed). */
  hand: "rh" | "lh";
}

/** Problems with a performance file, empty when it's fine. */
export function validatePerformance(p: unknown): string[] {
  const errors: string[] = [];
  const perf = p as Partial<Performance> | null;
  if (!perf || typeof perf !== "object") return ["not an object"];
  if (!(typeof perf.level === "number" && perf.level >= 1 && perf.level <= 127)) errors.push("level must be a velocity from 1 to 127");
  if (!(typeof perf.dbPerVelocity === "number" && perf.dbPerVelocity > 0 && perf.dbPerVelocity < 2)) errors.push("dbPerVelocity must be a small positive number");
  const okHand = (k: string, h: HandCalibration) =>
    (k === "rh" || k === "lh") &&
    typeof h === "object" &&
    h !== null &&
    (h.db === undefined || (typeof h.db === "number" && Math.abs(h.db) <= 24)) &&
    (h.scale === undefined || (typeof h.scale === "number" && h.scale > 0.25 && h.scale < 4)) &&
    (h.pivot === undefined || (typeof h.pivot === "number" && h.pivot >= 1 && h.pivot <= 127));
  if (perf.hands !== undefined && !(typeof perf.hands === "object" && perf.hands && Object.entries(perf.hands).every(([k, h]) => okHand(k, h as HandCalibration))))
    errors.push(`hands must give "rh" and "lh" a db within 24, a scale between 0.25 and 4 and a pivot velocity`);
  const span = perf.span;
  if (!Array.isArray(span) || span.length !== 2 || !span.every(Number.isInteger) || span[0] < 1 || span[1] < span[0]) errors.push("span must be [first, last] printed measures");
  if (!Array.isArray(perf.notes)) return [...errors, "notes must be a list"];
  perf.notes.forEach((n, i) => {
    const ok =
      Number.isInteger(n.bar) &&
      Number.isFinite(n.beat) &&
      n.length > 0 &&
      Number.isInteger(n.midi) &&
      n.midi >= 21 &&
      n.midi <= 108 &&
      Number.isInteger(n.vel) &&
      n.vel >= 1 &&
      n.vel <= 127 &&
      (n.hand === "rh" || n.hand === "lh");
    if (!ok && errors.length < 5) errors.push(`note ${i + 1} needs bar, beat, length, midi (21 to 108), vel (1 to 127) and hand ("rh" or "lh")`);
  });
  const timed = (n: Partial<PartNote>) => Number.isInteger(n?.bar) && Number.isFinite(n?.beat) && Number.isInteger(n?.vel) && n.vel! >= 1 && n.vel! <= 127;
  for (const part of PITCHED_PARTS) {
    const notes = perf[part];
    if (notes === undefined) continue;
    if (!Array.isArray(notes)) errors.push(`${part} must be a list`);
    else
      notes.forEach((n, i) => {
        const ok = timed(n) && n.length > 0 && Number.isInteger(n.midi) && n.midi >= 21 && n.midi <= 108;
        if (!ok && errors.length < 8) errors.push(`${part} note ${i + 1} needs bar, beat, length, midi (21 to 108) and vel (1 to 127)`);
      });
  }
  if (perf.drums !== undefined) {
    if (!Array.isArray(perf.drums)) errors.push("drums must be a list");
    else
      perf.drums.forEach((n, i) => {
        const db = n?.db === undefined || (typeof n.db === "number" && Math.abs(n.db) <= 40);
        if (!(timed(n) && DRUMS.includes(n.drum) && db) && errors.length < 8)
          errors.push(`drum hit ${i + 1} needs bar, beat, vel (1 to 127), drum (one of ${DRUMS.join(", ")}) and any db within 40`);
      });
  }
  if (perf.rests !== undefined) {
    const ok =
      typeof perf.rests === "object" &&
      perf.rests !== null &&
      !Array.isArray(perf.rests) &&
      Object.entries(perf.rests).every(([k, v]) => (RECORD_PARTS as readonly string[]).includes(k) && Array.isArray(v) && v.every((n) => Number.isInteger(n) && n >= 1));
    if (!ok) errors.push(`rests must map parts (${RECORD_PARTS.join(", ")}) to lists of printed measures`);
  }
  return errors;
}

/** The record's parts a performance holds (bass, drums), in that order. */
export const recordParts = (perf: Pick<Performance, RecordPart> | null | undefined): RecordPart[] => RECORD_PARTS.filter((p) => !!perf?.[p]?.length);

/** The level a performance's right hand centres on: the head's melody on a middle-length note. */
export const PERFORMANCE_LEVEL = melodyVelocity(1.5);

/**
 * A performed velocity as the sampler's velocity (which sets the tone, up to 1) and a gain over it for the
 * loudest notes: `level` at the head's level, every velocity step `dbPerVelocity` from it, then the hand's calibration
 * (`hands`: its dynamics scaled around its pivot, and its dB).
 */
export function performedLevel(vel: number, perf: Pick<Performance, "level" | "dbPerVelocity" | "hands">, hand: "rh" | "lh" = "rh"): { velocity: number; gain?: number } {
  const h = perf.hands?.[hand];
  const db = perf.dbPerVelocity * (vel - perf.level) + ((h?.scale ?? 1) - 1) * perf.dbPerVelocity * (vel - (h?.pivot ?? perf.level)) + (h?.db ?? 0);
  const g = PERFORMANCE_LEVEL * 10 ** (db / 20);
  return g > 1 ? { velocity: 1, gain: g } : { velocity: Math.max(0.02, g) };
}

/**
 * Even dynamics: the right hand at the melody's level, the left hand as far under it as its typical note (at its
 * pivot) sits under the right hand's, so the hands keep the record's balance.
 */
export function evenLevel(perf: Pick<Performance, "level" | "dbPerVelocity" | "hands">, hand: "rh" | "lh"): number {
  if (hand === "rh") return PERFORMANCE_LEVEL;
  const at = (h: "rh" | "lh") => {
    const l = performedLevel(perf.hands?.[h]?.pivot ?? perf.level, perf, h);
    return l.velocity * (l.gain ?? 1);
  };
  return Math.min(1, PERFORMANCE_LEVEL * (at("lh") / at("rh")));
}

const key = (r: BarRef) => `${r.part}.${r.section}.${r.bar}`;

/** A playing bar's printed measure, for the chart's bars (none for a count-in or a held tonic). */
export function printedMeasure(chart: Chart): (bar: TimelineBar) => number | undefined {
  const sheet = new Map(chartBars(chart).map((b) => [key(b.ref), b.sheetNumber]));
  return (bar) => (!bar.ref || bar.countIn || bar.tonic ? undefined : sheet.get(key(bar.ref)));
}

/** Whether a playing bar's printed measure is in the performance (the solo), for the chart's bars. */
export function inSpan(chart: Chart, perf: Pick<Performance, "span">): (bar: TimelineBar) => boolean {
  const measure = printedMeasure(chart);
  return (bar) => {
    const n = measure(bar);
    return n !== undefined && n >= perf.span[0] && n <= perf.span[1];
  };
}

/** Whether the band's `part` sits out in a playing bar: the record's part is silent in its printed measure (`rests`). */
export function restsIn(chart: Chart, perf: Pick<Performance, "rests">): (part: string, bar: TimelineBar) => boolean {
  const measure = printedMeasure(chart);
  const rests = new Map(Object.entries(perf.rests ?? {}).map(([p, ms]) => [p, new Set(ms)]));
  return (part, bar) => {
    const set = rests.get(part);
    const n = set && measure(bar);
    return n !== undefined && !!set?.has(n);
  };
}

export interface PerformanceOptions {
  /** Which hands to play. */
  hands: ("rh" | "lh")[];
  /** "played" (the default): each note's own level; "even": every note at the head's level. */
  dynamics?: "played" | "even";
}

/**
 * The performance as note events on the timeline: a playing bar takes the notes of its printed measure, at their
 * own beats (no swing or lag added: they are already as played), in the bar's key. The right hand goes on the
 * melody track, the left on its own. A note held past its bar keeps its length only when the next playing bar is
 * the next printed measure; otherwise it stops at the bar's end. `plays` says which bars sound; while trading, the
 * drums' and the band-out turns stay silent.
 */
export function performanceEvents(chart: Chart, bars: TimelineBar[], perf: Performance, plays: (bar: TimelineBar) => boolean, opts: PerformanceOptions): NoteEvent[] {
  const sheet = new Map(chartBars(chart).map((b) => [key(b.ref), b.sheetNumber]));
  const byBar = new Map<number, PerformedNote[]>();
  for (const n of perf.notes) if (opts.hands.includes(n.hand)) byBar.set(n.bar, [...(byBar.get(n.bar) ?? []), n]);
  const sounding = (bar: TimelineBar | undefined) => !!bar && !!bar.ref && !bar.countIn && !bar.tonic && bar.trade !== "drums" && bar.trade !== "out" && plays(bar);
  const numberOf = (bar: TimelineBar) => sheet.get(key(bar.ref!));
  const even = opts.dynamics === "even";
  // a transcribed horn's line plays on its own samples where the site has them (the piano until they load)
  const named = soloistSound(chart.transcription?.instrument);
  const sound = named && isSound(named) ? named : undefined;
  const events: NoteEvent[] = [];
  bars.forEach((bar, i) => {
    if (!sounding(bar)) return;
    const n = numberOf(bar);
    const notes = n === undefined ? undefined : byBar.get(n);
    if (!notes) return;
    const next = bars[i + 1];
    const continues = sounding(next) && numberOf(next!) === n! + 1;
    for (const note of notes) {
      const length = continues ? note.length : Math.min(note.length, (bar.beats ?? chart.beatsPerBar) - note.beat);
      if (length <= 0.02) continue;
      // Even dynamics still keep the hands' balance.
      const level = even ? { velocity: evenLevel(perf, note.hand) } : performedLevel(note.vel, perf, note.hand);
      events.push({
        track: note.hand === "rh" ? "melody" : "left",
        // A note pushed ahead of the very first bar can't start before the schedule does.
        time: Math.max(0, bar.startBeat + note.beat),
        duration: length,
        velocity: level.velocity,
        ...(level.gain !== undefined && { gain: level.gain }),
        ...(sound && note.hand === "rh" && { sound }),
        notes: [note.midi + bar.transpose],
      });
    }
  });
  return events;
}

/**
 * The record's parts as note events, like `performanceEvents`: each playing bar for which `plays` is true takes its
 * printed measure's notes at their own beats; a pitched part (piano, guitar, bass) on its track, in the bar's key, held
 * past the bar only into the next printed measure; drum hits as they are (they ring by themselves), a hit's `db` as gain. Velocity vel / 127, the band's own scale.
 */
export function partEvents(chart: Chart, bars: TimelineBar[], perf: Pick<Performance, RecordPart>, plays: (bar: TimelineBar) => boolean, part: RecordPart): NoteEvent[] {
  const sheet = new Map(chartBars(chart).map((b) => [key(b.ref), b.sheetNumber]));
  const byBar = new Map<number, (PartNote | DrumHit)[]>();
  for (const n of perf[part] ?? []) byBar.set(n.bar, [...(byBar.get(n.bar) ?? []), n]);
  const sounding = (bar: TimelineBar | undefined) => !!bar && !!bar.ref && !bar.countIn && !bar.tonic && plays(bar);
  const numberOf = (bar: TimelineBar) => sheet.get(key(bar.ref!));
  const events: NoteEvent[] = [];
  bars.forEach((bar, i) => {
    if (!sounding(bar)) return;
    const n = numberOf(bar);
    const notes = n === undefined ? undefined : byBar.get(n);
    if (!notes) return;
    const next = bars[i + 1];
    const continues = sounding(next) && numberOf(next!) === n! + 1;
    const time = (beat: number) => Math.max(0, bar.startBeat + beat);
    for (const note of notes) {
      const velocity = note.vel / 127;
      if ("drum" in note) {
        events.push({ track: "drums", drum: note.drum, time: time(note.beat), duration: 0.5, velocity, ...(note.db ? { gain: 10 ** (note.db / 20) } : {}) });
        continue;
      }
      const length = continues ? note.length : Math.min(note.length, (bar.beats ?? chart.beatsPerBar) - note.beat);
      if (length <= 0.02) continue;
      events.push({ track: part as PitchedPart, time: time(note.beat), duration: length, velocity, notes: [note.midi + bar.transpose] });
    }
  });
  return events;
}
