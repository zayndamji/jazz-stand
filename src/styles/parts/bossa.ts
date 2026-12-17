import type { ParsedChord } from "../../chart/chords";
import { chordAt, type TimelineBar } from "../../engine/timeline";
import { guitarFingers, guitarThumb, TOP_CENTER } from "../../engine/guitar";
import { PIANO_RANGE, voiceChord, voicingIntervals, type VoicingRange } from "../../engine/voicing";
import { BASS_HIGH, BASS_LOW, bassOnsets, bassStruck, bassUnder, chordAfter, isFormEnd, marksSection, shifted, voiceClear } from "../context";
import { DAMPER, GrooveBook, grooveBar, holdLength, type CompHit, type Groove } from "../comping";
import { drumGain, gauss, pianoTouch } from "../feel";
import type { Moment, Part, Run } from "../parts";
import { seededRandom } from "../random";
import { shapeBars, steadyBars, weighted } from "../shape";
import { breath, soloDb, soloPlaces, type Method, type SoloPlace } from "../study";
import type { DrumSound, NoteEvent } from "../types";

/**
 * The parts of a bossa nova in straight eighths over a two-bar cycle (context/style-bossa.md): the bass on 1 and 3
 * with anticipations, a nylon guitar leading the comping, a light piano over it, and a light kit. Guitar and piano
 * push a chord change to the and of 4 together (`bossaPush`), so they never play different chords at once.
 */

type Hit = [beat: number, length: number, velocity: number];

/** The line leans back toward A#1 so the roots stay low, where the old fixed roots sat (E1 to D#2). */
export const BASS_HOME = 34;
/** The widest leap between two bass notes: an octave. */
const LEAP = 12;

/**
 * The bass note of pitch class `pc` nearest `from` (and `to`, when given), never more than an
 * octave from either, leaning toward `home`; `avoid` (a repeated note) is taken only when nothing else fits.
 */
export function placeBass(pc: number, from: number, to: number | null = null, home: number | null = BASS_HOME, avoid: number | null = null): number {
  let best = from;
  let bestScore = Infinity;
  for (let n = BASS_LOW + ((pc - BASS_LOW + 120) % 12); n <= BASS_HIGH; n += 12) {
    const leap = Math.max(Math.abs(n - from), to === null ? 0 : Math.abs(n - to));
    const score =
      Math.abs(n - from) + (to === null ? 0 : Math.abs(n - to)) + (home === null ? 0 : 1.5 * Math.abs(n - home)) + (leap > LEAP ? 100 : 0) + (n === avoid ? 20 : 0);
    if (score < bestScore) [best, bestScore] = [n, score];
  }
  return best;
}

/** True when a pitch class sits a half step from one of the comping's voiced tones. */
const rubs = (pc: number, chord: ParsedChord, next: ParsedChord | null) =>
  voicingIntervals(chord, next).some((iv) => [1, 11].includes((((chord.root + iv - pc) % 12) + 12) % 12));

/** True when a piano note sits a half step or a minor ninth from a guitar note (a rub between the two chord instruments). */
const rubsGuitar = (notes: number[], guitar: number[]) => notes.some((p) => guitar.some((g) => [1, 13, 25].includes(Math.abs(p - g))));

/**
 * The piano's shape when the guitar comps too: above the guitar's top note (a whole step at least), three
 * notes, the open drop-2 shape with its lowest voice left out, so the two instruments sit in their own
 * registers and never interleave (Jobim's light right hand over Gilberto's guitar). Any note a half step
 * or a minor ninth from a guitar note sounding with it is left out, keeping two notes at least.
 */
export function overGuitar(chord: ParsedChord, previous: number[] | null, next: ParsedChord | null, guitar: number[], shift = 0): { voicing: number[]; notes: number[] } {
  const top = guitar.length ? Math.max(...guitar) : FINGERS_TOP_GUESS;
  const low = Math.max(top + 2, 60);
  const range: VoicingRange = { low, high: Math.min(low + 16 + Math.max(0, shift), 86), center: low + 6 + Math.max(0, shift) };
  const voiced = voiceChord(chord, previous && previous.length === 4 ? previous : null, range, { next });
  let notes = voiced.length > 3 ? voiced.slice(1) : voiced;
  const clear = notes.filter((n) => !rubsGuitar([n], guitar));
  if (clear.length >= 2) notes = clear;
  return { voicing: voiced, notes };
}
/** Where the guitar's grips top out when none is sounding (`TOP_CENTER` in src/engine/guitar.ts). */
const FINGERS_TOP_GUESS = 64;

/**
 * The bar's other chord tone, after the bass note: the fifth; the flat fifth on half-diminished and
 * diminished chords (Dm7b5 plays D then Ab); the chord's own root over a slash bass. When the comping's
 * voicing (with `next`, the chord after, as the piano and guitar voice it) has a tone a half step from
 * the fifth, a b13 or #5 (written, or a dominant into minor) or a #11 or b5 on a dominant, the root again.
 */
export function otherPc(chord: ParsedChord, next: ParsedChord | null): number {
  if (chord.bass !== chord.root) return chord.root;
  const fifth = (chord.root + (chord.intervalNames.includes("5d") && chord.intervalNames.includes("3m") ? 6 : 7)) % 12;
  return rubs(fifth, chord, next) ? chord.root : fifth;
}

/**
 * Beat 3 when the chord holds: the fifth above the root (the octave on a b13 or #5), or below
 * when above would sit high or leave the next root more than a fifth or so away. An octave that
 * doesn't fit either way takes the 3rd instead.
 */
function fifthNote(chord: ParsedChord, root: number, nextPc: number | null, next: ParsedChord | null): number {
  const pc = otherPc(chord, next);
  const above = root + ((((pc - root) % 12) + 12) % 12 || 12);
  const below = above - 12;
  const reach = (n: number) => (nextPc === null ? 0 : Math.abs(placeBass(nextPc, n) - n));
  if (above <= 45 && reach(above) <= 9) return above;
  if (below >= BASS_LOW && below !== root) return below;
  if (above <= BASS_HIGH && above !== root + 12) return above;
  const third = (chord.root + (chord.intervalNames.includes("3m") ? 3 : 4)) % 12;
  if (chord.bass === chord.root && !rubs(third, chord, next)) return placeBass(third, root, null, null);
  return above <= BASS_HIGH ? above : root;
}

/**
 * The bass line's main notes for every bar, chosen in order so each sits near the last: beats 1
 * and 3 (the eighths before them anticipate these), or in the final bar one note per chord.
 */
export function bassLine(music: TimelineBar[]): (number | null)[][] {
  let last = BASS_HOME;
  return music.map((bar, i) => {
    if (bar.final) return bar.chords.map((c) => (last = placeBass(c.chord.bass, last)));
    const first = chordAt(bar, 0);
    const second = chordAt(bar, 2);
    if (!first || !second) return [null, null];
    const root = placeBass(first.chord.bass, last);
    const nextFirst = music[i + 1] && chordAt(music[i + 1], 0);
    const third = second !== first ? placeBass(second.chord.bass, root) : fifthNote(first.chord, root, nextFirst ? nextFirst.chord.bass : null, chordAfter(music, i, 2));
    last = third;
    return [root, third];
  });
}


