import { Interval, Note } from "tonal";
import { displayParts, parseChord, type ParsedChord } from "./chords";
import { chordScale, scaleIntervals, type ChordScale } from "./scales";

/** One note of a chord, spelled from its written root. */
export interface ChordTone {
  /** "F♯", "B♭" */
  name: string;
  /** Pitch class, 0 = C. */
  pc: number;
  /** Its place in the chord: "R", "♭3", "5", "♭7", "9". */
  degree: string;
}

/** What the hints show for one chord: its name, its tones and a scale that fits it. */
export interface ChordHint {
  /** The symbol as printed ("Dm7"), in the key the music is printed in. */
  symbol: string;
  /** Root, quality and bass for drawing the name like the chart does. */
  parts: { root: string; quality: string; bass: string };
  tones: ChordTone[];
  scale: ChordScale & { /** The scale's pitch classes from the root. */ pcs: number[] };
}

const pretty = (n: string) => n.replace(/##/g, "𝄪").replace(/#/g, "♯").replace(/b/g, "♭");

/** A chord interval as a degree: "1P" is "R", "3m" "♭3", "5A" "♯5", "7d" "𝄫7", "9M" "9". */
export function degreeName(interval: string): string {
  const m = /^(\d+)([PMmdA])$/.exec(interval);
  if (!m) return interval;
  const [, n, q] = m;
  if (n === "1") return "R";
  if (q === "A") return `♯${n}`;
  if (q === "m") return `♭${n}`;
  // A diminished 7th is a double flat; a diminished 5th (or 4th, 12th) one flat.
  if (q === "d") return n === "7" ? `𝄫${n}` : `♭${n}`;
  return n;
}

/** A chord's tones from its root, each spelled by its interval (D♭7 is D♭ F A♭ C♭, not B). */
export function chordTones(chord: ParsedChord, rootName: string): ChordTone[] {
  return chord.intervalNames.map((interval) => {
    const name = Note.transpose(rootName, interval);
    return { name: pretty(name), pc: (chord.root + (Interval.semitones(interval) ?? 0) + 120) % 12, degree: degreeName(interval) };
  });
}

/**
 * The hint for a chord symbol as printed: its tones and its scale (`chordScale`, which `next` can choose, a dominant
 * into minor taking Phrygian dominant). `keyPc` is the major key the symbol is spelled in.
 */
export function chordHint(symbol: string, keyPc: number, next?: string | null): ChordHint {
  const chord = parseChord(symbol);
  const root = symbol.match(/^[A-G][#b]?/)![0];
  const after = next ? parseChord(next) : null;
  const scale = chordScale(chord, root, keyPc, after);
  const keyed = chord.key === undefined ? { ...chord, key: keyPc } : chord;
  const pcs = scaleIntervals(keyed, after).map((i) => (chord.root + i) % 12);
  return { symbol, parts: displayParts(symbol), tones: chordTones(chord, root), scale: { ...scale, pcs } };
}
