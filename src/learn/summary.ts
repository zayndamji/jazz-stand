import type { Chart } from "../chart/types";
import { DRILLS, drillById, type DrillDef } from "./drillDefs";
import type { Progress, TuneProgress } from "./progress";
import { chordItems, phrases, scaleItems } from "./questions";

/** How many things an item drill has for a chart: its scales, chords or 2-bar solo phrases. */
export function itemCount(def: DrillDef, chart: Chart): number {
  if (def.id === "scales") return scaleItems(chart).length;
  if (def.id === "chords") return chordItems(chart).length;
  if (def.id === "phrases") return chart.transcription ? phrases(chart, 2).length : 0;
  return 0;
}

const learnedIn = (levels: TuneProgress["drills"][string]) => Object.values(levels).filter((r) => r.right > 0).length;

/** A tune's record in a line: each drill practised, with what's learned or how many are right. */
export function progressWords(t: TuneProgress, chart: Chart): string {
  const parts: string[] = [];
  for (const def of DRILLS) {
    const levels = t.drills[def.id];
    if (!levels || !Object.keys(levels).length) continue;
    if (def.kind === "items") parts.push(`${def.name} ${Math.min(learnedIn(levels), itemCount(def, chart))} of ${itemCount(def, chart)}`);
    else {
      const all = Object.values(levels);
      parts.push(`${def.name} ${all.reduce((n, r) => n + r.right, 0)} of ${all.reduce((n, r) => n + r.tries, 0)} right`);
    }
  }
  return parts.join(" · ") || "Opened, no practice yet";
}

/** Questions answered at least this often, and right less than this share of the time, are worth more work. */
const MIN_TRIES = 3;
const WEAK = 0.75;

export interface Weak {
  chart: Chart;
  text: string;
  score: number;
}

/** Across tunes: the questions you get wrong most, and item drills started but not finished. */
export function weakSpots(progress: Progress, charts: Chart[]): Weak[] {
  const out: Weak[] = [];
  for (const chart of charts) {
    const t = progress[chart.id];
    if (!t) continue;
    for (const [drillId, levels] of Object.entries(t.drills)) {
      const def = drillById(drillId);
      if (!def) continue;
      if (def.kind === "items") {
        const total = itemCount(def, chart);
        const done = Math.min(learnedIn(levels), total);
        if (done > 0 && done < total) out.push({ chart, text: `${def.name}: ${done} of ${total} learned`, score: done / total });
        continue;
      }
      const all = Object.values(levels);
      const right = all.reduce((n, r) => n + r.right, 0);
      const tries = all.reduce((n, r) => n + r.tries, 0);
      if (tries >= MIN_TRIES && right / tries < WEAK) out.push({ chart, text: `${def.name}: ${right} of ${tries} right`, score: right / tries });
    }
  }
  return out.sort((a, b) => a.score - b.score).slice(0, 5);
}
