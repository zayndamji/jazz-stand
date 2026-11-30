import { useEffect, useMemo, useRef, useState } from "react";
import { displayParts } from "../chart/chords";
import { sameRef, type BarRange, type BarRef } from "../engine/timeline";
import { barName, barsLabel } from "../pages/format";
import { readStored, store } from "../pages/storage";
import { CHORD_LEVELS, drillById, drillsFor, type DrillDef, type Level } from "./drillDefs";
import { chordQuestion, drillRuns, FAMILY_NAMES, isRightStart, nextQuestion, phrases, whereQuestion, type ChordQuestion, type Family, type NextQuestion, type WhereQuestion } from "./questions";
import { readProgress, recordAnswer, recordRun, type LevelRecord } from "./progress";
import type { LearnView, Session, SessionLoop } from "./session";

/** The drill and level last chosen for a tune, and the "Where are we?" length. */
interface Choice {
  drill: string;
  level: string;
  bars: number;
  section: string;
  phrase: number;
  phraseBars: number;
}
const choiceKey = (id: string) => `jazz-stand.drill.${id}`;
function readChoice(id: string): Choice {
  const fallback: Choice = { drill: "", level: "", bars: 4, section: "form", phrase: 0, phraseBars: 2 };
  try {
    const raw = JSON.parse(readStored(choiceKey(id)) ?? "null");
    return raw && typeof raw === "object" ? { ...fallback, ...raw } : fallback;
  } catch {
    return fallback;
  }
}

type Question = { kind: "where"; q: WhereQuestion } | { kind: "chord"; q: ChordQuestion } | { kind: "next"; q: NextQuestion };
type Result = { right: boolean; text: string };

const BAR_LENGTHS = [2, 4, 8];
/** How much a clean run suggests speeding up by. */
const TEMPO_STEP = 5;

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

/** "7 of 9 right", or a tempo, for one level's record. */
function recordWords(def: DrillDef, r: LevelRecord | undefined) {
  if (!r) return null;
  if (def.kind === "question") return `${r.right} of ${r.tries} right`;
  return r.best ? `Best clean: ${r.best} BPM` : `${r.tries} ${r.tries === 1 ? "run" : "runs"}, none clean yet`;
}

