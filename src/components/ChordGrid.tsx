import { memo, useEffect, useMemo, useRef, type CSSProperties, type RefObject } from "react";
import { BEAT, barTokens, displayParts, parseBar, parseChord, tokenBeats, transposeSymbol } from "../chart/chords";
import { chordScale } from "../chart/scales";
import type { Chart, Section } from "../chart/types";
import { guideLabel, slotKey, type GuideLabel, type GuideTone } from "../engine/guide";
import { chartBars, sameRef, type BarRef, type ChartBar } from "../engine/timeline";
import { barName, sectionName, shownNumber } from "../pages/format";
import { STYLES } from "../styles";
import { followPlayhead, neighbourRow, tabStop, useBarPress, useFocusFollow } from "./barPress";

interface Props {
  chart: Chart;
  /** Semitones to print the chart in (key plus instrument). */
  shift: number;
  /** Pitch class of the printed key, for spelling. */
  keyPc: number;
  active: BarRef | null;
  /** The beat sounding in the active bar (from 0), to mark which of its chords is playing; null when not playing. */
  activeBeat?: number | null;
  /** The bar the band will start from when paused. */
  cued: BarRef | null;
  showScales: boolean;
  /** Keep the bars, numbers and beat marks but not the chord symbols (the layout stays the same). */
  hideChords?: boolean;
  loopSection: number | null;
  /** The bars of a looped run, when one is set. */
  loopRange: BarRef[];
  onBar: (ref: BarRef) => void;
  /** Loop from the bar last clicked to this one (Shift-click, or press and hold on touch). */
  onRange: (ref: BarRef) => void;
  onSection: (section: number) => void;
  /** Print each section's style under its letter: the tune plays in its own style, and its sections in more than one. */
  sectionStyles?: boolean;
  /** The guide-tone line (`chartGuide`), printed under each chord; null when off. */
  guide?: Map<string, GuideTone> | null;
}

/** The longest word a section name can have and still fit in the gutter beside the first barline ("Ending", "Tag ×2"); on a phone's narrower gutter, `PHONE_GUTTER_WORD` ("Coda"). */
const GUTTER_WORD = 6;
const PHONE_GUTTER_WORD = 4;

/** A style's name as printed under a rehearsal letter: "latin", "swing". */
const styleName = (id: string) => (STYLES[id]?.name ?? id).toLowerCase();

