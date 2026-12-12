import type { Chart } from "../chart/types";
import type { Style } from "./types";

/**
 * Every style, found in src/styles/recipes/: a recipe file exports a style (`partStyle`), and dropping a new file
 * there adds it to the site. The menu lists the original styles in their usual order, then the rest by name.
 */
const recipes = import.meta.glob<Record<string, unknown>>("./recipes/*.ts", { eager: true });
const isStyle = (x: unknown): x is Style => !!x && typeof x === "object" && typeof (x as Style).id === "string" && typeof (x as Style).generate === "function";
const found = Object.values(recipes).flatMap((m) => Object.values(m).filter(isStyle));
const ORDER = ["ballad", "bossa", "latin", "swing", "waltz", "latin-waltz", "five"];
const rank = (s: Style) => (ORDER.includes(s.id) ? ORDER.indexOf(s.id) : ORDER.length);
found.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));

export const STYLES: Record<string, Style> = Object.fromEntries(found.map((s) => [s.id, s]));

/** True when the style can play bars of this many beats (4 unless it lists `meters`). */
export const playsMeter = (style: Style, beatsPerBar: number) => (style.meters ?? [4]).includes(beatsPerBar);

/** The styles that can play a chart's meter, in menu order. */
export const stylesFor = (chart: Chart): Style[] => Object.values(STYLES).filter((s) => playsMeter(s, chart.beatsPerBar));

/** A remembered or shared style id when it exists and plays the chart's meter, else the chart's own style. */
export const playableStyle = (chart: Chart, id: string): string => (STYLES[id] && playsMeter(STYLES[id], chart.beatsPerBar) ? id : chart.style);
