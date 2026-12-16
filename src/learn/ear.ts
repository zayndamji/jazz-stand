import * as Tone from "tone";
import { buildDesk, roomBuffer, wakeAudio } from "../audio/player";
import { SpriteSampler, loadSprite } from "../audio/sprite";
import sprites from "../audio/sprites.json";
import { readStored } from "../pages/storage";
import { midiOf } from "./theory";
import type { Sound } from "./topics";

const BASE = import.meta.env.BASE_URL + "samples/";
/** The site's Mute and Volume, shared with the tune pages. */
export const MUTE_KEY = "jazz-stand.muted";
const VOLUME_KEY = "jazz-stand.volume";

interface Piano {
  sampler: SpriteSampler;
  master: Tone.Gain;
}

let piano: Promise<Piano> | null = null;

/** The band's piano on its own, through the band's room: loaded once, on the first question. */
function loadPiano(): Promise<Piano> {
  piano ??= loadSprite(BASE + sprites.piano.file).then((buffer) => {
    const desk = buildDesk(1, roomBuffer(Math.random));
    desk.channels.piano.pan.value = 0;
    const sampler = new SpriteSampler({ buffer, regions: sprites.piano.regions, release: 0.9, brightness: { low: 6000, high: 16000 }, damper: { time: 0.1 } }).connect(desk.channels.piano);
    return { sampler, master: desk.master };
  });
  piano.catch(() => (piano = null));
  return piano;
}

/** Start fetching the piano before it's needed (when a topic page opens). */
export const preloadPiano = () => void loadPiano().catch(() => {});

const level = () => {
  if (readStored(MUTE_KEY) === "1") return 0;
  const v = Number(readStored(VOLUME_KEY) ?? 1);
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 1;
};

/** How long the last step rings. */
const RING = 1.6;

/**
 * Play a sound on the piano: each step's notes struck together, `pace` seconds apart (an empty step is a rest), the
 * last step left ringing. Stops whatever was sounding. Call it from a click: the browser only starts sound from one.
 */
export async function playSound(sound: Sound): Promise<void> {
  wakeAudio();
  const p = await loadPiano();
  p.master.gain.value = level();
  p.sampler.releaseAll(0.08);
  const start = Tone.now() + 0.08;
  const last = sound.steps.length - 1;
  sound.steps.forEach((notes, i) => {
    const length = sound.lengths?.[i] ?? (i === last ? RING : sound.pace * 1.15);
    // A chord a little softer per note than a single one, so both sound at about one level.
    const velocity = sound.velocities?.[i] ?? (notes.length > 1 ? 0.55 : 0.6);
    const at = start + (sound.times?.[i] ?? i * sound.pace);
    for (const n of notes) p.sampler.triggerAttackRelease(midiOf(n), length, at, velocity);
  });
}

/** Stop the piano (leaving a page). */
export function stopNotes() {
  void piano?.then((p) => p.sampler.releaseAll(0.1)).catch(() => {});
}
