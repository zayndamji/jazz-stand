import { barLength, isMinorKey, keyPitchClass, spellingPc } from "../chart/chords";
import type { Chart } from "../chart/types";
import { STYLES } from "../styles";
import type { Feel, NoteEvent, Style, Track, Variation } from "../styles/types";
import { chartGuide, guideEvents } from "./guide";
import { fitUnderMelody, melodyEvents, melodySwing, type MelodyMode, type MelodyNote } from "./melody";
import { inSpan, partEvents, performanceEvents, recordParts, restsIn, type Performance } from "./performance";
import { applyTrading, markTrading, type TradeMode } from "./trading";
import { barAtBeat, barBeats, buildTimeline, keyCycle, loopedChoruses, playOrder, rangeOrder, sameRef, sectionOrder, tonicItem, type BarRange, type BarRef, type PlayItem, type TimelineBar } from "./timeline";
import { defaultTwoFeel } from "../chart/twoFeel";

export type Repeat = number | "loop";

/** Which beats the metronome clicks: every beat, the backbeats (2 and 4, or 2 and 3 in 3/4; in 5/4 the 3+2 groups, 1 and 4), or only beat 1. */
export type ClickMode = "every" | "two-four" | "one";
export const CLICK_MODES: ClickMode[] = ["every", "two-four", "one"];

/** Whether the metronome clicks on a beat of the bar (from 0). The count-in always clicks every beat. */
export const clicksOn = (mode: ClickMode, beat: number, beatsPerBar = 4) =>
  mode === "every" ? true : mode === "two-four" ? (beatsPerBar === 3 ? beat >= 1 : beatsPerBar === 5 ? beat === 0 || beat === 3 : beat % 2 === 1) : beat === 0;

/** The click setting's name in the menu: the backbeats are 2 and 4 in 4/4, 2 and 3 in 3/4, 1 and 4 in 5/4. */
export const clickLabel = (mode: ClickMode, beatsPerBar = 4) =>
  mode === "every" ? "Every beat" : mode === "one" ? "Beat 1 only" : beatsPerBar === 3 ? "2 and 3" : beatsPerBar === 5 ? "1 and 4" : "2 and 4";

/** Whether a count-in click sounds. With two bars the first is a bar of half notes in 4/4 ("1 . 2 . | 1 2 3 4"); in 3/4 it is one pulse ("1 . . | 1 2 3", a dotted half), which is how a drummer counts a waltz in; in 5/4 it clicks the groups, 1 and 4. */
const countInClick = (beatsPerBar: number, bar: number, bars: number, beat: number) =>
  !(bar === 0 && bars > 1 && (beatsPerBar === 3 ? beat > 0 : beatsPerBar === 5 ? beat !== 0 && beat !== 3 : beat % 2 === 1));

export interface PlaybackOptions {
  /** Times through the form, or "loop" to repeat it until stopped. */
  choruses: Repeat;
  /** Count in two bars when true; `countInBars` says how many exactly. */
  countIn: boolean;
  /** Bars of count-in: 0, 1 or 2. Overrides `countIn` when set. */
  countInBars?: 0 | 1 | 2;
  transpose: number;
  /** Half steps the key moves up each chorus (see `KEY_STEPS`); each pass of a loop and each chorus until stopped moves it too. */
  keyStep?: number;
  /** Start from this bar instead of the top. */
  start?: { ref: BarRef; chorus: number } | null;
  /** Repeat only this form section until stopped. */
  loopSection?: number | null;
  /** Repeat only these bars, from the first to the last inclusive, until stopped (a loop section wins when both are set). */
  loopRange?: BarRange | null;
  /** Tempo the band's feel is built for; the chart's tempo when left out. */
  tempo?: number;
  /** Play the chart's intro (default true). */
  intro?: boolean;
  /** Play the chart's ending after the last chorus (default true). */
  ending?: boolean;
  /** Play the intro, first chorus and out-head in two; when left out, the chart's `twoFeel`, else in two for a standard (`defaultTwoFeel`). */
  twoFeel?: boolean;
  /** Trade fours or eights with the drums in the solo choruses (off when left out). */
  trade?: TradeMode;
  /**
   * Live: with choruses until stopped, the chorus (as numbered in the schedule's bars) after
   * which the band plays the ending and stops. The bars before it stay where they were, so the
   * player can swap this schedule in mid-chorus without a jump.
   */
  liveEnd?: number;
  /** "straight" keeps the same groove every bar; "varied" (the default) lets the band develop. */
  variation?: Variation;
  /** Play the head's melody along with the band: the mode and the printed measures' notes (see `parseMelody`). */
  melody?: { mode: MelodyMode; measures: MelodyNote[][] };
  /**
   * A transcription's performance (see `Performance`): with `timing` "played" its right hand plays the bars it covers
   * in place of the lead sheet's notes, as the soloist played them (`dynamics` "even" puts every note at one level);
   * "written" plays the lead sheet there too. `leftHand` plays the soloist's left hand over those bars, whatever the
   * melody mode, and the band's piano lays out there. `band` plays the record's own bass and drums (`Performance.bass`,
   * `drums`) over those bars in place of the band's, each part the performance holds.
   */
  performance?: { data: Performance; timing: "played" | "written"; dynamics: "played" | "even"; leftHand: boolean; band?: boolean };
  /** The band's piano plays the guide-tone line (`guideEvents`) on its own track, the comping stepping under it. */
  guide?: boolean;
}

