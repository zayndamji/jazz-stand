import * as Tone from "tone";
import { holdSession, releaseSession } from "./session";
import { beatAfter, byTime, firstAtOrAfter, marksByBeat } from "./feed";
import { clicksOn, ringSeconds, ritardAt, ritardFor, type BeatMark, type ClickMode, type Schedule } from "../engine/schedule";
import type { NoteEvent, Track } from "../styles/types";
import { DrumKit } from "./drumkit";
import { SpriteSampler, loadSprite, setTimeOrigin, snapTime, whenRendered } from "./sprite";
import { roomImpulse } from "./room";
import { SOUNDS, isSound, type SoundName } from "./sounds";
import { seededRandom } from "../styles/random";
import sprites from "./sprites.json";

const BASE = import.meta.env.BASE_URL + "samples/";

export interface Position {
  bar: number;
  beat: number;
  countIn: boolean;
  /** The schedule the beat belongs to (during a jump the old one plays on until the next beat). */
  schedule: Schedule;
  /** The Transport beat where that schedule's beat 0 sits. */
  origin: number;
}

export type Mixable = Track | "metronome";

/** What a player's mix, metronome and tempo are set to (`Player.settings`). */
export interface PlayerSettings {
  levels: Record<Mixable, number>;
  mutes: Record<Mixable, boolean>;
  metronomeOn: boolean;
  clickMode: ClickMode;
  tempo: number;
}

/** A schedule as it plays: its notes in time order, its beat clock (a Transport repeat) and the notes handed to Tone. */
interface Run {
  generation: number;
  schedule: Schedule;
  /** The Transport beat of the schedule's beat 0. */
  origin: number;
  events: NoteEvent[];
  marks: Map<number, BeatMark>;
  /** The last beat with a mark. */
  lastBeat: number;
  /** Transport ids of the notes handed over and not yet played. */
  pending: Set<number>;
  clockId: number;
  /** The Transport beat a jump ends the run on (Infinity until then). */
  stopAt: number;
  /** The beat whose notes the clock handed over last, so one beat isn't handed over twice. */
  lastNext: number | null;
}

/** Level and stereo position of each channel. */
const CHANNELS: Record<Mixable, { volume: number; pan: number }> = {
  // Balanced against the reference track's band levels (context/reference-backing-track.md).
  bass: { volume: -6, pan: 0 },
  // Comping sits right of centre, as in the reference tracks (piano right, guitar left when both play).
  piano: { volume: -8, pan: 0.2 },
  guitar: { volume: -1.5, pan: -0.3 },
  drums: { volume: -4, pan: 0 },
  // The melody sits in the middle, in front of the comping: at -4 dB it measured 1 to 2 dB under the
  // piano in the swing and Latin heads (2026-11-26 audit, A-weighted); -1 puts it about 2 dB over.
  melody: { volume: -1, pan: 0 },
  // A transcribed pianist's left hand, at the melody's level and place, so the hands' balance is the record's.
  left: { volume: -1, pan: 0 },
  // The guide-tone line, a held note at a time: centred, under the melody, clear over the comping it sits above.
  guide: { volume: -3, pan: 0 },
  metronome: { volume: -8, pan: 0 },
};

/**
 * Each channel's send to the room, as a gain: 0.25 is the wet share the old 16% wet crossfade gave (its
 * equal-power curve, sin(0.16 x 90 degrees)); the bass sends less, and the click stays dry.
 */
// The piano a little wetter: between its chords a pianist's room and pedal keep it sounding (context/piano-sound.md).
const ROOM_SEND: Record<Mixable, number> = { bass: 0.1, piano: 0.35, guitar: 0.25, drums: 0.25, melody: 0.25, left: 0.25, guide: 0.25, metronome: 0 };
/** The room's send is high-passed here (Hz): the low end stays dry. */
const ROOM_HIGHPASS = 220;

/** Seconds notes fade over when the band restarts or stops: quick, but not a click. */
const FADE = 0.08;

/**
 * How far ahead a jump has to land, in seconds after Tone's lookahead: the band before it has already
 * been handed to the audio clock up to the lookahead, so the jump waits for the first beat past it.
 */
const JUMP_MARGIN = 0.05;

/**
 * Seconds before a jump's beat that the old schedule stops: its notes for that beat, played a little
 * early by the band's timing, are the new bar's to play.
 */
const JUMP_EARLY = 0.03;

/**
 * Beats the notes part starts before the schedule's beat 0 (its events moved on by as much), so a
 * note the band plays a little early on the first beat still sounds after a jump or a swap in place.
 */
const LEAD = 0.25;

/** A swap in place strikes again only the new schedule's notes with more than this many beats still to sound. */
const RESTRIKE_LEFT = 0.4;
/** ...at this share of their velocity: a held chord carried over, not a new accent. */
const RESTRIKE_LEVEL = 0.8;

/** Seconds the band fades over at the end of the song (a user's stop keeps `FADE`). How long it rings first: `ringSeconds` in schedule.ts. */
export const END_FADE = 1.5;

/** The band's own sample files. */
const BAND_SPRITES = ["piano", "bass", "guitar", "drums"] as const;
/** The files fetched whenever a tune opens: the band's and the sounds a style may ask for (`SOUNDS`' `preload`). */
export const SPRITES: SpriteName[] = [...BAND_SPRITES, ...Object.values(SOUNDS).filter((d) => "preload" in d && d.preload).map((d) => d.sprite)];
/** The room's reverb: seconds of decay and of pre-delay (`roomImpulse`). */
const ROOM = { decay: 1.4, preDelay: 0.01 };

