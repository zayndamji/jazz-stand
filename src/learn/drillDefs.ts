import type { Chart } from "../chart/types";

/**
 * Each drill is one skill. Item drills go through the tune's scales, chords or solo phrases one at a time, and you
 * mark each learned; question drills ask, and the site checks the answer.
 */
export type DrillId = "scales" | "chords" | "where" | "name" | "next" | "phrases";
export type DrillKind = "items" | "question";

export interface DrillDef {
  id: DrillId;
  name: string;
  /** The skill, in a few words, for the list of drills. */
  skill: string;
  /** What to do, in a line. */
  task: string;
  kind: DrillKind;
}

export const DRILLS: DrillDef[] = [
  {
    id: "scales",
    name: "Scales",
    skill: "Each scale in the tune",
    task: "The band holds one chord. Play its scale up and down until it feels easy, then mark it learned.",
    kind: "items",
  },
  {
    id: "chords",
    name: "Chord tones",
    skill: "Each chord, note by note",
    task: "The band holds one chord. Play its notes from the root up and back down, then mark it learned.",
    kind: "items",
  },
  {
    id: "phrases",
    name: "Phrase by phrase",
    skill: "The solo, by ear",
    task: "Listen to a phrase, echo it back in turns with the soloist, then play it alone.",
    kind: "items",
  },
  {
    id: "where",
    name: "Where are we?",
    skill: "Follow the form by ear",
    task: "The band plays four bars from somewhere in the tune. Click the bar they start on.",
    kind: "question",
  },
  {
    id: "name",
    name: "Name the chord",
    skill: "Hear what kind of chord",
    task: "The band repeats the lit bar with its chord hidden. Say what kind of chord it is.",
    kind: "question",
  },
  {
    id: "next",
    name: "What comes next?",
    skill: "Know the changes by heart",
    task: "The chords are hidden. The band plays up to a change: choose the chord that comes.",
    kind: "question",
  },
];

/** The drills a chart offers: phrase by phrase only for a transcription. */
export const drillsFor = (chart: Chart) => DRILLS.filter((d) => d.id !== "phrases" || !!chart.transcription);

export const drillById = (id: string) => DRILLS.find((d) => d.id === id);
