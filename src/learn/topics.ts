import {
  DEGREE_NAMES,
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

export type TopicId = "intervals" | "triads" | "sevenths" | "scales" | "keys" | "degrees" | "inversions" | "numerals" | "notes";
export type Mode = "hear" | "read";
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
}

export const minItemsOf = (t: TopicDef) => t.minItems ?? 2;

/** To the ear the tritone is one interval; written, it is an augmented 4th or a diminished 5th. */
const HEARD_INTERVALS: TopicItem[] = INTERVALS.filter((i) => i.id !== "d5").map((i) => (i.id === "A4" ? { id: "TT", name: "Tritone" } : { id: i.id, name: i.name }));
const qualityItems = (qs: Quality[]): TopicItem[] => qs.map((q) => ({ id: q.id, name: q.name, symbol: q.symbol }));
const ids = (items: TopicItem[]) => items.map((i) => i.id);
const NAME_SPELL: Option[] = [
  ["name", "Name it"],
  ["spell", "Spell it"],
];

const INVERSIONS = ["Root position", "1st inversion", "2nd inversion", "3rd inversion"];
/** Roman numerals of each degree's triad, and its seventh chord, in major and minor (the minor 7th raised). */
const MAJOR_NUMERALS = ["I", "ii", "iii", "IV", "V", "vi", "vii°"];
const MINOR_NUMERALS = ["i", "ii°", "III", "iv", "V", "VI", "vii°"];
const MAJOR_SEVENTH_NUMERALS = ["Imaj7", "ii7", "iii7", "IVmaj7", "V7", "vi7", "viiø7"];
const MINOR_SEVENTH_NUMERALS = ["i7", "iiø7", "IIImaj7", "iv7", "V7", "VImaj7", "vii°7"];
const DIATONIC_SEVENTHS = { major: ["maj7", "m7", "m7", "maj7", "7", "m7", "m7b5"], minor: ["m7", "m7b5", "maj7", "m7", "7", "maj7", "dim7"] };

const KEY_COUNTS: TopicItem[] = Array.from({ length: 8 }, (_, n) => ({ id: `k${n}`, name: n === 0 ? "None" : String(n) }));
const DEGREES: TopicItem[] = DEGREE_NAMES.map((name, i) => ({ id: `d${i + 1}`, name: String(i + 1), symbol: name }));

export const TOPICS: TopicDef[] = [
  {
    id: "intervals",
    name: "Intervals",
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
    name: "Triads",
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
    name: "Seventh chords",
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
    id: "scales",
    name: "Scales",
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
    name: "Key signatures",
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
    name: "Scale degrees",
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
    ],
    clef: false,
    keys: true,
  },
  {
    id: "inversions",
    name: "Inversions",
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
    name: "Roman numerals",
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
    name: "Note reading",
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
];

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
  read: t.read[0][0],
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
    mode: oneOf(v.mode, t.modes, d.mode),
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
}

/** What a staff shows: whole notes one after another or stacked, in a clef and a key signature (none drawn if empty). */
export interface StaffSpec {
  notes: Note[];
  together: boolean;
  clef: Clef;
  fifths: number;
}

/** Notes for the piano: each step struck together, `pace` seconds apart; an empty step is a rest. The last step rings. */
export interface Sound {
  steps: Note[][];
  pace: number;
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
}

const clefFor = (s: TopicSettings, rand: () => number): Clef => (s.clef === "both" ? choose(["treble", "bass"] as const, rand) : s.clef);
/** The clef a heard question's notes are drawn in once answered. */
const clefOf = (notes: Note[]): Clef => (Math.min(...notes.map(midiOf)) >= 57 ? "treble" : "bass");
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
      return chordQuestion(topic, s, itemId, rand);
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

