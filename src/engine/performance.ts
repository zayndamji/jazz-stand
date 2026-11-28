import type { Chart } from "../chart/types";
import type { NoteEvent } from "../styles/types";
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
}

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
  return errors;
}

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

/** Whether a playing bar's printed measure is in the performance (the solo), for the chart's bars. */
export function inSpan(chart: Chart, perf: Pick<Performance, "span">): (bar: TimelineBar) => boolean {
  const sheet = new Map(chartBars(chart).map((b) => [key(b.ref), b.sheetNumber]));
  return (bar) => {
    if (!bar.ref || bar.countIn || bar.tonic) return false;
    const n = sheet.get(key(bar.ref));
    return n !== undefined && n >= perf.span[0] && n <= perf.span[1];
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
        notes: [note.midi + bar.transpose],
      });
    }
  });
  return events;
}
