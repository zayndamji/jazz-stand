import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { transcriptionForm as chart } from "../fixtures";
import perfJson from "../fixtures/transcription-perf.json";
import { STYLES } from "../styles";
import { parseMelody } from "./melody";
import { PERFORMANCE_LEVEL, partEvents, performanceEvents, performedLevel, recordParts, validatePerformance, type Performance } from "./performance";
import { buildSchedule, SOLOIST_LIFT, styleMix, type PlaybackOptions } from "./schedule";
import { buildTimeline, playOrder } from "./timeline";

const perf = perfJson as Performance;
const measures = parseMelody(readFileSync(fileURLToPath(new URL("../fixtures/transcription-head.musicxml", import.meta.url)), "utf8"));
const waltz = STYLES.waltz;
const played = { data: perf, timing: "played" as const, dynamics: "played" as const, leftHand: false };
const base: PlaybackOptions = { choruses: 3, countIn: false, transpose: 0, melody: { mode: "every", measures }, performance: played };
const track = (s: ReturnType<typeof buildSchedule>, t: string) => s.events.filter((e) => e.track === t);
/** The playing bar for a printed measure (intro 1, head 2 and 3, solo 4 and 5, then the out-head and the ending). */
const barOf = (s: ReturnType<typeof buildSchedule>, section: number, bar: number, chorus: number) =>
  s.bars.find((b) => b.ref?.part === "form" && b.ref.section === section && b.ref.bar === bar && b.chorus === chorus)!;

describe("validatePerformance", () => {
  it("accepts the fixture", () => {
    expect(validatePerformance(perf)).toEqual([]);
  });

  it("names what is wrong", () => {
    expect(validatePerformance({ ...perf, span: [5, 4] })).toContain("span must be [first, last] printed measures");
    expect(validatePerformance({ ...perf, notes: [{ ...perf.notes[0], hand: "both" }] })[0]).toMatch(/note 1/);
    expect(validatePerformance(null)).toEqual(["not an object"]);
  });
});

describe("performedLevel", () => {
  it("plays the median velocity at the head's level and moves dbPerVelocity a step", () => {
    expect(performedLevel(70, perf).velocity).toBeCloseTo(PERFORMANCE_LEVEL);
    const up = performedLevel(90, perf);
    const level = up.velocity * (up.gain ?? 1);
    expect(20 * Math.log10(level / PERFORMANCE_LEVEL)).toBeCloseTo(20 * 0.35);
  });

  it("keeps the sampler's velocity at 1 and adds gain for the loudest notes", () => {
    const loud = performedLevel(127, perf);
    expect(loud.velocity).toBe(1);
    expect(loud.gain).toBeGreaterThan(1);
  });
});

describe("performanceEvents", () => {
  const bars = buildTimeline(chart, playOrder(chart, 3), 0, 5);
  const solo = (b: (typeof bars)[number]) => b.ref?.part === "form" && b.ref.section === 1;

  it("places each note at its own beat, ahead of the barline too, in the bar's key", () => {
    const events = performanceEvents(chart, bars, perf, solo, { hands: ["rh"] });
    const first = bars.find(solo)!;
    expect(events.map((e) => e.notes![0])).toEqual([72, 74, 76]);
    expect(events[0].time).toBeCloseTo(first.startBeat - 0.1);
    expect(events[1].time).toBeCloseTo(first.startBeat + 0.62);
    expect(events.every((e) => e.track === "melody")).toBe(true);
  });

  it("puts the left hand on its own track", () => {
    const events = performanceEvents(chart, bars, perf, solo, { hands: ["lh"] });
    expect(events.map((e) => [e.track, e.notes![0]])).toEqual([
      ["left", 57],
      ["left", 58],
    ]);
  });

  it("stops a note at its bar's end when the next bar isn't the next printed measure", () => {
    // The solo's last bar goes to the out-head (printed measure 2), not measure 6.
    const last = performanceEvents(chart, bars, perf, solo, { hands: ["rh"] }).at(-1)!;
    expect(last.duration).toBeCloseTo(3);
  });

  it("plays a tenor saxophonist's line on the tenor's samples, and a pianist's on the piano", () => {
    const tenor = { ...chart, transcription: { ...chart.transcription!, instrument: "tenor saxophone" } };
    expect(performanceEvents(tenor, bars, perf, solo, { hands: ["rh"] }).every((e) => e.sound === "tenor")).toBe(true);
    expect(performanceEvents(chart, bars, perf, solo, { hands: ["rh", "lh"] }).some((e) => e.sound)).toBe(false);
  });

  it("plays every note at one level with even dynamics", () => {
    const events = performanceEvents(chart, bars, perf, solo, { hands: ["rh", "lh"], dynamics: "even" });
    expect(new Set(events.map((e) => e.velocity))).toEqual(new Set([PERFORMANCE_LEVEL]));
  });
});

