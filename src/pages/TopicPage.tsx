import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { allCharts } from "../charts/imported";
import { tuneChords } from "../learn/tuneChords";
import { SectionNav, TopRow } from "../components/SectionNav";
import { MUTE_KEY, playSound, preloadPiano, stopNotes } from "../learn/ear";
import { readTopicProgress, recordTopicAnswer, topicTotals } from "../learn/progress";
import { Staff } from "../learn/Staff";
import { Look } from "../learn/Look";
import { lookCards } from "../learn/lookCards";
import { makeQuestion, minItemsOf, parseSettings, topicById, type ClefChoice, type KeyChoice, type Mode, type Option, type Question, type Sound, type TopicSettings } from "../learn/topics";
import { href } from "../route";
import { readStored, store } from "./storage";
import "../learn/learn.css";

const settingsKey = (id: string) => `jazz-stand.topic.${id}`;
const MODE_NAMES: Record<Mode, string> = { look: "Look", hear: "Hear", read: "Read" };

/** A row of two to four options, the chosen one pressed in. */
function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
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
 * A Learn topic (intervals, chords, scales, keys, degrees): Hear plays a question on the piano, Read draws one on a
 * staff or asks one in words; either way the answers are buttons, and every answer goes into the topic's record. Each
 * topic declares which of these settings it has (`TopicDef`).
 */
