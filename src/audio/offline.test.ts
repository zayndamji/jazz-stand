import { describe, expect, it } from "vitest";
import { songSeconds } from "./offline";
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
