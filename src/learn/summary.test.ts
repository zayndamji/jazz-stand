import { describe, expect, it } from "vitest";
import { swingForm } from "../fixtures";
import { withAnswer, withRun } from "./progress";
import { progressWords, weakSpots } from "./summary";

describe("hub summaries", () => {
  it("puts a tune's record in a line, drill by drill", () => {
    let p = withAnswer({}, "swing-form", "where", "band", true, 1);
    p = withAnswer(p, "swing-form", "where", "hidden", false, 2);
    p = withRun(p, "swing-form", "scales", "shown", true, 120, 3);
    p = withRun(p, "swing-form", "keys", "t0", true, 100, 4);
    p = withRun(p, "swing-form", "keys", "t5", false, 100, 5);
    expect(progressWords(p["swing-form"])).toBe("Where are we? 1 of 2 right · Scales 120 BPM · All keys 1 of 12");
  });

  it("lists levels answered wrong most and keys still to play", () => {
    let p = withRun({}, "swing-form", "keys", "t0", true, 100, 1);
    for (let i = 0; i < 4; i++) p = withAnswer(p, "swing-form", "chord", "five", i === 0, 2);
    for (let i = 0; i < 4; i++) p = withAnswer(p, "swing-form", "where", "band", true, 3);
    const weak = weakSpots(p, [swingForm]);
    expect(weak.map((w) => w.text)).toEqual(["All keys: 1 of 12 keys clean", "Name the chord, add half-diminished, diminished: 1 of 4 right"]);
  });
});
