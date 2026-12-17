import type { CompHit, Groove } from "../comping";
import { RECORD_SWING } from "../lines";
import { partStyle } from "../parts";
import { fourGuitar, swingDrums, swingEnding, swingMoment, swingPiano, walkingBass, type BassTouch, type Fill, type RideCell } from "../parts/swing";
import type { DrumSound } from "../types";

export { EVEN_SWING, plane, planeScale, scalePcs, swingRatio } from "../lines";
export { straightCell } from "../parts/swing";

/**
 * Swing, 4/4, from slow-medium to up-tempo. Offbeat eighths fall two thirds of the
 * way through the beat at a medium 140 BPM (a 2:1 swing, measured from a reference
 * track, context/style-swing.md), straighter as the tempo rises (`swingRatio`), a
 * little harder as the solos build.
 * - The performance arcs (feel.ts `chorusPlans`): a lighter head, solo choruses that
 *   build to a peak, and an out-head back in the head's texture with a shout at the end.
 * - Bass: walks in quarter notes. Root on the chord's first beat, chord tones and
 *   scale steps in between, and a half-step approach into the next chord. Ghosted
 *   notes and chromatic pickups between beats, more as the band builds; higher at the peak.
 *   Each chord's first note is worked out once (`landing`) and the approach aims at it, so a
 *   half-step approach always resolves by a half step. A chord held over several bars is one
 *   line: the downbeats of the held bars take other chord tones along an arch that climbs
 *   toward G3, and no two bars running walk the same four notes. Every note stays in E1 to G3.
 *   Passing tones come from the chord's scale given the next chord (Phrygian dominant into minor).
 * - Piano: the only chord instrument (a piano trio, like the reference tracks).
 *   Close rootless voicings with the 3rd or 7th at the bottom, on one-bar comping
 *   cells that change every bar (busier ones as the band builds), with the register,
 *   the size of the voicing (shells to two-hand chords) and the note lengths changing
 *   with the chorus. Each chord is touched like a pianist's: top note louder, notes a
 *   few milliseconds apart. The piano sometimes recalls what it played at the same
 *   place in the form. A hit on the and of 4 anticipates the next chord. Each voicing knows the
 *   next chord and the bass note under it. Over a chord held four bars or more the shape planes
 *   up and down the chord's scale, never one voicing three hits running.
 * - Guitar (only when a chart's `band` adds it): soft four to the bar.
 * - Drums: the ride plays two-bar figures around a home pattern picked per chorus (the
 *   head sometimes on closed hi-hat), with the accent moving between choruses; hi-hat
 *   foot on 2 and 4; feathered kick; snare comping in the piano's gaps; crashes and
 *   kick-and-crash set-ups into sections; fills picked from a vocabulary at phrase ends
 *   (small), section ends (medium) and the end of the form (big).
 * - The ride follows the chorus level through a smoothed gain, rising over a few bars into
 *   the solos and about 4 to 6 dB from head to peak.
 * - The last bar plays each of its chords on its beat and holds the last as a fermata.
 * - Time: every part in its own pocket (bass on the ride or a hair behind, piano behind) with a shared
 *   slow drift and per-note error (feel.ts `timing`), instead of the grid.
 * - Up-tempo (from `UP_TEMPO`): sparser, longer piano hits with bars left empty,
 *   the guitar fades out, eighth-note fills instead of triplets.
 * - Straight (`Feel.variation`): spang-a-lang and the Charleston every bar, one bass
 *   touch, one level and register, no snare comping; a short fill and a crash only at
 *   the end of the form.
 * - Two-feel (`Feel.twoFeel`): the intro, the first chorus and the out-head with the
 *   bass in half notes (with a pickup now and then), cross-stick on 4 and sparse
 *   comping; the last bar of a chorus in two walks into the next. On by default for a standard in 4/4
 *   below up tempo, off for a blues (src/chart/twoFeel.ts, after the five swing records); the drums 3 dB
 *   further down in a head in two.
 */

const g = (id: string, weight: number, a: CompHit[], b: CompHit[]): Groove => ({ id, weight, bars: [a, b] });

