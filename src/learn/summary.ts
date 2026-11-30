import type { Chart } from "../chart/types";
import { DRILLS, drillById } from "./drillDefs";
import type { Progress, TuneProgress } from "./progress";

/** A tune's record in a line: each drill practised, with its count or tempo. */
export function progressWords(t: TuneProgress): string {
  const parts: string[] = [];
  for (const def of DRILLS) {
    const levels = Object.values(t.drills[def.id] ?? {});
    if (!levels.length) continue;
    if (def.id === "keys") parts.push(`${def.name} ${levels.filter((r) => r.best).length} of 12`);
    else if (def.kind === "question") parts.push(`${def.name} ${levels.reduce((n, r) => n + r.right, 0)} of ${levels.reduce((n, r) => n + r.tries, 0)} right`);
    else {
      const best = Math.max(0, ...levels.map((r) => r.best ?? 0));
      parts.push(best ? `${def.name} ${best} BPM` : `${def.name} not clean yet`);
    }
  }
  return parts.join(" · ") || "Opened, no drills yet";
}

/** Levels answered at least this often, and right less than this share of the time, are worth more work. */
const MIN_TRIES = 3;
const WEAK = 0.75;

export interface Weak {
  chart: Chart;
  text: string;
  score: number;
}

/** The levels you get wrong most, and keys still to play, across tunes. */
export function weakSpots(progress: Progress, charts: Chart[]): Weak[] {
  const out: Weak[] = [];
  for (const chart of charts) {
    const t = progress[chart.id];
    if (!t) continue;
    for (const [drillId, levels] of Object.entries(t.drills)) {
      const def = drillById(drillId);
      if (!def) continue;
      if (def.id === "keys") {
        const done = Object.values(levels).filter((r) => r.best).length;
        if (done > 0 && done < 12) out.push({ chart, text: `${def.name}: ${done} of 12 keys clean`, score: done / 12 });
        continue;
      }
      if (def.kind !== "question") continue;
      const names = Object.fromEntries(def.levels(chart, true).map((l) => [l.id, l.name]));
      for (const [level, r] of Object.entries(levels)) {
        if (r.tries < MIN_TRIES || r.right / r.tries >= WEAK) continue;
        out.push({ chart, text: `${def.name}, ${(names[level] ?? level).toLowerCase()}: ${r.right} of ${r.tries} right`, score: r.right / r.tries });
      }
    }
  }
  return out.sort((a, b) => a.score - b.score).slice(0, 5);
}
