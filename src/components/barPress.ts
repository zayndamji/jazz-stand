import { useCallback, useEffect, useRef, type MouseEvent, type PointerEvent, type RefObject } from "react";

/** How long a touch is held on a bar to loop up to it, in ms. */
export const HOLD_TO_LOOP = 500;

/**
 * What a bar does when pressed: a click plays from it, Shift-click (or a press
 * and hold with a finger) loops from the bar last clicked up to it.
 * Returns the event props for a bar identified by `key`. The function stays the same from render to render and
 * calls the latest `onBar` and `onRange`, so a memoized bar doesn't redraw for it.
 */
export function useBarPress<K>(onBar: (key: K) => void, onRange: (key: K) => void) {
  const timer = useRef<number | null>(null);
  const held = useRef(false);
  const touching = useRef(false);
  const latest = useRef({ onBar, onRange });
  latest.current = { onBar, onRange };
  return useCallback((key: K) => {
    const cancel = () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = null;
    };
    return {
      onPointerDown: (e: PointerEvent) => {
        held.current = false;
        touching.current = e.pointerType === "touch";
        if (!touching.current) return;
        cancel();
        timer.current = window.setTimeout(() => {
          timer.current = null;
          held.current = true;
          latest.current.onRange(key);
        }, HOLD_TO_LOOP);
      },
      onPointerUp: cancel,
      onPointerCancel: cancel,
      onPointerLeave: cancel,
      // A long press would open the browser's menu on a touch screen.
      onContextMenu: (e: MouseEvent) => {
        if (touching.current) e.preventDefault();
      },
      onClick: (e: MouseEvent) => {
        cancel();
        if (held.current) {
          held.current = false;
          return;
        }
        if (e.shiftKey) latest.current.onRange(key);
        else latest.current.onBar(key);
      },
    };
  }, []);
}

/** Smooth scrolling unless the person asked for less motion. */
export const scrollBehavior = (): ScrollBehavior =>
  typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";

/** How long the music stops following the playhead after the person scrolls it themselves. */
export const FOLLOW_PAUSE_MS = 4000;

/** Keys that scroll the page when nothing else takes them. */
const SCROLL_KEYS = new Set(["PageUp", "PageDown", "ArrowUp", "ArrowDown"]);

/** When the person last scrolled the page (wheel, a touch drag, a scrolling key); -Infinity once they click or tap. */
let scrolledAt = -Infinity;
if (typeof window !== "undefined") {
  const scrolled = () => (scrolledAt = performance.now());
  window.addEventListener("wheel", scrolled, { passive: true, capture: true });
  window.addEventListener("touchmove", scrolled, { passive: true, capture: true });
  window.addEventListener(
    "keydown",
    (e) => {
      const target = e.target as HTMLElement | null;
      // Up and Down inside the chart move focus a row, and fields keep their keys: neither scrolls on its own.
      if (SCROLL_KEYS.has(e.key) && !target?.closest?.('.grid, input, select, textarea, [role="slider"]')) scrolled();
    },
    true,
  );
  // A click or tap (on a bar, a control) means the person wants the music to follow again.
  window.addEventListener("pointerdown", () => (scrolledAt = -Infinity), true);
}

/** Whether the person scrolled within `FOLLOW_PAUSE_MS` of `now`. */
export const followPaused = (now: number, at = scrolledAt) => now - at < FOLLOW_PAUSE_MS;

/**
 * Bring the bar that's playing (or cued) into view, unless the person just scrolled away to read
 * elsewhere: then the music waits until they've left the page alone for `FOLLOW_PAUSE_MS`.
 */
export function followPlayhead(el: HTMLElement | null) {
  if (el && !followPaused(performance.now())) el.scrollIntoView({ block: "nearest", behavior: scrollBehavior() });
}

/**
 * Which bar is the grid's one Tab stop: the current bar, else the cued one, else the first.
 * Returns an index into `keys`, or 0.
 */
export function tabStop<K>(keys: K[], current: K | null, cued: K | null, same: (a: K, b: K) => boolean = (a, b) => a === b): number {
  for (const want of [current, cued]) {
    if (want === null) continue;
    const i = keys.findIndex((k) => same(k, want));
    if (i >= 0) return i;
  }
  return 0;
}

/** The bar one row up or down in a grid of rows with the given lengths, keeping the column where it can. */
export function neighbourRow(rowLengths: number[], row: number, col: number, direction: 1 | -1): { row: number; col: number } | null {
  const next = row + direction;
  if (next < 0 || next >= rowLengths.length || rowLengths[next] === 0) return null;
  return { row: next, col: Math.min(col, rowLengths[next] - 1) };
}

/**
 * Keeps DOM focus on the current bar while the playhead or cue moves, but only
 * when focus is already inside `root` and the last input there was the keyboard,
 * so a click on a bar (Space then still pauses) and controls elsewhere keep their focus.
 * Spread the result on the container.
 */
export function useFocusFollow(root: RefObject<HTMLElement | null>, find: () => HTMLElement | null, key: string) {
  const byKey = useRef(false);
  useEffect(() => {
    const r = root.current;
    if (!byKey.current || !r || !r.contains(document.activeElement)) return;
    const el = find();
    if (el && el !== document.activeElement) el.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return {
    onKeyDownCapture: () => {
      byKey.current = true;
    },
    onPointerDownCapture: () => {
      byKey.current = false;
    },
  };
}
