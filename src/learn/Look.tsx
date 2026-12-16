import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { OpenSheetMusicDisplay } from "opensheetmusicdisplay";
import { playSound } from "./ear";
import { CIRCLE, circleSound, type KeyMark, type LookCard, type Visual } from "./lookCards";
import { METERS, type Sound } from "./topics";
import { Staff } from "./Staff";

const play = (sound: Sound | undefined) => sound && void playSound(sound).catch(() => {});
/** A key's note: a C with as many half steps up as it takes (only its sound is used). */
const playMidi = (midi: number) => play({ steps: [[{ letter: 0, acc: midi - 60, octave: 4 }]], pace: 0.7 });

/** The white keys of an octave from C. */
const WHITE = [0, 2, 4, 5, 7, 9, 11];
const W = 22;
const H = 70;
const BW = 14;
const BH = 44;

/** A keyboard from the C at or under the lowest lit key to at least the B over it, wider if a lit key needs it. Keys play when clicked. */
export function Keys({ marks, small = false, span }: { marks: Record<number, KeyMark>; small?: boolean; /** Keys the range must hold, for keyboards drawn side by side alike. */ span?: number[] }) {
  const lit = span ?? Object.keys(marks).map(Number);
  const from = Math.floor(Math.min(...lit) / 12) * 12;
  const highest = Math.max(...lit, from + 11);
  const to = WHITE.includes(highest % 12) ? highest : highest + 1;
  const whites: number[] = [];
  const blacks: number[] = [];
  for (let m = from; m <= to; m++) (WHITE.includes(m % 12) ? whites : blacks).push(m);
  const xOfWhite = (m: number) => whites.indexOf(m) * W;
  // A black key straddles the line after the white key under it.
  const xOfBlack = (m: number) => xOfWhite(m - 1) + W - BW / 2;
  const cls = (m: number, white: boolean) => `look-key ${white ? "white" : "black"}${marks[m] ? ` ${marks[m].tone}` : ""}`;
  const label = (m: number, x: number, y: number) => {
    const text = marks[m]?.label;
    if (!text) return null;
    // Two names (C♯ D♭) stack, the first over the second.
    const parts = text.split(" ");
    return parts.map((p, i) => (
      <text key={i} x={x} y={y - (parts.length - 1 - i) * 11} textAnchor="middle" className={`look-name ${marks[m].tone}`}>
        {p}
      </text>
    ));
  };
  return (
    <svg className={small ? "look-keys small" : "look-keys"} viewBox={`0 0 ${whites.length * W + 2} ${H + 2}`} aria-hidden="true">
      {whites.map((m) => (
        <g key={m} onClick={(e) => (e.stopPropagation(), playMidi(m))}>
          <rect x={xOfWhite(m) + 1} y={1} width={W} height={H} rx={2.5} className={cls(m, true)} />
          {label(m, xOfWhite(m) + 1 + W / 2, H - 8)}
        </g>
      ))}
      {blacks.map((m) => {
        const x = xOfBlack(m) + 1;
        return (
          <g key={m} onClick={(e) => (e.stopPropagation(), playMidi(m))}>
            <rect x={x} y={1} width={BW} height={BH} rx={2} className={cls(m, false)} />
            {label(m, x + BW / 2, BH - 6)}
          </g>
        );
      })}
    </svg>
  );
}

/** A bar's beats as dots: the downbeat largest, the other beats middling, the notes between them small, grouped by beat. */
function Beats({ meter }: { meter: string }) {
  const m = METERS[meter];
  const pulses = m.compound ? m.beats / 3 : m.beats;
  const split = m.compound ? 3 : 2;
  const gap = 14;
  const beatW = split * 16 + gap;
  return (
    <svg className="look-beats" viewBox={`0 0 ${pulses * beatW} 36`} aria-hidden="true">
      {Array.from({ length: pulses }, (_, p) =>
        Array.from({ length: split }, (_, k) => {
          const r = p === 0 && k === 0 ? 9 : k === 0 ? 6 : 3;
          return <circle key={`${p}-${k}`} cx={p * beatW + k * 16 + 10} cy={18} r={r} className={k === 0 ? "beat" : "between"} />;
        }),
      )}
    </svg>
  );
}