export function TopicPage({ id }: { id: string }) {
  const topic = topicById(id)!;
  // A topic never opened before starts on Look, to see what its terms are before being asked.
  const [settings, setSettingsState] = useState<TopicSettings>(() => {
    const stored = readStored(settingsKey(topic.id));
    return { ...parseSettings(topic, stored), ...(stored === null && { mode: "look" as const }) };
  });
  const [phase, setPhase] = useState<Phase>("idle");
  const [question, setQuestion] = useState<Question | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  /** A dictation's notes entered so far. */
  const [entered, setEntered] = useState<string[]>([]);
  const [score, setScore] = useState({ right: 0, tries: 0 });
  const [progress, setProgress] = useState(() => readTopicProgress());
  const [muted, setMuted] = useState(() => readStored(MUTE_KEY) === "1");

  // Roman numerals can ask about the library's own chords.
  const context = useMemo(() => (topic.id === "numerals" ? { tuneChords: tuneChords(allCharts()) } : {}), [topic.id]);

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
    if (items.length >= minItemsOf(topic)) setSettings({ items });
  };
  const toggleMute = () => {
    store(MUTE_KEY, muted ? "0" : "1");
    setMuted(!muted);
    if (!muted) stopNotes();
  };

  const play = (sound: Sound | null | undefined) => sound && void playSound(sound).catch(() => {});

  const ask = () => {
    const q = makeQuestion(topic, settings, Math.random, context);
    setQuestion(q);
    setPicked(null);
    setEntered([]);
    setPhase("asking");
    if (q.kind === "hear") play(q.sound);
  };
  /** A choice clicked or keyed: the answer, or in a dictation the next note, answered once all are in. */
  const choose = (id: string) => {
    if (!question || phase !== "asking") return;
    if (!question.entry) return answer(id);
    const next = [...entered, id];
    setEntered(next);
    if (next.length === question.entry) answer(next.join(" "));
  };
  const undo = () => phase === "asking" && setEntered((e) => e.slice(0, -1));
  const answer = (id: string) => {
    if (!question || phase !== "asking") return;
    const right = id === question.answer;
    recordTopicAnswer(topic.id, settings.mode, question.item, right);
    setProgress(readTopicProgress());
    setScore((s) => ({ right: s.right + (right ? 1 : 0), tries: s.tries + 1 }));
    setPicked(id);
    setPhase("answered");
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
      if (c) choose(c.id);
      return;
    }
    if (e.key === "Backspace" && question?.entry && !ownKey(e.target)) {
      e.preventDefault();
      undo();
      return;
    }
    if (ownKey(e.target)) return;
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      if (e.key === " " && phase === "asking" && question?.kind === "hear") play(question.sound);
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
  const said = q && (q.kind === "spell" || q.entry || q.choices.some((c) => c.staff) || q.reveal.startsWith(rightLabel) ? q.reveal : `${rightLabel} · ${q.reveal}`);
  // A dictation counts the notes that are right.
  const notesRight = answered && q.entry ? q.answer.split(" ").filter((id, i) => picked?.split(" ")[i] === id).length : 0;
  const verdict = answered ? (picked === q.answer ? "Right" : q.entry ? `${notesRight} of ${q.entry} notes` : "Not quite") : "";
  const result = answered ? `${verdict}: ${said}` : "";
  const labelOf = (id: string) => q?.choices.find((c) => c.id === id)?.label ?? id;
  const all = topicTotals(progress, topic.id, settings.mode);
  const bare = settings.mode === "read" && !!topic.bare?.includes(settings.read);
  const looking = settings.mode === "look";
  const options = (label: string, value: string, opts: readonly Option[], set: (v: string) => void) => (
    <Field label={label}>
      <Segmented label={label} value={value} options={opts} onChange={set} />
    </Field>
  );
  // The staff over the answers: a written question's while asked, its answer's after. Otherwise the answer's, under the result.
  const topStaff = q?.staff ? (answered ? q.after : q.staff) : null;
  const lowStaff = answered && !q.staff ? q.after : null;
  const yours = answered && q.kind === "hear" && picked !== q.answer ? q.choiceSounds?.[picked!] : undefined;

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
            <Segmented<Mode> label="Practice" value={settings.mode} options={(["look", ...topic.modes] as Mode[]).map((m) => [m, MODE_NAMES[m]] as const)} onChange={(mode) => setSettings({ mode })} />
          </Field>
          {settings.mode === "hear" && topic.played && options(topic.played.label, settings.played, topic.played.options, (played) => setSettings({ played }))}
          {settings.mode === "read" && topic.read.length > 1 && options("Question", settings.read, topic.read, (read) => setSettings({ read }))}
          {settings.mode === "read" && topic.clef && !bare && (
            <Field label="Clef">
              <Segmented<ClefChoice> label="Clef" value={settings.clef} options={[["treble", "Treble"], ["bass", "Bass"], ["both", "Both"]]} onChange={(clef) => setSettings({ clef })} />
            </Field>
          )}
          {topic.variant && !bare && (!looking || topic.lookUses?.includes("variant")) && options(topic.variant.label, settings.variant, topic.variant.options, (variant) => setSettings({ variant }))}
          {topic.keys && (!looking || topic.lookUses?.includes("keys")) && (
            <Field label="Keys">
              <Segmented<KeyChoice> label="Keys" value={settings.keys} options={[["major", "Major"], ["minor", "Minor"], ["both", "Both"]]} onChange={(keys) => setSettings({ keys })} />
            </Field>
          )}
          {!looking && (
            <Field label={topic.itemsLabel}>
              <div className="topic-items" role="group" aria-label={`${topic.itemsLabel} asked`}>
                {topic.items.map((i) => {
                  const on = settings.items.includes(i.id);
                  const last = on && settings.items.length <= minItemsOf(topic);
                  return (
                    <label key={i.id} className="check" title={last ? (minItemsOf(topic) === 1 ? "At least one stays on" : "At least two stay on") : undefined}>
                      <input type="checkbox" checked={on} aria-disabled={last || undefined} onChange={(e) => toggleItem(i.id, e.target.checked)} />
                      {i.name}
                      {i.symbol && <span className="topic-symbol">{i.symbol}</span>}
                    </label>
                  );
                })}
              </div>
            </Field>
          )}
        </div>

        {looking ? (
          <Look cards={lookCards(topic, settings)} />
        ) : (
          <section className="topic-question" aria-label="Question">
            {q?.prompt && <p className="drill-prompt topic-prompt">{q.prompt}</p>}
            {topStaff && <Staff spec={topStaff} />}
            {q?.entry && (
              <p className="topic-entry" aria-live="polite" aria-label={`${entered.length} of ${q.entry} notes`}>
                {Array.from({ length: q.entry }, (_, i) => {
                  const id = (answered ? picked!.split(" ") : entered)[i];
                  const state = answered ? (id === q.answer.split(" ")[i] ? "right" : "wrong") : "";
                  return (
                    <span key={i} className={`topic-slot${state ? ` ${state}` : ""}`}>
                      {id ? labelOf(id) : ""}
                    </span>
                  );
                })}
              </p>
            )}
            {q && (
              <div className={`drill-choices topic-choices${q.choices.some((c) => c.staff) ? " staffs" : ""}`} role="group" aria-label="Answer">
                {q.choices.map((c, i) => {
                  const state = answered && !q.entry ? (c.id === q.answer ? "right" : c.id === picked ? "wrong" : "") : "";
                  return (
                    <button key={c.id} type="button" className={state || undefined} disabled={!!answered} aria-keyshortcuts={i < 9 ? String(i + 1) : undefined} aria-label={c.staff ? `Rhythm ${i + 1}` : undefined} onClick={() => choose(c.id)}>
                      {c.staff ? <Staff spec={c.staff} small /> : <span className="topic-answer">{c.label}</span>}
                      {c.detail && <span className="topic-symbol">{c.detail}</span>}
                    </button>
                  );
                })}
              </div>
            )}
            <p className={`drill-result${answered ? (picked === q.answer ? " right" : " wrong") : ""}`} aria-live="polite">
              {result}
            </p>
            {lowStaff && <Staff spec={lowStaff} />}
            <div className="drill-actions">
              <button type="button" className="primary" onClick={ask} aria-keyshortcuts="Enter">
                {phase === "idle" ? "Start" : phase === "asking" ? "Skip" : "Next"}
              </button>
              {q?.kind === "hear" && (
                <button type="button" onClick={() => play(q.sound)} aria-keyshortcuts="Space">
                  Hear again
                </button>
              )}
              {q?.entry && phase === "asking" && (
                <button type="button" onClick={undo} disabled={!entered.length} aria-keyshortcuts="Backspace">
                  Undo
                </button>
              )}
              {answered && q.kind !== "hear" && q.sound && (
                <button type="button" onClick={() => play(q.sound)}>
                  Hear it
                </button>
              )}
              {yours && (
                <button type="button" onClick={() => play(yours)}>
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
        )}
      </div>
    </div>
  );
}
