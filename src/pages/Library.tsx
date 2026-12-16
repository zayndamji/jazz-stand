import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { isMinorKey, keyPitchClass } from "../chart/chords";
import { allCharts, isImported, removeImported } from "../charts/imported";
import { hasHead } from "../charts/heads";
import { STYLES } from "../styles";
import { chartStyles } from "../engine/schedule";
import { keyLabel, styleNames } from "./format";
import { ImportPanel } from "./ImportPanel";
import { SectionNav, TopRow } from "../components/SectionNav";
import { href, navigate } from "../route";
import { countLabel, listTunes, readOpened, readView, saveView, tuneHref } from "./tuneList";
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

/** Whether the screen is phone-sized (the 760 px breakpoint the styles use), kept current as it changes. */
function useNarrow() {
  const query = "(max-width: 760px)";
  const [narrow, setNarrow] = useState(() => typeof matchMedia !== "undefined" && matchMedia(query).matches);
  useEffect(() => {
    const list = matchMedia(query);
    const update = () => setNarrow(list.matches);
    list.addEventListener("change", update);
    return () => list.removeEventListener("change", update);
  }, []);
  return narrow;
}

/** How many tunes "Recently opened" shows. */
const RECENT = 4;

type GroupKey = "tunes" | "solos" | "yours";
const GROUPS: { key: GroupKey; title: string; word: string; holds: (c: Chart) => boolean }[] = [
  { key: "tunes", title: "Tunes", word: "tune", holds: (c) => !c.transcription && !isImported(c) },
  { key: "solos", title: "Solo transcriptions", word: "solo", holds: (c) => !!c.transcription },
  { key: "yours", title: "Your tunes", word: "tune", holds: (c) => !c.transcription && isImported(c) },
];

/**
 * The library, one page: what you opened last, then every tune A to Z, the solo transcriptions and the tunes you
 * imported, all found by one search (title, style, soloist, record) and one style filter.
 */