/**
 * Comping grooves, two bars each as [eighth slot (0 to 7, swung), length in beats, velocity]
 * (`comping.ts`: a section keeps one and varies it a little). After the references' piano stems:
 * Garland and the Miyashita trio sit on the and of 2 and the and of 4, the Band-in-a-Box and
 * real-player tracks on 2, 3 and 4, Nardis on 1 and 3 or 2 and 4; about a third of the hits on an
 * and. A chord rings until about the next hit (`holdLength`) unless it is written as a stab (0.3,
 * the short half of a short-long figure). Slot 7 (the and of 4) anticipates the next chord.
 */
export const GROOVES: Groove[] = [
  g("ands", 0.18, [[3, 0.3, 0.5], [7, 0.5, 0.52]], [[3, 0.3, 0.5], [6, 0.45, 0.48]]),
  g("charleston", 0.16, [[0, 0.3, 0.5], [3, 0.6, 0.48]], [[0, 0.3, 0.5], [3, 0.4, 0.48], [7, 0.5, 0.5]]),
  g("two-four", 0.16, [[2, 0.45, 0.5], [6, 0.3, 0.5]], [[2, 0.45, 0.5], [5, 0.4, 0.48]]),
  g("three", 0.14, [[2, 0.4, 0.48], [4, 0.6, 0.5]], [[4, 0.5, 0.5], [6, 0.4, 0.48]]),
  g("one-three", 0.1, [[0, 0.6, 0.5], [4, 0.5, 0.47], [6, 0.4, 0.47]], [[4, 0.6, 0.5], [7, 0.5, 0.5]]),
  g("reverse", 0.1, [[1, 0.4, 0.48], [4, 0.7, 0.5]], [[1, 0.4, 0.48], [4, 0.45, 0.48], [6, 0.4, 0.47]]),
  g("answer", 0.08, [[0, 1.5, 0.46]], [[3, 0.4, 0.5], [6, 0.45, 0.48]]),
  g("quarters", 0.08, [[2, 0.4, 0.48], [4, 0.4, 0.45], [6, 0.4, 0.48]], [[0, 0.4, 0.46], [2, 0.4, 0.48], [4, 0.4, 0.45], [6, 0.4, 0.48]]),
];

/** Up-tempo grooves: fewer, longer hits, and bars left empty for the soloist. */
export const GROOVES_FAST: Groove[] = [
  g("held", 0.3, [[0, 1.6, 0.5]], [[3, 1.4, 0.48]]),
  g("pushed", 0.25, [[3, 1.4, 0.48]], []),
  g("one-and", 0.25, [[0, 0.5, 0.45], [5, 1.0, 0.45]], [[1, 0.9, 0.45]]),
  g("space", 0.2, [[0, 1.6, 0.5]], []),
];

/**
 * Busy grooves (chart `comp: "busy"`): three to five short hits a bar, as the busier references
 * comp (4 a bar on the real-player Autumn Leaves track, mostly on 2, 3 and 4): pushes on the ands,
 * the and of 4 anticipating the next chord more often, and one lighter bar in each pair.
 */
export const GROOVES_BUSY: Groove[] = [
  g("ands", 0.2, [[2, 0.35, 0.48], [3, 0.3, 0.44], [6, 0.35, 0.48], [7, 0.6, 0.5]], [[2, 0.35, 0.48], [3, 0.3, 0.44], [6, 0.4, 0.48]]),
  g("quarters", 0.2, [[0, 0.35, 0.46], [2, 0.35, 0.48], [4, 0.35, 0.44], [6, 0.35, 0.48]], [[2, 0.35, 0.48], [4, 0.3, 0.44], [5, 0.3, 0.46], [6, 0.35, 0.48]]),
  g("charleston", 0.18, [[0, 0.5, 0.47], [3, 0.3, 0.46], [4, 0.3, 0.43], [7, 0.6, 0.5]], [[0, 0.35, 0.46], [2, 0.3, 0.46], [3, 0.3, 0.44], [5, 0.35, 0.46]]),
  g("every-and", 0.16, [[1, 0.3, 0.45], [3, 0.3, 0.47], [5, 0.3, 0.47], [7, 0.6, 0.5]], [[1, 0.3, 0.45], [3, 0.3, 0.47], [6, 0.4, 0.48]]),
  g("two-four", 0.14, [[1, 0.3, 0.45], [2, 0.35, 0.47], [4, 0.3, 0.44], [6, 0.35, 0.47], [7, 0.6, 0.5]], [[2, 0.4, 0.47], [5, 0.4, 0.47], [6, 0.3, 0.44]]),
];

