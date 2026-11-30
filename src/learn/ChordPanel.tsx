import { compareChords, keptWords, moveWords, scaleWords, type ChordMove } from "../chart/compare";
import type { ChordHint } from "../chart/hints";
import { ChordName, Hints, Keyboard, nextLabel, scaleName } from "../components/Hints";
import type { BarHints } from "../pages/hints";
import type { PanelLevel } from "./session";

/** Why the panel is empty, when it is. */
export type PanelEmpty = "chords" | "listening" | "drill";

const EMPTY: Record<PanelEmpty, string> = {
  chords: "The chords are hidden.",
  listening: "Hidden while you listen.",
  drill: "Hidden for this drill.",
};

/** The pitch classes two chords share. */
const shared = (move: ChordMove | null, next: ChordHint | null) => new Set(move && next ? next.tones.filter((t) => move.kept.some((k) => k.name === t.name)).map((t) => t.pc) : []);

/** Each chord tone's name over its place in the chord. */
function Tones({ hint, kept }: { hint: ChordHint; kept: Set<number> }) {
  return (
    <ol className="panel-tones" aria-label={`Chord tones of ${hint.symbol}`}>
      {hint.tones.map((t) => (
        <li key={t.degree} className={kept.has(t.pc) ? "kept" : undefined}>
          <span className="tone-name">{t.name}</span>
          <span className="tone-degree">{t.degree}</span>
        </li>
      ))}
    </ol>
  );
}

function Chord({ label, hint, level, kept }: { label: string; hint: ChordHint; level: PanelLevel; kept: Set<number> }) {
  return (
    <div className="panel-chord">
      <div className="panel-chord-head">
        <span className="hint-label">{label}</span>
        <ChordName hint={hint} className="hint-chord panel-name" />
        <span className="sr-only">{hint.symbol}</span>
      </div>
      {level !== "names" && <Tones hint={hint} kept={kept} />}
      {level !== "tones" && (
        <p className="panel-scale">
          <span className="panel-scale-name">{scaleName(hint)}</span>
          {level === "full" && <span className="panel-scale-notes">{hint.scale.notes.join(" ")}</span>}
        </p>
      )}
      {level !== "names" && <Keyboard hint={hint} kept={kept} scale={level === "full"} className="hint-keyboard panel-keyboard" />}
    </div>
  );
}

/**
 * The learn page's side panel: the chord sounding (or the one the band will start on) with its tones, their places
 * and its scale, then the next chord with what the two keep and what moves a half step. `level` takes things away
 * for a drill: the scale ("tones"), everything but the names ("names"), or all of it ("hidden").
 */
export function ChordPanel({ hints, level = "full", empty }: { hints: BarHints | null; level?: PanelLevel; empty?: PanelEmpty }) {
  if (level === "hidden" || !hints)
    return (
      <section className="chord-panel" aria-label="Chord and scale">
        <p className="panel-empty">{EMPTY[level === "hidden" ? "drill" : (empty ?? "chords")]}</p>
      </section>
    );
  const move = hints.next ? compareChords(hints.now, hints.next) : null;
  const kept = level === "names" ? new Set<number>() : shared(move, hints.next);
  return (
    <section className="chord-panel" aria-label="Chord and scale">
      <Chord label="Now" hint={hints.now} level={level} kept={kept} />
      {hints.next && move ? (
        <>
          {level !== "names" && (
            <dl className="panel-move">
              <dt>Kept</dt>
              <dd>{move.kept.length ? keptWords(move.kept) : "None"}</dd>
              <dt>Half step</dt>
              <dd>{move.moves.length ? moveWords(move.moves) : "None"}</dd>
              {level === "full" && (
                <>
                  <dt>Scale</dt>
                  <dd>{scaleWords(move.scale)}</dd>
                </>
              )}
            </dl>
          )}
          <Chord label={nextLabel(hints.nextWhen)} hint={hints.next} level={level} kept={kept} />
        </>
      ) : (
        <p className="panel-empty">No change in the next two bars.</p>
      )}
    </section>
  );
}

/** The panel on a narrow screen: the keyboard strip above the player bar, with the kept notes as squares and what moves. */
export function ChordStrip({ hints, level = "full" }: { hints: BarHints | null; level?: PanelLevel }) {
  if (!hints || level === "hidden" || level === "names") return null;
  const move = hints.next ? compareChords(hints.now, hints.next) : null;
  const kept = shared(move, hints.next);
  const note = move ? [move.kept.length ? `Kept ${move.kept.map((k) => k.name).join(" ")}` : null, move.moves.length ? moveWords(move.moves) : null].filter(Boolean).join(" · ") || undefined : undefined;
  return (
    <div className="learn-strip">
      <Hints hints={hints} kept={kept} note={note} />
    </div>
  );
}