const ticks =(beats: number) => `${Math.round(beats * Tone.getTransport().PPQ)}i`;

/**
 * A schedule as `swapTo` hands it over at beat `at` (its own beats): with each bass, piano, guitar or melody note
 * that began before `at` and has more than `RESTRIKE_LEFT` beats still to sound struck again on `at` for what is
 * left of it, a little softer, since the old schedule's sounding notes fade there. None inside a loop's repeating
 * copies, where the extra note would come back on every pass.
 */
export function swappedIn(schedule: Schedule, at: number): Schedule {
  if (schedule.loop && at >= schedule.loop.start - 1e-6) return schedule;
  const restruck = schedule.events
    .filter((e) => e.track !== "drums" && e.notes?.length && e.time < at - 0.01 && e.time + e.duration > at + RESTRIKE_LEFT)
    .map((e): NoteEvent => ({ ...e, time: at, duration: e.time + e.duration - at, offsets: undefined, velocity: e.velocity * RESTRIKE_LEVEL }));
  return restruck.length ? { ...schedule, events: [...schedule.events, ...restruck].sort((a, b) => a.time - b.time) } : schedule;
}

/** A sample file by its name in sprites.json: the band's, or a sound's (`SOUNDS`). */
export type SpriteName = keyof typeof sprites;
/** Decoded sample files by name: the band's always, a sound's once fetched. */
export type SpriteFiles = Record<(typeof BAND_SPRITES)[number], Tone.ToneAudioBuffer> & Partial<Record<SpriteName, Tone.ToneAudioBuffer>>;

/** The band's instruments on their channels: one sampler per pitched track, the drum kit and the click. */
export interface Voices {
  samplers: Record<Exclude<Track, "drums">, SpriteSampler>;
  /** The other sampled instruments (`SOUNDS`), each on its track's channel, for notes that ask for one (`sound`): there
   * once its file has loaded; until then those notes play on the track's own instrument. */
  sounds: Partial<Record<SoundName, SpriteSampler>>;
  drums: DrumKit;
  click: Click;
}

/**
 * The room's impulse response in the current Tone context (`roomImpulse`): from `random`, so a seeded source makes the
 * same room every time (`Player.seed`) and Math.random a new one, as Tone.Reverb did.
 */
export function roomBuffer(random: () => number): Tone.ToneAudioBuffer {
  return Tone.ToneAudioBuffer.fromArray(roomImpulse(Tone.getContext().sampleRate, random, ROOM.decay, ROOM.preDelay));
}

/**
 * The mixing desk in the current Tone context: a channel per track into the compressor, each sending a share
 * (`ROOM_SEND`) through a high-pass to a fully wet room (a convolver on `impulse`, `roomBuffer`), so the bass and the
 * low end of the kick stay dry, then the master gain (mute and volume) last, so tools can still listen just before
 * it. The offline renders build the same.
 */
export function buildDesk(level: number, impulse: Tone.ToneAudioBuffer): { master: Tone.Gain; out: Tone.Compressor; room: Tone.Convolver; channels: Record<Mixable, Tone.Channel> } {
  const master = new Tone.Gain(level).toDestination();
  const out = new Tone.Compressor({ threshold: -14, ratio: 1.8, attack: 0.01, release: 0.2 }).connect(master);
  const room = new Tone.Convolver(impulse).connect(out);
  const send = new Tone.Filter({ type: "highpass", frequency: ROOM_HIGHPASS, rolloff: -12 }).connect(room);
  const channels = {} as Record<Mixable, Tone.Channel>;
  for (const [name, c] of Object.entries(CHANNELS)) {
    const channel = new Tone.Channel(c).connect(out);
    channel.connect(new Tone.Gain(ROOM_SEND[name as Mixable]).connect(send));
    channels[name as Mixable] = channel;
  }
  return { master, out, room, channels };
}

/** Seconds after its time a piano or bass note comes within 6 dB of its peak: about where the ride's samples do. */
const ON_TIME = 0.003;

