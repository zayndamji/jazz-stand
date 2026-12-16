import {
  DEGREE_NAMES,
  EXTENSIONS,
  INTERVALS,
  SCALE_DEFS,
  SEVENTHS,
  TRIADS,
  above,
  below,
  cadence,
  choose,
  chordNotes,
  intervalById,
  keyDegrees,
  keyFor,
  keyText,
  midiOf,
  moveBy,
  noteText,
  pickRoot,
  scaleById,
  scaleWithOctave,
  shuffled,
  signatureText,
  spellingText,
  wrongNotes,
  wrongSpellings,
  type Clef,
  type Interval,
  type Key,
  type Note,
  type Quality,
  type ScaleDef,
  staffPosition,
} from "./theory";
import { DIATONIC_TRIADS, type TuneChord } from "./tuneChords";

import { TOPIC_LIST, type TopicId } from "./topicList";

export type { TopicId };
/** Look shows what each term is; Hear and Read ask questions. Every topic has Look; `TopicDef.modes` lists its others. */
export type Mode = "look" | "hear" | "read";
export type ClefChoice = Clef | "both";
export type KeyChoice = "major" | "minor" | "both";
/** A setting's option: its id and its label. */
export type Option = readonly [id: string, label: string];

/** One thing a topic tells apart (an interval, a chord quality, a scale): a toggle in its settings, an answer, a line in the record. */
export interface TopicItem {
  id: string;
  name: string;
  /** Shown muted beside its name: a chord's symbol ("m7♭5"), a degree's function. */
  symbol?: string;
}

export interface TopicDef {
  id: TopicId;
  name: string;
  /** The label of the items' row ("Intervals", "Chords"). */
  itemsLabel: string;
  items: TopicItem[];
  /** The items on until the learner changes them. */
  defaults: string[];
  modes: Mode[];
  /** How a heard question sounds (Up, Down...; Broken, Together...; the key set by a cadence or a scale). */
  played?: { label: string; options: Option[] };
  /** What a written question asks (Name it, Spell it...). */
  read: Option[];
  /** Whether written questions sit on a staff whose clef the learner picks. */
  clef: boolean;
  /** Whether the questions are in major keys, minor keys or both. */
  keys: boolean;
  /** One more choice of the topic's own, in either mode ("Chords": triads or seventh chords). */
  variant?: { label: string; options: Option[] };
  /** Read questions that use neither the clef nor the variant (a tune's own chords). */
  bare?: string[];
  /** The fewest items that can be on: 2 where the items are the answers, 1 where they only pick the questions. */
  minItems?: number;
  /** The settings Look draws with (its chords, major or minor). */
  lookUses?: ("variant" | "keys")[];
}

export const minItemsOf = (t: TopicDef) => t.minItems ?? 2;

/** To the ear the tritone is one interval; written, it is an augmented 4th or a diminished 5th. */
export const HEARD_INTERVALS: TopicItem[] = INTERVALS.filter((i) => i.id !== "d5").map((i) => (i.id === "A4" ? { id: "TT", name: "Tritone" } : { id: i.id, name: i.name }));
const qualityItems = (qs: Quality[]): TopicItem[] => qs.map((q) => ({ id: q.id, name: q.name, symbol: q.symbol }));
const ids = (items: TopicItem[]) => items.map((i) => i.id);
const NAME_SPELL: Option[] = [
  ["name", "Name it"],
  ["spell", "Spell it"],
];

export const INVERSIONS = ["Root position", "1st inversion", "2nd inversion", "3rd inversion"];
/** Roman numerals of each degree's triad, and its seventh chord, in major and minor (the minor 7th raised). */
export const MAJOR_NUMERALS = ["I", "ii", "iii", "IV", "V", "vi", "vii°"];
export const MINOR_NUMERALS = ["i", "ii°", "III", "iv", "V", "VI", "vii°"];
export const MAJOR_SEVENTH_NUMERALS = ["Imaj7", "ii7", "iii7", "IVmaj7", "V7", "vi7", "viiø7"];
export const MINOR_SEVENTH_NUMERALS = ["i7", "iiø7", "IIImaj7", "iv7", "V7", "VImaj7", "vii°7"];
export const DIATONIC_SEVENTHS = { major: ["maj7", "m7", "m7", "maj7", "7", "m7", "m7b5"], minor: ["m7", "m7b5", "maj7", "m7", "7", "maj7", "dim7"] };

/** Time signatures: beats per bar, the beat's note, and for compound meters the dotted beat's three eighths. */
export const METERS: Record<string, { beats: number; beatType: number; compound: boolean }> = {
  "2/4": { beats: 2, beatType: 4, compound: false },
  "3/4": { beats: 3, beatType: 4, compound: false },
  "4/4": { beats: 4, beatType: 4, compound: false },
  "6/8": { beats: 6, beatType: 8, compound: true },
  "9/8": { beats: 9, beatType: 8, compound: true },
  "12/8": { beats: 12, beatType: 8, compound: true },
};

/** A chord from the tonic: its root letters and half steps up (a ♭II is one letter and one half step), and its quality's id. */
export type ChordSpec = [steps: number, semis: number, quality: string];
const I: ChordSpec = [0, 0, "maj"];
const IV: ChordSpec = [3, 5, "maj"];
const V: ChordSpec = [4, 7, "maj"];

/** Cadences and jazz progressions as numerals and chords from the tonic (the minor ii-V-i from a minor tonic). */
export const PROGRESSIONS: { id: string; name: string; numerals: string[]; minor: boolean; chords: ChordSpec[] }[] = [
  { id: "authentic", name: "Authentic", numerals: ["I", "IV", "V", "I"], minor: false, chords: [I, IV, V, I] },
  { id: "plagal", name: "Plagal", numerals: ["I", "vi", "IV", "I"], minor: false, chords: [I, [5, 9, "min"], IV, I] },
  { id: "half", name: "Half", numerals: ["I", "IV", "I", "V"], minor: false, chords: [I, IV, I, V] },
  { id: "deceptive", name: "Deceptive", numerals: ["I", "IV", "V", "vi"], minor: false, chords: [I, IV, V, [5, 9, "min"]] },
  { id: "iiVI", name: "Major ii-V-I", numerals: ["ii7", "V7", "Imaj7"], minor: false, chords: [[1, 2, "m7"], [4, 7, "7"], [0, 0, "maj7"]] },
  { id: "iiVImin", name: "Minor ii-V-i", numerals: ["iiø7", "V7", "i7"], minor: true, chords: [[1, 2, "m7b5"], [4, 7, "7"], [0, 0, "m7"]] },
  { id: "turnaround", name: "Turnaround", numerals: ["Imaj7", "vi7", "ii7", "V7"], minor: false, chords: [[0, 0, "maj7"], [5, 9, "m7"], [1, 2, "m7"], [4, 7, "7"]] },
  { id: "secondary", name: "Secondary dominant", numerals: ["Imaj7", "VI7", "ii7", "V7", "Imaj7"], minor: false, chords: [[0, 0, "maj7"], [5, 9, "7"], [1, 2, "m7"], [4, 7, "7"], [0, 0, "maj7"]] },
  { id: "tritone", name: "Tritone sub", numerals: ["ii7", "♭II7", "Imaj7"], minor: false, chords: [[1, 2, "m7"], [1, 1, "7"], [0, 0, "maj7"]] },
  { id: "altered", name: "Altered ii-V-I", numerals: ["ii7", "V7alt", "Imaj7"], minor: false, chords: [[1, 2, "m7"], [4, 7, "7alt"], [0, 0, "maj7"]] },
  {
    id: "coltrane",
    name: "Coltrane changes",
    numerals: ["Imaj7", "♭III7", "♭VImaj7", "VII7", "IIImaj7", "V7", "Imaj7"],
    minor: false,
    chords: [[0, 0, "maj7"], [2, 3, "7"], [5, 8, "maj7"], [6, 11, "7"], [2, 4, "maj7"], [4, 7, "7"], [0, 0, "maj7"]],
  },
];

