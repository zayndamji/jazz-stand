import type { Mixable } from "../audio/player";
import type { MixState } from "../components/Mixer";
import type { View } from "../components/ControlBar";
import { TEMPO, type Chart } from "../chart/types";
import { CLICK_MODES, type ClickMode, type Repeat } from "../engine/schedule";
import { SOLO_PLAYS, type MelodyMode } from "../engine/melody";
import { TRADE_MODES, type TradeMode } from "../engine/trading";
import { GUIDE_MODES, type GuideMode } from "../engine/guide";
import { KEY_STEPS, type KeyStep } from "../engine/timeline";
import { STYLES, playableStyle } from "../styles";
import { VARIATIONS, type Variation } from "../styles/types";
import { forget, readStored, store } from "./storage";
import { defaultTwoFeel } from "../chart/twoFeel";

/** The numbers of choruses the Choruses setting offers. */
export const REPEATS: Repeat[] = [1, 2, 3, 4, 5, 6, 8, "loop"];

/** BPM added to the tempo on each pass of a loop: off, or a step. */
export const SPEED_UPS = [0, 1, 2, 5, 10] as const;
export type SpeedUp = (typeof SPEED_UPS)[number];

/** The tempo after a pass of a loop: a step faster, never past the top tempo. */
export const raisedTempo = (tempo: number, step: number) => Math.min(TEMPO.max, tempo + step);

/** When the chart shows its chords: always, hidden after the first chorus (to play from memory), or never. */
export type ChordsShown = "always" | "after-first" | "hidden";
export const CHORDS_SHOWN: ChordsShown[] = ["always", "after-first", "hidden"];
/** What the H key says it did. */
export const CHORDS_SHOWN_LABELS: Record<ChordsShown, string> = { always: "Chords shown", "after-first": "Chords hidden after chorus 1", hidden: "Chords hidden" };

export const MIXABLES: Mixable[] = ["bass", "guitar", "piano", "drums", "melody", "left", "guide", "metronome"];

export const initialMix = (): Record<Mixable, MixState> => ({
  bass: { level: 1, mute: false, solo: false },
  guitar: { level: 1, mute: false, solo: false },
  piano: { level: 1, mute: false, solo: false },
  drums: { level: 1, mute: false, solo: false },
  melody: { level: 1, mute: false, solo: false },
  left: { level: 1, mute: false, solo: false },
  guide: { level: 1, mute: false, solo: false },
  metronome: { level: 1, mute: false, solo: false },
});

/** What a tune remembers between visits: everything More and the player bar can change, except the global Mute and instrument. */
export interface TuneSettings {
  tempo: number;
  /** Half steps from the original key, -6 to 6. */
  transpose: number;
  style: string;
  choruses: Repeat;
  /** Live: choruses repeat until the play button is pressed, then the band finishes the chorus and plays the ending (with choruses "loop"). */
  live: boolean;
  /** Bars of count-in. */
  countIn: CountIn;
  twoFeel: boolean;
  /** The band develops ("varied") or keeps one groove ("straight"). */
  variation: Variation;
  intro: boolean;
  ending: boolean;
  view: View;
  click: ClickMode;
  showScales: boolean;
  /** Chord tones and scales on a keyboard above the player bar. */
  hints: boolean;
  /** The guide-tone line under the chords: off, shown, or shown and played by the piano. */
  guide: GuideMode;
  speedUp: SpeedUp;
  /** Half steps the key moves each chorus. */
  keyStep: KeyStep;
  /** Trading with the drums in the solo choruses. */
  trade: TradeMode;
  chords: ChordsShown;
  /** The head's melody along with the band (tunes with a lead sheet); on a transcription, what the lead plays. */
  melody: MelodyMode;
  /** A transcription's solo: as played (its performance) or as written (the lead sheet, with the site's feel). */
  timing: Timing;
  /** A transcription's solo: each note's own level, or all at one. */
  dynamics: Dynamics;
  /** A transcription's left hand comps the solo (the band's piano lays out there). */
  leftHand: boolean;
  /** A transcription's record's own bass and drums, where it holds them, in place of the band's. */
  recordBand: boolean;
  mix: Record<Mixable, MixState>;
}

export type Timing = "played" | "written";
export type Dynamics = "played" | "even";
export const TIMINGS: Timing[] = ["played", "written"];
export const DYNAMICS: Dynamics[] = ["played", "even"];

/** Speeds a transcription offers, as a share of the record's tempo (the chart's). */
export const SPEEDS = [100, 90, 80, 75, 70, 60, 50] as const;
/** The tempo for a share of the record's. */
export const speedTempo = (chartTempo: number, percent: number) => Math.max(TEMPO.min, Math.round((chartTempo * percent) / 100));

/** Count-in bars, or "auto": two bars when a bar is quick (under 1.5 seconds), else one. */
export type CountIn = 0 | 1 | 2 | "auto";

/** The bars a count-in plays at this tempo. */
export function countInBarsFor(countIn: CountIn, tempo: number, beatsPerBar: number): 0 | 1 | 2 {
  if (countIn !== "auto") return countIn;
  return (beatsPerBar * 60) / tempo < 1.5 ? 2 : 1;
}

/** Intros longer than this are left out unless asked for, so Play reaches the tune quickly. */
export const LONG_INTRO_BARS = 8;

export const tuneKey = (chartId: string) => `jazz-stand.tune.${chartId}`;

