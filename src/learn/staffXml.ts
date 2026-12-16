import { keyAccidental, stepOf, type Clef, type Note } from "./theory";
import type { Rhythm } from "./topics";

const ACCIDENTAL: Record<number, string> = { [-2]: "flat-flat", [-1]: "flat", 0: "natural", 1: "sharp", 2: "double-sharp" };

/**
 * A whole note; its accidental is printed only where the bar doesn't already give it: the key signature, or an earlier
 * note on the same line or space in the bar (`current`, updated here), as engravers do (C bebop's B♭ then B♮).
 */
function noteXml(n: Note, chord: boolean, fifths: number, current: Map<string, number>) {
  const place = `${n.letter}:${n.octave}`;
  const printed = n.acc !== (current.get(place) ?? keyAccidental(n.letter, fifths));
  current.set(place, n.acc);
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
  const current = new Map<string, number>();
  const body = notes.length ? notes.map((n, i) => noteXml(n, together && i > 0, fifths, current)).join("") : `<note print-object="no"><rest/><duration>4</duration><type>whole</type></note>`;
  return (
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<score-partwise version="3.1"><part-list><score-part id="P1"><part-name></part-name></score-part></part-list>` +
    `<part id="P1"><measure number="1"><attributes><divisions>1</divisions><key${fifths ? "" : ` print-object="no"`}><fifths>${fifths}</fifths></key>` +
    `<time print-object="no"><beats>${beats}</beats><beat-type>1</beat-type></time><clef>${sign}</clef></attributes>` +
    `${body}<barline location="right"><bar-style>none</bar-style></barline></measure></part></score-partwise>`
  );
}

/** Note types by length in sixteenths, with a dot where it has one. */
const TYPES: Record<number, [type: string, dot: boolean]> = {
  1: ["16th", false],
  2: ["eighth", false],
  3: ["eighth", true],
  4: ["quarter", false],
  6: ["quarter", true],
  8: ["half", false],
  12: ["half", true],
  16: ["whole", false],
  24: ["whole", true],
};

/** One bar of a rhythm on B4 (the treble staff's middle line), its time signature printed, eighths beamed by the beat. */
export function rhythmXml(r: Rhythm): string {
  const body = r.events
    .map((e) => {
      const [type, dot] = TYPES[e.length];
      const what = e.rest ? "<rest/>" : "<pitch><step>B</step><octave>4</octave></pitch>";
      // Divisions are sixteenths: 4 to the quarter.
      return `<note>${what}<duration>${e.length}</duration><type>${type}</type>${dot ? "<dot/>" : ""}${e.rest ? "" : "<stem>down</stem>"}${e.beam ? `<beam number="1">${e.beam}</beam>` : ""}</note>`;
    })
    .join("");
  return (
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<score-partwise version="3.1"><part-list><score-part id="P1"><part-name></part-name></score-part></part-list>` +
    `<part id="P1"><measure number="1"><attributes><divisions>4</divisions><key print-object="no"><fifths>0</fifths></key>` +
    `<time><beats>${r.beats}</beats><beat-type>${r.beatType}</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>` +
    `${body}<barline location="right"><bar-style>light-heavy</bar-style></barline></measure></part></score-partwise>`
  );
}
