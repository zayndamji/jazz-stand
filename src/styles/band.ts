import type { TimelineBar } from "../engine/timeline";
import { timing, type POCKETS } from "./feel";
import { seededRandom } from "./random";
import type { DrumSound, Feel, NoteEvent } from "./types";

/** A timing pocket in feel.ts (`POCKETS`): where a part sits against the beat and how much it wanders. */
export type PocketName = keyof typeof POCKETS;

/** Which timing pocket each drum plays in, unless a style names its own: cymbals with the ride, skins with the snare, toms and crash as fills. */
export const DRUM_POCKETS: Record<DrumSound, PocketName> = {
  ride: "ride", bell: "ride", hat: "hat", pedal: "pedal", kick: "kick", snare: "snare", rim: "snare", tomHigh: "fill", tomLow: "fill", crash: "fill", brush: "snare", brushTap: "snare",
  conga: "snare", congaLow: "snare", congaSlap: "snare", shaker: "hat", cowbell: "ride", guiro: "hat", claves: "snare",
};

export interface BandOptions {
  /** Tempo for the timing when the feel leaves it out (a test calling a style without one). */
  tempo?: number;
  /** The default spread `human` gives a velocity (0.08; the ballad's lighter touch takes 0.06). */
  spread?: number;
  /** Where each drum sits in time (`DRUM_POCKETS` when left out). */
  pocket?: Record<DrumSound, PocketName>;
  /** Keep every placed note at or after the first bar's start, so nothing is pushed ahead of the music (`place`). */
  clamp?: boolean;
  /** How long a drum hit lasts in beats (0.25; the synthesized brushes take 0.5). */
  drumLength?: number;
  /**
   * A level factor for the ride and the closed hi-hat, which then follow `cymbalLevel` (a style's own smoothed
   * chorus level) instead of the drum level: swing lifts its cymbals 2 dB. Left out, every drum follows the drum level.
   */
  cymbals?: number;
}

/**
 * What every style sets up before it plays a bar: a seeded random sequence, a humanized velocity, the
 * timing pockets, the bars that hold music (the count-in left out), the event list and a drum helper
 * that carries the chorus's drum level. One implementation, so a style holds only what it plays.
 * Nothing here draws from `random` until a style calls it, so a style keeps its own sequence of draws.
 */
export function band(bars: TimelineBar[], seed: number, feel: Feel | undefined, options: BandOptions = {}) {
  const random = seededRandom(seed);
  const spread = options.spread ?? 0.08;
  const human = (v: number, s = spread) => Math.min(1, Math.max(0.05, v + (random() - 0.5) * s));
  const tempo = feel?.tempo ?? options.tempo ?? 120;
  const clock = timing(random, tempo);
  const events: NoteEvent[] = [];
  const music = bars.filter((b) => !b.countIn);
  const first = music[0]?.startBeat ?? 0;
  /** A time in beats moved into a part's pocket (never before the first bar, for a style that clamps). */
  const place = options.clamp
    ? (time: number, part: PocketName) => Math.max(first, time + clock.at(part))
    : (time: number, part: PocketName) => time + clock.at(part);
  const pocket = options.pocket ?? DRUM_POCKETS;
  const length = options.drumLength ?? 0.25;
  const cymbals = options.cymbals;
  const kit = {
    random,
    human,
    clock,
    tempo,
    events,
    music,
    first,
    place,
    /** The chorus's drum level (feel.ts `drumGain`), as a gain that leaves the sample layer alone; set once a bar. */
    drumLevel: 1,
    /** The ride's and hi-hat's own level, for a style that sets `cymbals`. */
    cymbalLevel: 1,
    drum(time: number, sound: DrumSound, velocity: number, s = spread) {
      events.push({ track: "drums", drum: sound, time: place(time, pocket[sound]), duration: length, velocity: human(velocity, s), gain: cymbals !== undefined && (sound === "ride" || sound === "hat") ? cymbals * kit.cymbalLevel : kit.drumLevel });
    },
  };
  return kit;
}

export type Band = ReturnType<typeof band>;
