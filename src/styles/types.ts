import type { TimelineBar } from "../engine/timeline";

/**
 * "melody" is the lead line (the head, or a transcribed solo's right hand); "left" a transcribed pianist's left hand;
 * "guide" the guide-tone line the piano can play (`src/engine/guide.ts`).
 */
export type Track = "bass" | "piano" | "guitar" | "drums" | "melody" | "left" | "guide";
/**
 * "bell" is the ride cymbal's bell. "brush" is a sweep across the snare, "brushTap" a brush stroke on it; both are synthesized.
 * The hand percussion: "conga" an open tone on the conga, "congaLow" on the tumba, "congaSlap" a slap, "shaker", "cowbell",
 * "guiro" (a short scrape) and "claves".
 */
export type DrumSound =
  | "kick" | "rim" | "hat" | "pedal" | "ride" | "bell" | "snare" | "tomHigh" | "tomLow" | "crash" | "brush" | "brushTap"
  | "conga" | "congaLow" | "congaSlap" | "shaker" | "cowbell" | "guiro" | "claves";

/** One note or drum hit, timed in beats from the start of playback. */
export interface NoteEvent {
  track: Track;
  time: number;
  duration: number;
  velocity: number;
  /** MIDI notes for bass, piano and guitar. */
  notes?: number[];
  /** Seconds added to `time` for each note of `notes` (a rolled or spread chord). */
  offsets?: number[];
  /** Velocity factor for each note of `notes` (voicing: the top note louder). */
  levels?: number[];
  /** Seconds the notes fade after `duration` ends, in place of the instrument's own release (a piano's damper on a short chord). */
  release?: number;
  /**
   * A level factor on top of velocity, which leaves the sample layer (drums) or the tone (piano) as it is: a
   * style's cymbal balance, or a section in another style brought to the chosen style's mix (`playStyles`).
   */
  gain?: number;
  /** Which drum for the drums track. */
  drum?: DrumSound;
  /**
   * Another sampled instrument on the track: an electric bass in place of the upright on the bass track (a style's
   * `bass: "electric"`), or a tenor saxophone in place of the piano on the melody track (a tenor transcription's line).
   */
  sound?: "electric" | "tenor";
}

/** How the band should play beyond the chords, set per playback. */
export interface Feel {
  /** Tempo in BPM the notes are generated for: styles straighten the swing and thin out the comping as it gets faster. */
  tempo: number;
  /** Play the intro, the first chorus and the out-head in two (half-note bass, lighter drums), walking the solos. Styles without a two-feel ignore it. */
  twoFeel: boolean;
  /** The chart's comping colour (swing and bossa read it). */
  comp?: "sparse" | "busy" | "blues";
  /** Pitch class (0 to 11, in the chart's key before transposing) the bass holds under every chord (the chart's `pedal`). */
  pedal?: number;
  /** The swing ratio the chart asks for (`Chart.swing`), in place of the style's curve by tempo. */
  swing?: number;
  /** How busy the band plays (`Chart.density`), 1 the style's own. */
  density?: number;
  /** Brushes in place of sticks (`Chart.drums`). */
  drums?: "sticks" | "brushes";
  /**
   * "varied" (the default): the band develops over the performance, as a live band does.
   * "straight": the same groove every bar, one comping figure, steady dynamics; only the
   * end of the form is marked (a short fill and a crash), so the form can still be followed.
   */
  variation?: Variation;
  /**
   * The parts that will be heard (the chart's band, or the style's). A style may comp differently when a
   * part it writes is left out: bossa's piano moves above the guitar's register only when the guitar plays.
   * Left out, every part of the style's own band counts as playing.
   */
  band?: Track[];
}

export type Variation = "varied" | "straight";
export const VARIATIONS: Variation[] = ["varied", "straight"];

/**
 * A backing style turns the laid-out chart into notes. Styles only read the
 * timeline, so a new style is a new file and the engine stays the same.
 */
export interface Style {
  id: string;
  name: string;
  generate(bars: TimelineBar[], seed: number, feel: Feel): NoteEvent[];
  /** The parts this style plays unless a chart names its own `band`. */
  band: Track[];
  /** Beats per bar the style can play; 4 only when left out. */
  meters?: number[];
  /** True when the style honours `Feel.twoFeel`, so the page offers it. */
  twoFeel?: boolean;
  /** Level changes in dB for this style's band, on top of the player's defaults. */
  mix?: Partial<Record<Track, number>>;
  /**
   * The style's overall level in dB, added to every part of its band on top of `mix`, so that every style plays
   * about as loud as the others (set from measured loudness; `mix` sets the balance inside the band).
   */
  level?: number;
}