/** The 12-bar blues forms, a bar a list of chords from the tonic, with their numerals. */
export const BLUES: { id: string; name: string; minor: boolean; bars: { numeral: string; chord: ChordSpec }[][] }[] = (() => {
  const c = (numeral: string, steps: number, semis: number, quality: string) => ({ numeral, chord: [steps, semis, quality] as ChordSpec });
  const I7 = c("I7", 0, 0, "7");
  const IV7 = c("IV7", 3, 5, "7");
  const V7 = c("V7", 4, 7, "7");
  const i7 = c("i7", 0, 0, "m7");
  const iv7 = c("iv7", 3, 5, "m7");
  return [
    { id: "basic", name: "Basic blues", minor: false, bars: [[I7], [I7], [I7], [I7], [IV7], [IV7], [I7], [I7], [V7], [IV7], [I7], [V7]] },
    {
      id: "jazz",
      name: "Jazz blues",
      minor: false,
      bars: [[I7], [IV7], [I7], [c("v7", 4, 7, "m7"), I7], [IV7], [c("♯iv°7", 3, 6, "dim7")], [I7], [c("VI7", 5, 9, "7")], [c("ii7", 1, 2, "m7")], [V7], [I7, c("VI7", 5, 9, "7")], [c("ii7", 1, 2, "m7"), V7]],
    },
    { id: "minor", name: "Minor blues", minor: true, bars: [[i7], [iv7], [i7], [i7], [iv7], [iv7], [i7], [i7], [c("VI7", 5, 8, "7")], [V7], [i7], [V7]] },
  ];
})();

const ALL_QUALITIES = [...TRIADS, ...SEVENTHS, ...EXTENSIONS];
export const qualityById = (id: string) => ALL_QUALITIES.find((q) => q.id === id)!;
/** A chord spec's notes on a tonic. */
export const specNotes = (tonic: Note, [steps, semis, q]: ChordSpec) => chordNotes(moveBy(tonic, steps, semis), qualityById(q));
/** A chord spec's name on a tonic: "D♭7". */
export const specName = (tonic: Note, [steps, semis, q]: ChordSpec) => noteText(moveBy(tonic, steps, semis)) + qualityById(q).symbol;

const KEY_COUNTS: TopicItem[] = Array.from({ length: 8 }, (_, n) => ({ id: `k${n}`, name: n === 0 ? "None" : String(n) }));
const DEGREES: TopicItem[] = DEGREE_NAMES.map((name, i) => ({ id: `d${i + 1}`, name: String(i + 1), symbol: name }));

/** Each topic's questions and settings, in the hub's order (`TOPIC_LIST`). */
const DEFS: Omit<TopicDef, "name">[] = [
  {
    id: "intervals",
    itemsLabel: "Intervals",
    items: HEARD_INTERVALS,
    defaults: ids(HEARD_INTERVALS),
    modes: ["hear", "read"],
    played: {
      label: "Played",
      options: [
        ["up", "Up"],
        ["down", "Down"],
        ["together", "Together"],
        ["mixed", "Mixed"],
      ],
    },
    read: NAME_SPELL,
    clef: true,
    keys: false,
  },
  {
    id: "triads",
    itemsLabel: "Chords",
    items: qualityItems(TRIADS),
    defaults: TRIADS.map((q) => q.id),
    modes: ["hear", "read"],
    played: {
      label: "Played",
      options: [
        ["both", "Both"],
        ["broken", "Broken"],
        ["together", "Together"],
      ],
    },
    read: NAME_SPELL,
    clef: true,
    keys: false,
  },
  {
    id: "sevenths",
    itemsLabel: "Chords",
    items: qualityItems(SEVENTHS),
    defaults: ["maj7", "7", "m7", "m7b5", "dim7"],
    modes: ["hear", "read"],
    played: {
      label: "Played",
      options: [
        ["both", "Both"],
        ["broken", "Broken"],
        ["together", "Together"],
      ],
    },
    read: NAME_SPELL,
    clef: true,
    keys: false,
  },
  {
    id: "extensions",
    itemsLabel: "Chords",
    items: qualityItems(EXTENSIONS),
    defaults: ["maj9", "9", "m9", "13"],
    modes: ["hear", "read"],
    played: {
      label: "Played",
      options: [
        ["both", "Both"],
        ["broken", "Broken"],
        ["together", "Together"],
      ],
    },
    read: NAME_SPELL,
    clef: true,
    keys: false,
  },
  {
    id: "blues",
    itemsLabel: "Forms",
    items: BLUES.map((b) => ({ id: b.id, name: b.name })),
    defaults: ["basic", "jazz", "minor"],
    modes: ["hear", "read"],
    read: [["bar", "Name the bar"]],
    clef: false,
    keys: false,
  },
  {
    id: "scales",
    itemsLabel: "Scales",
    items: SCALE_DEFS.map((s) => ({ id: s.id, name: s.name })),
    defaults: ["major", "natural", "harmonic", "melodic"],
    modes: ["hear", "read"],
    played: {
      label: "Played",
      options: [
        ["up", "Up"],
        ["updown", "Up and down"],
      ],
    },
    read: NAME_SPELL,
    clef: true,
    keys: false,
  },
  {
    id: "keys",
    itemsLabel: "Sharps or flats",
    items: KEY_COUNTS,
    defaults: ["k0", "k1", "k2", "k3", "k4"],
    minItems: 1,
    modes: ["read"],
    read: [
      ["name", "Name it"],
      ["write", "Write it"],
      ["relative", "Relative key"],
    ],
    clef: true,
    keys: true,
  },
  {
    id: "degrees",
    itemsLabel: "Degrees",
    items: DEGREES,
    defaults: ["d1", "d3", "d5"],
    modes: ["hear", "read"],
    played: {
      label: "Key set by",
      options: [
        ["cadence", "Cadence"],
        ["scale", "Scale"],
      ],
    },
    read: [
      ["name", "Name it"],
      ["find", "Find it"],
      ["transpose", "Transpose"],
    ],
    clef: false,
    keys: true,
    lookUses: ["keys"],
  },
  {
    id: "inversions",
    itemsLabel: "Positions",
    items: INVERSIONS.map((name, i) => ({ id: `inv${i}`, name })),
    defaults: ["inv0", "inv1", "inv2", "inv3"],
    modes: ["hear", "read"],
    played: {
      label: "Played",
      options: [
        ["together", "Together"],
        ["both", "Both"],
      ],
    },
    read: NAME_SPELL,
    clef: true,
    keys: false,
    lookUses: ["variant"],
    variant: {
      label: "Chords",
      options: [
        ["triads", "Triads"],
        ["sevenths", "Seventh chords"],
        ["both", "Both"],
      ],
    },
  },
  {
    id: "numerals",
    itemsLabel: "Degrees",
    items: MAJOR_NUMERALS.map((n, i) => ({ id: `d${i + 1}`, name: String(i + 1), symbol: `${n} · ${MINOR_NUMERALS[i]}` })),
    defaults: ["d1", "d2", "d4", "d5", "d6"],
    modes: ["hear", "read"],
    read: [
      ["name", "Name it"],
      ["spell", "Spell it"],
      ["tune", "In a tune"],
    ],
    bare: ["tune"],
    lookUses: ["variant", "keys"],
    clef: true,
    keys: true,
    variant: {
      label: "Chords",
      options: [
        ["triads", "Triads"],
        ["sevenths", "Seventh chords"],
      ],
    },
  },
  {
    id: "notes",
    itemsLabel: "Notes",
    items: [
      { id: "nat", name: "Naturals" },
      { id: "acc", name: "Sharps and flats" },
      { id: "dbl", name: "Double sharps and flats" },
    ],
    defaults: ["nat", "acc"],
    minItems: 1,
    modes: ["read"],
    read: [
      ["name", "Name it"],
      ["enharmonic", "Enharmonics"],
    ],
    clef: true,
    keys: false,
  },
  {
    id: "rhythm",
    itemsLabel: "Meters",
    items: Object.keys(METERS).map((id) => ({ id, name: id })),
    defaults: ["2/4", "3/4", "4/4", "6/8"],
    modes: ["hear", "read"],
    played: {
      label: "Question",
      options: [
        ["meter", "Meter"],
        ["rhythm", "Rhythm"],
      ],
    },
    read: [
      ["beats", "Beats"],
      ["kind", "Meter type"],
    ],
    clef: false,
    keys: false,
    minItems: 1,
  },
  {
    id: "progressions",
    itemsLabel: "Progressions",
    items: PROGRESSIONS.map((p) => ({ id: p.id, name: p.name, symbol: p.numerals.join(" ") })),
    defaults: ["authentic", "plagal", "half", "deceptive"],
    modes: ["hear", "read"],
    read: [["name", "Name it"]],
    clef: false,
    keys: false,
  },
  {
    id: "dictation",
    itemsLabel: "Melodies",
    items: [
      { id: "steps", name: "Steps" },
      { id: "triad", name: "Leaps", symbol: "1 3 5" },
      { id: "dominant", name: "Leaps", symbol: "5 7 2" },
    ],
    defaults: ["steps"],
    modes: ["hear"],
    played: {
      label: "Key set by",
      options: [
        ["cadence", "Cadence"],
        ["scale", "Scale"],
      ],
    },
    read: [],
    clef: false,
    keys: true,
    lookUses: ["keys"],
    variant: {
      label: "Length",
      options: [
        ["4", "4 notes"],
        ["6", "6 notes"],
        ["8", "8 notes"],
      ],
    },
    minItems: 1,
  },
];

