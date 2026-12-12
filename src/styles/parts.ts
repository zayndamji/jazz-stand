import type { TimelineBar } from "../engine/timeline";
import { band, type Band, type BandOptions } from "./band";
import { keepInRange } from "./context";
import type { ChorusPlan } from "./feel";
import type { Feel, NoteEvent, Style, Track } from "./types";

/**
 * A style built from parts: a bass player, a piano or guitar player, a drummer, each a function that plays one bar.
 * The runner sets the band up (band.ts), works out each bar's shared facts once (`Moment`), plays the last bar with
 * the style's ending and every other bar with each part in turn, in the order the style lists them. A part keeps
 * its own memory from bar to bar; what the parts tell each other (the bass under the piano, the bass's figure for
 * the kick) goes through the shared `BandState` and the bar's `Moment`.
 *
 * A recipe (src/styles/recipes/) is a list of parts with their patterns: a new style picks players and gives them
 * its grooves, instead of a new file of code.
 */

/** What the parts share across bars. */
export interface BandState {
  /** The piano's last voicing, for voice leading. */
  piano: number[] | null;
  /** The guitar's last voicing. */
  guitar: number[] | null;
  /** The bass's last note. */
  bassNote: number;
  /** The bass note sounding at the end of the previous bar (it rings under a tie). */
  lastBass: number;
  /** The note the previous bar's approach aimed at, where this bar's line starts (see swing.ts `landing`). */
  planned: number | null;
  /** The comping pushed this bar's downbeat ahead into the previous bar (it isn't played again). */
  pushedIn: boolean;
  /** Anything else a style's parts pass on from bar to bar. */
  [more: string]: unknown;
}

/** A playing run of a style: the band, the feel, the bars that hold music and the shared state. */
export interface Run {
  kit: Band;
  /** The run's seed, for a part that keeps its own random sequence (the bossa guitarist's hand). */
  seed: number;
  feel: Feel;
  music: TimelineBar[];
  state: BandState;
  straight: boolean;
}

/** One bar as every part sees it, worked out once by the style before the parts play. */
export interface Moment {
  bar: TimelineBar;
  /** Index into `Run.music`. */
  i: number;
  /** The bar's first beat. */
  t: number;
  next: TimelineBar | undefined;
  prev: TimelineBar | undefined;
  /** The bar's velocity factor (shape.ts `BarShape.intensity`). */
  lift: number;
  plan: ChorusPlan;
  inPhrase: number;
  phraseEnd: boolean;
  shout: boolean;
  /** A solo chorus (solo or peak), not a head. */
  solo: boolean;
  /** The bar's swing ratio (0.5 straight). */
  sw: number;
  /** Set by a part to end the bar there: the parts after it don't play (a bar with nothing to play). */
  stop?: boolean;
  /** Where this bar's bass notes start in the event list (set by the bass part when it starts the bar). */
  bassFrom?: number;
  /** What a part tells the parts after it in this bar (the bass's figure for the kick, the bass under each beat for the piano). */
  [more: string]: unknown;
}

/** A part: made once per run (it must not draw from `random` while being made), then called for each bar. */
export type Part = (run: Run) => (m: Moment) => void;

export interface PartStyle {
  id: string;
  name: string;
  band: Track[];
  meters?: number[];
  twoFeel?: boolean;
  mix?: Partial<Record<Track, number>>;
  /** How the band is set up (band.ts). */
  setup?: BandOptions;
  /** The shared state's starting values (the bass's home note). */
  state?: Partial<BandState>;
  /** Made once per run: works out each bar's `Moment` (and does the style's per-bar bookkeeping, the clock and the drum level). */
  moment: (run: Run) => (bar: TimelineBar, i: number) => Moment;
  /** The last bar, played in place of the parts. */
  ending?: Part;
  /** The parts, played in this order every bar. */
  parts: Part[];
  /** Turns the run's events into the style's notes (the default keeps notes in range and sorts them). */
  finish?: (run: Run) => NoteEvent[];
}

/** A Style that plays a part style. */
export function partStyle(def: PartStyle): Style {
  return {
    id: def.id,
    name: def.name,
    band: def.band,
    ...(def.meters && { meters: def.meters }),
    ...(def.twoFeel && { twoFeel: def.twoFeel }),
    ...(def.mix && { mix: def.mix }),
    generate(bars, seed, feel) {
      const kit = band(bars, seed, feel, def.setup);
      if (!kit.music.length) return kit.events;
      const state: BandState = { piano: null, guitar: null, bassNote: 40, lastBass: 40, planned: null, pushedIn: false, ...def.state };
      const run: Run = { kit, seed, feel, music: kit.music, state, straight: feel?.variation === "straight" };
      const momentOf = def.moment(run);
      const ending = def.ending?.(run);
      const players = def.parts.map((p) => p(run));
      kit.music.forEach((bar, i) => {
        const m = momentOf(bar, i);
        if (bar.final && ending) return ending(m);
        for (const play of players) {
          play(m);
          if (m.stop) break;
        }
      });
      return def.finish ? def.finish(run) : keepInRange(kit.events).sort((a, b) => a.time - b.time);
    },
  };
}
