import { readStored, store } from "../pages/storage";

/** One level of one drill: answers counted, or the best tempo marked clean. */
export interface LevelRecord {
  right: number;
  tries: number;
  /** The fastest tempo marked clean, for drills you play. */
  best?: number;
  /** When it was last practised (ms since 1970). */
  at: number;
}

/** A tune's learning record: when its learn page was last opened, and each drill by level. */
export interface TuneProgress {
  opened: number;
  drills: Record<string, Record<string, LevelRecord>>;
}

export type Progress = Record<string, TuneProgress>;

export const PROGRESS_KEY = "jazz-stand.learn";

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** The stored record, with anything malformed left out. */
export function parseProgress(raw: string | null): Progress {
  let data: unknown;
  try {
    data = JSON.parse(raw ?? "{}");
  } catch {
    return {};
  }
  if (!isRecord(data)) return {};
  const out: Progress = {};
  for (const [id, tune] of Object.entries(data)) {
    if (!isRecord(tune) || !isRecord(tune.drills)) continue;
    const drills: TuneProgress["drills"] = {};
    for (const [drill, levels] of Object.entries(tune.drills)) {
      if (!isRecord(levels)) continue;
      const kept: Record<string, LevelRecord> = {};
      for (const [level, r] of Object.entries(levels)) {
        if (!isRecord(r) || typeof r.right !== "number" || typeof r.tries !== "number" || typeof r.at !== "number") continue;
        kept[level] = { right: r.right, tries: r.tries, at: r.at, ...(typeof r.best === "number" && { best: r.best }) };
      }
      drills[drill] = kept;
    }
    out[id] = { opened: typeof tune.opened === "number" ? tune.opened : 0, drills };
  }
  return out;
}

export const readProgress = (): Progress => parseProgress(readStored(PROGRESS_KEY));
const save = (p: Progress) => store(PROGRESS_KEY, JSON.stringify(p));

const tuneOf = (p: Progress, id: string): TuneProgress => p[id] ?? { opened: 0, drills: {} };

/** The progress with a tune's learn page opened now. */
export function withOpened(p: Progress, id: string, now: number): Progress {
  return { ...p, [id]: { ...tuneOf(p, id), opened: now } };
}

/** The progress with one answer to a question drill counted. */
export function withAnswer(p: Progress, id: string, drill: string, level: string, right: boolean, now: number): Progress {
  const tune = tuneOf(p, id);
  const levels = tune.drills[drill] ?? {};
  const r = levels[level] ?? { right: 0, tries: 0, at: now };
  return { ...p, [id]: { ...tune, drills: { ...tune.drills, [drill]: { ...levels, [level]: { ...r, right: r.right + (right ? 1 : 0), tries: r.tries + 1, at: now } } } } };
}

/** The progress with a run of a playing drill marked: clean raises the best tempo, either way it counts a try. */
export function withRun(p: Progress, id: string, drill: string, level: string, clean: boolean, tempo: number, now: number): Progress {
  const tune = tuneOf(p, id);
  const levels = tune.drills[drill] ?? {};
  const r = levels[level] ?? { right: 0, tries: 0, at: now };
  const best = clean ? Math.max(r.best ?? 0, tempo) : r.best;
  const next: LevelRecord = { right: r.right + (clean ? 1 : 0), tries: r.tries + 1, at: now, ...(best !== undefined && { best }) };
  return { ...p, [id]: { ...tune, drills: { ...tune.drills, [drill]: { ...levels, [level]: next } } } };
}

/** The progress with one level of a drill forgotten (an item unmarked). */
export function withoutLevel(p: Progress, id: string, drill: string, level: string): Progress {
  const tune = p[id];
  if (!tune?.drills[drill]?.[level]) return p;
  const { [level]: _, ...levels } = tune.drills[drill];
  return { ...p, [id]: { ...tune, drills: { ...tune.drills, [drill]: levels } } };
}

/** Whether an item of an item drill is marked learned. */
export const isLearned = (p: Progress, id: string, drill: string, item: string) => (p[id]?.drills[drill]?.[item]?.right ?? 0) > 0;

export const forgetLevel = (id: string, drill: string, level: string) => save(withoutLevel(readProgress(), id, drill, level));
export const markOpened = (id: string) => save(withOpened(readProgress(), id, Date.now()));
export const recordAnswer = (id: string, drill: string, level: string, right: boolean) => save(withAnswer(readProgress(), id, drill, level, right, Date.now()));
export const recordRun = (id: string, drill: string, level: string, clean: boolean, tempo: number) => save(withRun(readProgress(), id, drill, level, clean, tempo, Date.now()));

/** Forget one tune's record. */
export function forgetTune(id: string) {
  const p = readProgress();
  delete p[id];
  save(p);
}

/** The last time a tune was practised: its learn page opened or any drill answered. */
export function lastPractised(t: TuneProgress): number {
  let at = t.opened;
  for (const levels of Object.values(t.drills)) for (const r of Object.values(levels)) at = Math.max(at, r.at);
  return at;
}

/**
 * The topics' record (intervals, triads...), kept apart from the tunes' in the same shape: by topic id, then by mode
 * ("hear", "read"), then by the item asked (an interval or a quality), so the hub can count each topic's answers.
 */
export const TOPICS_KEY = "jazz-stand.topics";
export const readTopicProgress = (): Progress => parseProgress(readStored(TOPICS_KEY));
export const recordTopicAnswer = (topic: string, mode: string, item: string, right: boolean) =>
  store(TOPICS_KEY, JSON.stringify(withAnswer(readTopicProgress(), topic, mode, item, right, Date.now())));

/** A topic's answers in all, right and tried, in one mode or every mode. */
export function topicTotals(p: Progress, topic: string, mode?: string): { right: number; tries: number } {
  const drills = p[topic]?.drills ?? {};
  let right = 0;
  let tries = 0;
  for (const [m, items] of Object.entries(drills)) {
    if (mode && m !== mode) continue;
    for (const r of Object.values(items)) {
      right += r.right;
      tries += r.tries;
    }
  }
  return { right, tries };
}