/** One beat on the clock, for the metronome and the playhead. */
export interface BeatMark {
  time: number;
  bar: number;
  beat: number;
  countIn: boolean;
  /** The count-in clicks half notes in its first bar ("1, 2, 1 2 3 4"; "1, 1 2 3" in 3/4). */
  click: boolean;
}

export interface Schedule {
  bars: TimelineBar[];
  events: NoteEvent[];
  beats: BeatMark[];
  totalBeats: number;
  beatsPerBar: number;
  /** Beats the Transport repeats between, when looping. */
  loop: { start: number; end: number } | null;
  /** Beats where a pass of the loop ends and the next begins (empty when not looping). */
  passes: number[];
  /**
   * Passes (repeating copies) in one wrap of the loop, each generated on its own: a whole number of key
   * cycles and at least `MIN_REPEATS`, so the band doesn't repeat itself note for note (`loopRepeats`).
   * A wrap goes back this many choruses.
   */
  cycle: number;
  /** The style's level changes per track, in dB. */
  mix: Partial<Record<Track, number>>;
  /** The parts that play (the chart's band, or the style's). */
  band: Track[];
}

/** The fewest distinct copies a loop repeats, so a looped chorus or section isn't heard again note for note every pass. */
export const MIN_REPEATS = 4;

/**
 * How many copies a loop lays out to repeat: at least `MIN_REPEATS`, and a whole number of key
 * cycles when the key moves each pass, so the wrap comes back to the key it left (1 to 4, 6 to 6, 12 to 12).
 */
export const loopRepeats = (keyStep: number) => {
  const cycle = keyCycle(keyStep);
  return cycle * Math.ceil(MIN_REPEATS / cycle);
};

/**
 * Everything the player needs, in beats. Looping plays a first copy of the loop unit (where playback
 * can start) and then `loopRepeats` copies the Transport repeats, each generated as its own pass.
 * Choruses until stopped from the top play the head and one solo chorus that builds before the repeats.
 */