/** The guitarist's hand: its own random sequence (the run's seed + 101), so the rest of the band plays as it would without it. */
const handOf = (run: Run) => (run.state.hand ??= seededRandom(run.seed + 101)) as () => number;

/**
 * The fingers' chord: a light roll from the lowest string up, about 5 ms a string with a little play (10 to 16 ms
 * in all), starting `after` seconds in (behind the thumb when both play); the top note a little louder.
 */
const plucker = (hand: () => number) => (notes: number[], after = 0) => ({
  offsets: notes.map((_, k) => after + k * 0.005 + hand() * 0.003),
  levels: notes.map((_, k) => (k === notes.length - 1 ? 1.06 : k === 0 ? 0.94 : 0.97) * (0.95 + hand() * 0.1)),
});

/** The guitar's finger chords and thumb notes, whose lengths are settled once all are placed (`ringGuitar`). */
interface Rings {
  fingers: { event: NoteEvent; until: number }[];
  thumbs: { event: NoteEvent; until: number }[];
}
const ringsOf = (run: Run) => (run.state.rings ??= { fingers: [], thumbs: [] }) as Rings;

/** How the bass plays a bar's two halves (see the bossa recipe). */
export type BassFigure = "both" | "tie" | "open" | "half";
export type BassFigures = Record<BassFigure, { pickups: [boolean, boolean]; strike3: boolean }>;
/** A two-bar guitar figure. */
export type GuitarFigure = { weight: number; bars: Hit[][] };
/** A two-bar hi-hat figure: velocity per eighth (0 leaves it out), and extra sixteenths per bar. */
export type HatFigure = { weight: number; bars: number[][]; extra?: [beat: number, velocity: number][][] };

export interface BossaMomentOptions {
  guitar: GuitarFigure[];
  /** The intro's guitar figure (an index into `guitar`), never picked elsewhere. */
  sparseGuitar: number;
  hats: HatFigure[];
  bass: BassFigures;
  bassVariations: { weight: number; value: BassFigure }[];
  /** The record-based methods (study.ts, context/style-study.md); A (or none) is the band as it was. */
  method?: Method;
  /** B: two-bar guitar figures drawn fresh each cycle, as Gilberto varies on Ipanema (1964). */
  guitarB?: GuitarFigure[];
  /** C: a two-bar guitar figure kept through each section, and the figures for its last two bars. */
  guitarC?: GuitarFigure[];
  guitarTurn?: GuitarFigure[];
  /** The jazz bossa band for a chart without a guitar (Henderson's Blue Bossa, 1963): B as the record, C steady. */
  jazz?: Method;
  /** The jazz band's bass and piano on their own methods (each defaults to `jazz`). */
  jazzBass?: Method;
  jazzPiano?: Method;
  /**
   * dB the bass and guitar drop behind a soloist, easing in over a solo's first two bars, back up for the out-head (Byrd
   * and Betts 6 to 7 dB behind the solos on Desafinado, 1962; Gilberto 3 to 5 late in Getz's solo on Ipanema).
   */
  backOff?: number;
  /** dB the drums come down in the solos (Varied only). */
  soloTrim?: number;
}

/**
 * Butch Warren's bars on Blue Bossa (1963), as eighth slots (0 = beat 1 ... 7 = the and of 4) with how common each is:
 * busier than the Brazilian bass, about 3.7 notes a bar, the and of 4 tied over the barline so the next bar starts on
 * the and of 2 in about half the bars. A bar without beat 1 follows only a bar ending on the and of 4.
 */
const WARREN_BARS: { weight: number; value: number[] }[] = [
  { weight: 52, value: [3, 4, 6] },
  { weight: 37, value: [0, 2, 3, 4, 5, 7] },
  { weight: 16, value: [0, 2, 3, 4, 7] },
  { weight: 18, value: [3, 6] },
  { weight: 11, value: [0, 5, 6, 7] },
  { weight: 9, value: [0, 5, 6] },
  { weight: 5, value: [0, 2, 3, 4] },
  { weight: 5, value: [0, 4, 7] },
];
/** C: one of these two-bar figures kept through a section (each first bar ends on the and of 4, tied into the second). */
const WARREN_PAIRS: { weight: number; value: [number[], number[]] }[] = [
  { weight: 1, value: [[0, 2, 3, 4, 7], [3, 4, 6]] },
  { weight: 0.7, value: [[0, 2, 3, 4, 5, 7], [3, 4, 6]] },
  { weight: 0.5, value: [[0, 5, 6, 7], [3, 4, 6]] },
];
/**
 * McCoy Tyner's comping on Blue Bossa, eighth slots per bar with weights: about 2.4 hits a bar, beat 1 in about half
 * the bars, then the and of 2, beat 4 and the and of 1; some bars left empty; almost never the same rhythm twice running.
 */
const TYNER_BARS: { weight: number; value: number[] }[] = [
  { weight: 16, value: [3, 6] }, { weight: 9, value: [0] }, { weight: 5, value: [6] }, { weight: 8, value: [] },
  { weight: 7, value: [1, 4, 6] }, { weight: 4, value: [0, 5] }, { weight: 3, value: [0, 3, 7] }, { weight: 3, value: [0, 3, 6, 7] },
  { weight: 2, value: [1] }, { weight: 3, value: [0, 6] }, { weight: 3, value: [3, 5] }, { weight: 2, value: [1, 2, 4, 6] },
  { weight: 3, value: [1, 3, 4, 6] }, { weight: 5, value: [0, 2, 7] }, { weight: 3, value: [0, 2, 4, 6] }, { weight: 3, value: [0, 3, 5] },
];
/** C: a two-bar comping figure kept through a section, beat 1 and the and of 2 in it. */
const TYNER_PAIRS: { weight: number; value: [number[], number[]] }[] = [
  { weight: 1, value: [[0, 3, 6], [1, 4]] },
  { weight: 0.8, value: [[0, 3], [3, 6]] },
  { weight: 0.6, value: [[0, 5], [3, 6]] },
];

/** The bass's pickups (the and of 2, the and of 4) for the record-based methods. */
const RECORD_BASS: { weight: number; value: [boolean, boolean] }[] = [
  { weight: 0.5, value: [false, false] },
  { weight: 0.3, value: [false, true] },
  { weight: 0.2, value: [true, false] },
];

/**
 * A bossa bar. Each two-bar cycle picks the guitar's figure (one per section through the chorus, another now and
 * then in a phrase's second half), whether a sparse piano lays out, and the hats' figure (around a home figure per
 * chorus). Each four-bar phrase moves the piano's register and level, the bass's level, and every eight bars the
 * guitar's hand on the neck. Each bar the levels get their touch and the bass picks its figure.
 */
