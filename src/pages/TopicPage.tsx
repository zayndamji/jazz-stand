import { useEffect, useRef, useState, type ReactNode } from "react";
import { SectionNav, TopRow } from "../components/SectionNav";
import { MUTE_KEY, playNotes, preloadPiano, stopNotes } from "../learn/ear";
import { readTopicProgress, recordTopicAnswer, topicTotals } from "../learn/progress";
import { Staff } from "../learn/Staff";
import { makeQuestion, parseSettings, pickedNotes, type Mode, type Question, type TopicDef, type TopicSettings } from "../learn/topics";
import { href } from "../route";
import { readStored, store } from "./storage";
import "../learn/learn.css";

const settingsKey = (id: string) => `jazz-stand.topic.${id}`;

/** A row of two to four options, the chosen one pressed in. */
function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}

/** A labelled row of settings, labels in a column like More's. */
const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="topic-field">
    <span className="topic-label">{label}</span>
    {children}
  </div>
);

type Phase = "idle" | "asking" | "answered";

/** Whether a key press belongs to a field or button that handles it itself. */
const ownKey = (t: EventTarget | null) => t instanceof HTMLElement && !!t.closest("input, select, textarea, button, a");

/**
 * A Learn topic (intervals, triads, seventh chords): Hear plays a question on the piano, Read draws one on a staff or
 * names one to spell; either way the answers are buttons, and every answer goes into the topic's record.
 */
