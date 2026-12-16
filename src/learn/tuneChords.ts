import { isMinorKey, keyPitchClass, parseBar, parseChord } from "../chart/chords";
import type { Chart } from "../chart/types";
import { chartBars } from "../engine/timeline";

/** A chord from a tune that belongs to its key: where it is, and its Roman numeral there. */
export interface TuneChord {
  title: string;
  /** The form's bar, from 1. */
  bar: number;
  /** The chord as the chart writes it, with ♭ and ♯ ("B♭m7♭5"). */
  symbol: string;
  /** "G minor", "B♭ major". */
  key: string;
  minor: boolean;
  /** Its root's degree in the key, from 0 (the tonic). */
  degree: number;
}

/** Half steps from the tonic to each degree's root: major, or minor with its 7th raised (the V and vii° of a minor key). */
const DEGREE_SEMIS = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 11] };
/** Each degree's triad in the key: major, minor or diminished. */
export const DIATONIC_TRIADS = { major: ["maj", "min", "min", "maj", "maj", "min", "dim"], minor: ["min", "dim", "maj", "min", "maj", "maj", "dim"] };

/** A chord's triad from its intervals under an octave: major, minor, diminished, or null (augmented, sus, power chord). */
function triadOf(intervals: number[]): string | null {
  const has = (x: number) => intervals.includes(x);
  if (has(4) && has(7)) return "maj";
  if (has(3) && has(7)) return "min";
  if (has(3) && has(6)) return "dim";
  return null;
}

const pretty = (s: string) => s.replace(/^([A-G])b/, "$1♭").replace(/^([A-G])#/, "$1♯").replace(/b(\d)/g, "♭$1").replace(/#(\d)/g, "♯$1");
const keyWords = (key: string) => `${pretty(key.replace(/m$/, ""))} ${isMinorKey(key) ? "minor" : "major"}`;

/**
 * The chords of each tune's form whose root is a degree of the tune's key and whose triad is that degree's own (Dm7 as
 * ii in C, G7 as V in C minor), each once per tune and bar. Slash chords and borrowed or secondary chords are left out.
 */
export function tuneChords(charts: Chart[]): TuneChord[] {
  const out: TuneChord[] = [];
  for (const chart of charts) {
    const tonic = keyPitchClass(chart.key);
    const minor = isMinorKey(chart.key);
    const mode = minor ? "minor" : "major";
    let bar = 0;
    const seen = new Set<string>();
    for (const b of chartBars(chart)) {
      if (b.ref.part !== "form") continue;
      bar++;
      const parsed = parseBar(b.text, chart.beatsPerBar);
      if (parsed.repeat) continue;
      for (const { symbol } of parsed.chords) {
        let c;
        try {
          c = parseChord(symbol);
        } catch {
          continue;
        }
        if (c.bass !== c.root) continue;
        const degree = DEGREE_SEMIS[mode].indexOf((c.root - tonic + 12) % 12);
        if (degree < 0 || triadOf(c.intervals.filter((x) => x < 12)) !== DIATONIC_TRIADS[mode][degree]) continue;
        const id = `${bar}:${symbol}`;
        if (seen.has(id)) continue;
        seen.add(id);
        out.push({ title: chart.title, bar, symbol: pretty(symbol), key: keyWords(chart.key), minor, degree });
      }
    }
  }
  return out;
}