/** The circle of fifths: majors outside, relative minors inside, each signature's count by it. A key clicked plays its scale and shows its signature. */
function Circle() {
  const [picked, setPicked] = useState(0);
  const r1 = 118;
  const r2 = 82;
  const r3 = 148;
  const at = (i: number, r: number) => {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    return { x: 170 + r * Math.cos(a), y: 170 + r * Math.sin(a) };
  };
  return (
    <div className="look-circle">
      <svg viewBox="0 0 340 340" role="group" aria-label="Circle of fifths">
        <circle cx={170} cy={170} r={100} className="ring" />
        {CIRCLE.map((k, i) => {
          const o = at(i, r1);
          const n = at(i, r2);
          const c = at(i, r3);
          const on = k.fifths === picked;
          return (
            <g
              key={k.fifths}
              className={on ? "circle-key on" : "circle-key"}
              role="button"
              tabIndex={0}
              aria-pressed={on}
              aria-label={`${k.major}, ${k.minor}, ${k.count || "no sharps or flats"}`}
              onClick={() => {
                setPicked(k.fifths);
                play(circleSound(k.fifths));
              }}
              onKeyDown={(e) => {
                if (e.key !== "Enter" && e.key !== " ") return;
                e.preventDefault();
                setPicked(k.fifths);
                play(circleSound(k.fifths));
              }}
            >
              <circle cx={o.x} cy={o.y} r={20} className="spot" />
              <text x={o.x} y={o.y + (k.major.includes(" / ") ? 0 : 5)} textAnchor="middle" className="major">
                {k.major.split(" / ")[0]}
              </text>
              {k.major.includes(" / ") && (
                <text x={o.x} y={o.y + 12} textAnchor="middle" className="twin">
                  {k.major.split(" / ")[1]}
                </text>
              )}
              <text x={n.x} y={n.y + 4} textAnchor="middle" className="minor">
                {k.minor.split(" / ")[0]}
              </text>
              <text x={c.x} y={c.y + 4} textAnchor="middle" className="count">
                {k.count}
              </text>
            </g>
          );
        })}
      </svg>
      <Staff spec={{ notes: [], together: false, clef: "treble", fifths: picked }} />
    </div>
  );
}

/** A staff with a name or count under each note, drawn once. */
function Labelled({ xml }: { xml: string }) {
  const host = useRef<HTMLDivElement>(null);
  const osmd = useRef<OpenSheetMusicDisplay | null>(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const el = host.current;
      if (!el) return;
      try {
        const { OpenSheetMusicDisplay } = await import("opensheetmusicdisplay");
        if (cancelled) return;
        osmd.current ??= new OpenSheetMusicDisplay(el, {
          backend: "svg",
          autoResize: false,
          drawTitle: false,
          drawPartNames: false,
          drawMeasureNumbers: false,
          drawTimeSignatures: false,
          drawingParameters: "compact",
          defaultFontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
        });
        const o = osmd.current;
        o.EngravingRules.PageLeftMargin = 0.5;
        o.EngravingRules.PageRightMargin = 0.5;
        o.EngravingRules.PageTopMargin = 0;
        o.EngravingRules.PageBottomMargin = 0;
        o.EngravingRules.LyricsHeight = 2.4;
        await o.load(xml);
        if (cancelled) return;
        o.Zoom = 1.3;
        o.render();
      } catch (e) {
        console.error(e);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [xml]);
  return <div className="look-staff" ref={host} aria-hidden="true" />;
}

function Picture({ visual }: { visual: Visual }) {
  switch (visual.kind) {
    case "keys":
      return <Keys marks={visual.marks} />;
    case "chords":
      return (
        <div className="look-chords">
          {visual.chords.map((c, i) => (
            <figure key={i}>
              <Keys marks={c.marks} small span={visual.chords.flatMap((x) => Object.keys(x.marks).map(Number))} />
              <figcaption>{c.name}</figcaption>
            </figure>
          ))}
        </div>
      );
    case "beats":
      return <Beats meter={visual.meter} />;
    case "circle":
      return <Circle />;
    case "labelled":
      return <Labelled xml={visual.xml} />;
    case "grid":
      return (
        <div className="look-grid">
          {visual.bars.map((bar, i) => (
            <div key={i} className="look-bar">
              {bar.map((x, k) => (
                <span key={k} className="look-bar-chord">
                  <span className="look-numeral">{x.numeral}</span>
                  <span className="look-chord">{x.chord}</span>
                </span>
              ))}
            </div>
          ))}
        </div>
      );
  }
}

/** A topic's Look: a card a term, its name, its symbols and a picture; a click plays it. */
export function Look({ cards }: { cards: LookCard[] }) {
  return (
    <div className="look">
      {cards.map((c) => {
        const playable = !!c.sound;
        const onKey = (e: KeyboardEvent) => {
          if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
          e.preventDefault();
          play(c.sound);
        };
        return (
          <div
            key={c.id}
            className={`look-card${c.wide ? " wide" : ""}${playable ? " playable" : ""}`}
            role={playable ? "button" : undefined}
            tabIndex={playable ? 0 : undefined}
            aria-label={playable ? `${c.title}${c.detail ? `, ${c.detail}` : ""}` : undefined}
            onClick={playable ? () => play(c.sound) : undefined}
            onKeyDown={playable ? onKey : undefined}
          >
            <div className="look-head">
              <span className="look-title">{c.title}</span>
              {c.detail && <span className="look-detail">{c.detail}</span>}
            </div>
            <Picture visual={c.visual} />
          </div>
        );
      })}
    </div>
  );
}