export function defaultSettings(chart: Chart): TuneSettings {
  return {
    tempo: chart.tempo,
    transpose: 0,
    style: chart.style,
    choruses: 3,
    live: false,
    countIn: "auto",
    twoFeel: defaultTwoFeel(chart),
    variation: "varied",
    intro: (chart.intro?.bars.length ?? 0) <= LONG_INTRO_BARS,
    ending: true,
    view: chart.transcription ? "sheet" : "chords",
    click: "every",
    showScales: false,
    hints: false,
    guide: "off",
    speedUp: 0,
    keyStep: 0,
    trade: chart.trade ?? "off",
    chords: "always",
    // A transcription plays its head and solo and opens on the lead sheet: the notes are the point.
    melody: chart.transcription ? "every" : "off",
    timing: "played",
    dynamics: "played",
    leftHand: true,
    recordBand: true,
    mix: initialMix(),
  };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isBool = (v: unknown): v is boolean => typeof v === "boolean";
const isInt = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

export const validTempo = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= TEMPO.min && v <= TEMPO.max;
export const validTranspose = (v: unknown): v is number => isInt(v, -6, 6);
export const validStyle = (v: unknown): v is string => typeof v === "string" && Object.prototype.hasOwnProperty.call(STYLES, v);
export const validChoruses = (v: unknown): v is Repeat => REPEATS.includes(v as Repeat);

function parseMix(raw: unknown): Record<Mixable, MixState> | undefined {
  if (!isObject(raw)) return undefined;
  const mix = initialMix();
  let any = false;
  for (const track of MIXABLES) {
    const m = raw[track];
    if (!isObject(m)) continue;
    if (typeof m.level === "number" && m.level >= 0 && m.level <= 1.5) {
      mix[track].level = m.level;
      any = true;
    }
    if (isBool(m.mute)) {
      mix[track].mute = m.mute;
      any = true;
    }
    if (isBool(m.solo) && track !== "metronome") {
      mix[track].solo = m.solo;
      any = true;
    }
  }
  return any ? mix : undefined;
}

/** The valid fields of a stored value; anything else is ignored. */
export function parseSettings(raw: unknown): Partial<TuneSettings> {
  if (!isObject(raw)) return {};
  const out: Partial<TuneSettings> = {};
  if (validTempo(raw.tempo)) out.tempo = Math.round(raw.tempo);
  if (validTranspose(raw.transpose)) out.transpose = raw.transpose;
  if (validStyle(raw.style)) out.style = raw.style;
  if (validChoruses(raw.choruses)) out.choruses = raw.choruses;
  if (raw.countIn === 0 || raw.countIn === 1 || raw.countIn === 2 || raw.countIn === "auto") out.countIn = raw.countIn;
  // Entries from before the count-in had a length.
  else if (isBool(raw.countIn)) out.countIn = raw.countIn ? 2 : 0;
  if (isBool(raw.twoFeel)) out.twoFeel = raw.twoFeel;
  if (isBool(raw.live)) out.live = raw.live;
  if (VARIATIONS.includes(raw.variation as Variation)) out.variation = raw.variation as Variation;
  if (isBool(raw.intro)) out.intro = raw.intro;
  if (isBool(raw.ending)) out.ending = raw.ending;
  if (raw.view === "chords" || raw.view === "sheet") out.view = raw.view;
  if (CLICK_MODES.includes(raw.click as ClickMode)) out.click = raw.click as ClickMode;
  if (SPEED_UPS.includes(raw.speedUp as SpeedUp)) out.speedUp = raw.speedUp as SpeedUp;
  if (KEY_STEPS.includes(raw.keyStep as KeyStep)) out.keyStep = raw.keyStep as KeyStep;
  if (TRADE_MODES.includes(raw.trade as TradeMode)) out.trade = raw.trade as TradeMode;
  if (CHORDS_SHOWN.includes(raw.chords as ChordsShown)) out.chords = raw.chords as ChordsShown;
  if (SOLO_PLAYS.includes(raw.melody as MelodyMode)) out.melody = raw.melody as MelodyMode;
  if (TIMINGS.includes(raw.timing as Timing)) out.timing = raw.timing as Timing;
  if (DYNAMICS.includes(raw.dynamics as Dynamics)) out.dynamics = raw.dynamics as Dynamics;
  if (isBool(raw.leftHand)) out.leftHand = raw.leftHand;
  if (isBool(raw.recordBand)) out.recordBand = raw.recordBand;
  if (isBool(raw.showScales)) out.showScales = raw.showScales;
  if (isBool(raw.hints)) out.hints = raw.hints;
  if (GUIDE_MODES.includes(raw.guide as GuideMode)) out.guide = raw.guide as GuideMode;
  const mix = parseMix(raw.mix);
  if (mix) out.mix = mix;
  return out;
}

const parseJson = (text: string | null): unknown => {
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

/** The stored settings of a tune, as a partial; empty when there are none or they're unreadable. */
export const storedSettings = (chartId: string): Partial<TuneSettings> => parseSettings(parseJson(readStored(tuneKey(chartId))));

export const loadSettings = (chart: Chart): TuneSettings => {
  const s = { ...defaultSettings(chart), ...storedSettings(chart.id) };
  return { ...s, style: playableStyle(chart, s.style) };
};

/** Remember a tune's settings; when they all match the defaults, the entry is removed instead. */
export function saveSettings(chart: Chart, settings: TuneSettings) {
  const key = tuneKey(chart.id);
  if (JSON.stringify(settings) === JSON.stringify(defaultSettings(chart))) forget(key);
  else store(key, JSON.stringify(settings));
}

export const clearSettings = (chartId: string) => forget(tuneKey(chartId));
