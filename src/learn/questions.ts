import { barTokens, isMinorKey, keyPitchClass, parseBar, parseChord, spellingPc } from "../chart/chords";
import { chordHint } from "../chart/hints";
import type { Chart } from "../chart/types";
import { chartBars, sameRef, type BarRange, type BarRef } from "../engine/timeline";

/** A bar a drill can use: where it is, and its chords with a "%" bar read as the bar before it. */
export interface DrillBar {
  ref: BarRef;
  /** The bar's chords in order, as written ("Dm7", "G7"). */
  chords: string[];
  /** The bar as it sounds, for telling bars apart ("Dm7 G7"; a "%" bar the same as the one before). */
  sound: string;
}

/**
 * The form's bars a drill picks from, as runs of bars that play one after another: the sections every chorus plays
 * and the head's (`play` "head" or "first"), or with `part` "solos" the solo changes (a transcription's solo).
 * Chords in a "%" bar are the bar before's.
 */
export function drillRuns(chart: Chart, part: "head" | "solos" = "head"): DrillBar[][] {
  const wanted = (play: string | undefined) => (part === "solos" ? play === "solos" : play === undefined || play === "head" || play === "first");
  const runs: DrillBar[][] = [];
  let run: DrillBar[] = [];
  let last: DrillBar | null = null;
  for (const b of chartBars(chart)) {
    if (b.ref.part !== "form") continue;
    const section = chart.form[b.ref.section];
    const parsed = parseBar(b.text, chart.beatsPerBar);
    const chords = parsed.repeat ? (last ? [last.chords.at(-1)!] : []) : parsed.chords.map((c) => c.symbol);
    const sound = parsed.repeat && last ? last.sound : barTokens(b.text).join(" ");
    const bar: DrillBar = { ref: b.ref, chords, sound };
    last = bar;
    if (!wanted(section.play) || !chords.length) {
      if (run.length) runs.push(run);
      run = [];
      continue;
    }
    run.push(bar);
  }
  if (run.length) runs.push(run);
  return runs;
}

/** A random whole number below `n`. */
const pick = (n: number, rand: () => number) => Math.min(n - 1, Math.floor(rand() * n));

