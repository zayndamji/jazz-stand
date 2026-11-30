/**
 * The room's impulse response, made the way Tone.Reverb makes its own (white noise under a decay envelope), but from
 * a random source we pass in: `Math.random` gives a new room on every load, as Tone.Reverb did, and a seeded one the
 * same room every time, so a seeded take and an offline render of it are the same audio (`Player.seed`).
 *
 * Tone.Reverb renders two Noise sources (each a stereo white-noise buffer read from a random point, summed to mono by
 * the merger's input: half of left plus right) through a gain that is 0 until `preDelay`, 1 there, then approaches 0
 * with a time constant of ln(decay + 1) / ln(200), held at 90% of `decay` and ramped linearly to 0 at `decay`
 * (`Param.exponentialApproachValueAtTime`). The convolver normalizes the response, so only its shape counts.
 */
export function roomImpulse(sampleRate: number, random: () => number, decay: number, preDelay: number): Float32Array[] {
  const length = Math.round((decay + preDelay) * sampleRate);
  const tau = Math.log(decay + 1) / Math.log(200);
  const hold = preDelay + decay * 0.9;
  const held = Math.exp(-(hold - preDelay) / tau);
  const end = preDelay + decay;
  const envelope = (t: number) =>
    t < preDelay ? 0 : t < hold ? Math.exp(-(t - preDelay) / tau) : t < end ? held * (1 - (t - hold) / (end - hold)) : 0;
  return [0, 1].map(() => {
    const out = new Float32Array(length);
    for (let i = 0; i < length; i++) {
      const white = 0.5 * (random() * 2 - 1 + (random() * 2 - 1));
      out[i] = white * envelope(i / sampleRate);
    }
    return out;
  });
}
