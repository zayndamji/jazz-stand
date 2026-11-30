import { describe, expect, it } from "vitest";
import { parseChord, spellingPc } from "../chart/chords";
import { swingForm, waltzForm } from "../fixtures";
import { STYLES } from "../styles";
import { chartGuide, GUIDE_HIGH, GUIDE_LOW, guideEvents, guideIntervals, guideLabel, nextGuide, slotKey } from "./guide";
import { buildSchedule } from "./schedule";
import { buildTimeline, playOrder } from "./timeline";

const at = (part: "intro" | "form" | "ending", section: number, bar: number, k = 0) => slotKey({ part, section, bar }, k);

describe("guide tones", () => {
  it("takes the 3rd and 7th, or what stands in for them", () => {
    expect(guideIntervals(parseChord("Dm7")).map((g) => g.role)).toEqual(["3rd", "7th"]);
    expect(guideIntervals(parseChord("C6")).map((g) => `${g.role} ${g.interval}`)).toEqual(["3rd 3M", "6th 6M"]);
    expect(guideIntervals(parseChord("G7sus4")).map((g) => g.role)).toEqual(["4th", "7th"]);
    expect(guideIntervals(parseChord("C")).map((g) => g.role)).toEqual(["3rd", "root"]);
    // So the 3rd of D7 rises a half step to the root of Gm.
    expect(nextGuide(parseChord("Gm"), 66)).toMatchObject({ midi: 67, role: "root" });
  });

  it("moves by the smallest step: the 7th of a ii falls a half step to the 3rd of its V", () => {
    const dm7 = nextGuide(parseChord("Dm7"), 65);
    expect(dm7).toMatchObject({ midi: 65, role: "3rd" });
    const c7 = nextGuide(parseChord("Dm7"), 72);
    expect(c7).toMatchObject({ midi: 72, role: "7th" });
    expect(nextGuide(parseChord("G7"), 72)).toMatchObject({ midi: 71, role: "3rd" });
    expect(nextGuide(parseChord("Cmaj7"), 71)).toMatchObject({ midi: 71, role: "7th" });
  });

  it("keeps the line in its range", () => {
    let prev: number | null = GUIDE_HIGH;
    for (const s of ["E7", "A7", "D7", "G7", "C7", "F7", "Bb7", "Eb7", "Ab7", "Db7", "Gb7", "B7"]) {
      const g = nextGuide(parseChord(s), prev);
      expect(g.midi).toBeGreaterThanOrEqual(GUIDE_LOW);
      expect(g.midi).toBeLessThanOrEqual(GUIDE_HIGH);
      expect(Math.abs(g.midi - prev!)).toBeLessThanOrEqual(2);
      prev = g.midi;
    }
  });

  it("gives every chord of a chart one tone, voice-led from the last, and none to a repeat bar", () => {
    const line = chartGuide(swingForm);
    // The intro is four bars of "Dm7 G7"; the form's A starts C6, A7, D7, %.
    expect(line.has(at("intro", 0, 0, 1))).toBe(true);
    expect(line.has(at("form", 0, 3))).toBe(false);
    const order = [at("intro", 0, 3, 0), at("intro", 0, 3, 1), at("form", 0, 0), at("form", 0, 1), at("form", 0, 2)].map((k) => line.get(k)!.midi);
    // Two guide tones a chord: one of them is never more than a minor third from the last note.
    order.slice(1).forEach((m, i) => expect(Math.abs(m - order[i])).toBeLessThanOrEqual(3));
  });

  it("spells the printed note from the chord as written for the player", () => {
    expect(guideLabel("Db7", { interval: "7m", role: "7th", midi: 71 })).toEqual({ name: "C♭", role: "7th" });
    expect(guideLabel("F#m7", { interval: "3m", role: "3rd", midi: 69 })).toEqual({ name: "A", role: "3rd" });
  });
});

describe("guideEvents", () => {
  const order = playOrder(swingForm, 1, false, false);

  it("holds each guide tone until the next chord, through repeat bars", () => {
    const bars = buildTimeline(swingForm, order, 0, 0);
    const line = chartGuide(swingForm);
    const events = guideEvents(bars, line, 4);
    expect(events.every((e) => e.track === "guide" && e.notes!.length === 1)).toBe(true);
    // D7 in bar 3 holds through the "%" of bar 4 into Dm7.
    const d7 = events.find((e) => e.time === 8)!;
    expect(d7.notes![0]).toBe(line.get(at("form", 0, 2))!.midi);
    expect(d7.duration).toBeGreaterThan(7.8);
    expect(events.find((e) => e.time === 12)).toBeUndefined();
  });

  it("moves the line into the bar's key", () => {
    const line = chartGuide(swingForm);
    const up = guideEvents(buildTimeline(swingForm, order, 3, spellingPc(3, false)), line, 4);
    const plain = guideEvents(buildTimeline(swingForm, order, 0, 0), line, 4);
    expect(up.map((e) => e.notes![0] - 3)).toEqual(plain.map((e) => e.notes![0]));
  });

  it("plays in a waltz's beats", () => {
    const bars = buildTimeline(waltzForm, playOrder(waltzForm, 1, false, false), 0, spellingPc(2, true));
    const events = guideEvents(bars, chartGuide(waltzForm), 3);
    // Bar 3 is "Gm7 C7": Gm7 on beat 1, C7 on beat 3.
    expect(events.filter((e) => e.time >= 6 && e.time < 9).map((e) => e.time)).toEqual([6, 8]);
  });
});

describe("the played line in a schedule", () => {
  const opts = { choruses: 3, countIn: false, transpose: 0, trade: "fours" as const };

  it("adds a guide track only when asked, with the band's other parts as they were", () => {
    const off = buildSchedule(swingForm, STYLES.swing, opts);
    const on = buildSchedule(swingForm, STYLES.swing, { ...opts, guide: true });
    expect(off.events.some((e) => e.track === "guide")).toBe(false);
    expect(on.events.some((e) => e.track === "guide")).toBe(true);
    expect(on.band).toContain("guide");
    for (const t of ["bass", "drums"] as const) expect(on.events.filter((e) => e.track === t).length).toBe(off.events.filter((e) => e.track === t).length);
  });

  it("lays out on the drums' turns and keeps the comping under the line", () => {
    const s = buildSchedule(swingForm, STYLES.swing, { ...opts, guide: true });
    const guide = s.events.filter((e) => e.track === "guide");
    for (const g of guide) {
      const bar = s.bars.find((b) => b.startBeat <= g.time && g.time < b.startBeat + 4)!;
      expect(bar.trade === "drums" || bar.trade === "out").toBe(false);
    }
    const piano = s.events.filter((e) => e.track === "piano" && e.notes?.length);
    let crossings = 0;
    for (const p of piano) {
      const over = guide.find((g) => g.time <= p.time + 1e-6 && p.time < g.time + g.duration);
      if (over && Math.max(...p.notes!) > over.notes![0] - 1) crossings++;
    }
    // fitUnderMelody leaves at most a stray gesture it can't fit.
    expect(crossings / piano.length).toBeLessThan(0.05);
  });
});