export function Library({ missing, section = "tracks" }: { /** A tune id in the address that matches no tune. */ missing?: string; section?: "tracks" | "solos" }) {
  const [view, setView] = useState(() => readView());
  useEffect(() => saveView(view), [view]);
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
  // "Chords only" marks the tunes without a lead sheet, so it shows only while some tune has one.
  const anyHead = useMemo(() => everything.some((c) => !c.transcription && hasHead(c.id)), [everything]);
  const filters = useMemo(() => ({ ...view, sort: "az" as const }), [view]);
  const groups = useMemo(
    () =>
      GROUPS.map((g) => {
        const all = everything.filter(g.holds);
        return { ...g, all, shown: listTunes(all, filters, opened) };
      }),
    [everything, filters, opened],
  );
  const results = groups.flatMap((g) => g.shown);
  const filtered = view.query.trim() !== "" || view.style !== "";
  const recent = useMemo(
    () =>
      everything
        .filter((c) => opened[c.id])
        .sort((a, b) => opened[b.id] - opened[a.id])
        .slice(0, RECENT),
    [everything, opened],
  );
  const lists = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  /** While the search has focus and text, the first match is marked: it's the tune Enter opens. */
  const [searching, setSearching] = useState(false);
  const narrow = useNarrow();
  /** Every style a tune plays, the most played first ("Swing" before "Jazz in 5"). */
  const styles = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of everything) for (const s of new Set([c.style, ...chartStyles(c).map((x) => x.id)])) counts.set(s, (counts.get(s) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1] || (STYLES[a[0]]?.name ?? a[0]).localeCompare(STYLES[b[0]]?.name ?? b[0])).map(([s]) => s);
  }, [everything]);
  const setStyle = (style: string) => setView({ ...view, style });
  const showAll = () => {
    setView({ ...view, query: "", style: "" });
    search.current?.focus();
  };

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

  /** Up and Down move through every tune on the page, and Up from the first goes back to the search. */
  const listKeys = (e: KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const links = [...(lists.current?.querySelectorAll<HTMLAnchorElement>(".tunes a") ?? [])];
    const at = links.indexOf(document.activeElement as HTMLAnchorElement);
    if (at < 0) return;
    e.preventDefault();
    const next = at + (e.key === "ArrowDown" ? 1 : -1);
    if (next < 0) search.current?.focus();
    else links[Math.min(next, links.length - 1)].focus();
  };

  /** After a removal, focus goes to the tune that took the removed one's place, or to Import a tune. */
  const refocusAfter = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (refocusAfter.current === undefined) return;
    const id = refocusAfter.current;
    refocusAfter.current = undefined;
    const link = id ? lists.current?.querySelector<HTMLAnchorElement>(`a[data-id="${CSS.escape(id)}"]`) : null;
    (link ?? importButton.current)?.focus();
  }, [everything]);
  const remove = (c: Chart, shown: Chart[]) => {
    if (!window.confirm(`Remove ${c.title}? It can't be brought back except by importing it again.`)) return;
    const at = shown.indexOf(c);
    refocusAfter.current = (shown[at + 1] ?? shown[at - 1])?.id ?? null;
    removeImported(c.id);
    setVersion((v) => v + 1);
  };

  const row = (c: Chart, first: boolean, removable: boolean, shown: Chart[]) => {
    const notes = anyHead && !c.transcription && !hasHead(c.id) ? "Chords only" : "";
    return (
      <li key={c.id} className={first && searching && filtered ? "first-match" : undefined}>
        <a href={tuneHref(c)} data-id={c.id}>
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
        {removable && (
          <button type="button" className="quiet remove" aria-label={`Remove ${c.title}`} onClick={() => remove(c, shown)}>
            Remove
          </button>
        )}
      </li>
    );
  };

  return (
    <div className="app library">
      <header className="head">
        <TopRow>
          <SectionNav section="play" play={href("/")} learn={href("/learn")} />
        </TopRow>
        <h1>Jazz Stand</h1>
        <p className="lede">Jazz chord charts with a band that plays along. Pick a tune and press play.</p>
        <p className="meta">
          <a
            className="meta-link first"
            href="#import"
            onClick={(e) => {
              e.preventDefault();
              // Your tunes holds the panel; a search or style could be hiding it.
              setView({ ...view, query: "", style: "" });
              setImporting(true);
            }}
          >
            Import a tune
          </a>
        </p>
      </header>
      {missing && <p className="not-found">No tune called {missing}.</p>}

      <div className="finder" role="search">
        <div className="finder-row">
          <input
            ref={search}
            type="search"
            placeholder={narrow ? "Search tunes" : "Search by title, style or soloist"}
            aria-label="Search tunes"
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
              if (e.key === "Enter" && results[0]) navigate(tuneHref(results[0]));
              else if (e.key === "ArrowDown") {
                e.preventDefault();
                lists.current?.querySelector<HTMLAnchorElement>(".tunes a")?.focus();
              }
            }}
          />
          {/* Phones pick a style from a menu; wider screens see every style as a link. */}
          <select className="style-menu" value={view.style} aria-label="Style" onChange={(e) => setStyle(e.target.value)}>
            <option value="">All styles</option>
            {styles.map((s) => (
              <option key={s} value={s}>
                {STYLES[s]?.name ?? s}
              </option>
            ))}
          </select>
        </div>
        <div className="style-links" role="group" aria-label="Style">
          {["", ...styles].map((s) => (
            <button key={s || "all"} type="button" aria-pressed={view.style === s} onClick={() => setStyle(s)}>
              {s ? (STYLES[s]?.name ?? s) : "All styles"}
            </button>
          ))}
        </div>
      </div>

      <p className="sr-only" aria-live="polite">
        {filtered ? (results.length === 1 ? "1 match" : `${results.length} matches`) : ""}
      </p>

      {!filtered && recent.length > 0 && (
        <nav className="recent" aria-labelledby="recent-title">
          <h2 id="recent-title">Recently opened</h2>
          <ul>
            {recent.map((c) => (
              <li key={c.id}>
                <a href={tuneHref(c)}>
                  {c.title}
                  {c.transcription && <span className="recent-who">({c.transcription.soloist})</span>}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      )}

      {/* The last column holds "Chords only" and an imported tune's Remove; with neither on the page it goes, so the tempo meets the right edge. */}
      <div className={anyHead || groups[2].shown.length > 0 ? "lists" : "lists no-note"} ref={lists} onKeyDown={listKeys}>
        {groups.map((g) => {
          const yours = g.key === "yours";
          // A list with nothing to show stays out of the way; Your tunes stays to hold Import unless a search hides it.
          if (g.shown.length === 0 && !(yours && !filtered)) return null;
          if (g.all.length === 0 && !yours) return null;
          return (
            <section key={g.key} className="group" aria-labelledby={g.key}>
              <div className="group-head">
                <h2 id={g.key}>{g.title}</h2>
                {g.all.length > 0 && <span className="count">{countLabel(g.shown.length, g.all.length, g.word)}</span>}
              </div>
              {g.shown.length > 0 && (
                <ul className={yours ? "tunes removable" : "tunes"}>{g.shown.map((c) => row(c, c === results[0], yours, g.shown))}</ul>
              )}
              {yours &&
                (importing ? (
                  <ImportPanel
                    onCancel={() => {
                      setImporting(false);
                      setRefocus(true);
                    }}
                    onDone={(added) => {
                      setImporting(false);
                      setVersion((v) => v + 1);
                      if (added.length === 1) navigate(tuneHref(added[0]));
                    }}
                  />
                ) : (
                  <p className="import-entry">
                    {g.all.length === 0 && "Bring in a tune from a MusicXML file or an iReal Pro link. It stays in this browser. "}
                    <button type="button" ref={importButton} className="quiet" onClick={() => setImporting(true)}>
                      Import a tune
                    </button>
                  </p>
                ))}
            </section>
          );
        })}
        {results.length === 0 && filtered && (
          <p className="empty">
            {view.query.trim() ? `Nothing matches “${view.query.trim()}”` : "No tunes in this style"}
            {view.query.trim() && view.style ? ` in ${STYLES[view.style]?.name ?? view.style}.` : "."}
            <button type="button" className="quiet" onClick={showAll}>
              Show all tunes
            </button>
          </p>
        )}
      </div>
      {section === "solos" && groups[1].all.length === 0 && <p className="empty">No solo transcriptions yet.</p>}
    </div>
  );
}
