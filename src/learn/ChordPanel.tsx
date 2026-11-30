import { compareChords } from "../chart/compare";
import type { ChordHint } from "../chart/hints";
import { ChordName, KEY_H, KEYS_W, KeyRow, keyX, nextLabel, scaleName } from "../components/Hints";
import type { BarHints } from "../pages/hints";
import type { PanelLevel } from "./session";

/** Why the panel is empty, when it is. */
export type PanelEmpty = "chords" | "listening" | "drill" | "question";

const EMPTY: Record<PanelEmpty, string> = {
  chords: "The chords are hidden.",
  listening: "Hidden while you listen.",
  drill: "Hidden: play it from memory.",
  question: "Hidden until you answer.",
};

/** The gap between the two keyboards, where the lines from note to note run. */
const GAP = 16;

/**
 * The chord sounding over the next one, two keyboards one above the other: each chord's keys lit with their names,
 * the scale tinted on the first. A line joins a note the next chord keeps (straight down) or reaches by a half step
 * (aslant), so the way from one chord to the next reads at a glance.
 */
function Lead({ now, next, scale }: { now: ChordHint; next: ChordHint | null; scale: boolean }) {
  const move = next ? compareChords(now, next) : null;
  const pcOf = (h: ChordHint, name: string) => h.tones.find((t) => t.name === name)!.pc;
  const lines = move
    ? [...move.kept.map((k) => ({ from: pcOf(next!, k.name), to: pcOf(next!, k.name) })), ...move.moves.map((m) => ({ from: pcOf(now, m.from), to: pcOf(next!, m.to) }))]
    : [];
  const height = next ? KEY_H * 2 + GAP + 1 : KEY_H + 1;
  return (
    <svg className="lead-keys" viewBox={`0 0 ${KEYS_W} ${height}`} aria-hidden="true">
      <KeyRow hint={now} scale={scale} names />
      {next && (
        <>
          {lines.map((l, i) => (
            <line key={i} x1={keyX(l.from)} y1={KEY_H + 1} x2={keyX(l.to)} y2={KEY_H + GAP} className="lead-line" />
          ))}
          <KeyRow hint={next} scale={false} names y={KEY_H + GAP} />
        </>
      )}
    </svg>
  );
}

/** A chord's name and when it comes, beside its keyboard. */
function Label({ label, hint, scale, big }: { label: string; hint: ChordHint; scale: boolean; big: boolean }) {
  return (
    <div className={`lead-label${big ? "" : " next"}`}>
      <span className="panel-label">{label}</span>
      <ChordName hint={hint} className={`hint-chord ${big ? "panel-name" : "panel-name-small"}`} />
      {scale && <span className="panel-scale-name">{scaleName(hint)}</span>}
    </div>
  );
}

/** Words for screen readers: the chords, their notes, and the scale. */
const spoken = (now: ChordHint, next: ChordHint | null) =>
  `${now.symbol}: ${now.tones.map((t) => t.name).join(" ")}; ${scaleName(now)}, ${now.scale.notes.join(" ")}.` +
  (next ? ` Then ${next.symbol}: ${next.tones.map((t) => t.name).join(" ")}.` : "");

/**
 * The learn page's chord panel: the chord in focus over the next, as keyboards joined note to note (`Lead`). `level`
 * takes away the scale ("tones"), the keyboards ("names") or everything ("hidden") for a drill; `pinned` holds one
 * chord. With `compact`, it sits above the player bar on a narrow screen.
 */
export function ChordPanel({
  hints,
  level = "full",
  empty,
  pinned,
  compact = false,
}: {
  hints: BarHints | null;
  level?: PanelLevel;
  empty?: PanelEmpty;
  pinned?: ChordHint | null;
  compact?: boolean;
}) {
  const now = pinned ?? hints?.now ?? null;
  if (level === "hidden" || !now) {
    if (compact) return null;
    return (
      <section className="chord-panel" aria-label="Chord and scale">
        <p className="panel-empty">{EMPTY[empty ?? (level === "hidden" ? "drill" : "chords")]}</p>
      </section>
    );
  }
  const next = pinned ? null : (hints?.next ?? null);
  const scale = level === "full";
  return (
    <section className={`chord-panel${compact ? " compact" : ""}`} aria-label="Chord and scale">
      <div className={`lead${next ? "" : " single"}${level === "names" ? " names-only" : ""}`}>
        <Label label={pinned ? "Play" : "Now"} hint={now} scale={scale || level === "names"} big />
        {level !== "names" && <Lead now={now} next={next} scale={scale} />}
        {next && <Label label={nextLabel(hints!.nextWhen)} hint={next} scale={false} big={false} />}
      </div>
      <p className="sr-only">{spoken(now, next)}</p>
    </section>
  );
}

/** The panel on a narrow screen, above the player bar. */
export function ChordStrip({ hints, level = "full", pinned }: { hints: BarHints | null; level?: PanelLevel; pinned?: ChordHint | null }) {
  if (level === "names") return null;
  return (
    <div className="learn-strip">
      <ChordPanel hints={hints} level={level} pinned={pinned} compact />
    </div>
  );
}