export const TOPICS: TopicDef[] = TOPIC_LIST.map(({ id, name }) => ({ ...DEFS.find((d) => d.id === id)!, name }));

export const topicById = (id: string) => TOPICS.find((t) => t.id === id);

/** A topic's settings, kept per topic in the browser. */
export interface TopicSettings {
  mode: Mode;
  items: string[];
  /** One of the topic's `played` options. */
  played: string;
  /** One of the topic's `read` options. */
  read: string;
  clef: ClefChoice;
  keys: KeyChoice;
  /** One of the topic's `variant` options. */
  variant: string;
}

export const defaultSettings = (t: TopicDef): TopicSettings => ({
  mode: t.modes[0],
  items: t.defaults,
  played: t.played?.options[0][0] ?? "",
  read: t.read[0]?.[0] ?? "",
  clef: "treble",
  keys: "major",
  variant: t.variant?.options[0][0] ?? "",
});

/** Settings read back from storage: anything unknown falls back to the default, and at least `minItems` stay on. */
export function parseSettings(t: TopicDef, raw: string | null): TopicSettings {
  const d = defaultSettings(t);
  let v: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(raw ?? "{}");
    if (parsed && typeof parsed === "object") v = parsed;
  } catch {
    return d;
  }
  const oneOf = <T extends string>(x: unknown, options: readonly T[], fallback: T): T => (options.includes(x as T) ? (x as T) : fallback);
  const known = Array.isArray(v.items) ? ids(t.items).filter((id) => (v.items as unknown[]).includes(id)) : d.items;
  const playedIds = t.played?.options.map((o) => o[0]) ?? [];
  return {
    mode: oneOf(v.mode, ["look", ...t.modes], d.mode),
    items: known.length >= minItemsOf(t) ? known : d.items,
    // Before 2026-12-16 the intervals kept this as `direction` and the chords as `spread`.
    played: oneOf(v.played ?? v.direction ?? v.spread, playedIds, d.played),
    read: oneOf(
      v.read,
      t.read.map((o) => o[0]),
      d.read,
    ),
    clef: oneOf(v.clef, ["treble", "bass", "both"], d.clef),
    keys: oneOf(v.keys, ["major", "minor", "both"], d.keys),
    variant: oneOf(
      v.variant,
      t.variant?.options.map((o) => o[0]) ?? [],
      d.variant,
    ),
  };
}

/** An answer button. */
export interface Choice {
  id: string;
  label: string;
  /** A chord symbol or a degree's function beside its name, in muted type. */
  detail?: string;
  /** A rhythm to pick, drawn on a small staff in place of the label (which screen readers still read). */
  staff?: StaffSpec;
}

/** What a staff shows: whole notes one after another or stacked, in a clef and a key signature (none drawn if empty). */
export interface StaffSpec {
  notes: Note[];
  together: boolean;
  clef: Clef;
  fifths: number;
  /** A rhythm on one pitch with its time signature, in place of the whole notes. */
  rhythm?: Rhythm;
}

/** One bar's rhythm: its time signature and its notes and rests, in sixteenths. */
export interface Rhythm {
  beats: number;
  beatType: number;
  events: RhythmEvent[];
}

export interface RhythmEvent {
  /** Length in sixteenths: 2 an eighth, 4 a quarter, 6 a dotted quarter... */
  length: number;
  rest?: boolean;
  /** Where the note sits in a beam over the beat. */
  beam?: "begin" | "continue" | "end";
}

/** Notes for the piano: each step struck together, `pace` seconds apart; an empty step is a rest. The last step rings. */
export interface Sound {
  steps: Note[][];
  pace: number;
  /** Each step's start in seconds, in place of `pace` apart (a rhythm). */
  times?: number[];
  /** Each step's loudness, 0 to 1 (a meter's accents). */
  velocities?: number[];
  /** Each step's length in seconds. */
  lengths?: number[];
}

export interface Question {
  /** Heard, read from a staff, or answered from a prompt. */
  kind: "hear" | "name" | "spell";
  /** What a prompt asks: "Major 6th above E♭", "Relative minor of E♭ major". */
  prompt?: string;
  /** The staff while the question is asked. */
  staff: StaffSpec | null;
  /** The staff once it's answered. */
  after: StaffSpec | null;
  /** The question heard, or the answer played back ("Hear it"). */
  sound: Sound | null;
  /** For a heard question, how each answer would have sounded ("Hear yours"). */
  choiceSounds?: Record<string, Sound>;
  choices: Choice[];
  answer: string;
  /** The record's line: the interval, quality, scale, count or degree asked. */
  item: string;
  /** What it was, said after the answer: "E♭ up to C", "F♯m: F♯ A C♯". */
  reveal: string;
  /** A dictation: the answer is this many choices in order (`answer` their ids joined by spaces), checked once all are in. */
  entry?: number;
}

const clefFor = (s: TopicSettings, rand: () => number): Clef => (s.clef === "both" ? choose(["treble", "bass"] as const, rand) : s.clef);
/** The clef a heard question's notes are drawn in once answered. */
const ledgerSpread = (notes: Note[], clef: Clef) => Math.max(0, ...notes.map((n) => Math.max(-staffPosition(n, clef), staffPosition(n, clef) - 8)));
const clefOf = (notes: Note[]): Clef => (ledgerSpread(notes, "treble") <= ledgerSpread(notes, "bass") ? "treble" : "bass");
const staffOf = (notes: Note[], together: boolean, clef: Clef = clefOf(notes), fifths = 0): StaffSpec => ({ notes, together, clef, fifths });
const minorOf = (s: TopicSettings, rand: () => number) => (s.keys === "both" ? rand() < 0.5 : s.keys === "minor");

/** What a question can draw on besides its settings: the library's chords that belong to their key (`tuneChords`). */
export interface QuestionContext {
  tuneChords?: TuneChord[];
}

/** The next question for a topic and its settings. */
export function makeQuestion(topic: TopicDef, s: TopicSettings, rand: () => number = Math.random, ctx: QuestionContext = {}): Question {
  const itemId = choose(s.items, rand);
  switch (topic.id) {
    case "intervals":
      return intervalQuestion(s, itemId, rand);
    case "triads":
    case "sevenths":
    case "extensions":
      return chordQuestion(topic, s, itemId, rand);
    case "blues":
      return bluesQuestion(s, itemId, rand);
    case "scales":
      return scaleQuestion(s, itemId, rand);
    case "keys":
      return keyQuestion(s, itemId, rand);
    case "degrees":
      return degreeQuestion(s, itemId, rand);
    case "inversions":
      return inversionQuestion(s, rand);
    case "numerals":
      return numeralQuestion(s, itemId, rand, ctx);
    case "notes":
      return noteQuestion(s, itemId, rand);
    case "rhythm":
      return rhythmQuestion(s, itemId, rand);
    case "progressions":
      return progressionQuestion(s, itemId, rand);
    case "dictation":
      return dictationQuestion(s, itemId, rand);
  }
}

// Intervals

/** The interval a heard item id stands for: the tritone as an augmented 4th or a diminished 5th, either spelling. */
const heardInterval = (id: string, rand: () => number) => intervalById(id === "TT" ? choose(["A4", "d5"], rand) : id);

function intervalSound(first: Note, i: Interval, direction: string): Sound {
  if (direction === "together") return { steps: [[first, above(first, i)]], pace: 0.75 };
  return { steps: direction === "down" ? [[first], [below(first, i)]] : [[first], [above(first, i)]], pace: 0.75 };
}

