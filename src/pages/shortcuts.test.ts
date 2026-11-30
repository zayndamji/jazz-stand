import { describe, expect, it } from "vitest";
import { leaveAlone, markPointed, shortcutFor } from "./shortcuts";

/** A stand-in for a focused element: `closest` finds it when its tag or role is in the selector. */
const key = (code: string, tags: string[], inPanel = false) => {
  const target = {
    closest: (selector: string) => {
      const parts = selector.split(",").map((p) => p.trim());
      if (tags.some((t) => parts.includes(t))) return target;
      if (inPanel && parts.includes(".panel")) return target;
      return null;
    },
  };
  return { target, code } as unknown as KeyboardEvent;
};

describe("keys inside the More panel", () => {
  it("still go to the page from a button in the panel", () => {
    expect(leaveAlone(key("ArrowRight", ["button"], true))).toBe(false);
    expect(leaveAlone(key("ArrowLeft", [], true))).toBe(false);
  });

  it("stay with a select, input or slider in the panel", () => {
    for (const tag of ["select", "input", '[role="slider"]']) expect(leaveAlone(key("ArrowRight", [tag], true))).toBe(true);
    expect(leaveAlone(key("Space", ["select"], true))).toBe(true);
  });

  it("stay with the shortcuts dialog", () => {
    expect(leaveAlone(key("ArrowRight", ["dialog"]))).toBe(true);
  });
});

describe("the chords key", () => {
  it("is H, and a single-key shortcut", () => {
    const e = { key: "h", code: "KeyH" } as KeyboardEvent;
    expect(shortcutFor(e, true)).toBe("chords");
    expect(shortcutFor(e, false)).toBeNull();
  });
});

describe("the key shortcuts", () => {
  it("are [ and ] by position", () => {
    expect(shortcutFor({ key: "[", code: "BracketLeft" } as KeyboardEvent, true)).toBe("transpose-down");
    expect(shortcutFor({ key: "]", code: "BracketRight" } as KeyboardEvent, true)).toBe("transpose-up");
    expect(shortcutFor({ key: "[", code: "BracketLeft" } as KeyboardEvent, false)).toBeNull();
    // A keyboard that sends the character but no position.
    expect(shortcutFor({ key: "]", code: "" } as KeyboardEvent, true)).toBe("transpose-up");
  });
});

describe("Space on a control that was clicked", () => {
  it("plays and pauses from the progress line or a mixer slider", () => {
    for (const tag of ['[role="slider"]', 'input[type="range"]']) {
      const e = key("Space", [tag, "input"], true);
      markPointed(e.target as unknown as Element);
      expect(leaveAlone(e)).toBe(false);
    }
  });

  it("stays with a slider reached with Tab", () => {
    markPointed(null);
    expect(leaveAlone(key("Space", ['[role="slider"]']))).toBe(true);
  });

  it("plays from More when focus came back to it after a click", () => {
    const e = key("Space", ["button"]);
    markPointed(e.target as unknown as Element);
    expect(leaveAlone(e)).toBe(false);
    markPointed(null);
    expect(leaveAlone(e)).toBe(true);
  });
});
