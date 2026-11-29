import { describe, expect, it } from "vitest";
import { SILENT_MP3, isIOS } from "./session";

describe("the silent element that keeps an iPhone in playback mode", () => {
  it("is an MP3 file", () => {
    const bytes = Uint8Array.from(atob(SILENT_MP3.split(",")[1]), (c) => c.charCodeAt(0));
    const id3 = String.fromCharCode(...bytes.slice(0, 3)) === "ID3";
    const frameSync = bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
    expect(id3 || frameSync).toBe(true);
    expect(bytes.length).toBeGreaterThan(1000);
  });

  it("runs on iPhones and iPads only", () => {
    expect(isIOS("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X)", 5)).toBe(true);
    expect(isIOS("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5)).toBe(true);
    expect(isIOS("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0)).toBe(false);
    expect(isIOS("Mozilla/5.0 (Linux; Android 14; Pixel 8)", 5)).toBe(false);
  });
});