function intervalQuestion(s: TopicSettings, itemId: string, rand: () => number): Question {
  const interval = heardInterval(itemId, rand);
  const clef = clefFor(s, rand);
  const onStaff = s.mode === "read";
  const root = pickRoot((r) => [r, above(r, interval)], rand, onStaff ? clef : null)!;
  const top = above(root, interval);
  if (s.mode === "hear") {
    const direction = s.played === "mixed" ? choose(["up", "down", "together"] as const, rand) : s.played;
    const first = direction === "down" ? top : root;
    const notes = direction === "down" ? [top, root] : [root, top];
    const reveal = direction === "together" ? `${noteText(root)} and ${noteText(top)}` : `${noteText(notes[0])} ${direction} to ${noteText(notes[1])}`;
    const choices = HEARD_INTERVALS.filter((i) => s.items.includes(i.id)).map((i) => ({ id: i.id, label: i.name }));
    const choiceSounds = Object.fromEntries(choices.map((c) => [c.id, intervalSound(first, heardInterval(c.id, () => 0), direction)]));
    return { kind: "hear", staff: null, after: staffOf(notes, direction === "together"), sound: intervalSound(first, interval, direction), choiceSounds, choices, answer: itemId, item: itemId, reveal };
  }
  const written = staffOf([root, top], false, clef);
  const sound = intervalSound(root, interval, "up");
  const reveal = `${noteText(root)} up to ${noteText(top)}`;
  if (s.read === "name") {
    // Written, the tritone's two spellings are different answers.
    const named = s.items.flatMap((id) => (id === "TT" ? ["A4", "d5"] : [id]));
    const choices = INTERVALS.filter((i) => named.includes(i.id)).map((i) => ({ id: i.id, label: i.name }));
    return { kind: "name", staff: written, after: written, sound, choices, answer: interval.id, item: interval.id, reveal };
  }
  // Spell it: the note an interval above a note, from the right one and three that look like it.
  const choices = shuffled([top, ...wrongNotes(top, rand, 3)], rand).map((n) => ({ id: noteText(n), label: noteText(n) }));
  return { kind: "spell", prompt: `${interval.name} above ${noteText(root)}`, staff: null, after: written, sound, choices, answer: noteText(top), item: interval.id, reveal };
}

// Chords

/** A chord's name as a chart writes it: "F♯m7♭5", "E♭" for a major triad. */
const chordName = (root: Note, q: Quality) => noteText(root) + q.symbol;

export function chordSound(notes: Note[], played: string): Sound {
  const broken = notes.map((n) => [n]);
  return { steps: played === "together" ? [notes] : played === "broken" ? broken : [...broken, notes], pace: 0.75 };
}

function chordQuestion(topic: TopicDef, s: TopicSettings, itemId: string, rand: () => number): Question {
  const qualities = topic.id === "triads" ? TRIADS : topic.id === "sevenths" ? SEVENTHS : EXTENSIONS;
  const quality = qualities.find((q) => q.id === itemId)!;
  const clef = clefFor(s, rand);
  const onStaff = s.mode === "read";
  // A 13th spans an octave and a 6th: let it reach two ledger lines.
  const root = pickRoot((r) => chordNotes(r, quality), rand, onStaff ? clef : null, topic.id === "extensions" ? 2 : 1)!;
  const notes = chordNotes(root, quality);
  const reveal = `${chordName(root, quality)}: ${spellingText(notes)}`;
  const nameChoices = qualities.filter((q) => s.items.includes(q.id)).map((q) => ({ id: q.id, label: q.name, ...(q.symbol && { detail: q.symbol }) }));
  if (s.mode === "hear") {
    const choiceSounds = Object.fromEntries(qualities.filter((q) => s.items.includes(q.id)).map((q) => [q.id, chordSound(chordNotes(root, q), s.played)]));
    return { kind: "hear", staff: null, after: staffOf(notes, true), sound: chordSound(notes, s.played), choiceSounds, choices: nameChoices, answer: itemId, item: itemId, reveal };
  }
  const written = staffOf(notes, true, clef);
  const sound = chordSound(notes, "both");
  if (s.read === "name") return { kind: "name", staff: written, after: written, sound, choices: nameChoices, answer: itemId, item: itemId, reveal };
  const options = shuffled([notes, ...wrongSpellings(notes, rand, 3)], rand).map((ns) => ({ id: spellingText(ns), label: spellingText(ns) }));
  return { kind: "spell", prompt: `${noteText(root)} ${quality.name.toLowerCase()}`, staff: null, after: written, sound, choices: options, answer: spellingText(notes), item: itemId, reveal };
}

// Scales

/** A scale up, or up and back down (melodic minor coming down as the natural minor, as it's taught). */
export function scaleSound(root: Note, scale: ScaleDef, way: string): Sound {
  const up = scaleWithOctave(root, scale);
  const down = scale.id === "melodic" ? scaleWithOctave(root, scaleById("natural")) : up;
  const steps = way === "updown" ? [...up, ...down.slice(0, -1).reverse()] : up;
  return { steps: steps.map((n) => [n]), pace: 0.36 };
}

function scaleQuestion(s: TopicSettings, itemId: string, rand: () => number): Question {
  const scale = scaleById(itemId);
  const clef = clefFor(s, rand);
  const onStaff = s.mode === "read";
  // A jazz scale spelled from a root that would need E♯, B♯, F♭ or C♭ reads oddly (D whole tone's B♯ is a C): leave those roots out.
  const odd = (n: Note) => (n.letter === 2 || n.letter === 6 ? n.acc === 1 : n.letter === 3 || n.letter === 0 ? n.acc === -1 : false);
  const root = pickRoot((r) => scaleWithOctave(r, scale), rand, onStaff ? clef : null, 1, scale.steps ? (ns) => !ns.some(odd) : undefined)!;
  const notes = scaleWithOctave(root, scale);
  const reveal = `${noteText(root)} ${scale.name.toLowerCase()}: ${spellingText(notes.slice(0, -1))}`;
  const nameChoices = SCALE_DEFS.filter((x) => s.items.includes(x.id)).map((x) => ({ id: x.id, label: x.name }));
  if (s.mode === "hear") {
    const choiceSounds = Object.fromEntries(SCALE_DEFS.filter((x) => s.items.includes(x.id)).map((x) => [x.id, scaleSound(root, x, s.played)]));
    return { kind: "hear", staff: null, after: staffOf(notes, false), sound: scaleSound(root, scale, s.played), choiceSounds, choices: nameChoices, answer: itemId, item: itemId, reveal };
  }
  const written = staffOf(notes, false, clef);
  const sound = scaleSound(root, scale, "up");
  if (s.read === "name") return { kind: "name", staff: written, after: written, sound, choices: nameChoices, answer: itemId, item: itemId, reveal };
  const seven = notes.slice(0, -1);
  // A symmetric scale has more than one fair spelling, so its wrong answers are only wrong notes.
  const options = shuffled([seven, ...wrongSpellings(seven, rand, 3, !scale.steps)], rand).map((ns) => ({ id: spellingText(ns), label: spellingText(ns) }));
  return { kind: "spell", prompt: `${noteText(root)} ${scale.name.toLowerCase()}`, staff: null, after: written, sound, choices: options, answer: spellingText(seven), item: itemId, reveal };
}

// Key signatures

/** A key's tonic in the octave a staff or the piano wants it: its midi between `low` and `low` + 11. */
export function placed(k: Key, low: number): Key {
  let tonic = { ...k.tonic, octave: 4 };
  while (midiOf(tonic) < low) tonic = { ...tonic, octave: tonic.octave + 1 };
  while (midiOf(tonic) >= low + 12) tonic = { ...tonic, octave: tonic.octave - 1 };
  return { ...k, tonic };
}

/** Up to `count` different answers from `candidates` other than `right`, in order, then shuffled in with it. */
function withWrong(right: string, candidates: string[], count: number, rand: () => number): Choice[] {
  const out = [right];
  for (const c of candidates) if (out.length <= count && !out.includes(c)) out.push(c);
  return shuffled(out, rand).map((x) => ({ id: x, label: x }));
}

const inRange = (f: number) => f >= -7 && f <= 7;

function keyQuestion(s: TopicSettings, itemId: string, rand: () => number): Question {
  const n = Number(itemId.slice(1));
  const fifths = n === 0 ? 0 : rand() < 0.5 ? n : -n;
  const minor = minorOf(s, rand);
  const clef = clefFor(s, rand);
  const key = placed(keyFor(fifths, minor), clef === "treble" ? 62 : 41);
  const signature = staffOf([], false, clef, fifths);
  const withTonic = staffOf([key.tonic], false, clef, fifths);
  const sound = { steps: scaleWithOctave(placed(key, 55).tonic, scaleById(minor ? "natural" : "major")).map((x) => [x]), pace: 0.36 };
  // The wrong keys: neighbours on the circle and the other side's same count, in no fixed order.
  const near = shuffled([fifths + 1, fifths - 1, -fifths, fifths + 2, fifths - 2].filter(inRange), rand);
  const reveal = `${keyText(key)}: ${signatureText(fifths)}`;
  if (s.read === "name") {
    const choices = withWrong(
      keyText(key),
      near.map((f) => keyText(keyFor(f, minor))),
      3,
      rand,
    );
    return { kind: "name", prompt: minor ? "Minor key" : "Major key", staff: signature, after: withTonic, sound, choices, answer: keyText(key), item: itemId, reveal };
  }
  if (s.read === "write") {
    const choices = withWrong(signatureText(fifths), near.map(signatureText), 3, rand);
    return { kind: "spell", prompt: keyText(key), staff: null, after: withTonic, sound, choices, answer: signatureText(fifths), item: itemId, reveal };
  }
  // Relative key: same signature, the other mode. The wrong ones, all real keys: the parallel key (when a signature has
  // it) and neighbours' relatives.
  const relative = keyFor(fifths, !minor);
  const parallel = fifths + (minor ? 3 : -3);
  const candidates = shuffled([...(inRange(parallel) ? [keyText(keyFor(parallel, !minor))] : []), ...near.map((f) => keyText(keyFor(f, !minor)))], rand);
  const choices = withWrong(keyText(relative), candidates, 3, rand);
  return {
    kind: "spell",
    prompt: `Relative ${minor ? "major" : "minor"} of ${keyText(key)}`,
    staff: null,
    after: withTonic,
    sound,
    choices,
    answer: keyText(relative),
    item: itemId,
    reveal: `${keyText(relative)}: ${signatureText(fifths)}`,
  };
}

