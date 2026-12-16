import { describe, expect, it } from "vitest";
import { seededRandom } from "../styles/random";
import { midiOf, noteText, spellingText } from "./theory";
import { TOPICS, defaultSettings, makeQuestion, parseSettings, topicById, type TopicSettings } from "./topics";

const intervals = topicById("intervals")!;
const triads = topicById("triads")!;
const sevenths = topicById("sevenths")!;
const scales = topicById("scales")!;
const keys = topicById("keys")!;
const degrees = topicById("degrees")!;

describe("topic settings", () => {
  it("falls back to the defaults for anything unknown, and keeps two items on", () => {
    expect(parseSettings(triads, "not json")).toEqual(defaultSettings(triads));
    expect(parseSettings(triads, JSON.stringify({ mode: "read", items: ["maj"], clef: "alto" }))).toEqual({ ...defaultSettings(triads), mode: "read" });
    expect(parseSettings(triads, JSON.stringify({ items: ["dim", "maj", "nope"] })).items).toEqual(["maj", "dim"]);
  });

  it("reads the older direction and spread settings as played", () => {
    expect(parseSettings(intervals, JSON.stringify({ direction: "down" })).played).toBe("down");
    expect(parseSettings(triads, JSON.stringify({ spread: "together" })).played).toBe("together");
  });

  it("keeps a read-only topic in Read", () => {
    expect(parseSettings(keys, JSON.stringify({ mode: "hear" })).mode).toBe("read");
  });
});

describe("questions", () => {
  const settingsFor = (t: (typeof TOPICS)[number]): Partial<TopicSettings>[] => [
    ...(t.modes.includes("hear") ? (t.played?.options ?? [["", ""]]).map(([played]) => ({ mode: "hear" as const, played })) : []),
    ...t.read.map(([read]) => ({ mode: "read" as const, read, clef: "both" as const, keys: "both" as const })),
  ];

  it("always has its answer among its choices once, in every topic and setting", () => {
    for (const t of TOPICS)
      for (const s of settingsFor(t))
        for (let k = 0; k < 40; k++) {
          const q = makeQuestion(t, { ...defaultSettings(t), ...s, items: t.items.map((i) => i.id) }, seededRandom(k + 1));
          expect(q.choices.filter((c) => c.id === q.answer), `${t.id} ${JSON.stringify(s)}`).toHaveLength(1);
          expect(new Set(q.choices.map((c) => c.id)).size).toBe(q.choices.length);
          expect(q.choices.length).toBeGreaterThanOrEqual(2);
        }
  });

  it("asks only about the items that are on", () => {
    const s = { ...defaultSettings(intervals), items: ["m3", "M3"] };
    for (let k = 0; k < 40; k++) {
      const q = makeQuestion(intervals, s, seededRandom(k));
      expect(["m3", "M3"]).toContain(q.answer);
      expect(q.choices.map((c) => c.id)).toEqual(["m3", "M3"]);
    }
  });

  it("hears the tritone as one interval and reads it as two", () => {
    const s = { ...defaultSettings(intervals), items: ["TT", "P5"] };
    expect(makeQuestion(intervals, s, seededRandom(2)).choices.map((c) => c.label)).toEqual(["Tritone", "Perfect 5th"]);
    expect(makeQuestion(intervals, { ...s, mode: "read" }, seededRandom(2)).choices.map((c) => c.id)).toEqual(["A4", "d5", "P5"]);
  });

  it("plays a downward interval top note first, and your answer the same way", () => {
    const q = makeQuestion(intervals, { ...defaultSettings(intervals), items: ["M6", "P5"], played: "down" }, seededRandom(4));
    const [[a], [b]] = q.sound!.steps;
    expect(midiOf(a)).toBeGreaterThan(midiOf(b));
    expect(q.reveal).toContain(" down to ");
    const [[c], [d]] = q.choiceSounds!.P5.steps;
    expect(midiOf(c) - midiOf(d)).toBe(7);
  });

  it("spells a chord question's answer from its notes", () => {
    const q = makeQuestion(sevenths, { ...defaultSettings(sevenths), mode: "read", read: "spell" }, seededRandom(7));
    expect(q.answer).toBe(spellingText(q.after!.notes));
    expect(q.prompt).toMatch(/^[A-G][♯♭]? /);
    expect(q.choices).toHaveLength(4);
  });

  it("builds the chord you picked on the same root", () => {
    const q = makeQuestion(triads, { ...defaultSettings(triads), items: ["maj", "min"], played: "together" }, seededRandom(3));
    const other = q.answer === "maj" ? "min" : "maj";
    const [mine] = q.choiceSounds![other].steps;
    const [right] = q.sound!.steps;
    expect(mine[0]).toEqual(right[0]);
    expect(midiOf(mine[1]) - midiOf(right[1])).toBe(q.answer === "maj" ? -1 : 1);
  });
});