export function buildSchedule(chart: Chart, style: Style, opts: PlaybackOptions): Schedule {
  // Chords are spelled in the major key, or the relative major of a minor key.
  const keyPc = spellingPc((keyPitchClass(chart.key) + opts.transpose + 120) % 12, isMinorKey(chart.key));
  const beatsPerBar = chart.beatsPerBar;

  // Loops lay the repeating unit out once more than the repeats need: the first copy is where playback can start,
  // the rest repeat, each its own pass (with the key moving, a whole number of key cycles, so every pass has its key).
  // From the top, choruses until stopped also keep the first solo chorus out of the repeats: it builds from the head.
  const cycle = loopRepeats(opts.keyStep ?? 0);
  const layout = (first: number): { items: PlayItem[]; loopFrom: number } => {
    if (opts.loopSection != null) {
      const items = sectionOrder(chart, opts.loopSection, cycle + 1, first);
      return { items, loopFrom: items.length / (cycle + 1) };
    }
    if (opts.loopRange) {
      const items = rangeOrder(chart, opts.loopRange, cycle + 1, first);
      return { items, loopFrom: items.length / (cycle + 1) };
    }
    if (opts.choruses === "loop") {
      const lead = first === 1 ? 2 : 1;
      const items = loopedChoruses(chart, first, lead + cycle, opts.intro !== false);
      return { items, loopFrom: items.findIndex((i) => i.chorus === first + lead) };
    }
    return { items: playOrder(chart, opts.choruses, opts.intro !== false, opts.ending !== false, true), loopFrom: -1 };
  };
  const looped = opts.loopSection != null || !!opts.loopRange || opts.choruses === "loop";
  const locate = (items: PlayItem[]) => {
    const found = items.findIndex((i) => sameRef(i.ref, opts.start!.ref) && i.chorus === opts.start!.chorus);
    return Math.max(0, found >= 0 ? found : items.findIndex((i) => sameRef(i.ref, opts.start!.ref)));
  };

  // Chorus numbers in a loop are the real ones, counted from where playback starts.
  let { items, loopFrom } = layout(opts.start && opts.start.ref.part === "form" ? Math.max(1, opts.start.chorus) : 1);
  let startAt = opts.start ? locate(items) : 0;
  if (looped && opts.start && loopFrom >= 0 && startAt >= loopFrom) {
    // A bar that only the repeating copies hold: number the choruses from its chorus so it falls in the first copy.
    ({ items, loopFrom } = layout(items[startAt].chorus));
    startAt = locate(items);
  }
  // Live: end after the chosen chorus, then the ending (or the held tonic without one), instead of looping.
  // The bars that were repeating copies stay marked, so the band plays them as it did in the loop.
  const repeatFrom = loopFrom;
  if (opts.choruses === "loop" && opts.liveEnd != null && opts.loopSection == null && !opts.loopRange) {
    const last = items.map((i) => i.chorus).lastIndexOf(opts.liveEnd);
    if (last >= 0) {
      const ending = opts.ending !== false ? playOrder(chart, 0, false, true) : [];
      items = [...items.slice(0, last + 1), ...(ending.length ? ending : [tonicItem(items[last])])];
      loopFrom = -1;
    }
  }

  const full = buildTimeline(chart, items, opts.transpose, keyPc, opts.keyStep ?? 0);
  // A loop never ends the song: no final hit at the end of the repeating copy.
  if (loopFrom >= 0) for (const b of full) b.final = false;
  // The chorus arc (feel.ts) builds and holds through choruses until stopped, and never ramps into a copy the loop wraps back to.
  full.forEach((b, i) => {
    if (opts.choruses === "loop" && opts.loopSection == null && !opts.loopRange) b.open = true;
    if (repeatFrom >= 0 && i >= repeatFrom && !b.tonic && !(loopFrom < 0 && b.ref?.part === "ending")) b.repeats = true;
  });
  // Trading goes by the chorus each bar is in: the head choruses and the intro and ending are left alone.
  // A looped section or range has no head to tell apart, so all its passes are solos.
  const lastChorus = Math.max(1, ...full.map((b) => b.chorus));
  const sectionLoop = opts.loopSection != null || !!opts.loopRange;
  const soloChorus = (c: number) => c >= 2 && (opts.choruses === "loop" || c < lastChorus);
  markTrading(full, opts.trade ?? "off", (c) => sectionLoop || soloChorus(c));
  // The chart's solo style plays every solo chorus (a looped section or run of bars keeps the sections' own styles).
  const own = style.id === chart.style;
  if (own && chart.soloStyle && STYLES[chart.soloStyle] && !sectionLoop)
    for (const b of full) if (b.ref?.part === "form" && !b.tonic && soloChorus(b.chorus)) b.style = chart.soloStyle;

  const countInBars = opts.countInBars ?? (opts.countIn ? 2 : 0);
  const countIn: TimelineBar[] = Array.from({ length: countInBars }, (_, i) => ({
    index: i,
    startBeat: i * beatsPerBar,
    ref: null,
    chorus: 0,
    transpose: 0,
    label: "",
    contrast: false,
    chords: [],
    countIn: true,
    final: false,
  }));
  for (const bar of countIn) bar.transpose = full[startAt]?.transpose ?? opts.transpose;
  // Bars keep their own lengths (a "2/4" bar is two beats): each starts where the one before it ends.
  const from = full[startAt]?.startBeat ?? 0;
  const music = full.slice(startAt).map((b, i) => ({ ...b, index: i + countInBars, startBeat: countInBars * beatsPerBar + b.startBeat - from }));
  // A section's own style plays only when the tune plays in its own style; then every bar says which it plays in,
  // the count-in taking the first bar's (a pickup into the first bar belongs to that style).
  for (const b of music) b.style = own && b.style && STYLES[b.style] ? b.style : style.id;
  for (const bar of countIn) bar.style = music[0]?.style ?? style.id;
  const bars = [...countIn, ...music];

  const beats: BeatMark[] = bars.flatMap((bar) =>
    Array.from({ length: barBeats(bar, beatsPerBar) }, (_, beat) => ({
      time: bar.startBeat + beat,
      bar: bar.index,
      beat,
      countIn: bar.countIn,
      click: !bar.countIn || countInClick(beatsPerBar, bar.index, countInBars, beat),
    })),
  );
  const last = bars.at(-1);
  const totalBeats = last ? last.startBeat + barBeats(last, beatsPerBar) : 0;
  const loopBar = loopFrom - startAt + countInBars;
  const loop = loopFrom >= 0 ? { start: bars[loopBar]?.startBeat ?? totalBeats, end: totalBeats } : null;
  // Where one pass of a loop ends and the next begins: every repeating copy's first beat (the Transport reaches the first one on its way in and on every wrap).
  const passes: number[] = [];
  if (loop) {
    const unit = (bars.length - loopBar) / cycle;
    for (let i = 0; i < cycle; i++) passes.push(bars[loopBar + i * unit]?.startBeat ?? loop.start);
  }

  const band = bandFor(chart, style);
  const pedal = chart.pedal ? keyPitchClass(chart.pedal) : undefined;
  const tempo = opts.tempo ?? chart.tempo;
  const feel: Feel = {
    tempo,
    // The default in two is the Varied band's: Steady (straight) keeps walking the heads unless the tune asks for two.
    twoFeel: opts.twoFeel ?? ((opts.variation ?? "varied") === "straight" ? (chart.twoFeel ?? false) : defaultTwoFeel(chart)),
    comp: chart.comp,
    pedal,
    variation: opts.variation ?? "varied",
    band,
    ...(chart.swing !== undefined && { swing: chart.swing }),
    ...(chart.density !== undefined && { density: chart.density }),
    ...(chart.drums !== undefined && { drums: chart.drums }),
  };
  const played = playStyles(bars, style, feel, beatsPerBar, chart.band).filter((e) => band.includes(e.track));
  let events = restInBreaks(applyTrading(played, bars, beatsPerBar, opts.trade ?? "off", 7, band.includes("drums"), { style: style.id, bpm: tempo }), bars, beatsPerBar);
  const melody = opts.melody && opts.melody.mode !== "off" ? opts.melody : null;
  const perf = opts.performance ?? null;
  const solo = perf ? inSpan(chart, perf.data) : () => false;
  // The band's piano lays out where the soloist's own left hand comps.
  if (perf?.leftHand) events = events.filter((e) => e.track !== "piano" || !solo(barAtBeat(bars, e.time + 0.05)));
  // The record's own bass and drums take the band's place over the performance's bars, each part it holds.
  const record = perf?.band ? recordParts(perf.data).filter((p) => band.includes(p)) : [];
  if (record.length) {
    events = events.filter((e) => !(record as string[]).includes(e.track) || !solo(barAtBeat(bars, e.time + 0.12)));
    events = [...events, ...record.flatMap((p) => partEvents(chart, bars, perf!.data, solo, p))].sort((a, b) => a.time - b.time);
  }
  // Where the record's part is silent (a drummer who comes in later), the band's sits out too.
  if (perf?.band && perf.data.rests) {
    const rests = restsIn(chart, perf.data);
    events = events.filter((e) => !rests(e.track, barAtBeat(bars, e.time + 0.12)));
  }
  const tune: NoteEvent[] = [];
  if (melody) {
    // The head choruses are the first and, when the song ends, the last (as `playOrder` has it). A looped
    // section or range plays the melody on every pass, since looping a section is how the head is learned.
    // The intro and ending count as head. In a transcription, the solo is its "solos" sections.
    // The held tonic that ends a song without an ending has no melody of its own.
    const isHead = (b: TimelineBar) => (perf ? !(b.ref?.part === "form" && chart.form[b.ref.section].play === "solos") : !b.tonic && (b.ref?.part !== "form" || b.chorus === 1 || (opts.choruses !== "loop" && b.chorus === lastChorus)));
    const mode = melody.mode;
    const plays = (b: TimelineBar) => !b.tonic && (mode === "every" || sectionLoop || (mode === "solos" ? !isHead(b) && b.ref?.part === "form" : isHead(b)));
    const played = perf?.timing === "played";
    const written = melodyEvents(chart, bars, melody.measures, (b) => plays(b) && !(played && solo(b)), { swing: (b) => melodySwing(b.style ?? style.id, tempo), bpm: tempo });
    const performed = played ? performanceEvents(chart, bars, perf!.data, (b) => plays(b) && solo(b), { hands: ["rh"], dynamics: perf!.dynamics }) : [];
    tune.push(...written, ...performed);
  }
  // The guide-tone line: the chart's line (what the chart prints), moved into each bar's key.
  const line = opts.guide ? guideEvents(bars, chartGuide(chart), beatsPerBar) : [];
  // The comping steps under the melody and the guide tones wherever they sound.
  if (tune.length || line.length) events = [...fitUnderMelody(events, [...tune, ...line]), ...tune, ...line].sort((a, b) => a.time - b.time);
  if (perf?.leftHand) {
    const left = performanceEvents(chart, bars, perf.data, solo, { hands: ["lh"], dynamics: perf.dynamics });
    events = [...events, ...left].sort((a, b) => a.time - b.time);
  }
  events = holdFinalChord(events, bars, totalBeats, tempo);
  const parts: Track[] = [...band, ...(melody ? (["melody"] as const) : []), ...(perf?.leftHand ? (["left"] as const) : []), ...(opts.guide ? (["guide"] as const) : [])];
  return { bars, events, beats, totalBeats, beatsPerBar, loop, passes, cycle, mix: mixFor(chart, style), band: parts };
}

