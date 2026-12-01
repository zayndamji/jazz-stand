import type { ChordHint } from "../chart/hints";
import { ChordName, Keyboard, nextLabel, scaleName } from "../components/Hints";
import type { BarHints } from "../pages/hints";
import type { ChordView, PanelLevel } from "./session";
import "./ChordPanel.css";

/** Why the panel is empty, when it is. */
export type PanelEmpty = "chords" | "listening" | "drill" | "question";

const EMPTY: Record<PanelEmpty, string> = {
  chords: "The chords are hidden.",
  listening: "Hidden while you listen.",
  drill: "Hidden: play it from memory.",
  question: "Hidden until you answer.",
};

/** The chord tone a chord has at a pitch class, by its own spelling. */
const toneAt = (h: ChordHint, pc: number) => h.tones.find((t) => t.pc === pc)?.name;
/** The scale note a chord's scale has at a pitch class. */
const scaleAt = (h: ChordHint, pc: number) => {
  const i = h.scale.pcs.indexOf(pc);
  return i >= 0 ? h.scale.notes[i] : undefined;
};

/**
 * The notes of the chord sounding and of the next, one row each, in pitch order from C, a column only for a note one
 * of them uses, so the same note always sits in the same column: the chord's notes on blue tiles, the rest of each
 * scale on pale grey ones. A note both chords have sits in the same column of both rows, so what carries over reads
 * by place alone (the maintainer wanted the two tiles kept apart, not merged).
 */
function Rows({ now, next, scale, when }: { now: ChordHint; next: ChordHint | null; scale: boolean; when: string | null }) {
  const used = (h: ChordHint | null, pc: number) => !!h && (!!toneAt(h, pc) || (scale && h.scale.pcs.includes(pc)));
  const columns = Array.from({ length: 12 }, (_, pc) => pc).filter((pc) => used(now, pc) || used(next, pc));
  const cells = [];
  for (const [i, pc] of columns.entries()) {
    const col = i + 2;
    const a = toneAt(now, pc);
    const b = next ? toneAt(next, pc) : undefined;
    const top = a ?? (scale ? scaleAt(now, pc) : undefined);
    if (top)
      cells.push(
        <span key={pc} className={`nr-note ${a ? "nr-tone" : "nr-scale"}`} style={{ gridColumn: col, gridRow: 1 }}>
          {top}
        </span>,
      );
    if (!next) continue;
    const bottom = b ?? (scale ? scaleAt(next, pc) : undefined);
    if (bottom)
      cells.push(
        <span key={`n${pc}`} className={`nr-note ${b ? "nr-tone" : "nr-scale"}`} style={{ gridColumn: col, gridRow: 2 }}>
          {bottom}
        </span>,
      );
  }
  return (
    <div className={`note-rows${next ? "" : " single"}`} style={{ gridTemplateColumns: `var(--nr-label) repeat(${columns.length}, minmax(0, var(--nr-col, 1fr)))` }} aria-hidden="true">
      <span className="nr-chord" style={{ gridRow: 1 }}>
        <ChordName hint={now} className="hint-chord nr-name" />
      </span>
      {next && (
        <span className="nr-chord nr-next" style={{ gridRow: 2 }}>
          <span className="nr-when">{nextLabel(when)}</span>
          <ChordName hint={next} className="hint-chord nr-name" />
        </span>
      )}
      {cells}
    </div>
  );
}

/** The keyboard view: a soft keyboard for the chord in focus and one for the next under it, scales named in grey. */
function Keys({ now, next, scale, when }: { now: ChordHint; next: ChordHint | null; scale: boolean; when: string | null }) {
  return (
    <div className="note-keys" aria-hidden="true">
      <div className="nk-row">
        <span className="nr-chord">
          <ChordName hint={now} className="hint-chord nr-name" />
        </span>
        <Keyboard hint={now} scale={scale} />
      </div>
      {next && (
        <div className="nk-row">
          <span className="nr-chord">
            <span className="nr-when">{nextLabel(when)}</span>
            <ChordName hint={next} className="hint-chord nr-name" />
          </span>
          <Keyboard hint={next} scale={scale} />
        </div>
      )}
    </div>
  );
}

/** Words for screen readers: the chords, their notes, the scale, and what carries over. */
function spoken(now: ChordHint, next: ChordHint | null) {
  let text = `${now.symbol}: ${now.tones.map((t) => t.name).join(" ")}; ${scaleName(now)}, ${now.scale.notes.join(" ")}.`;
  if (next) {
    const held = next.tones.filter((t) => toneAt(now, t.pc)).map((t) => t.name);
    text += ` Then ${next.symbol}: ${next.tones.map((t) => t.name).join(" ")}${held.length ? `, keeping ${held.join(" and ")}` : ""}.`;
  }
  return text;
}

/**
 * The chord panel: the chord in focus and the next as note rows (`Rows`), soft keyboards (`Keys`), or the chord's
 * keyboard over the rows ("both"), by `view`, the scale named under them.
 * `level` takes away the scale ("tones"), the notes ("names") or everything ("hidden") for a drill; `pinned` holds
 * one chord. With `compact`, it sits above the player bar on a narrow screen.
 */
export function ChordPanel({
  hints,
  level = "full",
  empty,
  pinned,
  compact = false,
  view = "rows",
}: {
  hints: BarHints | null;
  level?: PanelLevel;
  empty?: PanelEmpty;
  pinned?: ChordHint | null;
  compact?: boolean;
  view?: ChordView;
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
  return (
    <section className={`chord-panel${compact ? " compact" : ""}`} aria-label="Chord and scale">
      {level === "names" ? (
        <p className="panel-names">
          <ChordName hint={now} className="hint-chord nr-name" />
          <span className="panel-scale-name">{scaleName(now)}</span>
          {next && (
            <>
              <span className="nr-when">{nextLabel(hints!.nextWhen)}</span>
              <ChordName hint={next} className="hint-chord nr-name" />
            </>
          )}
        </p>
      ) : (
        <>
          {view === "keys" ? (
            <Keys now={now} next={next} scale={level === "full"} when={hints?.nextWhen ?? null} />
          ) : view === "both" ? (
            <div className="note-both">
              <Keyboard hint={now} scale={level === "full"} className="hint-keyboard nb-keyboard" />
              <Rows now={now} next={next} scale={level === "full"} when={hints?.nextWhen ?? null} />
            </div>
          ) : (
            <Rows now={now} next={next} scale={level === "full"} when={hints?.nextWhen ?? null} />
          )}
          {level === "full" && <p className="panel-scale-name">{scaleName(now)}</p>}
        </>
      )}
      <p className="sr-only">{spoken(now, next)}</p>
    </section>
  );
}

/**
 * The panel above the player bar: on the tune page always (`learn` false), on the learn page only on a narrow
 * screen, where its side column has gone above the music.
 */
export function ChordStrip({
  hints,
  level = "full",
  pinned,
  view,
  learn = false,
  dock,
}: {
  hints: BarHints | null;
  level?: PanelLevel;
  pinned?: ChordHint | null;
  view: ChordView;
  learn?: boolean;
  /** The learn page's slot for a running question on a narrow screen, which takes the panel's place while it shows. */
  dock?: (el: HTMLDivElement | null) => void;
}) {
  const panel = level === "names" ? null : <ChordPanel hints={hints} level={level} pinned={pinned} view={view} compact />;
  return learn ? (
    <div className="learn-strip">
      <div className="learn-dock" ref={dock} />
      {panel}
    </div>
  ) : (
    panel
  );
}
