import { describe, expect, it } from "vitest";
import { clockTicks, defaultStart, songSeconds } from "./offline";
import { END_FADE } from "./player";
import { buildSchedule, ringSeconds, ritardFor } from "../engine/schedule";
import { STYLES } from "../styles";
import { balladForm, fiveForm, swingForm, waltzForm } from "../fixtures";

describe("songSeconds", () => {
  const options = { choruses: 2, countIn: true, transpose: 0 } as const;

  it("is the last downbeat through the ritard, the ring and the fades, as the player plays them", () => {
    for (const [chart, tempo] of [[swingForm, 140], [swingForm, 260], [balladForm, 56], [waltzForm, 168], [fiveForm, 170]] as const) {
      const s = buildSchedule(chart, STYLES[chart.style], { ...options, tempo });
      const r = ritardFor(s, tempo)!;
      expect(r).not.toBeNull();
      // The player ramps the tempo linearly in time from r.from to the final downbeat: step through it.
      const target = tempo * r.factor;
      let beats = 0;
      let t = 0;
      const dt = 1e-5;
      let ramp = ((r.to - r.from) * 120) / (tempo + target);
      while (beats < r.to - r.from) {
        const bpm = tempo + ((target - tempo) * t) / ramp;
        beats += (bpm / 60) * dt;
        t += dt;
      }
      ramp = t;
      const last = s.bars.at(-1)!;
      const expected = (r.from * 60) / tempo + ramp + ringSeconds(s.totalBeats - last.startBeat, target) + END_FADE + 0.1 + 0.08;
      expect(songSeconds(s, tempo)!).toBeCloseTo(expected, 3);
    }
  });

  it("is null for a schedule that never ends by itself", () => {
    expect(songSeconds(buildSchedule(swingForm, STYLES.swing, { ...options, choruses: "loop" }), 140)).toBeNull();
    expect(songSeconds(buildSchedule(swingForm, STYLES.swing, { ...options, loopSection: 0 }), 140)).toBeNull();
  });
});

describe("clockTicks", () => {
  it("ticks on every render quantum once, through one tick past each chunk's end", () => {
    const chunk = 128 * 64;
    let next = 0;
    const all: number[] = [];
    for (let end = chunk; end <= 40 * chunk; end += chunk) {
      const ticks = clockTicks(next, end);
      // Every note up to the chunk's end is handed over before it renders, whatever the frame count.
      expect(ticks.at(-1)).toBe(end + 128);
      all.push(...ticks);
      next = ticks.at(-1)! + 128;
    }
    expect(all).toEqual(Array.from({ length: all.length }, (_, i) => i * 128));
  });
});

describe("defaultStart", () => {
  it("is about a second in, on the frame of a quantum a Play on the page starts on", () => {
    for (const [rate, lookAhead] of [[44100, 0.1], [44100, 0.5], [48000, 0.1]] as const) {
      const start = defaultStart(rate, lookAhead);
      // A Play: the audio clock (a quantum's first frame) plus the lookahead plus 0.05.
      const page = 4096 * (128 / rate) + lookAhead + 0.05;
      const phase = (t: number) => ((t * rate) % 128 + 128) % 128;
      expect(phase(start)).toBeCloseTo(phase(page), 6);
      expect(start).toBeGreaterThanOrEqual(1);
      expect(start).toBeLessThan(1 + 128 / rate);
    }
  });
});