// Scale degrees

/** A key for a degree question: a signature of up to 4 sharps or flats to hear, 6 to read. */
function degreeKey(s: TopicSettings, rand: () => number, most: number): Key {
  const fifths = Math.floor(rand() * (2 * most + 1)) - most;
  return placed(keyFor(fifths, minorOf(s, rand)), 55);
}

function degreeQuestion(s: TopicSettings, itemId: string, rand: () => number): Question {
  const d = Number(itemId.slice(1)) - 1;
  const hear = s.mode === "hear";
  const key = degreeKey(s, rand, hear ? 4 : 6);
  const degrees = keyDegrees(key);
  const target = degrees[d];
  const after = staffOf([target], false, "treble", key.fifths);
  const reveal = `${noteText(target)} in ${keyText(key)}: ${DEGREE_NAMES[d].toLowerCase()}`;
  const tonicChord = cadence(key)[0];
  const answerSound = (note: Note, k: Key = key): Sound => ({ steps: [k === key ? tonicChord : cadence(k)[0], [], [note]], pace: 0.8 });
  if (hear) {
    const cue =
      s.played === "scale"
        ? { steps: [0, 1, 2, 3, 4, 3, 2, 1, 0].map((i) => [degrees[i]]), pace: 0.3 }
        : { steps: cadence(key), pace: 0.8 };
    // The cue, a beat's rest, then the note, as long a gap whatever the cue's pace.
    const rests = Math.max(1, Math.round(0.8 / cue.pace));
    const sound = { steps: [...cue.steps, ...Array.from({ length: rests }, () => []), [target]], pace: cue.pace };
    const choices = DEGREES.filter((x) => s.items.includes(x.id)).map((x) => ({ id: x.id, label: x.name, detail: x.symbol }));
    const choiceSounds = Object.fromEntries(choices.map((c) => [c.id, answerSound(degrees[Number(c.id.slice(1)) - 1])]));
    return { kind: "hear", staff: null, after, sound, choiceSounds, choices, answer: itemId, item: itemId, reveal };
  }
  const sound = answerSound(target);
  if (s.read === "name") {
    const choices = DEGREES.filter((x) => s.items.includes(x.id)).map((x) => ({ id: x.id, label: x.symbol! }));
    return { kind: "spell", prompt: `${noteText(target)} in ${keyText(key)}`, staff: null, after, sound, choices, answer: itemId, item: itemId, reveal };
  }
  if (s.read === "transpose") {
    // The same degree in another key: the note a player reads in one key and plays in the other.
    let other = degreeKey({ ...s, keys: key.minor ? "minor" : "major" }, rand, 6);
    while (other.fifths === key.fifths) other = degreeKey({ ...s, keys: key.minor ? "minor" : "major" }, rand, 6);
    const moved = keyDegrees(other)[d];
    const choices = shuffled([moved, ...wrongNotes(moved, rand, 3)], rand).map((n) => ({ id: noteText(n), label: noteText(n) }));
    const reveal2 = `${noteText(target)} in ${keyText(key)} is ${noteText(moved)} in ${keyText(other)}: degree ${d + 1}`;
    return { kind: "spell", prompt: `${noteText(target)} in ${keyText(key)} → ${keyText(other)}`, staff: null, after: staffOf([moved], false, "treble", other.fifths), sound: answerSound(moved, other), choices, answer: noteText(moved), item: itemId, reveal: reveal2 };
  }
  const choices = shuffled([target, ...wrongNotes(target, rand, 3)], rand).map((n) => ({ id: noteText(n), label: noteText(n) }));
  return { kind: "spell", prompt: `${DEGREE_NAMES[d]} of ${keyText(key)}`, staff: null, after, sound, choices, answer: noteText(target), item: itemId, reveal };
}

// Inversions

/** A chord's notes in an inversion: its lowest `k` notes moved up an octave. */
export const invert = (notes: Note[], k: number) => [...notes.slice(k), ...notes.slice(0, k).map((n) => ({ ...n, octave: n.octave + 1 }))];
/** The figures under an inversion: a triad's 6 and 6/4, a seventh chord's 7, 6/5, 4/3 and 4/2. */
export const FIGURES = { triad: ["5/3", "6", "6/4"], seventh: ["7", "6/5", "4/3", "4/2"] };
const INVERSION_TRIADS = TRIADS.filter((q) => q.id !== "aug");
const INVERSION_SEVENTHS = SEVENTHS.filter((q) => ["maj7", "7", "m7", "m7b5"].includes(q.id));

function inversionQuestion(s: TopicSettings, rand: () => number): Question {
  const seventh = s.variant === "sevenths" || (s.variant === "both" && rand() < 0.5);
  const quality = choose(seventh ? INVERSION_SEVENTHS : INVERSION_TRIADS, rand);
  const all = seventh ? ["inv0", "inv1", "inv2", "inv3"] : ["inv0", "inv1", "inv2"];
  const on = s.items.filter((id) => all.includes(id));
  const asked = on.length >= 2 ? on : all;
  const itemId = choose(asked, rand);
  const k = Number(itemId.slice(3));
  const clef = clefFor(s, rand);
  const onStaff = s.mode === "read";
  const root = pickRoot((r) => invert(chordNotes(r, quality), k), rand, onStaff ? clef : null)!;
  const rootPosition = chordNotes(root, quality);
  const notes = invert(rootPosition, k);
  const figures = FIGURES[seventh ? "seventh" : "triad"];
  const choices = asked.map((id) => ({ id, label: INVERSIONS[Number(id.slice(3))], detail: figures[Number(id.slice(3))] }));
  const reveal = `${chordName(root, quality)}, ${INVERSIONS[k].toLowerCase()}: ${spellingText(notes)}`;
  if (s.mode === "hear") {
    const choiceSounds = Object.fromEntries(asked.map((id) => [id, chordSound(invert(rootPosition, Number(id.slice(3))), s.played)]));
    return { kind: "hear", staff: null, after: staffOf(notes, true), sound: chordSound(notes, s.played), choiceSounds, choices, answer: itemId, item: itemId, reveal };
  }
  const written = staffOf(notes, true, clef);
  const sound = chordSound(notes, "both");
  if (s.read === "name") return { kind: "name", staff: written, after: written, sound, choices, answer: itemId, item: itemId, reveal };
  // Spell it from the bottom up: the other positions of the same chord look most like the right one.
  const others = asked.filter((id) => id !== itemId).map((id) => invert(rootPosition, Number(id.slice(3))));
  const wrong = [...shuffled(others, rand), ...wrongSpellings(notes, rand, 3)];
  const options = withWrong(spellingText(notes), wrong.map(spellingText), 3, rand);
  return { kind: "spell", prompt: `${noteText(root)} ${quality.name.toLowerCase()}, ${INVERSIONS[k].toLowerCase()}`, staff: null, after: written, sound, choices: options, answer: spellingText(notes), item: itemId, reveal };
}

// Roman numerals

/** Notes moved by octaves to sit on the staff, between the ledger lines just under and over it. */
function onStaff(notes: Note[], clef: Clef): Note[] {
  let out = notes;
  const by = (d: number) => out.map((n) => ({ ...n, octave: n.octave + d }));
  while (Math.max(...out.map((n) => staffPosition(n, clef))) > 10) out = by(-1);
  while (Math.min(...out.map((n) => staffPosition(n, clef))) < -2) out = by(1);
  return out;
}

