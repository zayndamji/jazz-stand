import * as Tone from "tone";
import type { ClickMode, Schedule } from "../engine/schedule";
import { exportClicks, exportLength, exportRun, tempoMap } from "./export";
import { buildDesk, buildVoices, channelDb, clickAt, END_FADE, roomBuffer, strike, type Mixable, type SpriteName } from "./player";
import { afterRender } from "./sprite";

/** Seconds of silence before beat 0, for notes the band plays a little ahead of it. */
const LEAD_IN = 0.3;
export const RENDER_RATE = 44100;
/** Seconds between the render's pauses to take apart voices that have rung out. */
const PRUNE_EVERY = 2;

export interface RenderOptions {
  bpm: number;
  /** Each part's mixer level, 0 to 1 (0 when muted or silenced by a solo). */
  levels: Partial<Record<Mixable, number>>;
  metronome: boolean;
  clickMode: ClickMode;
}

/**
 * The schedule as the band plays it, rendered offline (faster than it plays) through the same instruments, mixer
 * and room as the player, at the mixer's levels with the master volume at full: the export's notes (`exportRun`),
 * timed by the player's tempo and ritard (`tempoMap`), the count-in and metronome clicks, and the end's ring and fade.
 * Tone's global context is the offline one while this sets up, so the live band must be stopped first.
 */
export async function renderAudio(files: Record<SpriteName, Tone.ToneAudioBuffer>, schedule: Schedule, o: RenderOptions): Promise<AudioBuffer> {
  const { events, end, looped } = exportRun(schedule);
  const map = tempoMap(schedule, o.bpm);
  const { fadeAt, total } = exportLength(schedule, map, end, looped);
  const at = (beat: number) => LEAD_IN + map.seconds(beat);
  // Tone.Offline's own render yields to a timer every second of audio, which a background tab slows to a second
  // each: set the context up the same way, then render its clock in one go (`render(false)`; the clock is cheap).
  const original = Tone.getContext();
  let voices!: ReturnType<typeof buildVoices>;
  // On a native offline context (not the wrapped one Tone makes), which can pause the render (`suspend`).
  const raw = new OfflineAudioContext(2, Math.ceil((LEAD_IN + total) * RENDER_RATE), RENDER_RATE);
  const context = new Tone.OfflineContext(raw);
  // Voices that have ended, taken apart once the render passes them (`whenRendered`): the clock runs first, so
  // taking them apart at their end would silence them.
  const cleanups: { time: number; run: () => void }[] = [];
  afterRender.set(context, cleanups);
  Tone.setContext(context);
  try {
    const desk = buildDesk(1, roomBuffer(Math.random));
    for (const t of Object.keys(desk.channels) as Mixable[]) desk.channels[t].volume.value = channelDb(t, o.levels[t] ?? 1, false, schedule.mix);
    voices = buildVoices(files, desk.channels);
    for (const e of events) strike(voices, e, at(e.time), at(e.time + e.duration) - at(e.time));
    for (const c of exportClicks(schedule, end, o.metronome, o.clickMode)) clickAt(voices.click, at(c.time), c.downbeat);
    desk.master.gain.setValueAtTime(1, LEAD_IN + fadeAt);
    desk.master.gain.linearRampToValueAtTime(0, LEAD_IN + fadeAt + END_FADE);
  } finally {
    Tone.setContext(original);
  }
  // Every couple of seconds the render pauses to take apart the voices that have rung out (`whenRendered`), so the
  // graph holds only what sounds; their ends come in during the clock pass that `render` runs first.
  for (let t = PRUNE_EVERY; t < LEAD_IN + total; t += PRUNE_EVERY)
    void raw.suspend(t).then(() => {
      for (let i = cleanups.length - 1; i >= 0; i--) {
        if (cleanups[i].time > t) continue;
        cleanups[i].run();
        cleanups.splice(i, 1);
      }
      void raw.resume();
    });
  const rendered = await context.render(false);
  const buffer = rendered.get();
  if (!buffer) throw new Error("The render came back empty");
  return buffer;
}
