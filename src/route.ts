/**
 * The site's addresses are paths: / is the library, /solos the library at its solo transcriptions, /tune/<id> a tune
 * and /solo/<id> a transcription (either address opens either), /learn the learning hub and /learn/<id> a tune's learn
 * page, each with its settings after a ? (`share.ts`). The host answers each of these with index.html (`vercel.json`;
 * Vite's dev server and preview do it themselves).
 *
 * Links are plain `<a href>`: a click on one that stays in the site is caught and changes the address without loading
 * the page again. An old hash address (`#/tune/<id>?bpm=120`, the site's addresses until 2026-11-30) moves to its path.
 */

/** Where the site is served: "" at the root of its host, "/app" under /app/. */
const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

/** The address of a route in the site: `/tune/x` is `/app/tune/x` when the site is served under /app/. */
export const href = (route: string) => BASE + route;

/** The route on screen: the path in the site (`/tune/x`), with its settings after a `?`. */
export function currentRoute(): string {
  const path = window.location.pathname;
  const inSite = BASE && path.startsWith(BASE) ? path.slice(BASE.length) : path;
  return (inSite || "/") + window.location.search;
}

/** Moves an old hash address to its path, keeping its settings. True when it did. */
function fromHash(): boolean {
  const hash = window.location.hash;
  if (!hash.startsWith("#/")) return false;
  window.history.replaceState(window.history.state, "", href(hash.slice(1)));
  return true;
}
if (typeof window !== "undefined") fromHash();

type Listener = (from: string) => void;
const listeners = new Set<Listener>();
let shown = typeof window !== "undefined" ? currentRoute() : "/";

/** Tells the listeners the route changed, with the route that was on screen before. */
function changed() {
  const from = shown;
  shown = currentRoute();
  if (from !== shown) for (const listener of listeners) listener(from);
}

/** Opens an address in the site (from `href`) without loading the page again. */
export function navigate(to: string) {
  const url = new URL(to, window.location.href);
  if (url.pathname + url.search === window.location.pathname + window.location.search && !url.hash) return;
  window.history.pushState(null, "", url.pathname + url.search + url.hash);
  changed();
}

/** A click that the browser would follow to an address in the site, or null to leave to the browser. */
function siteLink(e: MouseEvent): URL | null {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return null;
  const a = e.target instanceof Element ? e.target.closest("a") : null;
  if (!a || !a.hasAttribute("href") || a.hasAttribute("download") || (a.target && a.target !== "_self")) return null;
  const url = new URL(a.href);
  if (url.protocol !== window.location.protocol || url.origin !== window.location.origin) return null;
  if (BASE && url.pathname !== BASE && !url.pathname.startsWith(BASE + "/")) return null;
  // A link to a place on this page (#id) stays the browser's.
  if (url.hash && url.pathname === window.location.pathname && url.search === window.location.search) return null;
  return url;
}

/**
 * Follows the route: calls `listener` with the route that was on screen each time it changes (a link, Back and
 * Forward, an old hash address typed in). Returns the function that stops it.
 */
export function followRoute(listener: Listener): () => void {
  listeners.add(listener);
  const onClick = (e: MouseEvent) => {
    const url = siteLink(e);
    if (!url) return;
    e.preventDefault();
    navigate(url.href);
  };
  const onHash = () => {
    if (fromHash()) changed();
  };
  document.addEventListener("click", onClick);
  window.addEventListener("popstate", changed);
  window.addEventListener("hashchange", onHash);
  return () => {
    listeners.delete(listener);
    document.removeEventListener("click", onClick);
    window.removeEventListener("popstate", changed);
    window.removeEventListener("hashchange", onHash);
  };
}