export function TopicPage({ topic }: { topic: TopicDef }) {
  const [settings, setSettingsState] = useState<TopicSettings>(() => parseSettings(topic, readStored(settingsKey(topic.id))));
  const [phase, setPhase] = useState<Phase>("idle");
  const [question, setQuestion] = useState<Question | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [score, setScore] = useState({ right: 0, tries: 0 });
  const [progress, setProgress] = useState(() => readTopicProgress());
  const [muted, setMuted] = useState(() => readStored(MUTE_KEY) === "1");

  useEffect(() => {
    preloadPiano();
    return stopNotes;
  }, []);

  const setSettings = (change: Partial<TopicSettings>) => {
    const next = { ...settings, ...change };
    setSettingsState(next);
    store(settingsKey(topic.id), JSON.stringify(next));
    // A new setting asks the next question its way.
    setPhase("idle");
    setQuestion(null);
    setPicked(null);
    setScore({ right: 0, tries: 0 });
    stopNotes();
  };
  const toggleItem = (id: string, on: boolean) => {
    const items = topic.items.map((i) => i.id).filter((x) => (x === id ? on : settings.items.includes(x)));
    if (items.length >= 2) setSettings({ items });
  };
  const toggleMute = () => {
    store(MUTE_KEY, muted ? "0" : "1");
    setMuted(!muted);
    if (!muted) stopNotes();
  };

  const play = (q: Question) => void playNotes(q.notes, q.together, q.thenTogether).catch(() => {});
  /** The question as heard: a heard interval or chord, or a written one played back after its answer. */
  const playBack = (q: Question) => (q.kind === "hear" ? play(q) : void playNotes(q.notes, false, topic.id !== "intervals").catch(() => {}));

  const ask = () => {
    const q = makeQuestion(topic, settings);
    setQuestion(q);
    setPicked(null);
    setPhase("asking");
    if (q.kind === "hear") play(q);
  };
  const answer = (id: string) => {
    if (!question || phase !== "asking") return;
    const right = id === question.answer;
    recordTopicAnswer(topic.id, settings.mode, question.item, right);
    setProgress(readTopicProgress());
    setScore((s) => ({ right: s.right + (right ? 1 : 0), tries: s.tries + 1 }));
    setPicked(id);
    setPhase("answered");
  };
  const hearPicked = () => {
    const notes = question && picked ? pickedNotes(topic, question, picked) : null;
    if (notes && question) void playNotes(notes, question.together, question.thenTogether).catch(() => {});
  };

  // Keys: 1 to 9 answer, Space hears it again while asking and moves on after, Enter moves on, M mutes.
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "m" || e.key === "M") {
      if (e.target instanceof HTMLInputElement) return;
      toggleMute();
      return;
    }
    if (/^[1-9]$/.test(e.key) && phase === "asking" && question) {
      const c = question.choices[Number(e.key) - 1];
      if (c) answer(c.id);
      return;
    }
    if (ownKey(e.target)) return;
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      if (e.key === " " && phase === "asking" && question?.kind === "hear") play(question);
      else if (phase !== "asking") ask();
    }
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  const q = question;
  const answered = phase === "answered" && q;
  const rightLabel = q?.choices.find((c) => c.id === q.answer)?.label ?? "";
  const result = answered ? `${picked === q.answer ? "Right" : "Not quite"}: ${q.kind === "spell" ? q.reveal : `${rightLabel} · ${q.reveal}`}` : "";
  const all = topicTotals(progress, topic.id, settings.mode);
  const isIntervals = topic.id === "intervals";

  return (
    <div className="app topic-app">
      <header className="head">
        <TopRow
          back={
            <a className="back" href={href("/learn")}>
              Learn
            </a>
          }
        >
          <SectionNav section="learn" play={href("/")} learn={href("/learn")} />
        </TopRow>
        <h1>{topic.name}</h1>
      </header>

      <div className="drills topic">
        <div className="topic-settings">
          <Field label="Practice">
            <Segmented<Mode> label="Practice" value={settings.mode} options={[["hear", "Hear"], ["read", "Read"]]} onChange={(mode) => setSettings({ mode })} />
          </Field>
          {settings.mode === "hear" ? (
            isIntervals ? (
              <Field label="Played">
                <Segmented label="Played" value={settings.direction} options={[["up", "Up"], ["down", "Down"], ["together", "Together"], ["mixed", "Mixed"]]} onChange={(direction) => setSettings({ direction })} />
              </Field>
            ) : (
              <Field label="Played">
                <Segmented label="Played" value={settings.spread} options={[["broken", "Broken"], ["together", "Together"], ["both", "Both"]]} onChange={(spread) => setSettings({ spread })} />
              </Field>
            )
          ) : (
            <>
              <Field label="Question">
                <Segmented label="Question" value={settings.read} options={[["name", "Name it"], ["spell", "Spell it"]]} onChange={(read) => setSettings({ read })} />
              </Field>
              <Field label="Clef">
                <Segmented label="Clef" value={settings.clef} options={[["treble", "Treble"], ["bass", "Bass"], ["both", "Both"]]} onChange={(clef) => setSettings({ clef })} />
              </Field>
            </>
          )}
          <Field label={isIntervals ? "Intervals" : "Chords"}>
            <div className="topic-items" role="group" aria-label={isIntervals ? "Intervals asked" : "Chords asked"}>
              {topic.items.map((i) => {
                const on = settings.items.includes(i.id);
                return (
                  <label key={i.id} className="check" title={on && settings.items.length <= 2 ? "At least two stay on" : undefined}>
                    <input type="checkbox" checked={on} disabled={on && settings.items.length <= 2} onChange={(e) => toggleItem(i.id, e.target.checked)} />
                    {i.name}
                    {i.symbol && <span className="topic-symbol">{i.symbol}</span>}
                  </label>
                );
              })}
            </div>
          </Field>
        </div>

        <section className="topic-question" aria-label="Question">
          {q?.kind === "spell" && <p className="drill-prompt topic-prompt">{q.prompt}</p>}
          {q?.kind === "name" && <Staff notes={q.notes} together={q.together} clef={q.clef} />}
          {q && (
            <div className="drill-choices topic-choices" role="group" aria-label="Answer">
              {q.choices.map((c, i) => {
                const state = answered ? (c.id === q.answer ? "right" : c.id === picked ? "wrong" : "") : "";
                return (
                  <button key={c.id} type="button" className={state || undefined} disabled={!!answered} aria-keyshortcuts={i < 9 ? String(i + 1) : undefined} onClick={() => answer(c.id)}>
                    <span className={q.kind === "spell" ? "topic-notes" : undefined}>{c.label}</span>
                    {c.detail && <span className="topic-symbol">{c.detail}</span>}
                  </button>
                );
              })}
            </div>
          )}
          <p className={`drill-result${answered ? (picked === q.answer ? " right" : " wrong") : ""}`} aria-live="polite">
            {result}
          </p>
          {answered && q.kind !== "name" && <Staff notes={q.notes} together={q.together} clef={q.clef} />}
          <div className="drill-actions">
            <button type="button" className="primary" onClick={ask} aria-keyshortcuts="Enter">
              {phase === "idle" ? "Start" : phase === "asking" ? "Skip" : "Next"}
            </button>
            {q?.kind === "hear" && (
              <button type="button" onClick={() => play(q)} aria-keyshortcuts="Space">
                Hear again
              </button>
            )}
            {answered && q.kind !== "hear" && (
              <button type="button" onClick={() => playBack(q)}>
                Hear it
              </button>
            )}
            {answered && q.kind === "hear" && picked !== q.answer && (
              <button type="button" onClick={hearPicked}>
                Hear yours
              </button>
            )}
            <button type="button" className="toggle topic-mute" aria-pressed={muted} aria-keyshortcuts="M" onClick={toggleMute}>
              Mute
            </button>
          </div>
          {all.tries > 0 && (
            <p className="drill-record">
              {score.tries > 0 && `${score.right} of ${score.tries} right now · `}
              {all.right} of {all.tries} in all
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