/** The instruments, on the sample files, in the current Tone context, each into its channel. */
export function buildVoices(files: SpriteFiles, channels: Record<Mixable, Tone.Channel>): Voices {
  const { piano, bass, guitar, drums } = files;
  // Every piano and bass note starts early by its sample's speaking time, so it sounds on its beat with the ride (`onTime`).
  const keys = (release: number, low: number, high: number, damper?: { time: number }, vary?: { offset: number; cents: number; tone: number; neighbour: number }) =>
    new SpriteSampler({ buffer: piano, regions: sprites.piano.regions, release, brightness: { low, high }, damper, onTime: ON_TIME, vary });
  // A small treble lift for presence; each pluck is darker the softer it is (1.8 to 8 kHz by velocity),
  // as a nylon string played softly is, since the samples have one loudness.
  // The nylon guitar's tone against the Gilberto records (2026-12-12): its pluck rings 3 to 5 dB hot near 3 kHz and
  // a little nasal around 700 Hz, and the top above 2.5 kHz brighter than his.
  const guitarTone = new Tone.Filter({ type: "highshelf", frequency: 2500, gain: -2 });
  guitarTone.chain(new Tone.Filter({ type: "peaking", frequency: 3150, Q: 1.2, gain: -4 }), new Tone.Filter({ type: "peaking", frequency: 750, Q: 1, gain: -3 }), channels.guitar);
  const kit = new DrumKit(channels.drums);
  kit.load(drums, sprites.drums.regions, sprites.drums.kit);
  return {
    samplers: {
      // The piano samples hold six velocity layers (scripts/fetch_piano_layers.py): the layer gives a soft note its darker
      // tone, so the low-pass by velocity only trims the top a little. The band's piano lets go of a key as a pianist does:
      // the damper's drop, then a ring (`damper`, context/piano-sound.md).
      // Each stroke a little different (a few cents, a touch of tone, a millisecond or two into the sample, now and then
      // the neighbouring sample), so a chord struck again isn't the same recording again (the maintainer, 2026-12-16).
      piano: keys(0.9, 6000, 16000, { time: 0.1 }, { offset: 0.002, cents: 3, tone: 1.12, neighbour: 0.2 }).connect(channels.piano),
      // The melody is a second voice on the piano samples (the same buffer): brighter, with a shorter release so a line reads as legato.
      melody: keys(0.3, 8000, 16000).connect(channels.melody),
      // A transcribed left hand: a voice like the melody's, its lengths already the record's.
      left: keys(0.3, 8000, 16000).connect(channels.left),
      // The guide-tone line: the band's piano, a voice of its own so it has its own strip; a little darker than the melody.
      guide: keys(0.4, 7000, 14000).connect(channels.guide),
      bass: new SpriteSampler({ buffer: bass, regions: sprites.bass.regions, release: 0.25, onTime: ON_TIME }).connect(channels.bass),
      // One take per pitch: each pluck varies (start, tuning, tone, a neighbouring take) so repeats differ.
      guitar: new SpriteSampler({ buffer: guitar, regions: sprites.guitar.regions, release: 0.12, brightness: { low: 1500, high: 5000 }, vary: { offset: 0.012, cents: 4, tone: 1.25, neighbour: 0.35 } }).connect(guitarTone),
    },
    sounds: Object.fromEntries((Object.keys(SOUNDS) as SoundName[]).flatMap((name) => (files[SOUNDS[name].sprite] ? [[name, soundVoice(name, files[SOUNDS[name].sprite]!, channels)]] : []))),
    drums: kit,
    click: new Click().connect(channels.metronome),
  };
}

/** A sound's sampler (`SOUNDS`) on its file, into its track's channel. */
export function soundVoice(name: SoundName, buffer: Tone.ToneAudioBuffer, channels: Record<Mixable, Tone.Channel>): SpriteSampler {
  const def = SOUNDS[name];
  return new SpriteSampler({ buffer, regions: sprites[def.sprite as SpriteName].regions, ...def.options }).connect(channels[def.track]);
}

/** A channel's level in dB: its place in the mix, the style's change, the mixer's fader; silent when muted or at zero. */
export const channelDb = (track: Mixable, level: number, muted: boolean, styleMix: Partial<Record<Track, number>>) =>
  level <= 0 || muted ? -Infinity : CHANNELS[track].volume + (track === "metronome" ? 0 : (styleMix[track] ?? 0)) + Tone.gainToDb(level);

/**
 * Sound one event at `time` (seconds) for `duration` seconds: a drum hit, or each note of a chord with its roll
 * (`offsets`), its levels and, on the guitar, a strum. With `cut`, nothing of it starts or rings past that time.
 */
export function strike(voices: Voices, e: NoteEvent, time: number, duration: number, cut: number | null = null) {
  if (e.track === "drums") {
    if (e.drum) voices.drums.play(e.drum, time, e.velocity, e.gain, cut ?? undefined);
    return;
  }
  if (!e.notes) return;
  const own = e.sound && SOUNDS[e.sound].track === e.track ? voices.sounds[e.sound] : undefined;
  const instrument = own ?? voices.samplers[e.track];
  e.notes.forEach((n, i) => {
    // Guitar strum: low string first, a few milliseconds apart, on top of any chord offsets.
    const strum = e.track === "guitar" ? (e.offsets ? 0 : i * 0.008) : 0;
    const velocity = e.velocity * (e.levels?.[i] ?? 1) * (e.track === "guitar" && !e.levels ? 1 - i * 0.04 : 1);
    const at = time + (e.offsets?.[i] ?? 0) + strum;
    if (cut !== null && at >= cut) return;
    if (cut !== null && at + duration > cut) instrument.triggerAttackRelease(n, cut - at, at, velocity, FADE, e.gain);
    else instrument.triggerAttackRelease(n, duration, at, velocity, e.release, e.gain);
  });
}

/**
 * The metronome's click: a triangle under an amplitude envelope, as Tone.Synth plays it, but each click on its own
 * oscillator, at its pitch outright, under its own envelope.
 * - The pitch on the oscillator itself: Chrome renders an oscillator whose frequency comes in from a connected signal
 *   (as Tone.Synth's does) differently with where in the context it plays (the same click came out -17 to -29 dB
 *   apart on the page and in an offline render, or after the page had clicked before).
 * - An envelope per click: with one shared, the next click's automation is written (a lookahead early) while the last
 *   one still rings, and when the audio thread finds the parameter locked by that write it holds its last value for
 *   the quantum (Chrome's AudioParam try-lock): now and then a click's release came out wrong on the page (-82 dB).
 */
export class Click {
  private readonly output = new Tone.Gain(1);

  connect(node: Tone.InputNode): this {
    this.output.connect(node);
    return this;
  }