/** Two-feel grooves: sparse and on the beat more often, under a melody. */
export const GROOVES_TWO: Groove[] = [
  g("held", 0.4, [[0, 1.5, 0.45]], [[0, 0.8, 0.45], [3, 0.5, 0.4]]),
  g("charleston", 0.35, [[0, 0.8, 0.45], [3, 0.5, 0.4]], [[3, 1.4, 0.45]]),
  g("space", 0.25, [[0, 1.5, 0.45]], []),
];

/** Where a varied bar may add a hit: 2, 4 and the ands before them most, as the references comp. */
export const ADDS = [1, 2, 3, 4, 5, 6, 7].map((slot) => ({ slot, weight: slot === 2 || slot === 6 ? 1 : slot === 3 || slot === 4 ? 0.9 : slot === 7 ? 0.6 : 0.55 }));

export const SPANG: RideCell = { id: "spang", hits: [[0, 0, 0.5], [1, 0, 0.62], [1, 1, 0.36], [2, 0, 0.5], [3, 0, 0.62], [3, 1, 0.36]] };
/** Variations around the home pattern; the full references play 4 to 16 distinct cymbal bars per 32 (context/whole-track-comparison.md). */
export const RIDE: RideCell[] = [
  SPANG,
  { id: "quarters", hits: [[0, 0, 0.52], [1, 0, 0.58], [2, 0, 0.52], [3, 0, 0.58]] },
  { id: "skip4", hits: [[0, 0, 0.5], [1, 0, 0.62], [2, 0, 0.5], [3, 0, 0.62], [3, 1, 0.38]] },
  { id: "skip2", hits: [[0, 0, 0.5], [1, 0, 0.62], [1, 1, 0.38], [2, 0, 0.5], [3, 0, 0.62]] },
  { id: "extra", hits: [[0, 0, 0.5], [1, 0, 0.62], [1, 1, 0.36], [2, 0, 0.5], [2, 1, 0.32], [3, 0, 0.62], [3, 1, 0.36]] },
  { id: "lead", hits: [[0, 0, 0.5], [0, 1, 0.32], [1, 0, 0.62], [1, 1, 0.36], [2, 0, 0.5], [3, 0, 0.62], [3, 1, 0.36]] },
  { id: "skip3", hits: [[0, 0, 0.5], [1, 0, 0.62], [2, 0, 0.52], [2, 1, 0.38], [3, 0, 0.62]] },
  { id: "skip1", hits: [[0, 0, 0.52], [0, 1, 0.36], [1, 0, 0.6], [2, 0, 0.5], [3, 0, 0.62], [3, 1, 0.34]] },
  { id: "triplet", hits: [[0, 0, 0.5], [1, 0, 0.62], [1, 2, 0.3], [1, 1, 0.36], [2, 0, 0.5], [3, 0, 0.62], [3, 1, 0.36]] },
  { id: "space3", hits: [[0, 0, 0.52], [1, 0, 0.64], [1, 1, 0.34], [2, 1, 0.4], [3, 0, 0.62], [3, 1, 0.36]] },
  { id: "push", hits: [[0, 0, 0.5], [1, 0, 0.6], [1, 1, 0.34], [2, 0, 0.5], [3, 0, 0.56], [3, 1, 0.5]] },
];
/** Swung eighths all through: only at the peak. */
export const DOUBLE: RideCell = { id: "double", hits: [0, 1, 2, 3].flatMap((b): [number, 0 | 1, number][] => [[b, 0, b % 2 ? 0.6 : 0.52], [b, 1, 0.36]]) };
/** Rings through 3 and leaves beat 4 open: a phrase end without a fill. */
export const LONG: RideCell = { id: "long", hits: [[0, 0, 0.56], [1, 0, 0.6], [1, 1, 0.36], [2, 0, 0.58]] };

