import { describe, expect, it } from "vitest";
import { INSTRUMENTS, sheetShift, soloistInstrument } from "./instruments";

const byId = (id: string) => INSTRUMENTS.find((i) => i.id === id)!;

describe("instruments", () => {
  it("prints a transcription for its soloist's part", () => {
    expect(soloistInstrument("tenor saxophone")).toBe("tenor");
    expect(soloistInstrument("Tenor sax")).toBe("tenor");
    expect(soloistInstrument("alto saxophone")).toBe("Eb");
    expect(soloistInstrument("trumpet")).toBe("Bb");
    expect(soloistInstrument("piano")).toBeUndefined();
    expect(soloistInstrument(undefined)).toBeUndefined();
  });

  it("keeps a tenor part an octave over a B-flat part on the sheet", () => {
    // the key and chords fold to within a tritone; the notes keep the written octave
    expect(sheetShift(2, byId("tenor"))).toBe(14);
    expect(sheetShift(2, byId("Bb"))).toBe(2);
    expect(sheetShift(-3, byId("Eb"))).toBe(-3);
    expect(sheetShift(0, byId("C"))).toBe(0);
    // transposed up a fourth on a tenor: the fold's -5 plus the octave
    expect(sheetShift(-5, byId("tenor"))).toBe(7);
  });
});
