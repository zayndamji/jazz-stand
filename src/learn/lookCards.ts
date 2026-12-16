import {
  DEGREE_NAMES,
  EXTENSIONS,
  INTERVALS,
  SCALE_DEFS,
  SEVENTHS,
  TRIADS,
  above,
  cadence,
  chordNotes,
  keyDegrees,
  keyFor,
  midiOf,
  noteText,
  scaleWithOctave,
  spellingText,
  type Note,
  type Quality,
} from "./theory";
import {
  DIATONIC_SEVENTHS,
  FIGURES,
  HEARD_INTERVALS,
  INVERSIONS,
  MAJOR_NUMERALS,
  MAJOR_SEVENTH_NUMERALS,
  METERS,
  MINOR_NUMERALS,
  MINOR_SEVENTH_NUMERALS,
  PROGRESSIONS,
  BLUES,
  bluesSound,
  specName,
  chordSound,
  invert,
  kindOf,
  meterSound,
  placed,
  progressionSound,
  scaleSound,
  type Sound,
  type TopicDef,
  type TopicSettings,
} from "./topics";
import { DIATONIC_TRIADS } from "./tuneChords";

/** How a lit key reads: a note of the thing shown, its root (or tonic), or the note in the bass. */
export interface KeyMark {
  label?: string;
  tone: "on" | "root" | "bass" | "span";
}

/** A card's picture. */
export type Visual =
  /** Keys lit by midi number, on a keyboard just wide enough for them. */
  | { kind: "keys"; marks: Record<number, KeyMark> }
  /** A run of chords, a small keyboard each with its name under it. */
  | { kind: "chords"; chords: { name: string; marks: Record<number, KeyMark> }[] }
  /** A bar's beats as dots: the downbeat largest, the other beats middling, the notes between them small. */
  | { kind: "beats"; meter: string }
  /** The circle of fifths: majors outside, their relative minors inside. */
  | { kind: "circle" }
  /** A staff with a letter or a count under each note (MusicXML lyrics). */
  | { kind: "labelled"; xml: string }
  /** A form's bars, four to a row like a chart, each bar's numerals over its chords. */
  | { kind: "grid"; bars: { numeral: string; chord: string }[][] };

export interface LookCard {
  id: string;
  title: string;
  /** Symbols under the title: a formula ("1 ♭3 5"), a step pattern, a short name. */
  detail?: string;
  visual: Visual;
  sound?: Sound;
  /** The card spans the grid's width. */
  wide?: boolean;
}

const C4: Note = { letter: 0, acc: 0, octave: 4 };
const marksOf = (notes: Note[], tone: (n: Note, i: number) => KeyMark["tone"] = (_, i) => (i === 0 ? "root" : "on"), label: (n: Note, i: number) => string = (n) => noteText(n)) =>
  Object.fromEntries(notes.map((n, i) => [midiOf(n), { label: label(n, i), tone: tone(n, i) }])) as Record<number, KeyMark>;

/** "1 ♭3 5 ♭7": a chord's notes as degrees of the major scale on its root. */
const MAJOR_SEMIS = [0, 2, 4, 5, 7, 9, 11, 12];
const ALTER: Record<number, string> = { [-2]: "𝄫", [-1]: "♭", 0: "", 1: "♯" };
export const formula = (q: Quality) => ["1", ...q.tones.map((t) => `${ALTER[t.semis - (MAJOR_SEMIS[t.steps % 7] + 12 * Math.floor(t.steps / 7))]}${t.steps + 1}`)].join(" ");

/** "W W H W W W H": a scale's steps, a whole step W, a half step H, a step and a half 1½. */
export const stepPattern = (semis: number[]) =>
  [...semis.slice(1), 12]
    .map((x, i) => x - semis[i])
    .map((d) => (d === 1 ? "H" : d === 2 ? "W" : "1½"))
    .join(" ");

const chordName = (root: Note, q: Quality) => noteText(root) + q.symbol;

function chordCards(qs: Quality[]): LookCard[] {
  return qs.map((q) => {
    const notes = chordNotes(C4, q);
    return { id: q.id, title: q.name, detail: `${chordName(C4, q)} · ${formula(q)}${q.voicing ? " · voicing" : ""}`, visual: { kind: "keys", marks: marksOf(notes) }, sound: chordSound(notes, "both") };
  });
}

/** Degree cards in C major or C minor: the tonic marked, the degree lit and numbered. */
function degreeCards(minor: boolean): LookCard[] {
  const key = placed(keyFor(minor ? -3 : 0, minor), 60);
  const degrees = keyDegrees(key);
  const tonicChord = cadence(key)[0];
  return degrees.map((n, i) => ({
    id: `d${i + 1}`,
    title: String(i + 1),
    detail: `${DEGREE_NAMES[i]} · ${noteText(n)}`,
    visual: {
      kind: "keys",
      marks: {
        ...marksOf(
          degrees,
          () => "on",
          (_, j) => String(j + 1),
        ),
        [midiOf(degrees[0])]: { label: "1", tone: "bass" },
        [midiOf(n)]: { label: String(i + 1), tone: "root" },
      },
    },
    sound: { steps: [tonicChord, [], [n]], pace: 0.8 },
  }));
}

