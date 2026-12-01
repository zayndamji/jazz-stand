import { useEffect, useState } from "react";
import type { Chart } from "../chart/types";
import { ChordPanel, ChordStrip, type PanelEmpty } from "../learn/ChordPanel";
import { Drills } from "../learn/Drills";
import { markOpened } from "../learn/progress";
import type { Session } from "../learn/session";
import type { LinkSettings } from "./share";
import { TunePage } from "./TunePage";
import "../learn/learn.css";

/** The chord a drill holds the panel on, spelled as the page prints it. */
const pinnedOf = (s: Session) => (s.view?.pin ? s.hintFor(s.view.pin.symbol, s.view.pin.next) : null);

/** Why the panel shows nothing, when a drill empties it. */
function emptyOf(s: Session): PanelEmpty {
  const v = s.view;
  if (v?.hidePlace) return "listening";
  if (v?.panel === "hidden") return v.pin ? "drill" : "question";
  return "chords";
}

function Side({ session, dock }: { session: Session; dock: HTMLElement | null }) {
  return (
    <>
      <ChordPanel hints={session.hints} level={session.view?.panel ?? "full"} empty={emptyOf(session)} pinned={pinnedOf(session)} view={session.chordView} />
      <Drills session={session} dock={dock} />
    </>
  );
}

/**
 * A tune's learn page: the tune page's band and music, with a side panel for the chord in focus, what to play over it
 * and the way into the next, and the practice drills. It shares the tune's settings; a drill's changes last while it runs.
 */
export function LearnPage({ chart, link }: { chart: Chart; link?: LinkSettings }) {
  useEffect(() => markOpened(chart.id), [chart.id]);
  const [dock, setDock] = useState<HTMLDivElement | null>(null);
  return (
    <TunePage
      chart={chart}
      link={link}
      learn={(s) => ({
        side: <Side session={s} dock={dock} />,
        strip: <ChordStrip hints={s.hints} level={s.view?.panel ?? "full"} pinned={pinnedOf(s)} view={s.chordView} learn dock={setDock} />,
      })}
    />
  );
}