export function bossaMoment(o: BossaMomentOptions) {
  return (run: Run) => {
    const { kit, music, straight, feel, state } = run;
    const sparse = feel?.comp === "sparse";
    const guitarBook = new GrooveBook<number>(kit.random, 0.5);
    const pick = (chorus: number, label: string, inPhrase: number) => {
      const { random } = kit;
      const home = guitarBook.grooveFor(chorus, label, (avoid) => weighted(o.guitar.map((f, k) => ({ weight: k === o.sparseGuitar ? 0 : f.weight, value: k })), random, avoid));
      return inPhrase >= 2 && random() < 0.15 ? weighted(o.guitar.map((f, k) => ({ weight: k === o.sparseGuitar ? 0 : f.weight, value: k })), random, home) : home;
    };
    const shapes = straight ? steadyBars(music) : shapeBars(music, kit.random, true);
    const hatHome = new Map<number, number>();
    let figure = 0;
    let hatFigure = 0;
    let layOut = false;
    let registerDrift = 0;
    let phraseDb = 0;
    let phraseSlope = 0;
    let phraseRegister = 0;
    let lastBassFigure: BassFigure = "both";
    let bassDb = 0;
    let guitarCenter = TOP_CENTER;
    const study = (o.method ?? "A") !== "A" && !straight;
    const together = o.method === "C";
    const withGuitar = !feel?.band || feel.band.includes("guitar");
    // Where each bar sits among the imagined soloists (study.ts; draws nothing).
    const places = (state.places = soloPlaces(music, shapes)) as SoloPlace[];
    let guitarFigure: GuitarFigure | null = null;
    const homeBook = new GrooveBook<GuitarFigure>(kit.random, 0.6);
    const homeFigure = (chorus: number, label: string) => homeBook.grooveFor(chorus, label, (avoid) => weighted(o.guitarC!.map((f) => ({ weight: f.weight, value: f })), kit.random, avoid));
    const bassBook = new GrooveBook<[boolean, boolean]>(kit.random, 0.6);
    // The jazz band (no guitar): each bar's bass figure, worked out a bar ahead so the and of 4 knows whether it ties over.
    const bassMode = o.jazzBass ?? o.jazz ?? "A";
    const pianoMode = o.jazzPiano ?? o.jazz ?? "A";
    const jazzBassOn = bassMode !== "A" && !straight && !withGuitar;
    const jazzPianoOn = pianoMode !== "A" && !straight && !withGuitar;
    const warrenBook = new GrooveBook<[number[], number[]]>(kit.random, 0.6);
    const tynerBook = new GrooveBook<[number[], number[]]>(kit.random, 0.6);
    const warren: number[][] = [];
    const warrenAt = (k: number): number[] => {
      while (warren.length <= k) {
        const j = warren.length;
        const b = music[j];
        const tied = !!warren[j - 1]?.includes(7);
        let fig: number[];
        if (!b || b.ref?.part !== "form") fig = [0, 4];
        else if (bassMode === "C") fig = warrenBook.grooveFor(b.chorus, b.label, (avoid) => weighted(WARREN_PAIRS, kit.random, avoid))[(b.ref.bar ?? j) % 2];
        else fig = weighted(WARREN_BARS.filter((f) => tied || f.value.includes(0)), kit.random);
        if (!tied && !fig.includes(0)) fig = [0, ...fig];
        // The bar before the ending or a non-form bar strikes the next downbeat fresh.
        if (music[j + 1]?.ref?.part !== "form") fig = fig.filter((x) => x !== 7);
        warren.push(fig);
      }
      return warren[k];
    };
    return (bar: TimelineBar, i: number): Moment => {
      const { random } = kit;
      const cycle = i % 2;
      const { intensity: lift, plan, shout, phraseEnd } = shapes[i];
      kit.drumLevel = drumGain(bar, plan);
      // Varied: the drums 4 dB down in the solos, so they don't grow into the lead with no soloist on top (the
      // maintainer, 2026-12-16; on Ipanema the solos had come within 1 to 2 dB of the bass, the record 7 to 10 under).
      if (!straight && o.soloTrim && (plan.role === "solo" || plan.role === "peak")) kit.drumLevel *= 10 ** (-o.soloTrim / 20);
      kit.clock.bar();
      const solo = plan.role === "solo" || plan.role === "peak";
      if (cycle === 0 && straight) {
        figure = bar.ref?.part === "intro" ? o.sparseGuitar : 0;
        hatFigure = 0;
      } else if (cycle === 0) {
        figure = bar.ref?.part === "intro" ? o.sparseGuitar : pick(bar.chorus, bar.label, (bar.ref?.bar ?? i) % 4);
        layOut = sparse && !solo && random() < 0.65;
        // Jobim behind the sax as sparse as in the heads (B, C): about one cycle in three laid out.
        if (study && withGuitar && solo) layOut = random() < 0.35;
        if (study && bar.ref?.part !== "intro") {
          const section8 = (bar.ref?.bar ?? i) % 8;
          if (!together) guitarFigure = weighted(o.guitarB!.map((f) => ({ weight: f.weight, value: f })), random);
          else {
            guitarFigure = section8 === 6 && random() < 0.6 ? weighted(o.guitarTurn!.map((f) => ({ weight: f.weight, value: f })), random) : homeFigure(bar.chorus, bar.label);
          }
        } else guitarFigure = null;
        if (!hatHome.has(bar.chorus)) hatHome.set(bar.chorus, weighted(o.hats.map((f, k) => ({ weight: k === 0 ? 0.45 : f.weight, value: k })), random));
        const home = hatHome.get(bar.chorus)!;
        hatFigure = bar.ref?.part === "intro" ? 0 : random() < 0.38 ? home : weighted(o.hats.map((f, k) => ({ weight: f.weight, value: k })), random, hatFigure === home ? home : hatFigure);
      }
      const inPhrase = (bar.ref?.bar ?? i) % 4;
      if (!straight && inPhrase === 0) {
        if ((bar.ref?.bar ?? 0) % 8 === 0)
          registerDrift = weighted([{ weight: 0.3, value: -3 }, { weight: 0.5, value: -2 }, { weight: 1, value: -1 }, { weight: 1.3, value: 0 }, { weight: 1, value: 1 }, { weight: 0.6, value: 2 }, { weight: 0.4, value: 3 }, { weight: 0.25, value: 4 }], random, registerDrift);
        phraseDb = gauss(random) * 2;
        phraseSlope = weighted([{ weight: 0.4, value: 0 }, { weight: 0.35, value: 1.4 }, { weight: 0.25, value: -1.4 }], random);
        phraseRegister = Math.max(-2, Math.min(2, Math.round(phraseDb / 1.5 + phraseSlope / 1.4)));
        bassDb = gauss(random) * 1.2;
        if ((bar.ref?.bar ?? 0) % 8 === 0) {
          const center = TOP_CENTER + weighted([{ weight: 0.5, value: -3 }, { weight: 1, value: -1 }, { weight: 1.2, value: 0 }, { weight: 1, value: 2 }, { weight: 0.5, value: 4 }], random) + (bar.contrast || plan.role === "peak" ? 2 : 0);
          const top = Math.min(68, center);
          if (Math.abs(top - guitarCenter) >= 2) state.guitar = null;
          guitarCenter = top;
        }
      }
      const shift = straight ? 0 : Math.max(-3, Math.min(7, plan.register + registerDrift + phraseRegister));
      const pianoGain = straight ? 1 : 10 ** ((phraseDb + phraseSlope * (inPhrase - 1.5) + gauss(random) * 1.1) / 20);
      const guitarGain = straight ? 1 : 10 ** ((phraseDb + phraseSlope * (inPhrase - 1.5) + gauss(random) * 0.7) / 20);
      const bassGain = straight ? 1 : 10 ** ((bassDb + 0.5 * phraseSlope * (inPhrase - 1.5) + gauss(random) * 0.9) / 20);
      const intro = bar.ref?.part === "intro";
      const varyBass = !straight && !intro && random() < (solo ? 0.48 : 0.38) + (inPhrase === 3 ? 0.1 : 0);
      lastBassFigure = varyBass ? weighted(o.bassVariations, random, lastBassFigure) : "both";
      let bassFigure = o.bass[lastBassFigure];
      let recordBass = false;
      let bassLevel = bassGain;
      if (study && !intro) {
        // Tommy Williams on Ipanema: half notes as home, the and of 2 in a quarter of bars and the and of 4 in a third,
        // each on its own (B); C keeps one figure through a section and adds the and of 4 at a phrase's end.
        const pickups: [boolean, boolean] = together
          ? [...bassBook.grooveFor(bar.chorus, bar.label, (avoid) => weighted(RECORD_BASS, random, avoid))]
          : [random() < 0.26, random() < 0.33];
        if (together && inPhrase === 3) pickups[1] = true;
        bassFigure = { pickups, strike3: true };
        recordBass = true;
        // The bass grows about 5 dB through the first chorus on the record, then holds: here 3 dB.
        const place = places[i];
        if (plan.role === "head" && bar.chorus <= 1) bassLevel *= 10 ** ((-3 + 3 * place.frac) / 20);
        if (together) bassLevel *= 10 ** ((0.25 * soloDb(place) + 0.4 * breath(run.seed, i, inPhrase)) / 20);
      }
      let jazzBass: number[] | null = null;
      let jazzNext: number[] | null = null;
      let jazzPiano: number[] | null = null;
      if (jazzBassOn && !intro) {
        jazzBass = warrenAt(i);
        jazzNext = warrenAt(i + 1);
      }
      if (jazzPianoOn && !intro) {
        if (bar.ref?.part === "form")
          jazzPiano = pianoMode === "C"
            ? tynerBook.grooveFor(bar.chorus, bar.label, (avoid) => weighted(TYNER_PAIRS, random, avoid))[(bar.ref.bar ?? i) % 2]
            : weighted(TYNER_BARS, random);
      }
      // Behind a soloist the bass and guitar give room (Varied only).
      let room = 1;
      if (!straight && o.backOff && places[i].solo) {
        const place = places[i];
        const depth = o.backOff * (place.chorus === 0 ? Math.min(1, (place.inChorus + 1) / 2) : 1);
        room = 10 ** (-depth / 20);
      }
      return {
        jazzBass, jazzNext, jazzPiano,
        bar, i, t: bar.startBeat, next: music[i + 1], prev: music[i - 1], lift, plan, inPhrase, phraseEnd, shout, solo, sw: 0.5,
        cycle, figure, guitarFigure, hatFigure, layOut, shift, pianoGain, guitarGain: guitarGain * room, bassGain: bassLevel * room, room, soloDrums: 1.05 * 10 ** (-(o.soloTrim ?? 0) / 20), bassFigure, recordBass, guitarCenter, place: places[i],
        range: shifted(PIANO_RANGE, shift), barBass: [] as NoteEvent[], bassMains: [null, null] as (NoteEvent | null)[],
      };
    };
  };
}