  /** A click of `note` (a pitch name, as Tone.Synth takes it) held `duration` seconds from `time`, at `velocity`. */
  triggerAttackRelease(note: string, duration: number, time: number, velocity: number) {
    const context = Tone.getContext();
    const envelope = new Tone.AmplitudeEnvelope({ attack: 0.001, decay: 0.05, sustain: 0, release: 0.02 }).connect(this.output);
    const oscillator = context.createOscillator();
    oscillator.type = "triangle";
    oscillator.frequency.setValueAtTime(Tone.Frequency(note).toFrequency(), 0);
    Tone.connect(oscillator, envelope);
    oscillator.start(time);
    oscillator.stop(time + duration + 0.1);
    oscillator.onended = () =>
      whenRendered(context, () => {
        oscillator.disconnect();
        envelope.dispose();
      });
    envelope.triggerAttackRelease(duration, time, velocity);
  }
}

/** The click on a beat: higher on the downbeat. */
export function clickAt(click: Click, time: number, downbeat: boolean) {
  click.triggerAttackRelease(downbeat ? "E6" : "A5", 0.03, snapTime(time), downbeat ? 0.9 : 0.55);
}

/**
 * Start or resume the audio. Call it inside a click: browsers only let a page start sound from one. On an iPhone
 * it also keeps the page in playback mode, so the band sounds with the ringer switch on silent (`session.ts`).
 */
export function wakeAudio() {
  holdSession();
  if (Tone.getContext().state !== "running") void Tone.start().catch(() => {});
}

/**
 * Where each new chorus of a schedule starts (beats): the first bar of a form chorus after another one, so not
 * the first chorus the schedule plays, nor the intro or ending.
 */
export function chorusStarts(schedule: Pick<Schedule, "bars">): number[] {
  const starts: number[] = [];
  let last: number | null = null;
  for (const bar of schedule.bars) {
    if (bar.ref?.part !== "form") continue;
    if (last !== null && bar.chorus > last) starts.push(bar.startBeat);
    last = bar.chorus;
  }
  return starts;
}

/**
 * Plays a Schedule with Tone.js. All times are in beats on the Transport, so
 * tempo changes take effect right away, even while playing.
 */
export class Player {
  private channels!: Record<Mixable, Tone.Channel>;
  private voices: Voices | null = null;
  /** What's playing: the schedule, its beat clock and the notes handed to Tone so far (`feed.ts`). */
  private run: Run | null = null;
  private endId: number | null = null;
  /** The timer that stops the band after the last chord rings; cleared by a restart or a stop. */
  private endTimer: number | null = null;
  private passIds: number[] = [];
  /** Pending pass and wrap timers (`later`). */
  private timers = new Set<number>();
  /** The Transport event that starts the ritard into the final hit (`ritardFor`). */
  private ritardId: number | null = null;
  /** The tempo the user set; the Transport's own bpm runs under it during a ritard. */
  private tempo: number | null = null;
  private loaded: Promise<void> | null = null;
  /** True between our `play` and `stop`: stopping a stopped Transport would undo its last stop (see `play`). */
  private running = false;
  /** Each schedule's run is a generation; a jump ends the earlier ones' notes on its beat (`cut`). */
  private generation = 0;
  private cut: { generation: number; time: number } | null = null;
  /** A schedule swapped in place (`swapTo`) plays nothing before this time (seconds), the old one's until then. */
  private from: { generation: number; time: number } | null = null;
  /** Runs a jump left, playing on until the jump's beat; disposed after it. */
  private retiring: { run: Run; timer: number }[] = [];
  private sprites: Promise<SpriteFiles> | null = null;
  private room!: Tone.Convolver;
  /** The seed the room's impulse was made from (null: Math.random). */
  private roomSeed: number | null = null;

  /**
   * With a seed, every `play` draws the drums' velocity jitter and round-robin takes from it afresh and the room is
   * made from it, so two plays of a schedule, or a play and its offline render (`offline.ts`), are the same audio. Null
   * (the default) draws from Math.random, as the band always has. Set by the recording scripts.
   */
  seed: number | null = null;

  private styleMix: Partial<Record<Track, number>> = {};
  /** Sounds' files fetched on a page's request (`needSound`), apart from the band's. */
  private soundFiles = new Map<SpriteName, Promise<Tone.ToneAudioBuffer>>();
  private master: Tone.Gain | null = null;
  private muted = false;
  /** The master level (0 to 1) the gain returns to when not muted. */
  private masterLevel = 1;
  private levels: Record<Mixable, number> = { bass: 1, piano: 1, guitar: 1, drums: 1, melody: 1, left: 1, guide: 1, metronome: 1 };
  /** Muted or silenced by a solo: kept here, since Tone's channel mute is only its volume at -Infinity and setting the
   * volume again (a new schedule's style mix) would undo it. */
  private mutes: Record<Mixable, boolean> = { bass: false, piano: false, guitar: false, drums: false, melody: false, left: false, guide: false, metronome: false };

  metronomeOn = false;
  /** Which beats the metronome clicks; the count-in always clicks every beat. */
  clickMode: ClickMode = "every";
  onPosition: (p: Position | null) => void = () => {};
  onLoop: () => void = () => {};
  /** Called when a pass of a loop ends and the next begins (every chorus of a key cycle, and on each wrap). */
  onPass: () => void = () => {};
  /** Called when a run that doesn't loop reaches a new chorus (not the first it plays). */
  onChorus: () => void = () => {};
  /** Called when playback stops: `finished` is true when the song ran to its end, false when stopped. */
  onEnd: (finished: boolean) => void = () => {};

