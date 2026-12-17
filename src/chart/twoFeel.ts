import type { Chart } from "./types";

/**
 * Whether the head and out-head play in two when the tune doesn't say: yes for a standard in 4/4 below up tempo
 * (190 BPM, `UP_TEMPO` in src/styles/lines.ts), no for a twelve-bar blues. On the swing records studied
 * (context/style-study.md, 2026-12-16) Bye Bye Blackbird, Autumn Leaves and Remember play the head in two and walk
 * behind the solos; Freddie Freeloader and Tenor Madness, both blues, walk the head. Only styles that honour the
 * two-feel (swing) hear it.
 */
export function defaultTwoFeel(chart: Chart): boolean {
  if (chart.twoFeel !== undefined) return chart.twoFeel;
  const formBars = chart.form.reduce((n, s) => n + s.bars.length, 0);
  const blues = chart.comp === "blues" || formBars === 12;
  return chart.beatsPerBar === 4 && chart.tempo < 190 && !blues;
}
