import type { Track } from "../styles/types";
import type { SpriteSamplerOptions } from "./sprite";

/**
 * Sampled instruments a note can ask for (`NoteEvent.sound`) in place of its track's own: a style's electric bass, a
 * transcribed horn's line. Each is one sprite (`public/samples/<sprite>/<sprite>.mp3`, its regions in
 * `src/audio/sprites.json`, built by `scripts/make_sprites.py`) played by a sampler on its track's channel. Adding an
 * instrument is an entry here (and its samples); nothing else names it.
 */
export interface SoundDef {
  /** The sprite's name in sprites.json. */
  sprite: string;
  /** The track it stands in for, whose channel it plays on; a note on another track ignores it. */
  track: Exclude<Track, "drums">;
  /** Fetched with the band's files whenever a tune opens (a style plays it); else only when a page asks (`Player.needSound`). */
  preload?: boolean;
  /** The sampler's settings (release, tone, vibrato...): `SpriteSamplerOptions` past the buffer and regions. */
  options: Omit<SpriteSamplerOptions, "buffer" | "regions">;
  /** General MIDI program (from 0) a MIDI export gives the track when its notes ask for this sound. */
  midiProgram?: number;
}

export const SOUNDS = {
  // Karoryfer Pastabass, for the funk and rock styles (`bass: "electric"`); General MIDI's fingered electric bass.
  electric: { sprite: "ebass", track: "bass", preload: true, options: { release: 0.12 }, midiProgram: 33 },
  /*
   * VCSL's tenor saxophone, for a tenor transcription's line, shaped toward Stan Getz's tone on 'Tis Autumn (measured note
   * by note on the record's stem against a render, 2026-12-13; context/transcribing-a-horn.md): his long notes carry a
   * delayed vibrato (about 5.6 Hz) and ease off about 6 dB a second, and his tone has more breath between the harmonics
   * than the samples. The samples' harmonics are matched to his per note when they are fetched (scripts/
   * fetch_soloist_samples.py); the low-pass here follows each note's pitch and opens with velocity. A short release: a
   * horn stops when the breath does. His notes reach 6 dB under their peak 26 ms after they start (median of his notes after
   * a rest on the stem, 2026-12-15, measured as make_sprites.py measures a sample); the samples take 20 to 135 ms
   * (median 50), so each starts into its attack to match: `speak` 0.019, since the low-pass and the fade-in add about 6 ms in
   * a render (rendered, his notes after a rest then reach it at a median 25 ms, IQR 24 to 28; 50 ms, 34 to 76, before). The guitar, piano and bass samples already match their players
   * on the record (15 ms against 14 and 15).
   */
  tenor: {
    sprite: "tenor",
    track: "melody",
    options: {
      release: 0.08,
      speak: 0.019,
      brightness: { low: 4, high: 10, follow: true },
      vibrato: { rate: 5.6, cents: 36, delay: 0.25, rise: 0.25 },
      decay: 5,
      breath: { hz: 2200, db: -22 },
    },
    midiProgram: 66,
  },
} as const satisfies Record<string, SoundDef>;

export type SoundName = keyof typeof SOUNDS;

export const isSound = (name: string): name is SoundName => name in SOUNDS;
