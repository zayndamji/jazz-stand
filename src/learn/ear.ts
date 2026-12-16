import * as Tone from "tone";
import { buildDesk, roomBuffer, wakeAudio } from "../audio/player";
import { SpriteSampler, loadSprite } from "../audio/sprite";
import sprites from "../audio/sprites.json";
import { readStored } from "../pages/storage";
import { midiOf, type Note } from "./theory";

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

/** Seconds between the notes of a broken interval or chord, and how long a note or chord rings. */
const STEP = 0.75;
const RING = 1.6;

/**
 * Play notes on the piano: one after another (`together` false), all at once, or one after another and then all at
 * once (`thenTogether`). Stops whatever was sounding. Call it from a click: the browser only starts sound from one.
 * Resolves with the seconds it lasts.
 */
export async function playNotes(notes: Note[], together: boolean, thenTogether = false): Promise<number> {
  wakeAudio();
  const p = await loadPiano();
  p.master.gain.value = level();
  p.sampler.releaseAll(0.08);
  const start = Tone.now() + 0.08;
  const midis = notes.map(midiOf);
  let t = start;
  if (!together) {
    midis.forEach((m, i) => p.sampler.triggerAttackRelease(m, thenTogether ? STEP : i === midis.length - 1 ? RING : STEP * 1.2, start + i * STEP, 0.6));
    t = start + midis.length * STEP + (thenTogether ? 0.25 : RING - STEP);
  }
  if (together || thenTogether) {
    for (const m of midis) p.sampler.triggerAttackRelease(m, RING, t, 0.55);
    t += RING;
  }
  return t - start;
}

/** Stop the piano (leaving a page). */
export function stopNotes() {
  void piano?.then((p) => p.sampler.releaseAll(0.1)).catch(() => {});
}