describe("a transcription's schedule", () => {
  it("plays the solo as played and the head as written", () => {
    const s = buildSchedule(chart, waltz, base);
    const soloStart = barOf(s, 1, 0, 2).startBeat;
    const melody = track(s, "melody");
    // As played: the pushed C5 just before the solo's downbeat, the D5 late in the beat.
    expect(melody.some((e) => e.notes![0] === 72 && Math.abs(e.time - (soloStart - 0.1)) < 1e-6)).toBe(true);
    expect(melody.some((e) => e.notes![0] === 74 && Math.abs(e.time - (soloStart + 0.62)) < 1e-6)).toBe(true);
    // The head still plays its written notes (A4 in measure 2), in both head choruses.
    expect(melody.filter((e) => e.notes![0] === 69)).toHaveLength(2);
  });

  it("plays the lead sheet in the solo too when timing is as written", () => {
    const s = buildSchedule(chart, waltz, { ...base, performance: { ...played, timing: "written" } });
    const soloStart = barOf(s, 1, 0, 2).startBeat;
    const solo = track(s, "melody").filter((e) => e.time >= soloStart - 0.2 && e.time < soloStart + 6);
    expect(solo.map((e) => e.notes![0])).toEqual([72, 74, 76]);
    // Written C5 on the downbeat, a little behind it (the lead's lag), not pushed ahead.
    expect(solo[0].time).toBeGreaterThanOrEqual(soloStart);
  });

  it("plays only the solo, or only the head", () => {
    const solos = buildSchedule(chart, waltz, { ...base, melody: { mode: "solos", measures } });
    expect(track(solos, "melody").map((e) => e.notes![0])).toEqual([72, 74, 76]);
    const head = buildSchedule(chart, waltz, { ...base, melody: { mode: "head", measures } });
    expect(track(head, "melody").some((e) => [72, 74, 76].includes(e.notes![0]))).toBe(false);
    expect(track(head, "melody").some((e) => e.notes![0] === 69)).toBe(true);
  });

  it("lets the left hand comp the solo in place of the band's piano, and only there", () => {
    const s = buildSchedule(chart, waltz, { ...base, performance: { ...played, leftHand: true } });
    const from = barOf(s, 1, 0, 2).startBeat;
    const to = from + 6;
    expect(track(s, "piano").filter((e) => e.time >= from + 0.1 && e.time < to - 0.1)).toEqual([]);
    expect(track(s, "piano").some((e) => e.time < from)).toBe(true);
    expect(track(s, "left").map((e) => e.notes![0])).toEqual([57, 58]);
    expect(s.band).toContain("left");
    // With the melody off, the left hand still comps.
    const off = buildSchedule(chart, waltz, { ...base, melody: undefined, performance: { ...played, leftHand: true } });
    expect(track(off, "left")).toHaveLength(2);
  });

  it("keeps the band's piano without the left hand", () => {
    const s = buildSchedule(chart, waltz, base);
    const from = barOf(s, 1, 0, 2).startBeat;
    expect(track(s, "piano").some((e) => e.time >= from && e.time < from + 6)).toBe(true);
    expect(track(s, "left")).toEqual([]);
    expect(s.band).not.toContain("left");
  });

  it("plays the performance on every pass of a looped solo bar", () => {
    const s = buildSchedule(chart, waltz, { ...base, loopRange: { from: { part: "form", section: 1, bar: 0 }, to: { part: "form", section: 1, bar: 0 } } });
    const d5 = track(s, "melody").filter((e) => e.notes![0] === 74);
    expect(d5.length).toBe(s.bars.length);
    for (const [k, e] of d5.entries()) expect(e.time).toBeCloseTo(s.bars[k].startBeat + 0.62);
  });

  it("never starts a note before the schedule", () => {
    const s = buildSchedule(chart, waltz, { ...base, start: { ref: { part: "form", section: 1, bar: 0 }, chorus: 2 } });
    expect(Math.min(...s.events.map((e) => e.time))).toBeGreaterThanOrEqual(0);
  });
});