/** The cards a topic's Look shows, every item whether it's on or not. */
export function lookCards(topic: TopicDef, s: TopicSettings): LookCard[] {
  const minor = s.keys === "minor";
  switch (topic.id) {
    case "intervals":
      return HEARD_INTERVALS.map((item) => {
        const i = INTERVALS.find((x) => x.id === (item.id === "TT" ? "A4" : item.id))!;
        const top = above(C4, i);
        // The keys between the two notes shaded, so the distance shows.
        const span = Object.fromEntries(Array.from({ length: i.semis - 1 }, (_, k) => [61 + k, { tone: "span" as const }]));
        return {
          id: item.id,
          title: item.name,
          detail: `${i.short === "A4" ? "TT" : i.short} · ${i.semis} half ${i.semis === 1 ? "step" : "steps"}`,
          visual: { kind: "keys", marks: { ...span, ...marksOf([C4, top]) } },
          sound: { steps: [[C4], [top], [C4, top]], pace: 0.7 },
        };
      });
    case "triads":
      return chordCards(TRIADS);
    case "sevenths":
      return chordCards(SEVENTHS);
    case "extensions":
      return chordCards(EXTENSIONS);
    case "blues": {
      // In F, a key the blues is often played in (D minor for the minor blues, its relative).
      return BLUES.map((b) => {
        const tonic = placed(keyFor(-1, b.minor), 48).tonic;
        const bars = b.bars.map((bar) => bar.map((x) => ({ numeral: x.numeral, chord: specName(tonic, x.chord) })));
        return { id: b.id, title: b.name, detail: `in ${noteText(tonic)}`, visual: { kind: "grid", bars }, sound: bluesSound(tonic, b.id), wide: true };
      });
    }
    case "inversions": {
      const rows: [Quality, number][] = [];
      if (s.variant !== "sevenths") rows.push(...[0, 1, 2].map((k): [Quality, number] => [TRIADS[0], k]));
      if (s.variant !== "triads") rows.push(...[0, 1, 2, 3].map((k): [Quality, number] => [SEVENTHS[1], k]));
      return rows.map(([q, k]) => {
        const notes = invert(chordNotes(C4, q), k);
        const figures = FIGURES[q.tones.length === 2 ? "triad" : "seventh"][k];
        return {
          id: `${q.id}-${k}`,
          title: INVERSIONS[k],
          detail: `${chordName(C4, q)} · ${figures} · ${spellingText(notes)}`,
          visual: { kind: "keys", marks: marksOf(notes, (n, i) => (i === 0 ? "bass" : n.letter === 0 && n.acc === 0 ? "root" : "on")) },
          sound: chordSound(notes, "both"),
        };
      });
    }
    case "scales":
      return SCALE_DEFS.map((sc) => {
        const notes = scaleWithOctave(C4, sc);
        return {
          id: sc.id,
          title: sc.name,
          detail: stepPattern(sc.semis),
          visual: { kind: "keys", marks: marksOf(notes, (_, i) => (i === 0 || i === 7 ? "root" : "on")) },
          sound: scaleSound(C4, sc, "updown"),
        };
      });
    case "keys":
      return [{ id: "circle", title: "Circle of fifths", visual: { kind: "circle" }, wide: true }];
    case "degrees":
    case "dictation":
      return degreeCards(minor);
    case "numerals": {
      const key = placed(keyFor(minor ? -3 : 0, minor), 60);
      const mode = minor ? "minor" : "major";
      const seventh = s.variant === "sevenths";
      const degrees = keyDegrees(key);
      const numerals = seventh ? (minor ? MINOR_SEVENTH_NUMERALS : MAJOR_SEVENTH_NUMERALS) : minor ? MINOR_NUMERALS : MAJOR_NUMERALS;
      return degrees.map((root, i) => {
        const q = (seventh ? SEVENTHS : TRIADS).find((x) => x.id === (seventh ? DIATONIC_SEVENTHS : DIATONIC_TRIADS)[mode][i])!;
        const notes = chordNotes(root, q);
        return { id: `d${i + 1}`, title: numerals[i], detail: chordName(root, q), visual: { kind: "keys", marks: marksOf(notes) }, sound: chordSound(notes, "together") };
      });
    }
    case "progressions": {
      const majorKey = placed(keyFor(0, false), 55);
      return PROGRESSIONS.map((p) => {
        const sound = progressionSound(majorKey, p.id);
        const tonic = placed(keyFor(p.minor ? -3 : 0, p.minor), 55).tonic;
        const chords = sound.steps.map((notes, i) => {
          return {
            name: specName(tonic, p.chords[i]),
            // The hand's notes, not the bass, in the stronger tint: they're small.
            marks: marksOf(
              notes.slice(1),
              () => "root",
              () => "",
            ),
          };
        });
        return { id: p.id, title: p.name, detail: p.numerals.join(" "), visual: { kind: "chords", chords }, sound, wide: true };
      });
    }
    case "notes":
      return [
        { id: "treble", title: "Treble clef", visual: { kind: "labelled", xml: lettersXml("treble") }, wide: true },
        { id: "bass", title: "Bass clef", visual: { kind: "labelled", xml: lettersXml("bass") }, wide: true },
        { id: "enharmonics", title: "Enharmonics", detail: "C♯ = D♭", visual: { kind: "keys", marks: ENHARMONIC_MARKS }, wide: true },
      ];
    case "rhythm":
      return [
        { id: "values", title: "Note values", detail: "beats in 4/4", visual: { kind: "labelled", xml: valuesXml() }, wide: true },
        ...Object.keys(METERS).map((m) => ({ id: m, title: m, detail: kindOf(m), visual: { kind: "beats", meter: m } as Visual, sound: meterSound(m) })),
      ];
  }
}

