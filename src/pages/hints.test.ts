import { describe, expect, it } from "vitest";
import { spellingPc } from "../chart/chords";
import { swingForm, waltzForm } from "../fixtures";
import { buildSchedule } from "../engine/schedule";
import { buildTimeline, fold, playOrder } from "../engine/timeline";
import { STYLES } from "../styles";
import { hintsAt, type Printing } from "./hints";

/** Printing as the page does it: an instrument's offset, each bar spelled in its key (C major charts here). */
const print = (offset = 0, keyPc = 0): Printing => ({ offset, spellFor: (t) => spellingPc((keyPc + fold(t + offset) + 12) % 12, false) });
const names = (h: { tones: { name: string }[] }) => h.tones.map((t) => t.name).join(" ");

describe("hintsAt", () => {
  const order = playOrder(swingForm, 1, false, false);
  const bars = buildTimeline(swingForm, order, 0, 0);

  it("gives the chord sounding and the next one, with their tones and scales", () => {
    const h = hintsAt(bars, 0, 0, print())!;
    expect(h.now.symbol).toBe("C6");
    expect(names(h.now)).toBe("C E G A");
    expect(h.now.scale.name).toBe("Major");
    expect(h.next!.symbol).toBe("A7");
    expect(names(h.next!)).toBe("A C♯ E G");
    expect(h.nextWhen).toBe("next bar");
  });

  it("looks past a held chord to the next change", () => {
    // Bar 3 is D7, bar 4 repeats it ("%"), bar 5 is Dm7.
    const h = hintsAt(bars, 2, 0, print())!;
    expect(h.now.symbol).toBe("D7");
    expect(h.next!.symbol).toBe("Dm7");
    expect(h.nextWhen).toBe("in 2 bars");
  });

  it("names the beat of a change inside the bar, and the chord sounding after it", () => {
    // Bar 8 is "Dm7 G7".
    expect(hintsAt(bars, 7, 0, print())!.nextWhen).toBe("beat 3");
    const late = hintsAt(bars, 7, 2, print())!;
    expect(late.now.symbol).toBe("G7");
    expect(late.next!.symbol).toBe("C6");
  });

  it("prints the hints for the instrument without changing what sounds", () => {
    // A B-flat part reads C6 as D6.
    const h = hintsAt(bars, 0, 0, print(2))!;
    expect(h.now.symbol).toBe("D6");
    expect(names(h.now)).toBe("D F♯ A B");
    expect(h.now.tones.map((t) => t.pc)).toEqual([2, 6, 9, 11]);
  });

  it("follows Transpose", () => {
    const up = buildTimeline(swingForm, order, 3, spellingPc(3, false));
    const h = hintsAt(up, 0, 0, print(0))!;
    expect(h.now.symbol).toBe("Eb6");
    expect(names(h.now)).toBe("E♭ G B♭ C");
  });

  it("has nothing for a count-in bar, and wraps a loop to its start", () => {
    const schedule = buildSchedule(swingForm, STYLES.swing, { choruses: 1, countIn: true, countInBars: 1, transpose: 0, loopSection: 0, intro: false, ending: false });
    expect(hintsAt(schedule.bars, 0, 0, print())).toBeNull();
    const loopBar = schedule.bars.findIndex((b) => b.startBeat >= schedule.loop!.start);
    const last = schedule.bars.length - 1;
    // The loop's last bar is "Dm7 G7"; after G7 comes the section's first bar again, C6.
    const h = hintsAt(schedule.bars, last, 3, print(), loopBar)!;
    expect(h.now.symbol).toBe("G7");
    expect(h.next!.symbol).toBe("C6");
  });

  it("reads a waltz's beats", () => {
    // Bar 3 of the waltz is "Gm7 C7": two beats, then one.
    const w = buildTimeline(waltzForm, playOrder(waltzForm, 1, false, false), 0, spellingPc(2, true));
    const h = hintsAt(w, 2, 0, print(0, 5))!;
    expect(h.now.symbol).toBe("Gm7");
    expect(h.next!.symbol).toBe("C7");
    expect(h.nextWhen).toBe("beat 3");
  });
});