  /**
   * Fetch and decode the sample files, without starting the audio (no user gesture needed: a
   * suspended AudioContext decodes). Runs once; `load` waits on the same files. A failure lets a
   * later call try again.
   */
  preload(): Promise<void> {
    return this.fetchSprites().then(() => {});
  }

  /**
   * Fetch a sound's file (`SOUNDS`) that isn't one of the band's (a transcribed horn's line) and add its voice once the
   * instruments are built; `load` and `files` wait for it from then on. Runs once a sound; a failure lets a later call
   * try again.
   */
  needSound(name: string): Promise<void> {
    if (!isSound(name)) return Promise.resolve();
    const sprite = SOUNDS[name].sprite as SpriteName;
    if (SPRITES.includes(sprite)) return this.fetchSprites().then(() => {});
    let file = this.soundFiles.get(sprite);
    if (!file) {
      file = loadSprite(BASE + sprites[sprite].file);
      this.soundFiles.set(sprite, file);
      file.catch(() => this.soundFiles.delete(sprite));
    }
    return file.then((buffer) => {
      if (this.voices && !this.voices.sounds[name] && this.channels) this.voices.sounds[name] = soundVoice(name, buffer, this.channels);
    });
  }

  private fetchSprites() {
    if (!this.sprites) {
      // One file per instrument, loaded in parallel and shared by every voice.
      this.sprites = Promise.all(SPRITES.map((name) => loadSprite(BASE + sprites[name].file))).then(
        (buffers) => Object.fromEntries(SPRITES.map((name, i) => [name, buffers[i]])) as SpriteFiles,
      );
      this.sprites.catch(() => {
        this.sprites = null;
      });
    }
    return this.sprites;
  }

  /** Start the audio and create the instruments, on the preloaded samples. Call after a user gesture. */
  load(): Promise<void> {
    // Every Play wakes the audio, inside the click: a phone suspends it on a call, a lock or a switch to another app.
    wakeAudio();
    if (this.loaded) return this.loaded;
    const attempt = (async () => {
      // The files start loading before the audio starts, so a load without a preload loses no time.
      const files = this.files();
      await Tone.start();
      // the sounds a page asked for come with the band's files, so a horn's line doesn't start on the piano
      this.build(await files);
      await Tone.loaded();
    })();
    this.loaded = attempt;
    // A failed start (the files didn't come, say) is tried again on the next Play.
    attempt.catch(() => {
      if (this.loaded === attempt) this.loaded = null;
    });
    return attempt;
  }

  /**
   * The mixer and the instruments on decoded sample files, in Tone's current context: the page's, or an offline one
   * (`offline.ts` builds a second player there on the page's files).
   */
  build(files: SpriteFiles) {
    if (!this.channels) this.buildMixer();
    this.voices = buildVoices(files, this.channels);
    Tone.getTransport().on("loop", () => this.later(() => this.onLoop(), 0));
    // The grid the instruments put their times on is counted from the Transport's start (`snapTime`).
    const context = Tone.getContext();
    Tone.getTransport().on("start", (time: number) => setTimeOrigin(context, time));
  }

  /**
   * The decoded sample files (fetched once, as `preload` does), with the sounds a page asked for (`needSound`; one that
   * failed is left out), for `load` and the offline renders (`offline.ts`, `render.ts`).
   */
  async files(): Promise<SpriteFiles> {
    const band = await this.fetchSprites();
    const asked = await Promise.all([...this.soundFiles].map(async ([name, file]) => [name, await file.catch(() => null)] as const));
    return { ...band, ...Object.fromEntries(asked.filter(([, b]) => b)) } as SpriteFiles;
  }

  /** The master gain, compressor, room and channels: built once, so a load tried again doesn't build a second set. */
  private buildMixer() {
    const desk = buildDesk(this.muted ? 0 : this.masterLevel, this.roomBuffer());
    this.master = desk.master;
    this.room = desk.room;
    if (import.meta.env.DEV && !Tone.getContext().isOffline) (window as unknown as { __jazzStand: unknown }).__jazzStand = { preMute: desk.out, Tone, player: this };
    this.channels = desk.channels;
  }

  /** The room's impulse (`roomImpulse`), from the seed when there is one. */
  private roomBuffer() {
    this.roomSeed = this.seed;
    return roomBuffer(this.seed === null ? Math.random : seededRandom(this.seed));
  }

  /** The mix, metronome and tempo, for an offline render of what this player plays (`offline.ts`). Read it in the page's context. */
  settings(): PlayerSettings {
    return { levels: { ...this.levels }, mutes: { ...this.mutes }, metronomeOn: this.metronomeOn, clickMode: this.clickMode, tempo: this.baseTempo };
  }

  /** Take another player's `settings` (before `play`). */
  useSettings(s: PlayerSettings) {
    this.levels = { ...s.levels };
    this.mutes = { ...s.mutes };
    this.metronomeOn = s.metronomeOn;
    this.clickMode = s.clickMode;
    this.setTempo(s.tempo);
    (Object.keys(this.levels) as Mixable[]).forEach((t) => this.setVolume(t, this.levels[t]));
  }

  /** What's playing, for the dev tools (scripts/record-site.js). */
  schedule: Schedule | null = null;
  /** The Transport beat where the schedule's beat 0 sits: 0 from a start, later after a jump or a swap in place. */
  origin = 0;

