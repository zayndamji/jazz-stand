import { describe, expect, it } from "vitest";
import { seededRandom } from "../styles/random";
import { INTERVALS, SEVENTHS, TRIADS, above, below, cadence, chordNotes, intervalById, keyAccidental, keyDegrees, keyFor, keyText, midiOf, noteText, pickRoot, scaleById, scaleNotes, signatureText, spellingText, staffPosition, wrongNotes, wrongSpellings, type Note } from "./theory";
import { staffXml } from "./staffXml";

const n = (name: string, octave = 4): Note => {
  const letter = "CDEFGAB".indexOf(name[0]);
  const acc = name.slice(1) === "b" ? -1 : name.slice(1) === "#" ? 1 : name.slice(1) === "bb" ? -2 : name.slice(1) === "x" ? 2 : 0;
  return { letter, acc, octave };
};

describe("spelled intervals", () => {
  it("keeps the letter: a major 3rd above A flat is C, a diminished 5th above C is G flat", () => {
    expect(noteText(above(n("Ab"), intervalById("M3")))).toBe("C");
    expect(noteText(above(n("C"), intervalById("d5")))).toBe("G♭");
    expect(noteText(above(n("C"), intervalById("A4")))).toBe("F♯");
    expect(noteText(above(n("E"), intervalById("m2")))).toBe("F");
    expect(noteText(above(n("B"), intervalById("M2")))).toBe("C♯");
  });

  it("counts half steps and octaves right for every interval from every root", () => {
    for (const root of ["C", "Db", "F#", "Bb", "B"].map((x) => n(x)))
      for (const i of INTERVALS) {
        const top = above(root, i);
        expect(midiOf(top) - midiOf(root)).toBe(i.semis);
        expect(midiOf(below(top, i))).toBe(midiOf(root));
        expect(noteText(below(top, i))).toBe(noteText(root));
      }
  });

  it("crosses the octave: a minor 3rd above A4 is C5", () => {
    expect(above(n("A"), intervalById("m3"))).toEqual({ letter: 0, acc: 0, octave: 5 });
  });
});

describe("chords", () => {
  it("spells triads and seventh chords from their root", () => {
    const by = (qs: typeof TRIADS, id: string) => qs.find((q) => q.id === id)!;
    expect(spellingText(chordNotes(n("F#"), by(TRIADS, "min")))).toBe("F♯ A C♯");
    expect(spellingText(chordNotes(n("C"), by(TRIADS, "aug")))).toBe("C E G♯");
    expect(spellingText(chordNotes(n("B"), by(TRIADS, "dim")))).toBe("B D F");
    expect(spellingText(chordNotes(n("Eb"), by(SEVENTHS, "7")))).toBe("E♭ G B♭ D♭");
    expect(spellingText(chordNotes(n("C"), by(SEVENTHS, "dim7")))).toBe("C E♭ G♭ B𝄫");
    expect(spellingText(chordNotes(n("D"), by(SEVENTHS, "m7b5")))).toBe("D F A♭ C");
  });
});

describe("question roots", () => {
  it("keeps every note to one sharp or flat and on or near the staff", () => {
    const rand = seededRandom(3);
    for (let k = 0; k < 200; k++) {
      const q = SEVENTHS[k % SEVENTHS.length];
      for (const clef of ["treble", "bass"] as const) {
        const root = pickRoot((r) => chordNotes(r, q), rand, clef);
        expect(root).not.toBeNull();
        for (const note of chordNotes(root!, q)) {
          expect(Math.abs(note.acc)).toBeLessThanOrEqual(1);
          expect(staffPosition(note, clef)).toBeGreaterThanOrEqual(-2);
          expect(staffPosition(note, clef)).toBeLessThanOrEqual(10);
        }
      }
    }
  });

  it("keeps a heard question in the piano's middle", () => {
    const rand = seededRandom(5);
    for (let k = 0; k < 100; k++) {
      const root = pickRoot((r) => [r, above(r, intervalById("P8"))], rand, null)!;
      expect(midiOf(root)).toBeGreaterThanOrEqual(43);
      expect(midiOf(root) + 12).toBeLessThanOrEqual(84);
    }
  });
});

describe("wrong answers", () => {
  it("offers different spellings, never the right one", () => {
    const rand = seededRandom(9);
    const right = chordNotes(n("Ab"), SEVENTHS[0]);
    const wrong = wrongSpellings(right, rand, 3);
    expect(wrong).toHaveLength(3);
    const texts = wrong.map(spellingText);
    expect(new Set(texts).size).toBe(3);
    expect(texts).not.toContain(spellingText(right));
    for (const w of wrong) expect(w[0]).toEqual(right[0]);
  });

  it("offers notes that look like the right one", () => {
    const wrong = wrongNotes(n("C"), seededRandom(1), 3).map(noteText);
    expect(wrong).toHaveLength(3);
    expect(wrong).not.toContain("C");
    expect(wrong.some((w) => w === "B♯" || w === "D𝄫")).toBe(true);
  });
});

describe("keys", () => {
  it("finds the key of a signature and its relative minor", () => {
    expect(keyText(keyFor(-3, false))).toBe("E♭ major");
    expect(keyText(keyFor(-3, true))).toBe("C minor");
    expect(keyText(keyFor(3, true))).toBe("F♯ minor");
    expect(keyText(keyFor(7, false))).toBe("C♯ major");
    expect(keyText(keyFor(-7, true))).toBe("A♭ minor");
  });

  it("writes a signature in order", () => {
    expect(signatureText(-3)).toBe("3 flats: B♭ E♭ A♭");
    expect(signatureText(1)).toBe("1 sharp: F♯");
    expect(signatureText(0)).toBe("No sharps or flats");
    expect(keyAccidental(6, -1)).toBe(-1);
    expect(keyAccidental(2, -1)).toBe(0);
    expect(keyAccidental(0, 2)).toBe(1);
  });

  it("spells a minor key's degrees with the raised 7th", () => {
    expect(spellingText(keyDegrees(keyFor(0, true)))).toBe("A B C D E F G♯");
    expect(spellingText(scaleNotes(n("D"), scaleById("dorian")))).toBe("D E F G A B C");
  });

  it("sets the key with I IV V I, each chord over its root", () => {
    const chords = cadence(keyFor(0, false, 4));
    expect(chords.map((c) => spellingText(c))).toEqual(["C C E G", "F C F A", "G B D G", "C C E G"]);
    expect(midiOf(chords[0][0])).toBe(48);
  });
});

describe("staff bars", () => {
  it("prints only the accidentals the signature doesn't give", () => {
    const xml = staffXml([n("Bb"), n("B")], false, "treble", -1);
    expect(xml).toContain("<fifths>-1</fifths>");
    expect(xml.match(/<accidental>/g)).toHaveLength(1);
    expect(xml).toContain("<accidental>natural</accidental>");
  });

  it("draws just the clef and signature with no notes", () => {
    const xml = staffXml([], false, "bass", 4);
    expect(xml).toContain('<note print-object="no"><rest/>');
    expect(xml).toContain("<sign>F</sign>");
  });
});
