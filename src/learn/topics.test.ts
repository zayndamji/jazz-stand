import { describe, expect, it } from "vitest";
import { seededRandom } from "../styles/random";
import { midiOf, noteText, spellingText } from "./theory";
import { TOPICS, defaultSettings, makeQuestion, parseSettings, pickedNotes, topicById, type TopicSettings } from "./topics";

const intervals = topicById("intervals")!;
const triads = topicById("triads")!;
const sevenths = topicById("sevenths")!;

describe("topic settings", () => {
  it("falls back to the defaults for anything unknown, and keeps two items on", () => {
    expect(parseSettings(triads, "not json")).toEqual(defaultSettings(triads));
    expect(parseSettings(triads, JSON.stringify({ mode: "read", items: ["maj"], clef: "alto" }))).toEqual({ ...defaultSettings(triads), mode: "read" });
    expect(parseSettings(triads, JSON.stringify({ items: ["dim", "maj", "nope"] })).items).toEqual(["maj", "dim"]);
  });
});

describe("questions", () => {
  const every = (s: Partial<TopicSettings>) => TOPICS.flatMap((t) => Array.from({ length: 60 }, (_, k) => ({ t, q: makeQuestion(t, { ...defaultSettings(t), ...s }, seededRandom(k + 1)) })));

  it("always has its answer among its choices, once", () => {
    for (const s of [{ mode: "hear" as const }, { mode: "read" as const, read: "name" as const }, { mode: "read" as const, read: "spell" as const, clef: "both" as const }])
      for (const { q } of every(s)) {
        expect(q.choices.filter((c) => c.id === q.answer)).toHaveLength(1);
        expect(new Set(q.choices.map((c) => c.id)).size).toBe(q.choices.length);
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
    const heard = makeQuestion(intervals, s, seededRandom(2));
    expect(heard.choices.map((c) => c.label)).toEqual(["Tritone", "Perfect 5th"]);
    const read = makeQuestion(intervals, { ...s, mode: "read" }, seededRandom(2));
    expect(read.choices.map((c) => c.id)).toEqual(["A4", "d5", "P5"]);
  });

  it("plays a downward interval top note first", () => {
    const q = makeQuestion(intervals, { ...defaultSettings(intervals), items: ["M6", "P5"], direction: "down" }, seededRandom(4));
    expect(midiOf(q.notes[0])).toBeGreaterThan(midiOf(q.notes[1]));
    expect(q.reveal).toContain(" down to ");
  });

  it("spells a chord question's answer from its notes", () => {
    const q = makeQuestion(sevenths, { ...defaultSettings(sevenths), mode: "read", read: "spell" }, seededRandom(7));
    expect(q.answer).toBe(spellingText(q.notes));
    expect(q.prompt).toMatch(/^[A-G][♯♭]? /);
    expect(q.choices).toHaveLength(4);
  });

  it("names an interval's note to spell", () => {
    const q = makeQuestion(intervals, { ...defaultSettings(intervals), mode: "read", read: "spell" }, seededRandom(11));
    expect(q.answer).toBe(noteText(q.notes[1]));
    expect(q.prompt).toMatch(/ above [A-G]/);
  });
});

describe("hearing the answer you picked", () => {
  it("builds the picked chord on the same root", () => {
    const q = makeQuestion(triads, { ...defaultSettings(triads), items: ["maj", "min"] }, seededRandom(3));
    const other = q.answer === "maj" ? "min" : "maj";
    const notes = pickedNotes(triads, q, other)!;
    expect(notes[0]).toEqual(q.notes[0]);
    expect(midiOf(notes[1]) - midiOf(q.notes[1])).toBe(q.answer === "maj" ? -1 : 1);
  });

  it("goes the same way as the question", () => {
    const q = makeQuestion(intervals, { ...defaultSettings(intervals), items: ["M3", "P5"], direction: "down" }, seededRandom(6));
    const notes = pickedNotes(intervals, q, "P5")!;
    expect(midiOf(notes[0]) - midiOf(notes[1])).toBe(7);
  });
});
