/**
 * The temporary archive (the maintainer, 2026-12-15): while the band is reworked style by style, the site shows only
 * the styles below and the tunes that play in nothing else, and no solo transcriptions. Everything else stays in the
 * repo and in tunes/, hidden on the dev server and left out of builds (vite.config.ts, `archive`).
 *
 * To bring a style back, add its id to SHOWN_STYLES; to bring the solos back, set SHOW_SOLOS. `JAZZ_STAND_ARCHIVE=1`
 * before `npm run dev` or `npm run build` shows everything for that run. Tests always see everything.
 */
export const SHOWN_STYLES: readonly string[] = ["swing", "ballad", "bossa"];
export const SHOW_SOLOS = false;

/** Every style a chart file names: its own, its sections' (`styles`, `style` on a section) and its solos'. */
export function chartStyles(file: unknown): string[] {
  const out: string[] = [];
  const walk = (x: unknown, key = "") => {
    if (typeof x === "string") {
      if (key === "style" || key === "soloStyle" || key === "styles") out.push(x);
    } else if (Array.isArray(x)) x.forEach((v) => walk(v, key === "styles" ? key : ""));
    else if (x && typeof x === "object") for (const [k, v] of Object.entries(x)) walk(v, key === "styles" ? "styles" : k);
  };
  walk(file);
  return out;
}

/** True when a chart file is archived: a solo transcription, or a tune with any part in a hidden style. */
export function isArchivedChart(file: unknown): boolean {
  if (!file || typeof file !== "object") return false;
  if (!SHOW_SOLOS && (file as { transcription?: unknown }).transcription) return true;
  return chartStyles(file).some((s) => !SHOWN_STYLES.includes(s));
}

declare const __SHOW_ARCHIVE__: boolean;
/** True when this run shows the archive too (set by vite.config.ts; tests and `JAZZ_STAND_ARCHIVE=1`). */
export const SHOW_ARCHIVE = typeof __SHOW_ARCHIVE__ !== "undefined" && __SHOW_ARCHIVE__;

/** True when the site offers this style. */
export const isShownStyle = (id: string) => SHOW_ARCHIVE || SHOWN_STYLES.includes(id);
