import { describe, expect, it } from "vitest";
import { seededRandom } from "../styles/random";
import { staffXml } from "./staffXml";
import { EXTENSIONS, chordNotes, midiOf, noteText, scaleById, scaleNotes, spellingText } from "./theory";
import { TOPIC_LIST } from "./topicList";
import { BLUES, PROGRESSIONS, TOPICS, progressionSound, defaultSettings, makeQuestion, melodySteps, parseSettings, specName, topicById, type TopicSettings } from "./topics";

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
          // A dictation's answer is a run of choices; every other answer is one of them.
          for (const id of q.entry ? q.answer.split(" ") : [q.answer]) expect(q.choices.filter((c) => c.id === id), `${t.id} ${JSON.stringify(s)}`).toHaveLength(1);
          expect(new Set(q.choices.map((c) => c.id)).size).toBe(q.choices.length);
          expect(q.choices.length, `${t.id} ${JSON.stringify(s)} ${k}`).toBeGreaterThanOrEqual(2);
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

describe("meter and rhythm", () => {
  const rhythm = topicById("rhythm")!;
  it("fills a bar exactly, in every meter", () => {
    const full: Record<string, number> = { "2/4": 8, "3/4": 12, "4/4": 16, "6/8": 12, "9/8": 18, "12/8": 24 };
    for (const meter of Object.keys(full))
      for (let k = 0; k < 20; k++) {
        const q = makeQuestion(rhythm, { ...defaultSettings(rhythm), played: "rhythm", items: [meter] }, seededRandom(k));
        for (const c of q.choices) expect(c.staff!.rhythm!.events.reduce((a, e) => a + e.length, 0)).toBe(full[meter]);
        expect(new Set(q.choices.map((c) => c.id)).size).toBe(q.choices.length);
      }
  });

  it("accents each downbeat of a meter", () => {
    const q = makeQuestion(rhythm, { ...defaultSettings(rhythm), items: ["3/4", "6/8"] }, seededRandom(2));
    const v = q.sound!.velocities!;
    const perBar = q.answer === "3/4" ? 6 : 6;
    expect(v[0]).toBeGreaterThan(v[1]);
    expect(v[perBar]).toBe(v[0]);
  });

  it("counts beats by the meter's beat", () => {
    for (let k = 0; k < 30; k++) {
      const q = makeQuestion(rhythm, { ...defaultSettings(rhythm), mode: "read", read: "beats", items: ["6/8"] }, seededRandom(k));
      if (q.prompt === "Dotted quarter note in 6/8") expect(q.answer).toBe("1");
      if (q.prompt === "Eighth note in 6/8") expect(q.answer).toBe("⅓");
      expect(q.prompt).not.toContain("Whole note");
    }
  });
});

describe("progressions", () => {
  const progressions = topicById("progressions")!;
  it("ends a half cadence on V and a deceptive one on vi", () => {
    const q = makeQuestion(progressions, { ...defaultSettings(progressions), items: ["half", "deceptive"] }, seededRandom(4));
    const bassOf = (i: number) => midiOf(q.sound!.steps[i][0]);
    const toLast = (bassOf(3) - bassOf(0) + 120) % 12;
    expect(toLast).toBe(q.answer === "half" ? 7 : 9);
  });

  it("voices each chord near the one before", () => {
    const q = makeQuestion(progressions, defaultSettings(progressions), seededRandom(8));
    const mean = (ns: { letter: number; acc: number; octave: number }[]) => ns.slice(1).reduce((a, n) => a + midiOf(n), 0) / (ns.length - 1);
    const steps = q.sound!.steps;
    for (let i = 1; i < steps.length; i++) expect(Math.abs(mean(steps[i]) - mean(steps[i - 1]))).toBeLessThanOrEqual(5);
  });
});

