import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Player, type Mixable, type Position } from "../audio/player";
import { isMinorKey, keyPitchClass, parseBar, spellingPc, transposeSymbol } from "../chart/chords";
import { INSTRUMENTS, sheetShift, soloistInstrument, soloistSound } from "../chart/instruments";
import { TEMPO, type Chart } from "../chart/types";
import { hasHead, loadMelody } from "../charts/heads";
import { hasPerformance, loadPerformance } from "../charts/performances";
import { ChordGrid } from "../components/ChordGrid";
import { ControlBar, type ProgressStep, type View } from "../components/ControlBar";
import { LeadSheet } from "../components/LeadSheet";
import { Mixer, TRACKS, type MixState } from "../components/Mixer";
import { ShortcutHelp } from "../components/ShortcutHelp";
import { MELODY_LABELS, MELODY_MODES, SOLO_PLAYS, SOLO_PLAYS_LABELS, type MelodyMode, type MelodyNote } from "../engine/melody";
import { recordParts, type Performance } from "../engine/performance";
import { bandFor, buildSchedule, chorusesFor, mixesStyles, chorusLayoutChanges, clickLabel, performanceBeats, type ClickMode, type PlaybackOptions, type Repeat, type Schedule } from "../engine/schedule";
import { buildTimeline, chartBars, chorusTranspose, fold, itemAtFraction, keyCycle, performanceFraction, navOrder, playOrder, rangeBars, rangeOrder, sameRef, stepBar, stepSection, type BarRange, type BarRef, type KeyStep, type PlayItem } from "../engine/timeline";
import { STYLES, playableStyle, stylesFor } from "../styles";
import type { Style, Variation } from "../styles/types";
import { barName, barsLabel, keyLabel, keyWords, sectionName as shownSection, shownNumber, styleNames } from "./format";
import { TRADE_LABELS, TRADE_MODES, tradeLabel, type TradeMode } from "../engine/trading";
import { shareUrl, rememberable, withLink, type LinkSettings } from "./share";
import { href } from "../route";
import { learnHref, recordOpened, tuneHref } from "./tuneList";
import { applyPreset, effectiveMute, PRESETS } from "./mix";
import { CHORDS_SHOWN, CHORDS_SHOWN_LABELS, clearSettings, countInBarsFor, defaultSettings, loadSettings, raisedTempo, REPEATS, saveSettings, SPEED_UPS, type ChordsShown, type CountIn, type Dynamics, type SpeedUp, type Timing } from "./settings";
import { leaveAlone, shortcutFor, type ShortcutId } from "./shortcuts";
import { readStored, store } from "./storage";
import { useWakeLock } from "./useWakeLock";
import { EXPORT_PASSES, exportName } from "../audio/export";
import { chartGuide, guideLabel, slotKey, type GuideMode } from "../engine/guide";
import { hintsAt } from "./hints";
import { chordHint } from "../chart/hints";
import type { ChordView, LearnView, Session, SessionLoop } from "../learn/session";
import { ChordStrip } from "../learn/ChordPanel";
import { SectionNav, TopRow } from "../components/SectionNav";
import { defaultTwoFeel } from "../chart/twoFeel";

const MUTE_KEY = "jazz-stand.muted";
const VOLUME_KEY = "jazz-stand.volume";
const INSTRUMENT_KEY = "jazz-stand.instrument";
const SHORTCUTS_KEY = "jazz-stand.shortcuts";
const CHORD_VIEW_KEY = "jazz-stand.chord-view";
const GROUPS_KEY = "jazz-stand.more-groups";
/** More's groups that start closed: the rest are what most people change. */
const CLOSED_GROUPS = ["practice", "mix"];
/** What prints under each chord: nothing, its scale's name, or its guide tone (which the band's piano can play too). */
type UnderChords = "off" | "scales" | GuideMode;
/** How chord tones and scales show, on the tune page's strip and the learn page's panel alike, for every tune. */
const readChordView = (): ChordView => {
  const v = readStored(CHORD_VIEW_KEY);
  return v === "rows" || v === "keys" ? v : "both";
};
const readMuted = () => readStored(MUTE_KEY) === "1";
/** The master volume, 0 to 1, shared by every tune like Mute. */
const readVolume = () => {
  const v = Number(readStored(VOLUME_KEY) ?? 1);
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 1;
};
/** An instrument stored under `key`, if it is one. */
const storedInstrument = (key: string) => {
  const id = readStored(key);
  return INSTRUMENTS.some((i) => i.id === id) ? id! : undefined;
};
/** The player's instrument, kept between tunes and visits. */
const readInstrument = () => storedInstrument(INSTRUMENT_KEY) ?? "C";
/** A transcription printed for its soloist's part remembers the instrument chosen on it apart from the other tunes. */
const soloInstrumentKey = (id: string) => `${INSTRUMENT_KEY}.${id}`;

/** "up 2" or "down 3": how far a key is from the original, in half steps. */
const steps = (n: number) => (n > 0 ? `up ${n}` : `down ${-n}`);

/** Half steps the Transpose control reaches either way: every key, with the tritone both ways. */
const TRANSPOSE_RANGE = 6;
/** "+4", "−3", "+0": a transposition as the Transpose control shows it. */
const signed = (n: number) => (n < 0 ? `−${-n}` : `+${n}`);

/** One player for the whole site, so samples load once even when switching tunes. */
let sharedPlayer: Player | null = null;

/** "A2" for the second A section, "B" when there's only one B. */
function sectionName(chart: Chart, index: number): string {
  const label = chart.form[index].label;
  const same = chart.form.filter((s) => s.label === label).length;
  return same > 1 ? label + chart.form.slice(0, index + 1).filter((s) => s.label === label).length : label;
}

type Status = "idle" | "loading" | "playing";

/** What the band repeats until stopped: one form section, a run of bars, or nothing. */
type Loop = { section: number } | { range: BarRange } | null;

/**
 * How a new schedule takes over while playing: from the top (with the count-in), on the next beat
 * (a jump to another bar), in place at the bar that's playing (a loop turned on or off, a layout
 * change), or during the count-in, which keeps counting into the new place.
 */
type Entry = "top" | "jump" | "here" | "count-in";

const sectionStart = (section: number): PlayItem => ({ ref: { part: "form", section, bar: 0 }, chorus: 1 });

/**
 * A tune's page: the chart or lead sheet, the band and its settings. `learn` lays the same band and settings out as the
 * learn page, which hands the page (a `Session`) to its panel and drills.
 */