  /**
   * Replace what's playing. The Transport keeps its position, so this works mid-song: with the same
   * `origin` the new schedule's beats line up with the old one's (a rebuild for a new key or tempo);
   * a later origin puts its beat 0 there (a loop turned on or off at the bar that's playing).
   * Notes already handed to the audio clock (the lookahead) sound as they were.
   */
  setSchedule(schedule: Schedule, origin = this.origin) {
    this.schedule = schedule;
    this.origin = origin;
    this.styleMix = schedule.mix;
    (Object.keys(this.levels) as Mixable[]).forEach((t) => this.setVolume(t, this.levels[t]));
    const transport = Tone.getTransport();
    if (this.run) this.disposeRun(this.run);
    this.run = null;
    if (this.endId !== null) transport.clear(this.endId);
    this.endId = null;
    this.clearEndTimer();
    for (const id of this.passIds) transport.clear(id);
    this.passIds = [];
    this.followRitard();

    const events = byTime(schedule.events);
    const marks = marksByBeat(schedule.beats);
    const run: Run = {
      generation: ++this.generation,
      schedule,
      origin,
      events,
      marks,
      lastBeat: Math.max(-1, ...marks.keys()),
      pending: new Set(),
      clockId: -1,
      stopAt: Infinity,
      lastNext: null,
    };
    this.run = run;
    // The notes up to the clock's first beat go to Tone now, from up to `LEAD` before beat 0 (a note the band
    // plays a little early still sounds); from there the clock hands over each next beat's notes.
    const PPQ = transport.PPQ;
    const now = transport.state === "started" ? transport.ticks / PPQ : 0;
    const first = Math.max(origin, Math.ceil(now - 1e-6)) - origin;
    this.feed(run, Math.max(-LEAD, now - origin), first + 1);
    run.clockId = transport.scheduleRepeat((time) => this.tick(run, time), ticks(1), ticks(origin));

    if (schedule.loop) {
      transport.setLoopPoints(ticks(origin + schedule.loop.start), ticks(origin + schedule.loop.end));
      transport.loop = true;
      // Each pass of the loop ends where the next copy begins. The Transport reaches the first copy's
      // start on its way in and again on every wrap. A plain timer, not Draw (see below).
      this.passIds = schedule.passes.map((beat) =>
        transport.schedule((time) => {
          this.later(() => this.onPass(), Math.max(0, (time - Tone.now()) * 1000));
        }, ticks(origin + beat)),
      );
    } else {
      transport.loop = false;
      // Each new chorus, for Speed up. A Transport event and a plain timer, so it counts in a background tab too.
      for (const beat of chorusStarts(schedule))
        this.passIds.push(transport.schedule((time) => this.later(() => this.onChorus(), Math.max(0, (time - Tone.now()) * 1000)), ticks(origin + beat)));
      // Let the last chord and the crash ring out (`ringSeconds`, from the last bar's downbeat, at the
      // tempo the ritard slowed to), then fade gently and stop. Plain timers, not Tone's Draw queue:
      // Draw drops callbacks when animation frames are throttled.
      const lastStart = schedule.bars.at(-1)?.startBeat ?? 0;
      const lastBeats = schedule.totalBeats - lastStart;
      const ring = () => ringSeconds(lastBeats, transport.bpm.value);
      const at = Math.round((origin + lastStart) * transport.PPQ);
      if (transport.state === "started" && transport.ticks > at) {
        // A new schedule after the last downbeat (a tempo change while it rings): finish from here.
        const past = ((transport.ticks - at) / transport.PPQ) * (60 / transport.bpm.value);
        this.endAfter(Tone.now() + Math.max(0, ring() - past));
      } else {
        this.endId = transport.schedule((time) => this.endAfter(time + ring()), `${at}i`);
      }
    }
  }

  /**
   * Go to another place while playing, on the next beat: the band plays on until that beat, then
   * the new schedule starts there with its first bar's downbeat, so the pulse never stops. Notes of
   * the old schedule still sounding on that beat fade out quickly, as they do on a restart.
   */
  jumpTo(schedule: Schedule) {
    if (!this.running || !this.playing) return this.play(schedule);
    const { beat } = this.retireAtNextBeat();
    this.setSchedule(schedule, beat);
  }

  /**
   * Swap in a schedule built for the same place (a loop set or cleared from the bar that's sounding, or a key,
   * style or tempo change), keeping the Transport where it is: the old schedule plays on to the next beat and
   * stops there as a jump does (what still rings fades, what it queued past the beat never sounds), and the new
   * one takes over on that beat. Its notes before the beat are skipped, so the two never sound together, and a
   * chord or bass note of it that began earlier and should still be sounding is struck on the beat for what is
   * left of it, so nothing drops out (not inside a loop's repeating copies, where it would come back every pass).
   */
  swapTo(schedule: Schedule, origin = this.origin) {
    if (!this.running || !this.playing || !this.run) return this.setSchedule(schedule, origin);
    const { beat, time } = this.retireAtNextBeat();
    this.from = { generation: this.generation + 1, time: time - JUMP_EARLY };
    this.setSchedule(swappedIn(schedule, beat - origin), origin);
  }

