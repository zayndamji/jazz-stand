import * as Tone from "tone";

/**
 * One audio file per instrument, holding every sample. Regions are [start, end, speaks] in seconds: `speaks` is how long
 * the sample takes to reach 6 dB under its peak (scripts/make_sprites.py).
 */
export type Regions = Record<string, number[]>;

export function loadSprite(url: string): Promise<Tone.ToneAudioBuffer> {
  return Tone.ToneAudioBuffer.load(url).then((audio) => new Tone.ToneAudioBuffer(audio));
}

/**
 * Seconds of the grid every scheduled time is put on (`snapTime`), counted from the Transport's start. Tone hands a
 * note its time from its clock's ticks, stepping tick by tick from the start of each clock window, so the same note's
 * time came out a few last-digit roundings apart on the page and in an offline render (their windows differ). Where a
 * time fell on a frame boundary (a take started on a frame, a beat on a whole frame), that decided which frame a gain
 * step landed on, and one sample differed. On the grid both get the very same number, and every take the same times
 * from its start. The step is no whole or simple fraction of a frame (root 2 tenths of a millisecond), and the points
 * sit a quarter step after each multiple of it, so none lies near a frame boundary, where a rounding could still tip
 * it (a note right on the Transport's start, a whole frame, was one); 0.07 ms at most moves nothing anyone hears.
 */
export const TIME_GRID = Math.SQRT2 * 1e-4;

/** Where the grid points sit in each step: a quarter after its start, so a time on the start itself is a quarter step from a rounding edge. */
const GRID_PHASE = 0.25;

/** Each Tone context's Transport start (`setTimeOrigin`): where its grid is counted from. */
const origins = new WeakMap<object, number>();

/** The Transport of `context` started at `time` (the player tells it on Tone's "start" event). */
export function setTimeOrigin(context: object, time: number) {
  origins.set(context, time);
}

/** `time` on the `TIME_GRID` from the Transport's start in `context` (Tone's current one by default). */
export function snapTime(time: number, context: object = Tone.getContext()): number {
  const origin = origins.get(context) ?? 0;
  return origin + (Math.round((time - origin) / TIME_GRID - GRID_PHASE) + GRID_PHASE) * TIME_GRID;
}

const SEMITONE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 } as const;