/** Each black key with both its names, the sharp over the flat; and the white keys' other names where they have one. */
const ENHARMONIC_MARKS: Record<number, KeyMark> = Object.fromEntries(
  [
    [61, "C♯ D♭"],
    [63, "D♯ E♭"],
    [66, "F♯ G♭"],
    [68, "G♯ A♭"],
    [70, "A♯ B♭"],
    [64, "E F♭"],
    [65, "F E♯"],
    [71, "B C♭"],
    [72, "C B♯"],
  ].map(([m, label]) => [m, { label: label as string, tone: "on" as const }]),
);

const STEP = "CDEFGAB";

/** Every line and space of a staff as whole notes, from the ledger line under it to the one over it, each named under it. */
export function lettersXml(clef: "treble" | "bass"): string {
  const start = clef === "treble" ? { letter: 0, octave: 4 } : { letter: 2, octave: 2 };
  const notes = Array.from({ length: 13 }, (_, i) => {
    const total = start.letter + i;
    return { step: STEP[total % 7], octave: start.octave + Math.floor(total / 7) };
  });
  const sign = clef === "treble" ? "<sign>G</sign><line>2</line>" : "<sign>F</sign><line>4</line>";
  const body = notes.map((n) => `<note><pitch><step>${n.step}</step><octave>${n.octave}</octave></pitch><duration>4</duration><type>whole</type><lyric><text>${n.step}</text></lyric></note>`).join("");
  return scoreXml(`<divisions>1</divisions><time print-object="no"><beats>${notes.length}</beats><beat-type>1</beat-type></time><clef>${sign}</clef>`, body);
}

/** A whole, half, quarter, eighth and sixteenth note and the dotted half and quarter, each with its beats in 4/4 under it. */
export function valuesXml(): string {
  const values: [type: string, dot: boolean, length: number, beats: string][] = [
    ["whole", false, 16, "4"],
    ["half", true, 12, "3"],
    ["half", false, 8, "2"],
    ["quarter", true, 6, "1½"],
    ["quarter", false, 4, "1"],
    ["eighth", false, 2, "½"],
    ["16th", false, 1, "¼"],
  ];
  const total = values.reduce((a, v) => a + v[2], 0);
  const body = values
    .map(
      ([type, dot, length, beats]) =>
        `<note><pitch><step>B</step><octave>4</octave></pitch><duration>${length}</duration><type>${type}</type>${dot ? "<dot/>" : ""}<stem>down</stem><lyric><text>${beats}</text></lyric></note>`,
    )
    .join("");
  return scoreXml(`<divisions>4</divisions><time print-object="no"><beats>${total}</beats><beat-type>16</beat-type></time><clef><sign>G</sign><line>2</line></clef>`, body);
}

const scoreXml = (attributes: string, body: string) =>
  `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name></part-name></score-part></part-list>` +
  `<part id="P1"><measure number="1"><attributes>${attributes}</attributes>${body}<barline location="right"><bar-style>none</bar-style></barline></measure></part></score-partwise>`;

/** The circle's keys, clockwise from C at the top: each major, its relative minor, and its signature. */
export const CIRCLE = [0, 1, 2, 3, 4, 5, 6, -5, -4, -3, -2, -1].map((fifths) => {
  const count = (f: number) => (f === 0 ? "" : f > 0 ? `${f}♯` : `${-f}♭`);
  // B and C♭, F♯ and G♭, D♭ and C♯ share a spot: the same keys on the piano, spelled from the other side.
  const twin = fifths === 5 ? -7 : fifths === 6 ? -6 : fifths === -5 ? 7 : null;
  const both = (f: number, minor: boolean) => noteText(keyFor(f, minor).tonic) + (minor ? "m" : "");
  return {
    fifths,
    major: both(fifths, false) + (twin !== null ? ` / ${both(twin, false)}` : ""),
    minor: both(fifths, true) + (twin !== null ? ` / ${both(twin, true)}` : ""),
    count: count(fifths) + (twin !== null ? ` / ${count(twin)}` : ""),
  };
});

/** A key's scale, to play when it's picked on the circle. */
export const circleSound = (fifths: number): Sound => scaleSound(placed(keyFor(fifths, false), 55).tonic, SCALE_DEFS[0], "up");