export const BASS_TOUCH: { weight: number; value: BassTouch }[] = [
  { weight: 0.3, value: { length: () => 0.92, lean: [0.08, -0.06, 0.03, -0.05] } }, // legato, on 1
  { weight: 0.2, value: { length: () => 0.55, lean: [0.05, -0.02, 0.04, -0.02] } }, // short, bouncing
  { weight: 0.2, value: { length: (b) => (b % 2 ? 0.5 : 0.95), lean: [-0.02, 0.1, -0.05, 0.1] } }, // long-short, 2 and 4 pulled
  { weight: 0.15, value: { length: () => 0.8, lean: [0.15, -0.09, 0.08, -0.07] } }, // heavy downbeats
  { weight: 0.15, value: { length: (b) => (b === 3 ? 0.45 : 0.9), lean: [0.02, -0.03, 0.02, 0.12] } }, // into the barline
];

/**
 * Fill vocabulary. `t` is a triplet or (fast) swung-eighth step. Small fills mark
 * four-bar phrases, medium ones section ends, big ones the end of the form.
 */
export function fills(sw: number, fast: boolean) {
  const t = fast ? sw : 1 / 3;
  const step = (k: number) => (fast ? Math.floor(k / 2) + (k % 2 ? sw : 0) : k / 3);
  const small: Fill[] = [
    { start: 3, hits: [[sw, "snare", 0.32]] }, // a snare on the and of 4
    { start: 3, hits: [[0, "snare", 0.22], [sw, "snare", 0.34]] },
    { start: 3, hits: [[0, "kick", 0.3], [sw, "snare", 0.36]] }, // a set-up into the next phrase
    { start: 2, hits: [[sw, "snare", 0.24], [1 + sw, "kick", 0.32]] },
    { start: 3, hits: [[0, "kick", 0.28], [t, "snare", 0.26], [2 * t, "snare", 0.34]] },
    { start: 2, hits: [[sw, "snare", 0.22], [1 + sw, "snare", 0.3]] },
  ];
  const medium: Fill[] = [
    { start: 3, hits: [[0, "snare", 0.26], [t, "snare", 0.32], [2 * t, "snare", 0.4]] },
    { start: 2, hits: [[sw, "snare", 0.26], [1, "snare", 0.3], [1 + sw, "tomHigh", 0.36], [1 + (fast ? sw : 2 / 3), "tomLow", 0.4]] },
    { start: 3, hits: [[0, "snare", 0.3], [t, "tomHigh", 0.34], [2 * t, "tomLow", 0.4]] },
    { start: 2, hits: [[0, "snare", 0.24], [sw, "snare", 0.3], [1, "kick", 0.34], [1 + sw, "snare", 0.4]] },
    { start: 2, hits: [[0, "snare", 0.24], [t, "snare", 0.26], [2 * t, "tomHigh", 0.3], [1, "tomHigh", 0.32], [1 + t, "tomLow", 0.36], [1 + 2 * t, "tomLow", 0.4]] },
    { start: 2, hits: [[sw, "kick", 0.32], [1, "snare", 0.3], [1 + sw, "kick", 0.36]] },
  ];
  const run = (sounds: DrumSound[], from: number): Fill => ({
    start: from,
    hits: sounds.map((sd, k) => [step(k), sd, 0.3 + (k * 0.22) / sounds.length]),
  });
  const big: Fill[] = [
    run(["snare", "snare", "snare", "tomHigh", "tomHigh", "tomLow"], 2),
    run(["snare", "tomHigh", "snare", "tomHigh", "tomLow", "tomLow"], 2),
    run(["tomHigh", "tomHigh", "tomHigh", "snare", "tomLow", "tomLow"], 2),
    run(["snare", "snare", "tomHigh", "snare", "tomLow", "kick"], 2),
    run(["snare", "kick", "snare", "tomHigh", "kick", "tomLow"], 2),
  ];
  return { small, medium, big };
}

