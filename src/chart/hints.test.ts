import { describe, expect, it } from "vitest";
import { parseChord } from "./chords";
import { chordHint, chordTones } from "./hints";

describe("chord tones", () => {
  it("spells each tone by its interval from the written root", () => {
    expect(chordTones(parseChord("Dm7"), "D").map((t) => t.name)).toEqual(["D", "F", "A", "C"]);
    expect(chordTones(parseChord("Db7"), "Db").map((t) => t.name)).toEqual(["D♭", "F", "A♭", "C♭"]);
    expect(chordTones(parseChord("F#m7b5"), "F#").map((t) => t.name)).toEqual(["F♯", "A", "C", "E"]);
    expect(chordTones(parseChord("Bdim7"), "B").map((t) => t.name)).toEqual(["B", "D", "F", "A♭"]);
  });

  it("gives each tone its pitch class", () => {
    expect(chordTones(parseChord("Ebmaj7"), "Eb").map((t) => t.pc)).toEqual([3, 7, 10, 2]);
  });
});

describe("chordHint", () => {
  it("pairs the tones with the readout's scale, chosen with the next chord", () => {
    const h = chordHint("A7", 5, "Dm7");
    expect(h.tones.map((t) => t.name)).toEqual(["A", "C♯", "E", "G"]);
    expect(h.scale.name).toBe("Phrygian dominant");
    expect(h.scale.pcs).toEqual([9, 10, 1, 2, 4, 5, 7]);
    expect(chordHint("A7", 0).scale.name).toBe("Mixolydian");
    expect(chordHint("A7", 0, "Dm7").scale.name).toBe("Mixolydian ♭13");
  });

  it("splits the symbol for drawing", () => {
    expect(chordHint("Bbmaj7/D", 10).parts).toEqual({ root: "B♭", quality: "Δ7", bass: "D" });
  });
});
