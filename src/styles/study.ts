import type { TimelineBar } from "../engine/timeline";
import type { BarShape } from "./shape";

/**
 * Record-based methods for the swing band, A (the band as it was), B and C, for the style study's demo
 * (context/style-study.md). Measured on Freddie Freeloader (1959): the rhythm section drops back when a soloist
 * comes in and builds through the solo, the drums peak in the chorus's last two bars, the heads have no snare
 * comping. B plays those shapes; C adds what the parts do together (the whole band breathing by phrase, the
 * piano and drums laying back at a new solo together).
 */
export type Method = "A" | "B" | "C";

/** Where a bar sits in the imagined soloists' story. */
export interface SoloPlace {
  /** A solo chorus (not a head, intro or ending). */
  solo: boolean;
  /** Which imagined soloist (0 for the first), -1 outside the solos. */
  soloist: number;
  /** Chorus of the solo (0 for its first) and how many choruses it has. */
  chorus: number;
  choruses: number;
  /** 0 at the solo's first bar to 1 at its last. */
  progress: number;
  /** 0 at the chorus's first bar to 1 at its last; and the bar's place in its chorus and the chorus's length in bars. */
  frac: number;
  inChorus: number;
  chorusBars: number;
  /** The bar ends an eight-bar section inside the chorus (the 32-bar forms' A sections). */
  sectionEnd: boolean;
}

/**
 * The imagined soloists: the solo choruses in a row split into solos of about 48 bars (Freddie's 6 solo choruses
 * are two soloists of 3; a 32-bar tune's 3 are 2 and 1), the longer solos first.
 */
export function soloPlaces(music: TimelineBar[], shapes: BarShape[]): SoloPlace[] {
  const isSolo = (k: number) => music[k].chorus > 0 && music[k].ref?.part === "form" && (shapes[k].plan.role === "solo" || shapes[k].plan.role === "peak");
  const chorusBars = new Map<number, number[]>();
  music.forEach((b, k) => {
    if (b.chorus > 0 && b.ref?.part === "form") chorusBars.set(b.chorus, [...(chorusBars.get(b.chorus) ?? []), k]);
  });
  const soloChoruses = [...chorusBars.keys()].filter((c) => chorusBars.get(c)!.some(isSolo)).sort((a, b) => a - b);
  // The solo choruses' length (a head can be two choruses long, as Freddie Freeloader's 24 bars).
  const formBars = Math.max(1, ...soloChoruses.map((c) => chorusBars.get(c)!.length));
  const soloists = Math.max(1, Math.round((soloChoruses.length * formBars) / 48));
  const sizes = Array.from({ length: soloists }, (_, s) => Math.floor(soloChoruses.length / soloists) + (s < soloChoruses.length % soloists ? 1 : 0));
  const owner = new Map<number, { soloist: number; chorus: number; choruses: number }>();
  let at = 0;
  sizes.forEach((n, s) => {
    for (let c = 0; c < n; c++) owner.set(soloChoruses[at + c], { soloist: s, chorus: c, choruses: n });
    at += n;
  });
  // Choruses until stopped (a loop, or no final bar): no soloists to hand over; the first solo chorus builds and
  // the rest hold a solo level, so every pass of the loop sits at about the same level.
  const open = !music.some((b) => b.final) || music.some((b) => b.open);
  return music.map((b, k) => {
    const bars = chorusBars.get(b.chorus) ?? [k];
    const inChorus = Math.max(0, bars.indexOf(k));
    const frac = bars.length > 1 ? inChorus / (bars.length - 1) : 0;
    const o = owner.get(b.chorus);
    const solo = !!o && isSolo(k);
    const sectionEnd = bars.length >= 16 && inChorus % 8 === 7;
    if (!solo) return { solo: false, soloist: -1, chorus: 0, choruses: 0, progress: 0, frac, inChorus, chorusBars: bars.length, sectionEnd };
    if (open) {
      const first = b.chorus === soloChoruses[0] && !b.repeats;
      return { solo, soloist: 0, chorus: first ? 0 : 1, choruses: 2, progress: first ? 0.6 * frac : 0.6, frac, inChorus, chorusBars: bars.length, sectionEnd };
    }
    const progress = (o!.chorus * bars.length + inChorus) / Math.max(1, o!.choruses * bars.length - 1);
    return { solo, soloist: o!.soloist, chorus: o!.chorus, choruses: o!.choruses, progress, frac, inChorus, chorusBars: bars.length, sectionEnd };
  });
}

