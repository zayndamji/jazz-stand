/**
 * Spelled notes, intervals and chords for the Learn topics: a note keeps its letter, so a major 3rd above A♭ is C and
 * a diminished 5th above C is G♭ (not F♯), as a staff prints them.
 */

/** A spelled note: its letter (0 = C to 6 = B), its sharps (+) or flats (−), and its octave (C4 is middle C). */
export interface Note {
  letter: number;
  acc: number;
  octave: number;
}

const LETTERS = "CDEFGAB";
/** Half steps from C of each natural. */
const NATURAL = [0, 2, 4, 5, 7, 9, 11];

export const midiOf = (n: Note) => 12 * (n.octave + 1) + NATURAL[n.letter] + n.acc;

const ACC_TEXT: Record<number, string> = { [-2]: "𝄫", [-1]: "♭", 0: "", 1: "♯", 2: "𝄪" };
/** "E♭", "F♯", "B𝄫": the note's name without its octave. */
export const noteText = (n: Note) => LETTERS[n.letter] + ACC_TEXT[n.acc];
/** The same name for MusicXML and keys: its letter and alter. */
export const stepOf = (n: Note) => LETTERS[n.letter];

/** An interval by its letter steps (a 3rd is 2) and half steps. */
export interface Interval {
  id: string;
  name: string;
  /** Short name: "m3", "P5". */
  short: string;
  steps: number;
  semis: number;
}

/** The intervals the topic asks about, smallest first. A4 and d5 are both the tritone, spelled two ways. */
export const INTERVALS: Interval[] = [
  { id: "m2", name: "Minor 2nd", short: "m2", steps: 1, semis: 1 },
  { id: "M2", name: "Major 2nd", short: "M2", steps: 1, semis: 2 },
  { id: "m3", name: "Minor 3rd", short: "m3", steps: 2, semis: 3 },
  { id: "M3", name: "Major 3rd", short: "M3", steps: 2, semis: 4 },
  { id: "P4", name: "Perfect 4th", short: "P4", steps: 3, semis: 5 },
  { id: "A4", name: "Augmented 4th", short: "A4", steps: 3, semis: 6 },
  { id: "d5", name: "Diminished 5th", short: "d5", steps: 4, semis: 6 },
  { id: "P5", name: "Perfect 5th", short: "P5", steps: 4, semis: 7 },
  { id: "m6", name: "Minor 6th", short: "m6", steps: 5, semis: 8 },
  { id: "M6", name: "Major 6th", short: "M6", steps: 5, semis: 9 },
  { id: "m7", name: "Minor 7th", short: "m7", steps: 6, semis: 10 },
  { id: "M7", name: "Major 7th", short: "M7", steps: 6, semis: 11 },
  { id: "P8", name: "Octave", short: "P8", steps: 7, semis: 12 },
];
export const intervalById = (id: string) => INTERVALS.find((i) => i.id === id)!;

/** The note `steps` letters and `semis` half steps above (or below, with negatives) `n`. */
export function moveBy(n: Note, steps: number, semis: number): Note {
  const total = n.letter + steps;
  const letter = ((total % 7) + 7) % 7;
  const octave = n.octave + Math.floor(total / 7);
  const natural = 12 * (octave + 1) + NATURAL[letter];
  return { letter, octave, acc: midiOf(n) + semis - natural };
}

export const above = (n: Note, i: Pick<Interval, "steps" | "semis">) => moveBy(n, i.steps, i.semis);
export const below = (n: Note, i: Pick<Interval, "steps" | "semis">) => moveBy(n, -i.steps, -i.semis);

/** A chord quality: its notes above the root, as letter steps and half steps. */
export interface Quality {
  id: string;
  name: string;
  /** How a chart writes it after the root ("m7♭5"); "" for a major triad. */
  symbol: string;
  /** Voiced as players do, with tones left out (the 5th, a 13 chord's 11th): its tones aren't the whole chord. */
  voicing?: boolean;
  tones: { steps: number; semis: number }[];
}