/** A bar's bass notes also count as sounding under the comping (`Moment.barBass`). */
const bassPlay = (events: NoteEvent[], m: Moment) => (e: NoteEvent) => {
  events.push(e);
  (m.barBass as NoteEvent[]).push(e);
};

/**
 * The bass: the line's main notes on 1 and 3 (`bassLine`), each anticipated an eighth early, as the bar's figure
 * plays them (a tied and of 2, an open and of 4, half notes). In the solos, now and then a half step into a new
 * chord, and a chord tone on 2 or 4 between the hits (busier, nearer a walk). Tells the guitar's thumb its notes on
 * 1 and 3 (`bassMains`).
 */
export function bossaBass(): Part {
  return ({ kit, music, straight }) => {
    const { events, human, clock, random } = kit;
    const line = bassLine(music);
    return (m) => {
      const { bar, t, next, i, lift, solo } = m;
      const play = bassPlay(events, m);
      const bassFigure = m.bassFigure as BassFigures[BassFigure];
      const bassGain = m.bassGain as number;
      const bassMains = m.bassMains as (NoteEvent | null)[];
      const intro = bar.ref?.part === "intro";
      const mains = line[i];
      const nextMains = next ? line[i + 1] : [null, null];
      const jazzBass = m.jazzBass as number[] | null;
      if (jazzBass && mains[0] !== null) {
        // Warren's bar: beat 1 and 3 the line's notes, beat 2 the root again, the and of 2 a half step into 3 (or 3's
        // note early, tied), the and of 3 its note again, beat 4 a half step into the next bar (or 3's note before the
        // and of 4), the and of 4 the next bar's note early, held over the barline when the next bar skips beat 1.
        const root = mains[0];
        const third = mains[1] ?? root;
        const nextRoot = nextMains[0] ?? root;
        const nextSkips1 = !((m.jazzNext as number[] | null) ?? [0]).includes(0);
        const fits = (n: number) => n >= BASS_LOW && n <= BASS_HIGH;
        const toward = (target: number, from: number) => (target === from || !fits(target + (target > from ? -1 : 1)) ? target : target + (target > from ? -1 : 1));
        jazzBass.forEach((slot, k) => {
          const after = jazzBass[k + 1];
          const note =
            slot === 0 ? root : slot === 2 ? root : slot === 3 ? (jazzBass.includes(4) ? toward(third, root) : third) : slot === 4 || slot === 5 ? third
            : slot === 6 ? (jazzBass.includes(7) ? third : toward(nextRoot, third)) : slot === 7 ? nextRoot : root;
          const long = (slot === 7 && nextSkips1) || (slot === 3 && !jazzBass.includes(4));
          const gap = ((after ?? 8) - slot) / 2;
          const duration = slot === 7 ? (nextSkips1 ? 1.4 : 0.45) : long ? Math.min(1.4, gap + 0.4) : Math.max(0.3, Math.min(1.85, gap - 0.05));
          const strong = slot === 0 || slot === 4 || long;
          const event: NoteEvent = { track: "bass", time: t + slot / 2 + clock.at("bass"), duration, velocity: human((strong ? 0.85 : 0.68) * (0.94 + 0.06 * lift) * bassGain, 0.1), notes: [note] };
          play(event);
          if (slot === 0) bassMains[0] = event;
          if (slot === 4) bassMains[1] = event;
        });
        return;
      }
      const pickups = [mains[1], nextMains[0] ?? mains[0]];
      for (let half = 0; half < 2; half++) {
        const main = mains[half];
        const struck = half === 0 || bassFigure.strike3;
        const pickup = bassFigure.pickups[half] ? pickups[half] : null;
        const mainEvent: NoteEvent | null =
          main === null || !struck ? null : { track: "bass", time: t + half * 2 + clock.at("bass"), duration: pickup === null && (half === 0 || (m.recordBass && !m.push)) ? 1.85 : 1.4, velocity: human(0.85 * (0.94 + 0.06 * lift) * bassGain, 0.1), notes: [main] };
        if (mainEvent) play(mainEvent);
        bassMains[half] = mainEvent;
        if (pickup === null) continue;
        const newChord = half === 1 && nextMains[0] !== null && nextMains[0] !== mains[0];
        let into = pickup;
        if (m.recordBass && main !== null) {
          // The record's pickups: the root again on the and of 2, or a half step into beat 3; on the and of 4 the
          // half step into the next bar's note, or beat 3's note again. Rarely the next note early.
          const target = half === 0 ? (mains[1] ?? main) : (nextMains[0] ?? mains[0] ?? main);
          const approach = target + (target > main ? -1 : 1);
          const fits = (n: number) => n >= BASS_LOW && n <= BASS_HIGH;
          into = random() < (half === 0 ? 0.4 : 0.5) && target !== main && fits(approach) ? approach : main;
          const pickupEvent: NoteEvent = { track: "bass", time: t + half * 2 + 1.5 + clock.at("bass"), duration: 0.45, velocity: human(0.62 * (0.94 + 0.06 * lift) * bassGain, 0.1), notes: [into] };
          play(pickupEvent);
          continue;
        }
        if (newChord && solo && !straight && random() < 0.2) {
          const side = random() < 0.5 ? -1 : 1;
          const fits = (n: number) => n >= BASS_LOW && n <= BASS_HIGH && (main === null || Math.abs(n - main) <= LEAP);
          into = fits(pickup + side) ? pickup + side : fits(pickup - side) ? pickup - side : pickup;
        }
        const tied = half === 0 && !bassFigure.strike3;
        const pickupEvent: NoteEvent = { track: "bass", time: t + half * 2 + 1.5 + clock.at("bass"), duration: tied ? 1.85 : 0.45, velocity: human((tied ? 0.78 : 0.65) * (0.94 + 0.06 * lift) * bassGain, 0.1), notes: [into] };
        if (!straight && !intro && main !== null && mainEvent && random() < (solo ? (half ? 0.6 : 0.35) : half ? 0.3 : 0.15)) {
          const slot = chordAt(bar, half * 2 + 1)!.chord;
          const cost = (n: number) => Math.abs(n - main) + Math.abs(n - into) + (n === main ? 20 : 0);
          const between = [slot.bass, otherPc(slot, chordAfter(music, i, half * 2 + 1))].map((pc) => placeBass(pc, main, into, null, main)).reduce((a, b) => (cost(b) < cost(a) ? b : a));
          mainEvent.duration = 0.9;
          play({ track: "bass", time: t + half * 2 + 1 + clock.at("bass"), duration: 0.4, velocity: human(0.58 * (0.94 + 0.06 * lift) * bassGain, 0.1), notes: [between] });
        }
        play(pickupEvent);
      }
    };
  };
}