/**
 * Seconds the song's last chord rings after its downbeat before the band fades, at least: longer than the
 * crash (3.5 s) and the piano's held chord. The player waits this long (`ringSeconds`) before its end-of-song fade.
 */
export const RING_SECONDS = 4.5;

/** Beats from the last bar's downbeat until the end-of-song fade, at a tempo: `RING_SECONDS`, or the bar and a beat more when that is longer. */
export const ringBeats = (lastBarBeats: number, bpm: number) => Math.max((RING_SECONDS * bpm) / 60, lastBarBeats + 1);

/** The same wait in seconds, for the player's end-of-song timer. */
export const ringSeconds = (lastBarBeats: number, bpm: number) => (ringBeats(lastBarBeats, bpm) * 60) / bpm;

/** A slowing into the song's final hit: the tempo falls from `from` to `to` (beats) to `factor` times the tempo, and stays there. */
export interface Ritard {
  from: number;
  to: number;
  factor: number;
}

/**
 * How much the band slows into the final hit at a tempo, as a fraction: 10% up to 90 BPM (a ballad
 * broadens into its last chord), rising smoothly to 14% from 200 (a burner sits back further). Never less at a faster tempo.
 */
export const ritardDepth = (bpm: number) => (bpm <= 90 ? 0.1 : Math.min(0.14, 0.1 + (0.04 * (bpm - 90)) / 110));

