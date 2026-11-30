import { clicksOn, ringSeconds, ritardAt, ritardFor, type ClickMode, type Schedule } from "../engine/schedule";
import type { NoteEvent } from "../styles/types";
import { END_FADE } from "./player";

/** A loop (a section, a run of bars, or choruses until stopped) is exported as this many passes. */
export const EXPORT_PASSES = 4;

/** The notes an export plays and the beat it stops on: the whole schedule, or a loop's first `EXPORT_PASSES` passes. */
export function exportRun(schedule: Schedule): { events: NoteEvent[]; end: number; looped: boolean } {
  if (!schedule.loop) return { events: schedule.events, end: schedule.totalBeats, looped: false };
  // The first copy is the first pass and each of `passes` starts the next one, so pass 5 starts at passes[3].
  const end = schedule.passes[EXPORT_PASSES - 1] ?? schedule.totalBeats;
  const events = schedule.events.filter((e) => e.time < end - 0.05).map((e) => (e.time + e.duration > end ? { ...e, duration: end - e.time } : e));
  return { events, end, looped: true };
}

/** Beats to seconds as the player plays a schedule at `bpm`: steady, then the ritard into the final bar of a song that ends. */
export interface TempoMap {
  seconds: (beat: number) => number;
  bpmAt: (beat: number) => number;
}

export function tempoMap(schedule: Pick<Schedule, "bars" | "loop" | "beatsPerBar">, bpm: number): TempoMap {
  const spb = 60 / bpm;
  const r = ritardFor(schedule, bpm);
  if (!r) return { seconds: (b) => b * spb, bpmAt: () => bpm };
  // The player ramps the tempo linearly in time from `from` to `to` (`ritardAt`), then holds the slower tempo.
  const ramp = ritardAt(r, bpm, r.from);
  const tFrom = r.from * spb;
  const tTo = tFrom + ramp.seconds;
  return {
    seconds: (b) => (b <= r.from ? b * spb : b >= r.to ? tTo + ((b - r.to) * 60) / ramp.target : tFrom + ramp.seconds - ritardAt(r, bpm, b).seconds),
    bpmAt: (b) => (b <= r.from ? bpm : b >= r.to ? ramp.target : ritardAt(r, bpm, b).bpm),
  };
}

/**
 * When an export fades and ends, in seconds from beat 0: a song lets its last chord ring as the player does
 * (`ringSeconds` from the last downbeat, at the tempo the ritard reached), a loop stops after its passes; then
 * `END_FADE`.
 */
export function exportLength(schedule: Schedule, map: TempoMap, end: number, looped: boolean): { fadeAt: number; total: number } {
  let fadeAt = map.seconds(end);
  if (!looped) {
    const lastStart = schedule.bars.at(-1)?.startBeat ?? 0;
    fadeAt = map.seconds(lastStart) + ringSeconds(schedule.totalBeats - lastStart, map.bpmAt(lastStart));
  }
  return { fadeAt, total: fadeAt + END_FADE + 0.1 };
}

/** The clicks an export plays: the count-in always, the metronome's beats when it is on (`clicksOn`), up to `end`. */
export function exportClicks(schedule: Schedule, end: number, metronome: boolean, mode: ClickMode): { time: number; downbeat: boolean }[] {
  return schedule.beats
    .filter((m) => m.time < end && m.click && (m.countIn || (metronome && clicksOn(mode, m.beat, schedule.beatsPerBar))))
    .map((m) => ({ time: m.time, downbeat: m.beat === 0 }));
}

/** A file name from a tune's title and setup, plain ASCII: "autumn-leaves-112bpm-Gm". */
export function exportName(title: string, bpm: number, key: string): string {
  const slug = title
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${slug || "tune"}-${bpm}bpm-${key.replace(/♭/g, "b").replace(/♯/g, "#").replace(/[^A-Za-z0-9#]/g, "")}`;
}
