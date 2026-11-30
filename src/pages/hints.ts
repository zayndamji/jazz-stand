import { transposeSymbol } from "../chart/chords";
import { chordHint, type ChordHint } from "../chart/hints";
import { fold, type TimelineBar, type TimelineChord } from "../engine/timeline";

/** The hints for the place the band is at: the chord sounding and the next one to come. */
export interface BarHints {
  now: ChordHint;
  next: ChordHint | null;
  /** When the next chord comes: "beat 3" (in this bar), "next bar", "in 2 bars". */
  nextWhen: string | null;
}

/** How the page prints chords: the instrument's offset and the major key a bar's chords are spelled in. */
export interface Printing {
  /** Half steps from concert pitch up to the written part. */
  offset: number;
  /** The spelling key (a pitch class) for a bar in this transposition. */
  spellFor: (transpose: number) => number;
}

/** The chords after a beat, in order: each with its bar, wrapping at the end to `loopBar`, the first bar of the repeating copy. */
function* chordsAfter(bars: TimelineBar[], index: number, beat: number, ahead: number, loopBar: number | null): Generator<{ chord: TimelineChord; bar: TimelineBar; bars: number }> {
  const at = (i: number) => (i < bars.length ? bars[i] : loopBar !== null && bars.length > loopBar ? bars[loopBar + ((i - bars.length) % (bars.length - loopBar))] : undefined);
  for (let i = index; i <= index + ahead; i++) {
    const b = at(i);
    if (!b || b.countIn) return;
    for (const c of b.chords) if (i > index || c.beat > beat + 1e-6) yield { chord: c, bar: b, bars: i - index };
  }
}

/** The chord sounding at a beat (the last that starts at or before it). */
const soundingAt = (bar: TimelineBar, beat: number) => {
  let found: TimelineChord | undefined;
  for (const c of bar.chords) if (c.beat <= beat + 1e-6) found = c;
  return found;
};

/**
 * The hints at a beat of a timeline: the chord sounding and the next different one within two bars, each with its
 * tones and scale (the scale chosen with the chord after it), printed as the page prints them: for the instrument
 * (`offset`) and spelled in each bar's key. Null when nothing is sounding (the count-in).
 */
export function hintsAt(bars: TimelineBar[], index: number, beat: number, print: Printing, loopBar: number | null = null): BarHints | null {
  const bar = bars[index];
  const now = bar && !bar.countIn ? soundingAt(bar, beat) : undefined;
  if (!bar || !now) return null;
  const printed = (c: TimelineChord, b: TimelineBar) => transposeSymbol(c.chord.symbol, fold(print.offset), print.spellFor(b.transpose));
  const nextOf = (index: number, beat: number, symbol: string) => {
    for (const n of chordsAfter(bars, index, beat, 2, loopBar)) if (n.chord.attack && n.chord.chord.symbol !== symbol) return n;
    return null;
  };
  const next = nextOf(index, now.beat, now.chord.symbol);
  const nextSymbol = next ? printed(next.chord, next.bar) : null;
  // The chord after the next one chooses its scale, as the current chord's is chosen by the next.
  const after = next ? nextOf(next.bar.index, next.chord.beat, next.chord.chord.symbol) : null;
  const nowSymbol = printed(now, bar);
  return {
    now: chordHint(nowSymbol, print.spellFor(bar.transpose), nextSymbol),
    next: next && nextSymbol ? chordHint(nextSymbol, print.spellFor(next.bar.transpose), after ? printed(after.chord, after.bar) : null) : null,
    nextWhen: next ? (next.bars === 0 ? `beat ${Math.floor(next.chord.beat) + 1}` : next.bars === 1 ? "next bar" : `in ${next.bars} bars`) : null,
  };
}