const T = (steps: number, semis: number) => ({ steps, semis });

export const TRIADS: Quality[] = [
  { id: "maj", name: "Major", symbol: "", tones: [T(2, 4), T(4, 7)] },
  { id: "min", name: "Minor", symbol: "m", tones: [T(2, 3), T(4, 7)] },
  { id: "dim", name: "Diminished", symbol: "dim", tones: [T(2, 3), T(4, 6)] },
  { id: "aug", name: "Augmented", symbol: "aug", tones: [T(2, 4), T(4, 8)] },
];

/** Chords past the 7th: 9ths, 11ths and 13ths, and the dominant's alterations, voiced as a jazz chart means them (a 13 chord without its 5th and 11th). */
export const EXTENSIONS: Quality[] = [
  { id: "maj9", name: "Major 9th", symbol: "maj9", tones: [T(2, 4), T(4, 7), T(6, 11), T(8, 14)] },
  { id: "9", name: "Dominant 9th", symbol: "9", tones: [T(2, 4), T(4, 7), T(6, 10), T(8, 14)] },
  { id: "m9", name: "Minor 9th", symbol: "m9", tones: [T(2, 3), T(4, 7), T(6, 10), T(8, 14)] },
  { id: "13", name: "Dominant 13th", voicing: true, symbol: "13", tones: [T(2, 4), T(6, 10), T(8, 14), T(12, 21)] },
  { id: "m11", name: "Minor 11th", voicing: true, symbol: "m11", tones: [T(2, 3), T(6, 10), T(8, 14), T(10, 17)] },
  { id: "69", name: "Six-nine", voicing: true, symbol: "6/9", tones: [T(2, 4), T(5, 9), T(8, 14)] },
  { id: "7b9", name: "Flat 9", symbol: "7♭9", tones: [T(2, 4), T(4, 7), T(6, 10), T(8, 13)] },
  { id: "7s9", name: "Sharp 9", symbol: "7♯9", tones: [T(2, 4), T(4, 7), T(6, 10), T(8, 15)] },
  { id: "7s11", name: "Sharp 11", voicing: true, symbol: "7♯11", tones: [T(2, 4), T(6, 10), T(8, 14), T(10, 18)] },
  { id: "7b13", name: "Flat 13", voicing: true, symbol: "7♭13", tones: [T(2, 4), T(6, 10), T(12, 20)] },
  { id: "7alt", name: "Altered", voicing: true, symbol: "7alt", tones: [T(2, 4), T(6, 10), T(8, 15), T(12, 20)] },
];

export const SEVENTHS: Quality[] = [
  { id: "maj7", name: "Major 7th", symbol: "maj7", tones: [T(2, 4), T(4, 7), T(6, 11)] },
  { id: "7", name: "Dominant 7th", symbol: "7", tones: [T(2, 4), T(4, 7), T(6, 10)] },
  { id: "m7", name: "Minor 7th", symbol: "m7", tones: [T(2, 3), T(4, 7), T(6, 10)] },
  { id: "m7b5", name: "Half-diminished", symbol: "m7♭5", tones: [T(2, 3), T(4, 6), T(6, 10)] },
  { id: "dim7", name: "Diminished 7th", symbol: "dim7", tones: [T(2, 3), T(4, 6), T(6, 9)] },
  { id: "mMaj7", name: "Minor-major 7th", symbol: "m(maj7)", tones: [T(2, 3), T(4, 7), T(6, 11)] },
];

/** A chord's notes from its root up, in root position. */
export const chordNotes = (root: Note, q: Quality): Note[] => [root, ...q.tones.map((t) => above(root, t))];

/** "C E G": a chord's spelling. */
export const spellingText = (notes: Note[]) => notes.map(noteText).join(" ");

/** A random whole number below `n`. */
const pick = (n: number, rand: () => number) => Math.min(n - 1, Math.floor(rand() * n));
export const choose = <T>(items: readonly T[], rand: () => number): T => items[pick(items.length, rand)];