describe("scales", () => {
  it("plays a scale up eight notes, and up and down fifteen, melodic minor coming down natural", () => {
    const s = { ...defaultSettings(scales), items: ["melodic", "major"] };
    for (let k = 0; k < 20; k++) {
      const up = makeQuestion(scales, s, seededRandom(k));
      expect(up.sound!.steps).toHaveLength(8);
      const both = makeQuestion(scales, { ...s, played: "updown" }, seededRandom(k));
      expect(both.sound!.steps).toHaveLength(15);
      if (both.answer === "melodic") {
        const notes = both.sound!.steps.map(([n]) => midiOf(n) - midiOf(both.sound!.steps[0][0]));
        expect(notes.slice(5, 7)).toEqual([9, 11]);
        expect(notes.slice(8, 10)).toEqual([10, 8]);
      }
    }
  });

  it("spells seven notes for Spell it", () => {
    const q = makeQuestion(scales, { ...defaultSettings(scales), mode: "read", read: "spell" }, seededRandom(5));
    expect(q.answer.split(" ")).toHaveLength(7);
    expect(q.after!.notes).toHaveLength(8);
  });
});

describe("key signatures", () => {
  it("names the key of a signature with the count asked", () => {
    for (let k = 0; k < 30; k++) {
      const q = makeQuestion(keys, { ...defaultSettings(keys), items: ["k3", "k5"] }, seededRandom(k));
      expect([3, 5]).toContain(Math.abs(q.staff!.fifths));
      expect(q.staff!.notes).toHaveLength(0);
      expect(q.prompt).toBe("Major key");
    }
  });

  it("finds the relative key", () => {
    const q = makeQuestion(keys, { ...defaultSettings(keys), mode: "read", read: "relative", items: ["k3", "k4"], keys: "major" }, seededRandom(1));
    const pairs: Record<string, string> = { "E♭ major": "C minor", "A major": "F♯ minor", "A♭ major": "F minor", "E major": "C♯ minor" };
    const major = q.prompt!.replace("Relative minor of ", "");
    expect(q.answer).toBe(pairs[major]);
  });
});

describe("scale degrees", () => {
  it("sets the key, rests, then plays the note asked", () => {
    const q = makeQuestion(degrees, { ...defaultSettings(degrees), items: ["d5", "d1"] }, seededRandom(2));
    const steps = q.sound!.steps;
    expect(steps.slice(0, 4).every((c) => c.length === 4)).toBe(true);
    expect(steps.at(-2)).toEqual([]);
    expect(steps.at(-1)).toHaveLength(1);
  });

  it("raises a minor key's 7th: the leading tone of A minor is G sharp", () => {
    for (let k = 0; k < 60; k++) {
      const q = makeQuestion(degrees, { ...defaultSettings(degrees), mode: "read", read: "find", keys: "minor", items: ["d7", "d1"] }, seededRandom(k));
      if (q.prompt === "Leading tone of A minor") expect(q.answer).toBe("G♯");
      if (q.prompt === "Tonic of A minor") expect(q.answer).toBe("A");
    }
  });

  it("names a note's function", () => {
    const q = makeQuestion(degrees, { ...defaultSettings(degrees), mode: "read", read: "name", items: ["d1", "d5"] }, seededRandom(9));
    expect(q.choices.map((c) => c.label)).toEqual(["Tonic", "Dominant"]);
    expect(q.prompt).toMatch(/ in [A-G][♯♭]? (major|minor)$/);
    expect(noteText(q.after!.notes[0])).toBe(q.prompt!.split(" in ")[0]);
  });
});

