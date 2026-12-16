import {
  INTERVALS,
  SEVENTHS,
  TRIADS,
  above,
  below,
  choose,
  chordNotes,
  intervalById,
  noteText,
  pickRoot,
  shuffled,
  spellingText,
  wrongNotes,
  wrongSpellings,
  type Clef,
  type Note,
  type Quality,
} from "./theory";

export type TopicId = "intervals" | "triads" | "sevenths";
export type Mode = "hear" | "read";
/** How an interval sounds: the top note after the bottom, before it, both at once, or any of these. */
export type Direction = "up" | "down" | "together" | "mixed";
/** How a chord sounds: one note at a time from the root, all at once, or the one then the other. */
export type Spread = "broken" | "together" | "both";
/** What a written question asks: the name of what's on the staff, or the notes of a named one. */
export type ReadKind = "name" | "spell";
export type ClefChoice = Clef | "both";

/** One thing a topic tells apart (an interval, a chord quality): a toggle in its settings, an answer, a line in the record. */
export interface TopicItem {
  id: string;
  name: string;
  /** A chord's symbol after a root ("m7♭5"), shown beside its name. */
  symbol?: string;
}

export interface TopicDef {
  id: TopicId;
  name: string;
  items: TopicItem[];
  /** The items on until the learner changes them. */
  defaults: string[];
}

/** To the ear the tritone is one interval; written, it is an augmented 4th or a diminished 5th. */
const HEARD_INTERVALS: TopicItem[] = INTERVALS.filter((i) => i.id !== "d5").map((i) => (i.id === "A4" ? { id: "TT", name: "Tritone" } : { id: i.id, name: i.name }));
const qualityItems = (qs: Quality[]): TopicItem[] => qs.map((q) => ({ id: q.id, name: q.name, symbol: q.symbol }));

export const TOPICS: TopicDef[] = [
  { id: "intervals", name: "Intervals", items: HEARD_INTERVALS, defaults: HEARD_INTERVALS.map((i) => i.id) },
  { id: "triads", name: "Triads", items: qualityItems(TRIADS), defaults: TRIADS.map((q) => q.id) },
  { id: "sevenths", name: "Seventh chords", items: qualityItems(SEVENTHS), defaults: ["maj7", "7", "m7", "m7b5", "dim7"] },
];

export const topicById = (id: string) => TOPICS.find((t) => t.id === id);

/** A topic's settings, kept per topic in the browser. */
export interface TopicSettings {
  mode: Mode;
  items: string[];
  direction: Direction;
  spread: Spread;
  read: ReadKind;
  clef: ClefChoice;
}

export const defaultSettings = (t: TopicDef): TopicSettings => ({ mode: "hear", items: t.defaults, direction: "up", spread: "both", read: "name", clef: "treble" });

/** Settings read back from storage: anything unknown falls back to the default, and at least two items stay on. */
export function parseSettings(t: TopicDef, raw: string | null): TopicSettings {
  const d = defaultSettings(t);
  let v: Partial<Record<keyof TopicSettings, unknown>> = {};
  try {
    const parsed = JSON.parse(raw ?? "{}");
    if (parsed && typeof parsed === "object") v = parsed;
  } catch {
    return d;
  }
  const oneOf = <T extends string>(x: unknown, options: readonly T[], fallback: T): T => (options.includes(x as T) ? (x as T) : fallback);
  const known = Array.isArray(v.items) ? t.items.map((i) => i.id).filter((id) => (v.items as unknown[]).includes(id)) : d.items;
  return {
    mode: oneOf(v.mode, ["hear", "read"], d.mode),
    items: known.length >= 2 ? known : d.items,
    direction: oneOf(v.direction, ["up", "down", "together", "mixed"], d.direction),
    spread: oneOf(v.spread, ["broken", "together", "both"], d.spread),
    read: oneOf(v.read, ["name", "spell"], d.read),
    clef: oneOf(v.clef, ["treble", "bass", "both"], d.clef),
  };
}

/** An answer button. */
export interface Choice {
  id: string;
  label: string;
  /** A chord symbol beside its name, in muted type. */
  detail?: string;
}

export interface Question {
  kind: "hear" | "name" | "spell";
  /** The notes as they sound or are drawn, in order: a broken interval or chord plays them left to right. */
  notes: Note[];
  /** Struck together (a block chord, a harmonic interval) rather than one after another. */
  together: boolean;
  /** For a broken chord heard "both" ways: the notes one at a time, then together. */
  thenTogether?: boolean;
  clef: Clef;
  /** What a spelling question asks for: "Major 6th above E♭", "F♯ minor". */
  prompt?: string;
  choices: Choice[];
  answer: string;
  /** The record's line for this question: the interval or quality asked. */
  item: string;
  /** What it was, said after the answer: "E♭ up to C", "F♯m: F♯ A C♯". */
  reveal: string;
}

/** The interval a heard item id stands for: the tritone as an augmented 4th or a diminished 5th, either spelling. */
const heardInterval = (id: string, rand: () => number) => intervalById(id === "TT" ? choose(["A4", "d5"], rand) : id);

