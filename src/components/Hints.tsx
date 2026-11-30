import type { ChordHint } from "../chart/hints";

/** The white keys of one octave from C, and each black key with the white key it sits after. */
const WHITE = [0, 2, 4, 5, 7, 9, 11];
const BLACK: [pc: number, after: number][] = [
  [1, 1],
  [3, 2],
  [6, 4],
  [8, 5],
  [10, 6],
];
const KEY_W = 20;
const KEY_H = 52;
const BLACK_W = 13;
const BLACK_H = 32;

/**
 * One octave from C, drawn softly: the chord's keys tinted with their names in the accent colour, the rest of its
 * scale named in grey on plain keys, the others blank. It reads as the learn page's note rows do, as keys.
 */
export function Keyboard({ hint, scale: withScale = true, className = "hint-keyboard" }: { hint: ChordHint; scale?: boolean; className?: string }) {
  const tone = new Map(hint.tones.map((t) => [t.pc, t.name]));
  const scale = new Map(withScale ? hint.scale.pcs.map((pc, i) => [pc, hint.scale.notes[i]]) : []);
  const key = (pc: number) => (tone.has(pc) ? "on" : scale.has(pc) ? "in-scale" : "off");
  const name = (pc: number, x: number, y: number, size: number) => {
    const text = tone.get(pc) ?? scale.get(pc);
    return text ? (
      <text x={x} y={y} fontSize={size} textAnchor="middle" className={`key-name ${key(pc)}`}>
        {text}
      </text>
    ) : null;
  };
  return (
    <svg className={className} viewBox={`0 0 ${KEY_W * 7 + 2} ${KEY_H + 2}`} aria-hidden="true">
      {WHITE.map((pc, i) => (
        <g key={pc}>
          <rect x={i * KEY_W + 1} y={1} width={KEY_W} height={KEY_H} rx={2} className={`key white ${key(pc)}`} />
          {name(pc, i * KEY_W + 1 + KEY_W / 2, KEY_H - 6, 8)}
        </g>
      ))}
      {BLACK.map(([pc, after]) => (
        <g key={pc}>
          <rect x={after * KEY_W + 1 - BLACK_W / 2} y={1} width={BLACK_W} height={BLACK_H} rx={1.5} className={`key black ${key(pc)}`} />
          {name(pc, after * KEY_W + 1, BLACK_H - 5, 6.5)}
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

/** "Next bar", "In 2 bars", "Beat 3": when the next chord comes, short enough for the label beside it. */
export function nextLabel(when: string | null) {
  if (!when) return "";
  return when === "next bar" ? "Next bar" : when.startsWith("in ") ? `In ${when.slice(3)}` : when.charAt(0).toUpperCase() + when.slice(1);
}
