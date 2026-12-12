import { describe, expect, it } from "vitest";
import { buildSchedule } from "../engine/schedule";
import { FIXTURES } from "../fixtures";
import { STYLES } from ".";
import { templateStyle } from "./template";
import type { NoteEvent, Track } from "./types";

/**
 * Checks every style can be played: notes in each instrument's range, levels the player can use, drums with a
 * sound, and no part far louder or quieter than the styles' usual. The template recipe plays too, so it keeps
 * working. A new recipe that fails here is out of range somewhere; `npm run style-report` shows where.
 */

/** MIDI ranges a part may play: the bass from its low E, the piano and guitar where they comp, with room for a transposed tune. */
const RANGE: Partial<Record<Track, [number, number]>> = { bass: [28, 60], piano: [40, 96], guitar: [40, 84] };
/** Mean velocity each band part should sit in, over a whole take. */
const LEVEL: [number, number] = [0.25, 0.85];

const parts = (events: NoteEvent[], track: Track) => events.filter((e) => e.track === track);

describe("every style plays in range", () => {
  for (const style of [...Object.values(STYLES), templateStyle]) {
    const charts = FIXTURES.filter((c) => (style.meters ?? [4]).includes(c.beatsPerBar));
    for (const chart of charts) {
      for (const transpose of [-5, 0, 6]) {
        it(`${style.id} over ${chart.id}, transposed ${transpose}`, () => {
          const s = buildSchedule({ ...chart, style: style.id }, style, { choruses: 3, countIn: false, transpose });
          const end = s.totalBeats + 8;
          for (const e of s.events) {
            const where = `${e.track} at beat ${e.time.toFixed(2)}`;
            expect(Number.isFinite(e.time) && e.time >= -0.5 && e.time < end, where).toBe(true);
            expect(e.duration > 0 && e.velocity > 0 && e.velocity <= 1, where).toBe(true);
            if (e.track === "drums") expect(e.drum, where).toBeTruthy();
            const range = RANGE[e.track];
            if (range && e.notes) for (const n of e.notes) expect(n >= range[0] && n <= range[1], `${where}: note ${n}`).toBe(true);
          }
          for (const track of style.band) {
            const own = parts(s.events, track);
            expect(own.length, `${track} plays`).toBeGreaterThan(0);
            const mean = own.reduce((t, e) => t + e.velocity, 0) / own.length;
            expect(mean >= LEVEL[0] && mean <= LEVEL[1], `${track} mean velocity ${mean.toFixed(2)}`).toBe(true);
          }
        });
      }
    }
  }
});
