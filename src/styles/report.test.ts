import { it } from "vitest";
import { CHARTS } from "../charts";
import { buildSchedule } from "../engine/schedule";
import { FIXTURES } from "../fixtures";
import { STYLES } from ".";
import type { NoteEvent } from "./types";

/**
 * A style's playing as text, to read a groove without listening: `npm run style-report -- <style> [chart]`
 * (or STYLE=<style> CHART=<chart id> npx vitest run src/styles/report.test.ts). It prints, for a bar in the head
 * and a bar in a solo chorus of each section, every part's onsets on a grid of eighths (sixteenths with
 * SUBDIVIDE=4, triplets with SUBDIVIDE=3), then per-chorus counts and levels. The chart defaults to the made-up
 * chart of the style's meter.
 */

const NAMES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
const noteName = (m: number) => `${NAMES[m % 12]}${Math.floor(m / 12) - 1}`;

const styleId = process.env.STYLE;
it.runIf(!!styleId)("style report", () => {
  const style = STYLES[styleId!];
  if (!style) throw new Error(`No style "${styleId}". Styles: ${Object.keys(STYLES).join(", ")}`);
  const meters = style.meters ?? [4];
  const chart =
    [...FIXTURES, ...CHARTS].find((c) => c.id === process.env.CHART) ??
    FIXTURES.find((c) => c.style === style.id) ??
    FIXTURES.find((c) => meters.includes(c.beatsPerBar))!;
  const per = chart.beatsPerBar;
  const sub = Number(process.env.SUBDIVIDE ?? 2);
  const s = buildSchedule(chart, style, { choruses: 3, countIn: false, transpose: 0 });
  const lines: string[] = [`${style.name} over ${chart.title} (${chart.id}), ${chart.tempo} BPM, ${per}/4, band ${s.band.join(" ")}`];

  const inBar = (e: NoteEvent, start: number) => e.time >= start - 0.12 && e.time < start + per - 0.12;
  const slot = (e: NoteEvent, start: number) => Math.max(0, Math.min(per * sub - 1, Math.round((e.time - start) * sub)));
  const grid = (events: NoteEvent[], start: number, label: (e: NoteEvent) => string) => {
    const cells = Array.from({ length: per * sub }, () => "·");
    for (const e of events) cells[slot(e, start)] = label(e);
    return cells.map((c, i) => (i % sub === 0 ? "|" : " ") + c.padEnd(3)).join("");
  };

  const seen = new Set<string>();
  for (const bar of s.bars) {
    if (bar.countIn || !bar.ref || bar.ref.part !== "form") continue;
    const role = bar.chorus === 1 ? "head" : "solo";
    const key = `${role} ${bar.label}`;
    if (seen.has(key) || (role === "solo" && bar.chorus !== 2)) continue;
    seen.add(key);
    const events = s.events.filter((e) => inBar(e, bar.startBeat));
    lines.push("", `${role}, section ${bar.label}: ${bar.chords.map((c) => c.chord.symbol).join(" ")}`);
    for (const track of ["bass", "piano", "guitar", "melody"] as const) {
      const ev = events.filter((e) => e.track === track);
      if (ev.length) lines.push(`  ${track.padEnd(6)} ${grid(ev, bar.startBeat, (e) => (track === "bass" ? noteName(e.notes![0]) : String(e.notes?.length ?? 0)))}`);
    }
    const drums = events.filter((e) => e.track === "drums");
    for (const d of [...new Set(drums.map((e) => e.drum!))].sort()) {
      lines.push(`  ${d.padEnd(6)} ${grid(drums.filter((e) => e.drum === d), bar.startBeat, (e) => (e.velocity > 0.6 ? "X" : e.velocity > 0.35 ? "x" : "."))}`);
    }
  }

  lines.push("", "per chorus (0 is the intro and ending): notes per bar and mean level, by part");
  const playing = s.bars.filter((b) => !b.countIn);
  for (const chorus of [...new Set(playing.map((b) => b.chorus))]) {
    const bars = playing.filter((b) => b.chorus === chorus);
    const parts = s.band.map((t) => {
      const ev = s.events.filter((e) => e.track === t && bars.some((b) => inBar(e, b.startBeat)));
      const vel = ev.length ? ev.reduce((a, e) => a + e.velocity * (e.gain ?? 1), 0) / ev.length : 0;
      return `${t} ${(ev.length / bars.length).toFixed(1)} @${vel.toFixed(2)}`;
    });
    lines.push(`  chorus ${chorus}: ${parts.join(", ")}`);
  }
  const bass = s.events.filter((e) => e.track === "bass").flatMap((e) => e.notes ?? []);
  const piano = s.events.filter((e) => e.track === "piano").flatMap((e) => e.notes ?? []);
  if (bass.length) lines.push(`bass range ${noteName(Math.min(...bass))} to ${noteName(Math.max(...bass))}`);
  if (piano.length) lines.push(`piano range ${noteName(Math.min(...piano))} to ${noteName(Math.max(...piano))}`);
  console.log(lines.join("\n"));
});