/**
 * Whether guitar and piano push the next bar's new chord to the and of 4 (and skip its downbeat), by the bar's place
 * in the phrase (`chances`, into a new phrase most). Tells the comping `push`, `pushTo` and `changesNext`.
 */
export function bossaPush(chances: number[], method?: Method): Part {
  return ({ kit, music, straight }) =>
    (m) => {
      const { bar, next, i, inPhrase } = m;
      const nextChord = next?.chords[0];
      const can = !!nextChord?.attack && !next?.final && nextChord.chord !== bar.chords.at(-1)?.chord && !straight;
      // C: a push only into a new phrase, so the comping's rhythm stays the same through the phrase.
      const push = method === "C" ? can && inPhrase === 3 : can && kit.random() < chances[inPhrase];
      m.push = push;
      m.pushTo = push ? chordAfter(music, i + 1, 0) : null;
      m.changesNext = !!nextChord?.attack && nextChord.chord !== bar.chords.at(-1)?.chord;
    };
}

/**
 * The guitar: the fingers play the cycle's figure (re-voiced at each hit, each chord ringing until the next, never
 * past a change), the thumb plays 1 and 3 on the bass's own note and instant (never anticipating; under a tied and
 * of 2 it lets 3 go too), and the pushed chord on the and of 4 rings into its bar. The first stroke on a new chord
 * is the strongest and repeats of it softer, as a player's hand falls on a new shape and then keeps time.
 */
export function bossaGuitar(o: { figures: GuitarFigure[] }): Part {
  return (run) => {
    const { kit, music, state, straight } = run;
    const { events, human, clock } = kit;
    const hand = handOf(run);
    const pluck = plucker(hand);
    const rings = ringsOf(run);
    void straight;
    /** The chord the fingers last played, for the accent on a new one. */
    let lastChord: string | null = null;
    const accent = (symbol: string) => {
      const fresh = symbol !== lastChord;
      lastChord = symbol;
      return fresh ? 1.12 : 0.86;
    };
    return (m) => {
      const { bar, t, next, i, lift } = m;
      const push = m.push as boolean;
      const pushTo = m.pushTo as ParsedChord | null;
      const changesNext = m.changesNext as boolean;
      const cycle = m.cycle as number;
      const guitarGain = m.guitarGain as number;
      const guitarCenter = m.guitarCenter as number;
      const bassFigure = m.bassFigure as BassFigures[BassFigure];
      const bassMains = m.bassMains as (NoteEvent | null)[];
      const barBass = m.barBass as NoteEvent[];
      const under = (beat: number, length: number) => bassUnder(barBass, t + beat - 0.05, t + beat + length);
      const nextChord = next?.chords[0];
      const onsets = bassOnsets(barBass, t);
      const changeAfter = (beat: number) => bar.chords.find((c) => c.attack && c.beat > beat + 0.01)?.beat ?? (push ? 3.5 : changesNext ? 4 : 4.5);
      const figureHits = ((m.guitarFigure as GuitarFigure | null) ?? o.figures[m.figure as number]).bars[cycle].filter(([beat]) => !(push && beat >= 3) && !(state.pushedIn && beat < 1));
      const plucked: [number, number[], NoteEvent][] = [];
      for (const [beat, , velocity] of figureHits) {
        const slot = chordAt(bar, beat);
        if (!slot) continue;
        const at = t + beat + clock.at("guitar");
        const guitar = guitarFingers(slot.chord, state.guitar, { next: chordAfter(music, i, beat), bass: under(beat, 0.5), center: guitarCenter });
        state.guitar = guitar;
        const event: NoteEvent = { track: "guitar", time: at, duration: 1, velocity: Math.min(1, human(velocity * 0.6 * lift * guitarGain * accent(slot.chord.symbol), 0.13)), notes: guitar, ...pluck(guitar) };
        events.push(event);
        rings.fingers.push({ event, until: t + changeAfter(beat) });
        plucked.push([beat, guitar, event]);
      }
      const thumbFrom = state.guitar;
      for (const beat of [0, 2]) {
        const slot = chordAt(bar, beat);
        if (!slot) continue;
        if (beat === 2 && !bassFigure.strike3) continue;
        const bassNote = bassStruck(onsets, beat, 0.1, null);
        const together = plucked.find(([b]) => Math.abs(b - beat) < 0.01);
        const sounding = together?.[1] ?? plucked.filter(([b]) => b < beat).at(-1)?.[1] ?? thumbFrom ?? guitarFingers(slot.chord, null, { next: chordAfter(music, i, beat) });
        const time = bassMains[beat / 2]?.time ?? together?.[2].time ?? t + beat + clock.at("guitar");
        const event: NoteEvent = { track: "guitar", time, duration: 1.4, velocity: Math.min(1, Math.max(0.05, 0.75 * lift * Math.sqrt(guitarGain) + (hand() - 0.5) * 0.08)), notes: [guitarThumb(slot.chord, sounding, bassNote)] };
        events.push(event);
        if (together) {
          const chord = together[2];
          const roll = pluck(chord.notes!, 0.008);
          chord.time = time;
          chord.offsets = roll.offsets;
        }
        rings.thumbs.push({ event, until: t + changeAfter(beat) });
      }
      if (push) {
        const guitar = guitarFingers(nextChord!.chord, state.guitar, { next: pushTo, bass: under(3.5, 1), center: guitarCenter });
        state.guitar = guitar;
        const event: NoteEvent = { track: "guitar", time: t + 3.5 + clock.at("guitar"), duration: 1, velocity: Math.min(1, human(0.52 * lift * guitarGain * accent(nextChord!.chord.symbol), 0.13)), notes: guitar, ...pluck(guitar) };
        events.push(event);
        rings.fingers.push({ event, until: t + 4 + (next?.chords.find((c) => c.attack && c.beat > 0.01)?.beat ?? 4.5) });
      }
    };
  };
}

