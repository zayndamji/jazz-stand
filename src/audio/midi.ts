import { SOUNDS } from "./sounds";
import type { ClickMode, Schedule } from "../engine/schedule";
import type { DrumSound, NoteEvent, Track } from "../styles/types";
import { exportClicks, exportRun, tempoMap } from "./export";
import type { Mixable } from "./player";

/** Ticks per quarter note (a beat). */
export const PPQ = 480;

/** General MIDI drum notes for the kit's sounds. The brushes play on the snare, with the drum channel set to the brush kit. */
export const GM_DRUMS: Record<DrumSound, number> = {
  kick: 36,
  rim: 37,
  snare: 38,
  hat: 42,
  pedal: 44,
  ride: 51,
  bell: 53,
  crash: 49,
  tomHigh: 50,
  tomLow: 45,
  brush: 38,
  brushTap: 38,
  conga: 63,
  congaLow: 64,
  congaSlap: 62,
  shaker: 70,
  cowbell: 56,
  guiro: 73,
  claves: 75,
};

/** Each track's channel, General MIDI program, pan (0 to 127) and name. Drums are on channel 10 (9 from 0). */
const PARTS: Record<Exclude<Track, "drums">, { channel: number; program: number; pan: number; name: string }> = {
  bass: { channel: 0, program: 32, pan: 64, name: "Bass" },
  piano: { channel: 1, program: 0, pan: 77, name: "Piano" },
  guitar: { channel: 2, program: 24, pan: 45, name: "Guitar" },
  melody: { channel: 3, program: 0, pan: 64, name: "Melody" },
  left: { channel: 4, program: 0, pan: 64, name: "Left hand" },
  guide: { channel: 5, program: 0, pan: 64, name: "Guide tones" },
};
const DRUM_CHANNEL = 9;
/** General MIDI's brush kit (program 41, 40 from 0), for styles that play brushes. */
const BRUSH_KIT = 40;
/** Wood blocks for the click: high on the downbeat. */
const CLICK_HIGH = 76;
const CLICK_LOW = 77;

const vlq = (n: number): number[] => {
  const out = [n & 0x7f];
  for (let v = n >> 7; v > 0; v >>= 7) out.unshift((v & 0x7f) | 0x80);
  return out;
};
const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const text = (s: string) => Array.from(new TextEncoder().encode(s));

/** One track's events at absolute ticks; sorted and written with delta times. Note-offs sort before note-ons at a tick. */
class TrackWriter {
  private events: { tick: number; order: number; bytes: number[] }[] = [];
  add(tick: number, bytes: number[], order = 1) {
    this.events.push({ tick: Math.max(0, Math.round(tick)), order, bytes });
  }
  bytes(): number[] {
    const sorted = this.events.map((e, i) => ({ ...e, i })).sort((a, b) => a.tick - b.tick || a.order - b.order || a.i - b.i);
    const body: number[] = [];
    let last = 0;
    for (const e of sorted) {
      body.push(...vlq(e.tick - last), ...e.bytes);
      last = e.tick;
    }
    body.push(0, 0xff, 0x2f, 0);
    return [...text("MTrk"), ...u32(body.length), ...body];
  }
}

const velocityOf = (v: number) => Math.min(127, Math.max(1, Math.round(v * 127)));

export interface MidiOptions {
  bpm: number;
  title: string;
  /** Each part's mixer level, 0 to 1 (0 when muted or silenced by a solo): a silent part is left out, the rest set its volume. */
  levels: Partial<Record<Mixable, number>>;
  metronome: boolean;
  clickMode: ClickMode;
}

/**
 * A standard MIDI file (format 1) of a schedule as the export plays it (`exportRun`): a tempo track with the meter, the
 * tempo and the ritard, then a track per part that sounds, at the beats the band plays them (swing, pushes and rolled
 * chords included), and the click (the count-in, and the metronome when it is on).
 */
