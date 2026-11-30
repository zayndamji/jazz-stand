import { describe, expect, it } from "vitest";
import type { NoteEvent } from "../styles/types";
import { beatAfter, byTime, firstAtOrAfter, marksByBeat } from "./feed";

const note = (time: number, velocity = 0.5): NoteEvent => ({ time, duration: 1, track: "bass", notes: [36], velocity });

describe("handing Tone the notes a beat at a time", () => {
  it("sorts the notes by time, keeping the order of notes at the same time", () => {
    const sorted = byTime([note(2), note(0, 0.1), note(1), note(0, 0.2)]);
    expect(sorted.map((e) => e.time)).toEqual([0, 0, 1, 2]);
    expect(sorted.slice(0, 2).map((e) => e.velocity)).toEqual([0.1, 0.2]);
  });

  it("finds the first note of a beat", () => {
    const events = byTime([0, 0.5, 0.98, 1, 1, 2.5].map((t) => note(t)));
    expect(firstAtOrAfter(events, 1)).toBe(3);
    expect(firstAtOrAfter(events, -0.25)).toBe(0);
    expect(firstAtOrAfter(events, 3)).toBe(6);
  });

  it("follows a loop back to its start after its last beat", () => {
    expect(beatAfter(4, null)).toBe(5);
    expect(beatAfter(14, { start: 8, end: 16 })).toBe(15);
    expect(beatAfter(15, { start: 8, end: 16 })).toBe(8);
  });

  it("finds each beat's mark by its number", () => {
    const marks = marksByBeat([0, 1, 2].map((time) => ({ time, bar: 0, beat: time, countIn: false, click: true })));
    expect(marks.get(2)?.beat).toBe(2);
    expect(marks.get(3)).toBeUndefined();
  });
});
