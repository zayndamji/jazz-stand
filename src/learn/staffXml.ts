import { keyAccidental, stepOf, type Clef, type Note } from "./theory";

const ACCIDENTAL: Record<number, string> = { [-2]: "flat-flat", [-1]: "flat", 0: "natural", 1: "sharp", 2: "double-sharp" };

/** A whole note; its accidental is printed only where the key signature doesn't already give it. */
function noteXml(n: Note, chord: boolean, fifths: number) {
  const printed = n.acc !== keyAccidental(n.letter, fifths);
  return (
    `<note>${chord ? "<chord/>" : ""}<pitch><step>${stepOf(n)}</step>${n.acc ? `<alter>${n.acc}</alter>` : ""}<octave>${n.octave}</octave></pitch>` +
    `<duration>4</duration><type>whole</type>${printed ? `<accidental>${ACCIDENTAL[n.acc]}</accidental>` : ""}</note>`
  );
}

/**
 * One bar of whole notes for the staff, one after another or stacked as a chord, in treble or bass clef, with the key
 * signature of `fifths` (sharps +, flats −) and no time signature. With no notes, the bar holds an unprinted rest, so
 * only the clef and signature show.
 */
export function staffXml(notes: Note[], together: boolean, clef: Clef, fifths = 0): string {
  const beats = together || notes.length === 0 ? 1 : notes.length;
  const sign = clef === "treble" ? "<sign>G</sign><line>2</line>" : "<sign>F</sign><line>4</line>";
  const body = notes.length ? notes.map((n, i) => noteXml(n, together && i > 0, fifths)).join("") : `<note print-object="no"><rest/><duration>4</duration><type>whole</type></note>`;
  return (
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<score-partwise version="3.1"><part-list><score-part id="P1"><part-name></part-name></score-part></part-list>` +
    `<part id="P1"><measure number="1"><attributes><divisions>1</divisions><key${fifths ? "" : ` print-object="no"`}><fifths>${fifths}</fifths></key>` +
    `<time print-object="no"><beats>${beats}</beats><beat-type>1</beat-type></time><clef>${sign}</clef></attributes>` +
    `${body}<barline location="right"><bar-style>none</bar-style></barline></measure></part></score-partwise>`
  );
}
