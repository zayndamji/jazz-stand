import { Component, Suspense, lazy, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { findChart } from "./charts/imported";
import { LearnHub } from "./pages/LearnHub";
import { Library } from "./pages/Library";
import { parseLink } from "./pages/share";

/**
 * The tune page and everything it plays with (Tone, the styles, the engine) load as their own chunk: the library
 * doesn't wait for them, and the browser fetches them when it's idle, so opening a tune doesn't either.
 */
const loadTunePage = () => import("./pages/TunePage");
const TunePage = lazy(() => loadTunePage().then((m) => ({ default: m.TunePage })));
/** The learn page is the tune page laid out with its panel and drills, in a chunk of its own on top of it. */
const LearnPage = lazy(() => import("./pages/LearnPage").then((m) => ({ default: m.LearnPage })));
if (typeof window !== "undefined") {
  const idle = (window as Window & { requestIdleCallback?: (run: () => void) => void }).requestIdleCallback ?? ((run: () => void) => window.setTimeout(run, 1500));
  idle(() => void loadTunePage().catch(() => {}));
}

/** A chunk that can't load (offline before it was kept, or an old tab after a new version): say so instead of a blank page. */
class LoadError extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <div className="app library">
        <p>
          Couldn't load this page. <a
            href={window.location.href}
            onClick={(e) => {
              e.preventDefault();
              window.location.reload();
            }}
          >
            Reload
          </a> to try again, or go back to <a href="#/">all tunes</a>.
        </p>
      </div>
    ) : (
      this.props.children
    );
  }
}

const routeOf = (hash: string) => hash.split("?")[0] || "#/";
const isTune = (route: string) => /^#\/(?:tune|solo|learn)\//.test(route);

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
 * Hash routes, so the site works on any static host: #/ is the library, #/solos the library at its solo
 * transcriptions, #/tune/<id> a tune and #/solo/<id> a transcription (either address opens either), #/learn the
 * learning hub and #/learn/<id> a tune's learn page.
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
    // #/solos is the library at its solo transcriptions: never above their heading, lower if it was left lower.
    const solos = route === "#/solos" ? document.getElementById("solos") : null;
    const heading = solos ? Math.max(0, solos.getBoundingClientRect().top + window.scrollY - 16) : 0;
    window.scrollTo(0, isTune(route) ? 0 : Math.max(heading, scrolls[route] ?? 0));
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
  const id = /^#\/(?:tune|solo|learn)\/([^/?#]+)/.exec(hash)?.[1];
  const learning = /^#\/learn\//.test(hash);
  const hub = /^#\/learn(?:[?#]|$)/.test(hash);
  const section = /^#\/solos?(?:[/?#]|$)/.test(hash) ? "solos" : "tracks";
  // Looked up once per tune, so the chart keeps its identity while the address changes settings.
  const chart = useMemo(() => (id ? findChart(id) : undefined), [id]);
  useEffect(() => {
    document.title = chart ? `${chart.title}${learning ? " · Learn" : ""} · Jazz Stand` : hub ? "Learn · Jazz Stand" : "Jazz Stand";
  }, [chart, learning, hub]);
  // The address can carry settings after a ?, which the tune reads when it opens: a new link to the tune that's open
  // (pasted, or Back and Forward between two links) opens it again with those settings.
  const link = useMemo(() => parseLink(hash), [hash]);
  const query = hash.split("?")[1] ?? "";
  return chart ? (
    <LoadError key={chart.id}>
      <Suspense fallback={null}>
        {learning ? <LearnPage key={`${chart.id}?${query}`} chart={chart} link={link} /> : <TunePage key={`${chart.id}?${query}`} chart={chart} link={link} />}
      </Suspense>
    </LoadError>
  ) : hub ? (
    <LearnHub />
  ) : (
    <Library section={section} missing={id && !chart ? safe(id) : undefined} />
  );
}