/** The piano's notes for a hit: over the guitar when it plays (voice-led from the full shape kept in the state), else the open voicing. */
const pianoHitter = (run: Run) => {
  const { state, feel } = run;
  const withGuitar = !feel?.band || feel.band.includes("guitar");
  const rings = ringsOf(run);
  const guitarSounding = (from: number, to: number) =>
    rings.fingers.filter(({ event, until }) => event.time < to && Math.min(until, event.time + 2) > from + 0.02).flatMap(({ event }) => event.notes!);
  return (chord: ParsedChord, range: VoicingRange, next: ParsedChord | null, bass: number | null, from: number, to: number, shift: number): number[] => {
    if (!withGuitar) return (state.piano = voiceClear(chord, state.piano, range, next, bass));
    const { voicing, notes } = overGuitar(chord, state.piano, next, guitarSounding(from, to), shift);
    state.piano = voicing;
    return notes;
  };
};

export interface BossaPianoOptions {
  /** Two-bar grooves; the first is the straight feel's, the second (held) the intro's. */
  grooves: Groove[];
  /** Where a varied bar may add a hit. */
  adds: { slot: number; weight: number }[];
  method?: Method;
  /** B, C with a guitar: Jobim's few chords behind a soloist (beat 1, the and of 2), as sparse as in the heads. */
  sparse?: Groove[];
}

/** A groove's weight for the chorus: busier grooves when the band builds, sparser in the head. */
const forDensity = (f: Groove, density: number) => f.weight * density ** ((f.bars[0].length + f.bars[1].length - 4) * 2);
const inBeats = (hits: CompHit[]): Hit[] => hits.map(([slot, length, velocity]) => [slot / 2, length, velocity]);

/**
 * The piano: the section's two-bar groove, A B A B through the phrase, varied a little (comping.ts), every hit on
 * the chord sounding then and a hit added on a change the groove misses; small shapes above the guitar when it
 * plays; the push with the guitar. With sparse comping it lays out for most of the head.
 */
export function bossaPiano(o: BossaPianoOptions): Part {
  return (run) => {
    const { kit, music, state, straight, feel } = run;
    const { events, human, clock, random } = kit;
    const sparse = feel?.comp === "sparse";
    const book = new GrooveBook(random, 0.5);
    const sparseBook = new GrooveBook(random, 0.5);
    const pianoHit = pianoHitter(run);
    const study = (o.method ?? "A") !== "A" && !straight;
    const withGuitar = !feel?.band || feel.band.includes("guitar");
    return (m) => {
      const { bar, t, next, i, lift, solo, plan, inPhrase } = m;
      const push = m.push as boolean;
      const pushTo = m.pushTo as ParsedChord | null;
      const changesNext = m.changesNext as boolean;
      const layOut = m.layOut as boolean;
      const range = m.range as VoicingRange;
      const shift = m.shift as number;
      const pianoGain = m.pianoGain as number;
      const barBass = m.barBass as NoteEvent[];
      const under = (beat: number, length: number) => bassUnder(barBass, t + beat - 0.05, t + beat + length);
      const nextChord = next?.chords[0];
      const jobim = study && withGuitar && solo && !!o.sparse;
      const groove = straight
        ? o.grooves[bar.ref?.part === "intro" ? 1 : 0]
        : bar.ref?.part === "intro"
          ? o.grooves[1]
          : jobim
            ? sparseBook.grooveFor(bar.chorus, bar.label, (avoid) => weighted(o.sparse!.map((f) => ({ weight: f.weight, value: f })), random, avoid))
            : book.grooveFor(bar.chorus, bar.label, (avoid) => weighted(o.grooves.map((f) => ({ weight: forDensity(f, plan.density * (sparse ? 0.75 : 1)), value: f })), random, avoid));
      const settled = straight || jobim || plan.role === "head" || plan.role === "outhead" || plan.role === "intro";
      const chances = straight ? { first: 0, middle: 0, last: 0 } : settled ? { first: 0.04, middle: 0.12, last: 0.3 } : { first: 0.08, middle: 0.22, last: 0.4 };
      const jazzPiano = m.jazzPiano as number[] | null;
      // Tyner (the jazz band without a guitar): his bar's rhythm, short chords.
      const hits: Hit[] = jazzPiano ? jazzPiano.map((slot): Hit => [slot / 2, 0.5, slot === 0 ? 0.46 : 0.42]) : layOut ? [] : inBeats(grooveBar(groove, inPhrase, random, chances, { adds: o.adds, busier: plan.density * (sparse ? 0.85 : 1.1), length: 0.6, velocity: 0.42, last: 6 }));
      if (!layOut) for (const c of bar.chords) if (c.attack && c.beat > 0 && !hits.some(([b]) => Math.abs(b - c.beat) < 0.6)) hits.push([c.beat, Math.min(c.length, 0.9), 0.42]);
      hits.sort((a, b) => a[0] - b[0]);
      const share = solo ? 0.82 : 0.9;
      hits.forEach(([beat, length, velocity], h) => {
        if (push && beat >= 3) return;
        if (state.pushedIn && beat < 1) return;
        const slot = chordAt(bar, beat);
        if (!slot) return;
        const until = bar.chords.find((c) => c.beat > beat + 0.01)?.beat ?? (push ? 3.5 : changesNext ? 4 : 4.5);
        const gap = (hits[h + 1]?.[0] ?? 4.25) - beat;
        const duration = Math.max(0.4, Math.min(holdLength(length, gap, share), until - beat - 0.08));
        const notes = pianoHit(slot.chord, range, chordAfter(music, i, beat), under(beat, duration), t + beat, t + beat + duration, shift);
        events.push({ track: "piano", time: t + beat + clock.at("piano"), duration, velocity: human(velocity * lift * pianoGain, 0.12), notes, ...pianoTouch(notes, random, !straight && duration >= 2 && random() < 0.3), ...(duration < 1.2 ? { release: DAMPER } : {}) });
      });
      if (push && !layOut) {
        const notes = pianoHit(nextChord!.chord, range, pushTo, under(3.5, 1.4), t + 3.5, t + 4.9, shift);
        events.push({ track: "piano", time: t + 3.5 + clock.at("piano"), duration: 1.4, velocity: human(0.44 * lift * pianoGain, 0.12), notes, ...pianoTouch(notes, random) });
      }
      state.pushedIn = push;
    };
  };
}