/** A value from a 12-point table read at `frac` (0 to 1) of the chorus, by straight lines between the points. */
function readTable(table: number[], frac: number): number {
  const x = Math.max(0, Math.min(1, frac)) * (table.length - 1);
  const k = Math.min(table.length - 2, Math.floor(x));
  return table[k] + (table[k + 1] - table[k]) * (x - k);
}

/**
 * The drums' level through a chorus in dB, after Cobb's on Freddie Freeloader (by bar of the 12-bar chorus:
 * -0.2 -1 -1.8 -0.6 -2.6 -2.4 -2.4 -0.3 +0.3 +1.1 +2.7 +7); the level takes 60% of it and the snare's
 * activity (`CHORUS_SNARE`) the rest. In a 32-bar form each eight-bar section's last bar adds 1 dB.
 */
const CHORUS_DB = [-0.1, -0.6, -1.1, -0.4, -1.6, -1.4, -1.4, -0.2, 0.2, 0.7, 1.6, 4.2];
export const chorusDb = (p: SoloPlace) => readTable(CHORUS_DB, p.frac) + (p.sectionEnd && p.frac < 0.95 ? 1 : 0);

/** Snare comping through the chorus, as a factor on the solo's level (Cobb's hits by bar, over their mean). */
const CHORUS_SNARE = [0.8, 0.95, 0.65, 0.95, 0.3, 0.3, 0.5, 1.1, 1.35, 1.5, 1.65, 2.4];
export const chorusSnare = (p: SoloPlace) => readTable(CHORUS_SNARE, p.frac) * (p.sectionEnd && p.frac < 0.95 ? 1.5 : 1);

/** The band's level through a solo in dB: 4 dB down as it starts, building 7 dB by its end (the record drops 4 to 8 and builds 8 to 9). */
export const soloDb = (p: SoloPlace, deep = false) => (p.solo ? (deep ? -6 : -4) + (deep ? 9 : 7) * p.progress ** 0.8 : 0);

/**
 * The band breathing together (C): each four-bar phrase swells, holds or falls back by up to 2 dB, the same draw
 * for every part (hashed from the seed and the phrase), so the bass, piano and drums move as one.
 */
