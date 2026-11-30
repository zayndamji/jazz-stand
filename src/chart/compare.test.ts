import { describe, expect, it } from "vitest";
import { compareChords, keptWords, moveWords, scaleWords } from "./compare";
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
    expect(keptWords(m.kept)).toBe("D (R to 5), F (♭3 to ♭7)");
    expect(moveWords(m.moves)).toBe("C to B");
    expect(m.moves[0]).toMatchObject({ fromDegree: "♭7", toDegree: "3" });
    expect(scaleWords(m.scale)).toBe("Same notes");
  });

  it("finds the V-I half step: the seventh down to the third", () => {
    const m = compareChords(hint("G7", "Cmaj7"), hint("Cmaj7"));
    expect(keptWords(m.kept)).toBe("G (R to 5), B (3 to 7)");
    expect(moveWords(m.moves)).toBe("F to E");
    // Into C6 the third resolves up to the root.
    expect(moveWords(compareChords(hint("G7", "C6"), hint("C6")).moves)).toBe("B to C, F to E");
  });

  it("compares by pitch, so enharmonic spellings are one note", () => {
    // D♭7's C♭ is B, the third of G7.
    const m = compareChords(hint("Db7"), hint("G7"));
    expect(m.kept.map((k) => k.name)).toEqual(["B", "F"]);
  });

  it("says which scale notes change by letter", () => {
    // C major to D7 (mixolydian): F becomes F♯.
    expect(scaleWords(compareChords(hint("Cmaj7"), hint("D7")).scale)).toBe("F becomes F♯");
    // Into a minor key's dominant: E7 to Am6 is Phrygian dominant to melodic minor.
    const toMinor = compareChords(hint("E7", "Am6"), hint("Am6")).scale;
    expect(toMinor.same).toBe(false);
  });

  it("names the notes that stay when most of the scale changes", () => {
    // G dorian to G♭ mixolydian: only B♭ and E (F♭) are in both.
    expect(scaleWords(compareChords(hint("Gm7", "Gb7"), hint("Gb7", "Fm7")).scale)).toBe("Keeps only B♭ F♭");
  });

  it("lists added and dropped notes when the scales don't pair by letter", () => {
    // Major (7 notes) into whole-half diminished (8 notes).
    const s = compareChords(hint("Cmaj7"), hint("C°7")).scale;
    expect(s.same).toBe(false);
    expect(scaleWords(s)).toMatch(/adds|becomes/);
  });
});