export function scheduleToMidi(schedule: Schedule, o: MidiOptions): Uint8Array {
  const { events, end } = exportRun(schedule);
  const map = tempoMap(schedule, o.bpm);
  const ticks = (beat: number) => beat * PPQ;

  const tempo = new TrackWriter();
  tempo.add(0, [0xff, 0x03, ...vlq(text(o.title).length), ...text(o.title)]);
  tempo.add(0, [0xff, 0x58, 4, schedule.beatsPerBar, 2, 24, 8]);
  const setTempo = (beat: number, bpm: number) => {
    const us = Math.round(60_000_000 / bpm);
    tempo.add(ticks(beat), [0xff, 0x51, 3, (us >> 16) & 255, (us >> 8) & 255, us & 255]);
  };
  setTempo(0, o.bpm);
  // The ritard as a tempo change every half beat (the player's ramp is smooth; this is close enough to play along with).
  let previous = o.bpm;
  for (let b = 0; b <= end; b += 0.5) {
    const bpm = map.bpmAt(b);
    if (Math.abs(bpm - previous) > 0.05) setTempo(b, bpm);
    previous = bpm;
  }
  // Bar lines for a bar in its own meter ("2/4").
  let meter = schedule.beatsPerBar;
  for (const bar of schedule.bars) {
    const beats = bar.beats ?? schedule.beatsPerBar;
    if (beats !== meter) tempo.add(ticks(bar.startBeat), [0xff, 0x58, 4, beats, 2, 24, 8]);
    meter = beats;
  }

  const tracks: TrackWriter[] = [tempo];
  const heard = (t: Mixable) => (o.levels[t] ?? 1) > 0;
  const volume = (t: Mixable) => Math.min(127, Math.round(100 * (o.levels[t] ?? 1)));
  const byTrack = (t: Track) => events.filter((e) => e.track === t);
  /** Seconds of a rolled chord's offset, as beats where it sounds. */
  const offsetBeats = (e: NoteEvent, i: number) => ((e.offsets?.[i] ?? 0) * map.bpmAt(e.time)) / 60;
  const named = (w: TrackWriter, name: string) => w.add(0, [0xff, 0x03, ...vlq(text(name).length), ...text(name)], 0);

  for (const [track, part] of Object.entries(PARTS) as [Exclude<Track, "drums">, (typeof PARTS)[keyof typeof PARTS]][]) {
    const notes = byTrack(track).filter((e) => e.notes?.length);
    if (!notes.length || !heard(track)) continue;
    const w = new TrackWriter();
    const ch = part.channel;
    named(w, part.name);
    // A sound's own General MIDI program (an electric bass, a tenor sax) when the track's notes ask for one.
    const sound = notes.find((e) => e.sound && SOUNDS[e.sound].track === track)?.sound;
    const program = (sound && (SOUNDS[sound] as { midiProgram?: number }).midiProgram) ?? part.program;
    w.add(0, [0xc0 | ch, program], 0);
    w.add(0, [0xb0 | ch, 7, volume(track)], 0);
    w.add(0, [0xb0 | ch, 10, part.pan], 0);
    for (const e of notes)
      e.notes!.forEach((n, i) => {
        const on = ticks(e.time + offsetBeats(e, i));
        const off = Math.max(on + 1, ticks(e.time + e.duration));
        const vel = velocityOf(e.velocity * (e.levels?.[i] ?? 1) * (e.gain ?? 1));
        w.add(on, [0x90 | ch, n, vel]);
        w.add(off, [0x80 | ch, n, 0], 0);
      });
    tracks.push(w);
  }

  const drums = byTrack("drums").filter((e) => e.drum);
  if (drums.length && heard("drums")) {
    const w = new TrackWriter();
    named(w, "Drums");
    if (drums.some((e) => e.drum === "brush" || e.drum === "brushTap")) w.add(0, [0xc0 | DRUM_CHANNEL, BRUSH_KIT], 0);
    w.add(0, [0xb0 | DRUM_CHANNEL, 7, volume("drums")], 0);
    for (const e of drums) {
      const note = GM_DRUMS[e.drum!];
      w.add(ticks(e.time), [0x90 | DRUM_CHANNEL, note, velocityOf(e.velocity * (e.gain ?? 1))]);
      w.add(ticks(e.time + 0.1), [0x80 | DRUM_CHANNEL, note, 0], 0);
    }
    tracks.push(w);
  }

  const clicks = heard("metronome") ? exportClicks(schedule, end, o.metronome, o.clickMode) : [];
  if (clicks.length) {
    const w = new TrackWriter();
    named(w, "Click");
    for (const c of clicks) {
      const note = c.downbeat ? CLICK_HIGH : CLICK_LOW;
      w.add(ticks(c.time), [0x90 | DRUM_CHANNEL, note, c.downbeat ? 110 : 80]);
      w.add(ticks(c.time + 0.1), [0x80 | DRUM_CHANNEL, note, 0], 0);
    }
    tracks.push(w);
  }

  const header = [...text("MThd"), ...u32(6), 0, 1, (tracks.length >> 8) & 255, tracks.length & 255, (PPQ >> 8) & 255, PPQ & 255];
  return new Uint8Array([...header, ...tracks.flatMap((t) => t.bytes())]);
}
