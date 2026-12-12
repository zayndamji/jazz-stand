import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CHARTS } from "../charts";
import type { Chart } from "../chart/types";
import { buildSchedule, type PlaybackOptions } from "../engine/schedule";
import { FIXTURES } from "../fixtures";
import { STYLES } from ".";
import type { NoteEvent, Style } from "./types";

/**
 * Every style's notes, frozen: a fingerprint of the full schedule (every event, rounded) for each made-up chart in each
 * style that plays its meter, with the options that change what a style writes. A change meant to leave the sound
 * alone (moving code between files, a style rebuilt from shared parts) must keep every fingerprint. A change meant to
 * alter the sound updates them on purpose (`npx vitest run src/styles/snapshot.test.ts -u`), after listening.
 *
 * With STYLE_SNAPSHOT_TUNES=<file> set, the library's own tunes (gitignored, so not part of the committed snapshot)
 * are checked too: the first run writes their fingerprints to the file, later runs compare against it.
 */

const round = (x: number) => Math.round(x * 1e6) / 1e6;

function fingerprint(events: NoteEvent[]) {
  const text = events
    .map((e) =>
      [
        e.track,
        e.drum ?? "",
        round(e.time),
        round(e.duration),
        round(e.velocity),
        (e.notes ?? []).join("."),
        (e.offsets ?? []).map(round).join("."),
        (e.levels ?? []).map(round).join("."),
        e.release === undefined ? "" : round(e.release),
        e.gain === undefined ? "" : round(e.gain),
      ].join(","),
    )
    .join("\n");
  const count: Record<string, number> = {};
  for (const e of events) count[e.track] = (count[e.track] ?? 0) + 1;
  return { hash: createHash("sha256").update(text).digest("hex").slice(0, 16), count };
}

interface Case {
  name: string;
  chart: Chart;
  style: Style;
  opts: Partial<PlaybackOptions>;
  chartPatch?: Partial<Chart>;
}

const base: PlaybackOptions = { choruses: 3, countIn: true, transpose: 0 };

function casesFor(chart: Chart): Case[] {
  const out: Case[] = [];
  for (const style of Object.values(STYLES)) {
    if (!(style.meters ?? [4]).includes(chart.beatsPerBar)) continue;
    const at = `${chart.id} in ${style.id}`;
    out.push({ name: `${at}`, chart, style, opts: {} });
    out.push({ name: `${at}, straight`, chart, style, opts: { variation: "straight" } });
    if (style.twoFeel) out.push({ name: `${at}, two-feel`, chart, style, opts: { twoFeel: true } });
    for (const comp of ["sparse", "busy", "blues"] as const) out.push({ name: `${at}, comp ${comp}`, chart, style, opts: {}, chartPatch: { comp } });
    out.push({ name: `${at}, pedal`, chart, style, opts: {}, chartPatch: { pedal: chart.key.replace(/m$/, "") } });
    out.push({ name: `${at}, trading fours`, chart, style, opts: { trade: "fours" } });
    out.push({ name: `${at}, bass and drums`, chart, style, opts: {}, chartPatch: { band: ["bass", "drums"] } });
    out.push({ name: `${at}, up tempo`, chart, style, opts: { tempo: Math.min(300, chart.tempo * 1.6) } });
    out.push({ name: `${at}, slow`, chart, style, opts: { tempo: Math.max(50, Math.round(chart.tempo * 0.6)) } });
    out.push({ name: `${at}, transposed`, chart, style, opts: { transpose: 5, keyStep: 0 } });
    out.push({ name: `${at}, swing 0.6`, chart, style, opts: {}, chartPatch: { swing: 0.6 } });
    out.push({ name: `${at}, density 0.7`, chart, style, opts: {}, chartPatch: { density: 0.7 } });
    out.push({ name: `${at}, density 1.3`, chart, style, opts: {}, chartPatch: { density: 1.3 } });
    out.push({ name: `${at}, brushes`, chart, style, opts: {}, chartPatch: { drums: "brushes" } });
  }
  return out;
}

function run(c: Case) {
  const chart = { ...c.chart, ...c.chartPatch };
  return fingerprint(buildSchedule(chart, c.style, { ...base, ...c.opts }).events);
}

describe("style snapshots", () => {
  for (const chart of FIXTURES) {
    for (const c of casesFor(chart)) {
      it(c.name, () => {
        expect(run(c)).toMatchSnapshot();
      });
    }
  }
});

const tunesFile = process.env.STYLE_SNAPSHOT_TUNES;
describe.runIf(!!tunesFile)("style snapshots of the library's tunes", () => {
  it("matches the saved fingerprints", () => {
    const now: Record<string, ReturnType<typeof fingerprint>> = {};
    for (const chart of CHARTS) {
      const style = STYLES[chart.style];
      now[`${chart.id} in ${chart.style}`] = run({ name: "", chart, style, opts: {} });
      now[`${chart.id} in ${chart.style}, straight`] = run({ name: "", chart, style, opts: { variation: "straight" } });
    }
    if (!existsSync(tunesFile!)) {
      writeFileSync(tunesFile!, JSON.stringify(now, null, 1));
      return;
    }
    const saved = JSON.parse(readFileSync(tunesFile!, "utf8"));
    const changed = Object.keys({ ...saved, ...now }).filter((k) => saved[k]?.hash !== now[k]?.hash);
    expect(changed).toEqual([]);
  });
});
