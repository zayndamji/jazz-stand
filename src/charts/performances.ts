/**
 * Performances: a solo transcription's notes as the soloist played them, in tunes/<id>/performance.json next to the
 * tune's lead sheet (gitignored, like the chart). Made by local/measure/transcribe/perform.py; format in
 * `Performance` (src/engine/performance.ts).
 */
import { validatePerformance, type Performance } from "../engine/performance";

const files = import.meta.glob(["../../tunes/*/performance.json", "../../examples/*/performance.json"], { import: "default" }) as Record<string, () => Promise<unknown>>;

const byId = new Map(Object.entries(files).map(([path, load]) => [path.split("/").at(-2)!, load]));

export function hasPerformance(chartId: string): boolean {
  return byId.has(chartId);
}

const loaded = new Map<string, Promise<Performance | null>>();

/** The tune's performance (read once), or null without one or when it can't be read. */
export function loadPerformance(chartId: string): Promise<Performance | null> {
  let found = loaded.get(chartId);
  if (!found) {
    const load = byId.get(chartId);
    found = load
      ? load()
          .then((p) => (validatePerformance(p).length ? null : (p as Performance)))
          .catch(() => null)
      : Promise.resolve(null);
    loaded.set(chartId, found);
  }
  return found;
}

