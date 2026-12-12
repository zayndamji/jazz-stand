import { describe, expect, it } from "vitest";
import { normalizeChart, type ChartFile } from "./arrangement";

const base: ChartFile = { id: "made-up", title: "Made Up", key: "C", tempo: 120, beatsPerBar: 4, style: "swing", form: [{ label: "A", bars: ["C6"] }, { label: "B", bars: ["F7"] }] };

describe("normalizeChart", () => {
  it("leaves a chart without arrangement or feel as it is", () => {
    expect(normalizeChart(base)).toEqual(base);
  });

  it("folds feel into the chart's own fields", () => {
    const c = normalizeChart({ ...base, feel: { comp: "sparse", twoFeel: true, swing: 0.6, density: 0.8, drums: "brushes", pedal: "C" } });
    expect([c.comp, c.twoFeel, c.swing, c.density, c.drums, c.pedal]).toEqual(["sparse", true, 0.6, 0.8, "brushes", "C"]);
  });

  it("adds intro, ending, styles and the after-head passage", () => {
    const c = normalizeChart({ ...base, arrangement: { intro: { label: "Intro", bars: ["G7"] }, ending: [{ label: "End", bars: ["C6"] }], styles: { B: "latin" }, afterHead: [{ label: "Interlude", bars: ["D7"] }], soloStyle: "bossa" } });
    expect(c.intro?.label).toBe("Intro");
    expect(c.ending?.[0].label).toBe("End");
    expect(c.form.map((s) => [s.label, s.play, s.style])).toEqual([["A", undefined, undefined], ["B", undefined, "latin"], ["Interlude", "first", undefined]]);
    expect(c.soloStyle).toBe("bossa");
  });

  it("plays solo sections of their own in the solos, the form in the heads", () => {
    const c = normalizeChart({ ...base, arrangement: { solos: [{ label: "Vamp", bars: ["Dm7"] }] } });
    expect(c.form.map((s) => [s.label, s.play])).toEqual([["A", "head"], ["B", "head"], ["Vamp", "solos"]]);
    expect(c.soloOrder).toBeUndefined();
  });

  it("orders the solos when they name form sections", () => {
    const c = normalizeChart({ ...base, arrangement: { solos: [{ label: "Vamp", bars: ["Dm7"] }, 0, 1] } });
    expect(c.form.map((s) => s.play)).toEqual([undefined, undefined, "solos"]);
    expect(c.soloOrder).toEqual([2, 0, 1]);
  });

  it("plays an out-head in the last chorus, the form only in the first, the solos on copies", () => {
    const c = normalizeChart({ ...base, arrangement: { outHead: [{ label: "A", bars: ["C6"] }] } });
    expect(c.form.map((s) => [s.label, s.play])).toEqual([["A", "first"], ["B", "first"], ["A", "solos"], ["B", "solos"], ["A", "last"]]);
    expect(c.soloOrder).toBeUndefined();
  });
});