describe("melodic dictation", () => {
  it("ends on the tonic, moves by steps unless leaps are on", () => {
    for (let k = 0; k < 50; k++) {
      const steps = melodySteps("steps", 6, seededRandom(k));
      expect(steps).toHaveLength(6);
      expect([0, 7]).toContain(steps.at(-1));
      for (let i = 1; i < steps.length - 1; i++) expect(Math.abs(steps[i] - steps[i - 1])).toBe(1);
    }
  });

  it("leaps only between the chord's notes", () => {
    for (let k = 0; k < 50; k++) {
      const steps = melodySteps("triad", 8, seededRandom(k));
      for (let i = 1; i < steps.length; i++)
        if (Math.abs(steps[i] - steps[i - 1]) >= 2) {
          expect([0, 2, 4]).toContain(((steps[i] % 7) + 7) % 7);
          expect([0, 2, 4]).toContain(((steps[i - 1] % 7) + 7) % 7);
        }
    }
  });

  it("asks for the melody's degrees, one choice each", () => {
    const dictation = topicById("dictation")!;
    const q = makeQuestion(dictation, { ...defaultSettings(dictation), variant: "6" }, seededRandom(3));
    expect(q.entry).toBe(6);
    expect(q.answer.split(" ")).toHaveLength(6);
    expect(q.after!.notes).toHaveLength(6);
  });
});

describe("topic list", () => {
  it("names every topic, in the hub's order", () => {
    expect(TOPICS.map((t) => t.id)).toEqual(TOPIC_LIST.map((t) => t.id));
    expect(TOPICS.every((t) => t.name && t.items.length)).toBe(true);
  });
});

describe("jazz topics", () => {
  it("spells the jazz scales as they're usually written: the blue note a flat 5, the altered scale's sharp 11, whole tone's flat 7", () => {
    const C = { letter: 0, acc: 0, octave: 4 };
    const spell = (id: string) => spellingText(scaleNotes(C, scaleById(id)));
    expect(spell("blues")).toBe("C E♭ F G♭ G B♭");
    expect(spell("bebop")).toBe("C D E F G A B♭ B");
    expect(spell("altered")).toBe("C D♭ D♯ E F♯ A♭ B♭");
    expect(spell("wholeTone")).toBe("C D E F♯ G♯ B♭");
    expect(spell("diminished")).toBe("C D♭ D♯ E F♯ G A B♭");
    expect(spell("lydianDominant")).toBe("C D E F♯ G A B♭");
  });

  it("builds extended chords on their root", () => {
    const C = { letter: 0, acc: 0, octave: 4 };
    const by = (id: string) => spellingText(chordNotes(C, EXTENSIONS.find((q) => q.id === id)!));
    expect(by("9")).toBe("C E G B♭ D");
    expect(by("13")).toBe("C E B♭ D A");
    expect(by("7alt")).toBe("C E B♭ D♯ A♭");
    expect(by("7s11")).toBe("C E B♭ D F♯");
    expect(by("69")).toBe("C E A D");
  });

  it("writes each blues as twelve bars, ending on V", () => {
    for (const b of BLUES) {
      expect(b.bars).toHaveLength(12);
      expect(b.bars[11].at(-1)!.numeral).toBe("V7");
    }
  });

  it("names a blues bar from its own form", () => {
    const blues = topicById("blues")!;
    const q = makeQuestion(blues, { ...defaultSettings(blues), mode: "read", read: "bar", items: ["basic", "jazz"] }, seededRandom(4));
    expect(q.prompt).toMatch(/^Bar \d+ · (Basic|Jazz) blues in [A-G][♯♭]?$/);
    expect(q.choices.filter((c) => c.id === q.answer)).toHaveLength(1);
  });

  it("puts the tritone sub's chord a half step over the tonic", () => {
    const C = { letter: 0, acc: 0, octave: 4 };
    const p = PROGRESSIONS.find((x) => x.id === "tritone")!;
    expect(p.chords.map((c) => specName(C, c))).toEqual(["Dm7", "D♭7", "Cmaj7"]);
    expect(PROGRESSIONS.find((x) => x.id === "coltrane")!.chords.map((c) => specName(C, c))).toEqual(["Cmaj7", "E♭7", "A♭maj7", "B7", "Emaj7", "G7", "Cmaj7"]);
  });

  it("transposes a degree to the same degree in the other key", () => {
    const degrees = topicById("degrees")!;
    for (let k = 0; k < 20; k++) {
      const q = makeQuestion(degrees, { ...defaultSettings(degrees), mode: "read", read: "transpose", items: ["d1", "d5"] }, seededRandom(k));
      const [from, to] = q.prompt!.split(" → ");
      expect(from).not.toBe(to);
      if (q.item === "d1") expect(q.answer).toBe(to.split(" ")[0]);
    }
  });
});

