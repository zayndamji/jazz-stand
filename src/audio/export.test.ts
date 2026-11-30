import { describe, expect, it } from "vitest";
import { balladForm, swingForm } from "../fixtures";
import { buildSchedule, ringSeconds } from "../engine/schedule";
import { STYLES } from "../styles";
import { EXPORT_PASSES, exportClicks, exportLength, exportName, exportRun, tempoMap } from "./export";
import { GM_DRUMS, PPQ, scheduleToMidi } from "./midi";
import { END_FADE } from "./player";
import { encodeWav } from "./wav";

const song = buildSchedule(swingForm, STYLES.swing, { choruses: 2, countIn: true, countInBars: 1, transpose: 0 });
const looped = buildSchedule(swingForm, STYLES.swing, { choruses: 3, countIn: true, countInBars: 1, transpose: 0, loopSection: 2 });

describe("exportRun", () => {
  it("plays a song whole", () => {
    const run = exportRun(song);
    expect(run.looped).toBe(false);
    expect(run.end).toBe(song.totalBeats);
    expect(run.events).toBe(song.events);
  });

  it("plays a loop's first passes and cuts what rings past them", () => {
    const run = exportRun(looped);
    expect(run.looped).toBe(true);
    // One bar of count-in, then four passes of the 8-bar bridge.
    expect(run.end).toBe(4 + EXPORT_PASSES * 32);
    expect(run.events.every((e) => e.time < run.end && e.time + e.duration <= run.end + 1e-9)).toBe(true);
  });
});

describe("tempoMap", () => {
  it("keeps the tempo steady, then slows into the final bar as the player does", () => {
    const map = tempoMap(song, 120);
    expect(map.seconds(8)).toBeCloseTo(4);
    const last = song.bars.at(-1)!.startBeat;
    // Steady up to a bar or two before the end, slower after.
    expect(map.bpmAt(last - 12)).toBe(120);
    expect(map.bpmAt(last)).toBeLessThan(120);
    expect(map.seconds(last)).toBeGreaterThan(last * 0.5);
    for (let b = 1; b <= song.totalBeats; b++) expect(map.seconds(b)).toBeGreaterThan(map.seconds(b - 1));
  });

  it("has no ritard in a loop", () => {
    const map = tempoMap(looped, 100);
    expect(map.seconds(100)).toBeCloseTo(60);
  });
});

describe("exportLength", () => {
  it("lets a song's last chord ring, then fades", () => {
    const map = tempoMap(song, 120);
    const lastStart = song.bars.at(-1)!.startBeat;
    const { fadeAt, total } = exportLength(song, map, song.totalBeats, false);
    expect(fadeAt).toBeCloseTo(map.seconds(lastStart) + ringSeconds(song.totalBeats - lastStart, map.bpmAt(lastStart)));
    expect(total).toBeCloseTo(fadeAt + END_FADE + 0.1);
  });

  it("fades a loop where its passes end", () => {
    const run = exportRun(looped);
    const map = tempoMap(looped, 120);
    expect(exportLength(looped, map, run.end, true).fadeAt).toBeCloseTo(run.end / 2);
  });
});

describe("exportClicks", () => {
  it("always clicks the count-in, and the metronome only when it is on", () => {
    expect(exportClicks(song, song.totalBeats, false, "every")).toHaveLength(4);
    const two = exportClicks(song, song.totalBeats, true, "two-four");
    expect(two.length).toBeGreaterThan(4);
    expect(two.filter((c) => c.time >= 4).every((c) => [1, 3].includes(c.time % 4))).toBe(true);
  });
});

describe("exportName", () => {
  it("is plain ASCII", () => {
    expect(exportName("Só Danço Samba", 140, "A♭")).toBe("so-danco-samba-140bpm-Ab");
    expect(exportName("Autumn Leaves", 112, "Gm")).toBe("autumn-leaves-112bpm-Gm");
  });
});