/** Snare (and kick) comping figures over one bar, as [beat, sound, velocity]; `sw` is the swung offbeat. */
export const SNARE_COMP: ((sw: number) => [number, DrumSound, number][])[] = [
  (sw) => [[1 + sw, "snare", 0.2]],
  (sw) => [[3 + sw, "snare", 0.2]],
  (sw) => [[1 + sw, "snare", 0.16], [3 + sw, "snare", 0.22]],
  () => [[2 + 1 / 3, "snare", 0.14], [2 + 2 / 3, "snare", 0.2]],
  (sw) => [[sw, "snare", 0.16], [2 + sw, "snare", 0.2]],
  () => [[1 + 2 / 3, "snare", 0.16], [2, "kick", 0.24]],
  () => [[3, "snare", 0.14], [3 + 1 / 3, "snare", 0.13], [3 + 2 / 3, "snare", 0.22]],
  (sw) => [[2 + sw, "kick", 0.28], [3 + sw, "snare", 0.22]],
];

/** Level factor for the swing ride and hats (2 dB). */
export const CYMBALS = 10 ** (2 / 20);

export const swing = partStyle({
  id: "swing",
  reads: ["comp"],
  name: "Swing",
  twoFeel: true,
  // A piano trio, like the reference tracks: rhythm guitar only when a chart asks for it.
  band: ["bass", "piano", "drums"],
  // The bass leads and the piano sits under it (context/backing-track-design.md); the drums
  // 3.5 dB nearer the bass than the backing tracks have them, as on the original records
  // (drums 3 to 7 dB nearer in the solos, context/original-records.md).
  // Against Freddie Freeloader's stems (A-weighted, the horn solos) the piano sits 3 dB over the drums and 10 over the
  // bass, the drums 7 over the bass. Matched to that, the maintainer heard the drums too loud against the piano
  // (2026-12-16): the piano 3 dB and the bass 2 dB up against the drums, then the whole band 1.5 dB down.
  // The piano a further dB down so it doesn't take over, the bass a dB up (2026-12-16).
  mix: { bass: 6.5, guitar: -6, piano: -1.5, drums: 4.5 },
  // The ride and closed hats 2 dB up: eleven swing backing tracks average -25.4 dB in the hat band, the site measured -28.5.
  setup: { cymbals: CYMBALS },
  state: { registerDrift: 0, strolling: false, pianoLow: null },
  moment: swingMoment(RECORD_SWING),
  ending: swingEnding(),
  // The record-based band, playing together (method C, study.ts): the maintainer picked it on the style study's
  // demo (2026-12-15) over the earlier band (A) and the record shapes alone (B).
  parts: [
    walkingBass({ touches: BASS_TOUCH, method: "C" }),
    fourGuitar(),
    // The pianists' rules (study.ts `rolesAt`, after Kelly): bars in two-bar units, the barline marked, each bar a fresh
    // figure of his; the maintainer's pick from the piano demo, 2026-12-16 (it replaces one figure per section). From 135
    // BPM up his own up-tempo bars (Remember, 1960) take over rather than Garland's, whose offbeats are his way at any
    // tempo: the maintainer's pick from the tempo demo, 2026-12-16.
    swingPiano({ grooves: { main: GROOVES, fast: GROOVES_FAST, busy: GROOVES_BUSY, two: GROOVES_TWO }, adds: ADDS, method: "C", pianist: "rules", upTempo: "kelly" }),
    // A head in two 3 dB further down (the maintainer's pick from the head demo, 2026-12-16).
    swingDrums({ spang: SPANG, rides: RIDE, double: DOUBLE, long: LONG, snare: SNARE_COMP, fills, method: "C", headDb: 3 }),
  ],
  finish: ({ kit }) => kit.events.sort((a, b) => a.time - b.time),
});
