import { describe, expect, it } from "vitest";
import { lastPractised, parseProgress, topicTotals, withAnswer, withOpened, withRun } from "./progress";

describe("learn progress", () => {
  it("counts answers by drill and level", () => {
    let p = withAnswer({}, "blues", "where", "chords", true, 10);
    p = withAnswer(p, "blues", "where", "chords", false, 20);
    expect(p.blues.drills.where.chords).toEqual({ right: 1, tries: 2, at: 20 });
  });

  it("keeps the fastest clean tempo of a playing drill", () => {
    let p = withRun({}, "blues", "scales", "shown", true, 120, 1);
    p = withRun(p, "blues", "scales", "shown", true, 100, 2);
    p = withRun(p, "blues", "scales", "shown", false, 140, 3);
    expect(p.blues.drills.scales.shown).toEqual({ right: 2, tries: 3, best: 120, at: 3 });
  });

  it("reads back what it wrote and drops malformed entries", () => {
    const p = withOpened(withAnswer({}, "a", "next", "1", true, 5), "a", 9);
    expect(parseProgress(JSON.stringify(p))).toEqual(p);
    expect(parseProgress("not json")).toEqual({});
    expect(parseProgress(JSON.stringify({ a: { drills: { x: { y: { right: "1" } } } }, b: 3 }))).toEqual({ a: { opened: 0, drills: { x: {} } } });
  });

  it("dates a tune by its latest practice", () => {
    const p = withAnswer(withOpened({}, "a", 5), "a", "where", "1", true, 50);
    expect(lastPractised(p.a)).toBe(50);
  });
});

describe("topic record", () => {
  it("counts a topic's answers by mode and in all", () => {
    let p = withAnswer({}, "intervals", "hear", "m3", true, 1);
    p = withAnswer(p, "intervals", "hear", "M3", false, 2);
    p = withAnswer(p, "intervals", "read", "P5", true, 3);
    expect(topicTotals(p, "intervals")).toEqual({ right: 2, tries: 3 });
    expect(topicTotals(p, "intervals", "hear")).toEqual({ right: 1, tries: 2 });
    expect(topicTotals(p, "triads")).toEqual({ right: 0, tries: 0 });
  });
});
