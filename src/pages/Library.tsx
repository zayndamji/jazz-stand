import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { isMinorKey, keyPitchClass } from "../chart/chords";
import { allCharts, isImported, removeImported } from "../charts/imported";
import { hasHead } from "../charts/heads";
import { STYLES } from "../styles";
import { chartStyles } from "../engine/schedule";
import { keyLabel, styleNames } from "./format";
import { ImportPanel } from "./ImportPanel";
import { countLabel, listTunes, readOpened, readView, saveView, sectionOf, tuneHref, type LibrarySection, type Sort } from "./tuneList";
import type { Chart } from "../chart/types";

/** "Ann Example, piano · Live at Somewhere (1958)": who plays a transcribed solo and where. */
const soloWords = (c: Chart) => {
  const t = c.transcription!;
  const who = t.instrument ? `${t.soloist}, ${t.instrument}` : t.soloist;
  const record = t.record ? `${t.record}${t.year ? ` (${t.year})` : ""}` : t.year ? String(t.year) : "";
  return record ? `${who} · ${record}` : who;
};

/**
 * The library: backing tracks (every tune) or solo transcriptions, each a list you can search by title (and
 * soloist), filter by style, and sort A to Z or by when you opened them.
 */
export function Library({ missing, section = "tracks" }: { /** A tune id in the address that matches no tune. */ missing?: string; section?: LibrarySection }) {
  const solos = section === "solos";
  const [view, setView] = useState(() => readView(section));
  useEffect(() => setView(readView(section)), [section]);
  useEffect(() => saveView(view, section), [view, section]);
  const opened = useMemo(readOpened, []);
  const [importing, setImporting] = useState(false);
  /** The Import button hides while the panel is open (the panel has its own Import and Cancel); focus goes back to it. */
  const importButton = useRef<HTMLButtonElement>(null);
  const [refocus, setRefocus] = useState(false);
  useEffect(() => {
    if (importing || !refocus) return;
    setRefocus(false);
    importButton.current?.focus();
  }, [importing, refocus]);
  /** Bumped when imported tunes change, so the list reads them again. */
  const [version, setVersion] = useState(0);
  const everything = useMemo(allCharts, [version]);
  const charts = useMemo(() => everything.filter((c) => sectionOf(c) === section), [everything, section]);
  const shown = useMemo(() => listTunes(charts, view, opened), [charts, view, opened]);
  const list = useRef<HTMLUListElement>(null);
  /** Up and Down move between the tunes, and Up from the first goes back to the search. */
  const listKeys = (e: KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const links = [...(list.current?.querySelectorAll<HTMLAnchorElement>("a") ?? [])];
    const at = links.indexOf(document.activeElement as HTMLAnchorElement);
    if (at < 0) return;
    e.preventDefault();
    const next = at + (e.key === "ArrowDown" ? 1 : -1);
    if (next < 0) document.querySelector<HTMLInputElement>(".filters input[type=search]")?.focus();
    else links[Math.min(next, links.length - 1)].focus();
  };
  const styles = [...new Set(charts.flatMap((c) => [c.style, ...chartStyles(c).map((s) => s.id)]))];

  return (
    <div className="app library">
      <header className="head">
        <h1>Jazz Stand</h1>
        <nav className="sections" aria-label="Library">
          <a href="#/" aria-current={solos ? undefined : "page"}>
            Backing tracks
          </a>
          <a href="#/solos" aria-current={solos ? "page" : undefined}>
            Solo transcriptions
          </a>
        </nav>
        <p className="meta">
          <span>{countLabel(shown.length, charts.length, solos ? "solo" : "tune")}</span>
        </p>
      </header>
      {importing && (
        <ImportPanel
          onCancel={() => {
            setImporting(false);
            setRefocus(true);
          }}
          onDone={(added) => {
            setImporting(false);
            setVersion((v) => v + 1);
            if (added.length === 1) window.location.hash = tuneHref(added[0]);
          }}
        />
      )}
      {missing && <p className="not-found">No tune called {missing}.</p>}
      <div className="filters">
        <input
          type="search"
          placeholder={solos ? "Search solos" : "Search tunes"}
          aria-label={solos ? "Search solos" : "Search tunes"}
          value={view.query}
          onChange={(e) => setView({ ...view, query: e.target.value })}
          onKeyDown={(e) => {
            // Enter opens the first match; Down goes into the list.
            if (e.key === "Enter" && shown[0]) window.location.hash = tuneHref(shown[0]);
            else if (e.key === "ArrowDown") {
              e.preventDefault();
              list.current?.querySelector<HTMLAnchorElement>("a")?.focus();
            }
          }}
        />
        <select value={view.style} aria-label="Style" onChange={(e) => setView({ ...view, style: e.target.value })}>
          <option value="">All styles</option>
          {styles.map((s) => (
            <option key={s} value={s}>
              {STYLES[s]?.name ?? s}
            </option>
          ))}
        </select>
        <select value={view.sort} aria-label="Sort" onChange={(e) => setView({ ...view, sort: e.target.value as Sort })}>
          <option value="az">A to Z</option>
          <option value="recent">Recently opened</option>
        </select>
        {!importing && !solos && (
          <button type="button" ref={importButton} className="quiet import-button" onClick={() => setImporting(true)}>
            Import
          </button>
        )}
      </div>
      <ul className="tunes" ref={list} onKeyDown={listKeys}>
        {shown.map((c) => (
          <li key={c.id}>
            <a href={tuneHref(c)}>
              <span className="tune-title">{c.title}</span>
              <span className="tune-meta">
                {c.transcription && `${soloWords(c)} · `}
                {styleNames(c)} · {keyLabel(keyPitchClass(c.key), isMinorKey(c.key))} · {c.tempo} BPM{!c.transcription && hasHead(c.id) && " · Lead sheet"}
                {isImported(c) && " · Imported"}
              </span>
            </a>
            {isImported(c) && (
              <button
                type="button"
                className="quiet remove"
                aria-label={`Remove ${c.title}`}
                onClick={() => {
                  if (!window.confirm(`Remove ${c.title}? It can't be brought back except by importing it again.`)) return;
                  removeImported(c.id);
                  setVersion((v) => v + 1);
                }}
              >
                Remove
              </button>
            )}
          </li>
        ))}
        {shown.length === 0 && <li className="empty">{charts.length === 0 ? (solos ? "No solo transcriptions yet." : "No tunes yet.") : solos ? "No solos match." : "No tunes match."}</li>}
      </ul>
    </div>
  );
}
