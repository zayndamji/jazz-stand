import { describe, expect, it } from "vitest";
import { barLength, barMeter, barTokens, parseBar } from "../chart/chords";
import type { Chart } from "../chart/types";
import { validateChart } from "../charts";
import { balladForm, swingForm } from "../fixtures";
import { STYLES } from "../styles";
import { buildSchedule, performanceBeats, ritardFor } from "./schedule";
import { barAtBeat, barBeats, buildTimeline, playOrder } from "./timeline";

/** The made-up ballad with a vamp whose last bar is a 2/4 bar (a record's extra half bar before the last A). */
const halfBar: Chart = {
  ...balladForm,
  id: "half-bar",
  form: [...balladForm.form.slice(0, 3), { label: "Vamp", bars: ["Ebmaj7 Bb7", "Ebmaj7 Bb7", "2/4 Bb7"] }, balladForm.form[3]],
};

describe("a bar in its own meter", () => {
  it("reads the meter as the bar's first token", () => {
    expect(barMeter("2/4 G7")).toBe(2);
    expect(barMeter("G7")).toBeUndefined();
    expect(barLength("3/4 Dm7 G7", 4)).toBe(3);
    expect(barLength("Dm7 G7", 4)).toBe(4);
    expect(barTokens("2/4 Dm7 G7")).toEqual(["Dm7", "G7"]);
    expect(parseBar("2/4 G7", 4)).toEqual({ chords: [{ symbol: "G7", beat: 0 }], repeat: false, beats: 2 });
    expect(parseBar("2/4 Dm7 G7", 4).chords.map((c) => c.beat)).toEqual([0, 1]);
    expect(parseBar("Dm7 G7", 4).beats).toBeUndefined();
  });

  it("is checked by the chart checks", () => {
    expect(validateChart(halfBar)).toEqual([]);
    const bad = (bar: string) => validateChart({ ...balladForm, form: [{ label: "A", bars: ["Ebmaj7", bar] }] });
    expect(bad("9/4 G7").join()).toMatch(/1\/4 to 7\/4/);
    expect(bad("3/8 G7").join()).toMatch(/1\/4 to 7\/4/);
    expect(bad("2/4").join()).toMatch(/no chord/);
  });

  it("lasts its own beats on the timeline, and the bars after it start that much sooner", () => {
    const bars = buildTimeline(halfBar, playOrder(halfBar, 1), 0, 3);
    const short = bars.find((b) => b.beats !== undefined)!;
    expect(short.beats).toBe(2);
    expect(short.chords).toHaveLength(1);
    expect(short.chords[0].length).toBe(2);
    const next = bars[short.index + 1];
    expect(next.startBeat).toBe(short.startBeat + 2);
    bars.forEach((b, i) => i > 0 && expect(b.startBeat).toBe(bars[i - 1].startBeat + barBeats(bars[i - 1], 4)));
    expect(barAtBeat(bars, short.startBeat + 1.9)).toBe(short);
    expect(barAtBeat(bars, short.startBeat + 2)).toBe(next);
  });

  it("schedules its beats, the clicks and the band inside it", () => {
    const s = buildSchedule(halfBar, STYLES.ballad, { choruses: 1, countIn: true, transpose: 0 });
    const plain = buildSchedule(balladForm, STYLES.ballad, { choruses: 1, countIn: true, transpose: 0 });
    const short = s.bars.find((b) => b.beats === 2)!;
    expect(s.totalBeats).toBe(s.bars.at(-1)!.startBeat + 4);
    expect(s.beats.filter((m) => m.bar === short.index).map((m) => m.beat)).toEqual([0, 1]);
    expect(s.beats).toHaveLength(s.totalBeats);
    expect(s.bars).toHaveLength(plain.bars.length + 3);
    // The band plays the start of its bar there: nothing starts past its end, and the next bar's downbeat has its bass.
    const end = short.startBeat + 2;
    const inside = s.events.filter((e) => e.time >= short.startBeat - 0.12 && e.time < end - 0.12);
    expect(inside.some((e) => e.track === "bass")).toBe(true);
    expect(inside.some((e) => e.track === "drums")).toBe(true);
    for (const e of inside) if (e.track !== "drums") expect(e.time + e.duration).toBeLessThanOrEqual(end + 0.03);
    expect(s.events.some((e) => e.track === "bass" && Math.abs(e.time - end) < 0.12)).toBe(true);
    // The ritard still runs over the bar before the last.
    const r = ritardFor(s, 62)!;
    expect(r.to).toBe(s.bars.at(-1)!.startBeat);
    expect(r.from).toBe(s.bars.at(-2)!.startBeat);
    expect(performanceBeats(halfBar, { choruses: 1, countInBars: 2 })).toBe(s.totalBeats + 2);
  });

  it("leaves a chart without one exactly as before", () => {
    const s = buildSchedule(swingForm, STYLES.swing, { choruses: 2, countIn: true, transpose: 0 });
    s.bars.forEach((b) => expect(b.startBeat).toBe(b.index * 4));
    expect(s.bars.every((b) => b.beats === undefined)).toBe(true);
    expect(s.totalBeats).toBe(s.bars.length * 4);
  });

  it("loops a section that holds one, each pass starting on its first bar", () => {
    const vamp = halfBar.form.findIndex((f) => f.label === "Vamp");
    const s = buildSchedule(halfBar, STYLES.ballad, { choruses: 1, countIn: false, transpose: 0, loopSection: vamp });
    expect(s.loop).not.toBeNull();
    expect((s.loop!.end - s.loop!.start) % 10).toBe(0);
    for (const p of s.passes) expect(s.bars.some((b) => b.startBeat === p && b.ref?.bar === 0)).toBe(true);
  });
});