  /**
   * Hand the old schedule over on the next beat past Tone's lookahead: its parts stop there (the notes a hair
   * early), what they still play before it ends there, and what is sounding then fades. Returns that beat
   * (Transport beats) and its time (seconds).
   */
  private retireAtNextBeat(): { beat: number; time: number } {
    const transport = Tone.getTransport();
    const PPQ = transport.PPQ;
    // Tone.now() is already the lookahead ahead of what's heard: everything before it is scheduled.
    const soon = Tone.now() + JUMP_MARGIN;
    const tick = transport.getTicksAtTime(soon);
    const beat = Math.ceil(tick / PPQ - 1e-6);
    const time = soon + ((beat * PPQ - tick) / PPQ) * (60 / transport.bpm.getValueAtTime(soon));
    // The run's clock and notes end on the beat (its notes a hair before it: `cut`); its last notes still play.
    const run = this.run;
    this.run = null;
    if (run) {
      run.stopAt = beat;
      const entry = { run, timer: 0 };
      entry.timer = window.setTimeout(() => {
        this.disposeRun(run);
        this.retiring = this.retiring.filter((r) => r !== entry);
      }, (time - Tone.now() + 1) * 1000);
      this.retiring.push(entry);
    }
    // What the old run still plays before the beat ends on it; what is sounding then fades.
    this.cut = { generation: this.generation + 1, time: time - JUMP_EARLY };
    this.releaseAll(FADE, time - JUMP_EARLY);
    return { beat, time };
  }

  private disposeRetiring() {
    for (const r of this.retiring) {
      window.clearTimeout(r.timer);
      this.disposeRun(r.run);
    }
    this.retiring = [];
  }

  /** Take a run's clock and the notes it handed to Tone off the Transport. */
  private disposeRun(run: Run) {
    const transport = Tone.getTransport();
    transport.clear(run.clockId);
    for (const id of run.pending) transport.clear(id);
    run.pending.clear();
  }

  /** Hand Tone the run's notes from beat `from` up to `to` (schedule beats), each one shot on its tick. */
  private feed(run: Run, from: number, to: number) {
    const transport = Tone.getTransport();
    const PPQ = transport.PPQ;
    // Ticks Tone has already passed (it runs its lookahead ahead of what's heard) would never sound.
    const passed = transport.state === "started" ? transport.ticks : -1;
    for (let i = firstAtOrAfter(run.events, from); i < run.events.length && run.events[i].time < to; i++) {
      const e = run.events[i];
      const beat = run.origin + e.time;
      if (beat >= run.stopAt) break;
      const tick = Math.round(beat * PPQ);
      if (tick < 0 || tick <= passed) continue;
      // Cleared once played, so the note doesn't come back when a loop brings the Transport round again.
      const id = transport.schedule((time) => {
        run.pending.delete(id);
        transport.clear(id);
        this.playNote(time, e, run.generation);
      }, `${tick}i`);
      run.pending.add(id);
    }
  }

  /**
   * The run's clock, on every beat: hand Tone the next beat's notes (the loop's first beat after its last),
   * then the metronome and the playhead.
   */
  private tick(run: Run, time: number) {
    const transport = Tone.getTransport();
    const beat = Math.round(transport.getTicksAtTime(time) / transport.PPQ);
    if (beat >= run.stopAt) return;
    const { schedule } = run;
    const b = beat - run.origin;
    const next = beatAfter(b, schedule.loop);
    if (next !== run.lastNext) {
      run.lastNext = next;
      // From the last beat on, everything left (the final chord's ring has no beats of its own).
      this.feed(run, next, !schedule.loop && b >= run.lastBeat ? Infinity : next + 1);
    }
    const mark = run.marks.get(b);
    if (!mark) return;
    // Swapped in place: the old clock still ticks and draws up to the swap's beat.
    if (this.from && run.generation === this.from.generation && time < this.from.time) return;
    if (mark.click && (mark.countIn || (this.metronomeOn && clicksOn(this.clickMode, mark.beat, schedule.beatsPerBar)))) {
      if (this.voices) clickAt(this.voices.click, time, mark.beat === 0);
    }
    const origin = run.origin;
    Tone.getDraw().schedule(() => {
      if (Tone.getTransport().state === "started") this.onPosition({ bar: mark.bar, beat: mark.beat, countIn: mark.countIn, schedule, origin });
    }, time);
  }

  /**
   * At audio time `at`, fade the band out over `END_FADE`, then stop as a finished song (`onEnd(true)`). The timers are
   * the audio context's (they fire on Tone's clock, about its lookahead before `at`, and run in an offline render too),
   * and the fade starts on `at` itself, not whenever a timer happens to fire, so it is the same in every take.
   */
  private endAfter(at: number) {
    this.clearEndTimer();
    const context = Tone.getContext();
    this.endTimer = context.setTimeout(() => {
      // Web Audio starts a fade asked for in the past (a late timer) at once.
      this.releaseAll(END_FADE, at);
      this.endTimer = context.setTimeout(() => {
        this.endTimer = null;
        this.stop(true);
      }, END_FADE + 0.1);
    }, Math.max(0, at - Tone.now()));
  }

  /** The user's tempo: what the Transport plays at outside a ritard. */
  private get baseTempo() {
    return this.tempo ?? Tone.getTransport().bpm.value;
  }

  /**
   * Set the Transport's tempo for where it is in the schedule: the user's tempo, or, in a song that
   * ends, the ritard into the final hit (`ritardFor`): a linear ramp in time that lands the final
   * downbeat on its tick, then holds the slowed tempo through the final bar. From inside the ritard
   * (a new schedule or tempo mid-way) it carries on from the tempo it has reached (`ritardAt`).
   * Beats, the playhead and the end-of-song event are all in ticks, so they follow the ramp.
   */
  private followRitard() {
    const transport = Tone.getTransport();
    if (this.ritardId !== null) transport.clear(this.ritardId);
    this.ritardId = null;
    const base = this.baseTempo;
    // Setting the value drops any ramp still scheduled.
    transport.bpm.value = base;
    const r = this.schedule ? ritardFor(this.schedule, base) : null;
    if (!r) return;
    const beat = transport.ticks / transport.PPQ - this.origin;
    if (transport.state === "started" && beat > r.from) {
      const now = ritardAt(r, base, beat);
      transport.bpm.value = now.bpm;
      if (now.seconds > 0) transport.bpm.linearRampTo(now.target, now.seconds);
      return;
    }
    this.ritardId = transport.schedule((time) => {
      const start = ritardAt(r, this.baseTempo, r.from);
      transport.bpm.linearRampTo(start.target, start.seconds, time);
    }, `${Math.round((this.origin + r.from) * transport.PPQ)}i`);
  }

