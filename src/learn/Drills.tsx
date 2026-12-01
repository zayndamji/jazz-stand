import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { displayParts } from "../chart/chords";
import { scaleName } from "../components/Hints";
import { sameRef, type BarRange, type BarRef } from "../engine/timeline";
import { barName, barsLabel } from "../pages/format";
import { readStored, store } from "../pages/storage";
import { drillById, drillsFor, type DrillDef, type DrillId } from "./drillDefs";
import {
  chordFamily,
  chordItems,
  chordQuestion,
  drillRuns,
  FAMILY_NAMES,
  isRightStart,
  nextQuestion,
  phrases,
  scaleItems,
  whereQuestion,
  type ChordQuestion,
  type Family,
  type NextQuestion,
  type WhereQuestion,
} from "./questions";
import { forgetLevel, isLearned, readProgress, recordAnswer, recordRun, type Progress } from "./progress";
import type { LearnView, Session } from "./session";

/** A chord symbol in text as the chart prints it: "B♭Δ7", "F♯m7♭5". */
function chordText(symbol: string) {
  const { root, quality, bass } = displayParts(symbol);
  return root + quality + (bass ? `/${bass}` : "");
}

/** A chord symbol drawn as the chart draws it, for the answer buttons. */
function ChordSymbol({ symbol }: { symbol: string }) {
  const { root, quality, bass } = displayParts(symbol);
  return (
    <span className="hint-chord" aria-label={chordText(symbol)}>
      <span className="chord-root">{root}</span>
      {quality && <span className="chord-quality">{quality}</span>}
      {bass && <span className="chord-bass">/{bass}</span>}
    </span>
  );
}