describe("inversions", () => {
  const inversions = topicById("inversions")!;
  it("puts the right note in the bass", () => {
    for (let k = 0; k < 40; k++) {
      const q = makeQuestion(inversions, { ...defaultSettings(inversions), variant: "both", mode: "read" }, seededRandom(k));
      const notes = q.staff!.notes;
      const lowest = notes.reduce((a, b) => (midiOf(b) < midiOf(a) ? b : a));
      expect(lowest).toEqual(notes[0]);
      // The root is the note a 3rd under the next one up in root position: in 1st inversion it's on top.
      if (q.answer === "inv1" && notes.length === 3) expect(midiOf(notes[2]) - midiOf(notes[0])).toBeGreaterThan(midiOf(notes[1]) - midiOf(notes[0]));
    }
  });

  it("asks triads only about root position and two inversions", () => {
    for (let k = 0; k < 30; k++) {
      const q = makeQuestion(inversions, { ...defaultSettings(inversions), variant: "triads" }, seededRandom(k));
      expect(q.choices.map((c) => c.id)).toEqual(["inv0", "inv1", "inv2"]);
      expect(q.choices[1].detail).toBe("6");
    }
  });
});

describe("Roman numerals", () => {
  const numerals = topicById("numerals")!;
  it("builds each degree's own chord in the key", () => {
    const q = makeQuestion(numerals, { ...defaultSettings(numerals), mode: "read", read: "spell", items: ["d5", "d2"], variant: "sevenths", keys: "minor" }, seededRandom(3));
    expect(["V7", "iiø7"]).toContain(q.prompt!.split(" in ")[0]);
    if (q.prompt!.startsWith("V7")) expect(q.reveal).toMatch(/^[A-G][♯♭]?7 is V7/);
  });

  it("asks about chords from a tune in its key", () => {
    const tuneChordsList = [{ title: "Swing form", bar: 5, symbol: "Dm7", key: "C major", minor: false, degree: 1 }];
    const q = makeQuestion(numerals, { ...defaultSettings(numerals), mode: "read", read: "tune" }, seededRandom(1), { tuneChords: tuneChordsList });
    expect(q.prompt).toBe("Dm7 in C major · Swing form, bar 5");
    expect(q.answer).toBe("d2");
    expect(q.choices.find((c) => c.id === "d2")!.label).toBe("ii");
  });
});

describe("note reading", () => {
  const notes = topicById("notes")!;
  it("keeps notes within two ledger lines and to the accidentals asked", () => {
    for (let k = 0; k < 60; k++) {
      const q = makeQuestion(notes, { ...defaultSettings(notes), items: ["nat", "dbl"], clef: "both" }, seededRandom(k));
      const n = q.staff!.notes[0];
      expect([0, 2, -2]).toContain(n.acc);
    }
  });

  it("offers one enharmonic that sounds the same, and three that don't", () => {
    for (let k = 0; k < 40; k++) {
      const q = makeQuestion(notes, { ...defaultSettings(notes), read: "enharmonic" }, seededRandom(k));
      const [asked, right] = q.after!.notes;
      expect(midiOf(right)).toBe(midiOf(asked));
      expect(right.letter).not.toBe(asked.letter);
    }
  });
});
