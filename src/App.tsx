import { Component, Suspense, lazy, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import type { Chart } from "./chart/types";
import { findChart } from "./charts/imported";
import { topicName } from "./learn/topicList";
import { SectionNav, TopRow } from "./components/SectionNav";
import { LearnHub } from "./pages/LearnHub";
import { Library } from "./pages/Library";
import { parseLink } from "./pages/share";
import { learnHref, tuneHref } from "./pages/tuneList";
import { currentRoute, followRoute, href } from "./route";

/**
 * The tune page and everything it plays with (Tone, the styles, the engine) load as their own chunk: the library
 * doesn't wait for them, and the browser fetches them when it's idle, so opening a tune doesn't either.
 */
const loadTunePage = () => import("./pages/TunePage");
const TunePage = lazy(() => loadTunePage().then((m) => ({ default: m.TunePage })));
/** The learn page is the tune page laid out with its panel and drills, in a chunk of its own on top of it. */
const loadLearnPage = () => import("./pages/LearnPage");
const LearnPage = lazy(() => loadLearnPage().then((m) => ({ default: m.LearnPage })));
/** A Learn topic's page (the piano and the notation code with it), in a chunk of its own. */
const TopicPage = lazy(() => import("./pages/TopicPage").then((m) => ({ default: m.TopicPage })));
if (typeof window !== "undefined") {
  const idle = (window as Window & { requestIdleCallback?: (run: () => void) => void }).requestIdleCallback ?? ((run: () => void) => window.setTimeout(run, 1500));
  idle(() => void loadTunePage().then(() => loadLearnPage()).catch(() => {}));
}

/** While a tune's page loads: its title where the page will put it, so the screen isn't blank; "Loading" shows only if it takes a moment. */
function PageLoading({ chart, back, learn }: { chart: Chart; back: string; learn: boolean }) {
  return (
    // The learn page's width (learn.css isn't loaded yet), so the title doesn't move when the page comes.
    <div className="app" style={learn ? { maxWidth: 1320 } : undefined}>
      <header className="head">
        <TopRow back={<span className="back">{back}</span>}>
          <SectionNav section={learn ? "learn" : "play"} play={tuneHref(chart)} learn={learnHref(chart)} />
        </TopRow>
        <h1>{chart.title}</h1>
        <p className="meta page-loading">Loading…</p>
      </header>
    </div>
  );
}

/** While a topic's page loads: its back link, the section links and its title where the page puts them. */
function TopicLoading({ title }: { title: string }) {
  return (
    <div className="app">
      <header className="head">
        <TopRow back={<span className="back">Learn</span>}>
          <SectionNav section="learn" play={href("/")} learn={href("/learn")} />
        </TopRow>
        <h1>{title}</h1>
        <p className="meta page-loading">Loading…</p>
      </header>
    </div>
  );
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
          </a> to try again, or go back to <a href={href("/")}>all tunes</a>.
        </p>
      </div>
    ) : (
      this.props.children
    );
  }
}

/** The route without its settings. */
const routeOf = (address: string) => address.split("?")[0] || "/";
const isTune = (route: string) => /^\/(?:tune|solo|learn)\//.test(route);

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
 * The route on screen (`route.ts` has the addresses). The page sets each route's scroll itself (with the browser's own
 * restore, Back would move the page before its place was kept): a tune opens at its top, the library where it was left.
 */
function useRoute() {
  const [address, setAddress] = useState(currentRoute);
  useEffect(() => {
    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
    const stop = followRoute((from) => {
      keepScroll(routeOf(from));
      setAddress(currentRoute());
    });
    const onLeave = () => keepScroll(routeOf(currentRoute()));
    window.addEventListener("pagehide", onLeave);
    return () => {
      stop();
      window.removeEventListener("pagehide", onLeave);
    };
  }, []);
  const route = routeOf(address);
  useLayoutEffect(() => {
    // /solos is the library at its solo transcriptions: never above their heading, lower if it was left lower.
    const solos = route === "/solos" ? document.getElementById("solos") : null;
    const heading = solos ? Math.max(0, solos.getBoundingClientRect().top + window.scrollY - 16) : 0;
    window.scrollTo(0, isTune(route) ? 0 : Math.max(heading, scrolls[route] ?? 0));
  }, [route]);
  return address;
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
  const address = useRoute();
  // A Learn topic (/learn/topic/intervals) before a tune's learn page, so "topic" isn't read as a tune.
  const topicId = /^\/learn\/topic\/([^/?#]+)/.exec(address)?.[1];
  const topic = topicId && topicName(topicId) ? { id: topicId, name: topicName(topicId)! } : undefined;
  const id = topicId ? undefined : /^\/(?:tune|solo|learn)\/([^/?#]+)/.exec(address)?.[1];
  const learning = /^\/learn\//.test(address);
  const hub = /^\/learn\/?(?:[?#]|$)/.test(address);
  const section = /^\/solos?(?:[/?#]|$)/.test(address) ? "solos" : "tracks";
  // Looked up once per tune, so the chart keeps its identity while the address changes settings.
  const chart = useMemo(() => (id ? findChart(id) : undefined), [id]);
  useEffect(() => {
    document.title = chart ? `${chart.title}${learning ? " · Learn" : ""} · Jazz Stand` : topic ? `${topic.name} · Learn · Jazz Stand` : hub ? "Learn · Jazz Stand" : "Jazz Stand";
  }, [chart, learning, hub, topic]);
  // The address can carry settings after a ?, which the tune reads when it opens: a new link to the tune that's open
  // (pasted, or Back and Forward between two links) opens it again with those settings.
  const link = useMemo(() => parseLink(address), [address]);
  const query = address.split("?")[1] ?? "";
  return chart ? (
    <LoadError key={chart.id}>
      <Suspense fallback={<PageLoading chart={chart} back={learning ? "Learn" : chart.transcription ? "All solos" : "All tunes"} learn={learning} />}>
        {learning ? <LearnPage key={`${chart.id}?${query}`} chart={chart} link={link} /> : <TunePage key={`${chart.id}?${query}`} chart={chart} link={link} />}
      </Suspense>
    </LoadError>
  ) : topic ? (
    <LoadError key={topic.id}>
      <Suspense fallback={<TopicLoading title={topic.name} />}>
        <TopicPage key={topic.id} id={topic.id} />
      </Suspense>
    </LoadError>
  ) : hub || topicId ? (
    <LearnHub />
  ) : (
    <Library section={section} missing={id && !chart ? safe(id) : undefined} />
  );
}