/**
 * The ritard into a song's final bar: over the bar before it (two bars from 160 BPM), never into the
 * count-in. Null for loops, a schedule without a final bar (choruses until stopped, Live before it ends),
 * and a start on the final bar.
 */
export function ritardFor(schedule: Pick<Schedule, "bars" | "loop" | "beatsPerBar">, bpm: number): Ritard | null {
  const last = schedule.bars.at(-1);
  const depth = ritardDepth(bpm);
  if (schedule.loop || !last?.final || depth <= 0) return null;
  const music = schedule.bars.find((b) => !b.countIn)?.startBeat ?? last.startBeat;
  const back = schedule.bars.at(bpm >= 160 ? -3 : -2) ?? last;
  const from = Math.max(music, back.startBeat);
  return from < last.startBeat ? { from, to: last.startBeat, factor: 1 - depth } : null;
}

/**
 * The tempo at a beat of a ritard (the base tempo before it, the slowed one after), and the seconds the
 * rest of it takes. The player ramps the tempo linearly in time, so the beats covered grow with the
 * square of the tempo: v² = v0² + (v1² - v0²) · (beats in / ritard length). The rest takes its beats over the mean tempo.
 */
export function ritardAt(r: Ritard, bpm: number, beat: number): { bpm: number; seconds: number; target: number } {
  const target = bpm * r.factor;
  if (beat <= r.from) return { bpm, seconds: ((r.to - r.from) * 120) / (bpm + target), target };
  if (beat >= r.to) return { bpm: target, seconds: 0, target };
  const p = (beat - r.from) / (r.to - r.from);
  const now = Math.sqrt(bpm * bpm + (target * target - bpm * bpm) * p);
  return { bpm: now, seconds: ((r.to - beat) * 120) / (now + target), target };
}

