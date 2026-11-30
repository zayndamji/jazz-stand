import type { Chart } from "../chart/types";
import type { Family } from "./questions";
import type { LearnView, PanelLevel } from "./session";

/** Drills that ask a question the site checks, and drills you play and mark yourself. */
export type DrillId = "where" | "chord" | "next" | "scales" | "tones" | "roots" | "keys" | "phrases";
export type DrillKind = "question" | "play";

export interface Level {
  id: string;
  name: string;
  /** What the page changes for this level (a question drill adds its own answer handling). */
  view: LearnView;
}

export interface DrillDef {
  id: DrillId;
  name: string;
  kind: DrillKind;
  /** One line on what to do. */
  task: string;
  levels: (chart: Chart, headAvailable: boolean) => Level[];
}

/** The families each level of "Name the chord" asks about. */
export const CHORD_LEVELS: Record<string, Family[]> = {
  three: ["major", "minor", "dominant"],
  five: ["major", "minor", "dominant", "half", "diminished"],
};

const panel = (level: PanelLevel): LearnView => ({ panel: level });

export const DRILLS: DrillDef[] = [
  {
    id: "where",
    name: "Where are we?",
    kind: "question",
    task: "The band plays a few bars. Click the bar they start on.",
    levels: (_, head) => [
      ...(head ? [{ id: "melody", name: "With the melody", view: { hidePlace: true, melody: "every" as const } }] : []),
      { id: "band", name: "Band, chords shown", view: { hidePlace: true, melody: "off" } },
      { id: "rhythm", name: "Bass and drums only", view: { hidePlace: true, melody: "off", mute: ["piano", "guitar", "guide"] } },
      { id: "hidden", name: "Chords hidden", view: { hidePlace: true, melody: "off", hideChords: true } },
    ],
  },
  {
    id: "chord",
    name: "Name the chord",
    kind: "question",
    task: "The band repeats the lit bar with its chord hidden. Name the kind of chord.",
    levels: () => [
      { id: "three", name: "Major, minor, dominant", view: { hideChords: true, melody: "off" } },
      { id: "five", name: "Add half-diminished, diminished", view: { hideChords: true, melody: "off" } },
    ],
  },
  {
    id: "next",
    name: "What comes next?",
    kind: "question",
    task: "With the chords hidden, the band plays up to a change. Choose the chord that comes next.",
    levels: () => [
      { id: "mixed", name: "Chords from the tune", view: { hideChords: true } },
      { id: "same-root", name: "Same root, which kind", view: { hideChords: true } },
    ],
  },
  {
    id: "scales",
    name: "Scales",
    kind: "play",
    task: "Play each chord's scale up and down in time, then mark how it went.",
    levels: () => [
      { id: "shown", name: "Scale shown", view: panel("full") },
      { id: "named", name: "Scale name only", view: panel("names") },
      { id: "hidden", name: "Chords only", view: panel("hidden") },
    ],
  },
  {
    id: "tones",
    name: "Chord tones",
    kind: "play",
    task: "Play each chord's tones, landing on the change, then mark how it went.",
    levels: () => [
      { id: "shown", name: "Tones shown", view: panel("tones") },
      { id: "named", name: "Chord name only", view: panel("names") },
      { id: "hidden", name: "Chords hidden", view: { panel: "hidden", hideChords: true } },
    ],
  },
  {
    id: "roots",
    name: "Roots",
    kind: "play",
    task: "The bass lays out. Play the root of each chord on beat 1, then mark how it went.",
    levels: () => [
      { id: "shown", name: "Chords shown", view: { mute: ["bass"], panel: "names" } },
      { id: "hidden", name: "Chords hidden", view: { mute: ["bass"], hideChords: true } },
    ],
  },
  {
    id: "keys",
    name: "All keys",
    kind: "play",
    task: "Play the tune in a key, then mark how it went. Work round all twelve.",
    // One level a key, up by half steps from the original (Transpose's −5 to +6, so +7 is −5).
    levels: () => Array.from({ length: 12 }, (_, i) => (i > 6 ? i - 12 : i)).map((t) => ({ id: `t${t}`, name: String(t), view: { transpose: t } })),
  },
  {
    id: "phrases",
    name: "Phrase by phrase",
    kind: "play",
    task: "Learn the solo a phrase at a time by ear: listen, echo it back, then play it alone.",
    levels: () => [
      { id: "listen", name: "Listen", view: { melody: "every" } },
      { id: "echo", name: "Echo: solo, then you", view: { melody: "every" } },
      { id: "alone", name: "You alone", view: { melody: "every", mute: ["melody"] } },
    ],
  },
];

/** The drills a chart offers: a transcription adds phrase by phrase. */
export const drillsFor = (chart: Chart) => DRILLS.filter((d) => d.id !== "phrases" || !!chart.transcription);

export const drillById = (id: string) => DRILLS.find((d) => d.id === id);
