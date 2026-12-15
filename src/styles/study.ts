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
 * Kelly's placement behind a soloist (B and C): the share of bars with a hit on each eighth (1, 1+, 2, 2+, 3, 3+,
 * 4, 4+), measured on the record: beat 1 and the and of 4 in about four bars in ten (beat 1 weighted up, since a push
 * on the and of 4 takes the next bar's 1), the and of 2 next, beat 3 in
 * three. In the heads the piano plays the tune's figures on the ands.
 */
export const KELLY_SLOTS = [0.5, 0.16, 0.28, 0.36, 0.3, 0.1, 0.09, 0.44];
export const KELLY_HEAD_SLOTS = [0.3, 0.45, 0.4, 0.33, 0.25, 0.15, 0.2, 0.42];
/**
 * Hits a bar (index 0 to 5) behind a soloist: 1 in 20% of bars, 2 in 46%, 3 in 22%, 4 in 9% (and 0 in 3%); more in
 * the heads. A chart's comping colour shifts them: sparse fewer, busy 3.5 to 4.5 a bar in the solos.
 */
export const KELLY_COUNT = { plain: [0.03, 0.2, 0.46, 0.22, 0.09, 0], sparse: [0.08, 0.36, 0.4, 0.13, 0.03, 0], busy: [0, 0, 0.03, 0.25, 0.42, 0.3] };
export const KELLY_HEAD_COUNT = { plain: [0, 0.05, 0.35, 0.4, 0.2, 0], sparse: [0.02, 0.2, 0.45, 0.28, 0.05, 0], busy: [0, 0.03, 0.22, 0.42, 0.28, 0.05] };
