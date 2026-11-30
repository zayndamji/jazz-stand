import { Interval, Note } from "tonal";
import { parseBar, parseChord, type ParsedChord } from "../chart/chords";
import type { Chart, Section } from "../chart/types";
import type { NoteEvent } from "../styles/types";
import type { BarRef, TimelineBar } from "./timeline";

/** Whether the guide-tone line is off, printed under the chords, or printed and played by the band's piano. */
export type GuideMode = "off" | "shown" | "played";
export const GUIDE_MODES: GuideMode[] = ["off", "shown", "played"];
export const GUIDE_LABELS: Record<GuideMode, string> = { off: "Off", shown: "Shown", played: "Shown and played" };

/** The chord tone a guide tone is: its 3rd or 7th, or what stands in for them (a sus chord's 4th, a 6 chord's 6th). */
export type GuideRole = "3rd" | "7th" | "4th" | "6th" | "5th" | "root";

export interface GuideTone {
  /** tonal's interval above the root ("3M", "7m"), so the note is spelled from the chord as printed. */
  interval: string;
  role: GuideRole;
  /** The note in concert pitch, in the chart's own key. */
  midi: number;
}

/** Where the line sits when played: D4 to E5, over the comping, which steps under it as under a melody. */
export const GUIDE_LOW = 62;
export const GUIDE_HIGH = 76;
/** The note the line starts nearest to (G4). */
const GUIDE_START = 67;

/** A chord slot on the chart: "form1.3:0" is the first chord of the fourth bar of the second form section. */
export const slotKey = (ref: BarRef, chord: number) => `${ref.part}${ref.section}.${ref.bar}:${chord}`;

/** A chord's two guide tones: its 3rd (a sus chord's 4th, else the 5th) and its 7th (a 6 chord's 6th, a triad's root). */
export function guideIntervals(c: ParsedChord): { interval: string; role: GuideRole }[] {
  const find = (names: string[]) => c.intervalNames.find((n) => names.includes(n));
  const third = find(["3M", "3m"]);
  const fourth = find(["4P", "11P"]);
  const seventh = find(["7m", "7M", "7d"]);
  const sixth = find(["6M", "13M"]);
  const fifth = find(["5P", "5d", "5A"]);
  const upper = third ? { interval: third, role: "3rd" as const } : fourth ? { interval: "4P", role: "4th" as const } : { interval: fifth ?? "5P", role: "5th" as const };
  // A triad's root stands in for the 7th, so a dominant's 3rd rises a half step into a tonic triad as into its 7th chord.
  const lower = seventh ? { interval: seventh, role: "7th" as const } : sixth ? { interval: sixth, role: "6th" as const } : { interval: "1P", role: "root" as const };
  return [upper, lower];
}

/**
 * The guide tone of a chord after `prev` (a MIDI note, or null to start the line): whichever of its two guide tones
 * lies nearest in D4 to E5, so the line holds a common tone or moves by a step (the 7th of Dm7 falls a half step to
 * the 3rd of G7). A tie goes to the lower note, as guide-tone lines tend to fall.
 */
export function nextGuide(c: ParsedChord, prev: number | null): GuideTone {
  const from = prev ?? GUIDE_START;
  let best: GuideTone | null = null;
  for (const { interval, role } of guideIntervals(c)) {
    const pc = (c.root + (Interval.semitones(interval) ?? 0)) % 12;
    for (let midi = GUIDE_LOW; midi <= GUIDE_HIGH; midi++) {
      if (midi % 12 !== pc) continue;
      const d = Math.abs(midi - from);
      const bestD = best ? Math.abs(best.midi - from) : Infinity;
      if (d < bestD || (d === bestD && best && midi < best.midi)) best = { interval, role, midi };
    }
  }
  return best!;
}

/**
 * The line through a chart, one guide tone per chord, in the chart's order (intro, form, ending), each voice-led from
 * the one before. Keyed by `slotKey`; repeat bars ("%") hold the chord before and get none. The chart and the lead
 * sheet print these and the piano plays them, so what is seen is what is heard.
 */
export function chartGuide(chart: Chart): Map<string, GuideTone> {
  const line = new Map<string, GuideTone>();
  let prev: number | null = null;
  const walk = (part: BarRef["part"], section: number, s: Section) =>
    s.bars.forEach((text, bar) => {
      parseBar(text, chart.beatsPerBar).chords.forEach((slot, k) => {
        let chord: ParsedChord;
        try {
          chord = parseChord(slot.symbol);
        } catch {
          return;
        }
        const tone = nextGuide(chord, prev);
        line.set(slotKey({ part, section, bar }, k), tone);
        prev = tone.midi;
      });
    });
  if (chart.intro) walk("intro", 0, chart.intro);
  chart.form.forEach((s, i) => walk("form", i, s));
  chart.ending?.forEach((s, i) => walk("ending", i, s));
  return line;
}

/** Velocity of the played line: under the melody's, clear over the comping. */
const GUIDE_VELOCITY = 0.55;
/** Beats left between one guide tone and the next, so each is heard as a new note. */
const GUIDE_GAP = 0.06;

/**
 * The guide-tone line as notes on the "guide" track: each chord's guide tone (from `chartGuide`, moved into the bar's
 * key) held until the next chord, through repeat bars. The held tonic that ends a song without an ending takes the
 * guide tone nearest the last. Nothing in the count-in, a break or the drums' turns of a trade, where the band is out.
 */
export function guideEvents(bars: TimelineBar[], line: Map<string, GuideTone>, beatsPerBar: number): NoteEvent[] {
  const silent = (b: TimelineBar) => b.countIn || !b.ref || !!b.rest || b.trade === "drums" || b.trade === "out";
  const starts: { time: number; midi: number; bar: number }[] = [];
  let prev: number | null = null;
  bars.forEach((bar, i) => {
    if (silent(bar)) return;
    let k = 0;
    for (const c of bar.chords) {
      if (!c.attack) continue;
      const tone = bar.tonic ? undefined : line.get(slotKey(bar.ref!, k));
      k++;
      const midi = tone ? tone.midi + bar.transpose : nextGuide(c.chord, prev).midi;
      starts.push({ time: bar.startBeat + c.beat, midi, bar: i });
      prev = midi;
    }
  });
  // Each note holds until the next guide tone, or until the band stops (a silent bar or the end).
  const stops = bars.filter(silent).map((b) => b.startBeat);
  const last = bars.at(-1);
  const end = last ? last.startBeat + (last.beats ?? beatsPerBar) : 0;
  return starts.map((s, i) => {
    const next = starts[i + 1]?.time ?? end;
    const stop = Math.min(next, stops.find((t) => t > s.time) ?? Infinity);
    return { track: "guide", time: s.time, duration: Math.max(0.25, stop - s.time - GUIDE_GAP), velocity: GUIDE_VELOCITY, notes: [s.midi] };
  });
}

/** A guide tone as printed: its note spelled from the chord as written for the player, and which chord tone it is. */
export interface GuideLabel {
  name: string;
  role: GuideRole;
}

const pretty = (n: string) => n.replace(/##/g, "𝄪").replace(/#/g, "♯").replace(/b/g, "♭");

/** The label for a guide tone under a chord printed as `symbol` (already transposed for the key and instrument). */
export function guideLabel(symbol: string, tone: GuideTone): GuideLabel {
  const root = symbol.match(/^[A-G][#b]?/)?.[0] ?? "C";
  return { name: pretty(Note.transpose(root, tone.interval)), role: tone.role };
}
