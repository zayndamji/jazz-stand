import { describe, expect, it } from "vitest";
import { STYLES, playsMeter } from "../styles";
import { CHARTS, CHART_FILES, validateChart } from ".";
import { FIXTURES } from "../fixtures";
import { buildSchedule } from "../engine/schedule";
import { chartBars } from "../engine/timeline";
import { validatePerformance, type Performance } from "../engine/performance";
import perfFiles from "./performance-files";

describe("charts", () => {
  it("has the example chart", () => {
    expect(CHARTS.some((c) => c.id === "blues-in-f")).toBe(true);
  });

  // Every chart in tunes/ and examples/, plus the test fixtures.
  it.each([...Object.entries(CHART_FILES), ...FIXTURES.map((c) => [c.id, c] as const)])("%s is valid", (file, chart) => {
    expect(chart.id).toBe(file);
    expect(validateChart(chart)).toEqual([]);
    expect(STYLES[chart.style], `style "${chart.style}"`).toBeDefined();
    // A section's own style is one the player knows and that plays the chart's meter.
    for (const section of [...(chart.intro ? [chart.intro] : []), ...chart.form, ...(chart.ending ?? [])])
      if (section.style) expect(STYLES[section.style] && playsMeter(STYLES[section.style], chart.beatsPerBar), `section ${section.label} style "${section.style}"`).toBe(true);
    if (chart.soloStyle) expect(STYLES[chart.soloStyle] && playsMeter(STYLES[chart.soloStyle], chart.beatsPerBar), `soloStyle "${chart.soloStyle}"`).toBe(true);
  });

  // Any tune can be played in any style, at its own tempo, fast, and in two.
  it.each([...CHARTS, ...FIXTURES].map((c) => [c.id, c] as const))("%s plays in every style that plays its meter", (_, chart) => {
    for (const style of Object.values(STYLES).filter((s) => playsMeter(s, chart.beatsPerBar))) {
      for (const feel of [{}, { tempo: 260 }, { twoFeel: true }]) {
        const s = buildSchedule(chart, style, { choruses: 2, countIn: true, transpose: 3, ...feel });
        expect(s.events.length, style.id).toBeGreaterThan(s.bars.length);
        for (const e of s.events) {
          expect(Number.isFinite(e.time) && e.time >= 0 && e.duration > 0, `${style.id} ${JSON.stringify(e)}`).toBe(true);
          for (const n of e.notes ?? []) expect(n >= 24 && n <= 96, `${style.id} note ${n}`).toBe(true);
        }
      }
    }
  });

  it("has unique ids", () => {
    expect(new Set(CHARTS.map((c) => c.id)).size).toBe(CHARTS.length);
  });
});

describe("transcriptions", () => {
  it("need a soloist", () => {
    const chart = { ...CHARTS[0], transcription: { soloist: "" } };
    expect(validateChart(chart)).toContain(`"transcription" needs a "soloist"`);
    expect(validateChart({ ...CHARTS[0], transcription: { soloist: "A", year: 1958.5 } })).toContain(`"transcription.year" must be a whole number`);
  });

  // Every tunes/<id>/performance.json: valid, next to a transcription chart, inside its printed bars.
  it.each(Object.entries(perfFiles))("%s performance is valid", (id, perf) => {
    expect(validatePerformance(perf)).toEqual([]);
    const chart = CHART_FILES[id];
    expect(chart?.transcription, "a transcription chart next to it").toBeDefined();
    const printed = Math.max(...chartBars(chart).map((b) => b.sheetNumber));
    const p = perf as Performance;
    expect(p.span[1]).toBeLessThanOrEqual(printed);
    for (const n of p.notes) expect(n.bar >= p.span[0] && n.bar <= p.span[1], `note in bar ${n.bar}`).toBe(true);
  });
});
