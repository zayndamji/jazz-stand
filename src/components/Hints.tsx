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
export const KEY_W = 16;
export const KEY_H = 52;
const BLACK_W = 10;
const BLACK_H = 32;
/** The drawing's width: seven white keys and the outer line. */
export const KEYS_W = KEY_W * 7 + 1;

/** Where a pitch class's key is across the octave, at its middle. */
export function keyX(pc: number): number {
  const white = WHITE.indexOf(pc);
  if (white >= 0) return white * KEY_W + KEY_W / 2 + 0.5;
  return BLACK.find(([p]) => p === pc)![1] * KEY_W + 0.5;
}

/**
 * One octave from C as keys lit like a piano's: the chord's keys filled in the accent colour, the rest of its scale
 * tinted, the others plain. With `names`, each chord key carries its note's name. Drawn at `y` inside an SVG.
 */
export function KeyRow({ hint, scale: withScale = true, names = false, y = 0 }: { hint: ChordHint; scale?: boolean; names?: boolean; y?: number }) {
  const tone = new Map(hint.tones.map((t) => [t.pc, t.name]));
  const scale = new Set(withScale ? hint.scale.pcs : []);
  const fill = (pc: number, black: boolean) => (tone.has(pc) ? "key-on" : scale.has(pc) ? "key-in-scale" : black ? "key-black" : "key-white");
  const label = (pc: number, x: number, ly: number, size: number) =>
    names && tone.has(pc) ? (
      <text x={x} y={ly} className="key-name" fontSize={size} textAnchor="middle">
        {tone.get(pc)}
      </text>
    ) : null;
  return (
    <g transform={`translate(0 ${y})`}>
      {WHITE.map((pc, i) => (
        <g key={pc}>
          <rect x={i * KEY_W + 0.5} y={0.5} width={KEY_W} height={KEY_H} className={`key ${fill(pc, false)}`} />
          {label(pc, i * KEY_W + KEY_W / 2 + 0.5, KEY_H - 6, 7)}
        </g>
      ))}
      {BLACK.map(([pc, after]) => (
        <g key={pc}>
          <rect x={after * KEY_W - BLACK_W / 2 + 0.5} y={0.5} width={BLACK_W} height={BLACK_H} className={`key black ${fill(pc, true)}`} />
          {label(pc, after * KEY_W + 0.5, BLACK_H - 5, 5.2)}
        </g>
      ))}
    </g>
  );
}

/** One octave, lit for a chord (see `KeyRow`). */
export function Keyboard({ hint, scale = true, names = false, className = "hint-keyboard" }: { hint: ChordHint; scale?: boolean; names?: boolean; className?: string }) {
  return (
    <svg className={className} viewBox={`0 0 ${KEYS_W} ${KEY_H + 1}`} aria-hidden="true">
      <KeyRow hint={hint} scale={scale} names={names} />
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

function Column({ label, hint }: { label: string; hint: ChordHint }) {
  const name = scaleName(hint);
  return (
    <div className="hint-column">
      <div className="hint-head">
        <span className="hint-label">{label}</span>
        <ChordName hint={hint} />
        <span className="hint-scale" aria-hidden="true">
          {name}
        </span>
      </div>
      <Keyboard hint={hint} />
      <span className="sr-only">
        {hint.symbol}: chord tones {hint.tones.map((t) => t.name).join(" ")}; {name}, {hint.scale.notes.join(" ")}
      </span>
    </div>
  );
}

/** The chord sounding and the next one on a keyboard each, with the scale that fits, above the player bar. */
export function Hints({ hints }: { hints: BarHints }) {
  return (
    <div className="hints" role="group" aria-label="Chord tones and scales">
      <Column label="Now" hint={hints.now} />
      {hints.next ? <Column label={nextLabel(hints.nextWhen)} hint={hints.next} /> : <div className="hint-column" />}
    </div>
  );
}