/** The parts whose last chord is held under the final ring (the drums ring by themselves). */
const HELD: Track[] = ["piano", "guitar", "bass", "guide"];

/**
 * The styles write the final chord's length in beats, which at a fast tempo (or for a short final bass
 * note, as bossa and 5/4 play) is over long before the crash and the player's ring. Each piano, guitar
 * and bass note that is sounding at the final bar's last chord change and is the last note on its track
 * (no later one starts) is held until the end-of-song fade (`ringBeats` at the tempo the notes are built
 * for). Earlier chords of a final bar that changes chord keep their length. The sampler fades a note that
 * outlasts its sample. A rebuild on a tempo change works this out again.
 */
export function holdFinalChord(events: NoteEvent[], bars: TimelineBar[], totalBeats: number, bpm: number): NoteEvent[] {
  const last = bars.at(-1);
  if (!last?.final) return events;
  const until = last.startBeat + ringBeats(totalBeats - last.startBeat, bpm);
  const change = last.startBeat + (last.chords.filter((c) => c.attack).at(-1)?.beat ?? 0);
  // The latest start on each held track: a note is that track's last when nothing starts after it
  // (a rolled chord's notes are one event; a little room covers notes of one chord placed apart).
  const latest = new Map<string, number>();
  for (const e of events) if (HELD.includes(e.track) && e.time > (latest.get(e.track) ?? -Infinity)) latest.set(e.track, e.time);
  const SAME = 0.12;
  return events.map((e) =>
    HELD.includes(e.track) &&
    e.time >= latest.get(e.track)! - SAME &&
    e.time <= change + 0.25 &&
    e.time + e.duration > change - 0.05 &&
    e.time + e.duration < until
      ? { ...e, duration: until - e.time }
      : e,
  );
}

/**
 * Beats from the first count-in click until the band stops: the count-in, the intro,
 * every chorus, the ending (or the held tonic bar without one), and two beats for the last chord. For the readout's duration.
 */
export function performanceBeats(chart: Chart, opts: { choruses: number; countInBars: number; intro?: boolean; ending?: boolean }): number {
  const sectionOf = (i: PlayItem) => (i.ref.part === "intro" ? chart.intro : i.ref.part === "ending" ? chart.ending?.[i.ref.section] : chart.form[i.ref.section]);
  const beats = playOrder(chart, opts.choruses, opts.intro !== false, opts.ending !== false, true).reduce(
    (sum, i) => sum + (i.tonic ? chart.beatsPerBar : barLength(sectionOf(i)?.bars[i.ref.bar] ?? "", chart.beatsPerBar)),
    0,
  );
  return opts.countInBars * chart.beatsPerBar + beats + 2;
}

/**
 * How many choruses to build when the count changes during playback: the band
 * finishes the chorus it's in rather than stopping mid-chorus.
 */
export const chorusesFor = (requested: number, currentChorus: number) => Math.max(requested, currentChorus, 1);

/**
 * Whether changing the number of choruses from `from` to `to` while chorus `at` plays would
 * change which bars that chorus holds (a head chorus has other sections than a solo one),
 * so the band can't keep its place and has to restart at the current bar.
 */
export function chorusLayoutChanges(chart: Chart, from: number, to: number, at: number): boolean {
  const layout = (n: number) =>
    playOrder(chart, n, false, false, true)
      .filter((i) => i.chorus === at && !i.tonic)
      .map((i) => `${i.ref.section}.${i.ref.bar}`)
      .join();
  return at > 0 && layout(from) !== layout(to);
}

/** A style's level for each part of its band: its `mix` plus its overall `level`. */
export function styleMix(style: Style): Partial<Record<Track, number>> {
  const mix = { ...(style.mix ?? {}) };
  if (style.level) for (const track of style.band) mix[track] = (mix[track] ?? 0) + style.level;
  return mix;
}