function numeralQuestion(s: TopicSettings, itemId: string, rand: () => number, ctx: QuestionContext): Question {
  const seventh = s.variant === "sevenths";
  if (s.mode === "read" && s.read === "tune") {
    const wanted = (c: TuneChord) => s.items.includes(`d${c.degree + 1}`) && (s.keys === "both" || c.minor === (s.keys === "minor"));
    const pool = (ctx.tuneChords ?? []).filter(wanted);
    if (pool.length) {
      const c = choose(pool, rand);
      const numerals = c.minor ? MINOR_NUMERALS : MAJOR_NUMERALS;
      const choices = s.items.map((id) => ({ id, label: numerals[Number(id.slice(1)) - 1] }));
      const answer = `d${c.degree + 1}`;
      return { kind: "spell", prompt: `${c.symbol} in ${c.key} · ${c.title}, bar ${c.bar}`, staff: null, after: null, sound: null, choices, answer, item: answer, reveal: `${c.symbol} is ${numerals[c.degree]} in ${c.key}` };
    }
  }
  // No library chord to ask about: a written question in treble clef with triads, the settings this question hides.
  if (s.mode === "read" && s.read === "tune") return numeralQuestion({ ...s, read: "name", clef: "treble", variant: "triads" }, itemId, rand, ctx);
  const d = Number(itemId.slice(1)) - 1;
  const minor = minorOf(s, rand);
  const mode = minor ? "minor" : "major";
  const hear = s.mode === "hear";
  const key = degreeKey({ ...s, keys: minor ? "minor" : "major" }, rand, hear ? 4 : 6);
  const qualities = seventh ? SEVENTHS : TRIADS;
  const qualityAt = (i: number) => qualities.find((q) => q.id === (seventh ? DIATONIC_SEVENTHS : DIATONIC_TRIADS)[mode][i])!;
  const degrees = keyDegrees(key);
  /** The chord on degree i, its root under G4 so the chord stays in the piano's middle. */
  const chordAt = (i: number) => {
    const root = midiOf(degrees[i]) > 67 ? { ...degrees[i], octave: degrees[i].octave - 1 } : degrees[i];
    return chordNotes(root, qualityAt(i));
  };
  const numerals = seventh ? (minor ? MINOR_SEVENTH_NUMERALS : MAJOR_SEVENTH_NUMERALS) : minor ? MINOR_NUMERALS : MAJOR_NUMERALS;
  const choices = s.items.map((id) => ({ id, label: numerals[Number(id.slice(1)) - 1] }));
  const notes = chordAt(d);
  const name = `${noteText(degrees[d])}${qualityAt(d).symbol}`;
  const reveal = `${name} is ${numerals[d]} in ${keyText(key)}: ${spellingText(notes)}`;
  const tonic = cadence(key)[0];
  if (hear) {
    const sound = { steps: [...cadence(key), [], notes], pace: 0.8 };
    const choiceSounds = Object.fromEntries(choices.map((c) => [c.id, { steps: [tonic, [], chordAt(Number(c.id.slice(1)) - 1)], pace: 0.8 }]));
    return { kind: "hear", staff: null, after: staffOf(notes, true, clefOf(notes), key.fifths), sound, choiceSounds, choices, answer: itemId, item: itemId, reveal };
  }
  const clef = clefFor(s, rand);
  const written = staffOf(onStaff(notes, clef), true, clef, key.fifths);
  const sound = { steps: [tonic, [], notes], pace: 0.8 };
  if (s.read === "spell") {
    const options = withWrong(spellingText(notes), wrongSpellings(notes, rand, 3).map(spellingText), 3, rand);
    return { kind: "spell", prompt: `${numerals[d]} in ${keyText(key)}`, staff: null, after: written, sound, choices: options, answer: spellingText(notes), item: itemId, reveal };
  }
  return { kind: "name", prompt: keyText(key), staff: written, after: written, sound, choices, answer: itemId, item: itemId, reveal };
}

// Note reading

const ACCS: Record<string, number[]> = { nat: [0], acc: [1, -1], dbl: [2, -2] };

/** A note for a staff, within two ledger lines of it. */
function staffNote(category: string, clef: Clef, rand: () => number): Note {
  const acc = choose(ACCS[category], rand);
  const bottom = clef === "treble" ? { letter: 2, octave: 4 } : { letter: 4, octave: 2 };
  const pos = Math.floor(rand() * 17) - 4;
  const total = bottom.letter + pos;
  return { letter: ((total % 7) + 7) % 7, octave: bottom.octave + Math.floor(total / 7), acc };
}

function noteQuestion(s: TopicSettings, itemId: string, rand: () => number): Question {
  const clef = clefFor(s, rand);
  const n = staffNote(itemId, clef, rand);
  /** The most sharps or flats an answer may have: doubles only when they're on. */
  const most = s.items.includes("dbl") ? 2 : 1;
  const sound = { steps: [[n]], pace: 0.75 };
  const shown = staffOf([n], false, clef);
  if (s.read === "name") {
    const near = shuffled([{ ...n, acc: n.acc + 1 }, { ...n, acc: n.acc - 1 }, moveBy(n, 1, 0), moveBy(n, -1, 0), { ...moveBy(n, 1, 0), acc: n.acc }, { ...moveBy(n, -1, 0), acc: n.acc }], rand);
    const choices = withWrong(
      noteText(n),
      near.filter((x) => Math.abs(x.acc) <= most).map(noteText),
      3,
      rand,
    );
    return { kind: "name", staff: shown, after: shown, sound, choices, answer: noteText(n), item: itemId, reveal: noteText(n) };
  }
  // Enharmonics: the same key on the piano, spelled with the next letter or the one after, up or down.
  // With doubles off, the plainer spelling where there is one (F♯ is G♭, not E𝄪).
  const spellings = [-2, -1, 1, 2].map((d) => moveBy(n, d, 0)).filter((x) => Math.abs(x.acc) <= 2);
  const plainest = spellings.filter((x) => Math.abs(x.acc) <= most);
  const right = choose(plainest.length ? plainest : spellings, rand);
  const wrong = shuffled(
    [-1, 1].flatMap((d) => [-1, 1].map((off) => ({ ...moveBy(n, d, off) }))).filter((x) => Math.abs(x.acc) <= Math.max(most, Math.abs(right.acc)) && midiOf(x) !== midiOf(n)),
    rand,
  );
  const choices = withWrong(noteText(right), wrong.map(noteText), 3, rand);
  return { kind: "spell", prompt: `Enharmonic of ${noteText(n)}`, staff: null, after: staffOf([n, right], false, clef), sound, choices, answer: noteText(right), item: itemId, reveal: `${noteText(n)} and ${noteText(right)}` };
}

// Meter and rhythm

/** One beat's or two beats' worth of a rhythm, in sixteenths: simple beats are quarters (4), compound ones dotted quarters (6). */
const SIMPLE_CELLS: RhythmEvent[][] = [[{ length: 4 }], [{ length: 2, beam: "begin" }, { length: 2, beam: "end" }], [{ length: 4, rest: true }], [{ length: 3, beam: "begin" }, { length: 1, beam: "end" }]];
const SIMPLE_LONG: RhythmEvent[][] = [[{ length: 8 }], [{ length: 6 }, { length: 2 }]];
const COMPOUND_CELLS: RhythmEvent[][] = [
  [{ length: 6 }],
  [{ length: 4 }, { length: 2 }],
  [{ length: 2, beam: "begin" }, { length: 2, beam: "continue" }, { length: 2, beam: "end" }],
  [{ length: 2 }, { length: 4 }],
  [{ length: 6, rest: true }],
];
const COMPOUND_LONG: RhythmEvent[][] = [[{ length: 12 }]];

/** A bar's rhythm as cells, beat by beat; a two-beat cell now and then. */
function rhythmCells(meter: string, rand: () => number): RhythmEvent[][] {
  const m = METERS[meter];
  const pulses = m.compound ? m.beats / 3 : m.beats;
  const [cells, long] = m.compound ? [COMPOUND_CELLS, COMPOUND_LONG] : [SIMPLE_CELLS, SIMPLE_LONG];
  const out: RhythmEvent[][] = [];
  for (let left = pulses; left > 0; ) {
    if (left >= 2 && rand() < 0.25) {
      out.push(choose(long, rand));
      left -= 2;
    } else {
      out.push(choose(cells, rand));
      left -= 1;
    }
  }
  // A bar that starts on a rest is hard to hear: start it on a note.
  if (out[0][0].rest) out[0] = cells[0];
  return out;
}

const rhythmOf = (meter: string, cells: RhythmEvent[][]): Rhythm => ({ beats: METERS[meter].beats, beatType: METERS[meter].beatType, events: cells.flat() });
const rhythmKey = (r: Rhythm) => r.events.map((e) => `${e.length}${e.rest ? "r" : ""}`).join(" ");

/** Seconds in a sixteenth at the tempo the rhythms are played: 90 to the quarter, or to the dotted quarter in compound time. */
const sixteenth = (meter: string) => (METERS[meter].compound ? 60 / 90 / 6 : 60 / 90 / 4);

