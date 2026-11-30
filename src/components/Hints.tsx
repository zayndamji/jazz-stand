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
 * shapes read at a glance.
 */
function Keyboard({ hint }: { hint: ChordHint }) {
  const tones = new Set(hint.tones.map((t) => t.pc));
  const scale = new Set(hint.scale.pcs);
  const root = hint.tones[0]?.pc;
  const mark = (pc: number, x: number, y: number, black: boolean) => {
    const on = black ? " on-black" : "";
    if (tones.has(pc))
      return (
        <>
          {pc === root && <circle cx={x} cy={y} r={6.6} className={`key-root${on}`} />}
          <circle cx={x} cy={y} r={4.4} className={`key-tone${on}`} />
        </>
      );
    return scale.has(pc) ? <circle cx={x} cy={y} r={3.4} className={`key-scale${on}`} /> : null;
  };
  return (
    <svg className="hint-keyboard" viewBox={`0 0 ${KEY_W * 7 + 1} ${KEY_H + 1}`} aria-hidden="true">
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

function Column({ label, hint }: { label: string; hint: ChordHint }) {
  const { root, quality, bass } = hint.parts;
  const scaleName = `${root} ${hint.scale.name.toLowerCase()}`;
  return (
    <div className="hint-column">
      <div className="hint-head">
        <span className="hint-label">{label}</span>
        <span className="hint-chord" aria-hidden="true">
          <span className="chord-root">{root}</span>
          {quality && <span className="chord-quality">{quality}</span>}
          {bass && <span className="chord-bass">/{bass}</span>}
        </span>
        <span className="hint-scale" aria-hidden="true">
          {scaleName}
        </span>
      </div>
      <Keyboard hint={hint} />
      <span className="sr-only">
        {hint.symbol}: chord tones {hint.tones.map((t) => t.name).join(" ")}; {scaleName}, {hint.scale.notes.join(" ")}
      </span>
    </div>
  );
}

/** The chord sounding and the next one on a keyboard each, with the scale that fits, above the player bar. */
export function Hints({ hints }: { hints: BarHints }) {
  const when = hints.nextWhen;
  const nextLabel = when === "next bar" ? "Next bar" : when?.startsWith("in ") ? `In ${when.slice(3)}` : `Next, ${when}`;
  return (
    <div className="hints" role="group" aria-label="Chord tones and scales">
      <Column label="Now" hint={hints.now} />
      {hints.next ? <Column label={nextLabel} hint={hints.next} /> : <div className="hint-column" />}
    </div>
  );
}
