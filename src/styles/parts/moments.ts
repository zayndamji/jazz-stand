import type { TimelineBar } from "../../engine/timeline";
import { drumGain, gauss } from "../feel";
import type { Moment, Run } from "../parts";
import { shapeBars, steadyBars } from "../shape";
import { EVEN_SWING, swingRatio } from "../lines";

export interface SwungOptions {
  /** The swing ratio by tempo (swing.ts `swingRatio` points); the even curve when left out. */
  curve?: [number, number][];
  /** How far the chorus plan moves the swing (the plan's `swing` times this). */
  depth?: number;
  /** The swing ratio stays inside these. */
  range?: [number, number];
}

/**
 * The usual bar: its shape (the chorus arc, or one steady level when straight), the drum level and the timing
 * clock moved on, and the swing ratio for the bar (a little harder as the band builds, with a hair of play).
 * Draws from `random` in this order: the shapes once a run, then each bar the clock and the swing.
 */
export function swung(options: SwungOptions = {}) {
  const depth = options.depth ?? 0.6;
  const [low, high] = options.range ?? [0.56, 0.72];
  return (run: Run) => {
    const { kit, feel, music, straight } = run;
    const shapes = straight ? steadyBars(music) : shapeBars(music, kit.random, true);
    const base = feel.swing ?? swingRatio(feel.tempo, options.curve ?? EVEN_SWING);
    return (bar: TimelineBar, i: number): Moment => {
      const { intensity: lift, plan, inPhrase, phraseEnd, shout } = shapes[i];
      kit.drumLevel = drumGain(bar, plan);
      kit.clock.bar();
      const sw = straight ? base : Math.min(high, Math.max(low, base + plan.swing * depth + gauss(kit.random) * 0.006));
      return { bar, i, t: bar.startBeat, next: music[i + 1], prev: music[i - 1], lift, plan, inPhrase, phraseEnd, shout, solo: plan.role === "solo" || plan.role === "peak", sw };
    };
  };
}

/**
 * A bar in straight eighths: its shape, the drum level and the clock, as `swung` but with no swing to draw
 * (`sw` is 0.5). Draws the shapes once a run, then the clock each bar.
 */
export function straightEighths() {
  return (run: Run) => {
    const { kit, music, straight } = run;
    const shapes = straight ? steadyBars(music) : shapeBars(music, kit.random, true);
    return (bar: TimelineBar, i: number): Moment => {
      const { intensity: lift, plan, inPhrase, phraseEnd, shout } = shapes[i];
      kit.drumLevel = drumGain(bar, plan);
      kit.clock.bar();
      return { bar, i, t: bar.startBeat, next: music[i + 1], prev: music[i - 1], lift, plan, inPhrase, phraseEnd, shout, solo: plan.role === "solo" || plan.role === "peak", sw: 0.5 };
    };
  };
}
