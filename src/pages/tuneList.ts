import type { Chart } from "../chart/types";
import { chartStyles } from "../engine/schedule";
import { readStored, store } from "./storage";

export type Sort = "az" | "recent";

/** The library's two lists: backing tracks (every tune), and solo transcriptions (charts with `transcription`). */
export type LibrarySection = "tracks" | "solos";
export const sectionOf = (chart: Chart): LibrarySection => (chart.transcription ? "solos" : "tracks");
/** A tune's address: transcriptions under #/solo/, the rest under #/tune/. */
export const tuneHref = (chart: Chart) => `#/${chart.transcription ? "solo" : "tune"}/${chart.id}`;

export interface LibraryView {
  query: string;
  style: string;
  sort: Sort;
}

const VIEW_KEY = "jazz-stand.library";
/** Each list keeps its own search, filter and sort. */
const viewKey = (section: LibrarySection) => (section === "tracks" ? VIEW_KEY : `${VIEW_KEY}.${section}`);
const OPENED_KEY = "jazz-stand.opened";

/** The search, style filter and sort, kept for the visit so going to a tune and back finds the list as it was. */
export function readView(section: LibrarySection = "tracks"): LibraryView {
  const view: LibraryView = { query: "", style: "", sort: "az" };
  try {
    const raw = JSON.parse(sessionStorage.getItem(viewKey(section)) ?? "null");
    if (raw && typeof raw === "object") {
      if (typeof raw.query === "string") view.query = raw.query;
      if (typeof raw.style === "string") view.style = raw.style;
      if (raw.sort === "az" || raw.sort === "recent") view.sort = raw.sort;
    }
  } catch {
    // Unreadable or unavailable: start fresh.
  }
  return view;
}

export function saveView(view: LibraryView, section: LibrarySection = "tracks") {
  try {
    sessionStorage.setItem(viewKey(section), JSON.stringify(view));
  } catch {
    // Private windows may refuse; the list still works.
  }
}

/** When each tune's page was last opened, in ms, by tune id. */
export function readOpened(): Record<string, number> {
  try {
    const raw = JSON.parse(readStored(OPENED_KEY) ?? "null");
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    return Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === "number" && Number.isFinite(v))) as Record<string, number>;
  } catch {
    return {};
  }
}

export function recordOpened(chartId: string, now = Date.now()) {
  store(OPENED_KEY, JSON.stringify({ ...readOpened(), [chartId]: now }));
}

/** Lower case without accents, for searching. */
const plain = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** The tunes matching a search and style, in the chosen order (recently opened first, then the rest A to Z). */
export function listTunes(charts: Chart[], view: LibraryView, opened: Record<string, number>): Chart[] {
  const q = plain(view.query.trim());
  // A tune counts under every style its sections play (Latin A's and a swing bridge: Latin and Swing).
  // The search reads the title and the style names, without accents ("so danco" finds "Só Danço Samba").
  // A transcription is found by its soloist and record too.
  const words = (c: Chart) => plain([c.title, ...chartStyles(c).map((s) => s.name), c.transcription?.soloist ?? "", c.transcription?.record ?? ""].join(" "));
  const shown = charts.filter((c) => (!view.style || c.style === view.style || chartStyles(c).some((s) => s.id === view.style)) && (!q || words(c).includes(q)));
  const az = (a: Chart, b: Chart) => a.title.localeCompare(b.title);
  return [...shown].sort(view.sort === "recent" ? (a, b) => (opened[b.id] ?? 0) - (opened[a.id] ?? 0) || az(a, b) : az);
}

/** The letter a title is indexed under, as the A to Z list sorts it: "S" for "Só Danço Samba", "#" for a title starting with a digit or mark. */
export function indexLetter(title: string): string {
  const first = plain(title.trim()).charAt(0).toUpperCase();
  return /[A-Z]/.test(first) ? first : "#";
}

/** "11 tunes", or "4 of 11 tunes" when a search or style hides some ("2 solos" for transcriptions). */
export function countLabel(shown: number, total: number, word = "tune"): string {
  const noun = total === 1 ? word : `${word}s`;
  return shown === total ? `${total} ${noun}` : `${shown} of ${total} ${noun}`;
}