const PULSE_HIGH: Note = { letter: 0, acc: 0, octave: 6 };
const RHYTHM_NOTE: Note = { letter: 4, acc: 0, octave: 4 };

/** A bar of soft clicks on the beats, then the rhythm twice on one note. */
export function rhythmSound(meter: string, r: Rhythm): Sound {
  const m = METERS[meter];
  const beat = (m.compound ? 6 : 4) * sixteenth(meter);
  const pulses = m.compound ? m.beats / 3 : m.beats;
  const steps: Note[][] = [];
  const times: number[] = [];
  const velocities: number[] = [];
  const lengths: number[] = [];
  for (let i = 0; i < pulses; i++) {
    steps.push([PULSE_HIGH]);
    times.push(i * beat);
    velocities.push(i === 0 ? 0.35 : 0.22);
    lengths.push(0.08);
  }
  const bar = pulses * beat;
  for (let pass = 0; pass < 2; pass++) {
    let at = bar * (1 + pass);
    for (const e of r.events) {
      if (!e.rest) {
        steps.push([RHYTHM_NOTE]);
        times.push(at);
        velocities.push(0.6);
        lengths.push(Math.max(0.1, e.length * sixteenth(meter) * 0.85));
      }
      at += e.length * sixteenth(meter);
    }
  }
  return { steps, pace: beat, times, velocities, lengths };
}

/** Three bars of a meter with its accents: a low chord on each downbeat, a middle note on the other beats, soft notes between. */
export function meterSound(meter: string): Sound {
  const m = METERS[meter];
  const pulses = m.compound ? m.beats / 3 : m.beats;
  const split = m.compound ? 3 : 2;
  const tick = 60 / 100 / split;
  const steps: Note[][] = [];
  const times: number[] = [];
  const velocities: number[] = [];
  const low: Note[] = [
    { letter: 0, acc: 0, octave: 3 },
    { letter: 4, acc: 0, octave: 3 },
    { letter: 2, acc: 0, octave: 4 },
  ];
  const mid: Note = { letter: 4, acc: 0, octave: 4 };
  const high: Note = { letter: 0, acc: 0, octave: 5 };
  let t = 0;
  for (let bar = 0; bar < 3; bar++)
    for (let p = 0; p < pulses; p++)
      for (let k = 0; k < split; k++) {
        const down = p === 0 && k === 0;
        steps.push(down ? low : k === 0 ? [mid] : [high]);
        times.push(t);
        velocities.push(down ? 0.75 : k === 0 ? 0.42 : 0.2);
        t += tick;
      }
  return { steps, pace: tick, times, velocities, lengths: steps.map(() => tick * 1.6) };
}

/** Beats a note value lasts in a meter: a simple meter's quarter is one, a compound meter's dotted quarter. */
const VALUES = { simple: [["Eighth note", "½"], ["Quarter note", "1"], ["Dotted quarter note", "1½"], ["Half note", "2"], ["Dotted half note", "3"], ["Whole note", "4"]], compound: [["Eighth note", "⅓"], ["Quarter note", "⅔"], ["Dotted quarter note", "1"], ["Dotted half note", "2"], ["Dotted whole note", "4"]] } as const;
const BEAT_COUNTS = { simple: ["½", "1", "1½", "2", "3", "4"], compound: ["⅓", "⅔", "1", "2", "3", "4"] };
const beatValue = (x: string) => ({ "½": 0.5, "⅓": 1 / 3, "⅔": 2 / 3, "1½": 1.5 })[x] ?? Number(x);
const KINDS = ["Simple duple", "Simple triple", "Simple quadruple", "Compound duple", "Compound triple", "Compound quadruple"];
export const kindOf = (meter: string) => {
  const m = METERS[meter];
  const pulses = m.compound ? m.beats / 3 : m.beats;
  return `${m.compound ? "Compound" : "Simple"} ${pulses === 2 ? "duple" : pulses === 3 ? "triple" : "quadruple"}`;
};

function rhythmQuestion(s: TopicSettings, meter: string, rand: () => number): Question {
  const m = METERS[meter];
  if (s.mode === "hear" && s.played === "meter") {
    // With one meter on there'd be nothing to tell apart: offer it with the usual ones (2/4, 3/4, 4/4, 6/8).
    const ids = s.items.length >= 2 ? s.items : [...new Set([meter, "2/4", "3/4", "4/4", "6/8"])].slice(0, 4);
    const offered = Object.keys(METERS)
      .filter((id) => ids.includes(id))
      .map((id) => ({ id, label: id }));
    const choiceSounds = Object.fromEntries(offered.map((c) => [c.id, meterSound(c.id)]));
    return { kind: "hear", staff: null, after: null, sound: meterSound(meter), choiceSounds, choices: offered, answer: meter, item: meter, reveal: `${meter}, ${kindOf(meter).toLowerCase()}` };
  }
  if (s.mode === "hear") {
    const cells = rhythmCells(meter, rand);
    const right = rhythmOf(meter, cells);
    // The wrong ones: the same bar with one beat changed.
    // A wrong one must start its notes somewhere else: a note held against one cut short by a rest sounds alike on a piano.
    const onsets = (r: Rhythm) => {
      let at = 0;
      const out: number[] = [];
      for (const e of r.events) {
        if (!e.rest) out.push(at);
        at += e.length;
      }
      return out.join(" ");
    };
    const seen = new Set([onsets(right)]);
    const wrong: Rhythm[] = [];
    const pool = m.compound ? COMPOUND_CELLS : SIMPLE_CELLS;
    const beat = m.compound ? 6 : 4;
    for (let tries = 0; wrong.length < 3 && tries < 80; tries++) {
      const at = Math.floor(rand() * cells.length);
      // A one-beat cell becomes another; a two-beat cell, two one-beat ones.
      const long = cells[at].reduce((a, e) => a + e.length, 0) > beat;
      const alt = [...cells.slice(0, at), ...(long ? [choose(pool, rand), choose(pool, rand)] : [choose(pool, rand)]), ...cells.slice(at + 1)];
      if (alt[0][0].rest) continue;
      const r = rhythmOf(meter, alt);
      if (seen.has(onsets(r))) continue;
      seen.add(onsets(r));
      wrong.push(r);
    }
    const staff = (r: Rhythm): StaffSpec => ({ notes: [], together: false, clef: "treble", fifths: 0, rhythm: r });
    const options = shuffled([right, ...wrong], rand).map((r) => ({ id: rhythmKey(r), label: rhythmKey(r), staff: staff(r) }));
    const choiceSounds = Object.fromEntries([right, ...wrong].map((r) => [rhythmKey(r), rhythmSound(meter, r)]));
    return { kind: "hear", staff: null, after: staff(right), sound: rhythmSound(meter, right), choiceSounds, choices: options, answer: rhythmKey(right), item: meter, reveal: meter };
  }
  const shown: StaffSpec = { notes: [], together: false, clef: "treble", fifths: 0, rhythm: rhythmOf(meter, rhythmCells(meter, rand)) };
  if (s.read === "kind") {
    const choices = KINDS.map((k) => ({ id: k, label: k }));
    return { kind: "name", staff: shown, after: shown, sound: rhythmSound(meter, shown.rhythm!), choices, answer: kindOf(meter), item: meter, reveal: `${meter}: ${kindOf(meter).toLowerCase()}` };
  }
  const type = m.compound ? "compound" : "simple";
  // Only values that fit in the bar: no whole note in 2/4.
  const fits = VALUES[type].filter(([, b]) => beatValue(b) <= (m.compound ? m.beats / 3 : m.beats));
  const [value, beats] = choose(fits, rand);
  const others = shuffled(
    BEAT_COUNTS[type].filter((b) => b !== beats),
    rand,
  ).slice(0, 3);
  const choices = [beats, ...others].sort((a, b) => beatValue(a) - beatValue(b)).map((b) => ({ id: b, label: b === "1" ? "1 beat" : `${b} beats` }));
  // Compound time can be counted in dotted quarters or in eighths: the prompt says which is the beat.
  return { kind: "spell", prompt: `${value} in ${meter} · beat = ${m.compound ? "dotted quarter" : "quarter"}`, staff: null, after: null, sound: null, choices, answer: beats, item: meter, reveal: `${value.toLowerCase()} in ${meter}: ${beats === "1" ? "1 beat" : `${beats} beats`}` };
}

// Progressions

