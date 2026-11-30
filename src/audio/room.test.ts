import { describe, expect, it } from "vitest";
import { roomImpulse } from "./room";
import { seededRandom } from "../styles/random";

describe("roomImpulse", () => {
  const RATE = 8000;

  it("is the same room for a seed, and a new one from Math.random", () => {
    const a = roomImpulse(RATE, seededRandom(5), 1.4, 0.01);
    const b = roomImpulse(RATE, seededRandom(5), 1.4, 0.01);
    expect(a).toEqual(b);
    expect(roomImpulse(RATE, seededRandom(6), 1.4, 0.01)[0]).not.toEqual(a[0]);
    expect(roomImpulse(RATE, Math.random, 1.4, 0.01)[0]).not.toEqual(a[0]);
  });

  it("has two different channels, silent before the pre-delay and at the end, decaying between", () => {
    const [left, right] = roomImpulse(RATE, seededRandom(1), 1.4, 0.01);
    expect(left.length).toBe(Math.round(1.41 * RATE));
    expect(left).not.toEqual(right);
    expect(left.slice(0, 0.01 * RATE - 1).every((x) => x === 0)).toBe(true);
    expect(Math.abs(left.at(-1)!)).toBeLessThan(1e-4);
    const rms = (from: number, to: number) => Math.sqrt(left.slice(from * RATE, to * RATE).reduce((s, x) => s + x * x, 0) / ((to - from) * RATE));
    // A time constant of ln(2.4) / ln(200), about 0.165 s: 20 dB down in about 0.38 s.
    expect(rms(0.3, 0.45) / rms(0.02, 0.17)).toBeLessThan(0.2);
    expect(rms(1.2, 1.4) / rms(0.02, 0.17)).toBeLessThan(0.002);
  });
});