  /**
   * A plain timer for a loop's pass or wrap, cleared by `stop`, so a callback never reaches the next tune
   * (its page takes over `onPass` and `onLoop`). A rebuild in place keeps it: the pass still happened.
   */
  private later(run: () => void, ms: number) {
    const id = window.setTimeout(() => {
      this.timers.delete(id);
      run();
    }, ms);
    this.timers.add(id);
  }

  private clearTimers() {
    for (const id of this.timers) window.clearTimeout(id);
    this.timers.clear();
  }

  private clearEndTimer() {
    if (this.endTimer !== null) Tone.getContext().clearTimeout(this.endTimer);
    this.endTimer = null;
  }

  /** Fade out whatever is sounding (or about to) at `at`, over `fade` seconds: quickly but not as a click, unless the song is ending. */
  private releaseAll(fade = FADE, at?: number) {
    if (!this.voices) return;
    for (const sampler of [...Object.values(this.voices.samplers), ...Object.values(this.voices.sounds)]) sampler?.releaseAll(fade, at);
    this.voices.drums.stopAll(fade, at);
  }

  private playNote(time: number, e: NoteEvent, generation: number) {
    // A schedule a jump has left plays on until the jump's beat, and nothing of it rings past it.
    const cut = this.cut && generation < this.cut.generation ? this.cut.time : null;
    if (cut !== null && time >= cut) return;
    if (this.from && generation === this.from.generation && time < this.from.time) return;
    if (!this.voices) return;
    // At the tempo where the note starts (the same as Tone.Time's outside the ritard, and the same in every take inside it).
    const transport = Tone.getTransport();
    const duration = (Math.round(e.duration * transport.PPQ) * (60 / transport.bpm.getValueAtTime(time))) / transport.PPQ;
    strike(this.voices, e, time, duration, cut);
  }

  /** Start from the top of a schedule (the one set already when none is given). */
  play(schedule: Schedule | null = this.schedule) {
    if (!Tone.getContext().isOffline) wakeAudio();
    if (this.seed !== null) {
      this.voices?.drums.reseed(seededRandom(this.seed));
      this.voices?.samplers.guitar.reseed(seededRandom(this.seed + 1));
      this.voices?.samplers.piano.reseed(seededRandom(this.seed + 2));
      if (this.room && this.roomSeed !== this.seed) this.room.buffer = this.roomBuffer();
    }
    const transport = Tone.getTransport();
    // A restart while playing: end the old run's ringing notes and its pending end-of-song stop.
    this.clearEndTimer();
    this.releaseAll();
    this.cut = null;
    this.from = null;
    this.disposeRetiring();
    // Only stop a running Transport: Tone's TickSource.stop on a stopped one cancels its last stop, so for
    // one tick of the clock it runs on from where it stopped and plays whatever the schedule has there.
    if (this.running) transport.stop();
    this.running = true;
    transport.position = 0;
    if (schedule) this.setSchedule(schedule, 0);
    // Back on the user's tempo, with the ritard waiting at its place again.
    this.followRitard();
    transport.start("+0.05");
  }

  get playing() {
    return Tone.getTransport().state === "started";
  }

  stop(finished = false) {
    const transport = Tone.getTransport();
    if (!Tone.getContext().isOffline) releaseSession();
    this.clearEndTimer();
    this.clearTimers();
    if (this.running) transport.stop();
    this.running = false;
    this.cut = null;
    this.from = null;
    this.disposeRetiring();
    transport.position = 0;
    // A stop in or after the ritard leaves the Transport on the user's tempo.
    transport.bpm.value = this.baseTempo;
    Tone.getDraw().cancel(0);
    this.releaseAll();
    this.onPosition(null);
    this.onEnd(finished);
  }

  /** The user's tempo. In the ritard the band slows from the new tempo, from where it has got to. */
  setTempo(bpm: number) {
    this.tempo = bpm;
    if (this.schedule && !this.schedule.loop) this.followRitard();
    else Tone.getTransport().bpm.value = bpm;
  }

  setVolume(track: Mixable, level: number) {
    this.levels[track] = level;
    if (!this.channels) return;
    this.channels[track].volume.value = channelDb(track, level, this.mutes[track], this.styleMix);
  }

  /** Silence everything without stopping (the band keeps its place). */
  setMasterMute(mute: boolean) {
    this.muted = mute;
    if (this.master) this.master.gain.value = mute ? 0 : this.masterLevel;
  }

  /** The master volume, 0 to 1 (a gain after the compressor); Mute keeps it for when it's turned off. */
  setMasterLevel(level: number) {
    this.masterLevel = Math.min(1, Math.max(0, level));
    // A short ramp, so dragging the slider doesn't crackle.
    if (this.master && !this.muted) this.master.gain.rampTo(this.masterLevel, 0.03);
  }

  setMute(track: Mixable, mute: boolean) {
    this.mutes[track] = mute;
    this.setVolume(track, this.levels[track]);
  }
}