export function shuffled<T>(items: T[], rand: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = pick(i + 1, rand);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** The roots a question starts from: the naturals and the sharps and flats a chart uses most. */
const ROOT_NAMES: [letter: number, acc: number][] = [
  [0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [5, 0], [6, 0],
  [6, -1], [2, -1], [5, -1], [1, -1], [4, -1], [3, 1], [0, 1],
];

/** Whether every note can be written with at most one sharp or flat. */
const plain = (notes: Note[]) => notes.every((n) => Math.abs(n.acc) <= 1);

/** Where a written question sits: around the treble staff (E4 to F5) or the bass staff (G2 to A3), so few ledger lines. */
export type Clef = "treble" | "bass";
const STAFF_BOTTOM: Record<Clef, Note> = { treble: { letter: 2, acc: 0, octave: 4 }, bass: { letter: 4, acc: 0, octave: 2 } };
/** Letter positions from a clef's bottom line (0) up: the staff's top line is 8. */
export const staffPosition = (n: Note, clef: Clef) => n.letter + 7 * n.octave - (STAFF_BOTTOM[clef].letter + 7 * STAFF_BOTTOM[clef].octave);

/**
 * A root for a question whose notes are `build(root)`: spelled with at most one sharp or flat each and, for a staff,
 * all within `ledgers` ledger lines under and over it. Null if no root fits (it always does for these topics).
 */
export function pickRoot(build: (root: Note) => Note[], rand: () => number, clef: Clef | null, ledgers = 1, ok?: (notes: Note[]) => boolean): Note | null {
  const octaves = clef === "bass" ? [2, 3] : [3, 4, 5];
  const roots = shuffled(
    ROOT_NAMES.flatMap(([letter, acc]) => octaves.map((octave) => ({ letter, acc, octave }))),
    rand,
  );
  for (const root of roots) {
    const notes = build(root);
    if (!plain(notes) || (ok && !ok(notes))) continue;
    if (clef) {
      if (notes.some((n) => staffPosition(n, clef) < -2 * ledgers || staffPosition(n, clef) > 8 + 2 * ledgers)) continue;
    } else {
      // To hear: the lowest note between G2 and G4, the highest under C6.
      const low = Math.min(...notes.map(midiOf));
      const high = Math.max(...notes.map(midiOf));
      if (low < 43 || low > 67 || high > 84) continue;
    }
    return root;
  }
  return null;
}

/** Spellings that look right and aren't, for "Spell it": the same sounds with a wrong letter, or one note off by a half step. */
export function wrongSpellings(right: Note[], rand: () => number, count: number, respell = true): Note[][] {
  const key = (ns: Note[]) => ns.map(noteText).join(" ");
  const seen = new Set([key(right)]);
  const out: Note[][] = [];
  const add = (ns: Note[]) => {
    if (out.length >= count || !ns.every((n) => Math.abs(n.acc) <= 2) || seen.has(key(ns))) return;
    seen.add(key(ns));
    out.push(ns);
  };
  const others = shuffled(
    right.flatMap((_, i) => (i === 0 ? [] : [i])),
    rand,
  );
  // One answer with a note respelled on the next letter (C E A♭ for C augmented): the right sound, the wrong name, so
  // spelling can't be answered by sound alone. Left out where another spelling is also fair (a symmetric scale).
  if (respell)
    for (const i of others) {
      for (const d of shuffled([1, -1], rand)) add(right.map((m, j) => (j === i ? moveBy(right[i], d, 0) : m)));
      if (out.length) break;
    }
  // The rest a note a half step off: the nearest wrong quality (a minor 3rd for a major one).
  for (const i of others) for (const d of shuffled([1, -1], rand)) add(right.map((n, j) => (j === i ? { ...n, acc: n.acc + d } : n)));
  return shuffled(out, rand);
}

/** Interval answers to pick from for "Spell it": the right note, its enharmonic on the wrong letter, and notes a half step off. */
export function wrongNotes(right: Note, rand: () => number, count: number): Note[] {
  const seen = new Set([noteText(right)]);
  const out: Note[] = [];
  const add = (n: Note) => {
    if (out.length >= count || Math.abs(n.acc) > 2 || seen.has(noteText(n))) return;
    seen.add(noteText(n));
    out.push(n);
  };
  for (const d of shuffled([1, -1], rand)) add(moveBy(right, d, 0));
  for (const d of shuffled([1, -1], rand)) add({ ...right, acc: right.acc + d });
  return shuffled(out, rand);
}

/** A scale: half steps from its root to each note, and the letters up each is spelled on (degree i is i letters up unless `steps` says otherwise). */
export interface ScaleDef {
  id: string;
  name: string;
  semis: number[];
  /** Letters up from the root, for scales of more or fewer than seven notes: the blues scale's F♯ is a 4th raised, not a G♭. */
  steps?: number[];
}

export const SCALE_DEFS: ScaleDef[] = [
  { id: "major", name: "Major", semis: [0, 2, 4, 5, 7, 9, 11] },
  { id: "natural", name: "Natural minor", semis: [0, 2, 3, 5, 7, 8, 10] },
  { id: "harmonic", name: "Harmonic minor", semis: [0, 2, 3, 5, 7, 8, 11] },
  { id: "melodic", name: "Melodic minor", semis: [0, 2, 3, 5, 7, 9, 11] },
  { id: "dorian", name: "Dorian", semis: [0, 2, 3, 5, 7, 9, 10] },
  { id: "phrygian", name: "Phrygian", semis: [0, 1, 3, 5, 7, 8, 10] },
  { id: "lydian", name: "Lydian", semis: [0, 2, 4, 6, 7, 9, 11] },
  { id: "mixolydian", name: "Mixolydian", semis: [0, 2, 4, 5, 7, 9, 10] },
  { id: "locrian", name: "Locrian", semis: [0, 1, 3, 5, 6, 8, 10] },
  // Jazz scales.
  // The blue note as a ♭5 (G♭ in C), as it's most often written.
  { id: "blues", name: "Blues", semis: [0, 3, 5, 6, 7, 10], steps: [0, 2, 3, 4, 4, 6] },
  { id: "bebop", name: "Bebop dominant", semis: [0, 2, 4, 5, 7, 9, 10, 11], steps: [0, 1, 2, 3, 4, 5, 6, 6] },
  { id: "lydianDominant", name: "Lydian dominant", semis: [0, 2, 4, 6, 7, 9, 10] },
  // As the dominant's alterations: 1 ♭9 ♯9 3 ♯11 ♭13 ♭7.
  { id: "altered", name: "Altered", semis: [0, 1, 3, 4, 6, 8, 10], steps: [0, 1, 1, 2, 3, 5, 6] },
  // 1 2 3 ♯4 ♯5 ♭7: the dominant's 9, ♯11, ♯5 and ♭7.
  { id: "wholeTone", name: "Whole tone", semis: [0, 2, 4, 6, 8, 10], steps: [0, 1, 2, 3, 4, 6] },
  // Half step first, for a 7♭9 chord (whole step first is the scale for a dim7 chord).
  { id: "diminished", name: "Half-whole diminished", semis: [0, 1, 3, 4, 6, 7, 9, 10], steps: [0, 1, 1, 2, 3, 4, 5, 6] },
];
export const scaleById = (id: string) => SCALE_DEFS.find((s) => s.id === id)!;

/** A scale's seven notes from its root, spelled one letter each. */
export const scaleNotes = (root: Note, s: Pick<ScaleDef, "semis" | "steps">): Note[] => s.semis.map((semis, i) => moveBy(root, s.steps?.[i] ?? i, semis));
/** The same with the octave on top, as it's played or written up. */
export const scaleWithOctave = (root: Note, s: Pick<ScaleDef, "semis" | "steps">): Note[] => [...scaleNotes(root, s), moveBy(root, 7, 12)];

/** A key: its tonic, major or minor, and its signature (sharps as +, flats as −). */
export interface Key {
  tonic: Note;
  minor: boolean;
  fifths: number;
}

/** The major keys by signature, from 7 flats (C♭) to 7 sharps (C♯): each a 5th above the one before. */
const MAJOR_TONICS: [letter: number, acc: number][] = [
  [0, -1], [4, -1], [1, -1], [5, -1], [2, -1], [6, -1], [3, 0],
  [0, 0], [4, 0], [1, 0], [5, 0], [2, 0], [6, 0], [3, 1], [0, 1],
];

/** The key with a signature of `fifths` (−7 to 7), major or minor (its relative minor, a minor 3rd under). */
export function keyFor(fifths: number, minor: boolean, octave = 4): Key {
  const [letter, acc] = MAJOR_TONICS[fifths + 7];
  const major: Note = { letter, acc, octave };
  return { tonic: minor ? moveBy(major, -2, -3) : major, minor, fifths };
}

/** "E♭ major", "C minor". */
export const keyText = (k: Key) => `${noteText(k.tonic)} ${k.minor ? "minor" : "major"}`;

/** The sharps and flats in signature order: sharps F C G D A E B, flats the other way round (as letters, C = 0). */
const SHARP_ORDER = [3, 0, 4, 1, 5, 2, 6];
const FLAT_ORDER = [6, 2, 5, 1, 4, 0, 3];

/** The notes a signature sharpens or flattens, in order: "B♭ E♭ A♭". */
export const signatureNotes = (fifths: number): Note[] =>
  fifths >= 0 ? SHARP_ORDER.slice(0, fifths).map((letter) => ({ letter, acc: 1, octave: 4 })) : FLAT_ORDER.slice(0, -fifths).map((letter) => ({ letter, acc: -1, octave: 4 }));

/** How a signature changes a letter: +1, −1 or 0. */
export const keyAccidental = (letter: number, fifths: number) => (fifths > 0 && SHARP_ORDER.indexOf(letter) < fifths ? 1 : fifths < 0 && FLAT_ORDER.indexOf(letter) < -fifths ? -1 : 0);

/** "3 flats: B♭ E♭ A♭", "1 sharp: F♯", "No sharps or flats". */
export function signatureText(fifths: number): string {
  if (fifths === 0) return "No sharps or flats";
  const n = Math.abs(fifths);
  const kind = fifths > 0 ? (n === 1 ? "sharp" : "sharps") : n === 1 ? "flat" : "flats";
  return `${n} ${kind}: ${signatureNotes(fifths).map(noteText).join(" ")}`;
}

/** The degrees' names, from the tonic. A minor key's 7th is raised, as its dominant chord has it: the leading tone. */
export const DEGREE_NAMES = ["Tonic", "Supertonic", "Mediant", "Subdominant", "Dominant", "Submediant", "Leading tone"];

/** A key's seven degrees, spelled: major, or harmonic minor (the raised 7th). */
export const keyDegrees = (k: Key): Note[] => scaleNotes(k.tonic, scaleById(k.minor ? "harmonic" : "major"));

/** The key's I, IV, V and I chords (i, iv, V, i in minor), close triads over the tonic, to set the key by ear. */
export function cadence(k: Key): Note[][] {
  const d = keyDegrees(k);
  const up = (n: Note, octaves: number) => ({ ...n, octave: n.octave + octaves });
  const tonic = [d[0], d[2], d[4]];
  // IV and V voiced near the tonic chord: IV as 1 4 6 (second inversion), V as 7 2 5 (first inversion, the 7 below the tonic).
  const four = [d[0], d[3], d[5]];
  const five = [{ ...d[6], octave: d[6].octave - 1 }, d[1], d[4]];
  const withBass = (chord: Note[], bass: Note) => [up(bass, -1), ...chord];
  return [withBass(tonic, d[0]), withBass(four, d[3]), withBass(five, d[4]), withBass(tonic, d[0])];
}