describe("the soloist's level", () => {
  it("lifts both hands over the band in a transcription, and nothing else", () => {
    const s = buildSchedule(chart, waltz, base);
    expect(s.mix.melody).toBe(SOLOIST_LIFT);
    expect(s.mix.left).toBe(SOLOIST_LIFT);
    expect(s.mix.bass ?? 0).toBe(styleMix(waltz).bass ?? 0);
    const plain = buildSchedule({ ...chart, transcription: undefined }, waltz, base);
    expect(plain.mix.melody).toBeUndefined();
  });
});

describe("hand calibration", () => {
  const level = (vel: number, hands?: Performance["hands"], hand: "rh" | "lh" = "lh") => {
    const l = performedLevel(vel, { ...perf, hands }, hand);
    return 20 * Math.log10(l.velocity * (l.gain ?? 1));
  };

  it("moves a hand by its db", () => {
    expect(level(50, { lh: { db: -2 } }) - level(50)).toBeCloseTo(-2);
    expect(level(50, { lh: { db: -2 } }, "rh") - level(50, undefined, "rh")).toBeCloseTo(0);
  });

  it("widens a hand's dynamics around its pivot, which keeps its level", () => {
    const hands = { lh: { scale: 1.5, pivot: 50 } };
    expect(level(50, hands) - level(50)).toBeCloseTo(0);
    const plain = level(60) - level(40);
    expect(level(60, hands) - level(40, hands)).toBeCloseTo(1.5 * plain);
  });

  it("checks the calibration", () => {
    expect(validatePerformance({ ...perf, hands: { lh: { db: 1, scale: 1.2, pivot: 45 } } })).toEqual([]);
    expect(validatePerformance({ ...perf, hands: { lh: { scale: 9 } } })[0]).toMatch(/hands/);
  });
});