/** The style's mix with the chart's own level changes (`Chart.mix`), which apply in the chart's own style only. */
export function mixFor(chart: Chart, style: Style): Partial<Record<Track, number>> {
  const mix = styleMix(style);
  if (style.id === chart.style) for (const [track, db] of Object.entries(chart.mix ?? {}) as [Track, number][]) mix[track] = (mix[track] ?? 0) + db;
  // A transcription is about the soloist: both hands sit well in front of the band, their own dynamics kept.
  if (chart.transcription) for (const track of ["melody", "left"] as const) mix[track] = (mix[track] ?? 0) + SOLOIST_LIFT;
  return mix;
}

/** dB a transcription's soloist (the lead and the left hand) is raised over the band, on top of the melody's own level. */
export const SOLOIST_LIFT = 5;

/** The styles a chart plays in its own style: the chart's, then those its sections name (`Section.style`) and its `soloStyle`, each once. */
export function chartStyles(chart: Chart): Style[] {
  const sections = [...(chart.intro ? [chart.intro] : []), ...chart.form, ...(chart.ending ?? [])];
  const ids = [chart.style, ...sections.map((s) => s.style ?? chart.style), ...(chart.soloStyle ? [chart.soloStyle] : [])];
  return [...new Set(ids)].map((id) => STYLES[id]).filter((s): s is Style => !!s);
}

/** True when the chart's sections play in more than one style, as they do when the tune plays in its own style. */
export const mixesStyles = (chart: Chart) => chartStyles(chart).length > 1;

/**
 * The parts that play a chart in a style: the chart's `band`, else the style's; in the chart's own style, every
 * part any of its sections' styles plays (a bossa bridge in a swing tune brings its guitar).
 */
export function bandFor(chart: Chart, style: Style): Track[] {
  if (chart.band) return chart.band;
  if (style.id !== chart.style) return style.band;
  const all = new Set(chartStyles(chart).flatMap((s) => s.band));
  return [...style.band, ...[...all].filter((t) => !style.band.includes(t))];
}

/**
 * The band rests in a break's bars (`TimelineBar.rest`): every note that starts there goes (one played a little
 * early, up to 0.12 beat, counts as the bar's), and a bass, piano or guitar note ringing into a break stops where
 * it starts. Drums ring on: a cymbal into a break is how a band stops.
 */
export function restInBreaks(events: NoteEvent[], bars: TimelineBar[], beatsPerBar: number): NoteEvent[] {
  if (!bars.some((b) => b.rest)) return events;
  const barAt = (time: number) => barAtBeat(bars, time + 0.03 * beatsPerBar);
  const starts = bars.filter((b, i) => b.rest && !bars[i - 1]?.rest).map((b) => b.startBeat);
  const out: NoteEvent[] = [];
  for (const e of events) {
    if (barAt(e.time).rest) continue;
    const stop = e.track === "drums" ? undefined : starts.find((s) => s > e.time && s < e.time + e.duration);
    out.push(stop === undefined ? e : { ...e, duration: stop - e.time });
  }
  return out;
}

/** Notes ring this far (beats) into a bar of another style, so a change of feel doesn't leave a gap. */
/** How far into the next note a note handed over at a style change rings, in beats, before its fade. */
const HANDOVER = 0.05;
/** The fade, in seconds, of a note handed over at a style change (a hand lifting, not a stop). */
const HANDOVER_FADE = 0.2;
/** How long after a style change a note of the old style may ring when the new one plays nothing on its part. */
const HANDOVER_MOST = 1;

/**
 * The band's notes when each bar may name its own style (`TimelineBar.style`, set by `buildSchedule`). With
 * one style that style plays everything. Otherwise every style plays the whole timeline, so each knows the
 * chords around it, the form and the chorus arc, and keeps its notes in its own bars (a note belongs to the
 * bar it starts in; one played a little early, up to 0.12 beat, to the bar after). A note that would ring
 * into a bar of another style hands over as a band does at a change of feel: it rings on until the new style's
 * first note on that part (a pushed chord into a swing bridge carries to the swing piano's first comp) and fades
 * there over `HANDOVER_FADE`, at most a beat in when the new style leaves the part out. The styles' own mixes differ (swing's bass sits 6 dB over the
 * bossa's), and the player sets one, the chosen style's: each other style's notes take the difference as `gain`.
 * Each style plays only its own parts (`band`, the chart's when it names one): a swing bridge in a bossa tune
 * has no guitar, though the bossa A's bring the guitar into the band.
 */
