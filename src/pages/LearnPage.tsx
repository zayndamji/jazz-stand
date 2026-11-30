import { useEffect } from "react";
import type { Chart } from "../chart/types";
import { ChordPanel, ChordStrip } from "../learn/ChordPanel";
import { Drills } from "../learn/Drills";
import { markOpened } from "../learn/progress";
import type { Session } from "../learn/session";
import type { LinkSettings } from "./share";
import { TunePage } from "./TunePage";
import "../learn/learn.css";

function Side({ session }: { session: Session }) {
  const level = session.view?.panel ?? "full";
  return (
    <>
      <ChordPanel hints={session.hints} level={level} empty={session.view?.hidePlace ? "listening" : "chords"} />
      <Drills session={session} />
    </>
  );
}

/**
 * A tune's learn page: the tune page's band and music, with a side panel for the chord sounding, its scale and what
 * it keeps and moves into the next, and drills. It shares the tune's settings; a drill's changes last while it runs.
 */
export function LearnPage({ chart, link }: { chart: Chart; link?: LinkSettings }) {
  useEffect(() => markOpened(chart.id), [chart.id]);
  return <TunePage chart={chart} link={link} learn={(s) => ({ side: <Side session={s} />, strip: <ChordStrip hints={s.hints} level={s.view?.panel ?? "full"} /> })} />;
}
