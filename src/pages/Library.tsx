import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { isMinorKey, keyPitchClass } from "../chart/chords";
import { allCharts, isImported, removeImported } from "../charts/imported";
import { hasHead } from "../charts/heads";
import { STYLES } from "../styles";
import { chartStyles } from "../engine/schedule";
import { keyLabel, styleNames } from "./format";
import { ImportPanel } from "./ImportPanel";
import { countLabel, indexLetter, listTunes, readOpened, readView, saveView, sectionOf, tuneHref, type LibrarySection, type Sort } from "./tuneList";
import type { Chart } from "../chart/types";
import "./Library.css";

/** "Ann Example, piano · Live at Somewhere (1958)": who plays a transcribed solo and where. */
const soloWords = (c: Chart) => {
  const t = c.transcription!;
  const who = t.instrument ? `${t.soloist}, ${t.instrument}` : t.soloist;
  const record = t.record ? `${t.record}${t.year ? ` (${t.year})` : ""}` : t.year ? String(t.year) : "";
  return record ? `${who} · ${record}` : who;
};

/** Read between a row's columns by screen readers, which would otherwise run "SwingC140 BPM" together. */
const Sep = () => <span className="sr-only">, </span>;

/** A key typed outside a field that should go to the search instead: a letter, digit or mark, with no modifier. */
const typesIntoSearch = (e: globalThis.KeyboardEvent) => {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1 || e.key === " ") return false;
  const target = e.target as HTMLElement | null;
  return !target?.closest("input, textarea, select, [contenteditable], .import");
};

/**
 * The library: backing tracks (every tune) or solo transcriptions, each a list you can search by title (and
 * soloist), filter by style, and sort A to Z or by when you opened them. Laid out like a fake book's index:
 * the titles in a column, each new initial in the margin where the chart prints its rehearsal letters.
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
  const search = useRef<HTMLInputElement>(null);
  /** While the search has focus and text, the first match is marked: it's the tune Enter opens. */
  const [searching, setSearching] = useState(false);
  const noun = solos ? "solos" : "tunes";

  // Typing anywhere on the page (outside a field) goes to the search, and "/" just moves there.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      const input = search.current;
      if (!input || !typesIntoSearch(e)) return;
      if (e.key === "/") e.preventDefault();
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /** Up and Down move between the tunes, and Up from the first goes back to the search. */
  const listKeys = (e: KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const links = [...(list.current?.querySelectorAll<HTMLAnchorElement>("a") ?? [])];
    const at = links.indexOf(document.activeElement as HTMLAnchorElement);
    if (at < 0) return;
    e.preventDefault();
    const next = at + (e.key === "ArrowDown" ? 1 : -1);
    if (next < 0) search.current?.focus();
    else links[Math.min(next, links.length - 1)].focus();
  };
  const styles = [...new Set(charts.flatMap((c) => [c.style, ...chartStyles(c).map((s) => s.id)]))];
  const filtered = view.query.trim() !== "" || view.style !== "";
  const showAll = () => {
    setView({ ...view, query: "", style: "" });
    search.current?.focus();
  };
  const anyImported = shown.some(isImported);
  /** After a removal, focus goes to the tune that took the removed one's place (or the last), not back to the page. */
  const refocusRow = useRef(-1);
  useEffect(() => {
    if (refocusRow.current < 0) return;
    const links = list.current?.querySelectorAll<HTMLAnchorElement>("a") ?? [];
    (links[Math.min(refocusRow.current, links.length - 1)] ?? search.current)?.focus();
    refocusRow.current = -1;
  }, [shown]);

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
      </header>
      {missing && <p className="not-found">No tune called {missing}.</p>}
      <div className="filters" role="search">
        <input
          ref={search}
          type="search"
          placeholder={solos ? "Search solos" : "Search tunes"}
          aria-label={solos ? "Search solos" : "Search tunes"}
          title="Type anywhere to search. Enter opens the first match."
          aria-keyshortcuts="/"
          enterKeyHint="go"
          autoComplete="off"
          spellCheck={false}
          value={view.query}
          onChange={(e) => setView({ ...view, query: e.target.value })}
          onFocus={() => setSearching(true)}
          onBlur={() => setSearching(false)}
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
        <div className="segmented sort" role="group" aria-label="Sort">
          {(["az", "recent"] as Sort[]).map((sort) => (
            <button
              key={sort}
              type="button"
              aria-pressed={view.sort === sort}
              aria-label={sort === "az" ? undefined : "Recently opened"}
              onClick={() => setView({ ...view, sort })}
            >
              {sort === "az" ? (
                "A to Z"
              ) : (
                <>
                  <span className="long">Recently opened</span>
                  <span className="short">Recent</span>
                </>
              )}
            </button>
          ))}
        </div>
      </div>
      <div className="list-head">
        <p className="count" aria-live="polite">
          {countLabel(shown.length, charts.length, solos ? "solo" : "tune")}
        </p>
        {!importing && !solos && (
          <button type="button" ref={importButton} className="quiet" onClick={() => setImporting(true)}>
            Import a tune
          </button>
        )}
      </div>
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
      <ul className={anyImported ? "tunes removable" : "tunes"} ref={list} onKeyDown={listKeys}>
        {shown.map((c, k) => {
          const letter = view.sort === "az" ? indexLetter(c.title) : "";
          const newLetter = letter !== "" && (k === 0 || indexLetter(shown[k - 1].title) !== letter);
          const notes = [!c.transcription && hasHead(c.id) && "Lead sheet", isImported(c) && "Imported"].filter(Boolean).join(", ");
          const classes = [newLetter && k > 0 && "new-letter", searching && view.query.trim() && k === 0 && "first-match"].filter(Boolean).join(" ");
          return (
            <li key={c.id} className={classes || undefined}>
              <span className="letter" aria-hidden="true">
                {newLetter ? letter : ""}
              </span>
              <a href={tuneHref(c)}>
                <span className="tune-name">
                  <span className="tune-title">{c.title}</span>
                  {c.transcription && (
                    <>
                      <Sep />
                      <span className="tune-who">{soloWords(c)}</span>
                    </>
                  )}
                </span>
                <Sep />
                <span className="tune-style">{styleNames(c)}</span>
                <Sep />
                <span className="tune-key">{keyLabel(keyPitchClass(c.key), isMinorKey(c.key))}</span>
                <Sep />
                <span className="tune-tempo">{c.tempo} BPM</span>
                {notes && <Sep />}
                <span className="tune-note">{notes}</span>
              </a>
              {isImported(c) && (
                <button
                  type="button"
                  className="quiet remove"
                  aria-label={`Remove ${c.title}`}
                  onClick={() => {
                    if (!window.confirm(`Remove ${c.title}? It can't be brought back except by importing it again.`)) return;
                    removeImported(c.id);
                    refocusRow.current = k;
                    setVersion((v) => v + 1);
                  }}
                >
                  Remove
                </button>
              )}
            </li>
          );
        })}
        {shown.length === 0 && (
          <li className="empty">
            {charts.length === 0 ? (solos ? "No solo transcriptions yet." : "No tunes yet.") : `No ${noun} match.`}
            {charts.length > 0 && filtered && (
              <button type="button" className="quiet" onClick={showAll}>
                Show all {noun}
              </button>
            )}
          </li>
        )}
      </ul>
    </div>
  );
}
