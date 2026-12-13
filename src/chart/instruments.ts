/**
 * Transposing instruments. The backing track always plays in concert pitch;
 * the chart is printed for the player's instrument.
 */
export interface Instrument {
  id: string;
  name: string;
  /** Semitones from concert pitch up to the written pitch's key (the key and chords fold this to within a tritone). */
  offset: number;
  /** Octaves the written notes sit above that fold (a tenor part an octave over a B♭ lead sheet). */
  octaves?: number;
}

export const INSTRUMENTS: Instrument[] = [
  { id: "C", name: "Concert (C)", offset: 0 },
  { id: "Bb", name: "B♭ (trumpet, tenor sax, clarinet)", offset: 2 },
  { id: "Eb", name: "E♭ (alto, baritone sax)", offset: 9 },
  { id: "F", name: "F (horn)", offset: 7 },
  // Parts written over an octave from concert: a tenor sax a ninth up (an octave over a B♭ lead sheet, where its range
  // reads on the staff), a baritone sax an octave and a sixth up.
  { id: "tenor", name: "Tenor sax (B♭, a ninth up)", offset: 2, octaves: 1 },
  { id: "bari", name: "Baritone sax (E♭, an octave and a sixth up)", offset: 9, octaves: 2 },
];

/**
 * Soloists a transcription can name (`transcription.instrument`, matched by `name`): the part its page prints by default
 * (`part`, an `INSTRUMENTS` id, so a horn player reads the notes they finger) and the sampled sound its line plays on
 * (`sound`, a `SOUNDS` name in src/audio/sounds.ts) where the site has one; else the piano. The first that matches
 * wins. Adding a soloist is an entry here (a sound also needs its samples and a `SOUNDS` entry).
 */
export const SOLOISTS: { name: RegExp; part?: string; sound?: string }[] = [
  { name: /tenor sax/i, part: "tenor", sound: "tenor" },
  { name: /baritone sax|bari sax/i, part: "bari" },
  { name: /alto sax/i, part: "Eb" },
  { name: /soprano sax|trumpet|cornet|flugelhorn|clarinet/i, part: "Bb" },
];

const soloist = (name: string | undefined) => (name ? SOLOISTS.find((s) => s.name.test(name)) : undefined);

/** The instrument a transcription prints for by default; undefined for a soloist who reads concert (a pianist). */
export const soloistInstrument = (name: string | undefined): string | undefined => soloist(name)?.part;

/** The sampled sound a transcription's line plays on in place of the piano, where the site has one. */
export const soloistSound = (name: string | undefined): string | undefined => soloist(name)?.sound;

/** Half steps the lead sheet's notes move for a transposition of `folded` half steps (within a tritone) on this
 * instrument: the octave its written part sits in kept (a tenor part an octave over a B♭ one). */
export const sheetShift = (folded: number, instrument: Instrument) => folded + 12 * (instrument.octaves ?? 0);