/** Shuffle a copy. */
export function shuffled<T>(items: T[], rand: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = pick(i + 1, rand);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const range = (bars: DrillBar[]): BarRange => ({ from: bars[0].ref, to: bars.at(-1)!.ref });

/** "Where are we?": a run of bars the band plays, and every bar it could have started on (A sections repeat). */
export interface WhereQuestion {
  range: BarRange;
  length: number;
  /** Bars whose next `length` bars sound the same as the ones played: any of them is right. */
  starts: BarRef[];
}

/** A run of `length` bars from somewhere in the form (fewer when no run is that long), not starting at `avoid`. */
export function whereQuestion(runs: DrillBar[][], length: number, rand: () => number, avoid?: BarRef | null): WhereQuestion | null {
  const longest = Math.max(0, ...runs.map((r) => r.length));
  if (!longest) return null;
  const n = Math.min(length, longest);
  const places = runs.flatMap((run) => run.slice(0, run.length - n + 1).map((_, i) => run.slice(i, i + n)));
  const fresh = places.filter((p) => !sameRef(p[0].ref, avoid));
  const pool = fresh.length ? fresh : places;
  const played = pool[pick(pool.length, rand)];
  const sounds = played.map((b) => b.sound).join("|");
  const starts = places.filter((p) => p.map((b) => b.sound).join("|") === sounds).map((p) => p[0].ref);
  return { range: range(played), length: n, starts };
}

export const isRightStart = (q: WhereQuestion, ref: BarRef) => q.starts.some((s) => sameRef(s, ref));

/** The kinds of chord the "Name the chord" drill asks about. */
export type Family = "major" | "minor" | "dominant" | "half" | "diminished";
export const FAMILY_NAMES: Record<Family, string> = { major: "Major", minor: "Minor", dominant: "Dominant", half: "Half-diminished", diminished: "Diminished" };

/** A chord's family by its third, fifth and seventh, or null for one the drill leaves out (sus, power chords). */
export function chordFamily(symbol: string): Family | null {
  let names: string[];
  try {
    names = parseChord(symbol).intervalNames;
  } catch {
    return null;
  }
  const has = (n: string) => names.includes(n);
  if (has("3m")) {
    if (has("5d")) return has("7m") ? "half" : "diminished";
    return "minor";
  }
  if (has("3M")) return has("7m") ? "dominant" : "major";
  return null;
}

/** "Name the chord": a bar of one chord the band repeats, and its family. */
export interface ChordQuestion {
  range: BarRange;
  symbol: string;
  family: Family;
}

/** A bar of one chord whose family is among `families`, not the bar `avoid`. */
export function chordQuestion(runs: DrillBar[][], families: Family[], rand: () => number, avoid?: BarRef | null): ChordQuestion | null {
  const bars = runs.flat().filter((b) => b.chords.length === 1 && families.includes(chordFamily(b.chords[0]) as Family));
  // Each family about as often as the others, so a tune full of dominants still asks about its minor chords.
  const present = families.filter((f) => bars.some((b) => chordFamily(b.chords[0]) === f));
  if (!present.length) return null;
  const family = present[pick(present.length, rand)];
  const of = bars.filter((b) => chordFamily(b.chords[0]) === family);
  const fresh = of.filter((b) => !sameRef(b.ref, avoid));
  const pool = fresh.length ? fresh : of;
  const bar = pool[pick(pool.length, rand)];
  return { range: { from: bar.ref, to: bar.ref }, symbol: bar.chords[0], family };
}

/** "What comes next?": the bars the band plays before a change, the chord that comes, and the choices. */
export interface NextQuestion {
  range: BarRange;
  /** The bar the chord starts. */
  at: BarRef;
  answer: string;
  choices: string[];
}

const QUALITIES = ["maj7", "m7", "7", "m7b5", "6", "m6", "dim7"];

/**
 * A chord that starts a bar, a change from the chord before it, with up to two bars before it for the band to
 * play. The choices are the answer and three others: other chords of the tune (`mode` "mixed"), or chords on the
 * same root ("same-root"), so the drill asks for the quality.
 */
export function nextQuestion(runs: DrillBar[][], mode: "mixed" | "same-root", rand: () => number, avoid?: BarRef | null): NextQuestion | null {
  const spots = runs.flatMap((run) =>
    run.flatMap((bar, i) => (i > 0 && bar.chords[0] !== run[i - 1].chords.at(-1) ? [{ bar, before: run.slice(Math.max(0, i - 2), i) }] : [])),
  );
  if (!spots.length) return null;
  const fresh = spots.filter((s) => !sameRef(s.bar.ref, avoid));
  const pool = fresh.length ? fresh : spots;
  const spot = pool[pick(pool.length, rand)];
  const answer = spot.bar.chords[0];
  const tuneChords = [...new Set(runs.flat().flatMap((b) => b.chords))].filter((c) => c !== answer);
  let others: string[];
  if (mode === "mixed") others = shuffled(tuneChords, rand).slice(0, 3);
  else {
    const root = /^[A-G][#b]?/.exec(answer)![0];
    const family = chordFamily(answer);
    const sameRoot = tuneChords.filter((c) => c.startsWith(root) && !/^[#b]/.test(c.slice(root.length)));
    const made = QUALITIES.map((q) => root + q).filter((c) => c !== answer && chordFamily(c) !== family);
    others = [...new Set([...shuffled(sameRoot, rand), ...shuffled(made, rand)])].filter((c) => c !== answer).slice(0, 3);
  }
  return { range: range(spot.before), at: spot.bar.ref, answer, choices: shuffled([answer, ...others], rand) };
}

/** A transcription's solo in phrases of `size` bars, for the solo study drill. */
export function phrases(chart: Chart, size: number): BarRange[] {
  return drillRuns(chart, "solos").flatMap((run) => {
    const out: BarRange[] = [];
    for (let i = 0; i < run.length; i += size) out.push(range(run.slice(i, i + size)));
    return out;
  });
}

/** One thing to learn on its own: a scale or a chord of the tune, the bar the band holds it in, and the chord after. */
export interface Item {
  /** What it is, in concert: "G Dorian", "Cm7". */
  key: string;
  symbol: string;
  /** The chord after it, which can choose its scale (a dominant into minor). */
  next: string | null;
  bar: BarRef;
}

/** Every chord of the head in order, each with the chord after it and its bar. */
function slots(runs: DrillBar[][]) {
  const out: { symbol: string; next: string | null; bar: DrillBar }[] = [];
  for (const run of runs)
    for (const bar of run)
      for (const symbol of bar.chords) {
        if (out.length) out[out.length - 1].next ??= symbol;
        out.push({ symbol, next: null, bar });
      }
  return out;
}

/** Group the chords by `keyOf`, in the order they first come, each held in a bar where it is the only chord if one has it. */
function items(runs: DrillBar[][], keyOf: (symbol: string, next: string | null) => string): Item[] {
  const found = new Map<string, Item & { alone: boolean }>();
  for (const s of slots(runs)) {
    const key = keyOf(s.symbol, s.next);
    const alone = s.bar.chords.length === 1;
    const had = found.get(key);
    if (!had) found.set(key, { key, symbol: s.symbol, next: s.next, bar: s.bar.ref, alone });
    else if (!had.alone && alone) found.set(key, { ...had, symbol: s.symbol, next: s.next, bar: s.bar.ref, alone });
  }
  return [...found.values()].map(({ alone: _, ...item }) => item);
}

/** The scales of the head, one each: a chord's root and the scale that fits it (with the chord after it). */
export function scaleItems(chart: Chart): Item[] {
  const keyPc = spellingPc(keyPitchClass(chart.key), isMinorKey(chart.key));
  return items(drillRuns(chart), (symbol, next) => {
    const h = chordHint(symbol, keyPc, next);
    return `${h.parts.root} ${h.scale.name}`;
  });
}

/** The chords of the head, one each by symbol. */
export const chordItems = (chart: Chart): Item[] => items(drillRuns(chart), (symbol) => symbol);