export interface BossaDrumsOptions {
  /** The plain hi-hat figure (velocity per eighth), also the ride's. */
  hat: number[];
  hats: HatFigure[];
  /** Added to the hats' offbeat eighths. */
  ands: number;
  /** The kick with the bass's attacks. */
  kick: { beat: number; velocity: number }[];
  /** The cross-stick's beats. */
  rim: number[];
  /** A shaker on every sixteenth, velocity per sixteenth of the bar (a samba's ganzá); none unless given. */
  shaker?: number[];
  method?: Method;
  /** The jazz band without a guitar (Blue Bossa, 1963): the cymbal's 1 2 &2 3 4 &4, the out-head kept up. */
  jazz?: Method;
  /** The out-head as strong as the solos, with or without a guitar (Ipanema and Blue Bossa both end loudest). */
  outheadUp?: boolean;
  /** Varied, with a guitar: the out-head back at the first head's level instead (So Danco Samba, 1964: up about 5 dB into Getz's solo, down again for the end). */
  outheadSettle?: boolean;
  /** The cross-stick's velocity (0.5 unless given). */
  rimLevel?: number;
}

/**
 * The drums' level for the record-based methods, in dB, after Milton Banana on Ipanema (1964): barely there in the
 * first head and growing through it, low as each soloist starts and building through the solo, the out-head as
 * strong as the solos' end (the record's arc is about 28 dB; this is about 10, as half the swing record's arc was
 * what sounded right without a real soloist). C adds the band's breath by phrase.
 */
function bossaDrumDb(place: SoloPlace, role: string, chorus: number, together: boolean, seed: number, i: number, inPhrase: number): number {
  const base =
    role === "intro" ? -6
    : role === "head" ? (chorus <= 1 ? -7 + 3 * place.frac : -4 + 2 * place.frac)
    : role === "outhead" ? 1 + place.frac
    : place.solo ? 0.5 * soloDb(place, together) + 1.5 * place.frac
    : 0;
  return base + (together ? 0.4 * breath(seed, i, inPhrase) : 0);
}

/**
 * Light drums: straight hi-hat eighths in the cycle's figure (the ride in the bridge from the second chorus and
 * through the peak), a drummer's small moves in some bars, the kick with the bass, the cross-stick on 2 and 4 (with
 * sparse comping only in the solos), a soft crash into sections, short fills at section ends and the form's end.
 */
