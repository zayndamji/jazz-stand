import type { Mixable } from "../audio/player";
import type { ChordHint } from "../chart/hints";
import type { Chart } from "../chart/types";
import type { MelodyMode } from "../engine/melody";
import type { BarRange, BarRef, ChartBar } from "../engine/timeline";
import type { BarHints } from "../pages/hints";

/** How much the chord panel shows: everything, the chord tones without the scale, the names only, or nothing. */
export type PanelLevel = "full" | "tones" | "names" | "hidden";

/** How chord tones and scales show: rows of note names, a keyboard, or the keyboard over the rows. */
export type ChordView = "rows" | "keys" | "both";

/** What the band repeats: one form section, or a run of bars. */
export type SessionLoop = { section: number } | { range: BarRange };

/**
 * What a drill changes on the page for as long as it runs, on top of the tune's settings (which it never stores).
 */
export interface LearnView {
  /** Hide the chord symbols (and the guide tones and chord panel with them). */
  hideChords?: boolean;
  /** Hide where the band is: no lit bar, no loop shading, no bar number in the readout. */
  hidePlace?: boolean;
  /** Parts kept silent, on top of the mixer's mutes. */
  mute?: Mixable[];
  /** The melody setting, in place of the tune's. */
  melody?: MelodyMode;
  /** Half steps from the original key, in place of Transpose. */
  transpose?: number;
  /** How much the chord panel shows. */
  panel?: PanelLevel;
  /** Hold the panel on one chord (concert symbol, with the chord after it) instead of following the band. */
  pin?: { symbol: string; next: string | null };
  /** A click on a bar answers the drill instead of playing from it. */
  onBar?: (ref: BarRef) => void;
}

/** The tune page's band and chart, as the learn page's drills and panel use them. */
export interface Session {
  chart: Chart;
  bars: ChartBar[];
  headAvailable: boolean;
  status: "idle" | "loading" | "playing";
  tempo: number;
  /** A concert chord symbol as the page prints it: transposed, for the instrument, spelled in the key. */
  spell: (symbol: string) => string;
  /** A concert chord's tones and scale as the page prints them, the scale chosen with the chord after it. */
  hintFor: (symbol: string, next: string | null) => ChordHint;
  /** The chord sounding (or the band will start on) and the next, as printed. */
  hints: BarHints | null;
  /** Play a loop from its start, with the count-in; null plays the form from the top, choruses until stopped. */
  play: (loop: SessionLoop | null) => void;
  /** Stop the band and forget its place and loop. */
  stop: () => void;
  /** Show a run of bars as the loop, stopped (an answer). */
  showLoop: (loop: SessionLoop | null) => void;
  /** How the chord panel draws the notes (More's Chord tones, for every tune). */
  chordView: ChordView;
  /** The drill's view in force, if any. */
  view: LearnView | null;
  setView: (view: LearnView | null) => void;
  /** While a loop plays, which pass of it this is, from 1. */
  pass: number | null;
}