/** A small reader for the file the MIDI writer makes: its tracks' names and events. */
function readMidi(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const str = (at: number, n: number) => String.fromCharCode(...bytes.slice(at, at + n));
  expect(str(0, 4)).toBe("MThd");
  const count = view.getUint16(10);
  const division = view.getUint16(12);
  let at = 14;
  const tracks: { name: string; ons: { tick: number; channel: number; note: number; velocity: number }[]; offs: number; tempos: number[]; programs: number[] }[] = [];
  for (let t = 0; t < count; t++) {
    expect(str(at, 4)).toBe("MTrk");
    const len = view.getUint32(at + 4);
    let p = at + 8;
    const stop = p + len;
    let tick = 0;
    const track = { name: "", ons: [] as { tick: number; channel: number; note: number; velocity: number }[], offs: 0, tempos: [] as number[], programs: [] as number[] };
    const vlq = () => {
      let v = 0;
      for (;;) {
        const b = bytes[p++];
        v = (v << 7) | (b & 0x7f);
        if (!(b & 0x80)) return v;
      }
    };
    while (p < stop) {
      tick += vlq();
      const status = bytes[p++];
      if (status === 0xff) {
        const type = bytes[p++];
        const n = vlq();
        if (type === 0x03) track.name = new TextDecoder().decode(bytes.slice(p, p + n));
        if (type === 0x51) track.tempos.push(60_000_000 / ((bytes[p] << 16) | (bytes[p + 1] << 8) | bytes[p + 2]));
        p += n;
      } else if ((status & 0xf0) === 0x90) {
        track.ons.push({ tick, channel: status & 15, note: bytes[p], velocity: bytes[p + 1] });
        p += 2;
      } else if ((status & 0xf0) === 0x80) {
        track.offs++;
        p += 2;
      } else if ((status & 0xf0) === 0xc0) {
        track.programs.push(bytes[p]);
        p += 1;
      } else p += 2;
    }
    tracks.push(track);
    at = stop;
  }
  return { division, tracks };
}

describe("scheduleToMidi", () => {
  const full = { bpm: 120, title: "Swing form", levels: {}, metronome: false, clickMode: "every" as const };

  it("writes a tempo track and a track per part, every note at its beat", () => {
    const { division, tracks } = readMidi(scheduleToMidi(song, full));
    expect(division).toBe(PPQ);
    expect(tracks[0].name).toBe("Swing form");
    expect(tracks[0].tempos[0]).toBeCloseTo(120);
    // The ritard into the end slows the tempo.
    expect(Math.min(...tracks[0].tempos)).toBeLessThan(115);
    const names = tracks.map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(["Bass", "Piano", "Drums", "Click"]));
    const piano = tracks.find((t) => t.name === "Piano")!;
    const notes = song.events.filter((e) => e.track === "piano").reduce((n, e) => n + (e.notes?.length ?? 0), 0);
    expect(piano.ons).toHaveLength(notes);
    expect(piano.offs).toBe(notes);
    const bass = song.events.find((e) => e.track === "bass")!;
    expect(tracks.find((t) => t.name === "Bass")!.ons[0]).toMatchObject({ tick: Math.max(0, Math.round(bass.time * PPQ)), note: bass.notes![0], channel: 0 });
    const drums = tracks.find((t) => t.name === "Drums")!;
    expect(drums.ons.every((n) => n.channel === 9 && Object.values(GM_DRUMS).includes(n.note))).toBe(true);
  });

  it("leaves out a part the mixer silences, and clicks only the count-in without the metronome", () => {
    const { tracks } = readMidi(scheduleToMidi(song, { ...full, levels: { piano: 0 } }));
    expect(tracks.some((t) => t.name === "Piano")).toBe(false);
    expect(tracks.find((t) => t.name === "Click")!.ons).toHaveLength(4);
  });

  it("sets the brush kit for a ballad's brushes", () => {
    const ballad = buildSchedule(balladForm, STYLES.ballad, { choruses: 1, countIn: false, transpose: 0 });
    const { tracks } = readMidi(scheduleToMidi(ballad, full));
    const drums = tracks.find((t) => t.name === "Drums");
    if (ballad.events.some((e) => e.drum === "brush" || e.drum === "brushTap")) expect(drums!.programs).toEqual([40]);
  });

  it("writes a loop's passes and stops there", () => {
    const { tracks } = readMidi(scheduleToMidi(looped, full));
    const end = exportRun(looped).end * PPQ;
    for (const t of tracks) expect(t.ons.every((n) => n.tick < end)).toBe(true);
  });
});

describe("encodeWav", () => {
  it("writes 16-bit stereo PCM", () => {
    const left = new Float32Array([0, 1, -1, 0.5]);
    const right = new Float32Array([0, -1, 1, 2]);
    const bytes = encodeWav([left, right], 44100);
    const view = new DataView(bytes.buffer);
    expect(String.fromCharCode(...bytes.slice(0, 4))).toBe("RIFF");
    expect(String.fromCharCode(...bytes.slice(8, 12))).toBe("WAVE");
    expect(view.getUint16(22, true)).toBe(2);
    expect(view.getUint32(24, true)).toBe(44100);
    expect(view.getUint32(40, true)).toBe(16);
    expect(bytes.length).toBe(44 + 16);
    // Interleaved, clipped to full scale.
    expect([0, 1, 2, 3, 4, 5, 6, 7].map((i) => view.getInt16(44 + i * 2, true))).toEqual([0, 0, 32767, -32768, -32768, 32767, 16384, 32767]);
  });
});