export function playStyles(bars: TimelineBar[], style: Style, feel: Feel, beatsPerBar: number, band?: Track[]): NoteEvent[] {
  const idOf = (b: TimelineBar) => b.style ?? style.id;
  const ids = [...new Set(bars.map(idOf))];
  if (ids.length === 1 && ids[0] === style.id) return inOwnMeters(style, bars, feel, beatsPerBar);
  const barAt = (time: number) => barAtBeat(bars, time + 0.03 * beatsPerBar);
  // Where the style changes after each bar: the first beat of the next bar in another style, and the style it goes to.
  const change: number[] = [];
  const into = new Map<number, string>();
  for (let i = bars.length - 1; i >= 0; i--) {
    const turns = i + 1 < bars.length && idOf(bars[i + 1]) !== idOf(bars[i]);
    change[i] = turns ? bars[i + 1].startBeat : (change[i + 1] ?? Infinity);
    if (turns) into.set(bars[i + 1].startBeat, idOf(bars[i + 1]));
  }
  const notes = new Map(ids.map((id) => [id, inOwnMeters(STYLES[id] ?? style, bars, feel, beatsPerBar)]));
  /** The new style's first note on `track` at a change, where the old style's note hands over. */
  const takeover = (at: number, track: Track) => {
    const id = into.get(at)!;
    const first = notes.get(id)!.find((e) => e.track === track && e.time >= at - EARLY && idOf(barAt(e.time)) === id);
    return first && first.time < at + HANDOVER_MOST ? first.time : at + HANDOVER_MOST;
  };
  const out: NoteEvent[] = [];
  for (const id of ids) {
    const s = STYLES[id] ?? style;
    const parts = band ?? s.band;
    const own = styleMix(s), chosen = styleMix(style);
    for (const e of notes.get(id)!) {
      const bar = barAt(e.time);
      if (idOf(bar) !== id || !parts.includes(e.track)) continue;
      const at = change[bar.index];
      const end = e.track !== "drums" && e.time + e.duration > at ? Math.min(e.time + e.duration, takeover(at, e.track) + HANDOVER) : null;
      const handed = end !== null && end < e.time + e.duration;
      const db = (own[e.track] ?? 0) - (chosen[e.track] ?? 0);
      out.push(db || handed ? { ...e, ...(handed ? { duration: Math.max(0.05, end - e.time), release: HANDOVER_FADE } : {}), ...(db ? { gain: (e.gain ?? 1) * 10 ** (db / 20) } : {}) } : e);
    }
  }
  return out.sort((a, b) => a.time - b.time);
}

/** A note played this much ahead of a barline belongs to the bar after it (`playStyles`, `inOwnMeters`). */
const EARLY = 0.12;

/**
 * A style's notes over bars that may name their own meter ("2/4 G7"): the styles write every bar in the chart's
 * meter, so they play a timeline whose bars all have that length, and each note then moves to its bar's real
 * start. A shorter bar plays the start of its usual bar: what starts past its end (less the `EARLY` a note may
 * anticipate the next bar by) goes, and a note held past its end stops there (drums ring on). A longer bar plays
 * its usual bar and rests for the beats after. With every bar in the chart's meter the style plays as it is.
 */
export function inOwnMeters(style: Style, bars: TimelineBar[], feel: Feel, beatsPerBar: number): NoteEvent[] {
  if (!bars.some((b) => b.beats !== undefined && b.beats !== beatsPerBar)) return style.generate(bars, 7, feel);
  const padded = bars.map((b, i) => ({ ...b, startBeat: i * beatsPerBar, beats: undefined }));
  const out: NoteEvent[] = [];
  for (const e of style.generate(padded, 7, feel)) {
    const i = Math.min(bars.length - 1, Math.max(0, Math.floor((e.time + EARLY) / beatsPerBar)));
    const offset = e.time - i * beatsPerBar;
    const length = barBeats(bars[i], beatsPerBar);
    if (offset >= length - EARLY && offset > 0) continue;
    const time = bars[i].startBeat + offset;
    // Where the note would stop: held into a later bar, it stops at that bar's real point, or at the end of a short bar.
    const end = e.time + e.duration;
    const j = Math.min(bars.length - 1, Math.max(i, Math.floor(end / beatsPerBar)));
    const stop = bars[j].startBeat + Math.min(end - j * beatsPerBar, barBeats(bars[j], beatsPerBar));
    const duration = e.track === "drums" ? e.duration : Math.max(0.05, stop - time);
    out.push({ ...e, time, duration });
  }
  return out.sort((a, b) => a.time - b.time);
}