/** Whether the window is as narrow as the learn page's one-column layout (its side column above the music). */
function useNarrow() {
  const query = "(max-width: 1119px)";
  const [narrow, setNarrow] = useState(() => typeof matchMedia !== "undefined" && matchMedia(query).matches);
  useEffect(() => {
    if (typeof matchMedia === "undefined") return;
    const m = matchMedia(query);
    const on = () => setNarrow(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return narrow;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Bar names for sentences ("bar 9") and runs of bars ("Bars 9-12"), as the chart numbers them. */
function useBarWords(session: Session) {
  const introBars = session.chart.intro?.bars.length ?? 0;
  const find = (ref: BarRef) => session.bars.find((x) => sameRef(x.ref, ref));
  return {
    bar: (ref: BarRef) => {
      const b = find(ref);
      const name = b ? barName(b, introBars) : "";
      return name.charAt(0).toLowerCase() + name.slice(1);
    },
    range: (r: BarRange) => {
      const from = find(r.from);
      const to = find(r.to);
      return from && to ? barsLabel(from, to, introBars) : "";
    },
  };
}

/** Stop the band and give the page back its own view when a drill closes. */
function useCleanup(session: Session) {
  const s = useRef(session);
  s.current = session;
  useEffect(
    () => () => {
      s.current.stop();
      s.current.setView(null);
    },
    [],
  );
  return s;
}

/** One thing an item drill goes through: a scale, a chord or a phrase, and the bars the band holds it in. */
interface Entry {
  key: string;
  label: string;
  detail: string;
  range: BarRange;
  pin?: { symbol: string; next: string | null };
}

type Mode = "listen" | "echo" | "alone";
const MODES: { id: Mode; name: string }[] = [
  { id: "listen", name: "Listen" },
  { id: "echo", name: "Echo" },
  { id: "alone", name: "Alone" },
];

/** The scales, chords or phrases of the tune as a list to work down, one held by the band at a time. */
function ItemDrill({ session, def, progress, onChange }: { session: Session; def: DrillDef; progress: Progress; onChange: () => void }) {
  const { chart } = session;
  const s = useCleanup(session);
  const words = useBarWords(session);
  const [size, setSize] = useState(2);
  // Spelled as the page prints them (Transpose, Instrument), so worked out each render: a few dozen chords at most.
  const entries: Entry[] = (() => {
    if (def.id === "scales")
      return scaleItems(chart).map((it) => ({
        key: it.key,
        label: scaleName(session.hintFor(it.symbol, it.next)),
        detail: `over ${chordText(session.spell(it.symbol))}`,
        range: { from: it.bar, to: it.bar },
        pin: { symbol: it.symbol, next: it.next },
      }));
    if (def.id === "chords")
      return chordItems(chart).map((it) => ({
        key: it.key,
        label: chordText(session.spell(it.symbol)),
        detail: words.bar(it.bar),
        range: { from: it.bar, to: it.bar },
        pin: { symbol: it.symbol, next: it.next },
      }));
    return phrases(chart, size).map((r) => {
      const label = words.range(r);
      return { key: `${size}:${label}`, label, detail: "", range: r };
    });
  })();
  const learned = (key: string) => isLearned(progress, chart.id, def.id, key);
  const [selected, setSelected] = useState<string | null>(null);
  const entry = entries.find((e) => e.key === selected) ?? entries.find((e) => !learned(e.key)) ?? entries[0];
  const [hide, setHide] = useState(false);
  const [mode, setMode] = useState<Mode>("listen");
  const playing = session.status !== "idle";

  // Echo: the soloist plays the odd passes of the loop, you the even ones.
  const yours = def.id === "phrases" && mode === "echo" && session.pass !== null && session.pass % 2 === 0;
  const view: LearnView =
    def.id === "phrases"
      ? { melody: "every", mute: mode === "alone" || yours ? ["melody"] : [] }
      : { melody: "off", pin: entry?.pin, panel: hide ? "hidden" : def.id === "scales" ? "full" : "tones" };
  const viewKey = JSON.stringify({ ...view, at: entry?.key });
  useEffect(() => {
    s.current.setView(view);
  }, [viewKey]);
  // The chosen item is shown looped on the chart, so Space plays it too; while playing the band moves to it.
  useEffect(() => {
    if (!entry) return;
    if (s.current.status !== "idle") s.current.play({ range: entry.range });
    else s.current.showLoop({ range: entry.range });
  }, [entry?.key]);

  if (!entry) return <p className="drill-task">This tune has nothing for this drill.</p>;
  const done = entries.filter((e) => learned(e.key)).length;

  const choose = (key: string) => setSelected(key);
  const play = () => {
    if (playing) {
      s.current.stop();
      s.current.showLoop({ range: entry.range });
    } else s.current.play({ range: entry.range });
  };
  const gotIt = () => {
    recordRun(chart.id, def.id, entry.key, true, session.tempo);
    onChange();
    const at = entries.indexOf(entry);
    const rest = [...entries.slice(at + 1), ...entries.slice(0, at)];
    const next = rest.find((e) => e.key !== entry.key && !learned(e.key));
    if (next) setSelected(next.key);
  };
  const notYet = () => {
    forgetLevel(chart.id, def.id, entry.key);
    onChange();
  };
  const kind = def.id === "scales" ? "scales" : def.id === "chords" ? "chords" : "phrases";

  return (
    <>
      {def.id === "phrases" && (
        <div className="segmented" role="group" aria-label="Phrase length">
          {[2, 4].map((n) => (
            <button key={n} type="button" aria-pressed={size === n} onClick={() => setSize(n)}>
              {n} bars
            </button>
          ))}
        </div>
      )}
      {def.id === "phrases" ? (
        <div className="segmented" role="group" aria-label="How you practise it">
          {MODES.map((m) => (
            <button key={m.id} type="button" aria-pressed={mode === m.id} onClick={() => setMode(m.id)}>
              {m.name}
            </button>
          ))}
        </div>
      ) : (
        <label className="check">
          <input type="checkbox" checked={hide} onChange={(e) => setHide(e.target.checked)} />
          Hide the notes
        </label>
      )}
      {def.id === "phrases" && mode === "echo" && playing && (
        <p className="drill-prompt" aria-live="polite">
          {session.pass === null ? " " : yours ? "Your turn" : `${chart.transcription?.soloist ?? "The soloist"} plays`}
        </p>
      )}
      <div className="drill-actions">
        <button type="button" className="primary" onClick={play}>
          {playing ? "Stop" : "Play"}
        </button>
        {learned(entry.key) ? (
          <span className="drill-done">
            Learned ·{" "}
            <button type="button" className="quiet" onClick={notYet}>
              not yet
            </button>
          </span>
        ) : (
          <button type="button" onClick={gotIt}>
            Got it
          </button>
        )}
      </div>
      <ol className="item-list">
        {entries.map((e) => (
          <li key={e.key}>
            <button type="button" className="item" aria-pressed={e.key === entry.key} onClick={() => choose(e.key)}>
              <span className="item-check" aria-label={learned(e.key) ? "Learned" : undefined}>
                {learned(e.key) ? "✓" : ""}
              </span>
              <span className="item-label">{e.label}</span>
              <span className="item-detail">{e.detail}</span>
            </button>
          </li>
        ))}
      </ol>
      <p className="drill-record">
        {done} of {entries.length} {kind} learned
      </p>
    </>
  );
}

type Question = { kind: "where"; q: WhereQuestion } | { kind: "name"; q: ChordQuestion } | { kind: "next"; q: NextQuestion };
const FAMILY_ORDER: Family[] = ["major", "minor", "dominant", "half", "diminished"];
const WHERE_BARS = 4;

/** A question the site asks and checks, one at a time, with the score of this sitting and of all of them. */
function QuestionDrill({ session, def, progress, onChange, dock }: { session: Session; def: DrillDef; progress: Progress; onChange: () => void; dock: HTMLElement | null }) {
  const narrow = useNarrow();
  const { chart } = session;
  const s = useCleanup(session);
  const words = useBarWords(session);
  const runs = useMemo(() => drillRuns(chart), [chart]);
  // Only the kinds of chord the tune has, so every choice could be right.
  const families = useMemo(() => FAMILY_ORDER.filter((f) => chordItems(chart).some((it) => chordFamily(it.symbol) === f)), [chart]);
  const [hideChords, setHideChords] = useState(false);
  const level = def.id === "where" ? (hideChords ? "hidden" : "shown") : "all";
  const [phase, setPhase] = useState<"idle" | "asking" | "answered">("idle");
  const [question, setQuestion] = useState<Question | null>(null);
  const [result, setResult] = useState<{ right: boolean; text: string } | null>(null);
  const [score, setScore] = useState({ right: 0, tries: 0 });
  const all = Object.values(progress[chart.id]?.drills[def.id] ?? {}).reduce((a, r) => ({ right: a.right + r.right, tries: a.tries + r.tries }), { right: 0, tries: 0 });

  if (def.id === "name" && families.length < 2)
    return <p className="drill-task">Every chord in this tune is {FAMILY_NAMES[families[0] ?? "dominant"].toLowerCase()}, so there is nothing to tell apart.</p>;

  const views: Record<string, LearnView> = {
    where: { hidePlace: true, melody: "off", hideChords },
    name: { hideChords: true, melody: "off", panel: "hidden" },
    next: { hideChords: true, panel: "hidden" },
  };

  const ask = () => {
    const last = question ? (question.kind === "next" ? question.q.at : question.q.range.from) : null;
    let next: Question | null = null;
    if (def.id === "where") {
      const q = whereQuestion(runs, WHERE_BARS, Math.random, last);
      if (q) next = { kind: "where", q };
    } else if (def.id === "name") {
      const q = chordQuestion(runs, families, Math.random, last);
      if (q) next = { kind: "name", q };
    } else {
      const q = nextQuestion(runs, "mixed", Math.random, last);
      if (q) next = { kind: "next", q };
    }
    setResult(null);
    if (!next) {
      setPhase("idle");
      setResult({ right: false, text: "This tune has no bars for this drill." });
      return;
    }
    setQuestion(next);
    setPhase("asking");
    const q = next;
    s.current.setView(q.kind === "where" ? { ...views.where, onBar: (ref) => answerWhere(q.q, ref) } : views[def.id]);
    s.current.play({ range: q.q.range });
    // On a narrow screen the side column sits above the music: bring the bars up to be picked, the question docked below.
    if (narrow && q.kind === "where") document.querySelector("main.view")?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };

  const finish = (right: boolean, text: string, show: BarRange) => {
    recordAnswer(chart.id, def.id, level, right);
    onChange();
    setScore((sc) => ({ right: sc.right + (right ? 1 : 0), tries: sc.tries + 1 }));
    setResult({ right, text });
    setPhase("answered");
    s.current.stop();
    // The answer on the chart: chords back, the bars looped, so Space plays them.
    s.current.setView({ melody: "off" });
    s.current.showLoop({ range: show });
  };

  const answerWhere = (q: WhereQuestion, ref: BarRef) => {
    const right = isRightStart(q, ref);
    const flat = runs.flat();
    const at = flat.findIndex((b) => sameRef(b.ref, ref));
    const end = flat[Math.min(flat.length - 1, at + q.length - 1)]?.ref ?? ref;
    // The same four bars can come more than once in a form: any of their starts is right, so the answer names them all.
    const others = (main: BarRef) => q.starts.filter((st) => !sameRef(st, main)).map(words.bar);
    const orList = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} or ${names.at(-1)}` : names[0]);
    const text = right
      ? `Right: ${words.bar(ref)}.${others(ref).length ? ` ${cap(orList(others(ref)))} has the same bars, so it counts too.` : ""}`
      : `Not quite: you picked ${words.bar(ref)}. They start at ${words.bar(q.range.from)}${others(q.range.from).length ? ` (or ${orList(others(q.range.from))}, the same bars)` : ""}.`;
    finish(right, text, right ? { from: ref, to: end } : q.range);
  };
  const answerName = (q: ChordQuestion, f: Family) => {
    const name = chordText(session.spell(q.symbol));
    const kind = FAMILY_NAMES[q.family].toLowerCase();
    finish(f === q.family, f === q.family ? `Right: ${name}, ${kind}.` : `Not quite: it's ${name}, ${kind}.`, q.range);
  };
  const answerNext = (q: NextQuestion, symbol: string) => {
    const name = chordText(session.spell(q.answer));
    finish(symbol === q.answer, symbol === q.answer ? `Right: ${name}.` : `Not quite: it's ${name}.`, { from: q.range.from, to: q.at });
  };

  const live: ReactNode = (
    <>
      {phase === "asking" && question?.kind === "where" && <p className="drill-prompt">Which bar do they start on?</p>}
      {phase === "asking" && question?.kind === "name" && (
        <div className="drill-choices" role="group" aria-label="What kind of chord?">
          {families.map((f) => (
            <button key={f} type="button" onClick={() => answerName(question.q, f)}>
              {FAMILY_NAMES[f]}
            </button>
          ))}
        </div>
      )}
      {phase === "asking" && question?.kind === "next" && (
        <div className="drill-choices" role="group" aria-label="Which chord comes next?">
          {question.q.choices.map((c) => (
            <button key={c} type="button" className="chord-choice" onClick={() => answerNext(question.q, c)}>
              <ChordSymbol symbol={session.spell(c)} />
            </button>
          ))}
        </div>
      )}
      <p className={`drill-result${result ? (result.right ? " right" : " wrong") : ""}`} aria-live="polite">
        {result?.text}
      </p>
      <div className="drill-actions">
        <button type="button" className="primary" onClick={ask}>
          {phase === "idle" ? "Start" : phase === "asking" ? "Skip" : "Next question"}
        </button>
        {phase === "answered" && <span className="drill-hint">Play (or Space) plays the answer.</span>}
      </div>
      {all.tries > 0 && (
        <p className="drill-record">
          {score.tries > 0 && `${score.right} of ${score.tries} right now · `}
          {all.right} of {all.tries} in all
        </p>
      )}
    </>
  );
  // While a question runs on a narrow screen, it sits in the strip above the player bar, in the chord panel's place.
  const docked = narrow && dock && phase !== "idle";
  return (
    <>
      {def.id === "where" && (
        <label className="check">
          <input type="checkbox" checked={hideChords} disabled={phase === "asking"} onChange={(e) => setHideChords(e.target.checked)} />
          Hide the chords (harder)
        </label>
      )}
      {docked ? createPortal(<div className="drill-docked">{live}</div>, dock) : live}
    </>
  );
}

const openKey = (id: string) => `jazz-stand.drill.${id}`;

/** How far a tune's drill has come, for the list: "3 of 7", "12 of 15 right", or nothing yet. */
function drillSummary(def: DrillDef, progress: Progress, chartId: string, total: number) {
  const levels = progress[chartId]?.drills[def.id] ?? {};
  if (def.kind === "items") {
    const done = Object.values(levels).filter((r) => r.right > 0).length;
    return total ? `${Math.min(done, total)} of ${total}` : "";
  }
  const r = Object.values(levels).reduce((a, x) => ({ right: a.right + x.right, tries: a.tries + x.tries }), { right: 0, tries: 0 });
  return r.tries ? `${r.right} of ${r.tries} right` : "";
}

/** The learn page's drills: a list of skills, and the one open with its own few controls. */
export function Drills({ session, dock = null }: { session: Session; dock?: HTMLElement | null }) {
  const { chart } = session;
  const defs = drillsFor(chart);
  const [open, setOpenState] = useState<DrillId | null>(() => {
    const id = readStored(openKey(chart.id));
    const def = id ? drillById(id) : undefined;
    return def && defs.includes(def) ? def.id : null;
  });
  const setOpen = (id: DrillId | null) => {
    store(openKey(chart.id), id ?? "");
    setOpenState(id);
  };
  const [progress, setProgress] = useState(() => readProgress());
  const refresh = () => setProgress(readProgress());
  const totals = useMemo(() => ({ scales: scaleItems(chart).length, chords: chordItems(chart).length, phrases: chart.transcription ? phrases(chart, 2).length : 0 }), [chart]);
  const def = open ? drillById(open) : undefined;

  if (!def)
    return (
      <section className="drills" aria-labelledby="drills-title">
        <h2 id="drills-title">Practice</h2>
        <ul className="drill-list">
          {defs.map((d) => (
            <li key={d.id}>
              <button type="button" onClick={() => setOpen(d.id)}>
                <span className="drill-name">{d.name}</span>
                <span className="drill-progress">{drillSummary(d, progress, chart.id, totals[d.id as keyof typeof totals] ?? 0)}</span>
                <span className="drill-skill">{d.skill}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    );

  return (
    <section className="drills" aria-labelledby="drills-title">
      <button type="button" className="quiet drill-back" onClick={() => setOpen(null)}>
        All practice
      </button>
      <h2 id="drills-title">{def.name}</h2>
      <p className="drill-task">{def.task}</p>
      {def.kind === "items" ? (
        <ItemDrill key={def.id} session={session} def={def} progress={progress} onChange={refresh} />
      ) : (
        <QuestionDrill key={def.id} session={session} def={def} progress={progress} onChange={refresh} dock={dock} />
      )}
    </section>
  );
}
