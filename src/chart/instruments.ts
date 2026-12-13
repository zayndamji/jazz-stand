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
  // A tenor part is written a ninth over concert, an octave above a B♭ lead sheet, where the horn's range reads on the staff.
  { id: "tenor", name: "Tenor sax (B♭, a ninth up)", offset: 2, octaves: 1 },
];

/**
 * The instrument a transcription prints for by default: the soloist's own part, so a tenor player reads the notes they
 * finger. Undefined for a soloist who reads concert (a pianist) or an instrument not listed.
 */
export function soloistInstrument(name: string | undefined): string | undefined {
  const n = (name ?? "").toLowerCase();
  if (/tenor sax/.test(n)) return "tenor";
  if (/alto sax/.test(n)) return "Eb";
  if (/trumpet|cornet|flugelhorn|clarinet|soprano sax/.test(n)) return "Bb";
  return undefined;
}

/** The sampled sound a transcription's line plays on in place of the piano, for a soloist the site has samples of. */
export function soloistSound(name: string | undefined): "tenor" | undefined {
  return /tenor sax/.test((name ?? "").toLowerCase()) ? "tenor" : undefined;
}

/** Half steps the lead sheet's notes move for a transposition of `folded` half steps (within a tritone) on this
 * instrument: the octave its written part sits in kept (a tenor part an octave over a B♭ one). */
export const sheetShift = (folded: number, instrument: Instrument) => folded + 12 * (instrument.octaves ?? 0);
