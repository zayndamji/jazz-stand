import { stepOf, type Clef, type Note } from "./theory";

const ACCIDENTAL: Record<number, string> = { [-2]: "flat-flat", [-1]: "flat", 0: "", 1: "sharp", 2: "double-sharp" };

function noteXml(n: Note, chord: boolean) {
  const acc = ACCIDENTAL[n.acc];
  return (
    `<note>${chord ? "<chord/>" : ""}<pitch><step>${stepOf(n)}</step>${n.acc ? `<alter>${n.acc}</alter>` : ""}<octave>${n.octave}</octave></pitch>` +
    `<duration>4</duration><type>whole</type>${acc ? `<accidental>${acc}</accidental>` : ""}</note>`
  );
}

/**
 * One bar of whole notes for the staff: one after another, or stacked as a chord, with no key or time signature
 * printed (each accidental is written out), in treble or bass clef.
 */
export function staffXml(notes: Note[], together: boolean, clef: Clef): string {
  const beats = together ? 1 : notes.length;
  const sign = clef === "treble" ? "<sign>G</sign><line>2</line>" : "<sign>F</sign><line>4</line>";
  const body = notes.map((n, i) => noteXml(n, together && i > 0)).join("");
  return (
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<score-partwise version="3.1"><part-list><score-part id="P1"><part-name></part-name></score-part></part-list>` +
    `<part id="P1"><measure number="1"><attributes><divisions>1</divisions><key print-object="no"><fifths>0</fifths></key>` +
    `<time print-object="no"><beats>${beats}</beats><beat-type>1</beat-type></time><clef>${sign}</clef></attributes>` +
    `${body}<barline location="right"><bar-style>none</bar-style></barline></measure></part></score-partwise>`
  );
}