export function TunePage({
  chart,
  link = {},
  learn,
}: {
  chart: Chart;
  /** Settings from the address, for this visit only. */
  link?: LinkSettings;
  /** The learn page's layout: given the session, it returns the side panel and the drills. */
  learn?: (session: Session) => { side: ReactNode; strip: ReactNode };
}) {
  /** What the tune remembers, and with a shared link's settings on top for this visit. */
  const stored = useMemo(() => loadSettings(chart), [chart]);
  const initial = useMemo(() => withLink(stored, link), [stored, link]);
  /** The link whose values aren't remembered yet; emptied by Reset, which leaves nothing stored. */
  const linkNow = useRef(link);
  /** False once the page is left, so a load that finishes late doesn't start the band. */
  const alive = useRef(true);
  /** The band's style: the chart's own by default, any other on request. */
  const [styleId, setStyleId] = useState(playableStyle(chart, initial.style));
  const style = STYLES[playableStyle(chart, styleId)];
  /** The tune plays in its own style and its sections in more than one (Latin A's, a swing bridge). */
  const sectionStyles = style.id === chart.style && mixesStyles(chart);
  const chartKeyPc = keyPitchClass(chart.key);
  const minor = isMinorKey(chart.key);
  const bars = useMemo(() => chartBars(chart), [chart]);
  const headAvailable = hasHead(chart.id);
  // For the dev tools (scripts/record-site.js): each chart bar's printed lead-sheet number, by "part.section.bar".
  useEffect(() => {
    if (import.meta.env.DEV) (window as unknown as { __jazzStandSheet: unknown }).__jazzStandSheet = Object.fromEntries(bars.map((b) => [`${b.ref.part}.${b.ref.section}.${b.ref.bar}`, b.sheetNumber]));
  }, [bars]);
  /** A solo transcription: head, the solo as played, head; its own section of the site. */
  const transcription = chart.transcription;
  const perfAvailable = !!transcription && hasPerformance(chart.id);
  const player = useRef<Player | null>(sharedPlayer);
  const current = useRef<{ opts: PlaybackOptions; schedule: Schedule; style: Style; repeat: Repeat } | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);
  const [tempo, setTempo] = useState(initial.tempo);
  const [twoFeel, setTwoFeel] = useState(initial.twoFeel);
  // Passed to the schedule only when changed from the tune's default, so Steady keeps walking the heads unless the tune
  // itself asks for two (src/chart/twoFeel.ts; the default in two is the Varied band's, picked 2026-12-16).
  const twoFeelOpt = twoFeel === defaultTwoFeel(chart) ? undefined : twoFeel;
  const [variation, setVariation] = useState<Variation>(initial.variation);
  const [transposeSetting, setTranspose] = useState(initial.transpose);
  /** What a drill on the learn page changes for as long as it runs; never stored. */
  const [learnView, setLearnView] = useState<LearnView | null>(null);
  const transpose = learnView?.transpose ?? transposeSetting;
  // A transcription opens printed for its soloist's part (a tenor solo in the tenor's written pitch), unless a link or a
  // choice made on it says otherwise; other tunes share the player's instrument.
  const ownInstrument = transcription ? soloistInstrument(transcription.instrument) : undefined;
  const [instrumentId, setInstrumentId] = useState(
    () => link.instrument ?? (ownInstrument ? (storedInstrument(soloInstrumentKey(chart.id)) ?? ownInstrument) : readInstrument()),
  );
  const linkedInstrument = useRef(link.instrument);
  // A transcription is head, solo, head: three choruses, the solo one chorus however long.
  const [repeat, setRepeat] = useState<Repeat>(transcription ? 3 : initial.choruses);
  /** Live: choruses repeat until the play button is pressed, then the band finishes the chorus and ends. */
  const [liveSetting, setLive] = useState(!transcription && initial.live && initial.choruses === "loop");
  const live = liveSetting && repeat === "loop";
  /** Live, after the press: the band is finishing its chorus. */
  const [finishing, setFinishing] = useState(false);
  const [countInSetting, setCountInBars] = useState<CountIn>(initial.countIn);
  const countInBars = countInBarsFor(countInSetting, tempo, chart.beatsPerBar);
  const countIn = countInBars > 0;
  /** Set by a resume from a pause: one bar is enough to come back in. */
  const shortCountIn = useRef(false);
  const [intro, setIntro] = useState(initial.intro);
  const [ending, setEnding] = useState(initial.ending);
  const [clickMode, setClickMode] = useState<ClickMode>(initial.click);
  const [speedUp, setSpeedUp] = useState<SpeedUp>(initial.speedUp);
  /** Read by the player's callbacks, which outlive a render. */
  const speedUpNow = useRef(speedUp);
  speedUpNow.current = speedUp;
  const [keyStep, setKeyStep] = useState<KeyStep>(initial.keyStep);
  const [trade, setTrade] = useState<TradeMode>(initial.trade);
  // "Solo only" is a transcription's setting; a normal tune's Melody menu has no such choice.
  const [melodySetting, setMelody] = useState<MelodyMode>(initial.melody === "solos" && !chart.transcription ? "off" : initial.melody);
  const melody = learnView?.melody ?? melodySetting;
  /** The head's notes by printed measure, read when the melody is on. */
  const measures = useRef<MelodyNote[][] | null>(null);
  const [measuresReady, setMeasuresReady] = useState(false);
  const melodyOpts = () => (headAvailable && melody !== "off" && measures.current ? { mode: melody, measures: measures.current } : undefined);
  const [timing, setTiming] = useState<Timing>(initial.timing);
  const [dynamics, setDynamics] = useState<Dynamics>(initial.dynamics);
  const [leftHand, setLeftHand] = useState(initial.leftHand);
  const [recordBand, setRecordBand] = useState(initial.recordBand);
  /** The transcription's performance (the solo as played), read when the page opens. */
  const perf = useRef<Performance | null>(null);
  const [perfReady, setPerfReady] = useState(false);
  const hasLeftHand = perfReady && !!perf.current?.notes.some((n) => n.hand === "lh");
  // The record's own bass and drums, where the transcription holds them.
  const recordHas = perfReady ? recordParts(perf.current) : [];
  const perfOpts = () => (perf.current ? { data: perf.current, timing, dynamics, leftHand: leftHand && hasLeftHand, band: recordBand && recordHas.length > 0 } : undefined);
  const [chordsShown, setChordsShown] = useState<ChordsShown>(initial.chords);
  const [metronome, setMetronome] = useState(false);
  const [showScales, setShowScales] = useState(initial.showScales);
  /** Chord tones and scales on a keyboard for the chord sounding and the next, above the player bar. */
  const [showHints, setShowHints] = useState(initial.hints);
  const [chordView, setChordView] = useState<ChordView>(readChordView);
  useEffect(() => store(CHORD_VIEW_KEY, chordView), [chordView]);
  /** The guide-tone line: printed under the chords, and played by the band's piano. */
  const [guideMode, setGuideMode] = useState<GuideMode>(initial.guide);
  const guideLine = useMemo(() => (guideMode === "off" ? null : chartGuide(chart)), [chart, guideMode]);
  /** One line under the chords at a time: scale names or guide tones (shown, or played too). Scales are the chord view's only. */
  const underChords: UnderChords = guideMode !== "off" ? guideMode : showScales ? "scales" : "off";
  const setUnderChords = (v: UnderChords) => {
    setShowScales(v === "scales");
    setGuideMode(v === "scales" ? "off" : v);
  };
  /** Which of More's groups are open, for every tune. */
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(readStored(GROUPS_KEY) ?? "{}");
    } catch {
      return {};
    }
  });
  const toggleGroup = (id: string, open: boolean) =>
    setOpenGroups((g) => {
      const next = { ...g, [id]: open };
      store(GROUPS_KEY, JSON.stringify(next));
      return next;
    });
  const [view, setView] = useState<View>(initial.view);
  const [loop, setLoop] = useState<Loop>(null);
  const loopSection = loop && "section" in loop ? loop.section : null;
  const loopRange = loop && "range" in loop ? loop.range : null;
  const rangeNumbers = useMemo(() => (loopRange ? rangeBars(chart, loopRange) : []), [chart, loopRange]);
  /** The last bar the user clicked, so Loop knows which section they mean. */
  const [picked, setPicked] = useState<BarRef | null>(null);
  const [mix, setMix] = useState(initial.mix);
  /** A part is silent when the mixer keeps it so, or a drill does. */
  const forcedMute = learnView?.mute;
  const muteOf = (t: Mixable) => effectiveMute(mix, t) || !!forcedMute?.includes(t);
  const [position, setPosition] = useState<Position | null>(null);
  /** The beat last reported, for swapping a schedule in at the bar that's sounding. */
  const positionNow = useRef<Position | null>(null);
  /** While a jump waits for the next beat, the bar it goes to, shown until the band gets there. */
  const [arriving, setArrivingState] = useState<PlayItem | null>(null);
  const arrivingNow = useRef<PlayItem | null>(null);
  const setArriving = (item: PlayItem | null) => {
    arrivingNow.current = item;
    setArrivingState(item);
  };
  const [loops, setLoops] = useState(0);
  /** Where the band was last sent, so the chord hints show it while the sounds load, not after. */
  const [heading, setHeading] = useState<PlayItem | null>(null);
  const hidePlace = !!learnView?.hidePlace;
  const [muted, setMuted] = useState(() => readMuted());
  const [volume, setVolume] = useState(() => readVolume());
  /** Letter, digit and punctuation shortcuts; off for people who type by voice or switch (WCAG 2.1.4). */
  const [singleKeys, setSingleKeys] = useState(() => readStored(SHORTCUTS_KEY) !== "0");
  const [helpOpen, setHelpOpen] = useState(false);
  /** Where the band starts when Play is pressed: the bar it was paused on, or null for the top. */
  const [cueState, setCueState] = useState<PlayItem | null>(null);
  /** The cue as of the last key press, which can be ahead of the rendered state. */
  const cueNow = useRef<PlayItem | null>(null);
  const cue = cueState;
  const setCue = (item: PlayItem | null) => {
    cueNow.current = item;
    setCueState(item);
  };
  /** While playing, the bar the arrow keys are taking the band to, shown until it restarts there. */
  const [jump, setJump] = useState<PlayItem | null>(null);
  const pending = useRef<{ item: PlayItem; loop: Loop; countIn: boolean } | null>(null);
  const pendingTimer = useRef<number | null>(null);
  /** Read out to screen readers after a keyboard move. */
  // A counter with the text, so saying the same thing twice (Home, then Home again) is read out again.
  const [announced, setAnnounced] = useState({ text: "", n: 0 });
  const setAnnounce = useCallback((text: string) => setAnnounced((a) => ({ text, n: a.n + 1 })), []);

  useEffect(() => {
    sharedPlayer?.setMasterMute(muted);
    store(MUTE_KEY, muted ? "1" : "0");
  }, [muted]);
  useEffect(() => {
    sharedPlayer?.setMasterLevel(volume);
    store(VOLUME_KEY, String(volume));
  }, [volume]);
  // Each tune remembers its own settings.
  useEffect(() => {
    saveSettings(chart, rememberable({ tempo, transpose: transposeSetting, style: styleId, choruses: repeat, live, countIn: countInSetting, twoFeel, variation, intro, ending, view, click: clickMode, showScales, hints: showHints, guide: guideMode, speedUp, keyStep, trade, chords: chordsShown, melody: melodySetting, timing, dynamics, leftHand, recordBand, mix }, stored, linkNow.current));
  }, [chart, tempo, transposeSetting, styleId, repeat, live, countInSetting, twoFeel, variation, intro, ending, view, clickMode, showScales, showHints, guideMode, speedUp, keyStep, trade, chordsShown, melodySetting, timing, dynamics, leftHand, recordBand, mix]);
  useEffect(() => {
    // An instrument that came from a link isn't remembered until the player picks one.
    if (linkedInstrument.current === instrumentId) return;
    linkedInstrument.current = undefined;
    if (ownInstrument) {
      // the default isn't a choice: stored only once it differs from the soloist's part or one was stored before
      if (instrumentId !== ownInstrument || readStored(soloInstrumentKey(chart.id)) !== null) store(soloInstrumentKey(chart.id), instrumentId);
    } else store(INSTRUMENT_KEY, instrumentId);
  }, [instrumentId, ownInstrument, chart.id]);
  useEffect(() => store(SHORTCUTS_KEY, singleKeys ? "1" : "0"), [singleKeys]);

  const instrument = INSTRUMENTS.find((i) => i.id === instrumentId)!;
  const playing = status === "playing";
  useWakeLock(playing);

  const getPlayer = () => {
    if (!sharedPlayer) sharedPlayer = new Player();
    const p = sharedPlayer;
    p.onPosition = (pos) => {
      positionNow.current = pos;
      setPosition(pos);
      // The first beat of the schedule a jump went to: the band is there.
      if (arrivingNow.current && (!pos || pos.schedule === current.current?.schedule)) setArriving(null);
    };
    // Every pass of a loop (the player calls this from a Transport event, not from the playhead) can raise the tempo.
    p.onPass = () => {
      if (speedUpNow.current > 0) setTempo((t) => raisedTempo(t, speedUpNow.current));
    };
    // So does each new chorus of a run that doesn't loop (from a Transport event too, so it counts in a background tab).
    p.onChorus = () => {
      if (speedUpNow.current > 0) setTempo((t) => raisedTempo(t, speedUpNow.current));
    };
    // A wrap goes back a whole key cycle of choruses, so the chorus count on screen moves on by that many.
    p.onLoop = () => setLoops((n) => n + (current.current?.schedule.cycle ?? 1));
    p.onEnd = (finished) => {
      // A jump the arrows queued just before the end would start the band again.
      cancelPending();
      positionNow.current = null;
      setArriving(null);
      setStatus("idle");
      setFinishing(false);
      current.current = null;
      if (finished) setCue(null);
    };
    player.current = p;
    return p;
  };

  // The sounds load as the tune opens (fetching and decoding need no user gesture), so Play
  // only has to start the audio. A failure shows when Play is pressed, which waits on the same files.
  useEffect(() => {
    getPlayer().preload().catch(() => {});
    // a transcribed horn's line plays on its own samples, fetched only on its page
    const sound = soloistSound(transcription?.instrument);
    if (sound) getPlayer().needSound(sound).catch(() => {});
  }, [transcription?.instrument]);

  // Remember when this tune was opened, for the library's "Recently opened" order.
  useEffect(() => recordOpened(chart.id), [chart.id]);

  // Leaving the tune stops the band.
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (pendingTimer.current !== null) window.clearTimeout(pendingTimer.current);
      pendingTimer.current = null;
      pending.current = null;
      if (sharedPlayer?.playing) sharedPlayer.stop();
    };
  }, []);

  // The head's notes load when the melody is switched on (also while playing, which then rebuilds).
  useEffect(() => {
    if (!headAvailable || melody === "off") return;
    let wanted = true;
    loadMelody(chart.id).then((m) => {
      if (!wanted) return;
      if (!m) setError("Couldn't read this tune's melody, so the band plays without it.");
      measures.current = m;
      setMeasuresReady(true);
    });
    return () => {
      wanted = false;
    };
  }, [chart.id, headAvailable, melody]);

  // A transcription's performance loads with the page (the left hand plays whatever the melody does).
  useEffect(() => {
    if (!perfAvailable) return;
    let wanted = true;
    loadPerformance(chart.id).then((p) => {
      if (!wanted) return;
      if (!p) setError("Couldn't read this solo as played, so it plays as written.");
      perf.current = p;
      setPerfReady(true);
    });
    return () => {
      wanted = false;
    };
  }, [chart.id, perfAvailable]);

  /** Bumped by each start and by a cancel, so a start still waiting on the sounds knows it was replaced. */
  const startTicket = useRef(0);
  const start = useCallback(
    async (opts: Omit<PlaybackOptions, "choruses" | "transpose" | "tempo" | "twoFeel" | "variation" | "countInBars" | "intro" | "ending" | "keyStep" | "trade" | "melody" | "performance">, choruses: Repeat = repeat, entry: Entry = "top") => {
      const p = getPlayer();
      // While playing the sounds are in, so a jump or a swap doesn't flash "Loading" or disable Play.
      const swap = entry !== "top" && p.playing;
      if (!swap) {
        setError(null);
        setStatus("loading");
      }
      const ticket = ++startTicket.current;
      try {
        await p.load();
      } catch (e) {
        console.error(e);
        if (!alive.current) return;
        setError("Couldn't load the instrument sounds. Reload the page to try again.");
        setStatus("idle");
        return;
      }
      if (headAvailable && melody !== "off") measures.current = await loadMelody(chart.id);
      if (perfAvailable) perf.current = await loadPerformance(chart.id);
      // The page was left while the sounds loaded, or Home or Play cancelled this start: there is nothing to play along with.
      if (!alive.current) return;
      if (ticket !== startTicket.current) return;
      (Object.keys(mix) as Mixable[]).forEach((t) => {
        p.setVolume(t, mix[t].level);
        p.setMute(t, muteOf(t));
      });
      const bars = (shortCountIn.current ? Math.min(1, countInBars) : countInBars) as 0 | 1 | 2;
      shortCountIn.current = false;
      const full: PlaybackOptions = { ...opts, countInBars: opts.countIn ? bars : 0, intro, ending, keyStep, trade, melody: melodyOpts(), performance: perfOpts(), guide: guideMode === "played", choruses, transpose, tempo, twoFeel: twoFeelOpt, variation };
      const schedule = buildSchedule(chart, style, full);
      current.current = { opts: full, schedule, style, repeat };
      p.metronomeOn = metronome;
      p.clickMode = clickMode;
      p.setMasterLevel(volume);
      p.setMasterMute(muted);
      p.setTempo(tempo);
      if (!swap || !p.playing) p.play(schedule);
      else if (entry === "jump") {
        p.jumpTo(schedule);
        setArriving(full.start ?? null);
      } else if (entry === "here") {
        // The new schedule's first bar is the one sounding: put its downbeat where that bar began. It takes over on the next beat.
        const pos = positionNow.current;
        p.swapTo(schedule, pos ? pos.origin + pos.schedule.bars[pos.bar].startBeat : p.origin);
      } else p.setSchedule(schedule);
      setLoops(0);
      setFinishing(false);
      setCue(null);
      setStatus("playing");
    },
    [chart, style, mix, forcedMute, repeat, countInBars, intro, ending, keyStep, trade, melody, guideMode, headAvailable, perfAvailable, perfReady, timing, dynamics, leftHand, hasLeftHand, recordBand, recordHas.length, transpose, metronome, clickMode, tempo, twoFeel, variation, muted, volume],
  );


  // Changes that apply while playing.
  useEffect(() => player.current?.setTempo(tempo), [tempo]);
  useEffect(() => {
    if (player.current) player.current.metronomeOn = metronome;
  }, [metronome]);
  useEffect(() => {
    if (player.current) player.current.clickMode = clickMode;
  }, [clickMode]);
  // Key, style and feel changes rebuild the notes in place; the Transport keeps its position.
  // A tempo change rebuilds once the presses settle, so the swing and comping fit the new tempo.
  useEffect(() => {
    const c = current.current;
    if (!playing || !c) return;
    const m = melodyOpts();
    const p = perfOpts();
    const samePerf = c.opts.performance?.data === p?.data && c.opts.performance?.timing === p?.timing && c.opts.performance?.dynamics === p?.dynamics && c.opts.performance?.leftHand === p?.leftHand && c.opts.performance?.band === p?.band;
    const sameForm = (c.opts.intro !== false) === intro && (c.opts.ending !== false) === ending;
    const sameShape = sameForm && samePerf && c.opts.melody?.mode === m?.mode && c.opts.melody?.measures === m?.measures && c.opts.transpose === transpose && c.opts.keyStep === keyStep && c.opts.trade === trade && !!c.opts.guide === (guideMode === "played") && c.style === style && c.opts.twoFeel === twoFeelOpt && c.opts.variation === variation && c.repeat === repeat;
    if (sameShape && c.opts.tempo === tempo) return;
    const rebuild = () => {
      const now = current.current;
      if (!now || !player.current?.playing) return;
      let choruses = now.opts.choruses;
      const looped = now.opts.loopSection != null || !!now.opts.loopRange;
      // Restart at this bar (no count-in) with the schedule's bars laid out another way.
      const restart = (withChoruses: Repeat) => {
        current.current = { ...now, repeat };
        const here = placeNow();
        if (!here) return false;
        keys.current.begin(here, false, loopOf(now.opts), withChoruses, nowBar?.countIn ? "count-in" : "here");
        return true;
      };
      // The intro or ending switched on or off: the performance is laid out again from this bar.
      if ((now.opts.intro !== false) !== intro || (now.opts.ending !== false) !== ending) {
        const here = placeNow();
        if (here?.ref.part === "intro" && !intro) {
          keys.current.begin(sectionStart(0), false, loopOf(now.opts), now.opts.choruses, nowBar?.countIn ? "count-in" : "jump");
          return;
        }
        if (here?.ref.part !== "ending" && restart(now.opts.choruses)) return;
      }
      if (now.repeat !== repeat && !looped) {
        if (repeat === "loop" || now.repeat === "loop") {
          // Chorus numbers mean something different when they repeat until stopped, so carry on from this bar.
          if (restart(repeat)) return;
          // Still counting in from the top: there's no place to keep, so build with the new choruses.
          choruses = repeat;
        } else if (typeof repeat === "number") {
          const part = nowBar?.ref?.part;
          const at = part === "form" ? nowBar!.chorus : part === "ending" ? (now.opts.choruses as number) : 1;
          choruses = chorusesFor(repeat, at);
          // The band keeps its place only if the bars before and in this chorus stay as they are: a head chorus
          // holds other sections than a solo one, and the ending moves when choruses are added before it.
          const moved = part === "ending" ? choruses !== now.opts.choruses : part === "form" && typeof now.opts.choruses === "number" && chorusLayoutChanges(chart, now.opts.choruses, choruses, at);
          if (moved && restart(choruses)) return;
        }
      }
      // A different key step changes how many choruses a loop lays out, so the loop starts over from this bar.
      if (now.schedule.loop && now.opts.keyStep !== keyStep && keyCycle(now.opts.keyStep ?? 0) !== keyCycle(keyStep) && restart(now.opts.choruses)) return;
      const opts = { ...now.opts, choruses, transpose, keyStep, trade, melody: melodyOpts(), performance: perfOpts(), guide: guideMode === "played", tempo, twoFeel: twoFeelOpt, variation };
      const schedule = buildSchedule(chart, style, opts);
      current.current = { opts, schedule, style, repeat };
      player.current.swapTo(schedule);
    };
    if (!sameShape) return rebuild();
    const id = window.setTimeout(rebuild, 400);
    return () => window.clearTimeout(id);
  }, [chart, style, transpose, keyStep, trade, melody, guideMode, measuresReady, perfReady, timing, dynamics, leftHand, recordBand, tempo, twoFeel, variation, repeat, intro, ending, playing]);

  const schedule = current.current?.schedule ?? null;
  const totalBeats = useMemo(
    () => performanceBeats(chart, { choruses: repeat === "loop" ? 1 : repeat, countInBars, intro, ending }),
    [chart, repeat, countInBars, intro, ending],
  );
  /** The bar sounding, in the schedule its beat came from (a jump's old schedule plays on until the next beat). */
  const nowBar = position ? (position.schedule.bars[position.bar] ?? null) : null;

  const looping = current.current?.opts.loopSection != null || current.current?.opts.loopRange != null;
  /**
   * The chorus a bar is in. A loop's bars are numbered from where it started and the schedule
   * repeats a key cycle of them, so each wrap adds that many (`loops`).
   * This reads the schedule that is playing, not the Choruses setting, which may just have changed.
   */
  const realChorus = (chorus: number) => ((current.current?.schedule.loop || current.current?.opts.liveEnd != null) && chorus > 0 ? chorus + loops : chorus);
  /** How many choruses the schedule that's playing has (what the ending's key and "of N" go by), else the setting. */
  const builtChoruses = useMemo(() => (schedule ? Math.max(1, ...schedule.bars.map((b) => b.chorus)) : typeof repeat === "number" ? repeat : 1), [schedule, repeat]);

  // With key cycling the key follows the chorus that's playing (or the one the band will start in).
  const chorusKey = (ref: BarRef, chorus: number) => (ref.part === "form" ? chorus || 1 : ref.part === "ending" ? builtChoruses : 1);
  const placeShown: PlayItem | null = nowBar?.ref
    ? { ref: nowBar.ref, chorus: realChorus(nowBar.chorus) }
    : nowBar?.countIn
      ? (current.current?.opts.start ?? null)
      : status === "idle"
        ? cue
        : null;
  /** Half steps from the original key of the music on show. */
  const shownTranspose = chorusTranspose(transpose, keyStep, placeShown ? chorusKey(placeShown.ref, placeShown.chorus) : 1);
  const shift = fold(shownTranspose + instrument.offset);
  const printedKeyPc = (chartKeyPc + shift + 12) % 12;
  /** The major key the printed chords are spelled in (the relative major for a minor tune). */
  const printedSpellPc = spellingPc(printedKeyPc, minor);
  const concertKeyPc = (chartKeyPc + shownTranspose + 12) % 12;

  /**
   * Start the band at a bar (null: the top, or the looped section's first bar).
   * `choruses` is how many to build (the current count unless the band is finishing a chorus
   * after the count was lowered). A loop, or choruses until stopped, builds from the chorus
   * it starts in, and the readout counts on from there.
   */
  const begin = (item: PlayItem | null, withCountIn: boolean, toLoop: Loop, choruses: Repeat = repeat, entry?: Entry) => {
    // While playing: on the next beat, or into the count-in that is running.
    const how: Entry = entry ?? (!playing ? "top" : nowBar?.countIn ? "count-in" : "jump");
    let from = item ?? loopStart(toLoop);
    // Loops and choruses until stopped number their choruses from the one they start in, so a later one starts as itself.
    if (from && toLoop !== null) from = { ...from, chorus: from.ref.part === "form" ? Math.max(1, from.chorus) : 0 };
    else if (from && typeof choruses === "number" && from.chorus > choruses) from = { ...from, chorus: choruses };
    setHeading(from);
    void start(
      {
        countIn: how === "count-in" || withCountIn,
        loopSection: toLoop && "section" in toLoop ? toLoop.section : null,
        loopRange: toLoop && "range" in toLoop ? toLoop.range : null,
        start: from,
      },
      choruses,
      how,
    );
  };

  /** The loop an option set repeats. */
  const loopOf = (o: PlaybackOptions): Loop => (o.loopSection != null ? { section: o.loopSection } : o.loopRange ? { range: o.loopRange } : null);

  /** The first bar of a loop. */
  const loopStart = (l: Loop): PlayItem | null => {
    if (!l) return null;
    if ("section" in l) return sectionStart(l.section);
    const first = rangeBars(chart, l.range)[0];
    return first ? { ref: first.ref, chorus: 1 } : null;
  };

  /** Whether a bar is inside a loop. */
  const inLoop = (ref: BarRef, l: Loop) => {
    if (!l) return false;
    if ("section" in l) return ref.part === "form" && ref.section === l.section;
    return rangeBars(chart, l.range).some((b) => sameRef(b.ref, ref));
  };

  /** The bar that's playing (or that the count-in leads into), as a place to come back to. */
  const placeNow = (): PlayItem | null => {
    if (nowBar?.ref) return { ref: nowBar.ref, chorus: realChorus(nowBar.chorus) };
    const target = current.current?.opts.start;
    return target ? { ref: target.ref, chorus: target.chorus } : null;
  };

  /** Live: the band finishes the chorus it's in (the first one, from the count-in or intro), plays the ending and stops. */
  const finishChorus = () => {
    const c = current.current;
    const p = player.current;
    if (!c || !p) return;
    const form = c.schedule.bars.filter((b) => b.ref?.part === "form");
    const chorus = nowBar?.ref?.part === "form" ? nowBar.chorus : (form[0]?.chorus ?? 1);
    cancelPending();
    const opts = { ...c.opts, liveEnd: chorus };
    const schedule = buildSchedule(chart, c.style, opts);
    current.current = { ...c, opts, schedule };
    p.setSchedule(schedule);
    setFinishing(true);
    setAnnounce("Ending after this chorus");
  };

  /** Stop the band and keep its place, to play on from there. */
  const pause = () => {
    // A jump still waiting to be made becomes the cue; either way it doesn't restart the band after the pause.
    const target = pending.current?.item ?? arrivingNow.current ?? placeNow();
    cancelPending();
    setCue(target);
    player.current?.stop();
  };

  /** Space: pause and keep the place, or play from it. Live: the first press ends the tune after the chorus, a second stops now. */
  const toggle = () => {
    // While the audio export sets up its render, Tone's context is the render's: the band waits.
    if (exportingNow.current === "audio" && status !== "playing") return;
    // A second press while the sounds load cancels the start.
    if (status === "loading") {
      startTicket.current++;
      setStatus("idle");
      return;
    }
    const sectionLooped = current.current?.opts.loopSection != null || !!current.current?.opts.loopRange;
    if (status === "playing" && live && !finishing && !sectionLooped && current.current?.opts.choruses === "loop") {
      finishChorus();
      return;
    }
    if (status === "playing") return pause();
    const outside = loop !== null && cue && !inLoop(cue.ref, loop);
    shortCountIn.current = !outside && cue !== null;
    begin(outside ? null : cue, countIn, loop);
  };

  /** Drop a jump the arrow keys have queued (its 200 ms timer included). */
  const cancelPending = () => {
    if (pendingTimer.current !== null) window.clearTimeout(pendingTimer.current);
    pendingTimer.current = null;
    pending.current = null;
    setJump(null);
  };

  /** Home: back to the start (of the loop, when looping). Playing, the band goes there on the next beat. */
  const toStart = () => {
    cancelPending();
    setCue(null);
    if (status === "loading") {
      startTicket.current++;
      setStatus("idle");
      return;
    }
    if (playing) {
      setAnnounce("From the top");
      begin(loopStart(loop), false, loop);
    }
  };

  /**
   * Move to a bar from the keyboard. Stopped: move the cue. Playing: show it now and
   * restart there once the keys have been quiet for 200 ms, so holding an arrow
   * scrubs instead of restarting on every bar. During the count-in, count in again.
   */
  const go = (target: PlayItem, toLoop: Loop) => {
    // In a loop the order is one pass long: carry on in the chorus (so the key) the band is in.
    const item = toLoop !== null && target.ref.part === "form" ? { ...target, chorus: Math.max(1, fromHere()?.chorus ?? 1) } : target;
    // Shift-click loops from the last place chosen, by the keys as by a click.
    setPicked(item.ref);
    setAnnounce(describe(item.ref, item.chorus, toLoop !== null));
    if (!playing) {
      setCue(item);
      return;
    }
    pending.current = { item, loop: toLoop, countIn: !!nowBar?.countIn && countIn };
    setJump(item);
    if (pendingTimer.current !== null) window.clearTimeout(pendingTimer.current);
    pendingTimer.current = window.setTimeout(() => {
      const p = pending.current;
      pending.current = null;
      pendingTimer.current = null;
      setJump(null);
      if (p) keys.current.begin(p.item, p.countIn, p.loop);
    }, 200);
  };

  const fromHere = (): PlayItem | null => pending.current?.item ?? (playing ? placeNow() : cueNow.current);

  /** Left and Right: a bar back or on, in playing order; inside a loop they wrap. */
  const move = (delta: number) => {
    const from = fromHere();
    const order = loopRange ? rangeOrder(chart, loopRange, 1) : navOrder(chart, repeat, loopSection, from?.chorus ?? 1, intro, ending);
    go(stepBar(order, from, delta, loop !== null), loop);
  };

  /** Shift with Left or Right: a section back or on; when looping, loop the next or previous section. */
  const moveSection = (delta: number) => {
    if (loopRange) {
      // A run of bars moves by its own length, so bars 9-12 become 13-16.
      const run = rangeBars(chart, loopRange);
      const all = bars.filter((b) => b.ref.part !== "ending");
      const at = run.length ? all.findIndex((b) => sameRef(b.ref, run[0].ref)) : -1;
      if (at < 0) return;
      const to = Math.min(all.length - run.length, Math.max(0, at + delta * run.length));
      if (to === at) return;
      const range = { from: all[to].ref, to: all[to + run.length - 1].ref };
      setLoop({ range });
      go({ ref: all[to].ref, chorus: 1 }, { range });
      return;
    }
    if (loopSection !== null) {
      const next = Math.min(chart.form.length - 1, Math.max(0, loopSection + delta));
      setLoop({ section: next });
      go(sectionStart(next), { section: next });
      return;
    }
    const from = fromHere();
    go(stepSection(navOrder(chart, repeat, null, from?.chorus ?? 1, intro, ending), from, delta), null);
  };

  const playFrom = (ref: BarRef, toLoop: Loop, entry?: Entry, inChorus?: number) => {
    const chorus = ref.part === "form" ? (inChorus ?? (playing && nowBar?.ref ? realChorus(nowBar.chorus) : (cue?.chorus || 1))) : 0;
    begin({ ref, chorus }, playing ? false : countIn, toLoop, repeat, entry);
  };

  /**
   * While playing, carry on with a different loop (or none) without a break: from the bar that's
   * sounding when it's in the new loop, else from the loop's start on the next beat. In the count-in,
   * count into the place it was counting into, or the loop's start.
   */
  const relayLoop = (toLoop: Loop) => {
    if (nowBar?.countIn) {
      const target = current.current?.opts.start ?? null;
      const keep = target && (toLoop === null || inLoop(target.ref, toLoop));
      begin(keep ? target : loopStart(toLoop), true, toLoop, repeat, "count-in");
      return;
    }
    const here = nowBar?.ref;
    // Leaving a loop carries on in the chorus the loop was in: its passes are practice, not choruses of the
    // tune (with a key each chorus the passes moved the key, so the band stays in the chorus it reached).
    const stayIn = toLoop === null && keyStep === 0 && nowBar?.ref?.part === "form" ? Math.max(1, nowBar.chorus) : undefined;
    if (here && (toLoop === null || inLoop(here, toLoop))) playFrom(here, toLoop, "here", stayIn);
    else begin(loopStart(toLoop), false, toLoop);
  };

  const onBar = (ref: BarRef) => {
    if (learnView?.onBar) return learnView.onBar(ref);
    setPicked(ref);
    const keepLoop = loop !== null && inLoop(ref, loop);
    if (!keepLoop && loop !== null) setLoop(null);
    playFrom(ref, keepLoop ? loop : null);
  };

  /** Shift-click, or a press and hold on touch: loop from the bar last clicked to this one. */
  const onRange = (ref: BarRef) => {
    if (!picked || learnView?.onBar) return onBar(ref);
    const range = { from: picked, to: ref };
    const first = rangeBars(chart, range)[0];
    if (!first) return onBar(ref);
    setLoop({ range });
    // Playing inside the new range: loop it from here without a break.
    if (playing) return relayLoop({ range });
    begin({ ref: first.ref, chorus: 1 }, countIn, { range });
  };

  /** Stop looping, and carry on from the same bar when playing. */
  const clearLoop = () => {
    if (!loop) return;
    cancelPending();
    setLoop(null);
    if (playing) relayLoop(null);
  };

  /** Loop the section that's playing, or the one last clicked; again to stop looping. */
  const toggleLoop = (section?: number) => {
    if (section === undefined && loopRange) return clearLoop();
    const here = nowBar?.ref ?? cue?.ref ?? picked;
    const target = section ?? (here?.part === "form" ? here.section : 0);
    const next = loopSection === target ? null : target;
    const nextLoop: Loop = next === null ? null : { section: next };
    setLoop(nextLoop);
    if (!playing) {
      // A rehearsal letter plays its section looped, as a bar plays from itself; L only sets the loop up.
      if (section !== undefined && next !== null) return begin(sectionStart(next), countIn, nextLoop);
      if (next !== null && cue && !(cue.ref.part === "form" && cue.ref.section === next)) setCue(sectionStart(next));
      return;
    }
    cancelPending();
    relayLoop(nextLoop);
  };

  /** Every bar of the performance in order: intro, all the choruses, ending (one chorus when they repeat until stopped). */
  const performance = useMemo(
    () => (repeat === "loop" ? playOrder(chart, 1, intro, false, false) : playOrder(chart, repeat, intro, ending, true)),
    [chart, repeat, intro, ending],
  );

  /** The progress line: go to the bar that fraction of the way through the whole performance, in its chorus. */
  const onSeek = (fraction: number) => {
    const item = itemAtFraction(performance, fraction);
    setPicked(item.ref);
    const keepLoop = loop !== null && inLoop(item.ref, loop);
    if (!keepLoop && loop !== null) setLoop(null);
    begin(item, playing ? false : countIn, keepLoop ? loop : null);
  };

  /** Keys on the progress line: a bar, a section, or the start or end. */
  const onStep = (kind: ProgressStep) => {
    if (kind === "bar-back" || kind === "bar-on") return move(kind === "bar-on" ? 1 : -1);
    if (kind === "section-back" || kind === "section-on") return moveSection(kind === "section-on" ? 1 : -1);
    const from = fromHere();
    const order = loopRange ? rangeOrder(chart, loopRange, 1) : repeat === "loop" && loopSection === null ? performance : navOrder(chart, repeat, loopSection, from?.chorus ?? 1, intro, ending);
    go(kind === "start" ? order[0] : order[order.length - 1], loop);
  };

  const changeMix = (track: Mixable, state: MixState) => setMix((m) => ({ ...m, [track]: state }));
  const changePreset = (id: string) => {
    const preset = PRESETS.find((p) => p.id === id);
    if (preset) setMix((m) => applyPreset(m, preset, bandFor(chart, style)));
  };
  // The mixer's state goes to the player as it changes, even while playing.
  useEffect(() => {
    (Object.keys(mix) as Mixable[]).forEach((t) => {
      player.current?.setVolume(t, mix[t].level);
      player.current?.setMute(t, muteOf(t));
    });
  }, [mix, forcedMute]);

  const [copied, setCopied] = useState<"copied" | "address" | null>(null);
  const copiedTimer = useRef<number | null>(null);
  useEffect(() => () => {
    if (copiedTimer.current !== null) window.clearTimeout(copiedTimer.current);
  }, []);
  /** Copy a link to this tune with the tempo, key, style, instrument and choruses on screen. */
  const copyLink = async () => {
    const url = shareUrl(window.location.origin + href("/"), chart.id, { tempo, transpose: transposeSetting, style: styleId, instrument: instrumentId, choruses: repeat, trade, chords: chordsShown, melody: melodySetting, live, keyStep, variation, countIn: countInSetting, ...(transcription && { timing, dynamics, leftHand, recordBand, route: "solo" as const }) });
    try {
      await navigator.clipboard.writeText(url);
      setCopied("copied");
    } catch {
      // No clipboard (blocked or not allowed): put the link in the address bar to copy from there.
      window.history.replaceState(null, "", url);
      setCopied("address");
    }
    if (copiedTimer.current !== null) window.clearTimeout(copiedTimer.current);
    copiedTimer.current = window.setTimeout(() => setCopied(null), 2500);
  };

  /** What an export is rendering, so a second press waits and Play stays out of the render's way. */
  const [exporting, setExporting] = useState<"audio" | "midi" | null>(null);
  const exportingNow = useRef<"audio" | "midi" | null>(null);
  /** The run as set, from the top, for an export: a loop or choruses until stopped as `EXPORT_PASSES` passes or choruses. */
  const exportSchedule = async () => {
    if (headAvailable && melody !== "off") measures.current = await loadMelody(chart.id);
    if (perfAvailable) perf.current = await loadPerformance(chart.id);
    const opts: PlaybackOptions = {
      choruses: repeat === "loop" ? EXPORT_PASSES : repeat,
      countIn: countInBars > 0,
      countInBars,
      start: null,
      loopSection,
      loopRange,
      intro,
      ending,
      keyStep,
      trade,
      melody: melodyOpts(),
      performance: perfOpts(),
      guide: guideMode === "played",
      transpose,
      tempo,
      twoFeel: twoFeelOpt,
      variation,
    };
    return buildSchedule(chart, style, opts);
  };
  /** Save bytes as a file in the browser's downloads. */
  const download = (bytes: Uint8Array, type: string, file: string) => {
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type }));
    const a = document.createElement("a");
    a.href = url;
    a.download = file;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  /** Export the backing track as set: audio rendered offline from the same schedule as playback, or MIDI. */
  const exportAs = async (kind: "audio" | "midi") => {
    if (exportingNow.current) return;
    exportingNow.current = kind;
    setExporting(kind);
    setError(null);
    try {
      const levels = Object.fromEntries((Object.keys(mix) as Mixable[]).map((t) => [t, effectiveMute(mix, t) ? 0 : mix[t].level]));
      const name = exportName(chart.title, tempo, keyLabel((chartKeyPc + transpose + 12) % 12, minor));
      const [{ scheduleToMidi }, schedule] = await Promise.all([import("../audio/midi"), exportSchedule()]);
      if (kind === "midi") download(scheduleToMidi(schedule, { bpm: tempo, title: chart.title, levels, metronome, clickMode }), "audio/midi", `${name}.mid`);
      else {
        // The offline render takes Tone's context while it sets up, so the band stops (and keeps its place, as a pause does).
        if (player.current?.playing) pause();
        const [{ renderAudio }, { encodeWav }, files] = await Promise.all([import("../audio/render"), import("../audio/wav"), getPlayer().files()]);
        const audio = await renderAudio(files, schedule, { bpm: tempo, levels, metronome, clickMode });
        download(encodeWav([audio.getChannelData(0), audio.getChannelData(1)], audio.sampleRate), "audio/wav", `${name}.wav`);
      }
    } catch (e) {
      console.error(e);
      if (alive.current) setError(kind === "audio" ? "Couldn't render the audio. Try again, or export MIDI." : "Couldn't write the MIDI file.");
    } finally {
      exportingNow.current = null;
      if (alive.current) setExporting(null);
    }
  };

  /** Put every setting of this tune back to the chart's own and forget the stored entry. */
  const resetSettings = () => {
    const d = defaultSettings(chart);
    setTempo(d.tempo);
    setTranspose(d.transpose);
    setStyleId(d.style);
    setRepeat(d.choruses);
    setLive(d.live);
    setCountInBars(d.countIn);
    setTwoFeel(d.twoFeel);
    setVariation(d.variation);
    setIntro(d.intro);
    setEnding(d.ending);
    setView(d.view);
    setClickMode(d.click);
    setShowScales(d.showScales);
    setShowHints(d.hints);
    setGuideMode(d.guide);
    setSpeedUp(d.speedUp);
    setKeyStep(d.keyStep);
    setTrade(d.trade);
    setMelody(d.melody);
    setTiming(d.timing);
    setDynamics(d.dynamics);
    setLeftHand(d.leftHand);
    setRecordBand(d.recordBand);
    setChordsShown(d.chords);
    setMix(d.mix);
    // The link no longer decides what is kept: with it, a value equal to the link's would put the old stored one back.
    linkNow.current = {};
    clearSettings(chart.id);
  };

  /** What each shortcut does (keys in `./shortcuts.ts`). */
  const run = (id: ShortcutId, repeated: boolean) => {
    // Toggles ignore a held key, so holding one doesn't flicker; arrows and tempo repeat.
    const toggles: ShortcutId[] = ["play", "start", "loop", "click", "mute", "view", "chords", "help"];
    if (repeated && toggles.includes(id)) return;
    if (id === "play") toggle();
    else if (id === "start") toStart();
    else if (id === "bar-back" || id === "bar-on") move(id === "bar-on" ? 1 : -1);
    else if (id === "section-back" || id === "section-on") moveSection(id === "section-on" ? 1 : -1);
    else if (id === "slower" || id === "faster") setTempo((t) => Math.min(TEMPO.max, Math.max(TEMPO.min, t + (id === "faster" ? 5 : -5))));
    else if (id === "loop") toggleLoop();
    else if (id === "click") {
      setAnnounce(metronome ? "Metronome off" : "Metronome on");
      setMetronome((m) => !m);
    } else if (id === "mute") {
      setAnnounce(muted ? "Sound on" : "Muted");
      setMuted((m) => !m);
    } else if (id === "view" && headAvailable) {
      setAnnounce(view === "chords" ? "Lead sheet" : "Chords");
      setView((v) => (v === "chords" ? "sheet" : "chords"));
    } else if (id === "chords") {
      const next = CHORDS_SHOWN[(CHORDS_SHOWN.indexOf(chordsShown) + 1) % CHORDS_SHOWN.length];
      setAnnounce(CHORDS_SHOWN_LABELS[next]);
      setChordsShown(next);
    } else if (id === "transpose-down" || id === "transpose-up") {
      const t = Math.max(-TRANSPOSE_RANGE, Math.min(TRANSPOSE_RANGE, transposeSetting + (id === "transpose-up" ? 1 : -1)));
      setAnnounce(`${keyWords((chartKeyPc + t + 12) % 12, minor)} (${signed(t)})`);
      setTranspose(t);
    }
    else if (id === "help") setHelpOpen((o) => !o);
  };

  // Keys call the latest handlers through a ref, so the listener is added once.
  const keys = useRef({ run, begin, singleKeys, clearLoop });
  keys.current = { run, begin, singleKeys, clearLoop };
  useEffect(() => {
    let tookSpace = false;
    const onKey = (e: KeyboardEvent) => {
      if (leaveAlone(e)) return;
      if (e.key === "Escape" && !e.defaultPrevented) return keys.current.clearLoop();
      const id = shortcutFor(e, keys.current.singleKeys);
      if (!id) return;
      e.preventDefault();
      if (id === "play") tookSpace = true;
      keys.current.run(id, e.repeat);
    };
    // Buttons click on Space's keyup, so a clicked-then-focused button needs it stopped too.
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space" && tookSpace) {
        e.preventDefault();
        tookSpace = false;
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);

  // Where we are, in words: the bar that's playing, or the one the band will start from.
  const shownRef = nowBar?.ref ?? (status === "idle" ? cue?.ref : null) ?? null;
  const nowNumber = shownRef ? bars.find((b) => sameRef(b.ref, shownRef)) : undefined;
  const introBars = chart.intro?.bars.length ?? 0;
  const describe = (ref: BarRef, chorus: number, inLoop: boolean) => {
    const bar = bars.find((b) => sameRef(b.ref, ref));
    if (!bar) return "";
    if (ref.part === "intro") return barName(bar, introBars);
    const part =
      ref.part === "ending"
        ? shownSection(chart.ending![ref.section].label)
        : inLoop
            ? `${chart.form[ref.section].label} section`
            : repeat === "loop"
              ? `Chorus ${chorus}`
              : `Chorus ${chorus} of ${builtChoruses}`;
    return `${barName(bar, introBars)} · ${part}`;
  };
  let where = "";
  /** What follows the place in the readout, and is cut first when it doesn't fit. */
  const whereMore: string[] = [];
  if (nowBar?.countIn) where = "Count-in";
  else if (nowBar?.ref) {
    where = describe(nowBar.ref, realChorus(nowBar.chorus), looping);
    if (nowBar.trade) whereMore.push(tradeLabel(current.current?.opts.trade ?? trade, nowBar.trade));
    if (finishing) whereMore.push("Ending after this chorus");
  } else if (status === "idle" && cue) where = describe(cue.ref, cue.chorus, loop !== null);
  // Playing, before the first beat arrives (the audio clock's lookahead).
  if (!where && status === "playing") where = (current.current?.opts.countInBars ?? 0) > 0 ? "Count-in" : "Starting";
  const wherePrefix = !nowBar?.countIn && !nowBar?.ref && status === "idle" && cue ? "Paused" : undefined;
  if (!where && status === "idle") {
    const seconds = Math.round((totalBeats * 60) / tempo);
    where = live ? "Repeats until you end it" : repeat === "loop" ? "Repeats until you pause" : `${repeat} ${repeat === 1 ? "chorus" : "choruses"} · ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
    // A transcription's tempo is the record's: say how far it is slowed, in place of a separate speed menu.
    if (transcription && tempo !== chart.tempo) whereMore.push(`${Math.round((tempo / chart.tempo) * 100)}% of the record`);
  }
  // A bar the run plays twice (a repeated ending tag) is told apart by its place in the schedule that's playing.
  const performanceIndex = (() => {
    const c = current.current;
    if (!nowBar?.ref || !c || c.schedule.loop || c.opts.choruses === "loop") return undefined;
    const from = c.opts.start;
    const startIndex = from ? performance.findIndex((x) => sameRef(x.ref, from.ref) && x.chorus === from.chorus) : 0;
    return startIndex < 0 ? undefined : startIndex + nowBar.index - (position?.schedule ?? c.schedule).bars.filter((b) => b.countIn).length;
  })();
  if (hidePlace && status !== "idle") {
    where = nowBar?.countIn ? "Count-in" : "Listening";
    whereMore.length = 0;
  }
  const progress = !hidePlace && placeShown && !nowBar?.countIn ? performanceFraction(performance, placeShown, nowBar ? (position?.beat ?? 0) : 0, chart.beatsPerBar, performanceIndex) : null;

  // The chords stay off the page when hidden, or after the first chorus has begun (the intro, count-in and a stopped band show them).
  const chordsHidden =
    !!learnView?.hideChords ||
    chordsShown === "hidden" ||
    (chordsShown === "after-first" && !!nowBar && ((nowBar.ref?.part === "form" && realChorus(nowBar.chorus) >= 2) || (nowBar.ref?.part === "ending" && builtChoruses >= 2)));

  /** How the page prints chords: for the instrument, each bar spelled in its key. */
  const printing = useMemo(() => ({ offset: instrument.offset, spellFor: (t: number) => spellingPc((chartKeyPc + fold(t + instrument.offset) + 12) % 12, minor) }), [instrument.offset, chartKeyPc, minor]);
  /**
   * Where the hints read from instead of the bar sounding, so they move with a click at once: a jump on its way
   * (the band gets there on the next beat), a start still loading or not at its first beat yet (the audio clock's
   * lookahead), or, stopped, the bar the band will start from. Undefined while the band plays on where it is.
   */
  const lookAt: PlayItem | null | undefined =
    jump ?? arriving ?? (status === "loading" || (playing && !nowBar) ? heading : !playing ? (cue ?? (loopRange ? loopStart(loop) : null)) : undefined);
  /** That place and the two bars after it, laid out to read their chords. */
  const restingBars = useMemo(() => {
    if (lookAt === undefined) return null;
    const at = lookAt;
    const order = navOrder(chart, repeat, loopSection, at?.chorus || 1, intro, ending);
    const exact = at ? order.findIndex((i) => sameRef(i.ref, at.ref) && i.chorus === at.chorus) : 0;
    const from = Math.max(0, exact >= 0 ? exact : order.findIndex((i) => sameRef(i.ref, at!.ref)));
    return buildTimeline(chart, order.slice(from, from + 3), transpose, spellingPc((chartKeyPc + transpose + 12) % 12, minor), keyStep);
  }, [lookAt, chart, repeat, loopSection, intro, ending, transpose, chartKeyPc, minor, keyStep]);
  /** The chord sounding (or the one the band will start on) and the next, with their tones and scales. */
  const barHints = useMemo(() => {
    if (chordsHidden || hidePlace) return null;
    if (restingBars) return hintsAt(restingBars, 0, 0, printing);
    if (position && nowBar) {
      const loopAt = position.schedule.loop;
      const loopBar = loopAt ? position.schedule.bars.findIndex((b) => b.startBeat >= loopAt.start) : -1;
      // In the count-in, the bar it leads into.
      const index = nowBar.countIn ? position.schedule.bars.findIndex((b) => !b.countIn) : nowBar.index;
      return index < 0 ? null : hintsAt(position.schedule.bars, index, nowBar.countIn ? 0 : position.beat, printing, loopBar >= 0 ? loopBar : null);
    }
    return null;
  }, [position, nowBar, restingBars, printing, chordsHidden, hidePlace]);

  /** The readout's scale line, while playing. */
  const nowChord = useMemo(() => {
    // The chord-tones strip names the scale already, so the readout leaves it out while the strip shows.
    if (!nowBar || !position || nowBar.countIn || !barHints || learn || showHints) return null;
    const { now, next } = barHints;
    return {
      scale: `${now.parts.root} ${now.scale.name.toLowerCase()}`,
      notes: now.scale.notes.join(" "),
      next: next ? `next ${next.parts.root}${next.parts.quality}${next.parts.bass ? "/" + next.parts.bass : ""}` : null,
    };
  }, [nowBar, position, barHints, showHints]);

  /** The bar lit as playing: where the keys or a click are taking the band, else the bar sounding. */
  const activeRef = hidePlace ? null : (jump?.ref ?? arriving?.ref ?? nowBar?.ref ?? null);
  const sheetBar = activeRef ? (bars.find((b) => sameRef(b.ref, activeRef))?.sheetNumber ?? null) : null;
  const cueSheetBar = !hidePlace && !nowBar?.ref && nowNumber ? nowNumber.sheetNumber : null;
  /** The chart bar a bar of the lead sheet shows (the first, for bars a tag repeats), for its number. */
  const sheetBarOf = (n: number) => bars.find((x) => x.sheetNumber === n);
  const sheetNumber = (n: number) => {
    const b = sheetBarOf(n);
    return b ? shownNumber(b, introBars) : n > introBars ? n - introBars : null;
  };
  const sheetName = (n: number) => {
    const b = sheetBarOf(n);
    return b ? barName(b, introBars) : `Bar ${n}`;
  };
  const sheetRef = (n: number) => bars.find((x) => x.ref.part !== "ending" && x.sheetNumber === n)?.ref;
  const onSheetBar = (n: number) => {
    const ref = sheetRef(n);
    if (ref) onBar(ref);
  };
  const onSheetRange = (n: number) => {
    const ref = sheetRef(n);
    if (ref) onRange(ref);
  };
  /** The beat (in its bar) of the chord sounding in the lit bar, for the lit guide tone on the lead sheet. */
  const soundingBeat = (() => {
    if (jump || arriving || !nowBar?.ref || !position) return null;
    let at: number | null = null;
    for (const c of nowBar.chords) if (c.attack && c.beat <= position.beat + 1e-6) at = c.beat;
    return at ?? 0;
  })();
  /** The guide tone under a chord of the lead sheet: the chart bar it prints, its chord at that beat, spelled as printed. */
  const sheetGuide = (n: number, beat: number) => {
    const b = sheetBarOf(n);
    if (!b || !guideLine) return null;
    const chords = parseBar(b.text, chart.beatsPerBar).chords;
    const k = chords.findIndex((c) => Math.abs(c.beat - beat) < 0.01);
    const tone = k >= 0 ? guideLine.get(slotKey(b.ref, k)) : undefined;
    return tone ? guideLabel(transposeSymbol(chords[k].symbol, shift, printedSpellPc), tone) : null;
  };
  const loopSheetBars = hidePlace
    ? []
    : loopRange
    ? rangeNumbers.map((b) => b.sheetNumber)
    : loopSection === null
      ? []
      : bars.filter((b) => b.ref.part === "form" && b.ref.section === loopSection).map((b) => b.sheetNumber);

  const rangeLabel = rangeNumbers.length ? barsLabel(rangeNumbers[0], rangeNumbers.at(-1)!, introBars) : null;
  const loopLabel = hidePlace && loop ? "Looping" : loopSection !== null ? `Loop ${sectionName(chart, loopSection)}` : rangeLabel;

  /** The band's parts the mixer keeps silent (muted, or left out by a solo), named for the header. */
  // The record's parts drawn under the lead sheet while they play: the record's band chosen and the part not muted.
  const recordStaves = recordBand ? recordHas.filter((p) => !effectiveMute(mix, p)).map((p) => `P-${p}`) : [];
  const silenced = TRACKS.filter((t) => t.id !== "metronome" && t.id !== "melody" && t.id !== "left" && bandFor(chart, style).includes(t.id as never) && effectiveMute(mix, t.id)).map((t) => t.name.toLowerCase());
  const listWords = (names: string[]) => {
    const text = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
    return text.charAt(0).toUpperCase() + text.slice(1);
  };

  /** Whether the run has a chorus to trade in: the first and last choruses are heads, a loop's passes are solos. */
  const soloChoruses = repeat === "loop" || loop !== null || repeat >= 3;

  /**
   * A group of settings in More, under a plain heading that opens and closes it (remembered for every tune). A closed
   * group's `note` says what in it is changed, so nothing set there goes unseen.
   */
  const group = (id: string, title: string, children: ReactNode, note?: string) => {
    const isOpen = openGroups[id] ?? !CLOSED_GROUPS.includes(id);
    return (
      <div className={`settings-group${isOpen ? "" : " closed"}`} role="group" aria-labelledby={`settings-${id}`}>
        <h3>
          <button type="button" id={`settings-${id}`} className="group-toggle" aria-expanded={isOpen} onClick={() => toggleGroup(id, !isOpen)}>
            {title}
            {!isOpen && note && <span className="group-note">{note}</span>}
          </button>
        </h3>
        {isOpen && children}
      </div>
    );
  };
  /** What a closed Practice group has on: "2 on". */
  const practiceOn = [
    !transcription && trade !== "off",
    !transcription && headAvailable && melodySetting !== "off",
    chordsShown !== "always",
    speedUp !== 0,
    underChords !== "off",
    !learn && showHints,
  ].filter(Boolean).length;

  /** The soloist's surname, for "Example's left hand". */
  const soloistName = transcription?.soloist.split(" ").at(-1) ?? "";
  const playsSolo = melody === "every" || melody === "solos";

  /** A drill's request to play, made after the render that applies its view, so the band starts with it. */
  const [playRequest, setPlayRequest] = useState<{ loop: SessionLoop | null } | null>(null);
  const learnNow = useRef({ play: (_: SessionLoop | null) => {} });
  learnNow.current.play = (l) => {
    cancelPending();
    setLoop(l);
    begin(loopStart(l), countIn, l, l ? repeat : "loop");
  };
  useEffect(() => {
    if (playRequest) learnNow.current.play(playRequest.loop);
  }, [playRequest]);
  const session: Session = {
    chart,
    bars,
    headAvailable,
    status,
    tempo,
    spell: (symbol) => transposeSymbol(symbol, shift, printedSpellPc),
    hintFor: (symbol, next) => chordHint(transposeSymbol(symbol, shift, printedSpellPc), printedSpellPc, next ? transposeSymbol(next, shift, printedSpellPc) : null),
    hints: barHints,
    play: (l) => setPlayRequest({ loop: l }),
    stop: () => {
      cancelPending();
      setPlayRequest(null);
      startTicket.current++;
      if (player.current?.playing) player.current.stop();
      setStatus((st) => (st === "loading" ? "idle" : st));
      setCue(null);
      setLoop(null);
    },
    showLoop: (l) => setLoop(l),
    view: learnView,
    setView: setLearnView,
    chordView,
    pass: playing && looping && nowBar?.ref ? realChorus(nowBar.chorus) : null,
  };
  const learned = learn ? learn(session) : null;

  const settings = (
    <div className="settings">
      {transcription &&
        group(
          "solo",
          "Solo",
          <>
            <label className="field">
              <span>Plays</span>
              <select value={melodySetting} onChange={(e) => setMelody(e.target.value as MelodyMode)}>
                {SOLO_PLAYS.map((m) => (
                  <option key={m} value={m}>
                    {SOLO_PLAYS_LABELS[m]}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Timing</span>
              <select value={perfReady && perf.current ? timing : "written"} disabled={!perfReady || !perf.current || !playsSolo} title={!playsSolo ? "The solo isn't playing" : undefined} onChange={(e) => setTiming(e.target.value as Timing)}>
                <option value="played">As played</option>
                <option value="written">As written</option>
              </select>
            </label>
            <label className="field">
              <span>Dynamics</span>
              <select
                value={perfReady && perf.current && timing === "played" ? dynamics : "even"}
                disabled={!perfReady || !perf.current || timing !== "played"}
                title={timing !== "played" ? "Dynamics follow the solo as played" : undefined}
                onChange={(e) => setDynamics(e.target.value as Dynamics)}
              >
                <option value="played">As played</option>
                <option value="even">Even</option>
              </select>
            </label>
            {hasLeftHand && (
              <label className="field">
                <span>Comping</span>
                <select value={leftHand ? "left" : "band"} title="The soloist's left hand, machine-transcribed and not checked note by note. The band's piano still plays the heads." onChange={(e) => setLeftHand(e.target.value === "left")}>
                  <option value="left">{soloistName}'s left hand</option>
                  <option value="band">Band piano</option>
                </select>
              </label>
            )}
            {recordHas.length > 0 && (
              <label className="field">
                <span>Band</span>
                <select
                  value={recordBand ? "record" : "generated"}
                  title={`The record's ${recordHas.join(" and ")}, machine-transcribed, in place of the band's`}
                  onChange={(e) => setRecordBand(e.target.value === "record")}
                >
                  <option value="record">The record's</option>
                  <option value="generated">Generated</option>
                </select>
              </label>
            )}
          </>,
        )}
      {group(
        "band",
        "Band",
        <>
          <label className="field">
            <span>Style</span>
            <select value={styleId} onChange={(e) => setStyleId(e.target.value)}>
              {stylesFor(chart).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.id === chart.style ? `${styleNames(chart)} (original)` : s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Groove</span>
            <select value={variation} onChange={(e) => setVariation(e.target.value as Variation)}>
              <option value="varied">Varied</option>
              <option value="straight">Steady</option>
            </select>
          </label>
          {style.twoFeel && (
            <label className="check">
              <input type="checkbox" checked={twoFeel} onChange={(e) => setTwoFeel(e.target.checked)} />
              Bass in two on the heads
            </label>
          )}
        </>,
      )}
      {group(
        "key",
        "Key",
        <>
          <div className="field">
            <span id="transpose-label">Transpose</span>
            <div className="stepper" role="group" aria-labelledby="transpose-label">
              <button type="button" aria-label="Down a half step" disabled={transposeSetting <= -TRANSPOSE_RANGE} onClick={() => setTranspose((t) => Math.max(-TRANSPOSE_RANGE, t - 1))}>
                −
              </button>
              <output aria-live="polite" title={transposeSetting === 0 ? "The original key" : `${steps(transposeSetting)} from ${keyLabel(chartKeyPc, minor)}`}>
                {keyLabel((chartKeyPc + transposeSetting + 12) % 12, minor)} {transposeSetting === 0 ? "(original)" : `(${signed(transposeSetting)})`}
              </output>
              <button type="button" aria-label="Up a half step" disabled={transposeSetting >= TRANSPOSE_RANGE} onClick={() => setTranspose((t) => Math.min(TRANSPOSE_RANGE, t + 1))}>
                +
              </button>
            </div>
          </div>
          {!transcription && (
            <label className="field">
              <span>Key each chorus</span>
              <select value={keyStep} onChange={(e) => setKeyStep(Number(e.target.value) as KeyStep)}>
                <option value={0}>Same key</option>
                <option value={5}>Up a fourth</option>
                <option value={1}>Up a half step</option>
                <option value={-1}>Down a half step</option>
                <option value={2}>Up a whole step</option>
              </select>
            </label>
          )}
          <label className="field">
            <span>
              Instrument <span className="field-note">{ownInstrument ? "this solo" : "all tunes"}</span>
            </span>
            <select value={instrumentId} onChange={(e) => setInstrumentId(e.target.value)}>
              {INSTRUMENTS.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </select>
          </label>
        </>,
      )}
      {group(
        "form",
        "Form",
        <>
          {!transcription && (
            <label className="field">
              <span>Choruses</span>
              <select
                value={live ? "live" : String(repeat)}
                onChange={(e) => {
                  const v = e.target.value;
                  setLive(v === "live");
                  setRepeat(v === "loop" || v === "live" ? "loop" : Number(v));
                }}
              >
                {REPEATS.map((r) => (
                  <option key={String(r)} value={String(r)}>
                    {r === "loop" ? "Until I pause" : r}
                  </option>
                ))}
                <option value="live">Until I end it</option>
              </select>
            </label>
          )}
          <label className="field">
            <span>Count-in</span>
            <select value={String(countInSetting)} onChange={(e) => setCountInBars(e.target.value === "auto" ? "auto" : (Number(e.target.value) as 0 | 1 | 2))}>
              <option value="auto">Auto ({countInBarsFor("auto", tempo, chart.beatsPerBar)} {countInBarsFor("auto", tempo, chart.beatsPerBar) === 1 ? "bar" : "bars"})</option>
              <option value={0}>None</option>
              <option value={1}>1 bar</option>
              <option value={2}>2 bars</option>
            </select>
          </label>
          {chart.intro && (
            <label className="check">
              <input type="checkbox" checked={intro} onChange={(e) => setIntro(e.target.checked)} />
              Play the intro
            </label>
          )}
          {chart.ending && (
            <label className="check">
              <input type="checkbox" checked={ending} onChange={(e) => setEnding(e.target.checked)} />
              Play the ending
            </label>
          )}
        </>,
      )}
      {group(
        "practice",
        "Practice",
        <>
          {!transcription && (
            <label className="field">
              <span>Trade</span>
              <select value={trade} disabled={!soloChoruses} title={soloChoruses ? undefined : "Trading needs a solo chorus: choose 3 or more choruses, or loop a section"} onChange={(e) => setTrade(e.target.value as TradeMode)}>
                {TRADE_MODES.map((m) => (
                  <option key={m} value={m}>
                    {TRADE_LABELS[m]}
                  </option>
                ))}
              </select>
            </label>
          )}
          {headAvailable && !transcription && (
            <label className="field">
              <span>Melody</span>
              <select value={melodySetting} onChange={(e) => setMelody(e.target.value as MelodyMode)}>
                {MELODY_MODES.map((m) => (
                  <option key={m} value={m}>
                    {MELODY_LABELS[m]}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="field">
            <span>Chords shown</span>
            <select value={chordsShown} onChange={(e) => setChordsShown(e.target.value as ChordsShown)}>
              <option value="always">Always</option>
              <option value="after-first">Hidden after chorus 1</option>
              <option value="hidden">Hidden</option>
            </select>
          </label>
          <label className="field">
            <span>Speed up</span>
            <select value={speedUp} onChange={(e) => setSpeedUp(Number(e.target.value) as SpeedUp)}>
              {SPEED_UPS.map((n) => (
                <option key={n} value={n}>
                  {n === 0 ? "Off" : `+${n} BPM a chorus`}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Under the chords</span>
            <select value={underChords} onChange={(e) => setUnderChords(e.target.value as UnderChords)}>
              <option value="off">Nothing</option>
              <option value="scales" disabled={view !== "chords"} title={view !== "chords" ? "The lead sheet prints guide tones only" : undefined}>
                {view === "chords" ? "Scale names" : "Scale names (chord view)"}
              </option>
              <option value="shown">Guide tones</option>
              <option value="played">Guide tones, played</option>
            </select>
          </label>
          <label className="field">
            <span>Chord tones</span>
            <select
              value={learn || showHints ? chordView : "off"}
              onChange={(e) => {
                const v = e.target.value;
                // The learn page always shows them, so its choice is only how; the tune page's turns its strip on or off too.
                if (!learn) setShowHints(v !== "off");
                if (v === "rows" || v === "keys" || v === "both") setChordView(v);
              }}
            >
              {!learn && <option value="off">Off</option>}
              <option value="both">Keyboard and names</option>
              <option value="rows">Note names</option>
              <option value="keys">Keyboard</option>
            </select>
          </label>
        </>,
        practiceOn ? `${practiceOn} on` : undefined,
      )}
      {group(
        "mix",
        "Mix",
        <>
          <label className="field">
            <span>Metronome plays</span>
            <select
              value={clickMode}
              onChange={(e) => {
                setClickMode(e.target.value as ClickMode);
                setMetronome(true);
              }}
            >
              <option value="every">Every beat</option>
              <option value="two-four">{clickLabel("two-four", chart.beatsPerBar)}</option>
              <option value="one">Beat 1 only</option>
            </select>
          </label>
          <Mixer
          volume={volume}
          onVolume={setVolume}
          mix={mix}
          onChange={changeMix}
          onPreset={changePreset}
          band={[...bandFor(chart, style), ...(melody !== "off" && headAvailable ? (["melody"] as const) : []), ...(transcription && leftHand && hasLeftHand ? (["left"] as const) : []), ...(guideMode === "played" ? (["guide"] as const) : [])]}
            names={transcription ? { melody: transcription.instrument === "piano" ? "Right hand" : "Solo", piano: leftHand && hasLeftHand ? "Piano, heads" : "Band piano" } : undefined}
          />
        </>,
        silenced.length ? `${listWords(silenced)} off` : undefined,
      )}
      <div className="field export-row">
        <span id="export-label">Export</span>
        <div className="export-buttons" role="group" aria-labelledby="export-label">
          <button type="button" disabled={exporting !== null} aria-busy={exporting === "audio"} onClick={() => exportAs("audio")}>
            {exporting === "audio" ? "Rendering…" : "Audio (WAV)"}
          </button>
          <button type="button" disabled={exporting !== null} aria-busy={exporting === "midi"} onClick={() => exportAs("midi")}>
            MIDI
          </button>
        </div>
      </div>
      <div className="quiet-row">
        <button
          type="button"
          className="quiet"
          onClick={() => {
            if (window.confirm(`Put every setting of ${chart.title} back to the original?`)) resetSettings();
          }}
        >
          Reset to original
        </button>
        <button type="button" className="quiet" onClick={copyLink}>
          {copied === "copied" ? "Copied" : copied === "address" ? "Link in the address bar" : "Copy link"}
        </button>
      </div>
    </div>
  );


  // The lead sheet stays laid out once it has been shown (hidden under the chord chart), so switching back doesn't
  // read and engrave the score again.
  const showSheet = view === "sheet" && headAvailable;
  const sheetSeen = useRef(false);
  if (showSheet) sheetSeen.current = true;
  const sheetMounted = headAvailable && sheetSeen.current;
  const music = (
    <main className={`view view-${view}`}>
      {sheetMounted && (
        <div hidden={!showSheet}>
          <LeadSheet
            chartId={chart.id}
            shift={sheetShift(shift, instrument)}
            concertShift={fold(shownTranspose)}
            showParts={recordStaves}
            bar={sheetBar}
            cue={cueSheetBar}
            loopBars={loopSheetBars}
            hideChords={chordsHidden}
            barNumber={sheetNumber}
            barName={sheetName}
            onBar={onSheetBar}
            onRange={onSheetRange}
            guideAt={guideLine ? sheetGuide : null}
            soundingBeat={soundingBeat}
          />
        </div>
      )}
      {!showSheet && (
        <ChordGrid
          chart={chart}
          shift={shift}
          keyPc={printedSpellPc}
          active={activeRef}
          activeBeat={!hidePlace && !jump && !arriving && nowBar?.ref && position ? position.beat : null}
          cued={status === "idle" && !hidePlace ? (cue?.ref ?? null) : null}
          showScales={underChords === "scales"}
          hideChords={chordsHidden}
          loopSection={hidePlace ? null : loopSection}
          loopRange={hidePlace ? [] : rangeNumbers.map((b) => b.ref)}
          onBar={onBar}
          onRange={onRange}
          onSection={(s) => (learnView?.onBar ? onBar(sectionStart(s).ref) : toggleLoop(s))}
          sectionStyles={sectionStyles}
          guide={guideLine}
        />
      )}
    </main>
  );
  return (
    <div className={learn ? "app learn-app" : "app"}>
      <a
        className="skip"
        href={window.location.pathname + window.location.search}
        onClick={(e) => {
          e.preventDefault();
          document.querySelector<HTMLElement>("#player .play")?.focus();
        }}
      >
        Skip to player
      </a>
      <header className="head">
        <TopRow
          back={
            <a className="back" href={href(learn ? "/learn" : transcription ? "/solos" : "/")}>
              {learn ? "Learn" : transcription ? "All solos" : "All tunes"}
            </a>
          }
        >
          <SectionNav section={learn ? "learn" : "play"} play={tuneHref(chart)} learn={learnHref(chart)} />
        </TopRow>
        <h1>{chart.title}</h1>
        <p className="meta">
          {transcription && (
            <span>
              {transcription.soloist} solo{transcription.record && `, ${transcription.record}`}
              {transcription.year && ` (${transcription.year})`}
            </span>
          )}
          <span>{sectionStyles ? styleNames(chart) : style.name}</span>
          <span>
            {keyWords(concertKeyPc, minor)}
            {shownTranspose !== 0 && `, ${steps(shownTranspose)} from ${keyLabel(chartKeyPc, minor)}`}
          </span>
          <span>{chart.beatsPerBar}/4</span>
          {instrument.offset !== 0 && (
            <span className="part">
              {instrument.name.split(" ")[0]} part, written in {keyLabel(printedKeyPc, minor)}
            </span>
          )}
          {silenced.length > 0 && (
            <button type="button" className="meta-note" title="Let every part play" onClick={() => setMix((m) => applyPreset(m, PRESETS[0], bandFor(chart, style)))}>
              {listWords(silenced)} {silenced.length === 1 ? "is" : "are"} off · undo
            </button>
          )}
          {chordsShown !== "always" && (
            <button type="button" className="meta-note" title="Show the chords (H)" onClick={() => setChordsShown("always")}>
              {CHORDS_SHOWN_LABELS[chordsShown]} · show
            </button>
          )}
        </p>
      </header>

      {error && <p className="error">{error}</p>}
      <p className="sr-only" aria-live="polite">
        {announced.text}
        {announced.n % 2 ? "\u00a0" : ""}
      </p>

      {learned ? (
        <div className="learn-layout">
          {music}
          <aside className="learn-side" aria-label="Learn">
            {learned.side}
          </aside>
        </div>
      ) : (
        music
      )}

      <ControlBar
        status={status}
        onPlay={toggle}
        playAction={live && loop === null ? (finishing ? { label: "Stop now", icon: "stop" } : { label: "End after this chorus", icon: "stop" }) : null}
        tempo={tempo}
        originalTempo={chart.tempo}
        onTempo={setTempo}
        where={where}
        wherePrefix={wherePrefix}
        whereMore={whereMore.join(" · ")}
        detail={nowChord}
        progress={progress}
        onSeek={onSeek}
        onStep={onStep}
        progressText={[wherePrefix, where, ...whereMore].filter(Boolean).join(" · ")}
        beat={position?.beat ?? null}
        beats={chart.beatsPerBar}
        view={view}
        onView={headAvailable ? setView : null}
        loopLabel={loopLabel}
        onLoop={() => toggleLoop()}
        metronome={metronome}
        onMetronome={setMetronome}
        muted={muted}
        onMuted={setMuted}
        onFromTop={status === "idle" && cue ? toStart : null}
        onPrevBar={() => move(-1)}
        onNextBar={() => move(1)}
        settings={settings}
        onHelp={() => setHelpOpen(true)}
        hints={learned ? learned.strip : showHints && barHints ? <ChordStrip hints={barHints} view={chordView} /> : null}
      />
      <ShortcutHelp open={helpOpen} onClose={() => setHelpOpen(false)} singleKeys={singleKeys} onSingleKeys={setSingleKeys} />
    </div>
  );
}
