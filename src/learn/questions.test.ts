import { describe, expect, it } from "vitest";
import { swingForm, transcriptionForm, waltzForm } from "../fixtures";
import { FIXTURES } from "../fixtures";
import { chordFamily, chordItems, chordQuestion, drillRuns, isRightStart, nextQuestion, phrases, scaleItems, whereQuestion } from "./questions";

/** A repeatable stand-in for Math.random. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

describe("drillRuns", () => {
  it("takes the form's bars, reading a % bar as the one before", () => {
    const runs = drillRuns(swingForm);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toHaveLength(32);
    expect(runs[0][3].chords).toEqual(["D7"]);
    expect(runs[0][3].sound).toBe(runs[0][2].sound);
  });

  it("keeps a transcription's head and solo apart", () => {
    expect(drillRuns(transcriptionForm).flat().map((b) => b.ref.section)).toEqual([0, 0]);
    expect(drillRuns(transcriptionForm, "solos").flat().map((b) => b.ref.section)).toEqual([1, 1]);
  });
});

describe("whereQuestion", () => {
  it("accepts every A section when the bars played are in all of them", () => {
    const runs = drillRuns(swingForm);
    for (let seed = 1; seed < 40; seed++) {
      const q = whereQuestion(runs, 4, seeded(seed))!;
      expect(q.length).toBe(4);
      expect(isRightStart(q, q.range.from)).toBe(true);
      // Bars 1-4 of an A (C6 A7 D7 %) come in A1, A2 and A3.
      if (q.range.from.section !== 2 && q.range.from.bar === 0) expect(q.starts).toHaveLength(3);
    }
  });

  it("tells sections apart where their last bars differ", () => {
    const runs = drillRuns(swingForm);
    // A1 bars 5-8 end Dm7 G7, A2's Gm7 C7: only A1 and A3 match.
    const q = whereQuestion(runs, 4, () => 4 / 29 + 0.001)!;
    expect(q.range.from).toEqual({ part: "form", section: 0, bar: 4 });
    expect(q.starts).toEqual([
      { part: "form", section: 0, bar: 4 },
      { part: "form", section: 3, bar: 4 },
    ]);
  });

  it("plays fewer bars when the form is shorter", () => {
    expect(whereQuestion(drillRuns(transcriptionForm), 8, seeded(3))!.length).toBe(2);
  });
});

describe("chordFamily", () => {
  it("sorts chords by their third, fifth and seventh", () => {
    expect(["Cmaj7", "C6", "C", "Cm7", "Cm6", "C-^7", "C7", "C7alt", "C7(b9,b13)", "Cø7", "Cm7b5", "C°7", "Cdim"].map(chordFamily)).toEqual([
      "major",
      "major",
      "major",
      "minor",
      "minor",
      "minor",
      "dominant",
      "dominant",
      "dominant",
      "half",
      "half",
      "diminished",
      "diminished",
    ]);
    expect(chordFamily("C7sus4")).toBeNull();
  });
});

describe("chordQuestion", () => {
  it("asks about one-chord bars of the families chosen", () => {
    const runs = drillRuns(swingForm);
    for (let seed = 1; seed < 30; seed++) {
      const q = chordQuestion(runs, ["major", "minor", "dominant"], seeded(seed))!;
      expect(chordFamily(q.symbol)).toBe(q.family);
      expect(q.range.from).toEqual(q.range.to);
    }
    expect(chordQuestion(runs, ["half"], seeded(1))).toBeNull();
  });
});

describe("nextQuestion", () => {
  it("asks for a change with the answer among four choices", () => {
    const runs = drillRuns(swingForm);
    for (let seed = 1; seed < 30; seed++) {
      const q = nextQuestion(runs, "mixed", seeded(seed))!;
      expect(q.choices).toContain(q.answer);
      expect(new Set(q.choices).size).toBe(q.choices.length);
      expect(q.choices).toHaveLength(4);
    }
  });

  it("offers chords on the same root in the harder level", () => {
    const q = nextQuestion(drillRuns(swingForm), "same-root", seeded(7))!;
    const root = /^[A-G][#b]?/.exec(q.answer)![0];
    expect(q.choices.every((c) => c.startsWith(root))).toBe(true);
    expect(q.choices).toHaveLength(4);
  });

  it("works in 3/4 with two-chord bars", () => {
    expect(nextQuestion(drillRuns(waltzForm), "mixed", seeded(2))).not.toBeNull();
  });
});

describe("every fixture", () => {
  it("has questions for each drill", () => {
    for (const chart of FIXTURES) {
      const runs = drillRuns(chart);
      expect(whereQuestion(runs, 4, seeded(1)), chart.id).not.toBeNull();
      expect(nextQuestion(runs, "mixed", seeded(1)), chart.id).not.toBeNull();
    }
  });
});

describe("phrases", () => {
  it("splits a transcription's solo into runs of bars", () => {
    expect(phrases(transcriptionForm, 1)).toHaveLength(2);
    expect(phrases(transcriptionForm, 4)).toEqual([{ from: { part: "form", section: 1, bar: 0 }, to: { part: "form", section: 1, bar: 1 } }]);
  });
});

describe("items", () => {
  it("lists each scale of the head once, in the order it first comes", () => {
    const keys = scaleItems(swingForm).map((i) => i.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys[0]).toBe("C Major");
    expect(keys).toContain("D Dorian");
  });

  it("holds an item in a bar where it is the only chord when it has one", () => {
    const g7 = chordItems(swingForm).find((i) => i.symbol === "G7")!;
    // G7 first comes in A1 bar 8 with Dm7; bar 6 has it alone.
    expect(g7.bar).toEqual({ part: "form", section: 0, bar: 5 });
  });

  it("lists each chord symbol once", () => {
    const symbols = chordItems(swingForm).map((i) => i.symbol);
    expect(symbols).toEqual([...new Set(symbols)]);
    expect(symbols.slice(0, 3)).toEqual(["C6", "A7", "D7"]);
  });
});
