import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { findChart } from "./charts/imported";
import { Library } from "./pages/Library";
import { parseLink } from "./pages/share";
import { TunePage } from "./pages/TunePage";

const routeOf = (hash: string) => hash.split("?")[0] || "#/";
const isTune = (route: string) => /^#\/(?:tune|solo)\//.test(route);

/** Where each library page was scrolled when it was left, by route (the address without its settings), kept for a reload too. */
const SCROLLS_KEY = "jazz-stand.scroll";
const scrolls: Record<string, number> = (() => {
  try {
    return JSON.parse(sessionStorage.getItem(SCROLLS_KEY) ?? "{}") ?? {};
  } catch {
    return {};
  }
})();
function keepScroll(route: string) {
  if (isTune(route)) return;
  scrolls[route] = window.scrollY;
  try {
    sessionStorage.setItem(SCROLLS_KEY, JSON.stringify(scrolls));
  } catch {
    // Storage blocked: the place is kept until the page closes.
  }
}

/**
 * Hash routes, so the site works on any static host: #/ is the library's backing tracks, #/solos its solo
 * transcriptions, #/tune/<id> a tune and #/solo/<id> a transcription (either address opens either).
 * The page sets each route's scroll itself (the browser's own restore runs before `hashchange`, so it
 * would move the page before its place was kept): a tune opens at its top, the library where it was left.
 */
function useHash() {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
    const onChange = (e: HashChangeEvent) => {
      keepScroll(routeOf(new URL(e.oldURL).hash));
      setHash(window.location.hash);
    };
    const onLeave = () => keepScroll(routeOf(window.location.hash));
    window.addEventListener("hashchange", onChange);
    window.addEventListener("pagehide", onLeave);
    return () => {
      window.removeEventListener("hashchange", onChange);
      window.removeEventListener("pagehide", onLeave);
    };
  }, []);
  const route = routeOf(hash);
  useLayoutEffect(() => {
    window.scrollTo(0, isTune(route) ? 0 : (scrolls[route] ?? 0));
  }, [route]);
  return hash;
}

/** The id as typed in the address, if it can be read. */
const safe = (id: string) => {
  try {
    return decodeURIComponent(id);
  } catch {
    return id;
  }
};

export default function App() {
  const hash = useHash();
  const id = /^#\/(?:tune|solo)\/([^/?#]+)/.exec(hash)?.[1];
  const section = /^#\/solos?(?:[/?#]|$)/.test(hash) ? "solos" : "tracks";
  // Looked up once per tune, so the chart keeps its identity while the address changes settings.
  const chart = useMemo(() => (id ? findChart(id) : undefined), [id]);
  useEffect(() => {
    document.title = chart ? `${chart.title} · Jazz Stand` : "Jazz Stand";
  }, [chart]);
  // The address can carry settings after a ?, which the tune reads when it opens: a new link to the tune that's open
  // (pasted, or Back and Forward between two links) opens it again with those settings.
  const link = useMemo(() => parseLink(hash), [hash]);
  const query = hash.split("?")[1] ?? "";
  return chart ? <TunePage key={`${chart.id}?${query}`} chart={chart} link={link} /> : <Library section={section} missing={id && !chart ? safe(id) : undefined} />;
}
