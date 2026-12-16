import { useEffect, useRef, useState } from "react";
import type { OpenSheetMusicDisplay } from "opensheetmusicdisplay";
import { staffXml } from "./staffXml";
import { noteText, type Clef, type Note } from "./theory";

const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** One bar of whole notes on a treble or bass staff, drawn by the lead sheet's notation code; empty while `notes` is null. */
export function Staff({ notes, together, clef }: { notes: Note[] | null; together: boolean; clef: Clef }) {
  const host = useRef<HTMLDivElement>(null);
  const osmd = useRef<OpenSheetMusicDisplay | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const el = host.current;
    if (!el) return;
    if (!notes) {
      el.replaceChildren();
      return;
    }
    (async () => {
      try {
        if (!osmd.current) {
          const { OpenSheetMusicDisplay } = await import("opensheetmusicdisplay");
          if (cancelled) return;
          const o = new OpenSheetMusicDisplay(el, {
            backend: "svg",
            autoResize: false,
            drawTitle: false,
            drawSubtitle: false,
            drawComposer: false,
            drawLyricist: false,
            drawPartNames: false,
            drawMeasureNumbers: false,
            drawTimeSignatures: false,
            drawingParameters: "compact",
            defaultFontFamily: FONT,
          });
          const ink = getComputedStyle(document.documentElement).getPropertyValue("--ink").trim() || "#1a1a1a";
          o.setOptions({ defaultColorMusic: ink });
          o.EngravingRules.PageLeftMargin = 0.5;
          o.EngravingRules.PageRightMargin = 0.5;
          o.EngravingRules.PageTopMargin = 0;
          o.EngravingRules.PageBottomMargin = 0;
          osmd.current = o;
        }
        await osmd.current.load(staffXml(notes, together, clef));
        if (cancelled) return;
        osmd.current.Zoom = 1.6;
        osmd.current.render();
      } catch (e) {
        console.error(e);
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [notes, together, clef]);

  const label = notes ? `${clef === "treble" ? "Treble" : "Bass"} clef: ${notes.map(noteText).join(together ? " and " : ", then ")}` : undefined;
  return (
    <div className="staff" role={notes ? "img" : undefined} aria-label={failed ? undefined : label}>
      <div ref={host} aria-hidden="true" />
      {failed && notes && <p className="staff-text">{notes.map(noteText).join(" ")}</p>}
    </div>
  );
}