export function breath(seed: number, barIndex: number, inPhrase: number): number {
  const phrase = Math.floor((barIndex - inPhrase) / 4);
  let h = (seed ^ Math.imul(phrase + 11, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
  const u = ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
  const slope = u < 0.35 ? 0 : u < 0.7 ? 0.7 : -0.7;
  return slope * (inPhrase - 1.5);
}

/**
 * Kelly's one-bar comping figures behind the horns on Freddie Freeloader (1959), as eighth slots (0 = beat 1, 1 its
 * and, ... 7 the and of 4) with how many of 132 bars played each (the ByteDance piano model on his stem,
 * local/measure/piano-sound/): a vocabulary of idiomatic figures, the ten commonest covering half the bars, rarely the
 * same figure two bars running. A comping bar picks one, not each hit on its own (which made shapes no pianist plays).
 */
export const KELLY_FIGURES: [number[], number][] = [
  [[3], 10], [[0, 4], 9], [[0, 4, 7], 9], [[0, 1, 4, 7], 6], [[3, 4, 7], 6], [[3, 7], 6], [[2, 3], 6], [[2], 5], [[2, 7], 5],
  [[4], 4], [[6], 4], [[3, 4, 5], 3], [[0, 2, 3], 3], [[5], 3], [[1, 2, 3], 3], [[4, 7], 2], [[2, 4], 2], [[0, 1, 6], 2],
  [[3, 4], 2], [[0, 3, 7], 2], [[0, 2], 2], [[0, 1, 3, 7], 2], [[0, 3, 4, 5], 2], [[3, 6], 2], [[2, 3, 7], 2], [[7], 2],
  [[0, 1, 7], 2], [[0, 2, 4], 2], [[0, 6, 7], 1],
];
/** How long Kelly holds a chord on each eighth slot, in beats: 2 and 4 longest, the ands and pushes short. */
export const KELLY_HOLD = [0.32, 0.2, 0.68, 0.33, 0.51, 0.2, 0.6, 0.24];

/**
 * Red Garland's figures behind Rollins and Coltrane on Tenor Madness (1956, 175 BPM; 168 bars, the same model): as
 * many chords as Kelly (2.4 a bar) but short stabs on the offbeats, the and of 4 in 71% of bars, and a tighter
 * vocabulary (the five commonest cover half the bars, [and of 2, and of 4] alone 18%). Fast swing comps like this.
 */
export const GARLAND_FIGURES: [number[], number][] = [
  [[3, 7], 30], [[5, 7], 21], [[3, 6, 7], 13], [[0, 5], 9], [[6, 7], 9], [[3, 5, 7], 8], [[5, 6, 7], 6], [[0], 5], [[7], 4],
  [[3], 4], [[0, 3, 5], 4], [[1, 5, 7], 4], [[3, 5, 6, 7], 3], [[4, 6, 7], 3], [[2, 4, 7], 2], [[0, 1, 4, 6], 2], [[4], 2],
  [[0, 1, 4], 2], [[0, 2], 2], [[5], 2], [[2, 7], 2], [[1, 3, 5, 7], 2], [[0, 3, 5, 7], 2], [[0, 1, 3, 5], 2], [[0, 4], 1],
];
export const GARLAND_HOLD = [0.46, 0.29, 0.68, 0.35, 0.54, 0.32, 0.6, 0.36];

/**
 * The comping vocabulary at a tempo: Kelly's up to 135 BPM, Garland's from 170, the two blended between (each list's
 * weights as shares), with each figure's hold per slot blended the same way.
 */
export function figuresAt(tempo: number): { figures: [number[], number][]; hold: number[] } {
  const t = Math.max(0, Math.min(1, (tempo - 135) / 35));
  const share = (list: [number[], number][], w: number) => {
    const sum = list.reduce((a, [, n]) => a + n, 0);
    return list.map(([f, n]): [string, number] => [f.join(","), (n / sum) * w]);
  };
  const merged = new Map<string, number>();
  for (const [k, w] of [...share(KELLY_FIGURES, 1 - t), ...share(GARLAND_FIGURES, t)]) if (w > 0) merged.set(k, (merged.get(k) ?? 0) + w);
  const figures = [...merged].map(([k, w]): [number[], number] => [k === "" ? [] : k.split(",").map(Number), w]);
  return { figures, hold: KELLY_HOLD.map((h, k) => h + (GARLAND_HOLD[k] - h) * t) };
}

/**
 * The steady comping figures (the maintainer, 2026-12-16: a groove of two different figures, two hits then one, left
 * him waiting for the next hit and unable to tell which beats the piano plays; wanted predictable patterns and a piano
 * that doesn't take over). A section repeats one figure every bar, two hits, as eighth slots (0 = beat 1 ... 7 = the
 * and of 4), each a figure the records use and each starting on a beat: Kelly's 1 and 3, the Charleston (1 and the and
 * of 2), 2 and 4. `push` is its phrase-end variation: the push on the and of 4 into the next phrase. Garland's and of 2
 * and and of 4 (his commonest, 18% of his bars) is left out: with no downbeat it sounded like 1 and 3 played early and
 * was hard to follow while soloing (the maintainer on Nardis, 2026-12-16; it took about half the sections at 150 BPM up).
 * `weight` by tempo: 1 and 3 most at slow tempos, the Charleston most from 150 BPM.
 */
export interface SteadyFigure {
  id: string;
  slots: number[];
  push: number[];
  /** The chart's busy comping, after a phrase's first bar: the push with one more inner hit (a push takes the next 1). */
  busy: number[];
  weight: (tempo: number) => number;
}
export const STEADY_FIGURES: SteadyFigure[] = [
  { id: "one-three", slots: [0, 4], push: [0, 4, 7], busy: [0, 2, 4, 7], weight: (t) => (t < 150 ? 2 : 1.2) },
  { id: "charleston", slots: [0, 3], push: [0, 3, 7], busy: [0, 3, 6, 7], weight: (t) => (t < 150 ? 1.5 : 2) },
  { id: "two-four", slots: [2, 6], push: [2, 7], busy: [2, 4, 6, 7], weight: () => 1 },
];

/**
 * How comping pianists vary (the piano study, 2026-12-16, local/measure/piano-study/): Kelly behind the horns on Freddie
 * Freeloader and Garland on Tenor Madness, from the piano model's notes. Bars come in two-bar units whose two bars do
 * different jobs, and a bar's figure depends on whether the bar before pushed into it on the and of 4 (a push takes
 * the next 1: after one Kelly plays beat 1 in 7% of bars, Garland 1%). The downbeat is marked, on 1 or by that push,
 * in 79 (Kelly) and 89% (Garland) of bars; exact repeats are rare (5 to 8%), but the placement comes back two bars on.
 * Kelly's first bar leans on 1 and 3 and pushes, his second answers off the beat; Garland's first is light, his second
 * busy and pushing into the next unit. Figures as eighth slots (0 = beat 1 ... 7 = the and of 4) with their counts.
 */
export type PianistRole = "first" | "second" | "firstPushed" | "secondPushed";
type Roles = Record<PianistRole, [number[], number][]>;
export const KELLY_ROLES: Roles = {
  first: [[[0, 4], 17], [[0, 4, 7], 10], [[0, 1, 4, 7], 5], [[0, 2, 4], 4], [[2, 7], 4], [[0, 2, 3], 3], [[0, 2, 3, 7], 3], [[4], 3], [[3], 3], [[2, 4], 2]],
  second: [[[0, 1], 7], [[3], 5], [[2, 3], 5], [[0, 3, 4, 5], 4], [[0, 2], 3], [[2, 3, 5], 2], [[0, 1, 4, 7], 2], [[4], 2], [[0, 2, 3], 2]],
  firstPushed: [[[3, 7], 7], [[2, 7], 5], [[1, 4, 7], 2], [[4, 7], 1], [[3, 4, 7], 1], [[2, 4, 7], 1], [[3, 4], 1], [[2], 1], [[3, 4, 6], 1], [[2, 3, 7], 1]],
  secondPushed: [[[3, 7], 8], [[2], 5], [[3], 5], [[3, 4, 5], 4], [[5], 4], [[6], 4], [[1, 2, 3], 4], [[2, 3, 7], 2], [[1, 2], 2], [[2, 3], 2]],
};
export const GARLAND_ROLES: Roles = {
  first: [[[0], 10], [[4], 4], [[7], 3], [[1, 4], 3], [[0, 7], 3], [[0, 3, 7], 3], [[0, 5], 2], [[0, 5, 7], 2], [[1], 2], [[5, 7], 2]],
  second: [[[0, 3, 7], 12], [[0, 3, 6, 7], 11], [[0, 3, 5, 7], 5], [[0, 3], 4], [[0, 3, 5, 6, 7], 4], [[0, 6, 7], 3], [[0, 4, 7], 3], [[0, 5], 3], [[1, 4, 7], 3], [[1, 5, 7], 2]],
  firstPushed: [[[5, 7], 23], [[7], 19], [[5], 17], [[3, 7], 15], [[6, 7], 13], [[3, 5, 7], 4], [[5, 6, 7], 4], [[4], 3], [[6], 3]],
  secondPushed: [[[3, 7], 37], [[3, 6, 7], 10], [[3, 5, 7], 10], [[5, 7], 8], [[3], 7], [[3, 5], 6], [[5], 6], [[6, 7], 4], [[1, 5, 7], 3], [[7], 2]],
};
/**
 * Kelly up tempo, behind Mobley on Remember (1960, about 170 BPM; the piano study, 2026-12-16): still on 1 and 3 in half
 * his bars and pushing on the and of 4 (57%), where Garland at that tempo plays beat 1 in 16%. His first bar of a
 * unit lighter (a push alone, 2 and its and), the second 1 3 with a push. Bars of five or more hits (fills) left out.
 */
export const KELLY_UP_ROLES: Roles = {
  first: [[[7], 2], [[2, 4, 7], 2], [[2, 3], 2], [[2, 3, 7], 2], [[0, 3, 4, 7], 1], [[0, 3, 5], 1], [[0, 1, 4], 1], [[1, 2, 3, 5], 1], [[0, 2, 3], 1]],
  second: [[[0, 4, 7], 6], [[0, 4], 2], [[4], 2], [[4, 7], 1], [[0, 3, 4, 7], 1], [[0, 3, 7], 1], [[2], 1], [[2, 3], 1], [[0, 1, 2, 7], 1]],
  firstPushed: [[[1, 2, 3, 7], 2], [[3, 7], 1], [[0, 1, 5], 1], [[5], 1], [[0, 3], 1], [[4], 1], [[3, 4], 1], [[2, 4, 5], 1], [[0, 1, 4, 5], 1]],
  secondPushed: [[[4, 7], 3], [[0, 4, 7], 3], [[4], 2], [[0, 1, 4, 7], 2], [[1, 2, 4], 1], [[3, 4], 1], [[0, 3, 4, 7], 1], [[0, 4], 1], [[0, 3, 7], 1]],
};
/**
 * The role vocabulary at a tempo: Kelly's up to 135 BPM, then toward the up-tempo player from 170, blended between (as
 * `figuresAt`): Garland by default, Kelly himself on Remember with `up: "kelly"`, or Kelly's Freddie bars at every tempo
 * with `up: "none"`.
 */
export function rolesAt(tempo: number, up: "garland" | "kelly" | "none" = "garland"): Record<PianistRole, { weight: number; value: number[] }[]> {
  const t = up === "none" ? 0 : Math.max(0, Math.min(1, (tempo - 135) / 35));
  const fast = up === "kelly" ? KELLY_UP_ROLES : GARLAND_ROLES;
  const roles = {} as Record<PianistRole, { weight: number; value: number[] }[]>;
  for (const role of ["first", "second", "firstPushed", "secondPushed"] as PianistRole[]) {
    const merged = new Map<string, number>();
    for (const [list, w] of [[KELLY_ROLES[role], 1 - t], [fast[role], t]] as [[number[], number][], number][]) {
      const sum = list.reduce((x, [, n]) => x + n, 0);
      for (const [f, n] of list) if (w > 0) merged.set(f.join(","), (merged.get(f.join(",")) ?? 0) + (n / sum) * w);
    }
    roles[role] = [...merged].map(([k, w]) => ({ weight: w, value: k === "" ? [] : k.split(",").map(Number) }));
  }
  return roles;
}

/**
 * Kelly at ballad tempo, behind Morgan on I Remember Clifford (1957; the piano study's 80 bars of head and solos): 1
 * and 3 in about 90% of bars, what he adds on 2 (40%), the and of 2 (30%), 4 (54%) and the and of 4 (19%) changing
 * bar to bar (the same bar two on in 8%). A push into the next bar keeps its 1 four times in five, unlike his swing.
 * Slots as `KELLY_ROLES` (the offbeat is the third triplet); the few bars with an off-triplet (slots 1, 5), most of
 * them melody fills, left out.
 */
export const KELLY_BALLAD_ROLES: Record<PianistRole, { weight: number; value: number[] }[]> = Object.fromEntries(
  Object.entries({
    first: [[[0, 2, 4, 6], 8], [[0, 4, 6], 4], [[0, 3, 4], 3], [[0, 4], 3], [[0, 2, 4], 2], [[0, 3, 4, 6], 2], [[0, 2, 3, 4, 6], 1], [[0, 6], 1]],
    second: [[[0, 4], 6], [[0, 2, 4, 6], 5], [[0, 4, 6], 4], [[0, 3, 4], 4], [[0, 3, 4, 7], 3], [[0, 2, 3, 4, 6], 2], [[2, 6], 1], [[0, 3, 4, 6], 1], [[0, 2], 1], [[0, 3, 4, 6, 7], 1], [[2, 4, 6], 1], [[0, 4, 7], 1], [[0, 2, 4, 7], 1]],
    firstPushed: [[[0, 4, 6], 3], [[0, 3, 4], 1], [[0, 2, 4], 1], [[2, 4, 7], 1], [[0, 2], 1]],
    secondPushed: [[[0, 4], 3], [[0, 3, 4, 7], 1], [[2, 4], 1], [[0, 4, 6], 1]],
  } as Roles).map(([role, list]) => [role, list.map(([value, weight]) => ({ weight, value }))]),
) as Record<PianistRole, { weight: number; value: number[] }[]>;