function ChordSymbol({ symbol, next, showScale, keyPc, sounding, style, guide }: { symbol: string; /** The chord after it, which can choose the scale. */ next: string | null; showScale: boolean; keyPc: number; sounding: boolean; style?: CSSProperties; guide?: GuideLabel | null }) {
  const { root, quality, bass } = displayParts(symbol);
  const scale = showScale ? chordScale(parseChord(symbol), symbol.match(/^[A-G][#b]?/)![0], keyPc, next ? parseChord(next) : null) : null;
  return (
    <span className={sounding ? "chord sounding" : "chord"} style={style}>
      <span className="chord-name">
        <span className="chord-root">{root}</span>
        {quality && <span className="chord-quality">{quality}</span>}
        {bass && <span className="chord-bass">/{bass}</span>}
      </span>
      {/* Lower case, as the readout and chord panel name it ("G dorian"). */}
      {scale && <span className="chord-scale">{scale.name.toLowerCase()}</span>}
      {guide && (
        <span className="chord-guide">
          {guide.name}
          <span className="guide-role">{guide.role}</span>
        </span>
      )}
    </span>
  );
}

export function ChordGrid({ chart, shift, keyPc, active, activeBeat = null, cued, showScales, hideChords = false, loopSection, loopRange, onBar, onRange, onSection, sectionStyles = false, guide = null }: Props) {
  const press = useBarPress(onBar, onRange);
  const introBars = chart.intro?.bars.length ?? 0;
  const numbers = useMemo(() => new Map(chartBars(chart).map((b) => [`${b.ref.part}${b.ref.section}.${b.ref.bar}`, b])), [chart]);
  const activeEl = useRef<HTMLButtonElement | null>(null);

  const grid = useRef<HTMLDivElement>(null);

  useEffect(() => {
    followPlayhead(activeEl.current);
  }, [active, cued]);

  // Focus follows the current bar after Left or Right moves it (those keys are handled once, on the page).
  const follow = useFocusFollow(grid, () => activeEl.current, `${active?.part}${active?.section}.${active?.bar}/${cued?.part}${cued?.section}.${cued?.bar}`);

  // Up and Down move focus by a row; the playhead stays where it is.
  const rowKeys = (e: React.KeyboardEvent) => {
    if ((e.key !== "ArrowUp" && e.key !== "ArrowDown") || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
    const from = (e.target as HTMLElement).closest<HTMLElement>(".bar");
    const rows = Array.from(grid.current?.querySelectorAll<HTMLElement>(".row") ?? []);
    const row = rows.findIndex((r) => r.contains(from));
    if (!from || row < 0) return;
    const bars = (r: HTMLElement) => Array.from(r.querySelectorAll<HTMLElement>(".bar"));
    const to = neighbourRow(rows.map((r) => bars(r).length), row, bars(rows[row]).indexOf(from), e.key === "ArrowDown" ? 1 : -1);
    e.preventDefault();
    if (to) bars(rows[to.row])[to.col]?.focus();
  };

  const sections = useMemo(
    (): { part: BarRef["part"]; index: number; section: Section }[] => [
      ...(chart.intro ? [{ part: "intro" as const, index: 0, section: chart.intro }] : []),
      ...chart.form.map((section, index) => ({ part: "form" as const, index, section })),
      ...(chart.ending ?? []).map((section, index) => ({ part: "ending" as const, index, section })),
    ],
    [chart],
  );

  // Each chord's next one in the chart's order (a repeat bar holds the chord before it), for its scale.
  const nextChord = useMemo(() => {
    const next = new Map<string, string>();
    if (!showScales) return next;
    let last: string | null = null;
    for (const { part, index, section } of sections)
      section.bars.forEach((text, bar) => {
        parseBar(text, chart.beatsPerBar).chords.forEach((c, k) => {
          if (last) next.set(last, c.symbol);
          last = `${part}${index}.${bar}:${k}`;
        });
      });
    return next;
  }, [sections, chart.beatsPerBar, showScales]);

  // One Tab stop for all the bars (the current, cued or first bar), and one for the section letters.
  /** The style a form section plays in the solo choruses when it differs from its own (the chart's `soloStyle`). */
  const soloStyleOf = (section: Section) => {
    const solo = chart.soloStyle;
    const plays = section.play === undefined || section.play === "solos";
    return solo && plays && chart.form.includes(section) && solo !== (section.style ?? chart.style) ? solo : null;
  };
  const allBars = useMemo((): BarRef[] => sections.flatMap(({ part, index, section }) => section.bars.map((_, bar) => ({ part, section: index, bar }))), [sections]);
  const inRange = new Set(loopRange.map((r) => `${r.part}${r.section}.${r.bar}`));
  const stop = allBars[tabStop(allBars, active, cued, sameRef)];

  return (
    <div className={`grid${hideChords ? " chords-hidden" : ""}`} ref={grid} onKeyDown={rowKeys} {...follow}>
      {sections.map(({ part, index, section }) => {
        const rows: string[][] = [];
        for (let i = 0; i < section.bars.length; i += 4) rows.push(section.bars.slice(i, i + 4));
        // Full lines that repeat the line before them exactly (a vamp) print once, marked "×3", as a chart writes a
        // repeat. Each bar then stands for its bar in every one of those lines. Not with guide tones, which can differ
        // from line to line.
        const shown: { r: number; times: number }[] = [];
        rows.forEach((row, r) => {
          const last = shown.at(-1);
          const same = !guide && last && row.length === 4 && rows[last.r].length === 4 && row.every((t, i) => t === rows[last.r][i]);
          if (same) last.times++;
          else shown.push({ r, times: 1 });
        });
        const looping = part === "form" && loopSection === index;
        const name = part === "form" ? section.label : sectionName(section.label);
        const label = section.repeat && section.repeat > 1 ? `${name} ×${section.repeat}` : name;
        const tag =
          part === "form" ? (
            <button
              type="button"
              className="section-label"
              aria-pressed={looping}
              aria-label={`${looping ? "Stop looping" : "Loop"} section ${section.label}`}
              onClick={() => onSection(index)}
            >
              {label}
            </button>
          ) : (
            <span className="section-label static">{label}</span>
          );
        // A name with a word too long for the gutter ("Interlude") is printed above the section, as the Real Book does;
        // on a phone a shorter word already is ("Break"). The stylesheet shows one of the two places.
        const longest = Math.max(...label.split(/\s+/).map((word) => word.length));
        const above = longest > GUTTER_WORD;
        const aboveOnPhone = !above && longest > PHONE_GUTTER_WORD;
        return (
          <section className={`section part-${part}${looping ? " looping" : ""}${aboveOnPhone ? " heading-on-phone" : ""}`} key={`${part}${index}`}>
            {(above || aboveOnPhone) && <div className="section-heading">{tag}</div>}
            {shown.map(({ r, times }) => {
              const row = rows[r];
              const refsOf = (i: number): BarRef[] => Array.from({ length: times }, (_, j) => ({ part, section: index, bar: (r + j) * 4 + i }));
              const pass = times > 1 ? Array.from({ length: times }, (_, j) => j).find((j) => row.some((_, i) => sameRef(active, { part, section: index, bar: (r + j) * 4 + i }))) : undefined;
              return (
              <div className="row" key={r}>
                <div className="gutter">
                  {r === 0 && !above && <span className="gutter-label">{tag}</span>}
                  {r === 0 && section.play && <span className="section-role">{section.play === "head" ? "head" : section.play === "first" ? "first head" : section.play === "last" ? "last head" : "solos"}</span>}
                  {r === 0 && section.break && <span className="section-role">break</span>}
                  {r === 0 && sectionStyles && !section.break && <span className="section-role">{styleName(section.style ?? chart.style)}</span>}
                  {r === 0 && sectionStyles && soloStyleOf(section) && <span className="section-role">{styleName(soloStyleOf(section)!)} solos</span>}
                  {times > 1 && (
                    <span className="row-repeat" aria-label={pass !== undefined ? `Line played ${times} times, now time ${pass + 1}` : `Line played ${times} times`}>
                      {pass !== undefined ? `${pass + 1} of ${times}` : `×${times}`}
                    </span>
                  )}
                </div>
                {row.map((text, i) => {
                  const bar = r * 4 + i;
                  const refs = refsOf(i);
                  const isActive = refs.some((x) => sameRef(active, x));
                  return (
                    <BarCell
                      key={bar}
                      text={text}
                      part={part}
                      section={index}
                      bar={bar}
                      first={i === 0}
                      sectionEnd={refs.some((x) => x.bar === section.bars.length - 1)}
                      beatsPerBar={chart.beatsPerBar}
                      shift={shift}
                      keyPc={keyPc}
                      showScales={showScales}
                      hideChords={hideChords}
                      active={isActive}
                      cued={!isActive && refs.some((x) => sameRef(cued, x))}
                      inRange={refs.some((x) => inRange.has(`${x.part}${x.section}.${x.bar}`))}
                      activeBeat={isActive ? activeBeat : null}
                      tabbable={refs.some((x) => sameRef(stop, x))}
                      numbered={numbers.get(`${part}${index}.${bar}`)!}
                      introBars={introBars}
                      nextChord={nextChord}
                      guide={guide}
                      press={press}
                      activeEl={activeEl}
                    />
                  );
                })}
              </div>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}

interface BarCellProps {
  text: string;
  part: BarRef["part"];
  section: number;
  bar: number;
  /** The first bar of its row, which carries the bar number. */
  first: boolean;
  sectionEnd: boolean;
  beatsPerBar: number;
  shift: number;
  keyPc: number;
  showScales: boolean;
  hideChords: boolean;
  active: boolean;
  cued: boolean;
  inRange: boolean;
  /** The beat sounding, in the active bar only (so the other bars don't redraw every beat). */
  activeBeat: number | null;
  tabbable: boolean;
  numbered: ChartBar;
  introBars: number;
  nextChord: Map<string, string>;
  guide: Map<string, GuideTone> | null;
  press: (ref: BarRef) => object;
  activeEl: RefObject<HTMLButtonElement | null>;
}

/**
 * One bar of the grid. Memoized: while the band plays, only the bar that's sounding (and the one it leaves)
 * draws again on each beat, not the whole chart.
 */
const BarCell = memo(function BarCell(p: BarCellProps) {
  const { text, part, section, bar, beatsPerBar, shift, keyPc, active, cued, activeBeat } = p;
  const parsed = parseBar(text, beatsPerBar);
  const tokens = barTokens(text);
  // A bar in its own meter ("2/4 G7") is that many beats long, and says so.
  const length = parsed.beats ?? beatsPerBar;
  const starts = tokenBeats(tokens.length, length);
  // Tokens that don't fall on beats (three in a 4/4 bar) share the bar evenly instead.
  const offBeat = starts.some((b) => !Number.isInteger(b));
  const columns = offBeat ? tokens.length : length;
  // Chords that fall on beats sit at their beats on a grid, which shows the beats by place, so their slashes aren't
  // drawn: a slash between two chords ("E♭7 / D7") read as a slash chord. Off the beats, the bar shares its width.
  const onBeats = tokens.length > 1 && !offBeat;
  /** The beat the next chord after token k starts on (the bar's end when none): a chord spans its held beats. */
  const nextChordBeat = (k: number) => {
    for (let j = k + 1; j < tokens.length; j++) if (tokens[j] !== BEAT) return starts[j];
    return columns;
  };
  const number = shownNumber(p.numbered, p.introBars);
  // In a bar of two or more chords, the one sounding now (the last that starts at or before the beat).
  let sounding = -1;
  if (active && activeBeat !== null && parsed.chords.length > 1) parsed.chords.forEach((c, k) => c.beat <= activeBeat + 1e-6 && (sounding = k));
  let chordIndex = -1;
  const ref: BarRef = { part, section, bar };
  const guideNames = p.guide ? parsed.chords.flatMap((c, k) => { const t = p.guide!.get(slotKey(ref, k)); return t ? [guideLabel(transposeSymbol(c.symbol, shift, keyPc), t).name] : []; }) : [];
  return (
    <button
      type="button"
      ref={active || cued ? p.activeEl : undefined}
      tabIndex={p.tabbable ? 0 : -1}
      aria-current={active || cued ? "true" : undefined}
      className={`bar${active ? " active" : ""}${cued ? " cued" : ""}${p.inRange ? " in-range" : ""}${tokens.length > 1 ? " split" : ""}${onBeats ? " beats" : ""}${p.sectionEnd ? " section-end" : ""}`}
      style={{ "--beats": columns } as CSSProperties}
      {...p.press(ref)}
      aria-label={`${barName(p.numbered, p.introBars)}${parsed.beats !== undefined ? `, ${parsed.beats}/4` : ""}${p.hideChords ? "" : `: ${parsed.repeat ? "same chord" : parsed.chords.map((c) => c.symbol).join(", ")}${guideNames.length ? `, guide ${guideNames.length > 1 ? "tones" : "tone"} ${guideNames.join(", ")}` : ""}`}. Play from here.`}
    >
      {p.first && number !== null && <span className="bar-number">{number}</span>}
      {parsed.beats !== undefined && <span className="bar-meter">{parsed.beats}/4</span>}
      {parsed.repeat ? (
        <svg className="simile" viewBox="0 0 24 24" aria-hidden="true">
          <line x1="5" y1="20" x2="19" y2="4" />
          <circle cx="7" cy="7" r="2" />
          <circle cx="17" cy="17" r="2" />
        </svg>
      ) : (
        // Chords in order, with a slash for each beat that holds the chord before it.
        tokens.map((token, k) => {
          // Each chord or slash sits at its beat, as a printed chart spaces them.
          const place = onBeats ? { gridColumn: `${starts[k] + 1} / ${nextChordBeat(k) + 1}` } : undefined;
          if (token === BEAT && onBeats) return null;
          if (token === BEAT)
            return (
              <span key={k} className="beat-slash" aria-hidden="true" style={place}>
                /
              </span>
            );
          const c = ++chordIndex;
          const next = p.nextChord.get(`${part}${section}.${bar}:${c}`);
          const symbol = transposeSymbol(token, shift, keyPc);
          const tone = p.guide?.get(slotKey(ref, c));
          return (
            <ChordSymbol
              key={k}
              style={place}
              guide={tone ? guideLabel(symbol, tone) : null}
              symbol={symbol}
              next={next ? transposeSymbol(next, shift, keyPc) : null}
              showScale={p.showScales}
              keyPc={keyPc}
              sounding={c === sounding}
            />
          );
        })
      )}
    </button>
  );
});
