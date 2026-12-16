import { describe, expect, it } from "vitest";
import { SCALE_DEFS, SEVENTHS, TRIADS } from "./theory";
import { CIRCLE, formula, lettersXml, lookCards, stepPattern } from "./lookCards";
import { TOPICS, defaultSettings } from "./topics";

describe("Look", () => {
  it("has cards for every topic, each named and drawn", () => {
    for (const t of TOPICS) {
      const cards = lookCards(t, defaultSettings(t));
      expect(cards.length, t.id).toBeGreaterThan(0);
      for (const c of cards) expect(c.title && c.visual, `${t.id} ${c.id}`).toBeTruthy();
    }
  });

  it("writes chords as degrees and scales as steps", () => {
    expect(TRIADS.map(formula)).toEqual(["1 3 5", "1 ♭3 5", "1 ♭3 ♭5", "1 3 ♯5"]);
    expect(formula(SEVENTHS.find((q) => q.id === "dim7")!)).toBe("1 ♭3 ♭5 𝄫7");
    expect(stepPattern(SCALE_DEFS[0].semis)).toBe("W W H W W W H");
    expect(stepPattern(SCALE_DEFS.find((s) => s.id === "harmonic")!.semis)).toBe("W H W W H 1½ H");
  });

  it("shades the keys inside an interval", () => {
    const intervals = TOPICS.find((t) => t.id === "intervals")!;
    const m3 = lookCards(intervals, defaultSettings(intervals)).find((c) => c.id === "m3")!;
    if (m3.visual.kind !== "keys") throw new Error("keys expected");
    expect(Object.entries(m3.visual.marks).map(([m, k]) => `${m}:${k.tone}`)).toEqual(["60:root", "61:span", "62:span", "63:on"]);
  });

  it("goes round the circle a fifth at a time, each major with its relative minor", () => {
    expect(CIRCLE.slice(0, 4).map((k) => `${k.major} ${k.minor} ${k.count}`)).toEqual(["C Am ", "G Em 1♯", "D Bm 2♯", "A F♯m 3♯"]);
    expect(CIRCLE[9].major).toBe("E♭");
  });

  it("names every line and space of the staff", () => {
    const letters = [...lettersXml("treble").matchAll(/<text>(.)<\/text>/g)].map((m) => m[1]).join("");
    expect(letters).toBe("CDEFGABCDEFGA");
  });
});