function chordSound(notes: Note[], played: string): Sound {
  const broken = notes.map((n) => [n]);
  return { steps: played === "together" ? [notes] : played === "broken" ? broken : [...broken, notes], pace: 0.75 };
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
function scaleSound(root: Note, scale: ScaleDef, way: string): Sound {
  const up = scaleWithOctave(root, scale);
  const down = scale.id === "melodic" ? scaleWithOctave(root, scaleById("natural")) : up;
  const steps = way === "updown" ? [...up, ...down.slice(0, -1).reverse()] : up;
  return { steps: steps.map((n) => [n]), pace: 0.36 };
}

function scaleQuestion(s: TopicSettings, itemId: string, rand: () => number): Question {
  const scale = scaleById(itemId);
  const clef = clefFor(s, rand);
  const onStaff = s.mode === "read";
  const root = pickRoot((r) => scaleWithOctave(r, scale), rand, onStaff ? clef : null)!;
  const notes = scaleWithOctave(root, scale);
  const reveal = `${noteText(root)} ${scale.name.toLowerCase()}: ${spellingText(notes.slice(0, 7))}`;
  const nameChoices = SCALE_DEFS.filter((x) => s.items.includes(x.id)).map((x) => ({ id: x.id, label: x.name }));
  if (s.mode === "hear") {
    const choiceSounds = Object.fromEntries(SCALE_DEFS.filter((x) => s.items.includes(x.id)).map((x) => [x.id, scaleSound(root, x, s.played)]));
    return { kind: "hear", staff: null, after: staffOf(notes, false), sound: scaleSound(root, scale, s.played), choiceSounds, choices: nameChoices, answer: itemId, item: itemId, reveal };
  }
  const written = staffOf(notes, false, clef);
  const sound = scaleSound(root, scale, "up");
  if (s.read === "name") return { kind: "name", staff: written, after: written, sound, choices: nameChoices, answer: itemId, item: itemId, reveal };
  const seven = notes.slice(0, 7);
  const options = shuffled([seven, ...wrongSpellings(seven, rand, 3)], rand).map((ns) => ({ id: spellingText(ns), label: spellingText(ns) }));
  return { kind: "spell", prompt: `${noteText(root)} ${scale.name.toLowerCase()}`, staff: null, after: written, sound, choices: options, answer: spellingText(seven), item: itemId, reveal };
}

// Key signatures

/** A key's tonic in the octave a staff or the piano wants it: its midi between `low` and `low` + 11. */
function placed(k: Key, low: number): Key {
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
  const near = [fifths + 1, fifths - 1, -fifths, fifths + 2, fifths - 2].filter(inRange);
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
  // Relative key: same signature, the other mode. The wrong ones: the parallel key, a minor 3rd the wrong way, a neighbour's relative.
  const relative = keyFor(fifths, !minor);
  const wrongWay = moveBy(key.tonic, minor ? -2 : 2, minor ? -3 : 3);
  const candidates = [`${noteText(key.tonic)} ${minor ? "major" : "minor"}`, `${noteText(wrongWay)} ${minor ? "major" : "minor"}`, ...near.map((f) => keyText(keyFor(f, !minor)))];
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
  const answerSound = (note: Note): Sound => ({ steps: [tonicChord, [], [note]], pace: 0.8 });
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
  const choices = shuffled([target, ...wrongNotes(target, rand, 3)], rand).map((n) => ({ id: noteText(n), label: noteText(n) }));
  return { kind: "spell", prompt: `${DEGREE_NAMES[d]} of ${keyText(key)}`, staff: null, after, sound, choices, answer: noteText(target), item: itemId, reveal };
}

// Inversions

/** A chord's notes in an inversion: its lowest `k` notes moved up an octave. */
const invert = (notes: Note[], k: number) => [...notes.slice(k), ...notes.slice(0, k).map((n) => ({ ...n, octave: n.octave + 1 }))];
/** The figures under an inversion: a triad's 6 and 6/4, a seventh chord's 7, 6/5, 4/3 and 4/2. */
const FIGURES = { triad: ["5/3", "6", "6/4"], seventh: ["7", "6/5", "4/3", "4/2"] };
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
  const sound = { steps: [[n]], pace: 0.75 };
  const shown = staffOf([n], false, clef);
  if (s.read === "name") {
    const near = shuffled([{ ...n, acc: n.acc + 1 }, { ...n, acc: n.acc - 1 }, moveBy(n, 1, 0), moveBy(n, -1, 0), { ...moveBy(n, 1, 0), acc: n.acc }, { ...moveBy(n, -1, 0), acc: n.acc }], rand);
    const choices = withWrong(
      noteText(n),
      near.filter((x) => Math.abs(x.acc) <= 2).map(noteText),
      3,
      rand,
    );
    return { kind: "name", staff: shown, after: shown, sound, choices, answer: noteText(n), item: itemId, reveal: noteText(n) };
  }
  // Enharmonics: the same key on the piano, spelled with the next letter or the one after, up or down.
  const spellings = [-2, -1, 1, 2].map((d) => moveBy(n, d, 0)).filter((x) => Math.abs(x.acc) <= 2);
  const right = choose(spellings, rand);
  const wrong = shuffled(
    [-1, 1].flatMap((d) => [-1, 1].map((off) => ({ ...moveBy(n, d, off) }))).filter((x) => Math.abs(x.acc) <= 2 && midiOf(x) !== midiOf(n)),
    rand,
  );
  const choices = withWrong(noteText(right), wrong.map(noteText), 3, rand);
  return { kind: "spell", prompt: `Enharmonic of ${noteText(n)}`, staff: null, after: staffOf([n, right], false, clef), sound, choices, answer: noteText(right), item: itemId, reveal: `${noteText(n)} and ${noteText(right)}` };
}