/** "D#3" to MIDI 51 (C4 = 60). */
export function noteToMidi(name: string): number {
  const m = /^([A-G])([#b]?)(-?\d+)$/.exec(name);
  if (!m) throw new Error(`bad note name: ${name}`);
  const accidental = m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0;
  return SEMITONE[m[1] as keyof typeof SEMITONE] + accidental + 12 * (Number(m[3]) + 1);
}

/** A region's note and velocity layer: "D#3" (one loudness) or "D#3v8" (Salamander's layer 8 of 16). */
export function parseRegion(name: string): { midi: number; layer: number | null } {
  const m = /^(.+?)(?:v(\d+))?$/.exec(name)!;
  return { midi: noteToMidi(m[1]), layer: m[2] ? Number(m[2]) : null };
}

/**
 * The velocity layer a note plays from (`layers` sorted, soft to hard): velocity 0.15 and under on the softest
 * sampled one up to 0.85 and over on Salamander's v14, as a pianist's touch, and between two layers either one, the
 * nearer more often, so a chord repeated at one level doesn't play the same recording every time.
 */
export function chooseLayer(velocity: number, layers: number[], random: () => number): number {
  const target = 4 + ((Math.min(0.85, Math.max(0.15, velocity)) - 0.15) / 0.7) * 10;
  let below = layers[0];
  for (const l of layers) if (l <= target) below = l;
  const above = layers.find((l) => l > target) ?? below;
  if (above === below) return below;
  return random() < (target - below) / (above - below) ? above : below;
}

/**
 * The sampled note closest to `midi` and the playback rate that tunes it.
 * On a tie it takes the higher sample, as Tone.Sampler does (it checks above first).
 */
export function pickSample(midi: number, sampled: number[]): { midi: number; rate: number } {
  let best = sampled[0];
  for (const s of sampled) {
    const d = Math.abs(s - midi);
    const bd = Math.abs(best - midi);
    if (d < bd || (d === bd && s > best)) best = s;
  }
  return { midi: best, rate: 2 ** ((midi - best) / 12) };
}

/** Where a voice starts in the shared buffer and how long it may play (never into the next region). */
export function voiceSpan(region: number[], rate: number): { offset: number; maxLen: number } {
  return { offset: region[0], maxLen: (region[1] - region[0]) / rate };
}

/**
 * Seconds of a sample's attack to skip so it reaches 6 dB under its peak `speak` seconds after the note's time, at
 * playback rate `rate` (output seconds): a slow-speaking sample (a horn's, up to 0.14 s) lands as late as the player's
 * own note does. Never negative: a sample quicker than `speak` plays from its start.
 */
export function attackSkip(region: number[], rate: number, speak: number): number {
  return region.length > 2 ? Math.max(0, region[2] / rate - speak) : 0;
}

/** Seconds a skipped attack (`attackSkip`) fades in over, so the sample doesn't start with a click. */
export const SKIP_FADE_IN = 0.008;

/**
 * Seconds a note that would run past its region fades over (the sample still rings where the
 * region ends: the bass is about 17 dB under its attack there). The fade is Tone's exponential
 * approach, which falls 20 dB in about 0.15 s and 40 dB in about 0.3 s of it, then reaches silence.
 */
export const CLAMP_FADE = 0.4;

/**
 * How long a note holds before its release and how long the release fades, inside its region
 * (`maxLen`, from `voiceSpan`). A note that fits plays its length with the instrument's release.
 * A longer one holds until the region's end less `CLAMP_FADE` and fades over that, so it ends
 * inside the region with a fade instead of being cut at it; that fade is never shorter than the
 * release, and never more than half the region.
 */
export function noteSpan(duration: number, maxLen: number, release: number): { hold: number; fade: number } {
  const fade = Math.min(Math.max(release, CLAMP_FADE), maxLen / 2);
  if (duration <= maxLen - fade) return { hold: Math.max(0.02, duration), fade: release };
  return { hold: Math.max(0.02, maxLen - fade), fade };
}

export interface SpriteSamplerOptions {
  buffer: Tone.ToneAudioBuffer;
  regions: Regions;
  /** Fade-out in seconds after a note ends. */
  release: number;
  /**
   * Low-pass per voice: cutoff runs from `low` Hz at velocity 0 to `high` Hz at velocity 1. With `follow`, `low` and
   * `high` are multiples of the note's own frequency (a horn's overtones fall off by harmonic, not by Hz).
   */
  brightness?: { low: number; high: number; follow?: boolean };
  /**
   * A horn's vibrato on a held note: the pitch swings `cents` either way `rate` times a second, starting `delay`
   * seconds into the note and growing to full depth over `rise` seconds.
   */
  vibrato?: { rate: number; cents: number; delay: number; rise: number };
  /**
   * Seconds after its time each note reaches 6 dB under its peak, as the player it stands for: each sample starts that
   * far into its attack (`attackSkip`), so slow and quick samples speak alike, on time against the band.
   */
  speak?: number;
  /** dB a second a held note's level falls from 150 ms in (a horn player easing off the note). */
  decay?: number;
  /** A breath under each note: pink noise band-passed around `hz`, `db` under the note's level. */
  breath?: { hz: number; db: number };
  /**
   * Vary each note, for an instrument sampled once per pitch (the guitar), so a repeated chord isn't the same
   * recording again: start up to `offset` seconds into the sample, detune up to `cents`, move the brightness by up to
   * `tone` (a factor either way), and in `neighbour` of the notes play it from the next sampled pitch instead.
   */
  vary?: { offset: number; cents: number; tone: number; neighbour: number };
  /**
   * A piano's key release in two stages instead of one fade to silence: when the note ends the damper takes it down
   * `damperDb(midi)` dB over about `time` seconds, then what rings on (the pedal, the strings, the room) fades over the
   * note's release. Measured on Kelly's piano on the 1959 Freddie Freeloader (context/piano-sound.md): his chords
   * fall 11 to 19 dB in the first half beat and the piano never drops to silence between them.
   */
  damper?: { time: number };
  /**
   * Start each note early by its sample's speaking time (the region's `speaks`) less this many seconds, never late, so
   * it comes within 6 dB of its peak this long after its time, as the ride's samples do (0 to 5 ms). The piano and bass
   * samples take 10 to 25 ms: played from their time they landed 12 to 25 ms behind the ride (context/piano-sound.md).
   */
  onTime?: number;
}

/** The ring after a damper's drop falls 8.7 dB every `release / RING_TAU` seconds (about 40 dB over the release). */
export const RING_TAU = 4.5;
/** How long the source runs after the drop, in releases: about 40 dB further down by then. */
export const RING_LENGTH = 1.6;

/**
 * dB a piano's damper takes off a note when the key comes up: the bass strings' heavy dampers stop them slowest
 * (7 dB at E2), the middle most (13 dB around C4 to E5), the top less again (the highest strings have no dampers),
 * and the ring after it stands for the pedal and the room. Deeper (22 dB) sounded like the chords being cut off.
 */
export function damperDb(midi: number): number {
  if (midi <= 40) return 7;
  if (midi <= 60) return 7 + ((midi - 40) / 20) * 6;
  if (midi <= 76) return 13;
  return Math.max(5, 13 - ((midi - 76) / 12) * 6);
}

/** The sampled note nearest `midi` but the given one, for `vary.neighbour` (the next one up or down). */
export function neighbourSample(midi: number, nearest: number, sampled: number[]): number {
  let best: number | null = null;
  for (const s of sampled) if (s !== nearest && (best === null || Math.abs(s - midi) < Math.abs(best - midi))) best = s;
  return best !== null && Math.abs(best - midi) <= 4 ? best : nearest;
}

/**
 * Cleanups an offline render (`offline.ts`) runs once its audio has passed their time, keyed by the Tone context.
 * Tone ends a source from its context's timers, and an offline render runs that clock ahead of its audio, so a voice
 * disconnected then would be cut before it is heard. An offline context with no entry keeps its voices connected.
 */
export const afterRender = new WeakMap<object, { time: number; run: () => void }[]>();

/** Run `cleanup` now, or in an offline context once its audio has rendered up to now (`afterRender`). */
export function whenRendered(context: { isOffline: boolean; now(): number }, cleanup: () => void) {
  if (!context.isOffline) cleanup();
  else afterRender.get(context)?.push({ time: context.now(), run: cleanup });
}

interface Voice {
  source: Tone.ToneBufferSource;
  /** The voice's own level, which `releaseAll` fades (see `fadeVoice`). */
  amp: GainNode;
  start: number;
  midi: number;
}

/**
 * Fade a voice's own gain to silence from `at` over about `fade` seconds, or mute it outright when it
 * hasn't started by then. Not through Tone's `stop`: on a source queued to start later (Tone schedules
 * the lookahead early), its stop keeps the start level set for the start time, so the note would still
 * sound at full level until the source ends; and on a note already in its release, the stop cancels that
 * fade and brings the note back up first. The native source plays on, silent, to its own end.
 */
export function fadeVoice(amp: GainNode, start: number, at: number, fade: number) {
  amp.gain.cancelScheduledValues(at);
  if (start >= at) amp.gain.setValueAtTime(0, at);
  else amp.gain.setTargetAtTime(0, at, Math.max(0.005, fade / 5));
}

/** The playback rate through a held note with vibrato: `rate` swinging `cents` either way, rising in over `rise` s. */
export function vibratoCurve(rate: number, vib: { rate: number; cents: number; rise: number }, seconds: number): number[] {
  const n = Math.max(2, Math.ceil(seconds * 100));
  const out: number[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const t = (i / (n - 1)) * seconds;
    const depth = vib.cents * Math.min(1, t / Math.max(0.01, vib.rise));
    out[i] = rate * 2 ** ((depth * Math.sin(2 * Math.PI * vib.rate * t)) / 1200);
  }
  return out;
}

/**
 * A sampler that plays regions of one shared buffer (no copies of the audio).
 *
 * Findings from Tone's ToneBufferSource and OneShotSource:
 * - start(time, offset, duration, gain) starts the native source at `offset` (it is not
 *   given a length) and, when `duration` is set, calls stop(time + duration). Nothing
 *   else keeps a voice inside its region, so notes are ended early enough (see below).
 * - stop(t) does not cut at t. It ramps the gain to 0 over fadeOut starting at t and
 *   stops the native source later (fadeOut after t, plus twice that for an exponential curve).
 *   The ramp is in output time, so playbackRate does not change it.
 * - The curve defaults to "linear". Tone.Sampler uses "exponential", so this does too.
 * - After onended the source disposes itself.
 */
export class SpriteSampler {
  private readonly output = new Tone.Gain(1);
  private readonly names: number[];
  private readonly byMidi = new Map<number, number[]>();
  private voices = new Set<Voice>();
  /** Draws `vary`'s changes: `Math.random`, or a seeded source (`reseed`), as the drums' takes. */
  private random: () => number = Math.random;

  /** Draw `vary`'s changes from `random` from here on. */
  reseed(random: () => number) {
    this.random = random;
  }

  /** For a sampler with velocity layers, each sampled note's layers (sorted soft to hard) and their regions. */
  private readonly layered = new Map<number, { layers: number[]; regions: Map<number, number[]> }>();

  constructor(private readonly options: SpriteSamplerOptions) {
    for (const [name, region] of Object.entries(options.regions)) {
      const { midi, layer } = parseRegion(name);
      if (layer === null) {
        this.byMidi.set(midi, region);
        continue;
      }
      const at = this.layered.get(midi) ?? { layers: [] as number[], regions: new Map<number, number[]>() };
      at.layers.push(layer);
      at.layers.sort((a, b) => a - b);
      at.regions.set(layer, region);
      this.layered.set(midi, at);
      // The middle layer stands in for the note wherever a single region is asked for.
      if (!this.byMidi.has(midi) || layer === 8) this.byMidi.set(midi, region);
    }
    this.names = [...this.byMidi.keys()];
  }

  /** The draw that picks between two layers, shared by the notes of one chord (struck within 30 ms of each other). */
  private layerDraw = { time: -1, value: 0 };

  /** The region a note plays: its velocity's layer when the note has layers, every note of a chord on the same side. */
  private regionFor(sampled: number, velocity: number, time: number): number[] {
    const at = this.layered.get(sampled);
    if (!at) return this.byMidi.get(sampled)!;
    if (Math.abs(time - this.layerDraw.time) > 0.03) this.layerDraw = { time, value: this.random() };
    const draw = this.layerDraw.value;
    return at.regions.get(chooseLayer(velocity, at.layers, () => draw))!;
  }

  connect(node: Tone.InputNode): this {
    this.output.connect(node);
    return this;
  }

  /**
   * Velocity is the gain, as in Tone.Sampler. `release` replaces the instrument's release for this note. `gain`
   * scales the level and leaves the velocity's brightness alone.
   */
  triggerAttackRelease(midi: number, duration: number, time: number, velocity = 1, release = this.options.release, gain = 1) {
    time = snapTime(time);
    const vary = this.options.vary;
    let { midi: sampled, rate } = pickSample(midi, this.names);
    let skip = 0;
    let tone = 1;
    if (vary) {
      const r = this.random;
      if (r() < vary.neighbour) sampled = neighbourSample(midi, sampled, this.names);
      rate = 2 ** ((midi - sampled + (r() * 2 - 1) * (vary.cents / 100)) / 12);
      skip = r() * vary.offset;
      tone = vary.tone ** (r() * 2 - 1);
    }
    const region = this.regionFor(sampled, velocity, time);
    const onTime = this.options.onTime;
    if (onTime !== undefined && region.length > 2) time = snapTime(time - Math.max(0, region[2] / rate - onTime));
    const attack = this.options.speak !== undefined ? attackSkip(region, rate, this.options.speak) : 0;
    skip += attack;
    const span = voiceSpan(region, rate);
    const offset = span.offset + skip * rate;
    const maxLen = span.maxLen - skip;
    const source = new Tone.ToneBufferSource({
      url: this.options.buffer,
      curve: "exponential",
      fadeOut: release,
      ...(attack > 0 && { fadeIn: SKIP_FADE_IN }),
      playbackRate: rate,
    });
    const amp = Tone.getContext().createGain();
    amp.gain.value = gain;
    source.connect(amp);
    let filter: Tone.Filter | undefined;
    const b = this.options.brightness;
    if (b) {
      const v = Math.min(1, Math.max(0, velocity));
      const scale = b.follow ? 440 * 2 ** ((midi - 69) / 12) : 1;
      filter = new Tone.Filter({ type: "lowpass", rolloff: -12, frequency: Math.min(16000, scale * b.low * (b.high / b.low) ** v * tone) });
      Tone.connect(amp, filter);
      filter.connect(this.output);
    } else Tone.connect(amp, this.output);

    source.start(time, offset, maxLen, velocity);
    // End the note early enough for its release fade to finish inside the region: this clamp is
    // what keeps a voice out of the next sample. (Tone stops the native source itself after the
    // fade; stopping it ourselves would be overridden by that later stop.) A note longer than the
    // region fades out over `CLAMP_FADE` before the region ends (about 2.7 s into a bass note).
    const damper = this.options.damper;
    // With a damper the ring after the drop decays smoothly, about 40 dB over the release (as strings do under a
    // half-held pedal), and the source runs on until it is about 40 dB down; Tone's own fade-out falls 20 dB in its
    // first third and cut the ring short.
    const ring = damper ? release * RING_LENGTH : 0;
    const { hold, fade } = noteSpan(duration, maxLen - (damper ? damper.time + ring : 0), release);
    source.fadeOut = damper ? 0.05 : fade;
    if (damper) {
      // The key comes up: the damper's quick drop, then the ring from where the drop left it.
      const up = snapTime(time + hold);
      amp.gain.setValueAtTime(gain, up);
      amp.gain.setTargetAtTime(gain * 10 ** (-damperDb(midi) / 20), up, damper.time / 3);
      amp.gain.setTargetAtTime(0, snapTime(up + damper.time), release / RING_TAU);
      source.stop(snapTime(up + damper.time + ring));
    } else source.stop(snapTime(time + hold));
    const vib = this.options.vibrato;
    if (vib && hold > vib.delay + 0.1) source.playbackRate.setValueCurveAtTime(vibratoCurve(rate, vib, hold - vib.delay), time + vib.delay, hold - vib.delay);
    const decay = this.options.decay;
    if (decay && hold > 0.25) {
      amp.gain.setValueAtTime(gain, time + 0.15);
      amp.gain.exponentialRampToValueAtTime(gain * 10 ** (-decay * (hold - 0.15) / 20), time + hold);
    }
    let breath: Tone.Noise | undefined;
    const br = this.options.breath;
    if (br) {
      // the breath follows the note: in with its attack, out with its release
      breath = new Tone.Noise("pink");
      const shape = new Tone.Filter({ type: "bandpass", frequency: br.hz, Q: 0.8 });
      const level = Tone.getContext().createGain();
      const peak = velocity * gain * 10 ** (br.db / 20);
      level.gain.setValueAtTime(0, time);
      level.gain.linearRampToValueAtTime(peak, time + 0.03);
      level.gain.setValueAtTime(peak, time + hold);
      level.gain.linearRampToValueAtTime(0, time + hold + fade);
      breath.connect(shape);
      Tone.connect(shape, level);
      Tone.connect(level, filter ?? this.output);
      breath.start(time).stop(time + hold + fade + 0.05);
      const noise = breath;
      noise.onstop = () => whenRendered(source.context, () => { level.disconnect(); shape.dispose(); noise.dispose(); });
    }

    // A piano has one string per key: a note struck again while the last one still rings takes its place (the old
    // sound fades in 40 ms) instead of two copies of the sample sounding together, which phase against each other.
    if (damper) for (const v of this.voices) if (v.midi === midi && v.start < time) fadeVoice(v.amp, v.start, time, 0.04);
    const voice: Voice = { source, amp, start: time, midi };
    this.voices.add(voice);
    source.onended = () => {
      this.voices.delete(voice);
      whenRendered(source.context, () => {
        amp.disconnect();
        filter?.dispose();
      });
    };
  }

  /**
   * Fade every voice sounding or queued at `at` (default now) over `fade` seconds (else the instrument's
   * own release); a voice queued to start at or after `at` never sounds.
   */
  releaseAll(fade = this.options.release, at = Tone.now()) {
    for (const { amp, start } of this.voices) fadeVoice(amp, start, at, fade);
    this.voices.clear();
  }
}