/** A chord's notes moved by octaves (and turned) to sit nearest the chord before it, the way a hand moves on the keys. */
function voiceNear(chord: Note[], before: Note[] | null): Note[] {
  const center = before ? before.reduce((a, n) => a + midiOf(n), 0) / before.length : 64;
  const options: Note[][] = [];
  for (let k = 0; k < chord.length; k++)
    for (const shift of [-2, -1, 0, 1]) {
      const v = invert(chord, k).map((n) => ({ ...n, octave: n.octave + shift }));
      options.push(v);
    }
  const cost = (v: Note[]) => Math.abs(v.reduce((a, n) => a + midiOf(n), 0) / v.length - center) + (Math.max(...v.map(midiOf)) > 76 ? 99 : 0) + (Math.min(...v.map(midiOf)) < 55 ? 99 : 0);
  return options.reduce((best, v) => (cost(v) < cost(best) ? v : best));
}

/** Chords voiced as a hand moves, each near the one before, over its root in the bass. */
export function voicedChords(tonic: Note, chords: ChordSpec[]): Note[][] {
  let before: Note[] | null = null;
  return chords.map((spec) => {
    const notes = specNotes(tonic, spec);
    // A chord past the 7th voiced without its root, the bass has it.
    const upper = voiceNear(notes.length > 4 ? notes.slice(1) : notes, before);
    before = upper;
    const bass = { ...notes[0], octave: 2 };
    while (midiOf(bass) < 40) bass.octave++;
    return [bass, ...upper];
  });
}

export function progressionSound(key: Key, id: string): Sound {
  // A progression in the other mode plays on the same tonic (the parallel key), so answers compare on one tonic.
  const p = PROGRESSIONS.find((x) => x.id === id)!;
  return { steps: voicedChords(key.tonic, p.chords), pace: 1 };
}

function progressionQuestion(s: TopicSettings, itemId: string, rand: () => number): Question {
  const p = PROGRESSIONS.find((x) => x.id === itemId)!;
  const key = placed(keyFor(Math.floor(rand() * 9) - 4, p.minor), 55);
  const choices = PROGRESSIONS.filter((x) => s.items.includes(x.id)).map((x) => ({ id: x.id, label: x.name }));
  const reveal = `${p.name}: ${p.numerals.join(" ")}`;
  if (s.mode === "hear") {
    const choiceSounds = Object.fromEntries(choices.map((c) => [c.id, progressionSound(key, c.id)]));
    return { kind: "hear", staff: null, after: null, sound: progressionSound(key, itemId), choiceSounds, choices, answer: itemId, item: itemId, reveal: `${reveal} in ${keyText(key)}` };
  }
  return { kind: "spell", prompt: p.numerals.join("  "), staff: null, after: null, sound: progressionSound(key, itemId), choices, answer: itemId, item: itemId, reveal };
}

// Melodic dictation

/** The degrees a melody may leap between: the tonic chord's (1 3 5) or the dominant's (5 7 2), as scale steps from the tonic. */
const LEAPS: Record<string, number[]> = { triad: [0, 2, 4], dominant: [4, 6, 1] };
const mod7 = (p: number) => ((p % 7) + 7) % 7;

/** A melody as scale steps from the tonic (−3 the 5th below to 7 the octave): mostly steps, leaps between the chord's notes, ending on the tonic. */
export function melodySteps(kind: string, length: number, rand: () => number): number[] {
  const leapSet = LEAPS[kind];
  for (let attempt = 0; attempt < 200; attempt++) {
    const out = [choose([0, 2, 4, -3], rand)];
    let leaped = false;
    while (out.length < length - 1) {
      const at = out[out.length - 1];
      const moves = [-1, 1];
      if (leapSet && leapSet.includes(mod7(at))) for (let d = -4; d <= 4; d++) if (Math.abs(d) >= 2 && leapSet.includes(mod7(at + d))) moves.push(d, d);
      const next = at + choose(moves, rand);
      if (next < -3 || next > 7) continue;
      if (Math.abs(next - at) >= 2) leaped = true;
      out.push(next);
    }
    const last = out[out.length - 1];
    const tonic = Math.abs(last) <= Math.abs(last - 7) ? 0 : 7;
    const gap = Math.abs(tonic - last);
    if (gap === 0 || gap > (leapSet?.includes(mod7(last)) ? 4 : 1)) continue;
    if (leapSet && !leaped && gap < 2) continue;
    return [...out, tonic];
  }
  return Array.from({ length }, (_, i) => (i < length - 1 ? Math.min(i, 4) : 0));
}

function dictationQuestion(s: TopicSettings, itemId: string, rand: () => number): Question {
  const length = Number(s.variant) || 4;
  const key = placed(keyFor(Math.floor(rand() * 9) - 4, minorOf(s, rand)), 60);
  const degrees = keyDegrees(key);
  const noteAt = (p: number) => ({ ...degrees[mod7(p)], octave: degrees[mod7(p)].octave + Math.floor(p / 7) });
  const steps = melodySteps(itemId, length, rand);
  const melody = steps.map(noteAt);
  const cue =
    s.played === "scale"
      ? { steps: [0, 1, 2, 3, 4, 3, 2, 1, 0].map((i) => [degrees[i]]), pace: 0.3 }
      : { steps: cadence(key), pace: 0.8 };
  const rests = Math.max(1, Math.round(1 / cue.pace));
  const cueTimes = cue.steps.map((_, i) => i * cue.pace);
  const start = (cue.steps.length + rests) * cue.pace;
  const sound: Sound = {
    steps: [...cue.steps, ...melody.map((n) => [n])],
    pace: cue.pace,
    times: [...cueTimes, ...melody.map((_, i) => start + i * 0.6)],
    lengths: [...cue.steps.map(() => cue.pace * 1.15), ...melody.map((_, i) => (i === melody.length - 1 ? 1.4 : 0.65))],
  };
  const choices = DEGREES.map((x) => ({ id: x.id, label: x.name }));
  const answer = steps.map((p) => `d${mod7(p) + 1}`).join(" ");
  return {
    kind: "hear",
    staff: null,
    after: staffOf(melody, false, "treble", key.fifths),
    sound,
    choices,
    answer,
    item: itemId,
    reveal: `${steps.map((p) => mod7(p) + 1).join(" ")} in ${keyText(key)}`,
    entry: length,
  };
}

// Blues

/** A blues form played: each bar's chords voiced as a hand moves, a bar 1.6 seconds, two chords splitting it. */
export function bluesSound(tonic: Note, id: string): Sound {
  const form = BLUES.find((b) => b.id === id)!;
  const specs = form.bars.flat().map((x) => x.chord);
  const voiced = voicedChords(tonic, specs);
  const bar = 1.6;
  const times: number[] = [];
  const lengths: number[] = [];
  let t = 0;
  for (const b of form.bars) {
    const each = bar / b.length;
    for (let k = 0; k < b.length; k++) {
      times.push(t);
      lengths.push(each * 0.95);
      t += each;
    }
  }
  return { steps: voiced, pace: bar, times, lengths, velocities: voiced.map(() => 0.5) };
}

/** Blues signatures: F, B♭, C, G, E♭ major for the major forms, D, G, A, E, C minor for the minor blues. */
const BLUES_FIFTHS = [-1, -2, 0, 1, -3];

function bluesQuestion(s: TopicSettings, itemId: string, rand: () => number): Question {
  const form = BLUES.find((b) => b.id === itemId)!;
  const key = placed(keyFor(choose(BLUES_FIFTHS, rand), form.minor), 48);
  const name = `${form.name} in ${noteText(key.tonic)}`;
  if (s.mode === "hear") {
    const choices = BLUES.filter((b) => s.items.includes(b.id)).map((b) => ({ id: b.id, label: b.name }));
    // Every form on the same tonic, so "Hear yours" compares like with like.
    const choiceSounds = Object.fromEntries(choices.map((c) => [c.id, bluesSound(key.tonic, c.id)]));
    return { kind: "hear", staff: null, after: null, sound: bluesSound(key.tonic, itemId), choiceSounds, choices, answer: itemId, item: itemId, reveal: name };
  }
  // Name the bar: a bar's chord, from the right one and three others of the same form.
  const bar = Math.floor(rand() * 12);
  const chords = form.bars[bar];
  const right = chords.map((x) => specName(key.tonic, x.chord)).join(" ");
  const others = [...new Set(form.bars.map((b) => b.map((x) => specName(key.tonic, x.chord)).join(" ")))].filter((x) => x !== right);
  const choices = withWrong(right, shuffled(others, rand), 3, rand);
  return {
    kind: "spell",
    prompt: `Bar ${bar + 1} · ${name}`,
    staff: null,
    after: null,
    sound: { steps: voicedChords(key.tonic, chords.map((x) => x.chord)), pace: 0.8 },
    choices,
    answer: right,
    item: itemId,
    reveal: `Bar ${bar + 1}: ${right} (${chords.map((x) => x.numeral).join(" ")})`,
  };
}
