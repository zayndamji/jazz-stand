import { useMemo, useState } from "react";
import type { Chart } from "../chart/types";
import { allCharts } from "../charts/imported";
import { forgetTune, lastPractised, readProgress, readTopicProgress, topicTotals } from "../learn/progress";
import { TOPIC_LIST } from "../learn/topicList";
import { progressWords, weakSpots } from "../learn/summary";
import { styleNames } from "./format";
import { href } from "../route";
import { SectionNav, TopRow } from "../components/SectionNav";
import { learnHref } from "./tuneList";
import "./Library.css";
import "../learn/learn.css";

/** Accents and case ignored, so "so danco" finds Só Danço Samba. */
const plain = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** "Today", "Yesterday", or "28 Nov". */
function when(at: number, now = Date.now()) {
  const day = (t: number) => Math.floor((t - new Date(t).getTimezoneOffset() * 60_000) / 86_400_000);
  const d = day(now) - day(at);
  if (d <= 0) return "Today";
  if (d === 1) return "Yesterday";
  return new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/**
 * The learning hub: the tunes you're learning, newest first, with each one's record; the drills and keys to work
 * on; and every tune, to start learning one.
 */
export function LearnHub() {
  const [progress, setProgress] = useState(() => readProgress());
  const [query, setQuery] = useState("");
  const topicProgress = useMemo(() => readTopicProgress(), []);
  const charts = useMemo(() => allCharts(), []);
  const learning = charts
    .filter((c) => progress[c.id])
    .map((c) => ({ chart: c, t: progress[c.id] }))
    .sort((a, b) => lastPractised(b.t) - lastPractised(a.t));
  const weak = weakSpots(progress, charts);
  // The tunes not started yet; a search also finds the ones you're learning.
  const unstarted = charts.filter((c) => !progress[c.id]);
  const pool = query ? charts : unstarted;
  const shown = query ? pool.filter((c) => plain(`${c.title} ${styleNames(c)} ${c.transcription?.soloist ?? ""}`).includes(plain(query))) : pool;

  const forget = (c: Chart) => {
    if (!window.confirm(`Forget your record for ${c.title}? It can't be brought back.`)) return;
    forgetTune(c.id);
    setProgress(readProgress());
  };

  return (
    <div className="app library learn-hub">
      <header className="head">
        <TopRow>
          <SectionNav section="learn" play={href("/")} learn={href("/learn")} />
        </TopRow>
        <h1>Learn</h1>
      </header>

      <section className="group" aria-labelledby="topics-title">
        <div className="group-head">
          <h2 id="topics-title">Topics</h2>
        </div>
        <ul className="tunes">
          {TOPIC_LIST.map((t) => {
            const { right, tries } = topicTotals(topicProgress, t.id);
            const record = topicProgress[t.id];
            return (
              <li key={t.id}>
                <a href={href(`/learn/topic/${t.id}`)}>
                  <span className="tune-title">{t.name}</span>
                  <span className="hub-record">{tries ? `${right} of ${tries} right` : ""}</span>
                  <span className="hub-when">{record && tries ? when(lastPractised(record)) : ""}</span>
                </a>
              </li>
            );
          })}
        </ul>
      </section>

      {learning.length > 0 && (
        <section className="group" aria-labelledby="learning-title">
          <div className="group-head">
            <h2 id="learning-title">Learning</h2>
            <span className="count">{learning.length === 1 ? "1 tune" : `${learning.length} tunes`}</span>
          </div>
          <ul className="tunes removable">
            {learning.map(({ chart, t }) => (
              <li key={chart.id}>
                <a href={learnHref(chart)}>
                  <span className="tune-title">{chart.title}</span>
                  <span className="hub-record">{progressWords(t, chart)}</span>
                  <span className="hub-when">{when(lastPractised(t))}</span>
                </a>
                <button type="button" className="quiet remove" aria-label={`Forget your record for ${chart.title}`} onClick={() => forget(chart)}>
                  Forget
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {weak.length > 0 && (
        <section className="group" aria-labelledby="weak-title">
          <div className="group-head">
            <h2 id="weak-title">To work on</h2>
          </div>
          <ul className="tunes">
            {weak.map((w) => (
              <li key={`${w.chart.id}:${w.text}`}>
                <a href={learnHref(w.chart)}>
                  <span className="tune-title">{w.chart.title}</span>
                  <span className="hub-record">{w.text}</span>
                  <span className="hub-when" />
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="group" aria-labelledby="start-title">
        <div className="group-head">
          <h2 id="start-title">{learning.length ? "Start another tune" : "Start a tune"}</h2>
          <span className="count">{query ? `${shown.length} of ${charts.length} tunes` : `${pool.length} ${pool.length === 1 ? "tune" : "tunes"}`}</span>
        </div>
        <div className="finder" role="search">
          <div className="finder-row">
            <input type="search" placeholder="Search tunes" aria-label="Search tunes to learn" value={query} onChange={(e) => setQuery(e.target.value)} enterKeyHint="go" />
          </div>
        </div>
        <ul className="tunes hub-all">
          {shown.map((c) => (
            <li key={c.id}>
              <a href={learnHref(c)}>
                <span className="tune-title">{c.title}</span>
                <span className="hub-record">{c.transcription ? `${c.transcription.soloist} solo` : styleNames(c)}</span>
                <span className="hub-when">{progress[c.id] ? "Learning" : ""}</span>
              </a>
            </li>
          ))}
        </ul>
        {query && !shown.length && <p className="empty">Nothing matches “{query}”.</p>}
      </section>
    </div>
  );
}
