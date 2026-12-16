import { describe, expect, it } from "vitest";
import { swingForm } from "../fixtures";
import { tuneChords } from "./tuneChords";

describe("chords from tunes", () => {
  it("keeps the chords that belong to the key, with their degree", () => {
    const found = tuneChords([swingForm]).map((c) => `${c.bar} ${c.symbol} ${c.degree}`);
    expect(found).toContain("1 C6 0");
    expect(found).toContain("5 Dm7 1");
    expect(found).toContain("6 G7 4");
    expect(found).toContain("17 F6 3");
    expect(found).toContain("21 Em7 2");
    // A7 (a secondary dominant), Fm7 (borrowed) and B♭7 aren't the key's own.
    expect(found.some((f) => /A7|Fm7|B♭7/.test(f))).toBe(false);
    // C7 in C major is V7 of F (its B♭ isn't in C): not I.
    expect(found.some((f) => / C7 /.test(f))).toBe(false);
  });
});