/** The learn page's drills: choose one and a level, then answer or play along, with your record for each level. */
export function Drills({ session }: { session: Session }) {
  const { chart } = session;
  const s = useRef(session);
  s.current = session;
  const defs = drillsFor(chart);
  const [choice, setChoiceState] = useState(() => readChoice(chart.id));
  const setChoice = (c: Partial<Choice>) =>
    setChoiceState((old) => {
      const next = { ...old, ...c };
      store(choiceKey(chart.id), JSON.stringify(next));
      return next;
    });
  const def = drillById(choice.drill);
  const active = def && defs.includes(def) ? def : null;
  const levels = useMemo(() => (active ? active.levels(chart, session.headAvailable) : []), [active, chart, session.headAvailable]);
  const level: Level | undefined = levels.find((l) => l.id === choice.level) ?? levels[0];
  const runs = useMemo(() => drillRuns(chart), [chart]);
  const solo = useMemo(() => (chart.transcription ? phrases(chart, choice.phraseBars) : []), [chart, choice.phraseBars]);
  const [progress, setProgress] = useState(() => readProgress());
  const record = active && level ? progress[chart.id]?.drills[active.id]?.[level.id] : undefined;

  const [phase, setPhase] = useState<"idle" | "asking" | "answered" | "playing" | "rate">("idle");
  const [question, setQuestion] = useState<Question | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [rated, setRated] = useState<"clean" | "not-yet" | null>(null);
  const introBars = chart.intro?.bars.length ?? 0;
  const barWords = (ref: BarRef) => {
    const b = session.bars.find((x) => sameRef(x.ref, ref));
    const name = b ? barName(b, introBars) : "";
    // In a sentence: "they start at bar 9".
    return name.charAt(0).toLowerCase() + name.slice(1);
  };
  const rangeWords = (r: BarRange) => {
    const from = session.bars.find((x) => sameRef(x.ref, r.from));
    const to = session.bars.find((x) => sameRef(x.ref, r.to));
    return from && to ? barsLabel(from, to, introBars) : "";
  };

  /** Back to the tune as set: no drill view, the band stopped. */
  const reset = () => {
    s.current.stop();
    s.current.setView(null);
    setPhase("idle");
    setQuestion(null);
    setResult(null);
    setRated(null);
  };
  // A new drill or level starts over; leaving the page does too.
  useEffect(() => reset, [active?.id, level?.id]);
  useEffect(() => {
    if (active?.kind === "play" && level) s.current.setView(level.view);
  }, [active, level]);

  // The band stopped from the player bar (Space, the play button) while a run plays: time to mark it.
  const wasPlaying = useRef(false);
  useEffect(() => {
    if (session.status === "playing") wasPlaying.current = true;
    else if (session.status === "idle" && wasPlaying.current) {
      wasPlaying.current = false;
      if (phase === "playing") setPhase("rate");
    }
  }, [session.status, phase]);

  const sectionLoop = (): SessionLoop | null => (choice.section === "form" ? null : { section: Number(choice.section) });

  const ask = () => {
    if (!active || !level) return;
    const last = question ? (question.kind === "where" ? question.q.range.from : question.kind === "chord" ? question.q.range.from : question.q.at) : null;
    const rand = Math.random;
    let next: Question | null = null;
    if (active.id === "where") {
      const q = whereQuestion(runs, choice.bars, rand, last);
      if (q) next = { kind: "where", q };
    } else if (active.id === "chord") {
      const q = chordQuestion(runs, CHORD_LEVELS[level.id] ?? CHORD_LEVELS.three, rand, last);
      if (q) next = { kind: "chord", q };
    } else if (active.id === "next") {
      const q = nextQuestion(runs, level.id === "same-root" ? "same-root" : "mixed", rand, last);
      if (q) next = { kind: "next", q };
    }
    setResult(null);
    if (!next) {
      setQuestion(null);
      setPhase("idle");
      setResult({ right: false, text: "This tune has no bars for this drill at this level." });
      return;
    }
    setQuestion(next);
    setPhase("asking");
    const view: LearnView = next.kind === "where" ? { ...level.view, onBar: (ref) => answerWhere(next.q as WhereQuestion, ref) } : level.view;
    s.current.setView(view);
    s.current.play({ range: next.q.range });
  };

  const finish = (right: boolean, text: string, show: BarRange) => {
    if (!active || !level) return;
    recordAnswer(chart.id, active.id, level.id, right);
    setProgress(readProgress());
    setResult({ right, text });
    setPhase("answered");
    s.current.stop();
    // The answer on the chart: chords back, the bars looped, so Space plays them.
    s.current.setView({ melody: level.view.melody });
    s.current.showLoop({ range: show });
  };

  const answerWhere = (q: WhereQuestion, ref: BarRef) => {
    const right = isRightStart(q, ref);
    const others = q.starts.length > 1 ? ` The same bars come ${q.starts.length} times; any of them is right.` : "";
    finish(right, right ? `Right: ${barWords(ref)}.${others}` : `Not quite: they start at ${barWords(q.range.from)}.${others}`, right ? { from: ref, to: shiftTo(q, ref) } : q.range);
  };
  /** The run of bars a right answer starts, as long as the one played. */
  const shiftTo = (q: WhereQuestion, from: BarRef) => {
    const flat = runs.flat();
    const at = flat.findIndex((b) => sameRef(b.ref, from));
    return flat[Math.min(flat.length - 1, at + q.length - 1)].ref;
  };

  const answerChord = (q: ChordQuestion, family: Family) => {
    const right = family === q.family;
    const name = chordText(session.spell(q.symbol));
    const kind = FAMILY_NAMES[q.family].toLowerCase();
    finish(right, right ? `Right: ${name}, ${kind}.` : `Not quite: it's ${name}, ${kind}.`, q.range);
  };

  const answerNext = (q: NextQuestion, symbol: string) => {
    const right = symbol === q.answer;
    const name = chordText(session.spell(q.answer));
    finish(right, right ? `Right: ${name}.` : `Not quite: it's ${name}.`, { from: q.range.from, to: q.at });
  };

  // Phrase by phrase, Echo: the soloist plays the odd passes of the loop, you the even ones.
  const echo = phase === "playing" && active?.id === "phrases" && level?.id === "echo";
  const yours = echo && session.pass !== null && session.pass % 2 === 0;
  useEffect(() => {
    if (echo && level) s.current.setView({ ...level.view, mute: yours ? ["melody"] : [] });
  }, [echo, yours, level]);
  const startRun = () => {
    if (!active || !level) return;
    setRated(null);
    setPhase("playing");
    if (active.id === "phrases") {
      const range = solo[Math.min(choice.phrase, solo.length - 1)];
      if (!range) return;
      s.current.setView(level.view);
      s.current.play({ range });
      return;
    }
    s.current.setView(level.view);
    s.current.play(sectionLoop());
  };
  const stopRun = () => {
    s.current.stop();
    if (level) s.current.setView(level.view);
    setPhase("rate");
  };
  const rate = (clean: boolean) => {
    if (!active || !level) return;
    recordRun(chart.id, active.id, level.id, clean, session.tempo);
    setProgress(readProgress());
    setRated(clean ? "clean" : "not-yet");
    setPhase("idle");
  };

  const levelSelect = active && active.id !== "keys" && (
    <label className="field">
      <span>Level</span>
      <select value={level?.id ?? ""} onChange={(e) => setChoice({ level: e.target.value })}>
        {levels.map((l) => (
          <option key={l.id} value={l.id}>
            {l.name}
          </option>
        ))}
      </select>
    </label>
  );

  const keyGrid = active?.id === "keys" && (
    <div className="key-grid" role="group" aria-label="Key">
      {levels.map((l) => {
        const t = Number(l.name);
        const r = progress[chart.id]?.drills.keys?.[l.id];
        return (
          <button key={l.id} type="button" className="key-cell" aria-pressed={level?.id === l.id} onClick={() => setChoice({ level: l.id })}>
            <span className="key-cell-name">{session.keyName(t)}</span>
            <span className="key-cell-best">{r?.best ? `${r.best}` : r ? "·" : ""}</span>
          </button>
        );
      })}
    </div>
  );

  const body = (() => {
    if (!active || !level) return <p className="drill-task">Choose a drill to practise this tune. The panel above follows the band.</p>;
    if (active.kind === "question") {
      const q = question;
      return (
        <>
          <p className="drill-task">{active.task}</p>
          {active.id === "where" && (
            <label className="field">
              <span>Bars</span>
              <select value={choice.bars} onChange={(e) => setChoice({ bars: Number(e.target.value) })} disabled={phase === "asking"}>
                {BAR_LENGTHS.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          )}
          {phase === "asking" && q?.kind === "where" && <p className="drill-prompt">Which bar do they start on? Click it on the chart.</p>}
          {phase === "asking" && q?.kind === "chord" && (
            <div className="drill-choices" role="group" aria-label="What kind of chord?">
              {(CHORD_LEVELS[level.id] ?? CHORD_LEVELS.three).map((f) => (
                <button key={f} type="button" onClick={() => answerChord(q.q, f)}>
                  {FAMILY_NAMES[f]}
                </button>
              ))}
            </div>
          )}
          {phase === "asking" && q?.kind === "next" && (
            <div className="drill-choices" role="group" aria-label="Which chord comes next?">
              {q.q.choices.map((c) => (
                <button key={c} type="button" className="chord-choice" onClick={() => answerNext(q.q, c)}>
                  <ChordSymbol symbol={session.spell(c)} />
                </button>
              ))}
            </div>
          )}
          <p className={`drill-result${result ? (result.right ? " right" : " wrong") : ""}`} aria-live="polite">
            {result?.text}
          </p>
          <div className="drill-actions">
            {phase === "asking" ? (
              <>
                <button type="button" onClick={ask}>
                  Skip
                </button>
                <button type="button" className="quiet" onClick={reset}>
                  Stop
                </button>
              </>
            ) : (
              <button type="button" className="primary" onClick={ask}>
                {phase === "answered" ? "Next question" : "Start"}
              </button>
            )}
          </div>
          {phase === "answered" && <p className="drill-hint">The answer is looped on the chart: press Space to hear it.</p>}
        </>
      );
    }
    const sections = chart.form.map((sec, i) => ({ i, label: sec.label })).filter((x) => !chart.form[x.i].play || chart.form[x.i].play === "head");
    return (
      <>
        <p className="drill-task">{active.task}</p>
        {keyGrid}
        {active.id === "phrases" ? (
          <>
            <label className="field">
              <span>Phrase</span>
              <select value={Math.min(choice.phrase, Math.max(0, solo.length - 1))} onChange={(e) => setChoice({ phrase: Number(e.target.value) })} disabled={phase === "playing"}>
                {solo.map((r, i) => (
                  <option key={i} value={i}>
                    {rangeWords(r)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Phrase length</span>
              <select value={choice.phraseBars} onChange={(e) => setChoice({ phraseBars: Number(e.target.value), phrase: 0 })} disabled={phase === "playing"}>
                <option value={2}>2 bars</option>
                <option value={4}>4 bars</option>
              </select>
            </label>
          </>
        ) : (
          <label className="field">
            <span>Play</span>
            <select value={choice.section} onChange={(e) => setChoice({ section: e.target.value })} disabled={phase === "playing"}>
              <option value="form">The whole form</option>
              {sections.map((x) => (
                <option key={x.i} value={String(x.i)}>
                  Section {x.label}
                  {chart.form.filter((f) => f.label === x.label).length > 1 ? ` (bar ${session.bars.find((b) => b.ref.part === "form" && b.ref.section === x.i)?.number ?? ""})` : ""}
                </option>
              ))}
            </select>
          </label>
        )}
        {echo && session.pass !== null && (
          <p className="drill-prompt" aria-live="polite">
            {yours ? "Your turn" : `${chart.transcription?.soloist ?? "The solo"} plays`}
          </p>
        )}
        {phase === "rate" ? (
          <div className="drill-choices" role="group" aria-label={`How did it go at ${session.tempo} BPM?`}>
            <span className="drill-prompt">How did it go at {session.tempo} BPM?</span>
            <button type="button" onClick={() => rate(true)}>
              Clean
            </button>
            <button type="button" onClick={() => rate(false)}>
              Not yet
            </button>
          </div>
        ) : (
          <div className="drill-actions">
            {phase === "playing" ? (
              <button type="button" className="primary" onClick={stopRun}>
                Stop
              </button>
            ) : (
              <button type="button" className="primary" onClick={startRun}>
                Start
              </button>
            )}
            {rated === "clean" && (
              <button type="button" className="quiet" onClick={() => session.setTempo(session.tempo + TEMPO_STEP)}>
                Try {session.tempo + TEMPO_STEP} BPM
              </button>
            )}
          </div>
        )}
        <p className="drill-result" aria-live="polite">
          {rated === "clean" ? "Marked clean." : rated === "not-yet" ? "Marked not yet. Try it slower." : ""}
        </p>
      </>
    );
  })();

  return (
    <section className="drills" aria-labelledby="drills-title">
      <h2 id="drills-title">Drills</h2>
      <label className="field">
        <span>Drill</span>
        <select value={active?.id ?? ""} onChange={(e) => setChoice({ drill: e.target.value, level: "" })}>
          <option value="">None</option>
          {defs.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </label>
      {levelSelect}
      {body}
      {active && level && (
        <p className="drill-record">
          {active.id === "keys" ? `${session.keyName(Number(level.name))}: ` : ""}
          {recordWords(active, record) ?? "Not practised at this level yet."}
        </p>
      )}
    </section>
  );
}
