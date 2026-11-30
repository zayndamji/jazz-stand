import { describe, expect, it } from "vitest";
import { swingForm } from "../fixtures";
import { withAnswer, withRun } from "./progress";
import { chordItems, scaleItems } from "./questions";
import { progressWords, weakSpots } from "./summary";

describe("hub summaries", () => {
  const scales = scaleItems(swingForm);
  const chords = chordItems(swingForm);

  it("puts a tune's record in a line, drill by drill", () => {
    let p = withAnswer({}, "swing-form", "where", "shown", true, 1);
    p = withAnswer(p, "swing-form", "where", "hidden", false, 2);
    p = withRun(p, "swing-form", "scales", scales[0].key, true, 120, 3);
    expect(progressWords(p["swing-form"], swingForm)).toBe(`Scales 1 of ${scales.length} · Where are we? 1 of 2 right`);
  });

  it("lists questions answered wrong most and drills started but not finished", () => {
    let p = withRun({}, "swing-form", "chords", chords[0].key, true, 100, 1);
    for (let i = 0; i < 4; i++) p = withAnswer(p, "swing-form", "name", "all", i === 0, 2);
    for (let i = 0; i < 4; i++) p = withAnswer(p, "swing-form", "where", "shown", true, 3);
    const weak = weakSpots(p, [swingForm]);
    expect(weak.map((w) => w.text)).toEqual([`Chord tones: 1 of ${chords.length} learned`, "Name the chord: 1 of 4 right"]);
  });
});