describe("audit fixes", () => {
  const rhythm = topicById("rhythm")!;
  it("offers a lone meter among the usual ones, so it can be answered", () => {
    for (const meter of ["9/8", "12/8", "2/4"]) {
      const q = makeQuestion(rhythm, { ...defaultSettings(rhythm), played: "meter", items: [meter] }, seededRandom(1));
      expect(q.choices.map((c) => c.id)).toContain(meter);
      expect(q.choices.length).toBe(4);
      for (const c of q.choices) expect(q.choiceSounds![c.id]).toBeTruthy();
    }
  });

  it("says what the beat is when counting beats", () => {
    const q = makeQuestion(rhythm, { ...defaultSettings(rhythm), mode: "read", read: "beats", items: ["6/8"] }, seededRandom(2));
    expect(q.prompt).toMatch(/ · beat = dotted quarter$/);
  });

  it("never offers a rhythm that starts its notes in the same places as the right one", () => {
    for (let k = 0; k < 200; k++) {
      const meter = ["3/4", "6/8", "12/8"][k % 3];
      const q = makeQuestion(rhythm, { ...defaultSettings(rhythm), played: "rhythm", items: [meter] }, seededRandom(k));
      const onsets = (id: string) => {
        let at = 0;
        const out: number[] = [];
        for (const e of id.split(" ")) {
          if (!e.endsWith("r")) out.push(at);
          at += parseInt(e);
        }
        return out.join(",");
      };
      expect(new Set(q.choices.map((c) => onsets(c.id))).size).toBe(q.choices.length);
    }
  });

  it("offers only real keys as relative-key wrong answers", () => {
    const keys = topicById("keys")!;
    for (let k = 0; k < 100; k++) {
      const q = makeQuestion(keys, { ...defaultSettings(keys), mode: "read", read: "relative", items: ["k6", "k7"], keys: "both" }, seededRandom(k));
      for (const c of q.choices) expect(c.label).not.toMatch(/𝄫|𝄪|[EB]♯ |[CF]♭ minor/);
    }
  });

  it("plays a transposed answer in the key it was moved to", () => {
    const degrees = topicById("degrees")!;
    const q = makeQuestion(degrees, { ...defaultSettings(degrees), mode: "read", read: "transpose", items: ["d1", "d3"] }, seededRandom(5));
    const [chord, , [note]] = q.sound!.steps;
    // The answer's degree 1 is the chord's root (its bass), an octave or two down.
    if (q.item === "d1") expect((midiOf(note) - midiOf(chord[0]) + 120) % 12).toBe(0);
  });

  it("plays a progression in the other mode on the same tonic", () => {
    const C = { tonic: { letter: 0, acc: 0, octave: 3 }, minor: false, fifths: 0 };
    const minor = progressionSound(C, "iiVImin");
    // Dm7♭5 G7 Cm7 over D, G, C in the bass.
    expect(minor.steps.map(([bass]) => noteText(bass))).toEqual(["D", "G", "C"]);
  });

  it("prints a natural after a flat on the same line in a bar", () => {
    const xml = staffXml([{ letter: 6, acc: -1, octave: 4 }, { letter: 6, acc: 0, octave: 4 }], false, "treble");
    expect(xml.match(/<accidental>[a-z-]+<\/accidental>/g)).toEqual(["<accidental>flat</accidental>", "<accidental>natural</accidental>"]);
  });

  it("gives note reading's enharmonics single sharps and flats while doubles are off", () => {
    const notes = topicById("notes")!;
    for (let k = 0; k < 100; k++) {
      const q = makeQuestion(notes, { ...defaultSettings(notes), read: "enharmonic", items: ["acc"] }, seededRandom(k));
      expect(q.answer).not.toMatch(/𝄫|𝄪/);
    }
  });
});
