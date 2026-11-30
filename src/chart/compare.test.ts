import { describe, expect, it } from "vitest";
import { compareChords } from "./compare";

const keptWords = (m: ReturnType<typeof compareChords>) => m.kept.map((k) => `${k.name} (${k.from} to ${k.to})`).join(", ");
const moveWords = (m: ReturnType<typeof compareChords>) => m.moves.map((x) => `${x.from} to ${x.to}`).join(", ");
import { chordHint } from "./hints";

const C = 0;
const hint = (symbol: string, next?: string) => chordHint(symbol, C, next);

describe("degrees", () => {
  it("names each chord tone's place", () => {
    expect(hint("Dm7").tones.map((t) => t.degree)).toEqual(["R", "♭3", "5", "♭7"]);
    expect(hint("Bø7").tones.map((t) => t.degree)).toEqual(["R", "♭3", "♭5", "♭7"]);
    expect(hint("C°7").tones.map((t) => t.degree)).toEqual(["R", "♭3", "♭5", "𝄫7"]);
    expect(hint("Cmaj7").tones.map((t) => t.degree)).toEqual(["R", "3", "5", "7"]);
  });
});

describe("compareChords", () => {
  it("keeps the shared tones of a ii-V and moves the seventh down to the third", () => {
    const m = compareChords(hint("Dm7", "G7"), hint("G7", "Cmaj7"));
    expect(keptWords(m)).toBe("D (R to 5), F (♭3 to ♭7)");
    expect(moveWords(m)).toBe("C to B");
    expect(m.moves[0]).toMatchObject({ fromDegree: "♭7", toDegree: "3" });
    expect(m.moves[0].down).toBe(true);
  });

  it("finds the V-I half step: the seventh down to the third", () => {
    const m = compareChords(hint("G7", "Cmaj7"), hint("Cmaj7"));
    expect(keptWords(m)).toBe("G (R to 5), B (3 to 7)");
    expect(moveWords(m)).toBe("F to E");
    // Into C6 the third resolves up to the root.
    expect(moveWords(compareChords(hint("G7", "C6"), hint("C6")))).toBe("B to C, F to E");
    expect(compareChords(hint("G7", "C6"), hint("C6")).moves.map((x) => x.down)).toEqual([false, true]);
  });

  it("compares by pitch, so enharmonic spellings are one note", () => {
    // D♭7's C♭ is B, the third of G7.
    const m = compareChords(hint("Db7"), hint("G7"));
    expect(m.kept.map((k) => k.name)).toEqual(["B", "F"]);
  });
});