describe("the record's bass and drums", () => {
  /** The made-up performance with the record's bass and drums under its two solo bars (3/4). */
  const withBand: Performance = {
    ...perf,
    bass: [
      { bar: 4, beat: -0.05, length: 0.9, midi: 41, vel: 90 },
      { bar: 4, beat: 1, length: 2.5, midi: 45, vel: 80 },
      { bar: 5, beat: 0.02, length: 4, midi: 43, vel: 85 },
    ],
    drums: [
      { bar: 4, beat: 0, drum: "brush", vel: 60 },
      { bar: 4, beat: 1.03, drum: "brushTap", vel: 55 },
      { bar: 5, beat: 2, drum: "pedal", vel: 40, db: -6 },
    ],
  };
  const bars = buildTimeline(chart, playOrder(chart, 3), 0, 5);
  const solo = (b: (typeof bars)[number]) => b.ref?.part === "form" && b.ref.section === 1;
  const inSolo = (s: ReturnType<typeof buildSchedule>, e: { time: number }) => {
    const from = barOf(s, 1, 0, 2).startBeat;
    return e.time >= from - 0.12 && e.time < from + 6 - 0.12;
  };

  it("are checked and listed", () => {
    expect(validatePerformance(withBand)).toEqual([]);
    expect(recordParts(withBand)).toEqual(["bass", "drums"]);
    expect(recordParts(perf)).toEqual([]);
    expect(validatePerformance({ ...withBand, drums: [{ bar: 4, beat: 0, drum: "cowbell", vel: 60 }] })[0]).toMatch(/drum hit 1/);
    expect(validatePerformance({ ...withBand, bass: [{ bar: 4, beat: 0, length: 1, vel: 60 }] })[0]).toMatch(/bass note 1/);
    expect(validatePerformance({ ...withBand, bass: {} })).toContain("bass must be a list");
    expect(validatePerformance({ ...withBand, drums: [{ bar: 4, beat: 0, drum: "brush", vel: 60, db: 50 }] })[0]).toMatch(/drum hit 1/);
  });

  it("play at their own beats, the bass in the bar's key, at vel / 127", () => {
    const up = buildTimeline(chart, playOrder(chart, 3), 2, 7);
    const first = up.find(solo)!;
    const bass = partEvents(chart, up, withBand, solo, "bass");
    expect(bass.map((e) => e.notes![0])).toEqual([43, 47, 45]);
    expect(bass[0].time).toBeCloseTo(first.startBeat - 0.05);
    expect(bass[0].velocity).toBeCloseTo(90 / 127);
    expect(bass.every((e) => e.track === "bass")).toBe(true);
    // The last bass note stops at its bar's end: the next bar is the out-head, not measure 6.
    expect(bass.at(-1)!.duration).toBeCloseTo(3 - 0.02);
    const drums = partEvents(chart, bars, withBand, solo, "drums");
    expect(drums.map((e) => e.drum)).toEqual(["brush", "brushTap", "pedal"]);
    expect(drums[1].time).toBeCloseTo(bars.find(solo)!.startBeat + 1.03);
    expect(drums[1].gain).toBeUndefined();
    expect(drums[2].gain).toBeCloseTo(10 ** (-6 / 20));
  });

  it("play a comping part on its own track, and take the band's piano's place", () => {
    const comped = { ...withBand, piano: [{ bar: 4, beat: 0, length: 2, midi: 60, vel: 70 }, { bar: 4, beat: 0, length: 2, midi: 64, vel: 70 }] };
    expect(validatePerformance(comped)).toEqual([]);
    expect(recordParts(comped)).toEqual(["piano", "bass", "drums"]);
    expect(validatePerformance({ ...comped, guitar: [{ bar: 4, beat: 0, vel: 60 }] })[0]).toMatch(/guitar note 1/);
    const piano = partEvents(chart, bars, comped, solo, "piano");
    expect(piano.map((e) => [e.track, e.notes![0]])).toEqual([["piano", 60], ["piano", 64]]);
    const s = buildSchedule(chart, waltz, { ...base, performance: { ...played, data: comped, band: true } });
    expect(track(s, "piano").filter((e) => inSolo(s, e)).flatMap((e) => e.notes!)).toEqual([60, 64]);
  });

  it("take the band's place over the performance's bars with Band on the record's, and only there", () => {
    const s = buildSchedule(chart, waltz, { ...base, performance: { ...played, data: withBand, band: true } });
    expect(track(s, "bass").filter((e) => inSolo(s, e)).map((e) => e.notes![0])).toEqual([41, 45, 43]);
    expect(track(s, "drums").filter((e) => inSolo(s, e)).map((e) => e.drum)).toEqual(["brush", "brushTap", "pedal"]);
    // The band plays the head choruses around it.
    expect(track(s, "bass").filter((e) => !inSolo(s, e)).length).toBeGreaterThan(0);
    expect(track(s, "drums").filter((e) => !inSolo(s, e)).length).toBeGreaterThan(0);
  });

  it("leave the band's bass and drums alone with Band on generated, or when the performance has none", () => {
    const generated = buildSchedule(chart, waltz, { ...base, performance: { ...played, data: withBand, band: false } });
    const plain = buildSchedule(chart, waltz, base);
    expect(generated.events).toEqual(plain.events);
    const none = buildSchedule(chart, waltz, { ...base, performance: { ...played, band: true } });
    expect(none.events).toEqual(plain.events);
  });

  it("sit the band's part out where the record's is silent, with Band on the record's only", () => {
    const rested = { ...withBand, drums: undefined, rests: { drums: [4] } };
    expect(validatePerformance(rested)).toEqual([]);
    expect(validatePerformance({ ...rested, rests: { horns: [4] } })[0]).toMatch(/rests must map/);
    expect(validatePerformance({ ...rested, rests: { drums: [0.5] } })[0]).toMatch(/rests must map/);
    const s = buildSchedule(chart, waltz, { ...base, performance: { ...played, data: rested, band: true } });
    const from = barOf(s, 1, 0, 2).startBeat;
    const inBar = (e: { time: number }, k: number) => e.time >= from + 3 * k - 0.12 && e.time < from + 3 * (k + 1) - 0.12;
    expect(track(s, "drums").filter((e) => inBar(e, 0))).toHaveLength(0);
    expect(track(s, "drums").filter((e) => inBar(e, 1)).length).toBeGreaterThan(0);
    const generated = buildSchedule(chart, waltz, { ...base, performance: { ...played, data: rested, band: false } });
    expect(track(generated, "drums").filter((e) => inBar(e, 0)).length).toBeGreaterThan(0);
  });

  it("play only the part the performance holds", () => {
    const bassOnly = { ...withBand, drums: undefined };
    const s = buildSchedule(chart, waltz, { ...base, performance: { ...played, data: bassOnly, band: true } });
    const plain = buildSchedule(chart, waltz, base);
    expect(track(s, "drums")).toEqual(track(plain, "drums"));
    expect(track(s, "bass").filter((e) => inSolo(s, e))).toHaveLength(3);
  });
});
