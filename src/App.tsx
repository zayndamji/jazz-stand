import { useEffect, useMemo, useState } from "react";
import { findChart } from "./charts/imported";
import { Library } from "./pages/Library";
import { parseLink } from "./pages/share";
import { TunePage } from "./pages/TunePage";

/**
 * Hash routes, so the site works on any static host: #/ is the library's backing tracks, #/solos its solo
 * transcriptions, #/tune/<id> a tune and #/solo/<id> a transcription (either address opens either).
 */
function useHash() {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const onChange = () => {
      setHash(window.location.hash);
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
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
  // The address can carry settings after a ?, which the tune reads once when it opens.
  const link = useMemo(() => parseLink(hash), [hash]);
  return chart ? <TunePage key={chart.id} chart={chart} link={link} /> : <Library section={section} missing={id && !chart ? safe(id) : undefined} />;
}