const clefFor = (s: TopicSettings, rand: () => number): Clef => (s.clef === "both" ? choose(["treble", "bass"] as const, rand) : s.clef);

/** A chord's name as a chart writes it: "F♯m7♭5", "E♭" for a major triad. */
const chordName = (root: Note, q: Quality) => noteText(root) + q.symbol;

/** The next question for a topic and its settings. */
export function makeQuestion(topic: TopicDef, s: TopicSettings, rand: () => number = Math.random): Question {
  const itemId = choose(s.items, rand);
  return topic.id === "intervals" ? intervalQuestion(s, itemId, rand) : chordQuestion(topic, s, itemId, rand);
}

function intervalQuestion(s: TopicSettings, itemId: string, rand: () => number): Question {
  const interval = heardInterval(itemId, rand);
  const clef = clefFor(s, rand);
  const onStaff = s.mode === "read";
  const root = pickRoot((r) => [r, above(r, interval)], rand, onStaff ? clef : null)!;
  const top = above(root, interval);
  if (s.mode === "hear") {
    const direction = s.direction === "mixed" ? choose(["up", "down", "together"] as const, rand) : s.direction;
    const notes = direction === "down" ? [top, root] : [root, top];
    const reveal = direction === "together" ? `${noteText(root)} and ${noteText(top)}` : `${noteText(notes[0])} ${direction} to ${noteText(notes[1])}`;
    const choices = HEARD_INTERVALS.filter((i) => s.items.includes(i.id)).map((i) => ({ id: i.id, label: i.name }));
    return { kind: "hear", notes, together: direction === "together", clef: root.octave >= 4 ? "treble" : "bass", choices, answer: itemId, item: itemId, reveal };
  }
  if (s.read === "name") {
    // Written, the tritone's two spellings are different answers.
    const ids = s.items.flatMap((id) => (id === "TT" ? ["A4", "d5"] : [id]));
    const choices = INTERVALS.filter((i) => ids.includes(i.id)).map((i) => ({ id: i.id, label: i.name }));
    return { kind: "name", notes: [root, top], together: false, clef, choices, answer: interval.id, item: interval.id, reveal: `${noteText(root)} up to ${noteText(top)}` };
  }
  // Spell it: the note an interval above a note, from the right one and three that look like it.
  const choices = shuffled([top, ...wrongNotes(top, rand, 3)], rand).map((n) => ({ id: noteText(n), label: noteText(n) }));
  return {
    kind: "spell",
    notes: [root, top],
    together: false,
    clef,
    prompt: `${interval.name} above ${noteText(root)}`,
    choices,
    answer: noteText(top),
    item: interval.id,
    reveal: `${noteText(root)} up to ${noteText(top)}`,
  };
}

function chordQuestion(topic: TopicDef, s: TopicSettings, itemId: string, rand: () => number): Question {
  const qualities = topic.id === "triads" ? TRIADS : SEVENTHS;
  const quality = qualities.find((q) => q.id === itemId)!;
  const clef = clefFor(s, rand);
  const onStaff = s.mode === "read";
  const root = pickRoot((r) => chordNotes(r, quality), rand, onStaff ? clef : null)!;
  const notes = chordNotes(root, quality);
  const reveal = `${chordName(root, quality)}: ${spellingText(notes)}`;
  const nameChoices = qualities.filter((q) => s.items.includes(q.id)).map((q) => ({ id: q.id, label: q.name, ...(q.symbol && { detail: q.symbol }) }));
  if (s.mode === "hear") {
    const together = s.spread === "together";
    return { kind: "hear", notes, together, thenTogether: s.spread === "both", clef: root.octave >= 4 ? "treble" : "bass", choices: nameChoices, answer: itemId, item: itemId, reveal };
  }
  if (s.read === "name") return { kind: "name", notes, together: true, clef, choices: nameChoices, answer: itemId, item: itemId, reveal };
  const options = shuffled([notes, ...wrongSpellings(notes, rand, 3)], rand).map((ns) => ({ id: spellingText(ns), label: spellingText(ns) }));
  return { kind: "spell", notes, together: true, clef, prompt: `${noteText(root)} ${quality.name.toLowerCase()}`, choices: options, answer: spellingText(notes), item: itemId, reveal };
}

/** The notes of an answer the learner picked, to hear beside the right one: the picked interval or quality from the same root. */
export function pickedNotes(topic: TopicDef, q: Question, choiceId: string): Note[] | null {
  if (q.kind !== "hear") return null;
  if (topic.id === "intervals") {
    const i = heardInterval(choiceId, () => 0);
    const down = !q.together && q.notes[0] && q.notes[1] && q.notes[0].octave * 7 + q.notes[0].letter > q.notes[1].octave * 7 + q.notes[1].letter;
    return down ? [q.notes[0], below(q.notes[0], i)] : [q.notes[0], above(q.notes[0], i)];
  }
  const quality = (topic.id === "triads" ? TRIADS : SEVENTHS).find((x) => x.id === choiceId);
  return quality ? chordNotes(q.notes[0], quality) : null;
}