export function bossaDrums(o: BossaDrumsOptions): Part {
  return ({ kit, straight, feel, seed }) => {
    const { events, drum, random } = kit;
    const sparse = feel?.comp === "sparse";
    const study = (o.method ?? "A") !== "A" && !straight;
    const together = o.method === "C";
    const jazz = (o.jazz ?? "A") !== "A" && !straight && !(!feel?.band || feel.band.includes("guitar"));
    return (m) => {
      const { bar, t, next, prev, i, lift, solo, plan, shout, phraseEnd, inPhrase } = m;
      // The out-head as strong as the solos (both records' loudest part).
      if ((jazz || (o.outheadUp && !straight)) && plan.role === "outhead") kit.drumLevel = Math.max(kit.drumLevel, (m.soloDrums as number | undefined) ?? 1.05);
      // As loud as the first head: its plan is 4 dB under the solos, and the out-head's fuller hats and ride take 4 dB more to match.
      if (o.outheadSettle && !straight && !jazz && plan.role === "outhead") kit.drumLevel = Math.min(kit.drumLevel, 10 ** (-8 / 20));
      const head = plan.role === "head" || plan.role === "outhead" || plan.role === "intro";
      if (study && bar.ref?.part !== "ending" && !bar.tonic) kit.drumLevel = 10 ** (bossaDrumDb(m.place as SoloPlace, plan.role, bar.chorus, together, seed, i, inPhrase) / 20);
      const cycle = m.cycle as number;
      const hatFigure = m.hatFigure as number;
      const bassGain = m.bassGain as number;
      const barBass = m.barBass as NoteEvent[];
      const fillChance = shout ? 0.9 : plan.role === "peak" ? 0.8 : solo ? 0.6 : 0.5;
      const fill = marksSection(bar, next) && !next?.final && (isFormEnd(bar, next) || (!straight && random() < fillChance));
      const bigFill = isFormEnd(bar, next) && !!next;
      const hatEnd = bigFill ? 6 : fill ? 7 : 8;
      const ride = !straight && ((bar.contrast && bar.chorus >= 2) || plan.role === "peak");
      // C: plain eighths, the figure changing only at a phrase's end, as the record's hats barely change in a section.
      const plain = together && study && !phraseEnd;
      // Jazz: La Roca's cymbal, 1 2 &2 3 4 &4, the and of 1 in about 40% of bars and the and of 3 in 60% (B), or left
      // out except at a phrase's end (C).
      const cymbal = jazz
        ? o.hat.map((v, e) => (e === 1 ? (o.jazz === "C" ? (phraseEnd ? v : 0) : random() < 0.4 ? v : 0) : e === 5 ? (o.jazz === "C" ? (phraseEnd ? v : 0) : random() < 0.6 ? v : 0) : v))
        : null;
      const hats = cymbal ?? (ride ? o.hat : plain ? o.hat : o.hats[hatFigure].bars[cycle]);
      const hatLevel = (plan.role === "head" && !(study && bar.chorus > 1)) || (plan.role === "outhead" && !study) || plan.role === "intro" ? 0.94 : 1;
      for (let e = 0; e < hatEnd; e++) if (hats[e] > 0) drum(t + e * 0.5, ride ? "ride" : "hat", (hats[e] + (e % 2 ? o.ands : 0)) * lift * hatLevel * (ride ? 0.62 : 1), 0.22);
      // The heads on brushes (B, C): soft eighths on the snare under the hats, as on the vocal choruses.
      // The out-head is the record's loudest part, eighths on the snare well up.
      const brushUp = plan.role === "outhead" ? 1.6 : 1;
      if (study && head && !ride) for (let e = 0; e < hatEnd; e++) drum(t + e * 0.5, "brushTap", (e % 2 ? 0.17 : 0.22) * brushUp * lift, 0.18);
      if (!ride && !plain && !jazz) for (const [beat, velocity] of o.hats[hatFigure].extra?.[cycle] ?? []) if (beat < hatEnd / 2) drum(t + beat, "hat", velocity * lift * hatLevel, 0.1);
      for (let move = 0; move < 2 && !ride && !straight && !plain && !jazz && hatEnd === 8 && random() < (move ? 0.25 : solo ? 0.55 : 0.42); move++) {
        if (random() < 0.5) {
          const gone = weighted([{ weight: 1, value: 1 }, { weight: 1, value: 5 }, { weight: 0.6, value: 3 }, { weight: 0.4, value: 7 }], random);
          const k = events.findIndex((e) => e.drum === "hat" && Math.abs(e.time - (t + gone * 0.5)) < 0.12);
          if (k >= 0) events.splice(k, 1);
        } else drum(t + weighted([{ weight: 1, value: 1.75 }, { weight: 1, value: 3.75 }, { weight: 0.6, value: 0.75 }, { weight: 0.6, value: 2.75 }], random), "hat", 0.24 * lift * hatLevel, 0.1);
      }
      if (ride) [1, 3].forEach((b) => drum(t + b, "pedal", 0.4));
      const kickAt = (beat: number) => barBass.some((e) => Math.abs(e.time - (t + beat)) < 0.1 && e.duration > 0.42);
      // B, C: little kick in the heads (almost none in the first), as under the record's voices.
      const kickLevel = study && head && plan.role !== "outhead" ? (plan.role === "head" && bar.chorus <= 1 ? 0.35 : 0.65) : 1;
      for (const k of o.kick) if (!(bigFill && k.beat >= 3) && kickAt(k.beat)) drum(t + k.beat, "kick", k.velocity * lift * Math.sqrt(bassGain / ((m.room as number | undefined) ?? 1)) * kickLevel);
      // B, C keep the cross-stick into the out-head, so it stays as strong as the solos (the record's loudest part).
      if (!sparse || solo || ((study || jazz || (o.outheadUp && !straight)) && plan.role === "outhead")) for (const beat of o.rim) if (beat < (bigFill ? 3 : fill ? 3.5 : 4)) drum(t + beat, "rim", (straight ? 0.5 : (o.rimLevel ?? 0.5)) * lift);
      if (o.shaker) o.shaker.forEach((v, k) => v && k / 4 < hatEnd / 2 && drum(t + k / 4, "shaker", v * lift * hatLevel, 0.08));
      if (i > 0 && prev && marksSection(prev, bar) && (isFormEnd(prev, bar) || (!straight && random() < (solo ? 0.5 : 0.35)))) drum(t, "crash", isFormEnd(prev, bar) ? 0.6 : 0.46, 0.05);
      if (bigFill) {
        const sounds: DrumSound[] = straight || random() < 0.5 ? ["snare", "snare", "tomHigh", "tomLow"] : ["rim", "snare", "snare", "tomLow"];
        sounds.forEach((sd, k) => drum(t + 3 + k * 0.25, sd, 0.28 + k * 0.05));
      } else if (fill) {
        const r = random();
        if (r < 0.4) drum(t + 3.5, "snare", 0.24);
        else if (r < 0.8) [3.5, 3.75].forEach((b, k) => drum(t + b, "snare", 0.22 + k * 0.06));
        else [3, 3.5, 3.75].forEach((b, k) => drum(t + b, k ? "snare" : "rim", 0.24 + k * 0.04));
      } else if (!straight && phraseEnd && solo && random() < 0.3) {
        drum(t + 3.5, "snare", 0.18);
      }
    };
  };
}

/** The last bar: each chord on its beat, guitar and piano together, the last held like a fermata with a crash. */
export function bossaEnding(): Part {
  return (run) => {
    const { kit, music, state, feel } = run;
    const { events, random, drum } = kit;
    const line = bassLine(music);
    const pluck = plucker(handOf(run));
    const withGuitar = !feel?.band || feel.band.includes("guitar");
    return (m) => {
      const { bar, t, i } = m;
      const play = bassPlay(events, m);
      const notes = line[i];
      bar.chords.forEach((c, k) => {
        const last = k === bar.chords.length - 1;
        const length = last ? 4 : c.length;
        const bassLength = last ? 3.5 : c.length - 0.1;
        const n = notes[k] ?? placeBass(c.chord.bass, BASS_HOME);
        play({ track: "bass", time: t + c.beat, duration: bassLength, velocity: last ? 0.85 : 0.8, notes: [n] });
        const after = last ? null : bar.chords[k + 1].chord;
        const guitar = guitarFingers(c.chord, state.guitar, { next: after, bass: n });
        state.guitar = guitar;
        const chordNotes = withGuitar ? overGuitar(c.chord, state.piano, after, guitar).notes : (state.piano = voiceClear(c.chord, state.piano, PIANO_RANGE, after, n));
        events.push({ track: "piano", time: t + c.beat, duration: last ? length : length - 0.1, velocity: last ? 0.5 : 0.46, notes: chordNotes, ...pianoTouch(chordNotes, random, true) });
        events.push({ track: "guitar", time: t + c.beat + 0.02, duration: last ? length : length - 0.1, velocity: last ? 0.6 : 0.55, notes: guitar, ...pluck(guitar) });
        drum(t + c.beat, "kick", last ? 0.8 : 0.6);
        if (last) drum(t + c.beat, "crash", 0.55, 0);
      });
    };
  };
}

/**
 * The guitar's notes ring as a guitarist's do: a chord until just before the next one (a string plucked again
 * stops first), at most two beats and never past its chord; the thumb until the next thumb note. Then sorted.
 */
export function ringGuitar(run: Run): NoteEvent[] {
  const rings = ringsOf(run);
  // A guitar's strings sound into the next stroke and die away under it, never stopping before it: a chord played
  // again rings up to the new stroke and fades over `linger` seconds beneath it; at a chord change the fingers leave
  // the old shape as the new one sounds, a quicker fade; a long hold dies away on its own.
  const ring = (list: { event: NoteEvent; until: number }[], most: number, linger: number) =>
    list.forEach(({ event, until }, k) => {
      const toNext = (list[k + 1]?.event.time ?? Infinity) - event.time;
      const toChange = until - event.time;
      if (toNext <= Math.min(toChange, most)) [event.duration, event.release] = [Math.max(0.3, toNext + 0.03), linger];
      else if (toChange < most) [event.duration, event.release] = [Math.max(0.3, toChange + 0.02), 0.16];
      else [event.duration, event.release] = [most, linger];
    });
  ring(rings.fingers.sort((a, b) => a.event.time - b.event.time), 2, 0.35);
  ring(rings.thumbs, 1.4, 0.3);
  return run.kit.events.sort((a, b) => a.time - b.time);
}
