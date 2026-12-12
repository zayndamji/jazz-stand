import type { Chart, Section } from "./types";

/**
 * How a tune is played, apart from its changes: a chart file can keep the form to the tune's changes alone (the
 * iReal or Real Book chart, bar for bar) and put everything the band adds in `arrangement`, and the settings that
 * shape the band's playing in `feel`. `normalizeChart` turns such a file into the `Chart` the app plays: the same
 * sections, `play` marks and solo order a chart written the old way holds, so both kinds of file play alike.
 */
export interface Arrangement {
  /** Played once before the first chorus. */
  intro?: Section;
  /** Played after the last chorus, in order (a tag, then the final bar). */
  ending?: Section[];
  /**
   * What each solo chorus plays instead of the form, in order: a form section by its index (from 0), or a section
   * of its own (a vamp the record solos over). Left out, the solos play the form.
   */
  solos?: (number | Section)[];
  /** Played once, after the first chorus's head and before the solos (A Night in Tunisia's interlude and break). */
  afterHead?: Section[];
  /** What the last chorus of a song that ends plays instead of the form: a head played differently on the way out. */
  outHead?: Section[];
  /** The backing style of the form sections with a label, when it isn't the chart's: `{ "B": "swing" }` for a swing bridge. */
  styles?: Record<string, string>;
  /** The style every solo chorus plays in (the head keeps its sections' styles). */
  soloStyle?: string;
}

/**
 * Settings every style honours: how the piano comps, the heads in two, a pedal, how hard the band swings, how busy
 * it plays, sticks or brushes. They fold into the chart's own fields (`comp`, `twoFeel`, `pedal`, `swing`,
 * `density`, `drums`).
 */
export interface ChartFeel {
  comp?: Chart["comp"];
  twoFeel?: boolean;
  pedal?: string;
  swing?: number;
  density?: number;
  drums?: Chart["drums"];
}

/** A chart as written in a file: the app's `Chart`, or one with its form, `arrangement` and `feel` kept apart. */
export type ChartFile = Chart & { arrangement?: Arrangement; feel?: ChartFeel };

/**
 * The `Chart` a file describes. A file without `arrangement` or `feel` is returned as it is. With them: the
 * form's sections take their label's style, the solo sections and the after-head and out-head passages are added
 * after the form with their `play` marks, the solos' order is the arrangement's, and `feel` fills the chart's fields.
 */
export function normalizeChart(file: ChartFile): Chart {
  const { arrangement: a, feel, ...rest } = file;
  const chart: Chart = { ...rest };
  if (feel) {
    if (feel.comp !== undefined) chart.comp = feel.comp;
    if (feel.twoFeel !== undefined) chart.twoFeel = feel.twoFeel;
    if (feel.pedal !== undefined) chart.pedal = feel.pedal;
    if (feel.swing !== undefined) chart.swing = feel.swing;
    if (feel.density !== undefined) chart.density = feel.density;
    if (feel.drums !== undefined) chart.drums = feel.drums;
  }
  if (!a) return chart;
  if (a.intro) chart.intro = a.intro;
  if (a.ending) chart.ending = a.ending;
  if (a.soloStyle) chart.soloStyle = a.soloStyle;
  const styled = (s: Section): Section => (a.styles?.[s.label] ? { ...s, style: a.styles[s.label] } : s);
  // With an out-head the form plays only in the first chorus, so the solos can't name its sections: they take copies.
  const outHead = !!a.outHead?.length;
  const solos = a.solos ?? (outHead ? chart.form.map((_, k) => k) : undefined);
  // Solo sections all of their own (or copies): the form plays in the heads only, and the `play` marks say it all.
  const ownSolos = !!solos && (outHead || solos.every((x) => typeof x !== "number"));
  const form = chart.form.map(styled).map((s): Section => (outHead ? { ...s, play: "first" } : ownSolos ? { ...s, play: "head" } : s));
  const added: Section[] = [];
  const add = (s: Section) => form.length + added.push(s) - 1;
  for (const s of a.afterHead ?? []) add({ ...styled(s), play: "first" });
  const soloOrder = solos?.map((item) => (typeof item !== "number" ? add({ ...styled(item), play: "solos" }) : outHead ? add({ ...form[item], play: "solos" }) : item));
  for (const s of a.outHead ?? []) add({ ...styled(s), play: "last" });
  chart.form = [...form, ...added];
  if (soloOrder && !ownSolos) chart.soloOrder = soloOrder;
  return chart;
}
