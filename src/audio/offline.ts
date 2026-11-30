import * as Tone from "tone";
import { END_FADE, Player, type PlayerSettings, type SpriteName } from "./player";
import { afterRender } from "./sprite";
import { ringSeconds, ritardAt, ritardFor, type Schedule } from "../engine/schedule";

/**
 * Renders a schedule faster than real time: a second `Player` built in a Tone offline context on the page's
 * decoded samples plays it there, through the same code as on the page (its beat clock, `playNote`, instruments,
 * channels, room and compressor, ritard and end-of-song fade), and the context renders the result into a buffer.
 * The recording scripts use it (`scripts/record-fast.js`); an export of the backing track can too.
 *
 * The audio renders a chunk at a time (`CHUNK`), suspended between chunks: there Tone's clock runs on to the end of
 * the next chunk with the offline context as Tone's current one (handing over the notes that start in it), the voices
 * whose audio has rendered are disconnected (`afterRender`), and the page gets its own context back while the chunk
 * renders. As on the page, only the notes sounding are in the graph: with every note of a song in it at once, the
 * audio rendered more slowly than real time. A native OfflineAudioContext, not standardized-audio-context's: that
 * one connects nodes only when its render starts, so none could be added between chunks.
 */

/** Frames rendered between two runs of the clock (64 render quanta, about 0.2 s: from about 0.3 s up, the longer graph renders more slowly). */
const CHUNK = 128 * 64;

/** Seconds the Transport starts after the context does, as `Player.play` starts it ("+0.05"). */
const START = 0.05;

/** Seconds a user's stop fades over (`FADE` in player.ts), and a little air after it. */
const STOP_FADE = 0.08;
const TAIL = 0.1;

/**
 * Seconds from the Transport's start to the player's stop at the end of a song, through the ritard, the ring and
 * the end fade; null for a schedule that loops (it never ends by itself). `bpm` is the tempo it plays at.
 */
export function songSeconds(schedule: Pick<Schedule, "bars" | "loop" | "beatsPerBar" | "totalBeats">, bpm: number): number | null {
  if (schedule.loop) return null;
  const lastStart = schedule.bars.at(-1)?.startBeat ?? 0;
  const r = ritardFor(schedule, bpm);
  const slowed = r ? ritardAt(r, bpm, r.from) : null;
  const downbeat = r && slowed ? (r.from * 60) / bpm + slowed.seconds : (lastStart * 60) / bpm;
  return downbeat + ringSeconds(schedule.totalBeats - lastStart, slowed?.target ?? bpm) + END_FADE + 0.1 + STOP_FADE;
}

export interface OfflineOptions {
  /** The mix, metronome and tempo to play with (a player's `settings()`, read in the page's context). */
  settings: PlayerSettings;
  /** The decoded sample files (a player's `samples()`). */
  samples: Record<SpriteName, Tone.ToneAudioBuffer>;
  /** Seed for the drums' draws and the room (`Player.seed`); null draws from Math.random. */
  seed?: number | null;
  /** Seconds to render from the Transport's start: by default to the end of the song (`songSeconds`), required for a loop. */
  seconds?: number;
  /** Default: the page's audio context's. */
  sampleRate?: number;
  /**
   * The context time the Transport starts at, to line a render up sample for sample with a real-time take (the same
   * float as there, so every note lands on the same time). Default 0.05, as a play from a fresh context.
   */
  startTime?: number;
  /** Frames rendered between runs of the clock (`CHUNK`, a multiple of 128). */
  chunkFrames?: number;
  /** Called with the offline player once it is built, before it plays (to watch what it hands the instruments). */
  onPlayer?: (player: Player) => void;
}

export interface OfflineRender {
  /** Stereo, from the context's time 0: the Transport starts `start` seconds in. */
  buffer: AudioBuffer;
  start: number;
  /** Wall-clock seconds spent running Tone's clock (handing notes over), and the rest of the time rendering audio. */
  clockSeconds: number;
  renderSeconds: number;
}

/** Render `schedule` offline (see the module comment). Nothing on the page is touched; the page's player can be stopped or playing. */
export async function renderOffline(schedule: Schedule, opts: OfflineOptions): Promise<OfflineRender> {
  const sampleRate = opts.sampleRate ?? Tone.getContext().sampleRate;
  const start = opts.startTime ?? START;
  const seconds = opts.seconds ?? songSeconds(schedule, opts.settings.tempo);
  if (seconds === null) throw new Error("a schedule that loops needs `seconds`");
  const chunk = opts.chunkFrames ?? CHUNK;
  const page = Tone.getContext();
  const native = new OfflineAudioContext(2, Math.ceil((start + seconds + TAIL) * sampleRate), sampleRate);
  const context = new Tone.OfflineContext(native);
  const clock = context as unknown as { _currentTime: number; _duration: number };
  const cleanups: { time: number; run: () => void }[] = [];
  afterRender.set(context, cleanups);
  let clockSeconds = 0;
  /** With the offline context as Tone's, run `work`, then give the page its context back. */
  const inContext = (work: () => void) => {
    const t = performance.now();
    Tone.setContext(context);
    try {
      work();
    } finally {
      Tone.setContext(page);
      clockSeconds += (performance.now() - t) / 1000;
    }
  };
  /** Tone's clock up to `time`, tick by tick as its own offline render runs it (`OfflineContext._renderClock`). */
  const clockTo = (time: number) => {
    while (clock._duration - clock._currentTime >= 0 && clock._currentTime <= time) {
      context.emit("tick");
      clock._currentTime += 128 / sampleRate;
    }
  };
  inContext(() => {
    const player = new Player();
    player.seed = opts.seed ?? null;
    player.build(opts.samples);
    player.useSettings(opts.settings);
    opts.onPlayer?.(player);
    // `play` starts the Transport "+0.05" from now; start it at `start` exactly instead.
    const transport = Tone.getTransport();
    const startTransport = transport.start.bind(transport);
    transport.start = ((_time?: Tone.Unit.Time, offset?: Tone.Unit.TransportTime) => startTransport(start, offset)) as typeof transport.start;
    player.play(schedule);
    clockTo(chunk / sampleRate);
  });
  const t0 = performance.now();
  const step = (frame: number) => {
    if (frame >= native.length) return;
    void native.suspend(frame / sampleRate).then(() => {
      const now = frame / sampleRate;
      inContext(() => clockTo(now + chunk / sampleRate));
      // Voices whose audio is rendered can go (Tone ended them on its clock, which runs a chunk ahead).
      for (let i = cleanups.length - 1; i >= 0; i--) {
        if (cleanups[i].time > now) continue;
        cleanups[i].run();
        cleanups.splice(i, 1);
      }
      step(frame + chunk);
      void native.resume();
    });
  };
  step(chunk);
  const buffer = await native.startRendering();
  const total = (performance.now() - t0) / 1000;
  return { buffer, start, clockSeconds, renderSeconds: total - clockSeconds };
}

/** Interleaved 32-bit float samples of `buffer` from `from` seconds, `seconds` long (to its end when left out). */
export function interleave(buffer: AudioBuffer, from: number, seconds?: number): Float32Array {
  const first = Math.round(from * buffer.sampleRate);
  const length = Math.max(0, Math.min(buffer.length - first, seconds === undefined ? Infinity : Math.round(seconds * buffer.sampleRate)));
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
  const out = new Float32Array(length * channels.length);
  for (let i = 0; i < length; i++) for (let c = 0; c < channels.length; c++) out[i * channels.length + c] = channels[c][first + i];
  return out;
}
