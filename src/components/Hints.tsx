import type { ChordHint } from "../chart/hints";
import type { BarHints } from "../pages/hints";

/** The white keys of one octave from C, and each black key with the white key it sits after. */
const WHITE = [0, 2, 4, 5, 7, 9, 11];
const BLACK: [pc: number, after: number][] = [
  [1, 1],
  [3, 2],
  [6, 4],
  [8, 5],
  [10, 6],
];
const KEY_W = 16;
const KEY_H = 52;
const BLACK_W = 10;
const BLACK_H = 32;

/**
 * One octave from C: the chord's tones as filled dots (the root ringed), the rest of its scale as open rings, so the
 * shapes read at a glance. Tones in `kept` (shared with the chord before or after) are squares instead of dots.
 */
export function Keyboard({ hint, kept, scale: withScale = true, className = "hint-keyboard" }: { hint: ChordHint; kept?: Set<number>; scale?: boolean; className?: string }) {
  const tones = new Set(hint.tones.map((t) => t.pc));
  const scale = new Set(withScale ? hint.scale.pcs : []);
  const root = hint.tones[0]?.pc;
  const mark = (pc: number, x: number, y: number, black: boolean) => {
    const on = black ? " on-black" : "";
    if (tones.has(pc))
      return (
        <>
          {pc === root && <circle cx={x} cy={y} r={6.6} className={`key-root${on}`} />}
          {kept?.has(pc) ? <rect x={x - 4} y={y - 4} width={8} height={8} className={`key-tone key-kept${on}`} /> : <circle cx={x} cy={y} r={4.4} className={`key-tone${on}`} />}
        </>
      );
    return scale.has(pc) ? <circle cx={x} cy={y} r={3.4} className={`key-scale${on}`} /> : null;
  };
  return (
    <svg className={className} viewBox={`0 0 ${KEY_W * 7 + 1} ${KEY_H + 1}`} aria-hidden="true">
      {WHITE.map((pc, i) => (
        <g key={pc}>
          <rect x={i * KEY_W + 0.5} y={0.5} width={KEY_W} height={KEY_H} className="key-white" />
          {mark(pc, i * KEY_W + KEY_W / 2 + 0.5, KEY_H - 10, false)}
        </g>
      ))}
      {BLACK.map(([pc, after]) => (
        <g key={pc}>
          <rect x={after * KEY_W - BLACK_W / 2 + 0.5} y={0.5} width={BLACK_W} height={BLACK_H} className="key-black" />
          {mark(pc, after * KEY_W + 0.5, BLACK_H - 8, true)}
        </g>
      ))}
    </svg>
  );
}

/** A chord symbol drawn as the chart draws it: root, raised quality, slash bass. */
export function ChordName({ hint, className = "hint-chord" }: { hint: ChordHint; className?: string }) {
  const { root, quality, bass } = hint.parts;
  return (
    <span className={className} aria-hidden="true">
      <span className="chord-root">{root}</span>
      {quality && <span className="chord-quality">{quality}</span>}
      {bass && <span className="chord-bass">/{bass}</span>}
    </span>
  );
}

/** "G dorian": the scale's name after the chord's root. */
export const scaleName = (hint: ChordHint) => `${hint.parts.root} ${hint.scale.name.toLowerCase()}`;

/** "Next bar", "In 2 bars", "Next, beat 3": when the next chord comes. */
export function nextLabel(when: string | null) {
  return when === "next bar" ? "Next bar" : when?.startsWith("in ") ? `In ${when.slice(3)}` : `Next, ${when}`;
}

function Column({ label, hint, kept, note }: { label: string; hint: ChordHint; kept?: Set<number>; note?: string }) {
  const name = scaleName(hint);
  return (
    <div className="hint-column">
      <div className="hint-head">
        <span className="hint-label">{label}</span>
        <ChordName hint={hint} />
        <span className="hint-scale" aria-hidden="true">
          {note ?? name}
        </span>
      </div>
      <Keyboard hint={hint} kept={kept} />
      <span className="sr-only">
        {hint.symbol}: chord tones {hint.tones.map((t) => t.name).join(" ")}; {name}, {hint.scale.notes.join(" ")}
        {note && `; ${note}`}
      </span>
    </div>
  );
}

/**
 * The chord sounding and the next one on a keyboard each, with the scale that fits, above the player bar. With
 * `kept`, the notes the two share are squares, and `note` replaces the next chord's scale name (what moves).
 */
export function Hints({ hints, kept, note }: { hints: BarHints; kept?: Set<number>; note?: string }) {
  return (
    <div className="hints" role="group" aria-label="Chord tones and scales">
      <Column label="Now" hint={hints.now} kept={kept} />
      {hints.next ? <Column label={nextLabel(hints.nextWhen)} hint={hints.next} kept={kept} note={note} /> : <div className="hint-column" />}
    </div>
  );
}
